import pytest
from google.genai import errors
from pydantic import BaseModel

from reonsight.integrations import gemini
from reonsight.integrations.model import ModelAuthError, ModelSchemaError, ModelUnavailable, Text
from reonsight.pipeline.routing import CONFIG_PATH, load_routing
from tests.fakes.model import MALFORMED, ScriptedModel

pytestmark = [pytest.mark.unit, pytest.mark.anyio]

ENV = {"AI_DEFAULT_MODEL": "gemini-test"}


class Answer(BaseModel):
    value: str


def test_routing_resolves_env_and_task_defaults():
    routing = load_routing(CONFIG_PATH, ENV)
    assert routing.for_task("vision").model == "gemini-test"
    assert routing.execution.max_model_calls_per_run == 80
    with pytest.raises(KeyError):
        routing.for_task("nope")


def test_routing_requires_its_variables():
    with pytest.raises(ValueError, match="AI_DEFAULT_MODEL"):
        load_routing(CONFIG_PATH, {})


def api_error(code: int) -> errors.APIError:
    return errors.APIError(code, {"error": {"code": code, "message": "x", "status": "X"}})


@pytest.mark.parametrize(("code", "transient"), [(429, True), (503, True), (400, False), (401, False)])
def test_retry_classification(code, transient):
    assert gemini.is_transient(api_error(code)) is transient
    assert gemini.is_transient(TimeoutError())


class _Resp:
    def __init__(self, text):
        self.text, self.candidates = text, []


def client_with(responses, monkeypatch):
    routing = load_routing(CONFIG_PATH, ENV)
    client = gemini.GeminiClient("test-key", routing)
    calls = []

    async def fake_generate(**kwargs):
        calls.append(kwargs)
        item = responses.pop(0)
        if isinstance(item, BaseException):
            raise item
        return _Resp(item)

    monkeypatch.setattr(client._client.aio.models, "generate_content", fake_generate)
    monkeypatch.setattr(gemini.asyncio, "sleep", _no_sleep)
    return client, calls


async def _no_sleep(_):
    return None


async def call(client):
    return await client.generate(task="vision", key="photo-01", system="s", parts=[Text("x")], schema=Answer)


async def test_transient_errors_are_retried_then_succeed(monkeypatch):
    client, calls = client_with([api_error(503), api_error(429), '{"value": "ok"}'], monkeypatch)
    assert (await call(client)).value == "ok"
    assert len(calls) == 3
    assert calls[0]["config"].automatic_function_calling.disable is True


async def test_retries_are_bounded(monkeypatch):
    client, calls = client_with([api_error(503)] * 3, monkeypatch)
    with pytest.raises(ModelUnavailable):
        await call(client)
    assert len(calls) == 3  # 1 + max_retries (2)


async def test_auth_and_schema_errors_are_not_retried(monkeypatch):
    client, calls = client_with([api_error(401)], monkeypatch)
    with pytest.raises(ModelAuthError):
        await call(client)
    client, calls = client_with(['{"wrong": 1}'], monkeypatch)
    with pytest.raises(ModelSchemaError):
        await call(client)
    assert len(calls) == 1


async def test_fake_fails_on_unscripted_calls_and_plays_entries():
    fake = ScriptedModel({("vision", "photo-01"): [{"value": "a"}, MALFORMED]})
    assert (await call(fake)).value == "a"
    with pytest.raises(ModelSchemaError):
        await call(fake)
    with pytest.raises(AssertionError, match="unexpected model call"):
        await fake.generate(task="vision", key="photo-02", system="", parts=[], schema=Answer)
