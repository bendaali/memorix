"""Page-preserving windows for retrieval and lossless reading of the normalized text."""
from collections import defaultdict
from collections.abc import Iterable
import re

from app.models import DocumentChunk

WINDOW = 750
OVERLAP = 120


def chunk_text_by_pages(
    pages: list[str], max_chunk_chars: int = WINDOW, overlap_chars: int = OVERLAP,
) -> list[dict]:
    if not 0 <= overlap_chars < max_chunk_chars:
        raise ValueError("The overlap must be smaller than the chunk size and nonnegative.")
    chunks = []
    for page_number, raw in enumerate(pages, 1):
        text = re.sub(r"[^\S\n]+", " ", raw.replace("\r\n", "\n")).strip()
        for start in range(0, len(text), max_chunk_chars - overlap_chars):
            piece = text[start:start + max_chunk_chars]
            chunks.append({"pageNumber": page_number, "textContent": piece})
            if start + max_chunk_chars >= len(text):
                break
    return chunks


def chunk_order(chunk: DocumentChunk) -> tuple:
    # Imported IDs end in -<window index>-<timestamp>. Demo IDs can be arbitrary.
    parts = chunk.id.rsplit("-", 2)
    index = int(parts[-2]) if len(parts) == 3 and parts[-2].isdigit() else 0
    return chunk.document_id, chunk.page_number, index, chunk.id


def page_texts(chunks: Iterable[DocumentChunk]) -> list[tuple[DocumentChunk, str]]:
    pages = defaultdict(list)
    for chunk in sorted(chunks, key=chunk_order):
        pages[chunk.document_id, chunk.page_number].append(chunk)
    result = []
    for group in pages.values():
        parts = [group[0].text_content]
        for prev, cur in zip(group, group[1:]):
            # Legacy windows were stripped at either end. Match only a full
            # overlap (or its trimmed form), never an arbitrary common suffix.
            overlap = prev.text_content[-OVERLAP:]
            if len(overlap) == OVERLAP and cur.text_content.startswith(overlap):
                parts.append(cur.text_content[OVERLAP:])
            else:
                shared = next((i for i in range(OVERLAP - 1, OVERLAP - 4, -1)
                               if len(overlap) >= i and cur.text_content.startswith(overlap[-i:])), 0)
                parts.append(cur.text_content[shared:] if shared else "\n" + cur.text_content)
        result.append((group[0], "".join(parts)))
    return result


def course_text(chunks: Iterable[DocumentChunk]) -> str:
    return "\n\n".join(
        f"[{c.doc_name} | {c.chapter_label} • p.{c.page_number}]\n{text}"
        for c, text in page_texts(chunks)
    )
