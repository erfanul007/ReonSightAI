"""Photo-quality findings (FR-06, spec decision 5): built in code from what the vision stage reported."""

from reonsight.pipeline.validate import FindingCandidate


def findings(sources, extractions) -> list[FindingCandidate]:
    """One non-blocking `quality` finding per photo with issues, for every photo (cached ones too), so an
    initial run never retracts it."""
    out = []
    for source in sources:
        ex = extractions.get(source.source_id)
        if source.kind != "photo" or ex is None or not ex.quality_issues:
            continue
        issues = ", ".join(dict.fromkeys(i.strip().lower() for i in ex.quality_issues))
        out.append(
            FindingCandidate(
                kind="quality",
                severity="info",
                trigger=f"quality|{source.source_id}",  # fingerprint subject; not a readiness trigger
                blocks_readiness=False,
                title=f"{source.source_id}: photo quality ({issues})"[:200],
                detail=f"The photo may not show enough detail: {issues}.",
                item_ids=[],
                entity_ids=[],
                assertion_ids=[],
                evidence=[
                    {
                        "evidence_id": str(source.evidence_id),
                        "source_id": source.source_id,
                        "locator": {"type": "whole_image"},
                    }
                ],
                established=True,
                next_action="Request a retake",
                source_kind="visual_observation",
            )
        )
    return out
