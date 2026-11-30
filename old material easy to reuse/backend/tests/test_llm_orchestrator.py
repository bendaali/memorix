from app.schemas.common import Language, RiskLevel
import app.services.llm_orchestrator as orchestrator


def test_sanitize_provider_reply_truncates_at_sentence_boundary() -> None:
    raw = "This sentence is safe. " * 120
    cleaned = orchestrator._sanitize_provider_reply(raw)
    assert len(cleaned) <= orchestrator._MAX_REPLY_CHARS
    assert cleaned.endswith(".")
    assert not cleaned.endswith("...")


def test_truncate_reply_text_falls_back_to_word_boundary() -> None:
    raw = " ".join(["token"] * 300)
    cleaned = orchestrator._truncate_reply_text(raw, max_chars=120)
    assert cleaned.endswith("...")
    assert len(cleaned) <= 123
    assert not cleaned.endswith(" ...")


def test_sanitize_provider_reply_cleans_dangling_separator_after_marker() -> None:
    raw = "Je suis DiaBuddy, votre , translation for context: I am DiaBuddy."
    cleaned = orchestrator._sanitize_provider_reply(raw)
    assert cleaned == "Je suis DiaBuddy, votre"


def test_generate_assistant_message_incomplete_provider_reply_uses_template(monkeypatch) -> None:
    monkeypatch.setattr(
        orchestrator,
        "_request_provider_reply",
        lambda **kwargs: {"model": "gemini-2.5-flash", "text": "Je suis DiaBuddy, votre ,", "finish_reason": "STOP"},
    )
    result = orchestrator.generate_assistant_message(
        user_message="hello",
        language=Language.FR,
        risk_level=RiskLevel.GREEN,
        rag_sources=[],
    )
    assert result["query_type"] == "small_talk"
    assert result["reply_text"].startswith("Bonjour, je suis DiaBuddy.")
    assert result["fallback_used"] is True
    assert result["model_used"].endswith(":incomplete_reply_fallback")


def test_generate_assistant_message_without_punctuation_does_not_fallback(monkeypatch) -> None:
    # Some LLM responses may omit a final period; these should still be accepted if long enough.
    monkeypatch.setattr(
        orchestrator,
        "_request_provider_reply",
        lambda **kwargs: {"model": "gemini-2.5-flash", "text": "tout va bien merci je continue a suivre mes habitudes", "finish_reason": "STOP"},
    )
    result = orchestrator.generate_assistant_message(
        user_message="hello",
        language=Language.FR,
        risk_level=RiskLevel.GREEN,
        rag_sources=[],
    )
    assert result["query_type"] == "small_talk"
    assert result["fallback_used"] is False
    assert result["reply_text"].startswith("tout va bien merci")


def test_request_provider_reply_retries_on_max_tokens(monkeypatch) -> None:
    seen_tokens: list[int] = []

    def fake_generate_google_reply(*, prompt, language, system_instruction, temperature, max_output_tokens):
        seen_tokens.append(max_output_tokens)
        if len(seen_tokens) == 1:
            return {"model": "gemini-2.5-flash", "text": "partial", "finish_reason": "MAX_TOKENS"}
        return {"model": "gemini-2.5-flash", "text": "complete.", "finish_reason": "STOP"}

    monkeypatch.setattr(orchestrator, "generate_google_reply", fake_generate_google_reply)
    reply = orchestrator._request_provider_reply(
        prompt="hello",
        language=Language.FR,
        risk_level=RiskLevel.GREEN,
        is_small_talk=True,
        has_evidence=False,
    )
    assert reply is not None
    assert reply["text"] == "complete."
    assert seen_tokens == [orchestrator._DEFAULT_MAX_OUTPUT_TOKENS, orchestrator._RETRY_MAX_OUTPUT_TOKENS]


def test_generate_assistant_message_tn_small_talk_fallback_not_cut(monkeypatch) -> None:
    monkeypatch.setattr(orchestrator, "_request_provider_reply", lambda **kwargs: None)
    result = orchestrator.generate_assistant_message(
        user_message="hello",
        language=Language.TN,
        risk_level=RiskLevel.GREEN,
        rag_sources=[],
    )
    assert result["query_type"] == "small_talk"
    assert len(result["reply_text"]) > 10
