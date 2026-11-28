"""config/models.yaml loader (AGENT_WORKFLOWS §7). ${VAR} is resolved from the environment, explicitly."""

import os
import re
from functools import lru_cache
from pathlib import Path

import yaml
from pydantic import BaseModel, Field

from reonsight.settings import REPO_ROOT, get_settings

CONFIG_PATH = REPO_ROOT / "config/models.yaml"
_VAR = re.compile(r"\$\{([A-Z0-9_]+)\}")


class TaskConfig(BaseModel):
    model: str | None = None
    timeout_seconds: float | None = None
    max_retries: int | None = None


class Defaults(BaseModel):
    model: str
    timeout_seconds: float = 90
    max_retries: int = 2


class Execution(BaseModel):
    max_concurrent_requests: int = Field(4, ge=1)
    max_verification_rounds: int = Field(2, ge=1)
    max_model_calls_per_run: int = Field(80, ge=1)


class Routing(BaseModel):
    defaults: Defaults
    tasks: dict[str, TaskConfig]
    execution: Execution

    def for_task(self, task: str) -> Defaults:
        if task not in self.tasks:
            raise KeyError(f"unknown model task {task!r}; add it to config/models.yaml")
        override = self.tasks[task].model_dump(exclude_none=True)
        return self.defaults.model_copy(update=override)


def _resolve(value, env: dict[str, str]):
    if isinstance(value, str):

        def sub(match: re.Match) -> str:
            name = match.group(1)
            if not env.get(name):
                raise ValueError(f"config/models.yaml needs {name}")
            return env[name]

        return _VAR.sub(sub, value)
    if isinstance(value, dict):
        return {k: _resolve(v, env) for k, v in value.items()}
    if isinstance(value, list):
        return [_resolve(v, env) for v in value]
    return value


def load_routing(path: Path = CONFIG_PATH, env: dict[str, str] | None = None) -> Routing:
    if env is None:
        env = {**os.environ, "AI_DEFAULT_MODEL": get_settings().ai_default_model}
    raw = yaml.safe_load(path.read_text()) or {}
    raw["tasks"] = {k: v or {} for k, v in (raw.get("tasks") or {}).items()}
    return Routing.model_validate(_resolve(raw, env))


@lru_cache
def get_routing() -> Routing:
    return load_routing()
