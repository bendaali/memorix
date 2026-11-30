from dataclasses import dataclass


@dataclass
class TrustedSourceFact:
    source_name: str
    source_url: str
    excerpt: str


def lookup_trusted_source(query: str) -> TrustedSourceFact | None:
    q = query.lower()
    if "hypo" in q or "low" in q:
        return TrustedSourceFact(
            source_name="ADA Standards of Care",
            source_url="https://diabetesjournals.org/care/issue/49/Supplement_1",
            excerpt="Treat low glucose rapidly and recheck in about 15 minutes.",
        )
    if "ramadan" in q or "jeune" in q:
        return TrustedSourceFact(
            source_name="IDF-DAR Guidelines",
            source_url="https://idf.org/our-activities/care-prevention/ramadan/",
            excerpt="Breaking the fast is recommended when glucose becomes unsafe.",
        )
    if "nutrition" in q or "meal" in q or "iftar" in q or "shour" in q:
        return TrustedSourceFact(
            source_name="WHO Healthy Diet",
            source_url="https://www.who.int/news-room/fact-sheets/detail/healthy-diet",
            excerpt="Prefer fiber-rich foods and limit free sugars to reduce glycemic spikes.",
        )
    return None

