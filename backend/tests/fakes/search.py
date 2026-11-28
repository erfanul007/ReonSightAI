"""Fake web search at the WebSearch boundary (D30)."""


class FakeSearch:
    def __init__(self):
        self.queries: list[str] = []

    async def search(self, query: str, max_results: int = 3) -> list[dict]:
        self.queries.append(query)
        return [
            {"title": f"Datasheet {i}", "url": f"https://example.test/{i}", "content": "x " * 400}
            for i in range(max_results)
        ] + [{"title": "no scheme", "url": "javascript:alert(1)", "content": ""}]
