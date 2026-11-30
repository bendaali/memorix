from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.dependencies import CurrentUser, get_current_user
from app.integrations.asr_hf import transcribe_tunisian_audio
from app.integrations.elevenlabs import stream_synthesize_with_elevenlabs, synthesize_with_elevenlabs
from app.schemas.common import ApiResponse, Language, RiskLevel
from app.services import repository
from app.services.audit_service import log_prompt_event, register_quality_incident
from app.services.chat_context import (
    build_patient_snapshot,
    format_recent_history_for_prompt,
    normalize_user_text,
)
from app.services.llm_orchestrator import generate_assistant_message, is_small_talk_query
from app.services.rag_service import rag_service
from app.services.source_governance import create_source_feedback

router = APIRouter(prefix="/chat", tags=["chat"])


class ChatMessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=3000)
    language: Language = Language.FR
    conversation_id: str | None = None


class ChatSourceFeedbackIn(BaseModel):
    proposal_id: str = Field(min_length=1, max_length=64)
    source_id: str | None = None
    source_domain: str = Field(min_length=1, max_length=255)
    source_url: str = Field(min_length=1, max_length=1024)
    appropriate: bool
    context_query: str = Field(default="", max_length=3000)


class VoiceTranscribeIn(BaseModel):
    transcript_hint: str = ""
    audio_base64: str | None = None
    language: Language = Language.TN


class VoiceSynthesizeIn(BaseModel):
    text: str = Field(min_length=1)
    emotion_tag: str = "supportive"
    speech_style: str = "warm_guidance"
    language: Language = Language.TN


class VoiceTurnIn(BaseModel):
    audio_base64: str | None = None
    text: str | None = None
    transcript_hint: str = ""
    conversation_id: str | None = None
    language: Language = Language.TN
    synthesize_voice: bool = True


class PatientContextIn(BaseModel):
    display_name: str | None = Field(default=None, max_length=128)
    age_years: int | None = Field(default=None, ge=1, le=120)
    gender: str | None = Field(default=None, max_length=24)
    notes: str | None = Field(default=None, max_length=1000)


def _resolve_conversation(
    db: Session,
    user_id: str,
    language: str,
    conversation_id: str | None,
    title_hint: str,
):
    if conversation_id:
        conversation = repository.get_chat_conversation(db, conversation_id=conversation_id, user_id=user_id)
        if not conversation:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
        if conversation.last_language != language or repository.conversation_has_foreign_language_messages(
            db, user_id=user_id, conversation_id=conversation.id, language=language
        ):
            return repository.create_chat_conversation(db, user_id=user_id, title=title_hint, language=language)
        return repository.touch_chat_conversation(db, conversation, language=language, title=title_hint)

    current = repository.get_current_chat_conversation(db, user_id=user_id, language=language)
    if current and not repository.conversation_has_foreign_language_messages(
        db, user_id=user_id, conversation_id=current.id, language=language
    ):
        return repository.touch_chat_conversation(db, current, language=language, title=title_hint)
    return repository.create_chat_conversation(db, user_id=user_id, title=title_hint, language=language)


def _chat_response_payload(
    db: Session,
    user: CurrentUser,
    text: str,
    language: Language,
    conversation_id: str | None,
) -> dict:
    readings = repository.list_glucose_readings(db, user.user_id)
    latest_risk = RiskLevel(readings[0].risk_level) if readings else RiskLevel.GREEN
    normalized_user_text = normalize_user_text(text)
    conversation = _resolve_conversation(
        db,
        user_id=user.user_id,
        language=language.value,
        conversation_id=conversation_id,
        title_hint=text.strip()[:80] or "New conversation",
    )
    history_rows = repository.list_recent_chat_messages(
        db,
        user.user_id,
        limit=settings.chat_history_messages_limit,
        conversation_id=conversation.id,
    )
    history_for_prompt = format_recent_history_for_prompt(
        history_rows,
        max_messages=settings.chat_history_messages_limit,
        max_chars_per_message=settings.chat_history_chars_per_message,
    )
    user_profile = repository.get_user_profile(db, user.user_id)
    patient_context_profile = repository.get_patient_context_profile(db, user.user_id)
    patient_snapshot = build_patient_snapshot(user_profile, patient_context_profile, readings, latest_risk)

    repository.create_chat_message(
        db,
        user_id=user.user_id,
        conversation_id=conversation.id,
        role="user",
        language=language.value,
        content=text.strip(),
        normalized_text=normalized_user_text,
    )

    retrieval = {
        "sources": [],
        "evidence_status": "not_applicable_small_talk",
        "insufficient": False,
        "retrieval_language_used": "n/a",
        "source_proposal": None,
    }
    small_talk = is_small_talk_query(text)
    if not small_talk:
        retrieval = rag_service.retrieve(text, language.value, db)

    response = generate_assistant_message(
        user_message=text,
        language=language,
        risk_level=latest_risk,
        rag_sources=retrieval["sources"],
        patient_snapshot=patient_snapshot,
        recent_history=history_for_prompt,
    )
    response["evidence_status"] = retrieval["evidence_status"]
    response["retrieval_language_used"] = retrieval["retrieval_language_used"]
    response["source_proposal"] = retrieval["source_proposal"]
    response["query_type"] = response.get("query_type") or ("small_talk" if small_talk else "medical")
    response["patient_context_snapshot"] = patient_snapshot
    response["evidence_notice"] = None

    if retrieval["insufficient"] and response["query_type"] != "small_talk":
        source_proposal = retrieval["source_proposal"]
        if source_proposal and source_proposal.get("status") == "approved":
            response["evidence_notice"] = {
                "type": "approved_source",
                "message": f"Source approuvee disponible: {source_proposal.get('source_name')} ({source_proposal.get('source_domain')}).",
            }
        elif source_proposal:
            response["evidence_notice"] = {
                "type": "pending_source_proposal",
                "message": (
                    "Preuves RAG approuvees insuffisantes. "
                    f"Source candidate proposee: {source_proposal.get('source_name')} ({source_proposal.get('source_domain')})."
                ),
            }
        else:
            response["evidence_notice"] = {
                "type": "insufficient_evidence",
                "message": "Preuves RAG insuffisantes pour une reponse de confiance.",
            }
        response["fallback_used"] = True

    repository.create_chat_message(
        db,
        user_id=user.user_id,
        conversation_id=conversation.id,
        role="assistant",
        language=language.value,
        content=response["reply_text"],
        normalized_text="",
    )
    repository.touch_chat_conversation(db, conversation, language=language.value, title=text.strip()[:80] or None)

    event = log_prompt_event(
        db,
        {
            "user_pseudo_id": user.user_id,
            "input_lang": language.value,
            "model_used": response["model_used"],
            "rag_sources": [item.get("source", "unknown") for item in response["sources"]],
            "guardrails_triggered": latest_risk in (RiskLevel.AMBER, RiskLevel.RED),
            "clinical_action": "FAST_BREAK_RECOMMENDED" if latest_risk == RiskLevel.RED else "MONITOR",
            "prompt_excerpt": text[:160],
        },
    )
    if latest_risk == RiskLevel.RED:
        register_quality_incident(
            db,
            "CRITICAL_RISK_DIALOGUE",
            {"user_id": user.user_id, "timestamp_utc": datetime.now(tz=timezone.utc).isoformat()},
        )

    return {
        "conversation": repository.serialize_chat_conversation(conversation),
        "assistant": response,
        "audit_event": event,
    }


@router.post("/messages", response_model=ApiResponse)
def chat_message(
    payload: ChatMessageIn,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    data = _chat_response_payload(db, user, payload.text, payload.language, payload.conversation_id)
    # Return only the assistant response with essential metadata for simplicity
    return ApiResponse(
        data={
            "reply_text": data["assistant"]["reply_text"],
            "emotion_tag": data["assistant"].get("emotion_tag"),
            "speech_style": data["assistant"].get("speech_style"),
            "model_used": data["assistant"].get("model_used"),
            "fallback_used": data["assistant"].get("fallback_used"),
            "query_type": data["assistant"].get("query_type"),
            "conversation_id": data["conversation"]["id"],
        }
    )


@router.get("/conversations/current", response_model=ApiResponse)
def current_conversation(
    language: Language | None = None,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    conversation = repository.get_current_chat_conversation(db, user.user_id, language=language.value if language else None)
    return ApiResponse(data={"conversation": repository.serialize_chat_conversation(conversation) if conversation else None})


@router.get("/conversations/{conversation_id}/messages", response_model=ApiResponse)
def conversation_messages(
    conversation_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    conversation = repository.get_chat_conversation(db, conversation_id=conversation_id, user_id=user.user_id)
    if not conversation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    rows = repository.list_conversation_messages(db, user_id=user.user_id, conversation_id=conversation_id)
    return ApiResponse(
        data={
            "conversation": repository.serialize_chat_conversation(conversation),
            "items": [repository.serialize_chat_message(row) for row in rows],
            "count": len(rows),
        }
    )


@router.post("/patient-context", response_model=ApiResponse)
def upsert_patient_context(
    payload: PatientContextIn,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    row = repository.upsert_patient_context_profile(
        db,
        user_id=user.user_id,
        display_name=payload.display_name,
        age_years=payload.age_years,
        gender=payload.gender,
        notes=payload.notes,
    )
    return ApiResponse(message="Patient context updated", data={"profile": repository.serialize_patient_context_profile(row)})


@router.get("/patient-context", response_model=ApiResponse)
def get_patient_context(
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    row = repository.get_patient_context_profile(db, user.user_id)
    return ApiResponse(data={"profile": repository.serialize_patient_context_profile(row) if row else None})


@router.post("/source-feedback", response_model=ApiResponse)
def source_feedback(
    payload: ChatSourceFeedbackIn,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    feedback = create_source_feedback(
        db,
        user_id=user.user_id,
        proposal_id=payload.proposal_id,
        source_id=payload.source_id,
        source_domain=payload.source_domain,
        source_url=payload.source_url,
        appropriate=payload.appropriate,
        context_query=payload.context_query,
    )
    return ApiResponse(message="Source feedback recorded", data={"feedback": feedback})


@router.post("/voice/transcribe", response_model=ApiResponse)
def transcribe_voice(
    payload: VoiceTranscribeIn,
    user: CurrentUser = Depends(get_current_user),
) -> ApiResponse:
    result = transcribe_tunisian_audio(payload.audio_base64, transcript_hint=payload.transcript_hint)
    return ApiResponse(
        message="ASR transcript generated",
        data={
            "user_id": user.user_id,
            "language": payload.language.value,
            "transcript_text": result["transcript_text"],
            "asr_model": result["asr_model"],
            "mode": result["mode"],
            "error": result.get("error"),
            "local_error": result.get("local_error"),
        },
    )


@router.post("/voice/synthesize", response_model=ApiResponse)
def synthesize_voice(
    payload: VoiceSynthesizeIn,
    user: CurrentUser = Depends(get_current_user),
) -> ApiResponse:
    result = synthesize_with_elevenlabs(payload.text, emotion_tag=payload.emotion_tag, speech_style=payload.speech_style)
    return ApiResponse(
        message="TTS payload prepared",
        data={
            "provider": result["provider"],
            "audio_base64": result["audio_base64"],
            "request_payload": result["request_payload"],
            "mode": result["mode"],
            "error": result.get("error"),
            "integration_note": "All third-party keys stay server-side.",
            "metadata": {"language": payload.language.value, "user_id": user.user_id},
        },
    )


@router.post("/voice/synthesize/stream")
def synthesize_voice_stream(
    payload: VoiceSynthesizeIn,
    user: CurrentUser = Depends(get_current_user),
) -> StreamingResponse:
    try:
        result = stream_synthesize_with_elevenlabs(
            payload.text,
            emotion_tag=payload.emotion_tag,
            speech_style=payload.speech_style,
        )
    except RuntimeError as exc:
        detail = str(exc)
        status_code = status.HTTP_402_PAYMENT_REQUIRED if "status=402" in detail else status.HTTP_503_SERVICE_UNAVAILABLE
        raise HTTPException(status_code=status_code, detail=detail) from exc

    headers = {
        "X-TTS-Provider": result["provider"],
        "X-TTS-Mode": result["mode"],
        "Cache-Control": "no-store",
    }
    return StreamingResponse(result["stream"], media_type="audio/mpeg", headers=headers)


@router.post("/voice/turn", response_model=ApiResponse)
def voice_turn(
    payload: VoiceTurnIn,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    input_text = (payload.text or "").strip()
    transcript = None
    asr_result = None
    if payload.audio_base64:
        asr_result = transcribe_tunisian_audio(payload.audio_base64, transcript_hint=payload.transcript_hint)
        transcript = asr_result["transcript_text"]
        if not input_text:
            input_text = transcript.strip()
    if not input_text:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Audio or text input is required")

    data = _chat_response_payload(db, user, input_text, payload.language, payload.conversation_id)
    tts = None
    if payload.synthesize_voice:
        tts = synthesize_with_elevenlabs(
            data["assistant"]["reply_text"],
            emotion_tag=data["assistant"]["emotion_tag"],
            speech_style=data["assistant"]["speech_style"],
        )
    rows = repository.list_conversation_messages(
        db,
        user_id=user.user_id,
        conversation_id=data["conversation"]["id"],
        limit=100,
    )
    return ApiResponse(
        message="Voice turn completed",
        data={
            "conversation": data["conversation"],
            "messages": [repository.serialize_chat_message(row) for row in rows],
            "user_message": input_text,
            "transcript_text": transcript,
            "asr": asr_result,
            "assistant": data["assistant"],
            "audio_base64": tts["audio_base64"] if tts else None,
            "tts": tts,
            "audit_event": data["audit_event"],
        },
    )
