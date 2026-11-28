"""Write the API contract to backend/openapi.json (make openapi)."""

import json
from pathlib import Path

from reonsight.main import create_app

OPENAPI_PATH = Path(__file__).resolve().parents[3] / "openapi.json"


def render() -> str:
    return json.dumps(create_app().openapi(), indent=2, sort_keys=True) + "\n"


if __name__ == "__main__":
    OPENAPI_PATH.write_text(render())
    print(f"wrote {OPENAPI_PATH}")
