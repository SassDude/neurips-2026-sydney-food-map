import json
from datetime import datetime, timezone
from io import BytesIO
from unittest import TestCase
from unittest.mock import patch
from scripts import import_reviews as job


class ImportTest(TestCase):
    def setUp(self):
        self.row = job.normalize(dict(note="Ocean Kitchen in Manly", city="sydney",
            publishedAt=datetime.now(timezone.utc).isoformat(),
            extraction={"venueHints": ["Ocean Kitchen"]}))

    def test_outage_preserves_draft(self):
        with patch.object(job, "lookup", side_effect=TimeoutError), patch.object(job, "photon", side_effect=TimeoutError), patch.object(job.time, "sleep"):
            job.enrich([self.row])
        self.assertNotIn("place", self.row)

    def test_duplicate_locations_rejected(self):
        item = {"tags": {"name": "Ocean Kitchen"}}
        body = json.dumps({"elements": [item, item]}).encode()
        with patch.object(job.urllib.request, "urlopen", return_value=BytesIO(body)):
            self.assertEqual(job.lookup("sydney", ["Ocean Kitchen"]), {})

    def test_only_complete_map_records(self):
        item = {"tags": {"name": "Ocean Kitchen", "addr:housenumber": "5",
                "addr:street": "Ocean Street", "addr:suburb": "Manly"},
                "type":"node", "id":123, "lat":-33.8, "lon":151.29}
        self.assertIsNone(job.evidence(item))
        item["tags"]["cuisine"] = "seafood"
        with patch.object(job, "lookup", return_value={"Ocean Kitchen":item}):
            job.enrich([self.row])
        self.assertEqual(self.row["place"]["osm"], "node/123")

    def test_skip_sponsored_and_undated(self):
        self.assertFalse(job.names_to_check([dict(self.row, disclosure_signal=True),
                                             dict(self.row, publishedAt="")]))

    def test_fallback_rechecks_current_osm_name(self):
        feature = {"properties": {"osm_key": "amenity", "osm_value": "cafe", "name": "Ocean Kitchen",
                                 "countrycode": "AU", "osm_type": "N", "osm_id": 13}}
        current = {"id": 13, "type": "node", "tags": {"name": "New tenant", "amenity": "cafe"}}
        bodies = [BytesIO(json.dumps(doc).encode()) for doc in
                  [{"features": [feature]}, {"elements": [current]}]]
        with patch.object(job.urllib.request, "urlopen", side_effect=bodies):
            self.assertIsNone(job.photon("sydney", "Ocean Kitchen"))
