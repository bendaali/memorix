from __future__ import annotations

import argparse
import json

from app.db.bootstrap import init_database
from app.db.session import SessionLocal
from app.rag.pipeline import run_ingestion_sync, summarize_corpus


def main() -> None:
    parser = argparse.ArgumentParser(description="Run DiaBuddy RAG ingestion.")
    parser.add_argument("--source-path", default=None, help="Path to Pacte corpus root.")
    parser.add_argument("--no-legacy-json", action="store_true", help="Skip legacy JSON ingestion.")
    parser.add_argument("--no-pdfs", action="store_true", help="Skip PDF ingestion.")
    parser.add_argument("--trust-tier", default="bronze", choices=["bronze", "silver", "gold"])
    parser.add_argument("--approved", action="store_true", help="Mark ingested data as approved.")
    parser.add_argument("--clinical-grade-default", default="B", choices=["A", "B", "C"])
    parser.add_argument("--preview", action="store_true", help="Only print corpus discovery.")
    args = parser.parse_args()

    payload = {
        "source_path": args.source_path,
        "include_legacy_json": not args.no_legacy_json,
        "include_pdfs": not args.no_pdfs,
        "trust_tier": args.trust_tier,
        "approved": args.approved,
        "clinical_grade_default": args.clinical_grade_default,
    }

    if args.preview:
        print(json.dumps(summarize_corpus(payload["source_path"] or ""), ensure_ascii=False, indent=2))
        return

    init_database()
    db = SessionLocal()
    try:
        result = run_ingestion_sync(db, payload=payload)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    finally:
        db.close()


if __name__ == "__main__":
    main()
