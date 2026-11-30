import os

from fastapi.testclient import TestClient
import pyotp

os.environ.setdefault("DIABUDDY_DATABASE_URL", "sqlite:///./test_contract.db")
os.environ.setdefault("DIABUDDY_USE_REDIS", "false")
os.environ.setdefault("DIABUDDY_DEMO_SOURCE_PROPOSAL_ENABLED", "true")

from app.core.security import create_access_token
from app.db.bootstrap import init_database
from app.main import app

init_database()
client = TestClient(app)


def _auth_headers() -> dict[str, str]:
    req = client.post("/v1/auth/totp/setup", json={"phone": "+21611112222", "eula_accepted": True})
    request_id = req.json()["data"]["request_id"]
    secret = req.json()["data"]["totp_secret_debug"]
    verify = client.post(
        "/v1/auth/totp/verify",
        json={"request_id": request_id, "totp_code": pyotp.TOTP(secret).now(), "pin": "1234"},
    )
    token = verify.json()["data"]["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _auth_bundle(phone: str = "+21611112222") -> dict:
    req = client.post("/v1/auth/totp/setup", json={"phone": phone, "eula_accepted": True})
    request_id = req.json()["data"]["request_id"]
    secret = req.json()["data"]["totp_secret_debug"]
    verify = client.post(
        "/v1/auth/totp/verify",
        json={"request_id": request_id, "totp_code": pyotp.TOTP(secret).now(), "pin": "1234"},
    )
    return verify.json()["data"]


def _admin_headers() -> dict[str, str]:
    token = create_access_token(subject="admin:test", role="admin")
    return {"Authorization": f"Bearer {token}"}


def test_healthz() -> None:
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json()["success"] is True
    assert response.headers["x-content-type-options"] == "nosniff"


def test_demo_console_available() -> None:
    response = client.get("/demo")
    assert response.status_code == 200


def test_auth_session_and_admin_role_contract() -> None:
    patient = _auth_bundle("+21611112222")
    assert patient["role"] == "patient"
    assert "phone" in patient
    patient_session = client.get(
        "/v1/auth/session",
        headers={"Authorization": f"Bearer {patient['access_token']}"},
    )
    assert patient_session.status_code == 200
    assert patient_session.json()["data"]["session"]["role"] == "patient"

    admin = _auth_bundle("+21695532551")
    assert admin["role"] == "admin"
    assert admin["web_admin_url"] is not None


def test_glucose_endpoint_contract() -> None:
    headers = _auth_headers()
    create = client.post(
        "/v1/glucose/readings",
        headers=headers,
        json={"value_mg_dl": 95, "window": "FASTING_DAY", "source": "manual"},
    )
    assert create.status_code == 200
    list_resp = client.get("/v1/glucose/readings", headers=headers)
    assert list_resp.status_code == 200
    assert list_resp.json()["data"]["count"] >= 1


def test_glucose_photo_ocr_raw_text_contract() -> None:
    headers = _auth_headers()
    response = client.post(
        "/v1/glucose/photo-ocr",
        headers=headers,
        json={"raw_text": "Glycemie 118 mg/dL", "window": "FASTING_DAY"},
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["reading"]["value_mg_dl"] == 118.0
    assert data["ocr"]["matched_text"]
    assert data["ocr"]["unit"] == "mg/dL"


def test_glucose_photo_ocr_image_contract(monkeypatch) -> None:
    from app.api.v1 import glucose as glucose_module
    from app.services.glucose_ocr import GlucoseOCRResult

    headers = _auth_headers()
    monkeypatch.setattr(
        glucose_module,
        "extract_glucose_value_from_image_base64",
        lambda _: GlucoseOCRResult(
            value_mg_dl=115.2,
            raw_text="Resultat 6.4 mmol/L",
            matched_text="6.4 mmol/L",
            unit="mmol/L",
        ),
    )
    response = client.post(
        "/v1/glucose/photo-ocr",
        headers=headers,
        json={"image_base64": "ZmFrZQ==", "window": "FASTING_DAY"},
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["reading"]["source"] == "photo-ocr"
    assert data["ocr"]["unit"] == "mmol/L"
    assert round(data["ocr"]["value_mg_dl"], 2) == 115.2


def test_glucose_photo_ocr_runtime_failure_returns_503(monkeypatch) -> None:
    from app.api.v1 import glucose as glucose_module

    headers = _auth_headers()
    monkeypatch.setattr(
        glucose_module,
        "extract_glucose_value_from_image_base64",
        lambda _: (_ for _ in ()).throw(RuntimeError("RapidOCR initialization failed: missing runtime")),
    )
    response = client.post(
        "/v1/glucose/photo-ocr",
        headers=headers,
        json={"image_base64": "ZmFrZQ==", "window": "FASTING_DAY"},
    )
    assert response.status_code == 503
    assert "RapidOCR initialization failed" in response.json()["detail"]


def test_nutrition_analyze_photo_contract(monkeypatch) -> None:
    from app.api.v1 import nutrition as nutrition_module

    headers = _auth_headers()
    monkeypatch.setattr(
        nutrition_module,
        "generate_google_multimodal_json",
        lambda **kwargs: {
            "model": "gemini-3.1-flash-lite-preview",
            "json": {
                "dish_name": "Couscous",
                "is_tunisian_likely": True,
                "confidence": 0.84,
                "estimated_calories_kcal": 520,
                "estimated_macros_g": {
                    "protein_g": 18,
                    "carbs_g": 74,
                    "fat_g": 16,
                },
                "visible_ingredients": ["semolina", "vegetables"],
                "possible_hidden_ingredients": ["olive oil"],
                "estimated_composition": {
                    "protein": "moderate",
                    "carbs": "high",
                    "fat": "moderate",
                },
                "notes": "Likely Tunisian couscous, but image angle hides some details.",
            },
        },
    )
    monkeypatch.setattr(
        nutrition_module,
        "generate_google_json",
        lambda **kwargs: {
            "model": "gemini-3.1-flash-lite-preview",
            "json": {
                "glycemic_impact": "modéré",
                "confidence": 76,
                "summary": "El plat hedha ينجم يطلع السكر بصفة modérée khater فيه semoule وبرشة glucides، ama الدهون والبروتين ينجموا يبطّؤوا الامتصاص شويّة.",
                "risk_factors": ["semoule", "portion ممكن تكون كبيرة"],
                "protective_factors": ["خضرة", "بروتين"],
                "practical_advice": ["راقب السكر بعد الماكلة", "نقّص portion شوية", "زيد خضرة وماء"],
                "warning": "إذا السكر طالع من قبل، رد بالك من portion كبيرة.",
            },
        },
    )
    response = client.post(
        "/v1/nutrition/analyze-photo",
        headers=headers,
        json={
            "image_base64": "ZmFrZQ==" * 8,
            "mime_type": "image/jpeg",
            "context": {
                "diabetes_type": "type 2",
                "meal_timing": "iftar",
                "portion_size": "moyenne",
            },
        },
    )
    assert response.status_code == 200
    payload = response.json()["data"]
    analysis = payload["analysis"]
    glycemic = payload["glycemic_assessment"]
    assert analysis["dish_name"] == "Couscous"
    assert analysis["is_tunisian_likely"] is True
    assert analysis["estimated_calories_kcal"] == 520
    assert analysis["estimated_composition"]["carbs"] == "high"
    assert analysis["estimated_macros_g"]["carbs_g"] == 74
    assert glycemic["glycemic_impact"] == "modéré"
    assert len(glycemic["practical_advice"]) <= 3


def test_nutrition_analyze_photo_coerces_loose_glycemic_payload(monkeypatch) -> None:
    from app.api.v1 import nutrition as nutrition_module

    headers = _auth_headers()
    monkeypatch.setattr(
        nutrition_module,
        "generate_google_multimodal_json",
        lambda **kwargs: {
            "model": "gemini-3.1-flash-lite-preview",
            "json": {
                "dish_name": "Lablebi",
                "is_tunisian_likely": True,
                "confidence": 0.91,
                "estimated_calories_kcal": 430,
                "estimated_macros_g": {
                    "protein_g": 19,
                    "carbs_g": 42,
                    "fat_g": 15,
                },
                "visible_ingredients": ["pois chiches", "oeuf"],
                "possible_hidden_ingredients": ["huile d'olive"],
                "estimated_composition": {
                    "protein": "moderate",
                    "carbs": "moderate",
                    "fat": "moderate",
                },
                "notes": "Likely lablebi.",
            },
        },
    )
    monkeypatch.setattr(
        nutrition_module,
        "generate_google_json",
        lambda **kwargs: {
            "model": "gemini-3.1-flash-lite-preview",
            "json": {
                "glycemic_impact": "modere",
                "confidence": 0.72,
                "summary": "El plat hedha ينجم يطلع السكر بصفة متوسطة.",
                "risk_factors": "pois chiches\nportion كبيرة",
                "protective_factors": "proteines, fibres",
                "practical_advice": "راقب السكر بعد الماكلة\nنقص portion شوية\nزيد خضرة\nاشرب ماء",
                "warning": None,
            },
        },
    )
    response = client.post(
        "/v1/nutrition/analyze-photo",
        headers=headers,
        json={"image_base64": "ZmFrZQ==" * 8, "mime_type": "image/jpeg", "context": {"portion_size": "moyenne"}},
    )
    assert response.status_code == 200
    glycemic = response.json()["data"]["glycemic_assessment"]
    assert glycemic["glycemic_impact"] == "modéré"
    assert glycemic["confidence"] == 72
    assert glycemic["warning"] == ""
    assert glycemic["risk_factors"] == ["pois chiches", "portion كبيرة"]
    assert glycemic["protective_factors"] == ["proteines", "fibres"]
    assert len(glycemic["practical_advice"]) == 3


def test_chat_message_contract() -> None:
    headers = _auth_headers()
    response = client.post(
        "/v1/chat/messages",
        headers=headers,
        json={"text": "Ramadan hypo advice", "language": "FR"},
    )
    assert response.status_code == 200
    payload = response.json()["data"]["assistant"]
    assert "reply_text" in payload
    assert "model_used" in payload
    assert "evidence_status" in payload
    assert "retrieval_language_used" in payload


def test_chat_smalltalk_does_not_force_rag_warning() -> None:
    headers = _auth_headers()
    response = client.post(
        "/v1/chat/messages",
        headers=headers,
        json={"text": "hello buddy", "language": "FR"},
    )
    assert response.status_code == 200
    payload = response.json()["data"]["assistant"]
    assert payload["query_type"] == "small_talk"
    assert "pas suffisamment de preuves rag" not in payload["reply_text"].lower()


def test_chat_source_feedback_contract() -> None:
    headers = _auth_headers()
    response = client.post(
        "/v1/chat/source-feedback",
        headers=headers,
        json={
            "proposal_id": "pending:test-source",
            "source_id": None,
            "source_domain": "idf.org",
            "source_url": "https://idf.org/our-activities/care-prevention/ramadan/",
            "appropriate": True,
            "context_query": "ramadan guidance",
        },
    )
    assert response.status_code == 200
    data = response.json()["data"]["feedback"]
    assert data["proposal_id"] == "pending:test-source"
    assert data["appropriate"] is True


def test_voice_turn_contract() -> None:
    headers = _auth_headers()
    response = client.post(
        "/v1/chat/voice/turn",
        headers=headers,
        json={
            "text": "Bonjour DiaBuddy",
            "audio_base64": None,
            "conversation_id": None,
            "language": "FR",
            "synthesize_voice": False,
        },
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["conversation"]["id"]
    assert len(data["messages"]) >= 2
    assert data["assistant"]["reply_text"]


def test_voice_synthesize_includes_elevenlabs_tags() -> None:
    headers = _auth_headers()
    response = client.post(
        "/v1/chat/voice/synthesize",
        headers=headers,
        json={
            "text": "Salut, je suis DiaBuddy.",
            "emotion_tag": "encouraging",
            "speech_style": "friendly_positive",
            "language": "FR",
        },
    )
    assert response.status_code == 200
    data = response.json()["data"]
    payload = data["request_payload"]
    assert payload["text"] == (
        "[encouraging] [friendly_positive] [tunisian arabic dialect] "
        "Salut, je suis DiaBuddy. [tunisian arabic dialect]"
    )
    assert payload["language_code"] == "ar"
    assert payload["apply_text_normalization"] == "on"
    assert payload["voice_settings"]["stability"] == 1.0
    assert set(payload["voice_settings"].keys()) == {"stability"}
    assert "emotion" not in payload["voice_settings"]
    assert "speaking_style" not in payload["voice_settings"]
    assert "use_speaker_boost" not in payload["voice_settings"]


def test_voice_synthesize_stream_contract(monkeypatch) -> None:
    from app.api.v1 import chat as chat_module

    headers = _auth_headers()
    monkeypatch.setattr(
        chat_module,
        "stream_synthesize_with_elevenlabs",
        lambda *args, **kwargs: {
            "provider": "elevenlabs_v3",
            "mode": "live",
            "request_payload": {"model_id": "eleven_v3"},
            "stream": iter([b"fake-audio"]),
        },
    )
    response = client.post(
        "/v1/chat/voice/synthesize/stream",
        headers=headers,
        json={
            "text": "Salut, je suis DiaBuddy.",
            "emotion_tag": "encouraging",
            "speech_style": "friendly_positive",
            "language": "FR",
        },
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("audio/mpeg")
    assert response.content == b"fake-audio"


def test_admin_rag_sources_requires_admin() -> None:
    patient_headers = _auth_headers()
    denied = client.get("/v1/admin/rag/sources", headers=patient_headers)
    assert denied.status_code == 403

    admin_headers = _admin_headers()
    allowed = client.get("/v1/admin/rag/sources", headers=admin_headers)
    assert allowed.status_code == 200


def test_admin_rag_ingestion_contract() -> None:
    admin_headers = _admin_headers()
    response = client.post(
        "/v1/admin/rag/ingestions",
        headers=admin_headers,
        json={
            "source_path": "../Pacte",
            "include_legacy_json": False,
            "include_pdfs": False,
            "trust_tier": "bronze",
            "approved": False,
            "clinical_grade_default": "B",
        },
    )
    assert response.status_code == 200
    run = response.json()["data"]["run"]
    assert run["status"] in {"completed", "failed"}
