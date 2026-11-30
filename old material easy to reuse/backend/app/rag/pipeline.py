from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

from qdrant_client import QdrantClient
from qdrant_client.models import Distance, PointStruct, VectorParams
from rapidfuzz import fuzz
from sqlalchemy.orm import Session

from app.core.config import settings
from app.rag.extractors import discover_legacy_json_files, discover_pdf_files, extract_pdf_pages, load_legacy_entries
from app.rag.utils import (
    chunk_text,
    clean_source_name,
    detect_language,
    normalize_lang,
    normalize_text,
    parse_page_range,
    sha256_file,
    sha256_text,
    source_candidates,
    source_url_and_domain,
)
from app.services import repository
from app.services.rag_embedding import embed_text


@dataclass
class IngestionConfig:
    source_path: str
    include_legacy_json: bool = True
    include_pdfs: bool = True
    trust_tier: str = "bronze"
    approved: bool = False
    clinical_grade_default: str = "B"


class _QdrantIndexer:
    def __init__(self) -> None:
        self.collection = settings.qdrant_collection_v2
        self.client: QdrantClient | None = None
        self.collection_ready = False
        self.indexed_count = 0
        try:
            self.client = QdrantClient(
                url=settings.qdrant_url,
                api_key=settings.qdrant_api_key,
                timeout=5.0,
                check_compatibility=False,
            )
        except Exception:
            self.client = None

    def upsert(self, point_id: str, vector: list[float], payload: dict[str, Any]) -> bool:
        if not self.client or not vector:
            return False
        if not self._ensure_collection(len(vector)):
            return False
        try:
            self.client.upsert(
                collection_name=self.collection,
                points=[PointStruct(id=point_id, vector=vector, payload=payload)],
                wait=True,
            )
            self.indexed_count += 1
            return True
        except Exception:
            return False

    def _ensure_collection(self, vector_size: int) -> bool:
        if not self.client:
            return False
        if self.collection_ready:
            return True
        try:
            if not self.client.collection_exists(self.collection):
                self.client.create_collection(
                    collection_name=self.collection,
                    vectors_config=VectorParams(size=vector_size, distance=Distance.COSINE),
                )
            for key in ("approved", "lang", "topic", "clinical_grade", "source_domain"):
                try:
                    self.client.create_payload_index(
                        collection_name=self.collection,
                        field_name=key,
                        field_schema="keyword",
                    )
                except Exception:
                    pass
            self.collection_ready = True
            return True
        except Exception:
            return False


def run_ingestion_sync(db: Session, payload: dict[str, Any]) -> dict[str, Any]:
    config = IngestionConfig(
        source_path=str(payload.get("source_path") or settings.rag_default_corpus_path),
        include_legacy_json=bool(payload.get("include_legacy_json", True)),
        include_pdfs=bool(payload.get("include_pdfs", True)),
        trust_tier=str(payload.get("trust_tier") or "bronze"),
        approved=bool(payload.get("approved", False)),
        clinical_grade_default=str(payload.get("clinical_grade_default") or "B"),
    )
    run = repository.create_rag_ingestion_run(db, request_payload=payload)
    stats = {
        "documents_discovered": 0,
        "documents_created": 0,
        "chunks_created": 0,
        "chunks_deduplicated": 0,
        "vectors_indexed": 0,
        "vectors_failed": 0,
    }
    indexer = _QdrantIndexer()
    seen_hashes: set[str] = set()
    seen_normalized_chunks: list[str] = []

    try:
        corpus_root = Path(config.source_path).expanduser().resolve()
        if config.include_pdfs:
            _ingest_pdfs(
                db=db,
                run_id=run.id,
                root=corpus_root,
                config=config,
                stats=stats,
                seen_hashes=seen_hashes,
                seen_normalized_chunks=seen_normalized_chunks,
                indexer=indexer,
            )
        if config.include_legacy_json:
            _ingest_legacy_json(
                db=db,
                run_id=run.id,
                root=corpus_root,
                config=config,
                stats=stats,
                seen_hashes=seen_hashes,
                seen_normalized_chunks=seen_normalized_chunks,
                indexer=indexer,
            )
        stats["vectors_indexed"] = indexer.indexed_count
        completed = repository.complete_rag_ingestion_run(
            db,
            run=run,
            status="completed",
            stats=stats,
            error_message=None,
        )
        return repository.serialize_rag_ingestion_run(completed)
    except Exception as exc:
        failed = repository.complete_rag_ingestion_run(
            db,
            run=run,
            status="failed",
            stats=stats,
            error_message=str(exc),
        )
        return repository.serialize_rag_ingestion_run(failed)


def _ingest_legacy_json(
    db: Session,
    run_id: str,
    root: Path,
    config: IngestionConfig,
    stats: dict[str, int],
    seen_hashes: set[str],
    seen_normalized_chunks: list[str],
    indexer: _QdrantIndexer,
) -> None:
    for path in discover_legacy_json_files(root):
        stats["documents_discovered"] += 1
        file_sha = sha256_file(path)
        existing_doc = repository.get_rag_document_by_fingerprint(db, file_sha, str(path))
        if existing_doc:
            continue
        base_source_name = clean_source_name(path.stem, path.name)
        base_source = repository.create_or_get_source_registry(
            db=db,
            source_name=base_source_name,
            source_domain="local.pacte",
            source_url=f"local://{base_source_name}",
            source_kind="local_pdf",
            source_raw=path.name,
            status="approved" if config.approved else "pending",
            trust_tier=config.trust_tier,
        )
        document = repository.create_rag_document(
            db=db,
            ingestion_run_id=run_id,
            source_id=base_source.id,
            title=base_source_name,
            source_path=str(path),
            source_raw=path.name,
            locale="FR",
            file_sha256=file_sha,
            trust_tier=config.trust_tier,
            approved=config.approved,
        )
        stats["documents_created"] += 1
        for row in load_legacy_entries(path):
            payload = row.get("payload", {})
            source_id = base_source.id
            source_raw = str(payload.get("source") or "")
            source_parts = source_candidates(source_raw)
            if source_parts:
                first = source_parts[0]
                cleaned_source_name = clean_source_name(first, path.name)
                source_url, source_domain = source_url_and_domain(first, "local_pdf")
                entry = repository.create_or_get_source_registry(
                    db=db,
                    source_name=cleaned_source_name,
                    source_domain=source_domain,
                    source_url=source_url,
                    source_kind="local_pdf",
                    source_raw=source_raw,
                    status="approved" if config.approved else "pending",
                    trust_tier=config.trust_tier,
                )
                source_id = entry.id

            topic = str(payload.get("type") or "general").strip().lower()
            tags_raw = payload.get("theme", [])
            tags = [str(item).strip().lower() for item in tags_raw if str(item).strip()] if isinstance(tags_raw, list) else []
            lang = normalize_lang(str(payload.get("lang") or "FR"))
            page_raw, page_from, page_to = parse_page_range(payload.get("page"))
            clinical_grade = _infer_clinical_grade(topic, config.clinical_grade_default)
            chunks = chunk_text(
                normalize_text(str(payload.get("contenu") or "")),
                settings.rag_chunk_chars,
                settings.rag_chunk_overlap,
            )
            for index, text in enumerate(chunks):
                text_hash = sha256_text(text)
                normalized_chunk = normalize_text(text).lower()
                if text_hash in seen_hashes or repository.find_rag_chunk_by_text_hash(db, text_hash):
                    stats["chunks_deduplicated"] += 1
                    continue
                if _is_probable_duplicate(normalized_chunk, seen_normalized_chunks):
                    stats["chunks_deduplicated"] += 1
                    continue
                seen_hashes.add(text_hash)
                seen_normalized_chunks.append(normalized_chunk)
                chunk = repository.create_rag_chunk(
                    db=db,
                    ingestion_run_id=run_id,
                    document_id=document.id,
                    source_id=source_id,
                    legacy_chunk_id=str(row.get("id") or f"{document.id}:{index}"),
                    page_raw=page_raw,
                    page_from=page_from,
                    page_to=page_to,
                    topic=topic,
                    tags=tags,
                    lang=lang,
                    chunk_text=text,
                    text_hash=text_hash,
                    clinical_grade=clinical_grade,
                    trust_tier=config.trust_tier,
                    approved=config.approved,
                )
                stats["chunks_created"] += 1
                vector = embed_text(text, task_type="RETRIEVAL_DOCUMENT")
                if not vector:
                    stats["vectors_failed"] += 1
                    continue
                ok = indexer.upsert(
                    point_id=chunk.id,
                    vector=vector,
                    payload=_qdrant_payload_for_chunk(
                        chunk,
                        source_domain=base_source.source_domain,
                        source_name=base_source.source_name,
                        source_url=base_source.source_url,
                    ),
                )
                if not ok:
                    stats["vectors_failed"] += 1


def _ingest_pdfs(
    db: Session,
    run_id: str,
    root: Path,
    config: IngestionConfig,
    stats: dict[str, int],
    seen_hashes: set[str],
    seen_normalized_chunks: list[str],
    indexer: _QdrantIndexer,
) -> None:
    for path in discover_pdf_files(root):
        stats["documents_discovered"] += 1
        file_sha = sha256_file(path)
        existing_doc = repository.get_rag_document_by_fingerprint(db, file_sha, str(path))
        if existing_doc:
            continue
        source_name = clean_source_name(path.stem, path.name)
        source_url, source_domain = source_url_and_domain(source_name, "local_pdf")
        source = repository.create_or_get_source_registry(
            db=db,
            source_name=source_name,
            source_domain=source_domain,
            source_url=source_url,
            source_kind="local_pdf",
            source_raw=path.name,
            status="approved" if config.approved else "pending",
            trust_tier=config.trust_tier,
        )
        document = repository.create_rag_document(
            db=db,
            ingestion_run_id=run_id,
            source_id=source.id,
            title=source_name,
            source_path=str(path),
            source_raw=path.name,
            locale="FR",
            file_sha256=file_sha,
            trust_tier=config.trust_tier,
            approved=config.approved,
        )
        stats["documents_created"] += 1

        page_rows = extract_pdf_pages(path, ocr_languages=settings.rag_ocr_languages)
        for page_idx, page_text in page_rows:
            cleaned = normalize_text(page_text)
            if not cleaned:
                continue
            lang = normalize_lang(detect_language(cleaned))
            topic = _infer_topic(cleaned)
            tags = _infer_tags(cleaned)
            chunks = chunk_text(cleaned, settings.rag_chunk_chars, settings.rag_chunk_overlap)
            for segment in chunks:
                text_hash = sha256_text(segment)
                normalized_chunk = normalize_text(segment).lower()
                if text_hash in seen_hashes or repository.find_rag_chunk_by_text_hash(db, text_hash):
                    stats["chunks_deduplicated"] += 1
                    continue
                if _is_probable_duplicate(normalized_chunk, seen_normalized_chunks):
                    stats["chunks_deduplicated"] += 1
                    continue
                seen_hashes.add(text_hash)
                seen_normalized_chunks.append(normalized_chunk)
                chunk = repository.create_rag_chunk(
                    db=db,
                    ingestion_run_id=run_id,
                    document_id=document.id,
                    source_id=source.id,
                    legacy_chunk_id=None,
                    page_raw=str(page_idx + 1),
                    page_from=page_idx + 1,
                    page_to=page_idx + 1,
                    topic=topic,
                    tags=tags,
                    lang=lang,
                    chunk_text=segment,
                    text_hash=text_hash,
                    clinical_grade=_infer_clinical_grade(topic, config.clinical_grade_default),
                    trust_tier=config.trust_tier,
                    approved=config.approved,
                )
                stats["chunks_created"] += 1
                vector = embed_text(segment, task_type="RETRIEVAL_DOCUMENT")
                if not vector:
                    stats["vectors_failed"] += 1
                    continue
                ok = indexer.upsert(
                    point_id=chunk.id,
                    vector=vector,
                    payload=_qdrant_payload_for_chunk(
                        chunk,
                        source_domain=source.source_domain,
                        source_name=source.source_name,
                        source_url=source.source_url,
                    ),
                )
                if not ok:
                    stats["vectors_failed"] += 1


def _infer_topic(text: str) -> str:
    lower = text.lower()
    if any(token in lower for token in ("hypogly", "hypo", "0.70 g/l", "3.9 mmol")):
        return "urgence"
    if any(token in lower for token in ("hypergly", "cetone", "acidoc")):
        return "risque"
    if any(token in lower for token in ("ramadan", "jeune", "suhour", "iftar")):
        return "ramadan"
    if any(token in lower for token in ("nutrition", "aliment", "glucide", "repas")):
        return "nutrition"
    if any(token in lower for token in ("insuline", "traitement")):
        return "treatment"
    return "general"


def _infer_tags(text: str) -> list[str]:
    lower = text.lower()
    tags: list[str] = []
    dictionary = {
        "hypoglycemie": ("hypogly", "3.9 mmol", "0.70 g/l"),
        "hyperglycemie": ("hypergly", "15 mmol", "2.7 g/l"),
        "ramadan": ("ramadan", "jeune", "iftar", "suhour"),
        "nutrition": ("nutrition", "glucide", "fibre", "repas"),
        "insuline": ("insuline", "insulin"),
    }
    for tag, needles in dictionary.items():
        if any(needle in lower for needle in needles):
            tags.append(tag)
    return tags


def _infer_clinical_grade(topic: str, default: str) -> str:
    if topic in {"urgence", "risque", "ramadan"}:
        return "A"
    if topic in {"nutrition", "treatment"}:
        return "B"
    return default


def _is_probable_duplicate(normalized_chunk: str, seen_normalized_chunks: list[str]) -> bool:
    if not normalized_chunk:
        return True
    for existing in seen_normalized_chunks[-300:]:
        if existing == normalized_chunk:
            return True
        if fuzz.ratio(existing, normalized_chunk) >= 97:
            return True
    return False


def _qdrant_payload_for_chunk(
    chunk: Any,
    source_domain: str,
    source_name: str,
    source_url: str,
) -> dict[str, Any]:
    return {
        "chunk_id": chunk.id,
        "document_id": chunk.document_id,
        "source_id": chunk.source_id,
        "source_name": source_name,
        "source_domain": source_domain,
        "source_url": source_url,
        "lang": chunk.lang,
        "topic": chunk.topic,
        "clinical_grade": chunk.clinical_grade,
        "page_from": chunk.page_from,
        "page_to": chunk.page_to,
        "page_raw": chunk.page_raw,
        "chunk_text": chunk.chunk_text,
        "published_at": None,
        "trust_tier": chunk.trust_tier,
        "approved": chunk.approved,
        "ingestion_run_id": chunk.ingestion_run_id,
        "text_hash": chunk.text_hash,
    }


def summarize_corpus(root: str) -> dict[str, Any]:
    source_root = root or settings.rag_default_corpus_path
    path = Path(source_root).expanduser().resolve()
    return {
        "root": str(path),
        "exists": path.exists(),
        "pdf_files": [p.name for p in discover_pdf_files(path)],
        "legacy_json_files": [p.name for p in discover_legacy_json_files(path)],
    }
