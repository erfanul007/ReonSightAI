"""Private evidence directory: generated keys only, staged write, hash, atomic rename."""

import hashlib
import os
from collections.abc import AsyncIterator
from dataclasses import dataclass
from pathlib import Path
from uuid import UUID, uuid4

from reonsight.evidence.errors import EvidenceRejected
from reonsight.settings import get_settings


@dataclass(frozen=True)
class Staged:
    path: Path
    sha256: str
    size_bytes: int


def root() -> Path:
    return Path(get_settings().evidence_storage_path)


async def stage(chunks: AsyncIterator[bytes], max_bytes: int) -> Staged:
    staging = root() / ".staging"
    staging.mkdir(parents=True, exist_ok=True)
    path = staging / uuid4().hex
    digest, size = hashlib.sha256(), 0
    try:
        with path.open("wb") as out:
            async for chunk in chunks:
                size += len(chunk)
                if size > max_bytes:
                    raise EvidenceRejected("too_large", f"File exceeds {max_bytes // (1024 * 1024)} MB.", 413)
                digest.update(chunk)
                out.write(chunk)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return Staged(path, digest.hexdigest(), size)


def commit(staged: Staged, site_id: UUID) -> str:
    """Move a staged file to its final generated key; returns the key."""
    key = f"{site_id}/{uuid4().hex}"
    final = root() / key
    final.parent.mkdir(parents=True, exist_ok=True)
    os.replace(staged.path, final)
    return key


def discard(staged: Staged) -> None:
    staged.path.unlink(missing_ok=True)


def path_for(key: str) -> Path:
    path = (root() / key).resolve()
    if not path.is_relative_to(root().resolve()):  # keys are generated, but never trust a stored path
        raise EvidenceRejected("not_found", "Not found.", 404)
    return path
