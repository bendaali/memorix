"""Opt-in live AI check. Uses synthetic course data, a private schema and a temporary collection."""
import os
from pathlib import Path
from uuid import uuid4

import pymupdf
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url


def run(client, vectors, collection):
    from app.gemini_service import extract_text_from_image, transcribe_audio_note
    assert client.get("/api/health").json()["ai"]["configured"], "Gemini key required"

    def post(route, **data):
        res = client.post("/api/" + route, json=data)
        assert res.is_success, (route, res.status_code)
        return res.json()

    auth = post("auth/register", fullName="Synthetic", email="demo@example.org", password=uuid4().hex)
    client.headers["Authorization"] = "Bearer " + auth["token"]
    subject = post("subjects", name="Réseaux")["subject"]["id"]
    course = post("courses", subjectId=subject, title="Transport et Web")["course"]["id"]
    with pymupdf.open() as pdf:
        pdf.new_page()
        page = pdf.new_page()
        page.insert_text((40, 80), """Réseaux - protocoles et services
TCP : protocole de transport fiable qui garantit un flux ordonné.
HTTP : protocole applicatif permettant de demander un document Web.
HTTP/1.1 utilise TCP pour transporter les requêtes et les réponses.
DNS : service qui associe un nom de domaine à une adresse IP.
UDP : protocole de transport de datagrammes sans garantie de livraison.""", fontsize=12)
        photo = page.get_pixmap(matrix=pymupdf.Matrix(2, 2)).tobytes("png")
        response = client.post("/api/documents/upload", data={"courseId": course},
                               files={"file": ("cours.pdf", pdf.tobytes(), "application/pdf")})
    doc = response.json()["document"]["id"]
    status = client.get(f"/api/documents/{doc}/status").json()["document"]
    print("PDF", status["indexingStatus"], status["pageCount"], "pages,", status["chunkCount"], "chunks")
    assert status["indexingStatus"] == "INDEXE"
    assert client.get(f"/api/documents/{doc}/content").json()["pages"][0]["pageNumber"] == 2
    points = vectors.scroll(collection, limit=10)[0]
    assert points and all(p.payload["user_id"] == auth["user"]["id"] and
                          p.payload["course_id"] == course and p.payload["page_number"] == 2 for p in points)
    print("Qdrant", len(points), "verified vectors")
    info = client.get("/api/dashboard").json()["subjects"][0]["courses"][0]
    cards = client.get("/api/flashcards").json()["flashcards"]
    graph = client.get("/api/progression").json()["graphNodes"]
    print("Summary", bool(info["summary"]), "cards", len(cards), "nodes",
          [(n["label"], n["tier"]) for n in graph])
    assert info["summary"] and cards and graph
    assert all(card["notionId"] in {n["id"] for n in graph} for card in cards)
    assert all(n["courseId"] == course for n in graph)
    answer = post("rag/ask", courseId=course, question="Quelle garantie offre le protocole TCP ?")["session"]
    print("RAG", answer["outOfScope"], [c["pageNumber"] for c in answer["citations"]])
    assert "recherche locale" not in answer["answer"]
    assert not answer["outOfScope"] and answer["citations"][0]["pageNumber"] == 2
    unrelated = post("rag/ask", courseId=course, question="Comment préparer une tarte aux pommes ?")["session"]
    assert unrelated["outOfScope"] and not unrelated["citations"]
    quiz = post("quiz/generate", courseId=course, count=3)["quiz"]
    assert len(quiz["questions"]) == 3
    assert all(q["notionTag"] in {n["label"] for n in graph} for q in quiz["questions"])
    assert all(q["sourceLabel"].endswith("p. 2") for q in quiz["questions"])
    answers = {q["id"]: q["correctIndex"] for q in quiz["questions"]}
    result = post(f"quiz/{quiz['id']}/submit", answers=answers)["quiz"]
    print("Quiz", result["scoreObtained"], [q["notionTag"] for q in quiz["questions"]])
    assert result["scoreObtained"] == len(answers)
    scanned = extract_text_from_image(photo, "image/png")
    assert "TCP" in scanned["text"].upper()
    print("Image OCR OK")
    audio = Path("/tmp/test-speech.wav")
    if audio.exists():
        transcript = transcribe_audio_note(audio.read_bytes(), "audio/wav")
        print("Speech recognition", transcript[:160])
        assert "TCP" in transcript.upper().replace(" ", "")
    assert client.delete(f"/api/documents/{doc}").is_success
    assert not client.get("/api/progression").json()["graphNodes"]
    assert not vectors.scroll(collection, limit=1)[0]
    print("Graph and vector cleanup OK")


if __name__ == "__main__":
    name = "smoke_" + uuid4().hex
    url = make_url(os.environ["DATABASE_URL"])
    engine = create_engine(url)
    with engine.begin() as connection:
        connection.execute(text(f"CREATE SCHEMA {name}"))
    os.environ["DATABASE_URL"] = url.update_query_dict({"options": f"-csearch_path={name}"}).render_as_string(hide_password=False)
    os.environ["QDRANT_COLLECTION"] = name
    vectors = None
    try:
        from app.main import app
        from app.qdrant_service import get_qdrant_client
        vectors = get_qdrant_client()
        with TestClient(app) as client:
            run(client, vectors, name)
    finally:
        with engine.begin() as connection:
            connection.execute(text(f"DROP SCHEMA {name} CASCADE"))
        if vectors and vectors.collection_exists(name):
            vectors.delete_collection(name)
