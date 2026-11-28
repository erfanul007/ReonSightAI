from reonsight.integrations.model import ModelClient, ModelError, Part, T, VideoFile


class BudgetExhausted(ModelError):
    """max_model_calls_per_run reached: the run publishes what is coherent and ends partial."""


class BudgetedModel:
    """Counts and caps model calls for one run (AGENT_WORKFLOWS §7)."""

    def __init__(self, inner: ModelClient, max_calls: int):
        self.inner, self.max_calls, self.calls = inner, max_calls, 0

    async def generate(self, *, task: str, key: str, system: str, parts: list[Part], schema: type[T]) -> T:
        if self.calls >= self.max_calls:
            raise BudgetExhausted(f"{task}/{key}: call budget of {self.max_calls} used")
        self.calls += 1
        return await self.inner.generate(task=task, key=key, system=system, parts=parts, schema=schema)

    async def upload_video(self, *, key: str, path: str, mime_type: str) -> VideoFile:
        return await self.inner.upload_video(key=key, path=path, mime_type=mime_type)
