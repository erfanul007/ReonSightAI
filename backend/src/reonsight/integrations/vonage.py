"""Vonage SMS API (FR-26, D30): one form POST, sent only after a professional approved the text."""

from typing import Protocol

import httpx

URL = "https://rest.nexmo.com/sms/json"


class SmsError(Exception):
    pass


class SmsSender(Protocol):
    async def send(self, to: str, text: str) -> str:
        """Returns the provider message ID. `to` is E.164 with the leading +."""
        ...


class VonageSms:
    def __init__(self, api_key: str, api_secret: str, sender: str):
        self._auth = {"api_key": api_key, "api_secret": api_secret}
        self._from = sender

    async def send(self, to: str, text: str) -> str:
        form = self._auth | {"from": self._from, "to": to.lstrip("+"), "text": text}
        if any(ord(c) > 127 for c in text):
            form["type"] = "unicode"
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                r = await client.post(URL, data=form)
        except httpx.HTTPError as exc:
            raise SmsError(f"Vonage unreachable: {type(exc).__name__}") from None
        if r.status_code != 200:
            raise SmsError(f"Vonage HTTP {r.status_code}")
        message = (r.json().get("messages") or [{}])[0]
        if message.get("status") != "0":
            raise SmsError(f"Vonage status {message.get('status')}: {message.get('error-text', 'unknown')}")
        return str(message.get("message-id", ""))
