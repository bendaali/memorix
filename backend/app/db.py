from __future__ import annotations

import os
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Generator

import bcrypt
from sqlalchemy import create_engine, func, inspect, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.knowledge import connect, course_nodes, level, sync_graph
from app.models import (
    Base,
    Course,
    Document,
    DocumentChunk,
    Flashcard,
    MasteryEvolution,
    MasteryNode,
    Quiz,
    RagSession,
    Recommendation,
    Subject,
    User,
)

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://memorix:memorix_local_password@localhost:5432/memorix",
)

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _iso(dt: datetime | None) -> str:
    if not dt:
        return datetime.now(timezone.utc).isoformat()
    return dt.isoformat()


def serialize_document(doc: Document) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": doc.id,
        "courseId": doc.course_id,
        "userId": doc.user_id,
        "filename": doc.filename,
        "docType": doc.doc_type,
        "sizeBytes": doc.size_bytes,
        "pageCount": doc.page_count,
        "chunkCount": doc.chunk_count,
        "indexingStatus": doc.indexing_status,
        "createdAt": _iso(doc.created_at),
        "stepsCompleted": doc.steps_completed_json
        or {"textExtracted": False, "chunked": False, "indexed": False},
    }
    if doc.error_message:
        out["errorMessage"] = doc.error_message
    return out


def serialize_course(course: Course, db: Session) -> dict[str, Any]:
    docs = (
        db.scalars(
            select(Document)
            .where(Document.course_id == course.id)
            .order_by(Document.created_at.desc())
        ).all()
    )
    return {
        "id": course.id,
        "subjectId": course.subject_id,
        "userId": course.user_id,
        "title": course.title,
        "chapterLabel": course.chapter_label,
        "summary": course.summary_json,
        "createdAt": _iso(course.created_at),
        "documents": [serialize_document(d) for d in docs],
    }


def serialize_subject(subject: Subject, db: Session) -> dict[str, Any]:
    courses = (
        db.scalars(
            select(Course)
            .where(Course.subject_id == subject.id)
            .order_by(Course.created_at.asc())
        ).all()
    )
    return {
        "id": subject.id,
        "userId": subject.user_id,
        "name": subject.name,
        "colorHex": subject.color_hex,
        "iconName": subject.icon_name,
        "masteryRate": subject.mastery_rate,
        "courses": [serialize_course(c, db) for c in courses],
    }


def serialize_user(user: User, db: Session) -> dict[str, Any]:
    courses_count = (
        db.scalar(select(func.count(Course.id)).where(Course.user_id == user.id)) or 0
    )
    completed_quizzes = (
        db.scalar(
            select(func.count(Quiz.id)).where(
                Quiz.user_id == user.id,
                Quiz.score_obtained.is_not(None),
            )
        )
        or 0
    )
    quizzes_count = completed_quizzes
    return {
        "id": user.id,
        "email": user.email,
        "fullName": user.full_name,
        "studyLevel": user.study_level,
        "themePreference": user.theme_preference,
        "language": user.language,
        "reminders": user.reminders_json
        or {"enabled": True, "time": "19:00", "days": [0, 1, 2, 3, 4]},
        "globalMastery": user.global_mastery,
        "coursesCount": int(courses_count),
        "quizzesCount": int(quizzes_count),
    }


def serialize_chunk(chunk: DocumentChunk) -> dict[str, Any]:
    return {
        "id": chunk.id,
        "documentId": chunk.document_id,
        "courseId": chunk.course_id,
        "userId": chunk.user_id,
        "docName": chunk.doc_name,
        "chapterLabel": chunk.chapter_label,
        "pageNumber": chunk.page_number,
        "textContent": chunk.text_content,
    }


def serialize_rag_session(session: RagSession) -> dict[str, Any]:
    return {
        "id": session.id,
        "userId": session.user_id,
        "courseId": session.course_id,
        "courseTitle": session.course_title,
        "subjectName": session.subject_name,
        "question": session.question,
        "answer": session.answer,
        "outOfScope": session.out_of_scope,
        "citations": session.citations_json or [],
        "createdAt": _iso(session.created_at),
    }


def serialize_quiz(quiz: Quiz) -> dict[str, Any]:
    return {
        "id": quiz.id,
        "userId": quiz.user_id,
        "courseId": quiz.course_id,
        "courseTitle": quiz.course_title,
        "subjectId": quiz.subject_id,
        "subjectName": quiz.subject_name,
        "questions": quiz.questions_json or [],
        "scoreObtained": quiz.score_obtained,
        "weakNotions": quiz.weak_notions_json or [],
        "corrections": quiz.corrections_json or [],
        "recommendations": quiz.recommendations_json or [],
        "takenAt": _iso(quiz.taken_at),
    }


def serialize_mastery_node(node: MasteryNode) -> dict[str, Any]:
    return {
        "id": node.id,
        "label": node.label,
        "fullTitle": node.full_title,
        "courseId": node.course_id,
        "subjectId": node.subject_id,
        "masteryPercent": node.mastery_percent,
        "level": node.level,
        "description": node.description,
        "definition": node.definition,
        "seenIn": node.seen_in_json or [],
        "parentIds": node.parent_ids_json or [],
        "tier": node.tier,
    }


def serialize_flashcard(card: Flashcard) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": card.id,
        "courseId": card.course_id,
        "courseTitle": card.course_title,
        "notionId": card.notion_id,
        "question": card.question,
        "answer": card.answer,
        "sourceLabel": card.source_label,
        "confidence": card.confidence,
    }
    if card.last_reviewed_at:
        out["lastReviewedAt"] = _iso(card.last_reviewed_at)
    return out


def serialize_recommendation(rec: Recommendation) -> dict[str, Any]:
    return {
        "id": rec.id,
        "priority": rec.priority,
        "notionName": rec.notion_name,
        "courseId": rec.course_id,
        "sourceLabel": rec.source_label,
        "reason": rec.reason,
    }


def recalculate_mastery(db: Session, user_id: str, *, record_quiz: bool = False) -> None:
    user = db.get(User, user_id)
    if not user:
        return
    subjects = db.scalars(select(Subject).where(Subject.user_id == user_id)).all()
    if not subjects:
        user.global_mastery = 0
        evo = db.scalars(
            select(MasteryEvolution)
            .where(MasteryEvolution.user_id == user_id)
            .order_by(MasteryEvolution.order_index.asc())
        ).all()
        if evo:
            evo[-1].label = "Auj."
            evo[-1].score = 0
        db.commit()
        return

    avg = round(sum(s.mastery_rate for s in subjects) / len(subjects))
    user.global_mastery = avg

    evo = db.scalars(
        select(MasteryEvolution)
        .where(MasteryEvolution.user_id == user_id)
        .order_by(MasteryEvolution.order_index.asc())
    ).all()
    if record_quiz and evo:
        evo[-1].label = f"Q{evo[-1].order_index + 1}"
        for old in evo[:-6]:
            db.delete(old)
    if not evo or record_quiz:
        index = evo[-1].order_index + 1 if evo else 0
        db.add(MasteryEvolution(user_id=user_id, label="Auj.", score=avg, order_index=index))
    else:
        evo[-1].label = "Auj."
        evo[-1].score = avg
    db.commit()


def _needs_legacy_schema_reset() -> bool:
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    if not existing_tables:
        return False

    for table_name in ("documents", "utilisateurs", "cours", "matieres"):
        if table_name not in existing_tables:
            continue
        cols = {c["name"]: c for c in inspector.get_columns(table_name)}
        id_col = cols.get("id")
        if id_col and "uuid" in str(id_col.get("type", "")).lower():
            return True

    if "utilisateurs" in existing_tables:
        user_cols = {c["name"] for c in inspector.get_columns("utilisateurs")}
        if "full_name" not in user_cols:
            return True

    if "documents" in existing_tables:
        doc_cols = {c["name"] for c in inspector.get_columns("documents")}
        if "steps_completed_json" not in doc_cols:
            return True

    return False


def init_db_and_seed() -> None:
    last_err: Exception | None = None
    for attempt in range(5):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            break
        except Exception as err:
            last_err = err
            if attempt < 4:
                time.sleep(1.0)
            else:
                raise last_err

    if _needs_legacy_schema_reset():
        raise RuntimeError("Legacy Memorix schema detected. Back up and migrate the database before starting.")

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        existing_count = db.scalar(select(func.count(User.id))) or 0
        if not existing_count:
            _seed_demo_data(db)
            db.flush()
        # Earlier demo releases counted placeholder pages as extra chunks.
        for doc in db.scalars(select(Document).where(Document.user_id == "user-demo-supcom")):
            if doc.id in {"doc-routage-pdf", "doc-osi-pdf", "doc-bd-pdf"}:
                doc.chunk_count = db.scalar(select(func.count(DocumentChunk.id)).where(
                    DocumentChunk.document_id == doc.id
                ))
        demo = course_nodes(db, "course-routage")
        by_id = {n.id: n for n in demo}
        if {"node-vlan", "node-osi", "node-trunk"} <= by_id.keys():
            by_id["node-vlan"].parent_ids_json = ["node-osi"]
            by_id["node-trunk"].parent_ids_json = ["node-vlan"]
            connect(demo, {})
        # Backfill courses imported before automatic concept extraction.
        for course in db.scalars(select(Course).where(
            Course.chunks.any(), ~Course.mastery_nodes.any()
        )).all():
            sync_graph(db, course)
        # The demo flashcard predates the generated IDs of the SQL graph.
        card = db.get(Flashcard, "fc-4")
        if card and card.course_id == "course-bd" and card.notion_id == "node-bd-3nf":
            term = next((n for n in course_nodes(db, card.course_id) if n.label == "3NF"), None)
            if term:
                card.notion_id = term.id
        db.commit()
    finally:
        db.close()


def _seed_demo_data(db: Session) -> None:
    now = datetime.now(timezone.utc)
    demo_user_id = "user-demo-supcom"
    pw_hash = bcrypt.hashpw(b"memorix2026", bcrypt.gensalt(rounds=10)).decode("utf-8")

    db.add(
        User(
            id=demo_user_id,
            email="etudiant@supcom.tn",
            password_hash=pw_hash,
            full_name="Aziz Ben Daali",
            study_level="Master",
            theme_preference="dark",
            language="fr",
            reminders_json={"enabled": True, "time": "19:00", "days": [0, 1, 2, 3, 4]},
            global_mastery=78,
        )
    )
    db.flush()

    subjects_data = [
        ("subj-reseaux", "Réseaux", "#38BDF8", "network", 92),
        ("subj-bd", "Bases de don.", "#F59E0B", "database", 76),
        ("subj-maths", "Maths", "#F87171", "calculator", 66),
        ("subj-ia", "IA & ML", "#4ADE80", "brain", 85),
    ]
    for sid, name, color, icon, rate in subjects_data:
        db.add(
            Subject(
                id=sid,
                user_id=demo_user_id,
                name=name,
                color_hex=color,
                icon_name=icon,
                mastery_rate=rate,
            )
        )

    db.flush()

    courses_data = [
        Course(
            id="course-routage",
            subject_id="subj-reseaux",
            user_id=demo_user_id,
            title="Routage dynamique & VLAN",
            chapter_label="Chap. 3",
            created_at=now - timedelta(days=6),
            summary_json={
                "sourceDocCount": 2,
                "updatedAt": now.isoformat(),
                "keyPoints": [
                    "Routage statique : routes configurées manuellement, déterministes mais rigides face aux pannes.",
                    "RIP (vecteur de distance) : utilise le nombre de sauts comme métrique, limité à 15 sauts maximum.",
                    "OSPF (état des liens) : applique l’algorithme de Dijkstra sur la base LSDB pour calculer le plus court chemin.",
                    "VLAN 802.1Q : segmente logiquement les domaines de diffusion via des ports trunk étiquetés.",
                ],
                "definitions": [
                    {
                        "term": "Métrique",
                        "definition": "Valeur numérique utilisée par un protocole de routage pour comparer et élire la meilleure route (sauts pour RIP, coût de bande passante pour OSPF).",
                    },
                    {
                        "term": "Convergence",
                        "definition": "Délai nécessaire à l’ensemble des routeurs d’un réseau pour partager une vue cohérente après un changement de topologie.",
                    },
                    {
                        "term": "Trunk 802.1Q",
                        "definition": "Lien inter-commutateurs transportant plusieurs VLAN grâce à l’insertion d’une étiquette de 4 octets dans la trame Ethernet.",
                    },
                ],
            },
        ),
        Course(
            id="course-bd",
            subject_id="subj-bd",
            user_id=demo_user_id,
            title="Normalisation & Indexation SQL",
            chapter_label="Chap. 2",
            created_at=now - timedelta(days=4),
            summary_json={
                "sourceDocCount": 1,
                "updatedAt": now.isoformat(),
                "keyPoints": [
                    "Les formes normales (1NF, 2NF, 3NF, BCNF) éliminent la redondance et les anomalies de mise à jour.",
                    "Un index B-Tree réduit la complexité de recherche de O(n) à O(log n) sur les colonnes filtrées.",
                    "Les propriétés ACID garantissent l’atomicité, la cohérence, l’isolation et la durabilité des transactions.",
                ],
                "definitions": [
                    {
                        "term": "3NF (Troisième forme normale)",
                        "definition": "Relation en 2NF où aucun attribut non-clé ne dépend transitivement d’une clé candidate.",
                    },
                    {
                        "term": "Index B-Tree",
                        "definition": "Structure d’arbre équilibré maintenant les clés triées pour accélérer recherches exactes et requêtes par plage.",
                    },
                ],
            },
        ),
        Course(
            id="course-maths",
            subject_id="subj-maths",
            user_id=demo_user_id,
            title="Graphes & Probabilités",
            chapter_label="Chap. 4",
            created_at=now - timedelta(days=3),
            summary_json={
                "sourceDocCount": 1,
                "updatedAt": now.isoformat(),
                "keyPoints": [
                    "L’algorithme de Dijkstra calcule les plus courts chemins depuis une source unique dans un graphe à poids positifs.",
                    "Bellman-Ford gère les poids négatifs et détecte les cycles absorbants en O(|V|·|E|).",
                    "Le théorème de Bayes met à jour une probabilité a priori à partir d’une observation conditionnelle.",
                ],
                "definitions": [
                    {
                        "term": "Complexité Dijkstra",
                        "definition": "En O((|V| + |E|) log |V|) avec une file de priorité par tas binaire.",
                    }
                ],
            },
        ),
        Course(
            id="course-ia",
            subject_id="subj-ia",
            user_id=demo_user_id,
            title="Apprentissage Supervisé & RAG",
            chapter_label="Chap. 1",
            created_at=now - timedelta(days=2),
            summary_json={
                "sourceDocCount": 1,
                "updatedAt": now.isoformat(),
                "keyPoints": [
                    "La descente de gradient ajuste les paramètres dans la direction opposée au gradient de la fonction de perte.",
                    "La régularisation L2 (Ridge) pénalise les poids élevés pour réduire le surapprentissage (overfitting).",
                    "La validation croisée k-fold évalue la généralisation sans fuite de données.",
                ],
                "definitions": [
                    {
                        "term": "Overfitting",
                        "definition": "Situation où un modèle mémorise le bruit du jeu d’entraînement et généralise mal sur de nouvelles données.",
                    }
                ],
            },
        ),
    ]
    db.add_all(courses_data)
    db.flush()

    done_steps = {"textExtracted": True, "chunked": True, "indexed": True}
    docs_data = [
        Document(
            id="doc-routage-pdf",
            course_id="course-routage",
            user_id=demo_user_id,
            filename="cours_routage.pdf",
            doc_type="PDF_NATIF",
            size_bytes=1_840_200,
            page_count=24,
            chunk_count=4,
            indexing_status="INDEXE",
            steps_completed_json=done_steps,
            created_at=now - timedelta(days=5),
        ),
        Document(
            id="doc-osi-pdf",
            course_id="course-routage",
            user_id=demo_user_id,
            filename="cours_osi_vlan.pdf",
            doc_type="PDF_NATIF",
            size_bytes=1_120_400,
            page_count=12,
            chunk_count=2,
            indexing_status="INDEXE",
            steps_completed_json=done_steps,
            created_at=now - timedelta(days=4),
        ),
        Document(
            id="doc-bd-pdf",
            course_id="course-bd",
            user_id=demo_user_id,
            filename="bd_normalisation_index.pdf",
            doc_type="PDF_NATIF",
            size_bytes=980_500,
            page_count=10,
            chunk_count=2,
            indexing_status="INDEXE",
            steps_completed_json=done_steps,
            created_at=now - timedelta(days=4),
        ),
        Document(
            id="doc-maths-pdf",
            course_id="course-maths",
            user_id=demo_user_id,
            filename="maths_graphes_bayes.pdf",
            doc_type="PDF_NATIF",
            size_bytes=1_450_000,
            page_count=14,
            chunk_count=2,
            indexing_status="INDEXE",
            steps_completed_json=done_steps,
            created_at=now - timedelta(days=3),
        ),
        Document(
            id="doc-ia-pdf",
            course_id="course-ia",
            user_id=demo_user_id,
            filename="ia_ml_supervise.pdf",
            doc_type="PDF_NATIF",
            size_bytes=2_010_000,
            page_count=9,
            chunk_count=2,
            indexing_status="INDEXE",
            steps_completed_json=done_steps,
            created_at=now - timedelta(days=2),
        ),
    ]
    db.add_all(docs_data)
    db.flush()

    chunks_data = [
        ("chunk-ospf-12", "doc-routage-pdf", "course-routage", "cours_routage.pdf", "Chap. 3", 12,
         "Contrairement aux protocoles à vecteur de distance, OSPF utilise l'état des liens pour calculer le plus court chemin vers chaque sous-réseau via l'algorithme de Dijkstra, garantissant une convergence rapide sans boucle de routage. Chaque routeur maintient une base de données topologique (LSDB) identique au sein d'une même aire OSPF."),
        ("chunk-rip-15", "doc-routage-pdf", "course-routage", "cours_routage.pdf", "Chap. 3", 15,
         "RIP (Routing Information Protocol) est un protocole à vecteur de distance dont la métrique est uniquement le nombre de sauts (hop count). RIP limite les routes valides à 15 sauts maximum ; une distance de 16 sauts indique que le réseau de destination est inaccessible, ce qui restreint RIP aux petits réseaux."),
        ("chunk-bgp-18", "doc-routage-pdf", "course-routage", "cours_routage.pdf", "Chap. 3", 18,
         "BGP (Border Gateway Protocol) est le protocole de routage inter-domaine (EGP) utilisé entre systèmes autonomes (AS) sur Internet. Contrairement à OSPF ou RIP qui optimisent une métrique interne, BGP sélectionne les routes selon des politiques et attributs AS-PATH."),
        ("chunk-arp-06", "doc-routage-pdf", "course-routage", "cours_routage.pdf", "Chap. 2", 6,
         "Le protocole ARP (Address Resolution Protocol) résout une adresse IPv4 locale en adresse MAC physique via une requête diffusée en broadcast sur le segment Ethernet."),
        ("chunk-vlan-03", "doc-osi-pdf", "course-routage", "cours_osi_vlan.pdf", "Chap. 4", 3,
         "Un VLAN (Virtual Local Area Network) segmente un réseau physique de niveau 2 en plusieurs domaines de diffusion isolés. Les ports Trunk utilisant la norme IEEE 802.1Q insèrent une étiquette VLAN ID de 4 octets pour multiplexer plusieurs VLAN entre commutateurs."),
        ("chunk-osi-02", "doc-osi-pdf", "course-routage", "cours_osi_vlan.pdf", "Chap. 1", 2,
         "Le modèle OSI comporte 7 couches : Physique, Liaison de données, Réseau (routage IP), Transport (TCP/UDP), Session, Présentation et Application. La couche transport assure l’acheminement fiable bout-en-bout via TCP ou sans connexion via UDP."),
        ("chunk-bd-04", "doc-bd-pdf", "course-bd", "bd_normalisation_index.pdf", "Chap. 2", 4,
         "Une relation est en troisième forme normale (3NF) si elle est en 2NF et qu’aucun attribut non-clé ne dépend transitivement de la clé primaire. La normalisation réduit la redondance et prévient les anomalies d’insertion, de modification et de suppression."),
        ("chunk-bd-08", "doc-bd-pdf", "course-bd", "bd_normalisation_index.pdf", "Chap. 2", 8,
         "Les index B-Tree en PostgreSQL maintiennent les valeurs triées dans un arbre équilibré, offrant un accès en O(log n) pour les égalités et les intervalles. Les transactions respectent les propriétés ACID : Atomicité, Cohérence, Isolation et Durabilité."),
        ("chunk-maths-07", "doc-maths-pdf", "course-maths", "maths_graphes_bayes.pdf", "Chap. 4", 7,
         "L’algorithme de Dijkstra résout le problème du plus court chemin à partir d’un sommet source dans un graphe pondéré à arêtes positives en O((|V|+|E|) log |V|). Si des poids négatifs existent, Bellman-Ford est requis."),
        ("chunk-maths-11", "doc-maths-pdf", "course-maths", "maths_graphes_bayes.pdf", "Chap. 4", 11,
         "Le théorème de Bayes exprime la probabilité a posteriori P(A|B) = P(B|A) · P(A) / P(B), fondamentale en inférence statistique et en classification probabiliste."),
        ("chunk-ia-03", "doc-ia-pdf", "course-ia", "ia_ml_supervise.pdf", "Chap. 1", 3,
         "Le surapprentissage (overfitting) survient lorsque le modèle possède trop de capacité et mémorise le bruit d’entraînement. On le limite par la validation croisée k-fold, la régularisation L2 (Ridge) ou l’augmentation de données."),
        ("chunk-ia-06", "doc-ia-pdf", "course-ia", "ia_ml_supervise.pdf", "Chap. 1", 6,
         "Dans une architecture RAG (Retrieval-Augmented Generation), la requête utilisateur est encodée par un modèle d’embedding puis comparée par similarité cosinus aux passages stockés dans une base vectorielle telle que Qdrant avant la synthèse LLM."),
    ]
    for cid, did, crsid, dname, ch, pg, txt in chunks_data:
        db.add(
            DocumentChunk(
                id=cid,
                document_id=did,
                course_id=crsid,
                user_id=demo_user_id,
                doc_name=dname,
                chapter_label=ch,
                page_number=pg,
                text_content=txt,
                has_qdrant_vector=False,
            )
        )

    db.add_all(
        [
            RagSession(
                id="rag-seed-1",
                user_id=demo_user_id,
                course_id="course-routage",
                course_title="Routage dynamique & VLAN",
                subject_name="Réseaux",
                question="Quelle différence entre OSPF et RIP ?",
                answer="OSPF utilise l'état des liens et l'algorithme de Dijkstra pour converger rapidement sans boucle, tandis que RIP est un protocole à vecteur de distance qui compte les sauts et reste limité à 15 sauts maximum.",
                out_of_scope=False,
                created_at=now - timedelta(hours=3),
                citations_json=[
                    {
                        "chunkId": "chunk-ospf-12",
                        "documentId": "doc-routage-pdf",
                        "courseId": "course-routage",
                        "docName": "cours_routage.pdf",
                        "chapterLabel": "Chap. 3",
                        "pageNumber": 12,
                        "totalPages": 24,
                        "excerpt": "OSPF utilise l'état des liens pour calculer le plus court chemin vers chaque sous-réseau via l'algorithme de Dijkstra, garantissant une convergence rapide sans boucle de routage.",
                        "contextBefore": "Contrairement aux protocoles à vecteur de distance qui échangent l'intégralité de leur table de routage avec leurs voisins immédiats...",
                        "contextAfter": "Chaque routeur maintient ainsi une base de données topologique (LSDB) identique au sein d'une même aire OSPF.",
                        "score": 0.89,
                    },
                    {
                        "chunkId": "chunk-rip-15",
                        "documentId": "doc-routage-pdf",
                        "courseId": "course-routage",
                        "docName": "cours_routage.pdf",
                        "chapterLabel": "Chap. 3",
                        "pageNumber": 15,
                        "totalPages": 24,
                        "excerpt": "RIP limite les routes valides à 15 sauts maximum ; une distance de 16 sauts indique que le réseau de destination est inaccessible.",
                        "contextBefore": "RIP (Routing Information Protocol) est un protocole à vecteur de distance dont la métrique est le nombre de sauts.",
                        "contextAfter": "Cela restreint son usage aux réseaux de petite taille.",
                        "score": 0.85,
                    },
                ],
            ),
            RagSession(
                id="rag-seed-2",
                user_id=demo_user_id,
                course_id="course-routage",
                course_title="Routage dynamique & VLAN",
                subject_name="Réseaux",
                question="Quel est le prix d'un routeur Cisco ?",
                answer="Pas d'information dans vos cours. Aucun passage pertinent n'a été trouvé dans les documents indexés.",
                out_of_scope=True,
                created_at=now - timedelta(days=1),
                citations_json=[],
            ),
        ]
    )

    nodes_data = [
        ("node-reseaux", "Réseaux", "Réseaux & Protocoles", 92, "maitrise", "Chap. 1 à 4 • 2 documents indexés",
         "Architecture en couches, routage IP et commutation Ethernet.", ["Chap. 1 • p.2", "Chap. 3 • p.12"], [], 0),
        ("node-osi", "OSI", "Modèle OSI", 95, "maitrise", "Chap. 1 • 7 couches & encapsulation",
         "Modèle de référence réseau à 7 couches de Physique à Application.", ["Chap. 1 • p.2"], ["node-reseaux"], 1),
        ("node-tcpip", "TCP/IP", "Suite TCP/IP", 88, "maitrise", "Chap. 2 • Adressage & transport",
         "Transport fiable (TCP) ou datagramme léger (UDP) sur IP.", ["Chap. 1 • p.2", "Chap. 2 • p.6"], ["node-reseaux"], 1),
        ("node-routage", "Routage", "Routage dynamique", 72, "moyen", "Chap. 3 • Statique vs dynamique",
         "Calcul et sélection des meilleurs chemins entre sous-réseaux IP.", ["Chap. 3 • p.12", "Chap. 3 • p.15"], ["node-osi", "node-tcpip"], 2),
        ("node-ospf", "OSPF", "Protocole OSPF", 68, "moyen", "Chap. 3 • État des liens (Dijkstra)",
         "Protocole à état des liens construisant une LSDB et exécutant Dijkstra.", ["Chap. 3 • p.12"], ["node-routage"], 3),
        ("node-rip", "RIP", "Vecteur de distance (RIP)", 54, "faible", "Chap. 3 • Limité à 15 sauts",
         "Chaque routeur partage sa table avec ses voisins. La métrique est le nombre de sauts (15 max pour RIP).", ["Chap. 3 • p.15"], ["node-routage"], 3),
        ("node-vlan", "VLAN", "Segmentation VLAN", 42, "faible", "Chap. 4 • Segmentation & 802.1Q",
         "Isolation logique des domaines de diffusion de niveau 2.", ["Chap. 4 • p.3"], ["node-osi"], 2),
        ("node-trunk", "Trunk", "Trunking VLAN", 48, "faible", "Chap. 4 • Ports trunk inter-switch",
         "Lien multiplexant plusieurs VLAN via étiquetage IEEE 802.1Q.", ["Chap. 4 • p.3"], ["node-vlan"], 3),
    ]
    for nid, lbl, ft, pct, lvl, desc, defn, seen, parents, tier in nodes_data:
        db.add(
            MasteryNode(
                id=nid,
                subject_id="subj-reseaux",
                course_id="course-routage",
                label=lbl,
                full_title=ft,
                mastery_percent=pct,
                level=level(pct),
                description=desc,
                definition=defn,
                seen_in_json=seen,
                parent_ids_json=parents,
                tier=tier,
            )
        )

    db.add_all(
        [
            Flashcard(
                id="fc-1",
                course_id="course-routage",
                course_title="Routage dynamique & VLAN",
                notion_id="node-rip",
                question="Quelle est la limite maximale de sauts du protocole RIP ?",
                answer="15 sauts maximum (à 16 sauts, la destination est jugée inaccessible).",
                source_label="Chap. 3 • p.15",
                confidence="a_revoir",
            ),
            Flashcard(
                id="fc-2",
                course_id="course-routage",
                course_title="Routage dynamique & VLAN",
                notion_id="node-ospf",
                question="Quel algorithme OSPF exécute-t-il sur sa base LSDB ?",
                answer="L'algorithme du plus court chemin de Dijkstra (SPF).",
                source_label="Chap. 3 • p.12",
                confidence="moyen",
            ),
            Flashcard(
                id="fc-3",
                course_id="course-routage",
                course_title="Routage dynamique & VLAN",
                notion_id="node-vlan",
                question="Quelle norme IEEE définit l’étiquetage des trames sur un lien Trunk ?",
                answer="La norme IEEE 802.1Q (ajout d’un tag de 4 octets).",
                source_label="Chap. 4 • p.3",
                confidence="a_revoir",
            ),
            Flashcard(
                id="fc-4",
                course_id="course-bd",
                course_title="Normalisation & Indexation SQL",
                notion_id="node-bd-3nf",
                question="Quelle condition distingue la 3NF de la 2NF ?",
                answer="Aucun attribut non-clé ne dépend transitivement d'une clé candidate.",
                source_label="Chap. 2 • p.4",
                confidence="acquis",
            ),
        ]
    )

    db.add_all(
        [
            Recommendation(
                id="rec-1",
                course_id="course-routage",
                priority="Prioritaire",
                notion_name="Vecteur de distance",
                source_label="Chap. 3 • p.15",
                reason="Erreur récente sur la limite de sauts RIP et les boucles de routage.",
            ),
            Recommendation(
                id="rec-2",
                course_id="course-routage",
                priority="Important",
                notion_name="Sous-réseaux & OSPF",
                source_label="Chap. 3 • p.12",
                reason="Score intermédiaire (68 %) sur le calcul SPF et les aires OSPF.",
            ),
            Recommendation(
                id="rec-3",
                course_id="course-routage",
                priority="À consolider",
                notion_name="Trunking VLAN 802.1Q",
                source_label="Chap. 4 • p.3",
                reason="Maîtrise faible (42 %) sur la séparation des domaines de diffusion.",
            ),
        ]
    )

    for idx, (label, score) in enumerate(
        [("S1", 62), ("S2", 67), ("S3", 71), ("S4", 75), ("Auj.", 78)]
    ):
        db.add(
            MasteryEvolution(
                user_id=demo_user_id,
                label=label,
                score=score,
                order_index=idx,
            )
        )
