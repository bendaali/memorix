import json
from datetime import datetime, timezone
from typing import Any

import redis

from app.core.config import settings


class RedisStore:
    def __init__(self) -> None:
        self.enabled = settings.use_redis
        self._client: redis.Redis | None = None
        if self.enabled:
            try:
                self._client = redis.Redis.from_url(settings.redis_url, decode_responses=True)
                self._client.ping()
            except redis.RedisError:
                self._client = None
                self.enabled = False
        self._fallback: dict[str, Any] = {}

    @property
    def client(self) -> redis.Redis | None:
        return self._client

    def set_json(self, key: str, payload: dict, ttl_seconds: int | None = None) -> None:
        data = json.dumps(payload, ensure_ascii=True)
        if self._client:
            self._client.set(key, data, ex=ttl_seconds)
            return
        self._fallback[key] = payload

    def get_json(self, key: str) -> dict | None:
        if self._client:
            raw = self._client.get(key)
            if raw is None:
                return None
            return json.loads(raw)
        value = self._fallback.get(key)
        return value if isinstance(value, dict) else None

    def delete(self, key: str) -> None:
        if self._client:
            self._client.delete(key)
            return
        self._fallback.pop(key, None)

    def incr_with_expire(self, key: str, ttl_seconds: int) -> int:
        if self._client:
            pipe = self._client.pipeline()
            pipe.incr(key)
            pipe.expire(key, ttl_seconds)
            value, _ = pipe.execute()
            return int(value)
        now = datetime.now(tz=timezone.utc).timestamp()
        bucket = self._fallback.get(key)
        if not isinstance(bucket, dict):
            bucket = {"count": 0, "expires": now + ttl_seconds}
        if bucket["expires"] < now:
            bucket = {"count": 0, "expires": now + ttl_seconds}
        bucket["count"] += 1
        self._fallback[key] = bucket
        return int(bucket["count"])


redis_store = RedisStore()

