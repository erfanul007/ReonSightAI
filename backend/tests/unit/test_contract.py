import pytest

from reonsight.api.routes_table import ROUTES
from reonsight.main import API_PREFIX, create_app
from reonsight.scripts.export_openapi import OPENAPI_PATH, render

pytestmark = pytest.mark.unit


@pytest.fixture(scope="module")
def spec():
    return create_app().openapi()


@pytest.mark.parametrize("route", ROUTES, ids=lambda r: f"{r.method} {r.path}")
def test_every_contract_route_exists_with_a_documented_success_response(spec, route):
    operation = spec["paths"].get(API_PREFIX + route.path, {}).get(route.method.lower())
    assert operation, f"missing {route.method} {route.path}"
    success = [code for code in operation["responses"] if code.startswith("2")]
    assert success, "no 2xx response documented"
    if success != ["204"]:
        assert operation["responses"][success[0]].get("content"), "2xx response has no schema"


def test_revision_routes_take_expected_revision(spec):
    for route in (r for r in ROUTES if r.revision):
        body = spec["paths"][API_PREFIX + route.path]["post"]["requestBody"]["content"]["application/json"]
        ref = body["schema"]["$ref"].rsplit("/", 1)[-1]
        assert "expected_revision" in spec["components"]["schemas"][ref]["required"], route.path


def test_no_undeclared_routes(spec):
    declared = {(r.method.lower(), API_PREFIX + r.path) for r in ROUTES}
    actual = {(m, p) for p, ops in spec["paths"].items() for m in ops}
    assert actual == declared


def test_committed_openapi_matches_the_app():
    assert OPENAPI_PATH.read_text() == render(), "run `make openapi` and commit backend/openapi.json"
