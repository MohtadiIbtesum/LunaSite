import unittest
from math import isclose

from backend.app.geometry import distance_km, horizontal, local_axes, surface_position


class GeometryTests(unittest.TestCase):
    def test_axes_and_topocentric_angles(self):
        axes = local_axes(0, 0)
        self.assertEqual(axes, ((0, 1, 0), (0, 0, 1), (1, 0, 0)))
        self.assertEqual(horizontal((0, 10, 0), axes, 1)["azimuth_deg"], 90)
        self.assertEqual(horizontal((10, 0, 0), axes, 1)["elevation_deg"], 90)

    def test_east_longitude_and_height(self):
        position = surface_position(0, 90, 1000)
        self.assertTrue(isclose(position[0], 0, abs_tol=1e-10))
        self.assertAlmostEqual(position[1], 1738.4)
        self.assertAlmostEqual(distance_km(89, -180, 89, 180), 0)

    def test_polar_basis(self):
        for vector, azimuth in zip(local_axes(-90, 70)[:2], (90, 0)):
            position = tuple(100 * component for component in vector)
            direction = horizontal(position, local_axes(-90, 70), 1)
            self.assertAlmostEqual(direction["azimuth_deg"] % 360, azimuth, places=8)
            self.assertAlmostEqual(direction["elevation_deg"], 0, places=8)
