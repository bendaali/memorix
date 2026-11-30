import os
import uuid

import pytest
import redis
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, PointStruct, VectorParams
from sqlalchemy import create_engine, text

RUN_INTEGRATION = os.getenv("DIABUDDY_RUN_DOCKER_INTEGRATION", "false").lower() == "true"
POSTGRES_URL = os.getenv(
    "DIABUDDY_DATABASE_URL",
    "postgresql+psycopg://diabuddy:diabuddy@localhost:5432/diabuddy",
)
REDIS_URL = os.getenv("DIABUDDY_REDIS_URL", "redis://localhost:6379/0")
QDRANT_URL = os.getenv("DIABUDDY_QDRANT_URL", "http://localhost:6333")

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(not RUN_INTEGRATION, reason="Set DIABUDDY_RUN_DOCKER_INTEGRATION=true to run."),
]


def test_postgres_roundtrip() -> None:
    engine = create_engine(POSTGRES_URL, pool_pre_ping=True)
    with engine.connect() as conn:
        result = conn.execute(text("SELECT current_database()")).scalar_one()
    assert isinstance(result, str)
    assert len(result) > 0


def test_redis_roundtrip() -> None:
    client = redis.Redis.from_url(REDIS_URL, decode_responses=True)
    key = f"itest:{uuid.uuid4()}"
    assert client.incr(key) == 1
    assert client.get(key) == "1"
    client.delete(key)


def test_qdrant_roundtrip() -> None:
    client = QdrantClient(url=QDRANT_URL, timeout=2.0, check_compatibility=False)
    collection = f"itest_{uuid.uuid4().hex[:10]}"
    try:
        client.create_collection(
            collection_name=collection,
            vectors_config=VectorParams(size=4, distance=Distance.COSINE),
        )
        client.upsert(
            collection_name=collection,
            points=[
                PointStruct(
                    id=1,
                    vector=[0.1, 0.2, 0.3, 0.4],
                    payload={"source": "integration-test"},
                )
            ],
            wait=True,
        )
        response = client.query_points(
            collection_name=collection,
            query=[0.1, 0.2, 0.3, 0.4],
            limit=1,
            with_payload=True,
        )
        assert len(response.points) == 1
        assert response.points[0].payload["source"] == "integration-test"
    finally:
        if client.collection_exists(collection):
            client.delete_collection(collection)
