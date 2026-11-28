import asyncio
from collections import defaultdict
from uuid import UUID

# One analysis per site at a time (ARCHITECTURE §7). In-process: the app is a single process (D2).
_locks: defaultdict[UUID, asyncio.Lock] = defaultdict(asyncio.Lock)


def site_lock(site_id: UUID) -> asyncio.Lock:
    return _locks[site_id]
