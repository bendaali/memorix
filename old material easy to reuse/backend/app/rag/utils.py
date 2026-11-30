from __future__ import annotations

import hashlib
import re
import unicodedata
from pathlib import Path
from urllib.parse import urlparse


ARABIC_RE = re.compile(r"[\u0600-\u06FF]")
WHITESPACE_RE = re.compile(r"\s+")
PAGE_RANGE_RE = re.compile(r"(\d+)")


def normalize_text(text: str) -> str:
    normalized = unicodedata.normalize("NFKC", text or "")
    normalized = normalized.replace("\u00a0", " ")
    normalized = WHITESPACE_RE.sub(" ", normalized)
    normalized = normalized.replace("mmol / L", "mmol/L").replace("g / L", "g/L")
    return normalized.strip()


def detect_language(text: str) -> str:
    if ARABIC_RE.search(text or ""):
        return "AR"
    return "FR"


def chunk_text(text: str, chunk_chars: int, overlap: int) -> list[str]:
    if not text:
        return []
    if len(text) <= chunk_chars:
        return [text]
    step = max(1, chunk_chars - max(0, overlap))
    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = start + chunk_chars
        chunks.append(text[start:end].strip())
        if end >= len(text):
            break
        start += step
    return [c for c in chunks if c]


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(8192), b""):
            digest.update(block)
    return digest.hexdigest()


def normalize_lang(value: str | None) -> str:
    raw = (value or "").strip().upper()
    if raw in {"AR", "ARA"}:
        return "AR"
    if raw in {"TN", "TUN"}:
        return "AR"
    return "FR"


def parse_page_range(value: str | int | None) -> tuple[str, int | None, int | None]:
    if value is None:
        return "", None, None
    raw = str(value).strip()
    if not raw:
        return "", None, None
    values = [int(v) for v in PAGE_RANGE_RE.findall(raw)]
    if not values:
        return raw, None, None
    if len(values) == 1:
        return raw, values[0], values[0]
    return raw, min(values), max(values)


def source_candidates(raw_source: str) -> list[str]:
    if not raw_source:
        return []
    cleaned = raw_source.replace(" / ", "|").replace("/", "|")
    parts = [p.strip() for p in cleaned.split("|")]
    return [p for p in parts if p]


def clean_source_name(raw_source: str, fallback: str) -> str:
    base = normalize_text(raw_source or "").strip(" -_|")
    if not base:
        base = normalize_text(Path(fallback).stem.replace("_", " ").replace("-", " "))
    base = re.sub(r"\b(base|qdrant|vectorized|json|pdf)\b", " ", base, flags=re.IGNORECASE)
    base = re.sub(r"\s+", " ", base).strip(" -_|")
    return base or Path(fallback).stem


def slugify(value: str) -> str:
    lowered = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii").lower()
    lowered = re.sub(r"[^a-z0-9]+", "-", lowered).strip("-")
    return lowered or "source"


def source_url_and_domain(source_name: str, source_kind: str) -> tuple[str, str]:
    parsed = urlparse(source_name)
    if parsed.scheme and parsed.netloc:
        return source_name, parsed.netloc.lower()
    if source_kind == "local_pdf":
        slug = slugify(source_name)
        return f"local://{slug}", "local.pacte"
    slug = slugify(source_name)
    return f"https://{slug}.example.org", f"{slug}.example.org"
