"""The OSM building filter and PostgreSQL history from the project report."""

import os
import tempfile
import unittest
import urllib.error
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
import rasterio
from fastapi import HTTPException, UploadFile
from rasterio.io import MemoryFile
from rasterio.transform import from_origin

from backend.solar_roof import api, detection, history, osm
from backend.solar_roof.geometry import equal_area_crs, image_ground_area
from backend.solar_roof.geotiff import metric_resolution

try:
    from .test_workflow import building_response, geotiff_bytes
except ImportError:
    from test_workflow import building_response, geotiff_bytes


def open_image(width=1024, height=1024, gsd=0.3):
    memory = MemoryFile(geotiff_bytes(width=width, height=height, gsd=gsd))
    return memory, memory.open()


def square(x, y, size):
    return np.array([(x, y), (x + size, y), (x + size, y + size), (x, y + size)], dtype=np.float64)


class OsmFilterTests(unittest.TestCase):
    def setUp(self):
        self.memory, self.src = open_image()
        self.addCleanup(self.memory.close)
        self.addCleanup(self.src.close)
        self.area_crs = equal_area_crs(self.src)

    def run_filter(self, polygons, response=None, error=None):
        def fetch(bbox):
            south, west, north, east = bbox
            self.assertTrue(south < north and west < east)
            if error:
                raise error
            return response

        detections = [{"polygon": polygon} for polygon in polygons]
        return osm.filter_regions(self.src, self.area_crs, detections, fetch=fetch)

    def test_overlap_of_half_or_more_is_accepted(self):
        building = building_response([(100, 100), (200, 100), (200, 200), (100, 200)])
        regions, summary = self.run_filter([
            square(120, 120, 20),          # wholly on the building
            square(90, 150, 20),           # exactly half on it
            square(89, 150, 20),           # 45% on it
            square(85, 150, 20),           # a quarter on it
            square(500, 500, 20),          # on open ground
        ], building)

        self.assertEqual(summary["state"], "applied")
        self.assertEqual(summary["building_count"], 1)
        self.assertEqual([region["osm_status"] for region in regions], ["accepted", "accepted", "rejected", "rejected", "rejected"])
        ratios = [region["building_overlap_ratio"] for region in regions]
        self.assertAlmostEqual(ratios[0], 1.0, places=3)
        self.assertAlmostEqual(ratios[1], 0.5, places=2)
        self.assertAlmostEqual(ratios[2], 0.45, places=2)
        self.assertAlmostEqual(ratios[3], 0.25, places=2)
        self.assertEqual(ratios[4], 0.0)

    def test_unavailable_osm_needs_review(self):
        regions, summary = self.run_filter([square(10, 10, 20)], error=osm.OsmUnavailable("timeout"))
        self.assertEqual(summary["state"], "unavailable")
        self.assertEqual(regions, [{"osm_status": "needs_review", "building_overlap_ratio": None}])

    def test_no_buildings_in_the_image_needs_review(self):
        far_away = building_response([(-5000, -5000), (-4990, -5000), (-4990, -4990), (-5000, -4990)])
        for response in ({"elements": []}, far_away):
            with self.subTest(response=len(response["elements"])):
                regions, summary = self.run_filter([square(10, 10, 20)], response)
                self.assertEqual(summary["state"], "no_buildings")
                self.assertEqual(regions[0]["osm_status"], "needs_review")

    def test_no_regions_skips_the_request(self):
        regions, summary = osm.filter_regions(self.src, self.area_crs, [], fetch=lambda bbox: self.fail("fetched"))
        self.assertEqual((regions, summary["state"]), ([], "not_needed"))

    def test_disabled_filter_needs_review(self):
        with patch.object(osm, "OSM_FILTER_ENABLED", False):
            regions, summary = self.run_filter([square(10, 10, 20)], {"elements": []})
        self.assertEqual((regions[0]["osm_status"], summary["state"]), ("needs_review", "disabled"))

    def test_relation_buildings_keep_their_courtyards(self):
        outer = building_response([(100, 100), (300, 100), (300, 300), (100, 300)])["elements"][0]["geometry"]
        inner = building_response([(150, 150), (250, 150), (250, 250), (150, 250)])["elements"][0]["geometry"]
        response = {"elements": [{"type": "relation", "members": [
            {"type": "way", "role": "outer", "geometry": outer},
            {"type": "way", "role": "inner", "geometry": inner},
        ]}]}
        regions, _ = self.run_filter([square(110, 110, 20), square(180, 180, 20)], response)
        self.assertEqual([region["osm_status"] for region in regions], ["accepted", "rejected"])

    def test_next_overpass_server_is_tried_when_one_fails(self):
        answers = iter([urllib.error.URLError("busy"), BytesIO(b'{"elements": [], "remark": "runtime error: timeout"}'),
                        BytesIO(b'{"elements": [{"type": "way"}]}')])

        def urlopen(request, **kwargs):
            answer = next(answers)
            if isinstance(answer, Exception):
                raise answer
            return answer

        with patch.object(osm, "OVERPASS_URLS", ["https://a", "https://b", "https://c"]), \
                patch.object(osm.urllib.request, "urlopen", side_effect=urlopen):
            self.assertEqual(osm.fetch_overpass((1, 2, 3, 4)), {"elements": [{"type": "way"}]})

        with patch.object(osm, "OVERPASS_URLS", ["https://a"]), \
                patch.object(osm.urllib.request, "urlopen", side_effect=urllib.error.URLError("down")):
            with self.assertRaises(osm.OsmUnavailable):
                osm.fetch_overpass((1, 2, 3, 4))

    def test_overpass_query_asks_for_buildings_in_the_box(self):
        query = osm.overpass_query((13.1, 100.9, 13.2, 101.0))
        self.assertIn('way["building"](13.1000000,100.9000000,13.2000000,101.0000000)', query)
        self.assertIn("out geom", query)


class GroundResolutionTests(unittest.TestCase):
    def test_web_mercator_resolution_is_measured_on_the_ground(self):
        # 0.3 Web Mercator "metres" at about 19°N cover about 0.3 × cos(19°) ≈ 0.284 m on the ground.
        x, y = 11_120_537.0, 2_158_800.0
        with MemoryFile() as memory:
            with memory.open(driver="GTiff", width=512, height=512, count=3, dtype="uint8",
                             crs="EPSG:3857", transform=from_origin(x, y, 0.3, 0.3)) as image:
                image.write(np.zeros((3, 512, 512), dtype=np.uint8))
            with memory.open() as src:
                gsd_x, gsd_y = metric_resolution(src)
                pixel_area = image_ground_area(src, equal_area_crs(src)) / (512 * 512)
        self.assertAlmostEqual(gsd_x, 0.284, delta=0.003)
        self.assertAlmostEqual(gsd_y, 0.284, delta=0.003)
        self.assertAlmostEqual(gsd_x * gsd_y, pixel_area, delta=pixel_area * 0.01)

    def test_utm_resolution_keeps_the_file_value(self):
        memory, src = open_image(gsd=0.3)
        with memory, src:
            self.assertEqual(metric_resolution(src), (0.3, 0.3))


class FilteredDetectionTests(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.upload_dir, self.output_dir = root / "uploads", root / "outputs"
        self.upload_dir.mkdir()
        self.output_dir.mkdir()
        for module in (api, detection):
            self.enterContext(patch.object(module, "UPLOAD_DIR", self.upload_dir))
            self.enterContext(patch.object(module, "OUTPUT_DIR", self.output_dir))
        metadata = api.analyze_geotiff(UploadFile(file=BytesIO(geotiff_bytes()), filename="roofs.tif"))
        self.saved_filename = metadata["saved_filename"]

    def detect(self, response=None, error=None):
        masks = [square(120, 120, 20), square(500, 500, 30)]
        result = SimpleNamespace(boxes=SimpleNamespace(conf=SimpleNamespace(cpu=lambda: SimpleNamespace(numpy=lambda: np.array([0.9, 0.8])))),
                                 masks=SimpleNamespace(xy=masks))
        fetch = patch.object(osm, "fetch_overpass", side_effect=error) if error else patch.object(osm, "fetch_overpass", return_value=response)
        with patch.object(detection, "get_model") as get_model, fetch, patch.object(history, "is_configured", return_value=False):
            get_model.return_value.predict.return_value = [result]
            return api.detect_geotiff(api.DetectRequest(saved_filename=self.saved_filename))

    def test_totals_use_only_accepted_regions(self):
        result = self.detect(building_response([(100, 100), (200, 100), (200, 200), (100, 200)]))
        statuses = {location["region_id"]: location["osm_status"] for location in result["detected_locations"]}
        self.assertEqual(sorted(statuses.values()), ["accepted", "rejected"])
        self.assertEqual(result["region_count"], 2)
        self.assertEqual(result["region_counts"], {"before_filter": 2, "accepted": 1, "rejected": 1, "needs_review": 0})
        accepted = next(location for location in result["detected_locations"] if location["osm_status"] == "accepted")
        self.assertAlmostEqual(result["detected_area_m2"], accepted["area_m2"], places=2)
        self.assertAlmostEqual(result["detected_area_m2"], 20 * 20 * 0.3 * 0.3, delta=0.5)
        self.assertAlmostEqual(result["capacity_kwp"], round(result["detected_area_m2"] / 5.5, 2), places=2)
        self.assertEqual(result["osm_filter"]["state"], "applied")
        self.assertIn("OpenStreetMap", result["osm_filter"]["attribution"])

    def test_unavailable_osm_counts_nothing_as_passed(self):
        result = self.detect(error=osm.OsmUnavailable("down"))
        self.assertEqual(result["region_counts"], {"before_filter": 2, "accepted": 0, "rejected": 0, "needs_review": 2})
        self.assertEqual((result["detected_area_m2"], result["capacity_kwp"]), (0, 0))
        self.assertEqual(result["osm_filter"]["state"], "unavailable")
        self.assertFalse(result["history_saved"])
        self.assertIn("PostgreSQL", result["history_error"])


TEST_DATABASE_URL = os.environ.get("SOLAR_TEST_DATABASE_URL")


@unittest.skipUnless(TEST_DATABASE_URL, "set SOLAR_TEST_DATABASE_URL to a disposable PostgreSQL database")
class PostgresHistoryTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(history, "DATABASE_URL", TEST_DATABASE_URL))
        history.delete_all()

    def record(self):
        metadata = {"filename": "roofs.tif", "saved_filename": "x_roofs.tif", "metadata": {"crs": "EPSG:32647", "gsd_x": 0.3, "gsd_y": 0.3}}
        location = {
            "region_id": 1, "confidence": 91.5, "mask_pixel_area": 400.0, "area_m2": 36.0,
            "center_pixel": {"x": 130.0, "y": 130.0},
            "map_coordinate": {"x": 650039.0, "y": 1499961.0, "crs": "EPSG:32647"},
            "latitude": 13.56, "longitude": 100.39, "bbox_pixel": [120, 120, 140, 140],
            "osm_status": "accepted", "building_overlap_ratio": 1.0,
        }
        detection_result = {
            "filename": "x_roofs.tif", "analyzed_at": "2026-12-21T07:00:00+00:00",
            "image_width": 1024, "image_height": 1024, "region_count": 2,
            "region_counts": {"before_filter": 2, "accepted": 1, "rejected": 1, "needs_review": 0},
            "osm_filter": {"state": "applied"}, "detected_area_m2": 36.0, "capacity_kwp": 6.55,
            "result_image": "/outputs/a_result.jpg",
            "detected_locations": [location, {**location, "region_id": 2, "osm_status": "rejected", "building_overlap_ratio": 0.1}],
        }
        return metadata, detection_result

    def test_history_round_trip(self):
        metadata, detection_result = self.record()
        analysis_id = history.save_analysis(metadata, detection_result)

        [stored] = history.list_analyses()
        self.assertEqual(stored["id"], analysis_id)
        self.assertEqual(stored["metadata"], metadata)
        self.assertEqual(stored["detection"]["region_counts"], detection_result["region_counts"])
        self.assertEqual(stored["detection"]["analysis_id"], analysis_id)
        locations = stored["detection"]["detected_locations"]
        self.assertEqual([item["osm_status"] for item in locations], ["accepted", "rejected"])
        self.assertEqual(locations[0]["bbox_pixel"], [120, 120, 140, 140])
        self.assertEqual(locations[0]["center_pixel"], {"x": 130.0, "y": 130.0})

        with history.connect() as connection, connection.cursor() as cursor:
            cursor.execute("SELECT region_count_before_filter, accepted_count, accepted_area_m2, capacity_kwp FROM analyses")
            self.assertEqual(cursor.fetchone(), (2, 1, 36.0, 6.55))

        computed = history.update_computed(analysis_id, {"excluded_region_ids": [2], "ignored": True})
        self.assertEqual(computed, {"excluded_region_ids": [2]})
        computed = history.update_computed(analysis_id, {"pvgis": {"regions": {}}})
        self.assertEqual(computed, {"excluded_region_ids": [2], "pvgis": {"regions": {}}})
        self.assertEqual(history.get_analysis(analysis_id)["computed"], computed)

        self.assertTrue(history.delete_analysis(analysis_id))
        self.assertIsNone(history.get_analysis(analysis_id))
        with history.connect() as connection, connection.cursor() as cursor:
            cursor.execute("SELECT count(*) FROM analysis_regions")
            self.assertEqual(cursor.fetchone(), (0,))

    def test_endpoints_use_postgres(self):
        metadata, detection_result = self.record()
        analysis_id = history.save_analysis(metadata, detection_result)
        with patch.object(history, "DATABASE_URL", TEST_DATABASE_URL):
            self.assertEqual([item["id"] for item in api.list_analyses(limit=10)["analyses"]], [analysis_id])
            update = api.ComputedUpdate(totals={"count": 1})
            self.assertEqual(api.update_computed(analysis_id, update)["computed"], {"totals": {"count": 1}})
            self.assertEqual(api.delete_all_analyses(), {"deleted": 1})
            with self.assertRaises(HTTPException) as result:
                api.get_analysis(analysis_id)
            self.assertEqual(result.exception.status_code, 404)

    def test_detection_is_saved(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        for module in (api, detection):
            self.enterContext(patch.object(module, "UPLOAD_DIR", root))
            self.enterContext(patch.object(module, "OUTPUT_DIR", root))
        metadata = api.analyze_geotiff(UploadFile(file=BytesIO(geotiff_bytes()), filename="roofs.tif"))
        mask = square(120, 120, 20)
        result = SimpleNamespace(boxes=None, masks=SimpleNamespace(xy=[mask]))
        building = building_response([(100, 100), (200, 100), (200, 200), (100, 200)])
        with patch.object(detection, "get_model") as get_model, patch.object(osm, "fetch_overpass", return_value=building):
            get_model.return_value.predict.return_value = [result]
            detected = api.detect_geotiff(api.DetectRequest(saved_filename=metadata["saved_filename"]))

        self.assertTrue(detected["history_saved"])
        stored = history.get_analysis(detected["analysis_id"])
        self.assertEqual(stored["metadata"]["filename"], "roofs.tif")
        self.assertEqual(stored["metadata"]["metadata"]["width"], 1024)
        self.assertEqual(stored["detection"]["region_counts"]["accepted"], 1)
        self.assertEqual(stored["detection"]["detected_locations"][0]["osm_status"], "accepted")

    def test_osm_filter_can_be_run_again(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        for module in (api, detection):
            self.enterContext(patch.object(module, "UPLOAD_DIR", root))
            self.enterContext(patch.object(module, "OUTPUT_DIR", root))
        metadata = api.analyze_geotiff(UploadFile(file=BytesIO(geotiff_bytes()), filename="roofs.tif"))
        result = SimpleNamespace(boxes=None, masks=SimpleNamespace(xy=[square(120, 120, 20), square(500, 500, 20)]))
        with patch.object(detection, "get_model") as get_model, \
                patch.object(osm, "fetch_overpass", side_effect=osm.OsmUnavailable("down")):
            get_model.return_value.predict.return_value = [result]
            detected = api.detect_geotiff(api.DetectRequest(saved_filename=metadata["saved_filename"]))
        self.assertEqual(detected["region_counts"]["needs_review"], 2)
        self.assertTrue(history.get_analysis(detected["analysis_id"])["detection"]["history_saved"])

        building = building_response([(100, 100), (200, 100), (200, 200), (100, 200)])
        with patch.object(osm, "fetch_overpass", return_value=building):
            updated = api.rerun_osm_filter(detected["analysis_id"])

        self.assertEqual(updated["detection"]["osm_filter"]["state"], "applied")
        self.assertEqual(updated["detection"]["region_counts"], {"before_filter": 2, "accepted": 1, "rejected": 1, "needs_review": 0})
        self.assertEqual(sorted(item["osm_status"] for item in updated["detection"]["detected_locations"]), ["accepted", "rejected"])
        self.assertAlmostEqual(updated["detection"]["detected_area_m2"], 36.0, delta=0.5)
        self.assertAlmostEqual(updated["detection"]["capacity_kwp"], updated["detection"]["detected_area_m2"] / 5.5, places=1)
        with history.connect() as connection, connection.cursor() as cursor:
            cursor.execute("SELECT osm_filter_state, accepted_count, needs_review_count FROM analyses WHERE id = %s", (detected["analysis_id"],))
            self.assertEqual(cursor.fetchone(), ("applied", 1, 0))

    def test_unreachable_database_is_reported(self):
        with patch.object(history, "DATABASE_URL", None):
            with self.assertRaises(HTTPException) as result:
                api.list_analyses(limit=10)
        self.assertEqual(result.exception.status_code, 503)


if __name__ == "__main__":
    unittest.main()
