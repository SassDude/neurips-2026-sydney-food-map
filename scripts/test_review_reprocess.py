import unittest
from unittest.mock import patch
from scripts import review_reprocess as worker
from scripts import review_relevance as model


class PipelineTest(unittest.TestCase):
    def test_pending_pagination(self):
        pages = [{"page":[{"url":"first"}],"continueCursor":"1","isDone":False},
                 {"page":[{"url":"second"}],"continueCursor":"2","isDone":True}]
        with patch.object(worker.job,"post",side_effect=pages) as request:
            self.assertEqual([r["url"] for r in worker.backlog()],["first","second"])
            self.assertEqual(request.call_args.args[0],dict(backlog=True,cursor="1",approved=False))

    def test_dry_run_is_batched(self):
        with patch.object(worker.job,"send",return_value={"reviewed":1}) as send:
            worker.submit([{}]*21)
            self.assertEqual([len(c.args[0]) for c in send.call_args_list],[10,10,1])
            self.assertTrue(all(c.args[1] for c in send.call_args_list))

    def test_classification_offline_and_non_authoritative(self):
        rows=[{"note":"New restaurant"}]
        with patch.object(model.urllib.request,"build_opener") as opener:
            opener.return_value.open.side_effect=TimeoutError
            model.classify(rows)
        self.assertEqual(rows,[{"note":"New restaurant"}])

    def test_research_preserves_flat_rows_and_section_keys(self):
        entry=dict(note="Ocean Kitchen in Manly", city="sydney",author="Publisher",
                   url="https://secretsydney.com/story",publishedAt="2019-11-01",
                   section="123456789abcdef0",parentUrl="https://news.google.com/story",
                   venueHints=["Ocean Kitchen"],dishes=["soba"],aiLabel="event")
        with patch.object(worker.job,"enrich",side_effect=AssertionError):
            row=worker.process([entry],0)[0]
        for k,v in entry.items():
            self.assertEqual(row[k],v)
        self.assertTrue(row["reassessed"])
