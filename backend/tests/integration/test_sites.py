import pytest
from sqlalchemy.exc import IntegrityError

from reonsight.checklists import service as checklists
from reonsight.db.models import Evidence, User, Visit
from reonsight.sites import service as sites

pytestmark = [pytest.mark.integration, pytest.mark.anyio]


async def make_user(db, email="pro@example.test"):
    user = User(email=email, display_name="Pro", password_hash="x")
    db.add(user)
    await db.flush()
    return user


async def test_site_with_example_checklist_starts_missing(db):
    user = await make_user(db)
    site = await sites.create_site(db, name="House", address=None, owner_id=user.id)
    row = await checklists.instantiate(db, site.id, None)
    await db.commit()

    state = await checklists.load_state(db, row)
    assert sum(1 for _ in state.checklist.items()) == 76
    fillable = {"Radio", "Checkbox", "Freetext", "Image"}
    assert len(state.rows) == sum(1 for i in state.checklist.items() if i.type in fillable)
    assert {r.status for r in state.rows.values()} == {"missing"}
    assert state.readiness.ready is False
    assert await sites.list_sites_for(db, user.id) == [site]
    assert await sites.is_member(db, site.id, user.id)


async def test_revision_bumps(db):
    user = await make_user(db)
    site = await sites.create_site(db, name="House", address=None, owner_id=user.id)
    site = await sites.bump_revision(db, site.id)
    assert (site.revision, site.input_revision) == (1, 0)
    site = await sites.bump_revision(db, site.id, input_changed=True)
    assert (site.revision, site.input_revision) == (2, 1)


async def test_cross_site_link_is_rejected_by_the_database(db):
    user = await make_user(db)
    a = await sites.create_site(db, name="A", address=None, owner_id=user.id)
    b = await sites.create_site(db, name="B", address=None, owner_id=user.id)
    visit_in_a = await sites.create_visit(db, a.id, label="Visit")
    await db.commit()
    db.add(
        Evidence(
            site_id=b.id,
            visit_id=visit_in_a.id,
            source_id="photo-01",
            kind="photo",
            content_type="image/jpeg",
            size_bytes=1,
            sha256="0" * 64,
            uploaded_by="professional",
        )
    )
    with pytest.raises(IntegrityError, match="fk_evidence_site_id_visit_id_visits"):
        await db.flush()
    await db.rollback()
    assert isinstance(visit_in_a, Visit)
