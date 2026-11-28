"""Tavily web search (FR-12, D30): one POST; results are external references, never site evidence."""

from typing import Protocol

import httpx

URL = "https://api.tavily.com/search"


class SearchError(Exception):
    pass


class WebSearch(Protocol):
    async def search(self, query: str, max_results: int = 3) -> list[dict]:
        """[{title, url, content}]"""
        ...


class TavilyClient:
    def __init__(self, api_key: str):
        self._key = api_key

    async def search(self, query: str, max_results: int = 3) -> list[dict]:
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                r = await client.post(
                    URL,
                    headers={"Authorization": f"Bearer {self._key}"},
                    json={"query": query, "max_results": max_results, "search_depth": "basic"},
                )
        except httpx.HTTPError as exc:
            raise SearchError(f"Tavily unreachable: {type(exc).__name__}") from None
        if r.status_code != 200:
            raise SearchError(f"Tavily HTTP {r.status_code}")
        return r.json().get("results", [])[:max_results]
