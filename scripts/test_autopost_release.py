"""Unit tests for scripts/autopost_release.py."""
from __future__ import annotations

import datetime
import json
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import autopost_release
import autopost_x


class AutopostReleaseClassificationTests(unittest.TestCase):
    def test_accepts_feat_commits_and_rejects_maintenance(self):
        cases_accept = [
            ("feat: add dietary filter pills", "", ["fullstack/src/app/page.tsx"]),
            ("feat(ui): launch live table drops (#59)", "", ["fullstack/src/components/TableDrops.tsx"]),
            ("chore: bump workflow", "", ["fullstack/src/app/page.tsx"], "feat: PR headline", []),
            ("fix: small tweak", "", ["data/venues_master.json"], "", ["announce"]),
        ]
        for item in cases_accept:
            subj, body, files = item[:3]
            pr_title = item[3] if len(item) > 3 else ""
            labels = item[4] if len(item) > 4 else []
            ok, reason = autopost_release.is_release_worthy_commit(
                subj, body, files, pr_title=pr_title, pr_labels=labels
            )
            self.assertTrue(ok, f"Expected eligible for {subj!r} / {pr_title!r}, got {reason}")

        cases_reject = [
            ("fix: handle safari modal lock", "", ["fullstack/src/components/ModalShell.tsx"], "", "non_feature_prefix"),
            ("chore: refresh dataset", "", ["fullstack/src/lib/venues.ts"], "", "non_feature_prefix"),
            ("docs: update README", "", ["README.md"], "", "non_feature_prefix"),
            ("refactor: clean up helper", "", ["fullstack/src/lib/utils.ts"], "", "non_feature_prefix"),
            ("feat: add new spot [no-tweet]", "", ["fullstack/src/app/page.tsx"], "", "suppressed_by_tag"),
            ("feat: sync creators [skip ci]", "", ["fullstack/src/app/page.tsx"], "", "suppressed_by_tag"),
            ("feat: add data spots", "", ["data/venues_master.json", "index.html", "README.md"], "", "non_feature_paths_only"),
            ("Merge pull request #55", "", ["fullstack/src/app/page.tsx"], "", "missing_feat_prefix"),
        ]
        for subj, body, files, pr_title, expected_reason in cases_reject:
            ok, reason = autopost_release.is_release_worthy_commit(
                subj, body, files, pr_title=pr_title
            )
            self.assertFalse(ok, f"Expected rejection for {subj!r}")
            self.assertEqual(reason, expected_reason)

    def test_sanitization_and_weighted_char_limit(self):
        dirty_headline = (
            "feat(x): Add <b>smart</b> late-night filter for Syd & Melb spots "
            "[docs](https://evil.example) by @attacker contact dev@example.com "
            "ghp_1234567890abcdef123456 (#61)"
        )
        dirty_pr_body = (
            "## Summary\n"
            "- Filter open-now restaurants past 10pm with one tap across Sydney and Melbourne\n"
            "- Edited `fullstack/src/components/FilterBar.tsx` and ran vitest unit tests\n"
            "- Save & share live dining routes straight to X @somebody https://bad.test\n\n"
            "## Verification\n"
            "- [x] typecheck green\n"
        )
        highlights = autopost_release.extract_user_highlights(dirty_pr_body)
        self.assertEqual(len(highlights), 2)
        for h in highlights:
            self.assertNotIn("FilterBar.tsx", h)
            self.assertNotIn("vitest", h.lower())
            self.assertNotIn("https://", h)
            self.assertNotIn("@somebody", h)

        tweet = autopost_release.build_release_tweet(dirty_headline, highlights)
        self.assertLessEqual(
            autopost_x.weighted_tweet_len(tweet),
            autopost_x.MAX_TWEET_WEIGHTED_CHARS,
        )
        self.assertNotIn("<b>", tweet)
        self.assertNotIn("dev@example.com", tweet)
        self.assertNotIn("ghp_", tweet)
        self.assertNotIn("@attacker", tweet)
        self.assertNotIn("https://evil.example", tweet)
        self.assertIn("https://wheresgood.food", tweet)

        # Very long headline still strictly <= 280 weighted chars
        giant = "feat: " + "supercalifragilisticexpialidocious dining feature " * 12
        long_tweet = autopost_release.build_release_tweet(giant, highlights)
        self.assertLessEqual(
            autopost_x.weighted_tweet_len(long_tweet),
            autopost_x.MAX_TWEET_WEIGHTED_CHARS,
        )
        self.assertIn("https://wheresgood.food", long_tweet)


class AutopostReleaseExecutionTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.state_path = pathlib.Path(self.tmp.name) / "release_autopost_state.json"

    def tearDown(self):
        self.tmp.cleanup()

    def test_dry_run_preserves_state_and_live_run_updates_atomically(self):
        commit_info = {
            "sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            "short_sha": "aaaaaaa",
            "subject": "feat: add X release auto-tweeting & feedback PR pipeline (#60)",
            "body": "",
            "changed_files": ["fullstack/src/lib/twitter-bot.ts", "scripts/autopost_release.py"],
        }
        pr_path = pathlib.Path(self.tmp.name) / "pr.json"
        pr_path.write_text(
            json.dumps({
                "number": 60,
                "title": "feat: auto-tweet shipped features & turn @wheresgoodfood change tags into review PRs",
                "body": "## Summary\n- Auto-announces new features on main within X limits\n- Converts tagged app ideas into reviewable PRs\n",
                "labels": [],
            }),
            encoding="utf-8",
        )

        with mock.patch.object(autopost_release, "inspect_commit", return_value=commit_info):
            dry = autopost_release.run_release_autopost(
                commit_ref="HEAD",
                state_path=self.state_path,
                pr_json_path=pr_path,
                dry_run=True,
            )
            self.assertTrue(dry["eligible"])
            self.assertFalse(dry["posted"])
            self.assertLessEqual(dry["weighted_length"], 280)
            self.assertFalse(self.state_path.exists())

            # Missing creds cleanly skips without error or state write
            with mock.patch.object(autopost_x.XApiV2Client, "from_env", return_value=None):
                no_creds = autopost_release.run_release_autopost(
                    commit_ref="HEAD",
                    state_path=self.state_path,
                    pr_json_path=pr_path,
                    dry_run=False,
                )
                self.assertEqual(no_creds["skipped_reason"], "missing_credentials")
                self.assertFalse(no_creds["posted"])

            fake_client = mock.MagicMock()
            fake_client.create_tweet.return_value = {"id": "2200000000000000001"}
            live = autopost_release.run_release_autopost(
                commit_ref="HEAD",
                state_path=self.state_path,
                pr_json_path=pr_path,
                dry_run=False,
                client=fake_client,
                now_utc=datetime.datetime(2026, 12, 8, 12, 0, tzinfo=datetime.timezone.utc),
            )
            self.assertTrue(live["posted"])
            self.assertEqual(live["tweet_id"], "2200000000000000001")
            fake_client.create_tweet.assert_called_once()

            saved = json.loads(self.state_path.read_text(encoding="utf-8"))
            self.assertIn("aaaaaaa", saved["posted_commits"])
            self.assertIn(60, saved["posted_prs"])

            # Second run for same commit or same PR dedupes cleanly
            dup = autopost_release.run_release_autopost(
                commit_ref="HEAD",
                state_path=self.state_path,
                pr_json_path=pr_path,
                dry_run=False,
                client=fake_client,
            )
            self.assertEqual(dup["skipped_reason"], "already_posted")
            fake_client.create_tweet.assert_called_once()

    def test_24h_rate_limit_blocks_fourth_post_unless_forced(self):
        now = datetime.datetime(2026, 12, 8, 12, 0, tzinfo=datetime.timezone.utc)
        state = autopost_release.default_state()
        for i in range(3):
            state["post_history"].append(
                {
                    "commit_sha": f"{i}" * 40,
                    "short_sha": f"{i}" * 7,
                    "pr_number": 70 + i,
                    "tweet_id": f"22000000000000000{i}",
                    "text": "feature",
                    "posted_at": autopost_x.utc_now_iso(now - datetime.timedelta(hours=1)),
                }
            )
        autopost_release.save_state(self.state_path, state)

        commit_info = {
            "sha": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
            "short_sha": "bbbbbbb",
            "subject": "feat: fourth release in same window (#75)",
            "body": "",
            "changed_files": ["fullstack/src/app/page.tsx"],
        }
        fake_client = mock.MagicMock()
        fake_client.create_tweet.return_value = {"id": "2200000000000000099"}

        with mock.patch.object(autopost_release, "inspect_commit", return_value=commit_info):
            capped = autopost_release.run_release_autopost(
                commit_ref="HEAD",
                state_path=self.state_path,
                dry_run=False,
                client=fake_client,
                now_utc=now,
            )
            self.assertEqual(capped["skipped_reason"], "rate_limit_24h")
            fake_client.create_tweet.assert_not_called()

            forced = autopost_release.run_release_autopost(
                commit_ref="HEAD",
                state_path=self.state_path,
                dry_run=False,
                force=True,
                client=fake_client,
                now_utc=now,
            )
            self.assertTrue(forced["posted"])
            fake_client.create_tweet.assert_called_once()

    def test_merge_states_unions_and_dedupes_history(self):
        local = {
            "schema_version": 1,
            "baseline_commit": "22162e9",
            "posted_commits": ["22162e9", "aaaaaaa"],
            "posted_prs": [54, 55],
            "post_history": [
                {
                    "commit_sha": "aaaa",
                    "tweet_id": "2200000000000000001",
                    "posted_at": "2026-12-08T01:00:00Z",
                }
            ],
        }
        remote = {
            "schema_version": 1,
            "baseline_commit": "22162e9",
            "posted_commits": ["aaaaaaa", "bbbbbbb"],
            "posted_prs": [55, 56],
            "post_history": [
                {
                    "commit_sha": "aaaa",
                    "tweet_id": "2200000000000000001",
                    "posted_at": "2026-12-08T01:00:00Z",
                },
                {
                    "commit_sha": "bbbb",
                    "tweet_id": "2200000000000000002",
                    "posted_at": "2026-12-08T02:00:00Z",
                },
            ],
        }
        merged = autopost_release.merge_states(local, remote)
        self.assertEqual(merged["posted_commits"], ["22162e9", "aaaaaaa", "bbbbbbb"])
        self.assertEqual(merged["posted_prs"], [54, 55, 56])
        self.assertEqual(len(merged["post_history"]), 2)


if __name__ == "__main__":
    unittest.main()
