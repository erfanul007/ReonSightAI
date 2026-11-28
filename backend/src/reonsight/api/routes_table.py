"""The P0 API contract as data (spec T2). The contract test and the role tests import ROUTES."""

from dataclasses import dataclass
from typing import Literal

Method = Literal["GET", "POST"]
Access = Literal["public", "P", "PH"]  # P = professional member; H = homeowner of that site


@dataclass(frozen=True)
class RouteSpec:
    method: Method
    path: str
    access: Access
    revision: bool = False  # carries expected_revision; stale → 409


ROUTES: list[RouteSpec] = [
    RouteSpec("GET", "/health", "public"),
    RouteSpec("POST", "/auth/login", "public"),
    RouteSpec("POST", "/auth/logout", "public"),
    RouteSpec("GET", "/auth/me", "PH"),
    RouteSpec("GET", "/sites", "P"),
    RouteSpec("POST", "/sites", "P"),
    RouteSpec("GET", "/sites/{site_id}", "PH"),
    RouteSpec("GET", "/sites/{site_id}/visits", "P"),
    RouteSpec("POST", "/sites/{site_id}/visits", "P"),
    RouteSpec("GET", "/sites/{site_id}/evidence", "P"),
    RouteSpec("POST", "/sites/{site_id}/evidence", "PH"),
    RouteSpec("GET", "/sites/{site_id}/evidence/{evidence_id}/content", "PH"),
    RouteSpec("GET", "/sites/{site_id}/graph", "P"),
    RouteSpec("GET", "/sites/{site_id}/checklists", "P"),
    RouteSpec("POST", "/sites/{site_id}/checklists", "P"),
    RouteSpec("GET", "/sites/{site_id}/checklists/{checklist_id}", "P"),
    RouteSpec("POST", "/sites/{site_id}/checklists/{checklist_id}/items/{item_id}:accept", "P", True),
    RouteSpec("POST", "/sites/{site_id}/checklists/{checklist_id}/items/{item_id}:reject", "P", True),
    RouteSpec("POST", "/sites/{site_id}/checklists/{checklist_id}/items/{item_id}:correct", "P", True),
    RouteSpec("GET", "/sites/{site_id}/findings", "P"),
    RouteSpec("POST", "/sites/{site_id}/findings/{finding_id}:accept", "P", True),
    RouteSpec("POST", "/sites/{site_id}/findings/{finding_id}:dismiss", "P", True),
    RouteSpec("GET", "/sites/{site_id}/clarifications", "PH"),
    RouteSpec("POST", "/sites/{site_id}/clarifications/{clarification_id}/response", "PH"),
    RouteSpec("POST", "/sites/{site_id}/runs", "P"),
    RouteSpec("GET", "/sites/{site_id}/runs/{run_id}", "P"),
    RouteSpec("GET", "/sites/{site_id}/events", "PH"),
    RouteSpec("POST", "/sites/{site_id}/invites", "P"),
    RouteSpec("POST", "/invites/{token}/accept", "public"),
    RouteSpec("GET", "/sites/{site_id}/handovers", "P"),
    RouteSpec("POST", "/sites/{site_id}/handovers", "P", True),
    RouteSpec("GET", "/sites/{site_id}/handovers/{handover_id}/export", "P"),
]
