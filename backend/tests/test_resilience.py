import pytest

from backend.app.resilience import summarize_resilience


def rows(*statuses):
    center = len(statuses) // 2
    return [{"offset_hours": (index - center) * 24, "status": status, "sun_h": index,
             "earth_h": index + 5, "reason": "Earth visibility"}
            for index, status in enumerate(statuses)]


def test_always_fine_and_never_works():
    assert summarize_resilience(rows(*["PASS"] * 5), 0.5)["score"] == 100
    assert summarize_resilience(rows(*["FAIL"] * 5), 0.5)["score"] == 0


def test_marginal_credit_cliff_and_worst_case():
    report = summarize_resilience(rows("MARGINAL", "PASS", "PASS", "PASS", "FAIL"), 0.5)
    assert report["score"] == 70
    assert report["consecutive_pass_hours"] == 24
    assert report["first_failure"]["offset_hours"] == 48
    assert report["survival_curve"][-1]["percent"] == pytest.approx(200 / 3)
    assert report["worst_sun_h"] == 0
    assert report["worst_earth_h"] == 5


def test_incomplete_coverage_keeps_score_unknown():
    report = summarize_resilience(rows("INSUFFICIENT DATA", "PASS", "FAIL"), 0.5)
    assert report["score"] is None
    assert report["unknown"] == 1
    assert report["worst_earth_h"] is None
