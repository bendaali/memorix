"""Course-scoped concept extraction, dependencies and quiz feedback."""
from __future__ import annotations

import re
import unicodedata
from collections import Counter
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.chunking import page_texts
from app.models import Course, DocumentChunk, MasteryNode


def key(value: str) -> str:
    plain = unicodedata.normalize("NFKD", value.casefold().replace("+", " plus ").replace("#", " sharp "))
    return " ".join(re.findall(r"\w+", "".join(c for c in plain if not unicodedata.combining(c))))


def level(score: int) -> str:
    return "maitrise" if score >= 80 else "moyen" if score >= 55 else "faible"


def contains(text: str, term: str) -> bool:
    return bool(term) and f" {term} " in f" {text} "


def course_nodes(db: Session, course_id: str) -> list[MasteryNode]:
    return list(db.scalars(select(MasteryNode).where(
        MasteryNode.course_id == course_id
    ).order_by(MasteryNode.tier, MasteryNode.label)))


def find_node(nodes: list[MasteryNode], tag: str) -> MasteryNode | None:
    target = key(tag)
    for node in nodes:
        if target in (key(node.label), key(node.full_title)):
            return node
    # "Adresse IP" and "TCP/IP" must never silently resolve to IP.
    for node in nodes:
        if node.label.isupper() and target == "protocole " + key(node.label):
            return node
    return None


# Curated examples for the bundled excerpts. Real imports have generated chunk IDs.
DEMO_TERMS = {
    "chunk-bd-04": [
        ("Normalisation", "Organisation des relations pour réduire la redondance et les anomalies de mise à jour."),
        ("3NF", "Forme de normalisation qui exclut les dépendances transitives des attributs non-clés envers une clé candidate."),
    ],
    "chunk-bd-08": [
        ("Index B-Tree", "Arbre équilibré qui accélère les recherches par égalité ou par intervalle."),
        ("ACID", "Atomicité, cohérence, isolation et durabilité des transactions."),
    ],
    "chunk-maths-07": [
        ("Plus court chemin", "Chemin de poids total minimal entre deux sommets."),
        ("Dijkstra", "Algorithme de plus court chemin pour des poids non négatifs."),
        ("Bellman-Ford", "Algorithme de plus court chemin qui accepte des arêtes de poids négatif."),
    ],
    "chunk-maths-11": [("Bayes", "Mise à jour de la probabilité d’une hypothèse après observation d’un événement.")],
    "chunk-ia-03": [
        ("Surapprentissage", "Un modèle mémorise le bruit d’entraînement et généralise mal."),
        ("Validation croisée", "Évaluation sur plusieurs partitions pour détecter le surapprentissage."),
        ("Régularisation L2", "Pénalisation des poids élevés pour limiter le surapprentissage."),
    ],
    "chunk-ia-06": [
        ("Embedding", "Représentation vectorielle d’une requête ou d’un passage."),
        ("RAG", "Un embedding permet de retrouver des extraits afin de guider la réponse du modèle."),
    ],
}


def local_terms(text: str) -> list[tuple[str, str]]:
    """Prefer explicit glossary entries, then acronyms and recurring terms."""
    sentences = re.split(r"(?<=[.!?])\s+|[\n;]+", text)
    entries = []
    for sentence in sentences:
        match = re.match(
            r"^(?:[•#*-]\s*)?(?:[Ll]es? |[Ll]a |[Uu]n(?:e)? |[Ll]['’])?"
            r"([\w][\w /'’()-]{1,59}?)\s*(?:[:=]| est | désigne | signifie | is )\s*(.{8,})",
            sentence.strip(),
        )
        if match and len(match[1].split()) <= 6:
            entries.append((match[1].strip(), match[2][:450]))
    if entries:
        return entries
    acronyms = list(dict.fromkeys(re.findall(r"\b[A-ZÀ-Ö][A-ZÀ-Ö0-9-]{1,10}\b", text)))
    stop = {"comme", "entre", "cette", "leurs", "aussi", "ainsi", "cours", "selon",
            "permet", "chaque", "plusieurs", "autres", "exemple", "après", "avant",
            "about", "using", "their", "which", "these", "where", "there"}
    words = Counter(w for w in re.findall(r"\b[^\W\d_]{5,}\b", text.lower()) if w not in stop)
    terms = acronyms[:3] or [w.capitalize() for w, _ in words.most_common(2)]
    return [(term, next((s[:450] for s in sentences if term.lower() in s.lower()), text[:450]))
            for term in terms]


def connect(nodes: list[MasteryNode], hints: dict[str, list[str]]) -> None:
    """Keep explicit prerequisites and infer links from definitions, rejecting cycles."""
    by_id = {n.id: n for n in nodes}
    by_name = {key(n.label): n for n in nodes}
    edges: dict[str, list[str]] = {n.id: [] for n in nodes}

    def add(child: str, parent: str) -> None:
        if parent not in edges or parent in edges[child] or len(edges[child]) >= 3:
            return
        pending, seen = [parent], set()
        while pending:
            current = pending.pop()
            if current == child:
                return
            if current not in seen:
                seen.add(current)
                pending.extend(edges[current])
        edges[child].append(parent)

    for node in nodes:
        for name in hints.get(key(node.label), []):
            if key(name) in by_name:
                add(node.id, by_name[key(name)].id)
        if key(node.label) not in hints:
            for parent_id in node.parent_ids_json or []:
                add(node.id, parent_id)
    for node in nodes:
        if edges[node.id] or node.id.startswith("node-"):
            continue
        definition = key(node.definition)
        for name, other in by_name.items():
            if contains(definition, name):
                add(node.id, other.id)

    depths: dict[str, int] = {}

    def depth(node_id: str) -> int:
        if node_id not in depths:
            depths[node_id] = 1 + max((depth(p) for p in edges[node_id]), default=-1)
        return depths[node_id]

    for node_id, node in by_id.items():
        node.parent_ids_json = edges[node_id]
        node.tier = depth(node_id)


def new_node(course: Course, label: str, definition: str, sources: list[str]) -> MasteryNode:
    return MasteryNode(
        id=f"concept-{uuid4().hex}", subject_id=course.subject_id, course_id=course.id,
        label=label[:80], full_title=label[:160], definition=definition,
        description=course.title[:255], seen_in_json=sources, parent_ids_json=[],
        mastery_percent=50, level=level(50), tier=0,
    )


def sync_graph(db: Session, course: Course, *, prune: bool = False) -> list[MasteryNode]:
    """Merge sources in the current transaction, retaining IDs and earned scores."""
    db.scalar(select(Course.id).where(Course.id == course.id).with_for_update())
    chunks = db.scalars(select(DocumentChunk).where(
        DocumentChunk.course_id == course.id, DocumentChunk.user_id == course.user_id
    ).order_by(DocumentChunk.document_id, DocumentChunk.page_number, DocumentChunk.id)).all()
    nodes = course_nodes(db, course.id)
    pages = page_texts(chunks)
    texts = [(chunk, key(text)) for chunk, text in pages]
    hints = {}
    candidates = {}
    curated_sources = {}
    for chunk in chunks:
        for term, definition in DEMO_TERMS.get(chunk.id, []):
            candidates[key(term)] = (term, definition)
            curated_sources[key(term)] = chunk
    summary = course.summary_json or {}
    for item in summary.get("definitions") or []:
        if not isinstance(item, dict):
            continue
        term = str(item.get("term") or "").strip()[:80]
        definition = str(item.get("definition") or "").strip()
        if curated_sources and (key(term) == "overfitting" or any(
            contains(key(term), known) for known in curated_sources
        )):
            continue
        if key(term) and definition:
            candidates[key(term)] = (term, definition)
            if "prerequisites" in item:
                hints[key(term)] = [str(p) for p in item.get("prerequisites") or []]
    # Bound the automatic map. Quiz concepts can still extend it.
    per_doc = Counter()
    for chunk, text in pages:
        if chunk.id in DEMO_TERMS or chunk.course_id == "course-routage" and not chunk.id.startswith("chunk-doc-"):
            continue
        if per_doc[chunk.document_id] >= 12:
            continue
        for term, definition in local_terms(text):
            if per_doc[chunk.document_id] >= 12:
                break
            if key(term) and key(term) not in candidates:
                candidates[key(term)] = (term, definition)
                per_doc[chunk.document_id] += 1

    for node in nodes[:]:
        node.level = level(node.mastery_percent)
        if prune:
            matches = [c for c, text in texts if contains(text, key(node.label)) or c is curated_sources.get(key(node.label))]
            if not matches:
                db.delete(node)
                nodes.remove(node)
                continue
            node.definition = matches[0].text_content[:450]
            node.parent_ids_json = []
            node.seen_in_json = []
    for term, definition in candidates.values():
        node = next((n for n in nodes if key(n.label) == key(term)), None)
        if not node:
            node = new_node(course, term, definition, [])
            nodes.append(node)
            db.add(node)
        elif node.id.startswith("concept-") and key(term) == key(node.label):
            node.definition = definition
    for node in nodes:
        if node.id.startswith("node-") and not prune:
            continue
        sources = [f"{c.doc_name} · p. {c.page_number}" for c, text in texts
                   if contains(text, key(node.label)) or c is curated_sources.get(key(node.label))]
        if sources or not node.seen_in_json:
            node.seen_in_json = list(dict.fromkeys(sources))[:6] or [f"{course.chapter_label} · synthèse"]
    connect(nodes, hints)
    db.flush()
    return nodes


def apply_answers(db: Session, course: Course, corrections: list[dict]) -> list[MasteryNode]:
    nodes = course_nodes(db, course.id)
    results = {}
    for answer in corrections:
        tag = answer["notionTag"].strip()[:80]
        node = find_node(nodes, tag)
        if not key(tag) or (not node and key(tag) in ("notion", key(course.title))):
            continue
        if not node:
            node = new_node(course, tag, answer["explanation"], [answer["sourceLabel"] or course.chapter_label])
            nodes.append(node)
            db.add(node)
        answer["notionTag"] = node.label
        results[node.id] = results.get(node.id, True) and answer["isCorrect"]
    for node in nodes:
        if node.id in results:
            delta = 8 if results[node.id] else -12
            node.mastery_percent = min(98, max(25, node.mastery_percent + delta))
            node.level = level(node.mastery_percent)
    connect(nodes, {})
    return [n for n in nodes if n.id in results and not results[n.id]]


def recommend(nodes: list[MasteryNode]) -> list[dict]:
    return [
        {
            "id": f"rec-{n.id}", "courseId": n.course_id, "notionName": n.label,
            "priority": "Prioritaire" if n.mastery_percent < 55 else "À consolider",
            "sourceLabel": (n.seen_in_json or [n.description])[0][:120],
            "reason": f"Maîtrise de {n.mastery_percent} %. Relisez la source puis refaites un quiz ciblé.",
        }
        for n in sorted(nodes, key=lambda n: (n.mastery_percent, n.label))[:5]
    ]
