import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock

from scripts.review_transcribe import transcribe
from scripts.sync_from_social import parse_ingest_file


class TranscriptionTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.media = Path(temp.name) / "test.wav"
        self.media.write_bytes(b"sample")
        self.model = Mock()
        self.url = "https://www.instagram.com/reel/abcd123/"

    def run_transcript(self, text):
        self.model.transcribe.return_value = (
            [SimpleNamespace(start=65.9, text=text)], SimpleNamespace(language="en"))
        return transcribe(self.model, self.media, self.url, "@food", "melbourne")

    def test_import(self):
        row = self.run_transcript(" Loved the ramen.")
        output = self.media.with_suffix(".json")
        output.write_text(json.dumps([row]), encoding="utf8")
        self.assertEqual(parse_ingest_file(output), [{
            "note": "[01:05] Loved the ramen.", "city": "melbourne",
            "handle": "@food", "url": self.url}])
        self.assertTrue(self.model.transcribe.call_args.args[0].closed)

    def test_no_speech(self):
        with self.assertRaisesRegex(ValueError, "No speech"):
            self.run_transcript("   ")

    def test_clip_length(self):
        row = self.run_transcript("a" * 6001)
        self.assertTrue(row["truncated"])
        self.assertEqual(len(row["note"]), 6000)

    def test_invalid_source(self):
        with self.assertRaises(ValueError):
            transcribe(self.model, self.media, "file:///private")
        self.model.transcribe.assert_not_called()
