"""Fake speech-to-text at the SpeechToText boundary (D30)."""

from reonsight.integrations.gradium import SttError


class FakeStt:
    def __init__(self, sentences=None, fail: bool = False):
        self.sentences = sentences or [(0.0, "The main fuse is 63 amps."), (2.1, "The board is wooden.")]
        self.fail = fail
        self.calls: list[int] = []  # WAV sizes received

    async def transcribe(self, wav: bytes, language: str = "en") -> list[tuple[float, str]]:
        self.calls.append(len(wav))
        if self.fail:
            raise SttError("Gradium HTTP 503")
        return self.sentences
