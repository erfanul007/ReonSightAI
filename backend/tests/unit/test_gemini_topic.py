"""D47: a thought summary becomes a short topic line; IDs and markup never reach the screen."""

import pytest

from reonsight.integrations.gemini import topic

pytestmark = pytest.mark.unit


@pytest.mark.parametrize(
    ("thought", "expected"),
    [
        ("**Identifying Key Blockers**\n\nI've identified item `2dd18f63`...", "Identifying Key Blockers"),
        ("Checking the roof evidence.\nThen the sources.", "Checking the roof evidence."),
        ("  \n ", None),
        ("**" + "x" * 200 + "**", None),
    ],
)
def test_topic_is_the_headline_or_first_line(thought, expected):
    assert topic(thought) == expected
