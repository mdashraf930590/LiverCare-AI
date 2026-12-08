from dataclasses import dataclass
import time
from typing import Any

import httpx

from app.core.config import get_settings


@dataclass
class LLMResult:
    content: str
    provider: str
    model: str
    token_usage: int
    latency_ms: float
    fallback_used: bool = False


class LLMProvider:
    """Configurable LLM provider supporting mock, local Ollama, and approved OpenAI-compatible endpoints."""

    def __init__(self):
        self.settings = get_settings()

    def generate_clinical_synthesis(
        self,
        *,
        prompt: str,
        contains_phi: bool,
        deterministic_fallback: str,
    ) -> LLMResult:
        start = time.perf_counter()
        provider = self.settings.LLM_PROVIDER
        model = self.settings.LLM_MODEL

        # Enforce institutional PHI guardrail before any external call
        if provider == "openai_compatible":
            if contains_phi and not self.settings.ALLOW_EXTERNAL_LLM_PHI:
                elapsed = round((time.perf_counter() - start) * 1000, 1)
                return LLMResult(
                    content=deterministic_fallback,
                    provider="mock_phi_guard",
                    model="livercare-local-synthesis-guard",
                    token_usage=max(64, len(deterministic_fallback.split()) * 2),
                    latency_ms=elapsed,
                    fallback_used=True,
                )
            if self.settings.LLM_BASE_URL and self.settings.LLM_API_KEY:
                for _attempt in range(2):
                    try:
                        with httpx.Client(timeout=12.0) as client:
                            resp = client.post(
                                f"{self.settings.LLM_BASE_URL.rstrip('/')}/chat/completions",
                                headers={"Authorization": f"Bearer {self.settings.LLM_API_KEY}"},
                                json={
                                    "model": model,
                                    "messages": [
                                        {
                                            "role": "system",
                                            "content": "You are a liver hospital clinical assistant. Never fabricate facts. Distinguish source-derived facts, missing info, and clinician review items.",
                                        },
                                        {"role": "user", "content": prompt},
                                    ],
                                    "temperature": 0.1,
                                },
                            )
                            resp.raise_for_status()
                            data = resp.json()
                            text = data["choices"][0]["message"]["content"]
                            tokens = int(data.get("usage", {}).get("total_tokens", len(text.split()) * 2))
                            elapsed = round((time.perf_counter() - start) * 1000, 1)
                            return LLMResult(
                                content=text,
                                provider=provider,
                                model=model,
                                token_usage=tokens,
                                latency_ms=elapsed,
                            )
                    except Exception:
                        continue

        elif provider == "ollama" and self.settings.LLM_BASE_URL:
            try:
                with httpx.Client(timeout=12.0) as client:
                    resp = client.post(
                        f"{self.settings.LLM_BASE_URL.rstrip('/')}/api/generate",
                        json={"model": model, "prompt": prompt, "stream": False},
                    )
                    resp.raise_for_status()
                    text = resp.json().get("response", "").strip()
                    if text:
                        elapsed = round((time.perf_counter() - start) * 1000, 1)
                        return LLMResult(
                            content=text,
                            provider="ollama",
                            model=model,
                            token_usage=len(text.split()) * 2,
                            latency_ms=elapsed,
                        )
            except Exception:
                pass

        elapsed = round((time.perf_counter() - start) * 1000, 1)
        return LLMResult(
            content=deterministic_fallback,
            provider="mock",
            model=model,
            token_usage=max(80, len(deterministic_fallback.split()) * 2),
            latency_ms=elapsed,
        )
