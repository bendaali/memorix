from fastapi import APIRouter

from app.api.v1 import audit, auth, chat, gamification, glucose, nutrition, rag_admin, ramadan, reminders

api_router = APIRouter(prefix="/v1")
api_router.include_router(auth.router)
api_router.include_router(glucose.router)
api_router.include_router(ramadan.router)
api_router.include_router(nutrition.router)
api_router.include_router(chat.router)
api_router.include_router(reminders.router)
api_router.include_router(gamification.router)
api_router.include_router(audit.router)
api_router.include_router(audit.admin_router)
api_router.include_router(rag_admin.router)
