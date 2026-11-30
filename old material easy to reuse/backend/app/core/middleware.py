from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import settings
from app.integrations.redis_store import redis_store


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=()"
        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app):
        super().__init__(app)
        self.window = timedelta(minutes=1)
        self.events: dict[str, deque[datetime]] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        client = request.client.host if request.client else "unknown"
        key = f"{client}:{request.url.path}"
        redis_key = f"ratelimit:{key}"
        current_hits = redis_store.incr_with_expire(redis_key, ttl_seconds=60)
        if current_hits > settings.rate_limit_per_minute:
            return JSONResponse(
                status_code=429,
                content={"success": False, "message": "rate_limit_exceeded", "data": {"retry_in_seconds": 60}},
            )
        now = datetime.now(tz=timezone.utc)
        q = self.events[key]
        while q and now - q[0] > self.window:
            q.popleft()
        q.append(now)
        return await call_next(request)
