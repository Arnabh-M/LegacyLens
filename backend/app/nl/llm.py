"""LLM client (BUILD_PLAN 5, D-001, D-049): one small OpenAI-compatible JSON client.

Groq is the default. Groq, Gemini, OpenRouter and Ollama all speak the OpenAI chat format, so one
client covers them; only `LLM_BASE_URL` and `LLM_MODEL` change. No SDK: a single httpx POST.

`NullLLMClient` is used when no key is set (or `LLM_PROVIDER=none`): callers check `enabled` and
fall back to templates and rule-based explanations, so the app never depends on the LLM.
The API key is only ever placed in the Authorization header: never logged, never returned.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any, Protocol

import httpx

from app.config import get_settings

log = logging.getLogger("legacylens.llm")


class LLMError(RuntimeError):
    """The LLM couldn't give a usable answer. The message is safe to show to the user."""


class LLMClient(Protocol):
    enabled: bool
    provider: str
    model: str

    async def complete_json(self, system: str, user: str, max_tokens: int = 1500) -> dict[str, Any]:
        """Ask for one JSON object. Raises LLMError."""
        ...


class NullLLMClient:
    """No LLM configured: every caller takes its no-AI path."""

    enabled = False
    provider = "none"
    model = ""

    async def complete_json(self, system: str, user: str, max_tokens: int = 1500) -> dict[str, Any]:
        raise LLMError("AI is off: no LLM key is set")


def parse_json(text: str) -> dict[str, Any]:
    """The model's reply -> a JSON object. Tolerates ```json fences and text around the object."""
    t = text.strip()
    fenced = re.search(r"```(?:json)?\s*(\{.*\})\s*```", t, re.S)
    if fenced:
        t = fenced.group(1)
    elif not t.startswith("{"):
        start, end = t.find("{"), t.rfind("}")
        if start < 0 or end <= start:
            raise LLMError("The AI's answer wasn't in the expected format")
        t = t[start:end + 1]
    try:
        out = json.loads(t)
    except json.JSONDecodeError as exc:
        raise LLMError("The AI's answer wasn't in the expected format") from exc
    if not isinstance(out, dict):
        raise LLMError("The AI's answer wasn't in the expected format")
    return out


class OpenAICompatibleClient:
    """POST {base}/chat/completions with JSON mode, temperature 0, one retry on 429/5xx."""

    enabled = True

    def __init__(self, base_url: str, model: str, api_key: str, provider: str,
                 timeout_s: float = 25.0, transport: httpx.AsyncBaseTransport | None = None):
        self.url = base_url.rstrip("/") + "/chat/completions"
        self.model = model
        self.provider = provider
        self._key = api_key.strip()
        self._timeout = timeout_s
        self._transport = transport

    def _body(self, system: str, user: str, max_tokens: int) -> dict[str, Any]:
        body: dict[str, Any] = {
            "model": self.model, "temperature": 0, "max_tokens": max_tokens,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "system", "content": system},
                         {"role": "user", "content": user}],
        }
        if "gpt-oss" in self.model:  # a reasoning model: keep its thinking short and hidden
            body["reasoning_effort"] = "low"
        return body

    async def complete_json(self, system: str, user: str, max_tokens: int = 1500) -> dict[str, Any]:
        headers = {"Authorization": f"Bearer {self._key}"} if self._key else {}
        body = self._body(system, user, max_tokens)
        async with httpx.AsyncClient(timeout=self._timeout, transport=self._transport) as client:
            for attempt in (1, 2):
                try:
                    r = await client.post(self.url, json=body, headers=headers)
                except httpx.TimeoutException as exc:
                    raise LLMError("The AI service took too long to answer") from exc
                except httpx.HTTPError as exc:
                    raise LLMError("The AI service couldn't be reached") from exc
                if r.status_code == 200:
                    break
                if attempt == 1 and (r.status_code == 429 or r.status_code >= 500):
                    await asyncio.sleep(retry_wait(r))
                    continue
                log.warning("LLM call failed: HTTP %s", r.status_code)  # never the body or key
                raise LLMError(_status_text(r.status_code))
        try:
            content = r.json()["choices"][0]["message"]["content"] or ""
        except (KeyError, IndexError, ValueError) as exc:
            raise LLMError("The AI's answer wasn't in the expected format") from exc
        return parse_json(content)


MAX_WAIT_S = 8.0


def retry_wait(r: httpx.Response) -> float:
    """Seconds to wait before the one retry: the server's Retry-After (Groq sends it on 429,
    the free tier allows 8k tokens a minute) capped at 8 s, else 1.5 s."""
    try:
        return min(max(float(r.headers.get("retry-after", "")), 0.5), MAX_WAIT_S)
    except ValueError:
        return 1.5


def _status_text(code: int) -> str:
    if code in (401, 403):
        return "The AI service refused the key (check LLM_API_KEY in backend/.env)"
    if code == 404:
        return "The AI model wasn't found (check LLM_MODEL in backend/.env)"
    if code == 429:
        return "The AI service is rate-limiting us (free tier); try again in a minute"
    if code == 413:
        return "The question needed more context than the AI accepts"
    return f"The AI service had a problem (HTTP {code})"


def model_label(llm: LLMClient) -> str:
    """'Groq · openai/gpt-oss-120b', shown on AI-written cards and explanations."""
    provider = {"groq": "Groq", "openai_compatible": "AI"}.get(llm.provider, llm.provider)
    return f"{provider} · {llm.model}"


_override: LLMClient | None = None


def set_llm(client: LLMClient | None) -> None:
    """Tests swap in a fake client (None restores the configured one)."""
    global _override
    _override = client


def get_llm() -> LLMClient:
    if _override is not None:
        return _override
    s = get_settings()
    if not s.llm_enabled:
        return NullLLMClient()
    return OpenAICompatibleClient(s.llm_url, s.llm_model, s.llm_api_key, s.llm_provider,
                                  s.llm_timeout_s)
