"""Check how tiles are cut, coloured, and joined back together."""

import math
import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_origin

from backend.solar_roof.geometry import merge_tile_detections
from backend.solar_roof.geotiff import (
    generate_tile_windows,
    image_band_limits,
    read_rgb_from_geotiff,
    tile_core_ranges,
)


def detection(points, tile, clipped, confidence=50.0, core=True):
    points = np.asarray(points, dtype=np.float64)
    return {
        "polygon": points,
        "area_px": 1.0,
        "confidence": confidence,
        "bbox": [*points.min(axis=0), *points.max(axis=0)],
        "tile": tile,
        "clipped": clipped,
        "core": core,
    }


def box(x1, y1, x2, y2):
    return [(x1, y1), (x2, y1), (x2, y2), (x1, y2)]


class TilingTests(unittest.TestCase):
    def test_tiles_overlap_and_reach_each_edge(self):
        windows = list(generate_tile_windows(2000, 1024, tile_size=1024, overlap=128))
        self.assertEqual([x for _, x, _ in windows], [0, 896, 976])
        self.assertTrue(all(window.width == 1024 for window, _, _ in windows))

    def test_region_seen_whole_replaces_cut_piece(self):
        # A panel spanning x=980-1060: tile 1 (x<1024) sees a cut piece, tile 2 (x>=896) sees it whole.
        whole = detection(box(980, 10, 1060, 60), tile=2, clipped=False, confidence=40)
        piece = detection(box(980, 10, 1022, 60), tile=1, clipped=True, confidence=70, core=False)
        merged = merge_tile_detections([whole, piece])
        self.assertEqual(len(merged), 1)
        self.assertEqual([float(v) for v in merged[0]["bbox"]], [980.0, 10.0, 1060.0, 60.0])
        self.assertEqual(merged[0]["confidence"], 70)

    def test_region_larger_than_overlap_is_joined(self):
        left = detection(box(500, 10, 1022, 60), tile=1, clipped=True)
        right = detection(box(898, 10, 1500, 60), tile=2, clipped=True)
        merged = merge_tile_detections([left, right])
        self.assertEqual(len(merged), 1)
        self.assertEqual(merged[0]["bbox"], [500.0, 10.0, 1500.0, 60.0])
        self.assertAlmostEqual(merged[0]["area_px"], 1000 * 50)

    def test_mask_outside_its_tile_core_is_dropped_when_alone(self):
        stray = detection(box(900, 10, 940, 60), tile=2, clipped=False, core=False)
        self.assertEqual(merge_tile_detections([stray]), [])

    def test_each_pixel_has_one_owner(self):
        ranges = tile_core_ranges(2000, tile_size=1024, overlap=128)
        self.assertEqual(ranges, {0: (-math.inf, 960.0), 896: (960.0, 1448.0), 976: (1448.0, math.inf)})

    def test_neighbours_in_one_tile_stay_separate(self):
        first = detection(box(10, 10, 60, 60), tile=1, clipped=False)
        second = detection(box(55, 10, 110, 60), tile=1, clipped=False)
        self.assertEqual(len(merge_tile_detections([first, second])), 2)

    def test_tiles_share_the_image_brightness_range(self):
        data = np.zeros((3, 64, 128), dtype=np.uint16)
        data[:, :, :64] = 40
        data[:, :, 64:] = 200
        data[:, ::2, :64] = 60
        data[:, ::2, 64:] = 220
        with MemoryFile() as memory:
            with memory.open(driver="GTiff", width=128, height=64, count=3, dtype="uint16",
                             crs="EPSG:32647", transform=from_origin(0, 0, 0.3, 0.3)) as image:
                image.write(data)
            with memory.open() as image:
                limits = image_band_limits(image)
                from rasterio.windows import Window
                dark = read_rgb_from_geotiff(image, Window(0, 0, 64, 64), limits)
                own = read_rgb_from_geotiff(image, Window(0, 0, 64, 64))
        # With the image's range, a dark tile stays dark instead of being stretched to full contrast.
        self.assertLess(int(dark.max()), 64)
        self.assertEqual(int(own.max()), 255)


    def test_eight_bit_images_are_not_stretched(self):
        data = np.full((3, 32, 32), 40, dtype=np.uint8)
        data[:, :16] = 90
        with MemoryFile() as memory:
            with memory.open(driver="GTiff", width=32, height=32, count=3, dtype="uint8",
                             crs="EPSG:32647", transform=from_origin(0, 0, 0.3, 0.3)) as image:
                image.write(data)
            with memory.open() as image:
                rgb = read_rgb_from_geotiff(image)
        self.assertTrue(np.array_equal(rgb, np.moveaxis(data, 0, -1)))


if __name__ == "__main__":
    unittest.main()
