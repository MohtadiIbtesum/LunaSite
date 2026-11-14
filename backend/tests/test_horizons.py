import os

import pytest

from backend.app.ephemeris import missing_kernels
from backend.app.validation import reference_comparison


def test_horizons_reference_regression():
    if missing_kernels():
        if os.getenv("CI"):
            pytest.fail("CI requires the pinned NASA kernels for the Horizons regression gate.")
        pytest.skip("Fetch the NASA kernels before comparing reference ephemerides.")
    report = reference_comparison()
    assert len(report["rows"]) == 6
    assert report["pass"], report
