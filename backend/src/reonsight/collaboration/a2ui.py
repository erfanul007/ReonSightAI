"""A2UI v0.9 rendering of one clarification (FR-25, D29), built in code from the row, never by the model.

Client events carry the `…/response` body: `submit_response` → {choice_ids, text, unknown}; `upload_photo`
asks the client to upload with `clarification_id`, then respond with the new evidence IDs."""

from reonsight.db import models

VERSION = "v0.9"
BASIC_CATALOG = "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json"


def _button(id_: str, label: str, event: str, context: dict, variant: str = "primary") -> list[dict]:
    return [
        {"id": f"{id_}_label", "component": "Text", "text": label},
        {
            "id": id_,
            "component": "Button",
            "child": f"{id_}_label",
            "variant": variant,
            "action": {"event": {"name": event, "context": context}},
        },
    ]


def render(q: models.Clarification) -> list[dict]:
    surface = f"clarification-{q.id}"
    cid = str(q.id)
    components = [{"id": "question", "component": "Text", "text": q.question}]
    children = ["question"]
    submit = {"clarification_id": cid, "choice_ids": {"path": "/choice_ids"}, "text": {"path": "/text"}}
    match q.kind:
        case "single_choice" | "multiple_choice":
            components.append(
                {
                    "id": "input",
                    "component": "ChoicePicker",
                    # shortcut: multi-select variant name unverified in the v0.9 catalog (spec Deviations)
                    "variant": "mutuallyExclusive" if q.kind == "single_choice" else "multipleSelection",
                    "options": [
                        {"label": o["text"], "value": o["id"]} for o in q.options if o["id"] != "unknown"
                    ],
                    "value": {"path": "/choice_ids"},
                }
            )
        case "measurement":
            label = f"Value ({q.unit})" if q.unit else "Value"
            components.append(
                {
                    "id": "input",
                    "component": "TextField",
                    "label": label,
                    "value": {"path": "/text"},
                    "variant": "number",
                }
            )
        case "request_photo":
            components += _button("input", "Add photo", "upload_photo", {"clarification_id": cid})
        case _:
            components.append(
                {
                    "id": "input",
                    "component": "TextField",
                    "label": "Answer",
                    "value": {"path": "/text"},
                    "variant": "longText",
                }
            )
    children.append("input")
    if q.kind != "request_photo":
        components += _button("submit", "Send", "submit_response", submit | {"unknown": False})
        children.append("submit")
    unknown = {"clarification_id": cid, "choice_ids": [], "text": None, "unknown": True}
    components += _button("unknown", "I don't know", "submit_response", unknown, variant="borderless")
    children.append("unknown")
    components.insert(0, {"id": "root", "component": "Column", "children": children})
    return [
        {"version": VERSION, "createSurface": {"surfaceId": surface, "catalogId": BASIC_CATALOG}},
        {"version": VERSION, "updateComponents": {"surfaceId": surface, "components": components}},
        {
            "version": VERSION,
            "updateDataModel": {"surfaceId": surface, "path": "/", "value": {"choice_ids": [], "text": ""}},
        },
    ]
