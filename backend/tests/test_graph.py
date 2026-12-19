"""Run with unittest against PostgreSQL. Each run uses its own temporary schema."""
import base64
import json
import os
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.knowledge import connect, find_node, level, new_node
from app.models import Course, DocumentChunk
from app.chunking import chunk_text_by_pages, page_texts


class GraphTests(unittest.TestCase):
    def test_thresholds_and_exact_terms(self):
        self.assertEqual([level(p) for p in (54, 55, 79, 80)], ["faible", "moyen", "moyen", "maitrise"])
        nodes = [new_node(Course(title='Réseaux'), name, "", []) for name in ["IP", "RIP", "Réseau"]]
        self.assertEqual(find_node(nodes, "Protocole RIP"), nodes[1])
        self.assertEqual(find_node(nodes, "reseau"), nodes[2])
        self.assertIsNone(find_node(nodes, "RIP et IP"))
        self.assertIsNone(find_node(nodes, "Adresse IP"))
        self.assertIsNone(find_node(nodes, "TCP/IP"))

    def test_chunk_boundaries_and_numeric_order(self):
        text = "".join(f"mot{i:05} " for i in range(1000)).strip()
        chunks = chunk_text_by_pages(["", text, "Fin"])
        self.assertGreater(len(chunks), 12)
        self.assertEqual(chunks[-1], {"pageNumber": 3, "textContent": "Fin"})
        for left, right in zip(chunks[:-2], chunks[1:-1]):
            self.assertEqual(len(left["textContent"]), 750)
            self.assertEqual(left["textContent"][-120:], right["textContent"][:120])
        records = [DocumentChunk(id=f"chunk-doc-1-{i}-12345", document_id="doc-1",
                                  page_number=c["pageNumber"], text_content=c["textContent"])
                   for i, c in enumerate(chunks)]
        self.assertEqual([t for _, t in page_texts(reversed(records))], [text, "Fin"])
        self.assertRaises(ValueError, chunk_text_by_pages, [text], 120, 120)

    def test_cycle_and_dangling_parent(self):
        a, b = [new_node(Course(title='Réseaux'), name, "", []) for name in ("Alpha", "Beta")]
        connect([a, b], {"alpha": ["Beta", "Unknown"], "beta": ["Alpha"]})
        self.assertEqual(a.parent_ids_json, [b.id])
        self.assertEqual(b.parent_ids_json, [])
        self.assertEqual([a.tier, b.tier], [1, 0])


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        url = make_url(os.environ["DATABASE_URL"])
        schema = "test_" + uuid4().hex
        engine = create_engine(url)
        with engine.begin() as db:
            db.execute(text(f"CREATE SCHEMA {schema}"))

        def cleanup():
            with engine.begin() as db:
                db.execute(text(f"DROP SCHEMA {schema} CASCADE"))
            engine.dispose()

        cls.addClassCleanup(cleanup)
        scoped = url.update_query_dict({"options": f"-csearch_path={schema}"})
        cls.enterClassContext(patch.dict(os.environ, {
            "DATABASE_URL": scoped.render_as_string(hide_password=False),
            "PYTHON_DOTENV_DISABLED": "1",
        }))
        from app.main import app
        from app.db import engine as test_engine
        cls.addClassCleanup(test_engine.dispose)
        cls.enterClassContext(patch("app.gemini_service.resolve_gemini_api_keys", return_value=[]))
        cls.enterClassContext(patch("app.main.delete_document_vectors"))
        cls.enterClassContext(patch("app.main.delete_course_vectors"))
        cls.client = cls.enterClassContext(TestClient(app))

    def setUp(self):
        self.client.headers.pop("Authorization", None)
        data = self.post("/api/auth/register", {
            "fullName": "Test", "email": f"{uuid4().hex}@example.org", "password": "test-pwd",
        })
        self.client.headers["Authorization"] = "Bearer " + data["token"]
        self.subject = self.post("/api/subjects", {"name": "Web"})["subject"]["id"]

    def post(self, url, payload):
        res = self.client.post(url, json=payload)
        self.assertTrue(res.is_success, res.text)
        return res.json()

    def course(self, title):
        return self.post("/api/courses", {"title": title, "subjectId": self.subject})["course"]["id"]

    def upload(self, course, note):
        doc = self.post("/api/documents/upload-json", {
            "courseId": course, "textNote": note, "filename": "note.txt",
        })["document"]["id"]
        status = self.client.get(f"/api/documents/{doc}/status").json()["document"]
        self.assertEqual(status["indexingStatus"], "INDEXE", status)
        return doc

    def nodes(self, course):
        progression = self.client.get("/api/progression").json()
        return {n["label"]: n for n in progression["graphNodes"] if n["courseId"] == course}

    def test_ingestion_quiz_retry_delete(self):
        course = self.course("Transport")
        other = self.course("Protocole")
        doc = self.upload(course, "TCP : protocole fiable de transport.\nHTTP : utilise TCP pour transmettre des requêtes.")
        self.upload(other, "TCP : protocole orienté connexion.")
        before = self.nodes(course)
        self.assertEqual(before["HTTP"]["parentIds"], [before["TCP"]["id"]])
        self.assertIn("note.txt · p. 1", before["TCP"]["seenIn"])
        quiz = self.post("/api/quiz/generate", {"courseId": course, "weakNotions": ["TCP"]})["quiz"]
        q, = quiz["questions"]
        self.assertEqual(q["notionTag"], "TCP")
        url = f"/api/quiz/{quiz['id']}/submit"
        first = self.post(url, {"answers": {q["id"]: q["correctIndex"]}})
        self.assertEqual(first, self.post(url, {"answers": {}}))
        duplicate = self.upload(course, "TCP : protocole fiable de transport.")
        self.assertTrue(self.client.delete(f"/api/documents/{duplicate}").is_success)
        updated = self.nodes(course)
        self.assertEqual(updated["TCP"]["id"], before["TCP"]["id"])
        self.assertEqual(updated["TCP"]["masteryPercent"], 58)
        self.assertEqual(updated["HTTP"]["masteryPercent"], 50)
        self.assertEqual(self.nodes(other)["TCP"]["masteryPercent"], 50)
        replay = self.post("/api/quiz/generate", {"courseId": course, "replayId": quiz["id"]})["quiz"]
        result = self.post(f"/api/quiz/{replay['id']}/submit", {"answers": {}})["quiz"]
        self.assertEqual(result["recommendations"][0]["notionName"], "TCP")
        self.assertEqual(self.nodes(course)["TCP"]["masteryPercent"], 46)
        self.assertTrue(self.client.delete(f"/api/documents/{doc}").is_success)
        self.assertFalse(self.nodes(course))
        self.assertTrue(self.client.delete(f"/api/courses/{other}").is_success)
        self.assertFalse(self.nodes(other))

    def test_removed_concept_is_not_revived_by_old_quiz(self):
        course = self.course("Services")
        self.upload(course, "IP : protocole de communication réseau.")
        doc = self.upload(course, "Adresse IP : identifiant numérique unique.")
        target = {"courseId": course, "weakNotions": ["Adresse IP"]}
        quiz = self.post("/api/quiz/generate", target)["quiz"]
        self.assertTrue(self.client.delete(f"/api/documents/{doc}").is_success)
        self.assertEqual(self.client.post("/api/quiz/generate", json=target).status_code, 422)
        self.assertEqual(self.client.post("/api/quiz/generate", json={
            "courseId": course, "replayId": quiz["id"],
        }).status_code, 409)
        response = self.client.post(f"/api/quiz/{quiz['id']}/submit", json={"answers": {}})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(list(self.nodes(course)), ["IP"])
        self.assertEqual(self.nodes(course)["IP"]["masteryPercent"], 50)

    def test_summary_and_unseen_quiz_tags(self):
        course = self.course("Services")
        self.upload(course, "HTTP : échange des requêtes et des réponses.")
        summary = {"keyPoints": [], "definitions": [
            {"term": "Cache", "definition": "Conserver une copie.", "prerequisites": ["HTTP"]},
        ]}
        with patch("app.main.generate_course_summary", return_value=summary):
            self.post(f"/api/courses/{course}/summarize", {})
        nodes = self.nodes(course)
        self.assertEqual(nodes["Cache"]["parentIds"], [nodes["HTTP"]["id"]])
        question = {"prompt": "Qui résout un nom ?", "options": ["DNS", "HTTP", "TCP", "IP"],
                    "correctIndex": 0, "notionTag": "DNS", "sourceLabel": "p.1", "explanation": "Résolution de noms."}
        with patch("app.main.is_gemini_configured", return_value=True), patch(
            "app.main.generate_quiz", return_value=[question, question]
        ):
            quiz = self.post("/api/quiz/generate", {"courseId": course})["quiz"]
        self.post(f"/api/quiz/{quiz['id']}/submit", {"answers": {quiz["questions"][0]["id"]: 0}})
        self.assertEqual(self.nodes(course)["DNS"]["masteryPercent"], 38)

    def test_user_isolation_and_demo(self):
        self.assertFalse(self.nodes("course-routage"))
        self.assertEqual(self.client.post("/api/quiz/generate", json={"courseId": "course-routage"}).status_code, 404)
        data = self.post("/api/auth/login", {"email": "etudiant@supcom.tn", "password": "memorix2026"})
        self.client.headers["Authorization"] = "Bearer " + data["token"]
        graph = self.client.get("/api/progression").json()["graphNodes"]
        self.assertEqual(len({node["courseId"] for node in graph}), 4)
        self.assertEqual(len(graph), 21)
        quiz = self.post("/api/quiz/generate", {"courseId": "course-bd", "weakNotions": ["3NF"]})["quiz"]
        self.assertIn("2NF", quiz["questions"][0]["prompt"])
        by_id = {n["id"]: n for n in graph}
        for node in graph:
            for parent in node["parentIds"]:
                self.assertEqual(by_id[parent]["courseId"], node["courseId"])
                self.assertLess(by_id[parent]["tier"], node["tier"])
        self.assertEqual(self.nodes("course-routage")["Trunk"]["parentIds"], ["node-vlan"])
        for node in graph:
            self.assertEqual(node["level"], level(node["masteryPercent"]))
        rag = self.post("/api/rag/ask", {"courseId": "course-routage", "question": "OSPF"})["session"]
        self.assertTrue(rag["citations"])
        self.assertIn("recherche locale", rag["answer"])

    def test_large_note_boundary_and_same_named_concepts(self):
        course = self.course("IP")
        text = ("Texte introductif. " * 38 + "\nIP : protocole réseau pour les datagrammes.\n"
                "RIP : protocole qui échange les routes IP.\n"
                "Adresse IP : identifiant logique dans un réseau.\n" + "Illustration. " * 600).strip()
        doc = self.upload(course, text)
        read = self.client.get(f"/api/documents/{doc}/content").json()
        self.assertEqual(read["fullText"], text)
        nodes = self.nodes(course)
        self.assertEqual(set(nodes), {"IP", "RIP", "Adresse IP"})
        self.assertIn(nodes["IP"]["id"], nodes["RIP"]["parentIds"])
        quiz = self.post("/api/quiz/generate", {"courseId": course, "weakNotions": ["IP"]})["quiz"]
        self.post(f"/api/quiz/{quiz['id']}/submit", {"answers": {}})
        self.assertEqual({k: v["masteryPercent"] for k, v in self.nodes(course).items()},
                         {"IP": 38, "RIP": 50, "Adresse IP": 50})

    def test_multimodal_retry_and_source_isolation(self):
        course = self.course("Images")
        other = self.course("Son")
        def send(kind, target):
            return self.post("/api/documents/upload-json", {
                "docType": kind, "courseId": target, "fileBase64": base64.b64encode(b"sample").decode()
            })["document"]["id"]
        with patch("app.main.extract_text_from_image", return_value={"unreadable": True, "text": "", "reason": "flou"}):
            doc = send("IMAGE_OCR", course)
        status = self.client.get(f"/api/documents/{doc}/status").json()["document"]
        self.assertEqual(status["indexingStatus"], "ERREUR")
        self.assertFalse(self.nodes(course))
        with patch("app.main.extract_text_from_image", return_value={"unreadable": False, "text": "OSPF : utilise Dijkstra pour le routage."}):
            self.post(f"/api/documents/{doc}/retry", {})
        with patch("app.main.transcribe_audio_note", return_value="RIP : la métrique est le nombre de sauts."):
            send("AUDIO_STT", other)
        self.assertEqual(set(self.nodes(course)), {"OSPF"})
        self.assertEqual(set(self.nodes(other)), {"RIP"})
        self.assertTrue(self.post("/api/rag/ask", {"courseId": other, "question": "OSPF"})["session"]["outOfScope"])
        self.assertEqual(self.client.post("/api/quiz/generate", json={
            "courseId": other, "weakNotions": ["OSPF"],
        }).status_code, 422)
        self.assertEqual(self.client.post("/api/rag/ask", json={"courseId": "course-routage", "question": "OSPF"}).status_code, 404)
        self.assertEqual(self.client.get("/api/documents/doc-routage-pdf/content").status_code, 404)
        self.assertEqual(self.client.get("/api/search?type=notions&q=OSPF").json()["results"][0]["courseId"], course)
        self.assertTrue(self.client.delete(f"/api/subjects/{self.subject}").is_success)
        self.assertFalse(self.client.get("/api/progression").json()["graphNodes"])

    def test_unsupported_citation_and_course_filter(self):
        from app.gemini_service import answer_grounded_question
        from app.qdrant_service import lexical_similarity, rank_chunks_hybrid
        self.assertEqual(lexical_similarity("IP", "RIP"), 0)
        chunks = [dict(id=str(i), courseId=c, userId=u, textContent="RIP", chapterLabel="A",
                       docName="a.pdf", pageNumber=2) for i, (c, u) in enumerate([("a","x"), ("b","x"), ("a","y")])]
        ranked = rank_chunks_hybrid("x", "a", "RIP", chunks, use_vectors=False)
        self.assertEqual([c["id"] for c in ranked], ["0"])
        fake = SimpleNamespace(text=json.dumps({"outOfScope": False, "answer": "inventé", "citedChunkIds": ["2"]}))
        with patch("app.gemini_service._run_with_fallback", return_value=fake):
            self.assertTrue(answer_grounded_question("RIP", ranked)["outOfScope"])

    def test_preferences_login_and_flashcard_review(self):
        self.assertEqual(self.client.post("/api/auth/login", json={"email": "etudiant@supcom.tn", "password": "wrong"}).status_code, 401)
        self.assertEqual(self.client.post("/api/flashcards/fc-1/review", json={"confidence": "acquis"}).status_code, 404)
        prefs = self.client.patch("/api/auth/preferences", json={"themePreference": "light", "language": "fr"})
        self.assertEqual(prefs.json()["user"]["themePreference"], "light")
        token = self.post("/api/auth/login", {"email": "etudiant@supcom.tn", "password": "memorix2026"})["token"]
        self.client.headers["Authorization"] = "Bearer " + token
        result = self.post("/api/flashcards/fc-1/review", {"confidence": "acquis"})
        self.assertEqual(result["flashcard"]["confidence"], "acquis")
        self.client.headers.pop("Authorization")
        self.assertEqual(self.client.get("/api/progression").status_code, 401)

    def test_docker_vector_isolation(self):
        from app import qdrant_service as vectors
        collection = "test_" + uuid4().hex
        client = vectors.get_qdrant_client()
        points = [
            dict(id=str(i), documentId=f"d{i}", userId=u, courseId=c,
                 docName="source", chapterLabel="I", pageNumber=2, textContent="alpha")
            for i, (u, c) in enumerate([("alice", "math"), ("alice", "web"), ("bob", "math")])
        ]
        try:
            with patch.object(vectors, "COLLECTION_NAME", collection), patch.object(
                vectors, "is_gemini_configured", return_value=True
            ), patch.object(vectors, "embed_text", return_value=[1.0, 0.0]):
                self.assertEqual(len(vectors.upsert_chunks_to_qdrant(points)), 3)
                ranked = vectors.rank_chunks_hybrid("alice", "math", "unrelated", points)
                self.assertEqual([c["id"] for c in ranked], ["0"])
                self.assertGreater(ranked[0]["score"], 0.75)
                vectors.delete_document_vectors("d0")
                self.assertEqual(client.count(collection).count, 2)
                vectors.delete_course_vectors("web")
                self.assertEqual(client.count(collection).count, 1)
        finally:
            if client.collection_exists(collection):
                client.delete_collection(collection)
            client.close()
