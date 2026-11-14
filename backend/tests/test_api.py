from fastapi.testclient import TestClient

from backend.app.main import app

client = TestClient(app)


def test_health_and_catalog():
    assert client.get("/api/health").json()["service"] == "LunaSite"
    sites = client.get("/api/sites").json()
    assert len({site["id"] for site in sites}) == len(sites)
    assert any(site["status"] == "feature_center" for site in sites)


def test_validation_and_missing_data(monkeypatch):
    payload = {"latitude_deg": 91, "longitude_deg": 0, "landing_utc": "2028-05-01T00:00:00Z"}
    assert client.post("/api/timeseries", json=payload).status_code == 422
    monkeypatch.setattr("backend.app.ephemeris.RAW", __import__("pathlib").Path("missing-test-data"))
    payload["latitude_deg"] = 10
    response = client.post("/api/timeseries", json=payload)
    assert response.status_code == 503
    assert "Missing SPICE kernels" in response.json()["detail"]


def test_available_geometry_without_terrain():
    from backend.app.ephemeris import missing_kernels
    if missing_kernels():
        import pytest
        pytest.skip("Download real SPICE kernels to run integration checks.")
    payload = {"latitude_deg": 0.67416, "longitude_deg": 23.47314, "landing_utc": "2028-05-01T00:00:00Z"}
    response = client.post("/api/timeseries", json=payload)
    assert response.status_code == 200
    result = response.json()
    assert result["terrain_coverage"] == "unavailable"
    assert result["verdict"]["status"] == "INSUFFICIENT DATA"
    assert result["samples"][0]["earth"]["elevation_deg"] > 50
    assert result["metrics"]["geometric"]["earth"]["first_24h"]["total_hours"] == 24
