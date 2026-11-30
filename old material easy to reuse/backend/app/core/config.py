from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "DiaBuddy API"
    env: str = Field(default="dev", alias="DIABUDDY_ENV")
    jwt_secret: str = Field(default="change-me-in-prod", alias="DIABUDDY_JWT_SECRET")
    jwt_alg: str = Field(default="HS256", alias="DIABUDDY_JWT_ALG")
    access_token_minutes: int = Field(default=30, alias="DIABUDDY_ACCESS_TOKEN_MINUTES")
    refresh_token_minutes: int = Field(default=60 * 24 * 30, alias="DIABUDDY_REFRESH_TOKEN_MINUTES")
    auth_challenge_ttl_minutes: int = Field(default=5, alias="DIABUDDY_AUTH_CHALLENGE_TTL_MINUTES")
    totp_issuer: str = Field(default="DiaBuddy", alias="DIABUDDY_TOTP_ISSUER")
    totp_valid_window: int = Field(default=1, alias="DIABUDDY_TOTP_VALID_WINDOW")
    admin_phone: str = Field(default="+21695532551", alias="DIABUDDY_ADMIN_PHONE")
    web_admin_url: str = Field(default="http://127.0.0.1:3000", alias="DIABUDDY_WEB_ADMIN_URL")
    cors_origins: str = Field(
        default="http://127.0.0.1:3000,http://localhost:3000,http://127.0.0.1:8000",
        alias="DIABUDDY_CORS_ORIGINS",
    )
    database_url: str = Field(
        default="postgresql+psycopg://diabuddy:diabuddy@localhost:5432/diabuddy",
        alias="DIABUDDY_DATABASE_URL",
    )
    redis_url: str = Field(default="redis://localhost:6379/0", alias="DIABUDDY_REDIS_URL")
    use_redis: bool = Field(default=False, alias="DIABUDDY_USE_REDIS")
    qdrant_url: str = Field(default="http://localhost:6333", alias="DIABUDDY_QDRANT_URL")
    qdrant_api_key: str | None = Field(default=None, alias="DIABUDDY_QDRANT_API_KEY")
    qdrant_collection: str = Field(default="medical_corpus", alias="DIABUDDY_QDRANT_COLLECTION")
    qdrant_collection_v2: str = Field(default="medical_corpus_v2", alias="DIABUDDY_QDRANT_COLLECTION_V2")
    qdrant_active_collection: str = Field(default="medical_corpus_v2", alias="DIABUDDY_QDRANT_ACTIVE_COLLECTION")
    rag_default_corpus_path: str = Field(default="../Pacte", alias="DIABUDDY_RAG_CORPUS_PATH")
    rag_embedding_model: str = Field(default="gemini-embedding-001", alias="DIABUDDY_RAG_EMBEDDING_MODEL")
    rag_min_score: float = Field(default=0.45, alias="DIABUDDY_RAG_MIN_SCORE")
    rag_min_results: int = Field(default=1, alias="DIABUDDY_RAG_MIN_RESULTS")
    rag_chunk_chars: int = Field(default=900, alias="DIABUDDY_RAG_CHUNK_CHARS")
    rag_chunk_overlap: int = Field(default=150, alias="DIABUDDY_RAG_CHUNK_OVERLAP")
    rag_ocr_languages: str = Field(default="fra+ara", alias="DIABUDDY_RAG_OCR_LANGS")
    glucose_ocr_prewarm: bool = Field(default=True, alias="DIABUDDY_GLUCOSE_OCR_PREWARM")
    rag_enable_ai_enrichment: bool = Field(default=True, alias="DIABUDDY_RAG_AI_ENRICHMENT")
    demo_source_proposal_enabled: bool = Field(
        default=False,
        alias="DIABUDDY_DEMO_SOURCE_PROPOSAL_ENABLED",
    )
    rate_limit_per_minute: int = Field(default=120, alias="DIABUDDY_RATE_LIMIT_PER_MINUTE")
    google_ai_api_key: str | None = Field(default=None, alias="GOOGLE_AI_API_KEY")
    google_ai_model: str = Field(default="gemini-3.1-flash-lite-preview", alias="GOOGLE_AI_MODEL")
    chat_max_output_tokens: int = Field(default=220, alias="DIABUDDY_CHAT_MAX_OUTPUT_TOKENS")
    chat_retry_max_output_tokens: int = Field(default=360, alias="DIABUDDY_CHAT_RETRY_MAX_OUTPUT_TOKENS")
    chat_reply_max_chars: int = Field(default=820, alias="DIABUDDY_CHAT_REPLY_MAX_CHARS")
    chat_history_messages_limit: int = Field(default=8, alias="DIABUDDY_CHAT_HISTORY_MESSAGES_LIMIT")
    chat_history_chars_per_message: int = Field(default=180, alias="DIABUDDY_CHAT_HISTORY_CHARS_PER_MESSAGE")
    chat_small_talk_repeat_window: int = Field(default=8, alias="DIABUDDY_CHAT_SMALL_TALK_REPEAT_WINDOW")
    elevenlabs_api_key: str | None = Field(default=None, alias="ELEVENLABS_API_KEY")
    elevenlabs_voice_id: str = Field(default="JBFqnCBsd6RMkjVDRZzb", alias="ELEVENLABS_VOICE_ID")
    elevenlabs_free_tier_voice_id: str = Field(
        default="JBFqnCBsd6RMkjVDRZzb",
        alias="ELEVENLABS_FREE_TIER_VOICE_ID",
    )
    elevenlabs_model_id: str = Field(default="eleven_v3", alias="ELEVENLABS_MODEL_ID")
    elevenlabs_apply_text_normalization: str = Field(
        default="on",
        alias="ELEVENLABS_APPLY_TEXT_NORMALIZATION",
    )
    hf_api_token: str | None = Field(default=None, alias="HF_API_TOKEN")
    asr_mode: str = Field(default="hf_api", alias="DIABUDDY_ASR_MODE")
    asr_local_cache_dir: str = Field(default="/home/aziz/.cache/diabuddy-asr", alias="DIABUDDY_ASR_LOCAL_CACHE_DIR")
    asr_allow_hosted_fallback: bool = Field(default=True, alias="DIABUDDY_ASR_ALLOW_HOSTED_FALLBACK")
    asr_prewarm: bool = Field(default=True, alias="DIABUDDY_ASR_PREWARM")
    hf_asr_model: str = Field(
        default="SalahZa/Tunisian_Automatic_Speech_Recognition",
        alias="HF_ASR_MODEL",
    )

    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)


settings = Settings()
