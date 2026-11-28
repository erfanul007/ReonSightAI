"""Fake SMS sender at the SmsSender boundary (D30)."""


class FakeSms:
    def __init__(self):
        self.sent: list[tuple[str, str]] = []

    async def send(self, to: str, text: str) -> str:
        self.sent.append((to, text))
        return f"msg-{len(self.sent)}"
