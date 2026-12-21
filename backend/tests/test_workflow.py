"""Exercise the backend handoff from an upload to its generated artifacts."""

import json
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from uuid import UUID

import numpy as np
from fastapi import HTTPException, UploadFile
from rasterio.io import MemoryFile
from rasterio.transform import from_origin
from rasterio.warp import transform as transform_coords
from starlette.routing import Mount

from backend.main import app
from backend.solar_roof import api, detection, history, osm


def geotiff_bytes(width=1024, height=1024, gsd=0.3):
    with MemoryFile() as memory:
        with memory.open(
            driver="GTiff",
            width=width,
            height=height,
            count=3,
            dtype="uint8",
            crs="EPSG:32647",
            transform=from_origin(650_000, 1_500_000, gsd, gsd),
        ) as image:
            image.write(np.zeros((3, height, width), dtype=np.uint8))
        return memory.read()


def building_response(pixel_ring, gsd=0.3, origin=(650_000, 1_500_000)):
    """An Overpass response with one building drawn in source-image pixels of ``geotiff_bytes``."""
    xs = [origin[0] + x * gsd for x, _ in pixel_ring]
    ys = [origin[1] - y * gsd for _, y in pixel_ring]
    lons, lats = transform_coords("EPSG:32647", "EPSG:4326", xs, ys)
    geometry = [{"lat": lat, "lon": lon} for lon, lat in zip(lons, lats)]
    return {"elements": [{"type": "way", "id": 1, "geometry": geometry + geometry[:1]}]}


class AnalysisWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.upload_dir = self.root / "uploads"
        self.output_dir = self.root / "outputs"
        self.upload_dir.mkdir()
        self.output_dir.mkdir()
        self.enterContext(patch.object(api, "UPLOAD_DIR", self.upload_dir))
        self.enterContext(patch.object(api, "OUTPUT_DIR", self.output_dir))
        self.enterContext(patch.object(detection, "UPLOAD_DIR", self.upload_dir))
        self.enterContext(patch.object(detection, "OUTPUT_DIR", self.output_dir))

    def upload(self, **options):
        image = UploadFile(file=BytesIO(geotiff_bytes(**options)), filename="image.tif")
        return api.analyze_geotiff(image)

    def test_api_routes_remain_available(self):
        self.assertEqual(
            set(app.openapi()["paths"]),
            {
                "/", "/requirements", "/analyze-geotiff", "/sample-geotiff", "/detect-geotiff",
                "/region-labels/{output_id}", "/export-geojson/{output_id}",
                "/analyses", "/analyses/{analysis_id}", "/analyses/{analysis_id}/computed",
            },
        )
        self.assertIn("/outputs", {route.path for route in app.routes if isinstance(route, Mount)})

    def test_invalid_upload_is_rejected_and_removed(self):
        with self.assertRaises(HTTPException) as result:
            self.upload(width=1023)
        self.assertEqual(result.exception.status_code, 400)
        self.assertEqual(list(self.upload_dir.iterdir()), [])

    def test_sample_availability_and_metadata(self):
        sample = self.root / "sample.tif"
        with patch.object(api, "SAMPLE_PATH", sample):
            self.assertFalse(api.upload_requirements()["sample_available"])
            with self.assertRaises(HTTPException) as result:
                api.analyze_sample_geotiff()
            self.assertEqual(result.exception.status_code, 404)

            sample.write_bytes(geotiff_bytes(gsd=0.2))
            self.assertTrue(api.upload_requirements()["sample_available"])
            with self.assertRaises(HTTPException) as result:
                api.analyze_sample_geotiff()
            self.assertEqual(result.exception.status_code, 400)

            sample.write_bytes(geotiff_bytes(gsd=0.3))
            metadata = api.analyze_sample_geotiff()

        self.assertEqual(metadata["filename"], "sample.tif")
        self.assertTrue(metadata["validation"]["is_valid"])
        self.assertEqual(metadata["validation"]["warnings"], [])

    def test_upload_to_detection_preserves_image_and_region_contract(self):
        metadata = self.upload(width=1100)
        mask = np.array([(8, 10), (24, 10), (24, 26), (8, 26)])
        yolo_result = SimpleNamespace(boxes=None, masks=SimpleNamespace(xy=[mask]))
        empty_result = SimpleNamespace(boxes=None, masks=None)
        with patch.object(detection, "get_model") as get_model, \
                patch.object(osm, "fetch_overpass", return_value=building_response([(0, 0), (40, 0), (40, 40), (0, 40)])), \
                patch.object(history, "is_configured", return_value=False):
            get_model.return_value.predict.side_effect = [[yolo_result], [empty_result]]
            result = api.detect_geotiff(api.DetectRequest(saved_filename=metadata["saved_filename"]))

        self.assertEqual(result["tiles_processed"], 2)
        self.assertEqual(result["region_count"], 1)
        self.assertEqual(result["panel_count"], result["region_count"])
        self.assertGreater(result["detected_area_m2"], 0)
        self.assertEqual(result["region_counts"], {"before_filter": 1, "accepted": 1, "rejected": 0, "needs_review": 0})
        self.assertEqual(result["detected_locations"][0]["osm_status"], "accepted")
        self.assertFalse(result["history_saved"])
        self.assertEqual(result["detected_locations"][0]["center_pixel"], {"x": 16.0, "y": 18.0})
        left, top, right, bottom = result["detected_locations"][0]["label_bbox_pixel"]
        self.assertTrue(0 <= left < right <= result["image_width"])
        self.assertTrue(0 <= top < bottom <= result["image_height"])
        region_data = self.output_dir / Path(result["region_geometry"]).name
        self.assertEqual(json.loads(region_data.read_text()), {"1": mask.tolist()})
        output_id = UUID(region_data.name.removesuffix("_regions.json"))
        self.assertEqual(
            api.region_labels(output_id, result["image_width"], result["image_height"]),
            {1: [left, top, right, bottom]},
        )
        geojson = api.export_geojson(output_id, metadata["saved_filename"])
        [feature] = geojson["features"]
        self.assertEqual(feature["properties"], {"region_id": 1})
        ring = feature["geometry"]["coordinates"][0]
        self.assertEqual(len(ring), 5)
        lon, lat = ring[0]
        self.assertTrue(100 < lon < 101 and 13 < lat < 14, (lon, lat))
        with self.assertRaises(HTTPException):
            api.export_geojson(output_id, "../" + metadata["saved_filename"])
        for field in ("input_preview", "result_image"):
            path = self.output_dir / Path(result[field]).name
            self.assertTrue(path.read_bytes().startswith(b"\xff\xd8"))
