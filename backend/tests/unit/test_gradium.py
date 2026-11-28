import json

import pytest

from reonsight.integrations.gradium import SttError, sentences

pytestmark = pytest.mark.unit


def word(text, t):
    return json.dumps({"type": "text", "text": text, "start_s": t, "stream_id": 0})


def test_words_group_into_sentences_with_their_start_time():
    lines = [
        json.dumps({"type": "ready"}),
        word("the", 0.0),
        json.dumps({"type": "step", "vad": []}),
        word("fuse", 0.2),
        word("is", 0.4),
        word("63A.", 0.6),
        json.dumps({"type": "end_text", "stop_s": 0.9}),
        word("Wooden", 1.5),
        word("board", 1.8),
        "",
    ]
    assert sentences(lines) == [(0.0, "the fuse is 63A."), (1.5, "Wooden board")]


def test_error_message_raises():
    with pytest.raises(SttError):
        sentences([json.dumps({"type": "error", "message": "bad audio"})])
