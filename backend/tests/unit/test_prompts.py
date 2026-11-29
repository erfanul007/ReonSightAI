"""Prompt templates stay loadable and in step with the ontology the resolver groups by."""

import pytest

from reonsight.knowledge.ontology import ENTITY_TYPES
from reonsight.pipeline import prompts
from reonsight.pipeline.graph import prompt_versions


def test_every_prompt_loads_with_a_version():
    assert all("@" in v for v in prompt_versions().values())


@pytest.mark.parametrize("name", ["vision", "video", "transcript"])
def test_extraction_prompts_name_every_entity_type(name):
    # an observation typed outside the ontology lands in the wrong resolution group (resolver.group_of)
    _, text = prompts.load(name)
    assert [t for t in ENTITY_TYPES if t != "site" and t not in text] == []
