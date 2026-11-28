"""Versioned prompt templates. The first line of each file is `version: <n>`."""

from functools import cache
from pathlib import Path

_DIR = Path(__file__).parent


@cache
def load(name: str) -> tuple[str, str]:
    """Returns (version, text) of a template; the baseline is prepended to every role prompt."""
    head, _, body = (_DIR / f"{name}.md").read_text().partition("\n")
    if not head.startswith("version:"):
        raise ValueError(f"prompt {name} lacks a version line")
    return f"{name}@{head.split(':', 1)[1].strip()}", body.strip()


def system(name: str) -> tuple[str, str]:
    version, text = load(name)
    _, baseline = load("baseline")
    return version, f"{baseline}\n\n{text}"
