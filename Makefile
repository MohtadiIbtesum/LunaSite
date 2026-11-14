PYTHON ?= python

.PHONY: setup dev build test data
setup:
	$(PYTHON) -m pip install -r backend/requirements-dev.txt
	npm --prefix frontend ci --no-audit --no-fund
	$(MAKE) data build
dev: build
	$(PYTHON) -m uvicorn backend.app.server:app --host 127.0.0.1 --port 8000 --reload

build:
	npm --prefix frontend run build

test:
	$(PYTHON) -m pytest backend/tests -q
	npm --prefix frontend run lint
	npm --prefix frontend run test

data:
	$(PYTHON) -m scripts.fetch_data
	$(PYTHON) -m scripts.precompute_hillshade
	$(PYTHON) -m scripts.precompute_scenarios
