from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies import CurrentUser, get_current_user
from app.integrations.google_ai import generate_google_json, generate_google_multimodal_json
from app.schemas.common import ApiResponse, FastingWindow
from app.services import repository

router = APIRouter(prefix="/nutrition", tags=["nutrition"])

MEAL_DB = {
    "brik": {"estimated_carbs": 28, "estimated_calories": 240, "risk_note": "moderate", "safer_alt": "brik au four + salade"},
    "chorba": {"estimated_carbs": 18, "estimated_calories": 140, "risk_note": "low", "safer_alt": "chorba legere sans pain ajoute"},
    "couscous": {"estimated_carbs": 55, "estimated_calories": 520, "risk_note": "high", "safer_alt": "portion reduite + legumes + proteine"},
    "ojja": {"estimated_carbs": 10, "estimated_calories": 260, "risk_note": "low", "safer_alt": "ojja tomate avec moins de pain"},
    "patisseries": {"estimated_carbs": 65, "estimated_calories": 430, "risk_note": "high", "safer_alt": "fruit + yaourt nature"},
}


class MealAnalyzeIn(BaseModel):
    dish_name: str = Field(min_length=2)
    portion_multiplier: float = Field(default=1.0, ge=0.2, le=4.0)
    fasting_window: FastingWindow = FastingWindow.IFTAR
    current_glucose_mg_dl: float | None = None


class NutritionContextIn(BaseModel):
    diabetes_type: str | None = Field(default=None, max_length=64)
    current_glucose: float | None = Field(default=None, ge=20, le=700)
    target_range: str | None = Field(default=None, max_length=64)
    meal_timing: str | None = Field(default=None, max_length=64)
    activity_context: str | None = Field(default=None, max_length=255)
    treatment_context: str | None = Field(default=None, max_length=255)
    carb_sensitivity: str | None = Field(default=None, max_length=128)
    portion_size: str | None = Field(default=None, max_length=128)
    other_context: str | None = Field(default=None, max_length=255)


class FoodPhotoAnalyzeIn(BaseModel):
    image_base64: str = Field(min_length=32)
    mime_type: str = Field(default="image/jpeg", max_length=100)
    context: NutritionContextIn | None = None


class EstimatedComposition(BaseModel):
    protein: str
    carbs: str
    fat: str


class EstimatedMacros(BaseModel):
    protein_g: float = Field(ge=0)
    carbs_g: float = Field(ge=0)
    fat_g: float = Field(ge=0)


class FoodPhotoAnalysis(BaseModel):
    dish_name: str
    is_tunisian_likely: bool
    confidence: float = Field(ge=0.0, le=1.0)
    estimated_calories_kcal: int = Field(ge=0)
    estimated_macros_g: EstimatedMacros
    visible_ingredients: list[str]
    possible_hidden_ingredients: list[str]
    estimated_composition: EstimatedComposition
    notes: str


class GlycemicAssessment(BaseModel):
    glycemic_impact: str
    confidence: int = Field(ge=0, le=100)
    summary: str
    risk_factors: list[str]
    protective_factors: list[str]
    practical_advice: list[str]
    warning: str


FOOD_PHOTO_PROMPT = """Analyze this food photo.
Identify the dish.
Say whether it appears Tunisian.
List visible ingredients.
List likely hidden ingredients separately.
Estimate the dish composition.
Return strict JSON only.
If uncertain, say so."""


FOOD_PHOTO_SCHEMA_TEXT = """{
  "dish_name": "string",
  "is_tunisian_likely": true,
  "confidence": 0.0,
  "estimated_calories_kcal": 0,
  "estimated_macros_g": {
    "protein_g": 0,
    "carbs_g": 0,
    "fat_g": 0
  },
  "visible_ingredients": ["string"],
  "possible_hidden_ingredients": ["string"],
  "estimated_composition": {
    "protein": "string",
    "carbs": "string",
    "fat": "string"
  },
  "notes": "string"
}"""


def _coerce_string_list(value: object, *, limit: int | None = None) -> list[str]:
    if isinstance(value, list):
        items = [str(item).strip() for item in value if str(item).strip()]
    elif isinstance(value, str):
        normalized = value.replace(";", "\n").replace(",", "\n")
        items = [item.strip("-• \t") for item in normalized.splitlines() if item.strip("-• \t")]
    else:
        items = []
    return items[:limit] if limit is not None else items


def _normalize_glycemic_impact(value: object) -> str:
    raw = str(value or "").strip().lower()
    normalized = raw.replace("eleve", "élevé").replace("modere", "modéré")
    if "faible" in normalized:
        return "faible"
    if "mod" in normalized:
        return "modéré"
    if "élev" in normalized or "haut" in normalized:
        return "élevé"
    return "modéré"


def _normalize_confidence(value: object) -> int:
    try:
        parsed = float(value)
    except Exception:
        return 0
    if 0.0 <= parsed <= 1.0:
        parsed *= 100.0
    return max(0, min(100, int(round(parsed))))


def _normalize_glycemic_payload(payload: dict) -> dict:
    return {
        "glycemic_impact": _normalize_glycemic_impact(payload.get("glycemic_impact")),
        "confidence": _normalize_confidence(payload.get("confidence")),
        "summary": str(payload.get("summary") or "").strip(),
        "risk_factors": _coerce_string_list(payload.get("risk_factors")),
        "protective_factors": _coerce_string_list(payload.get("protective_factors")),
        "practical_advice": _coerce_string_list(payload.get("practical_advice"), limit=3),
        "warning": str(payload.get("warning") or "").strip(),
    }


def _clean_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _derive_context(db: Session, user_id: str, user_context: NutritionContextIn | None) -> tuple[dict[str, str], list[str]]:
    profile = repository.get_patient_context_profile(db, user_id)
    readings = repository.list_glucose_readings(db, user_id)
    latest_glucose = readings[0].value_mg_dl if readings else None

    merged = {
        "diabetes_type": _clean_optional(getattr(user_context, "diabetes_type", None)) or "",
        "current_glucose": str(getattr(user_context, "current_glucose", None) or latest_glucose or ""),
        "target_range": _clean_optional(getattr(user_context, "target_range", None)) or "80-130 mg/dL",
        "meal_timing": _clean_optional(getattr(user_context, "meal_timing", None)) or "",
        "activity_context": _clean_optional(getattr(user_context, "activity_context", None)) or "",
        "treatment_context": _clean_optional(getattr(user_context, "treatment_context", None)) or "",
        "carb_sensitivity": _clean_optional(getattr(user_context, "carb_sensitivity", None)) or "",
        "portion_size": _clean_optional(getattr(user_context, "portion_size", None)) or "",
        "other_context": _clean_optional(getattr(user_context, "other_context", None))
        or (profile.notes.strip() if profile and profile.notes else ""),
    }
    missing = [key for key, value in merged.items() if not str(value).strip()]
    merged = {key: (value if str(value).strip() else "non renseigné") for key, value in merged.items()}
    return merged, missing


def _build_glycemic_prompt(analysis: FoodPhotoAnalysis, context: dict[str, str]) -> str:
    return f"""Tu es un assistant nutritionnel orienté diabète.

Ta tâche:
À partir des informations du plat détecté et du contexte utilisateur, estime l'effet probable de ce repas sur la glycémie d'une personne diabétique.

Données d'entrée:
- Nom du plat: {analysis.dish_name}
- Confiance de détection: {analysis.confidence}
- Calories estimées: {analysis.estimated_calories_kcal}
- Glucides: {analysis.estimated_macros_g.carbs_g}
- Protéines: {analysis.estimated_macros_g.protein_g}
- Lipides: {analysis.estimated_macros_g.fat_g}
- Ingrédients visibles: {", ".join(analysis.visible_ingredients) or "aucun"}
- Ingrédients possibles: {", ".join(analysis.possible_hidden_ingredients) or "aucun"}
- Notes culinaires: {analysis.notes}

Contexte utilisateur:
- Type de diabète: {context["diabetes_type"]}
- Glycémie actuelle: {context["current_glucose"]}
- Objectif glycémique: {context["target_range"]}
- Moment du repas: {context["meal_timing"]}
- Activité récente/prévue: {context["activity_context"]}
- Traitement en cours: {context["treatment_context"]}
- Sensibilité connue aux glucides: {context["carb_sensitivity"]}
- Taille de portion: {context["portion_size"]}
- Autres facteurs: {context["other_context"]}

Instructions:
1. Estime la charge glycémique probable du repas en tenant compte:
   - des glucides totaux
   - de la présence de lipides et protéines pouvant ralentir l'absorption
   - des ingrédients susceptibles de contenir amidon, sucres cachés ou concentré de tomate
   - de la portion
   - du contexte glycémique utilisateur

2. Donne une conclusion prudente, non médicale, sur l'impact probable:
   - faible
   - modéré
   - élevé

3. Explique brièvement pourquoi, en langage simple.

4. Donne 3 conseils pratiques maximum, adaptés au contexte.

5. Si les données sont insuffisantes ou incertaines, le dire clairement.

6. Ne jamais donner de dosage d'insuline, ne jamais remplacer un professionnel de santé, ne jamais formuler de diagnostic.

Important:
- Tous les champs textuels doivent etre en tunisien derja ecrit uniquement en caracteres arabes.
- N'utilise jamais Arabizi, transliteration latine, ni tunisien en lettres latines.
- Retourne un JSON strict, sans markdown.

Format de sortie requis en JSON:
{{
  "glycemic_impact": "faible | modéré | élevé",
  "confidence": 0,
  "summary": "explication courte en 2 à 4 phrases",
  "risk_factors": ["..."],
  "protective_factors": ["..."],
  "practical_advice": ["...", "...", "..."],
  "warning": "message de prudence si nécessaire"
}}"""


@router.post("/analyze-meal", response_model=ApiResponse)
def analyze_meal(payload: MealAnalyzeIn, user: CurrentUser = Depends(get_current_user)) -> ApiResponse:
    dish_key = payload.dish_name.strip().lower()
    base = MEAL_DB.get(
        dish_key,
        {
            "estimated_carbs": 30,
            "estimated_calories": 280,
            "risk_note": "unknown",
            "safer_alt": "ajouter fibres et reduire sucres rapides",
        },
    )
    est = round(base["estimated_carbs"] * payload.portion_multiplier, 1)
    calories = round(base["estimated_calories"] * payload.portion_multiplier)
    glycemic_pressure = "moderate"
    if est >= 50:
        glycemic_pressure = "high"
    elif est <= 20:
        glycemic_pressure = "low"

    recommendation = {
        "suhoor": "Priviligier fibres + proteines + hydratation progressive.",
        "day": "Eviter les efforts intenses si signes de faiblesse.",
        "iftar": "Commencer par eau/soupe puis fractionner la portion.",
    }
    window_key = payload.fasting_window.value.lower().replace("_pre", "")
    contextual = recommendation.get(window_key, recommendation["iftar"])

    return ApiResponse(
        data={
            "dish_name": payload.dish_name,
            "estimated_carbs_g": est,
            "estimated_calories_kcal": calories,
            "glycemic_pressure": glycemic_pressure,
            "risk_note": base["risk_note"],
            "portion_tip": "Limiter la portion a 1x si glycemie deja elevee.",
            "safer_alternative": base["safer_alt"],
            "contextual_recommendation": contextual,
            "user_id": user.user_id,
        }
    )


@router.get("/recommendations", response_model=ApiResponse)
def recommendations(
    window: str = Query(default="iftar", pattern="^(suhoor|day|iftar)$"),
    glucose_mg_dl: float = Query(default=120, ge=40, le=500),
    user: CurrentUser = Depends(get_current_user),
) -> ApiResponse:
    if window == "suhoor":
        meal = ["oeufs", "avoine", "yaourt nature", "eau"]
    elif window == "day":
        meal = ["hydratation a l'iftar planifiee", "surveillance symptomatique"]
    else:
        meal = ["chorba", "proteine maigre", "legumes", "petite portion de glucides"]

    warning = None
    if glucose_mg_dl < 70:
        warning = "Priorite securite: traiter l'hypoglycemie immediatement."
    elif glucose_mg_dl > 250:
        warning = "Risque eleve: eviter sucres rapides et recontroler rapidement."

    return ApiResponse(data={"window": window, "recommended_items": meal, "warning": warning, "user_id": user.user_id})


@router.post("/analyze-photo", response_model=ApiResponse)
def analyze_food_photo(
    payload: FoodPhotoAnalyzeIn,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    system_instruction = (
        "You analyze food images for a diabetes-support app. "
        "Return valid JSON only. Do not add markdown fences. "
        "Use concise strings and arrays. If uncertain, state uncertainty in notes."
    )
    prompt = f"{FOOD_PHOTO_PROMPT}\n\nReturn exactly this JSON shape:\n{FOOD_PHOTO_SCHEMA_TEXT}"
    result = generate_google_multimodal_json(
        prompt=prompt,
        image_base64=payload.image_base64,
        mime_type=payload.mime_type,
        language="FR",
        system_instruction=system_instruction,
        temperature=0.1,
        max_output_tokens=480,
    )
    if not result:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gemini food photo analysis is unavailable.",
        )
    try:
        parsed = FoodPhotoAnalysis.model_validate(result["json"])
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Gemini returned an invalid food-analysis payload.",
        ) from exc

    context_used, missing_fields = _derive_context(db, user.user_id, payload.context)
    glycemic_result = generate_google_json(
        prompt=_build_glycemic_prompt(parsed, context_used),
        language="FR",
        system_instruction=(
            "You are producing a diabetes-friendly nutrition impact assessment. "
            "Return valid JSON only. All text fields must be in Tunisian derja written in Arabic script only. "
            "Never use Arabizi, Latin transliteration, or French spelling for Tunisian output. "
            "Never give medication dosage advice."
        ),
        temperature=0.15,
        max_output_tokens=420,
    )
    if not glycemic_result:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gemini glycemic-impact analysis is unavailable.",
        )
    try:
        glycemic_assessment = GlycemicAssessment.model_validate(_normalize_glycemic_payload(glycemic_result["json"]))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Gemini returned an invalid glycemic-impact payload.",
        ) from exc

    return ApiResponse(
        message="Food photo analyzed",
        data={
            "analysis": parsed.model_dump(),
            "glycemic_assessment": glycemic_assessment.model_dump(),
            "context_used": context_used,
            "context_missing_fields": missing_fields,
            "user_id": user.user_id,
            "model_used": result["model"],
            "glycemic_model_used": glycemic_result["model"],
        },
    )
