"""Build course-only practice when a learner selects a concept or AI is unavailable."""
import random

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.knowledge import course_nodes, find_node
from app.models import Course, Flashcard


# Plausible alternatives for the bundled flashcards.
DEMO_ALTERNATIVES = {
    "fc-1": ["16 sauts maximum.", "255 sauts maximum.", "Une valeur illimitée."],
    "fc-2": ["Bellman-Ford.", "Le tri de Kruskal.", "La recherche binaire."],
    "fc-4": ["Chaque table doit posséder un index.", "Toutes les clés sont simples.", "Les clés étrangères sont interdites."],
    "fc-3": ["IEEE 802.3 (Ethernet).", "IEEE 802.11 (Wi-Fi).", "IEEE 802.1X (contrôle d’accès)."],
}


def practice_questions(db: Session, course: Course, focus: list[str], count: int) -> list[dict]:
    nodes = course_nodes(db, course.id)
    targets = sorted(nodes, key=lambda n: (n.mastery_percent, n.label))
    if focus:
        targets = list(dict.fromkeys(n for tag in focus if (n := find_node(nodes, tag))))

    cards = db.scalars(select(Flashcard).where(Flashcard.course_id == course.id)).all()
    questions = []
    for node in targets[:count]:
        card = next((c for c in cards if c.notion_id == node.id), None)
        if card:
            prompt, answer = card.question, card.answer
            others = DEMO_ALTERNATIVES.get(card.id, [c.answer for c in cards])
            source = card.source_label
        else:
            prompt = f"Quel énoncé correspond à la notion « {node.label} » ?"
            answer = node.definition
            others = [n.definition for n in nodes]
            source = (node.seen_in_json or [course.chapter_label])[0]
        if not answer:
            continue
        choices = list(dict.fromkeys([answer, *others]))
        for extra in (
            "Cette notion ne s’applique qu’en l’absence de données.",
            "Il s’agit uniquement d’une convention de mise en page.",
            "Aucun lien avec le contenu de ce chapitre.",
        ):
            if len(choices) < 4 and extra not in choices:
                choices.append(extra)
        choices = choices[:4]
        random.shuffle(choices)
        questions.append({
            "prompt": prompt, "options": choices, "correctIndex": choices.index(answer),
            "notionTag": node.label, "sourceLabel": source, "explanation": answer,
        })
    return questions
