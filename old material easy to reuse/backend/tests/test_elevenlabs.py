import httpx

from app.integrations import elevenlabs


class _MockResponse:
    def __init__(self, status_code: int, text: str = "", content: bytes = b"") -> None:
        self.status_code = status_code
        self.text = text
        self.content = content

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            request = httpx.Request("POST", "https://api.elevenlabs.io/v1/text-to-speech/test")
            response = httpx.Response(self.status_code, request=request, text=self.text)
            raise httpx.HTTPStatusError("mock error", request=request, response=response)


class _MockClient:
    def __init__(self, *args, **kwargs) -> None:
        self.calls: list[str] = []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        return None

    def post(self, url: str, headers=None, json=None):
        self.calls.append(url)
        if url.endswith("/blocked-library-voice/stream"):
            return _MockResponse(
                402,
                '{"detail":{"code":"paid_plan_required","message":"Free users cannot use library voices via the API."}}',
            )
        if url.endswith("/JBFqnCBsd6RMkjVDRZzb/stream"):
            return _MockResponse(200, content=b"fake-mp3")
        return _MockResponse(500, text="unexpected url")


def test_elevenlabs_free_tier_voice_fallback(monkeypatch) -> None:
    monkeypatch.setattr(elevenlabs.settings, "elevenlabs_api_key", "test-key")
    monkeypatch.setattr(elevenlabs.settings, "elevenlabs_model_id", "eleven_v3")
    monkeypatch.setattr(elevenlabs.settings, "elevenlabs_voice_id", "blocked-library-voice")
    monkeypatch.setattr(elevenlabs.settings, "elevenlabs_free_tier_voice_id", "JBFqnCBsd6RMkjVDRZzb")
    monkeypatch.setattr(elevenlabs.httpx, "Client", _MockClient)

    result = elevenlabs.synthesize_with_elevenlabs(
        "Salut, je suis DiaBuddy.",
        emotion_tag="encouraging",
        speech_style="friendly_positive",
    )

    assert result["audio_base64"] is not None
    assert result["mode"] == "free_tier_voice_fallback"
    assert result["request_payload"]["model_id"] == "eleven_v3"
    assert result["request_payload"]["voice_id"] == "JBFqnCBsd6RMkjVDRZzb"
    assert result["request_payload"]["text"] == (
        "[encouraging] [friendly_positive] [tunisian arabic dialect] "
        "Salut, je suis DiaBuddy. [tunisian arabic dialect]"
    )
    assert result["request_payload"]["language_code"] == "ar"
    assert result["request_payload"]["apply_text_normalization"] == "on"
    assert result["request_payload"]["voice_settings"]["stability"] == 1.0
    assert set(result["request_payload"]["voice_settings"].keys()) == {"stability"}


def test_elevenlabs_preserves_line_breaks_in_normalized_text() -> None:
    payload = elevenlabs._build_base_payload(
        "Salut,\n   je suis DiaBuddy.\n\nComment ca va?",
        emotion_tag="encouraging",
        speech_style="friendly_positive",
    )

    assert payload["text"] == (
        "[encouraging] [friendly_positive] [tunisian arabic dialect] "
        "Salut,\nje suis DiaBuddy.\nComment ca va? [tunisian arabic dialect]"
    )
