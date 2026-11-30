from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.rag.utils import normalize_text


def discover_legacy_json_files(corpus_root: Path) -> list[Path]:
    if not corpus_root.exists():
        return []
    qdrant_dir = corpus_root / "Qdrant"
    if not qdrant_dir.exists():
        return []
    files = []
    for candidate in sorted(qdrant_dir.glob("*.json")):
        if "vectorized" in candidate.name or candidate.name == "entries.json":
            files.append(candidate)
    return files


def load_legacy_entries(path: Path) -> list[dict[str, Any]]:
    try:
        with path.open("r", encoding="utf-8") as fh:
            payload = json.load(fh)
    except Exception:
        return []
    if not isinstance(payload, list):
        return []
    rows: list[dict[str, Any]] = []
    for row in payload:
        if not isinstance(row, dict):
            continue
        content = row.get("payload", {}).get("contenu", "")
        if not str(content).strip():
            continue
        rows.append(row)
    return rows


def discover_pdf_files(corpus_root: Path) -> list[Path]:
    if not corpus_root.exists():
        return []
    return sorted(corpus_root.glob("*.pdf"))


def extract_pdf_pages(path: Path, ocr_languages: str = "fra+ara") -> list[tuple[int, str]]:
    pages: list[tuple[int, str]] = []

    # First pass: native PDF text extraction.
    fitz_pages = _extract_pages_fitz(path)
    if fitz_pages:
        pages.extend(fitz_pages)
    else:
        pypdf_pages = _extract_pages_pypdf(path)
        pages.extend(pypdf_pages)

    # Optional OCR fallback for nearly-empty pages.
    if pages:
        try:
            from pdf2image import convert_from_path  # type: ignore
            import numpy as np  # type: ignore

            from app.services.glucose_ocr import get_ocr_engine
        except Exception:
            return [(idx, normalize_text(text)) for idx, text in pages if normalize_text(text)]
        ocr_pages: list[tuple[int, str]] = []
        engine = get_ocr_engine()
        for idx, text in pages:
            cleaned = normalize_text(text)
            if len(cleaned) > 40:
                ocr_pages.append((idx, cleaned))
                continue
            try:
                images = convert_from_path(str(path), first_page=idx + 1, last_page=idx + 1, fmt="png")
                if not images:
                    continue
                output = engine(np.array(images[0].convert("RGB")))
                ocr_text = " ".join(
                    str(token).strip() for token in getattr(output, "txts", ()) if str(token).strip()
                )
                merged = normalize_text(ocr_text) or cleaned
                if merged:
                    ocr_pages.append((idx, merged))
            except Exception:
                if cleaned:
                    ocr_pages.append((idx, cleaned))
        return ocr_pages

    return [(idx, normalize_text(text)) for idx, text in pages if normalize_text(text)]


def _extract_pages_fitz(path: Path) -> list[tuple[int, str]]:
    try:
        import fitz  # type: ignore
    except Exception:
        return []
    out: list[tuple[int, str]] = []
    try:
        with fitz.open(path) as doc:
            for idx in range(doc.page_count):
                page = doc.load_page(idx)
                out.append((idx, page.get_text("text") or ""))
    except Exception:
        return []
    return out


def _extract_pages_pypdf(path: Path) -> list[tuple[int, str]]:
    try:
        from pypdf import PdfReader  # type: ignore
    except Exception:
        return []
    out: list[tuple[int, str]] = []
    try:
        reader = PdfReader(str(path))
        for idx, page in enumerate(reader.pages):
            out.append((idx, page.extract_text() or ""))
    except Exception:
        return []
    return out
