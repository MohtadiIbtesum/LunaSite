import unittest

import numpy as np

from backend.app.feasibility import Rules, evaluate
from backend.app.metrics import disk_state, intersection, summarize, windows
from backend.app.terrain import destinations, interpolate_horizon, obstruction_angle


class VisibilityTests(unittest.TestCase):
    def test_disk_boundaries_for_both_bodies(self):
        for radius in (0.27, 0.95):
            self.assertEqual(disk_state(-radius, radius, 0), "obstructed")
            self.assertEqual(disk_state(radius, radius, 0), "full")
            self.assertEqual(disk_state(0, radius, 0), "partial")
            self.assertEqual(disk_state(radius / 2, radius, 0), "center_visible")
        self.assertIsNone(disk_state(15, 0.27, None))

    def test_lunar_curvature_and_observer_height(self):
        near, far = obstruction_angle(np.array([1_000, 100_000]), 0, 0)
        self.assertAlmostEqual(far, -1.6489, places=4)
        self.assertLess(far, near)
        self.assertLess(obstruction_angle(1_000, 0, 10), near)
        self.assertGreater(obstruction_angle(1_000, 100, 10), 5)

    def test_polar_destinations_and_azimuth_wrap(self):
        lat, lon = destinations(-90, 0, np.array([0, 90]), np.array([30_000, 30_000]))
        np.testing.assert_allclose(lat, [-89.0106634135, -89.0106634135], atol=1e-5)
        np.testing.assert_allclose(lon, [0, 90], atol=1e-8)
        self.assertEqual(interpolate_horizon((1, 3, 5, 7), 315), 4)
        self.assertIsNone(interpolate_horizon((1, None, 5, 7), 45))

    def test_crossings_and_metrics(self):
        sun = windows([0, 3600, 7200], [1, -1, 1])
        earth = windows([0, 3600, 7200], [-3, 1, 1])
        self.assertEqual(sun, [(0, 1800), (5400, 7200)])
        self.assertEqual(intersection(sun, earth), [(5400, 7200)])
        self.assertEqual(summarize(sun, 6300), {"total_hours": 0.75, "longest_hours": 0.5, "initial_hours": 0.5})
        self.assertIsNone(windows([0, 1], [None, 1]))

    def test_feasibility_and_missing_data(self):
        hours = {"initial_hours": 10, "total_hours": 10}
        self.assertEqual(evaluate(Rules(), hours, hours, 5)["status"], "PASS")
        self.assertEqual(evaluate(Rules(), hours, hours, 4.6)["status"], "MARGINAL")
        self.assertEqual(evaluate(Rules(), hours, hours, 4)["status"], "FAIL")
        self.assertEqual(evaluate(Rules(), None, hours, 9)["status"], "INSUFFICIENT DATA")
