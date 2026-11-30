from app.integrations.google_ai import _parse_json_candidate


def test_parse_json_candidate_accepts_fenced_json() -> None:
    parsed = _parse_json_candidate(
        """```json
        {"dish_name":"Couscous","confidence":0.8}
        ```"""
    )
    assert parsed == {"dish_name": "Couscous", "confidence": 0.8}


def test_parse_json_candidate_extracts_json_from_extra_text() -> None:
    parsed = _parse_json_candidate(
        """Here is the result:
        {"glycemic_impact":"modéré","confidence":72}
        Use with caution."""
    )
    assert parsed == {"glycemic_impact": "modéré", "confidence": 72}
