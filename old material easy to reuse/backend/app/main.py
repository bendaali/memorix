from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.logging import configure_logging
from app.core.middleware import RateLimitMiddleware, SecurityHeadersMiddleware
from app.db.bootstrap import init_database
from app.integrations.asr_hf import prewarm_asr_models
from app.services.glucose_ocr import prewarm_glucose_ocr
from app.schemas.common import ApiResponse

configure_logging()

@asynccontextmanager
async def _lifespan(app: FastAPI):
    init_database()
    prewarm_asr_models()
    prewarm_glucose_ocr()
    yield


app = FastAPI(title=settings.app_name, version="1.0.0", lifespan=_lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(RateLimitMiddleware)
app.include_router(api_router)

_DEMO_DIR = Path(__file__).resolve().parent / "demo"
if _DEMO_DIR.exists():
    app.mount("/demo/assets", StaticFiles(directory=_DEMO_DIR), name="demo-assets")


@app.get("/healthz", response_model=ApiResponse, tags=["health"])
def healthz() -> ApiResponse:
    return ApiResponse(
        message="healthy",
        data={"env": settings.env, "web_admin_url": settings.web_admin_url, "asr_mode": settings.asr_mode},
    )


@app.get("/demo", include_in_schema=False)
@app.get("/demo/", include_in_schema=False)
def demo_console() -> FileResponse:
    return FileResponse(_DEMO_DIR / "index.html")
