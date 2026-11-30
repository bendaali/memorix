from __future__ import annotations

import base64
import io
import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageFilter, ImageOps
from rapidocr import RapidOCR

from app.core.config import settings


def _normalize_base64(value: str | None) -> str:
    raw = (value or "").strip()
    if raw.startswith("data:") and "," in raw:
        return raw.split(",", 1)[1]
    return raw


@lru_cache(maxsize=1)
def get_ocr_engine() -> RapidOCR:
    try:
        return RapidOCR()
    except Exception as exc:
        raise RuntimeError(f"RapidOCR initialization failed: {exc}") from exc


def prewarm_glucose_ocr() -> None:
    if not settings.glucose_ocr_prewarm:
        return
    get_ocr_engine()


def _decode_image_base64(image_base64: str) -> Image.Image:
    normalized = _normalize_base64(image_base64)
    if not normalized:
        raise ValueError("Missing image payload")
    try:
        image_bytes = base64.b64decode(normalized)
    except Exception as exc:
        raise ValueError("Invalid base64 image payload") from exc

    try:
        return Image.open(io.BytesIO(image_bytes))
    except Exception as exc:
        raise ValueError("Unable to decode image bytes") from exc


def _prepare_image(image: Image.Image) -> Image.Image:
    prepared = ImageOps.exif_transpose(image).convert("L")
    prepared = ImageOps.autocontrast(prepared)
    prepared = prepared.filter(ImageFilter.SHARPEN)
    return prepared.point(lambda px: 255 if px > 160 else 0)


def _resize_for_contours(image: np.ndarray, target_height: int = 300) -> tuple[np.ndarray, float]:
    height, width = image.shape[:2]
    if height <= 0 or width <= 0:
        return image, 1.0
    scale = target_height / float(height)
    resized = cv2.resize(image, (max(1, int(width * scale)), target_height), interpolation=cv2.INTER_AREA)
    return resized, scale


def _find_display_contour(image: np.ndarray) -> np.ndarray | None:
    resized, _ = _resize_for_contours(image)
    gray = cv2.cvtColor(resized, cv2.COLOR_RGB2GRAY)
    filtered = cv2.bilateralFilter(gray, 11, 17, 17)
    edges = cv2.Canny(filtered, 30, 200)
    contours, _ = cv2.findContours(edges.copy(), cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)
    for contour in sorted(contours, key=cv2.contourArea, reverse=True)[:10]:
        perimeter = cv2.arcLength(contour, True)
        approx = cv2.approxPolyDP(contour, 0.02 * perimeter, True)
        if len(approx) == 4:
            return approx.reshape(4, 2).astype("float32")
    return None


def _order_points(points: np.ndarray) -> np.ndarray:
    ordered = np.zeros((4, 2), dtype="float32")
    sums = points.sum(axis=1)
    ordered[0] = points[np.argmin(sums)]
    ordered[2] = points[np.argmax(sums)]
    diffs = np.diff(points, axis=1)
    ordered[1] = points[np.argmin(diffs)]
    ordered[3] = points[np.argmax(diffs)]
    return ordered


def _normalize_display_surface(image: Image.Image) -> Image.Image:
    rgb_image = ImageOps.exif_transpose(image).convert("RGB")
    image_arr = np.array(rgb_image)
    _, scale = _resize_for_contours(image_arr)
    contour = _find_display_contour(image_arr)
    if contour is None or scale <= 0:
        return rgb_image

    source = _order_points(contour / scale)
    top_left, top_right, bottom_right, bottom_left = source

    width_top = np.linalg.norm(top_right - top_left)
    width_bottom = np.linalg.norm(bottom_right - bottom_left)
    height_right = np.linalg.norm(top_right - bottom_right)
    height_left = np.linalg.norm(top_left - bottom_left)
    max_width = max(int(width_top), int(width_bottom))
    max_height = max(int(height_right), int(height_left))
    if max_width < 40 or max_height < 40:
        return rgb_image

    destination = np.array(
        [[0, 0], [max_width - 1, 0], [max_width - 1, max_height - 1], [0, max_height - 1]],
        dtype="float32",
    )
    matrix = cv2.getPerspectiveTransform(source, destination)
    warped = cv2.warpPerspective(image_arr, matrix, (max_width, max_height))
    if warped.size == 0:
        return rgb_image
    return Image.fromarray(warped)


def _segment_ready_image(image: Image.Image) -> Image.Image:
    grayscale = ImageOps.exif_transpose(image).convert("L")
    grayscale = ImageOps.autocontrast(grayscale)
    return grayscale.point(lambda px: 255 if px > 160 else 0)


def _image_variants(image: Image.Image) -> list[tuple[str, Image.Image]]:
    prepared = _prepare_image(image)
    width, height = prepared.size
    variants = [("full", prepared)]
    variants.append(("display", prepared.crop((int(width * 0.12), int(height * 0.22), int(width * 0.88), int(height * 0.86)))))
    variants.append(("lower", prepared.crop((int(width * 0.08), int(height * 0.34), int(width * 0.92), int(height * 0.95)))))
    return variants


def _extract_display_crop(image: Image.Image) -> Image.Image:
    prepared = _segment_ready_image(image)
    width, height = prepared.size
    display = prepared.crop((int(width * 0.12), int(height * 0.22), int(width * 0.88), int(height * 0.86)))
    d_width, d_height = display.size
    return display.crop((int(d_width * 0.06), int(d_height * 0.14), int(d_width * 0.94), int(d_height * 0.70)))


def _column_dark_counts(image: Image.Image) -> list[int]:
    pixels = image.load()
    width, height = image.size
    counts: list[int] = []
    for x in range(width):
        dark = 0
        for y in range(height):
            if pixels[x, y] < 128:
                dark += 1
        counts.append(dark)
    return counts


def _find_digit_spans(image: Image.Image) -> list[tuple[int, int]]:
    counts = _column_dark_counts(image)
    height = image.size[1]
    threshold = max(2, int(height * 0.06))
    spans: list[tuple[int, int]] = []
    start: int | None = None
    for idx, count in enumerate(counts):
        if count >= threshold:
            if start is None:
                start = idx
        elif start is not None:
            if idx - start >= 4:
                spans.append((start, idx))
            start = None
    if start is not None and len(counts) - start >= 4:
        spans.append((start, len(counts)))

    merged: list[tuple[int, int]] = []
    for start, end in spans:
        if merged and start - merged[-1][1] <= 4:
            merged[-1] = (merged[-1][0], end)
        else:
            merged.append((start, end))
    return merged


def _trim_vertical_bounds(image: Image.Image) -> tuple[int, int] | None:
    pixels = image.load()
    width, height = image.size
    top = None
    bottom = None
    for y in range(height):
        if any(pixels[x, y] < 128 for x in range(width)):
            top = y
            break
    for y in range(height - 1, -1, -1):
        if any(pixels[x, y] < 128 for x in range(width)):
            bottom = y + 1
            break
    if top is None or bottom is None or bottom - top < 4:
        return None
    return top, bottom


def _segment_fill(image: Image.Image, box: tuple[float, float, float, float]) -> float:
    width, height = image.size
    left = max(0, min(width - 1, int(box[0] * width)))
    top = max(0, min(height - 1, int(box[1] * height)))
    right = max(left + 1, min(width, int(box[2] * width)))
    bottom = max(top + 1, min(height, int(box[3] * height)))
    pixels = image.crop((left, top, right, bottom)).load()
    dark = 0
    total = max(1, (right - left) * (bottom - top))
    for x in range(right - left):
        for y in range(bottom - top):
            if pixels[x, y] < 128:
                dark += 1
    return dark / total


def _classify_seven_segment_digit(image: Image.Image) -> str | None:
    normalized = ImageOps.expand(image, border=6, fill=255).resize((72, 120), Image.Resampling.NEAREST)
    if image.size[0] / max(image.size[1], 1) < 0.24:
        return "1"
    segments = {
        "a": (0.22, 0.03, 0.78, 0.16),
        "g": (0.22, 0.44, 0.78, 0.57),
        "d": (0.22, 0.84, 0.78, 0.97),
        "f": (0.04, 0.14, 0.22, 0.48),
        "b": (0.78, 0.14, 0.96, 0.48),
        "e": (0.04, 0.52, 0.22, 0.86),
        "c": (0.78, 0.52, 0.96, 0.86),
    }
    active = {name for name, box in segments.items() if _segment_fill(normalized, box) >= 0.20}
    patterns = {
        frozenset({"a", "b", "c", "d", "e", "f"}): "0",
        frozenset({"b", "c"}): "1",
        frozenset({"a", "b", "g", "e", "d"}): "2",
        frozenset({"a", "b", "g", "c", "d"}): "3",
        frozenset({"f", "g", "b", "c"}): "4",
        frozenset({"a", "f", "g", "c", "d"}): "5",
        frozenset({"a", "f", "g", "e", "c", "d"}): "6",
        frozenset({"a", "b", "c"}): "7",
        frozenset({"a", "b", "c", "d", "e", "f", "g"}): "8",
        frozenset({"a", "b", "c", "d", "f", "g"}): "9",
    }
    if frozenset(active) in patterns:
        return patterns[frozenset(active)]
    best_digit = None
    best_overlap = -1
    for pattern, digit in patterns.items():
        overlap = len(active & set(pattern))
        penalty = len(active ^ set(pattern))
        score = overlap - penalty
        if score > best_overlap:
            best_overlap = score
            best_digit = digit
    return best_digit if best_overlap >= 2 else None


def _recognize_seven_segment_display(image: Image.Image) -> str | None:
    crop = _extract_display_crop(image)
    spans = _find_digit_spans(crop)
    digits: list[str] = []
    for start, end in spans:
        if end - start < 10:
            continue
        digit_crop = crop.crop((max(0, start - 2), 0, min(crop.size[0], end + 2), crop.size[1]))
        vertical_bounds = _trim_vertical_bounds(digit_crop)
        if not vertical_bounds:
            continue
        top, bottom = vertical_bounds
        digit_crop = digit_crop.crop((0, top, digit_crop.size[0], bottom))
        digit = _classify_seven_segment_digit(digit_crop)
        if digit is not None:
            digits.append(digit)
    token = "".join(digits)
    if re.fullmatch(r"\d{2,3}", token or ""):
        value = int(token)
        if 20 <= value <= 700:
            return token
    return None


def _rapidocr_output(image: Image.Image):
    engine = get_ocr_engine()
    try:
        return engine(np.array(image.convert("RGB")))
    except Exception as exc:
        raise RuntimeError(f"RapidOCR inference failed: {exc}") from exc


def _rapidocr_text(output: Any) -> str:
    texts = [str(text).strip() for text in getattr(output, "txts", ()) if str(text).strip()]
    return " ".join(texts)


def _extract_digit_token(raw_text: str) -> str | None:
    compact = re.sub(r"[^0-9]", "", raw_text or "")
    if re.fullmatch(r"\d{2,3}", compact or ""):
        value = int(compact)
        if 20 <= value <= 700:
            return compact
    return None


def _boxes_from_output(output: Any) -> list[tuple[str, float, float, float, float]]:
    texts = [str(text).strip() for text in getattr(output, "txts", ())]
    boxes = getattr(output, "boxes", None)
    items: list[tuple[str, float, float, float, float]] = []
    if boxes is None:
        return items
    for text, box in zip(texts, boxes):
        if not text:
            continue
        xs = [float(point[0]) for point in box]
        ys = [float(point[1]) for point in box]
        left = min(xs)
        top = min(ys)
        width = max(xs) - left
        height = max(ys) - top
        items.append((text, left, top, width, height))
    return items


def _nearest_mgdl_bonus(
    candidate_center_x: float,
    candidate_bottom_y: float,
    mgdl_boxes: list[tuple[float, float, float, float]],
    image_width: int,
    image_height: int,
) -> float:
    if not mgdl_boxes:
        return 0.0
    best = 0.0
    for left, top, width, height in mgdl_boxes:
        mgdl_center_x = left + (width / 2)
        mgdl_top_y = top
        horizontal_gap = abs(candidate_center_x - mgdl_center_x) / max(image_width, 1)
        vertical_gap = abs(candidate_bottom_y - mgdl_top_y) / max(image_height, 1)
        if candidate_bottom_y <= mgdl_top_y:
            score = 45.0 - (horizontal_gap * 20.0) - (vertical_gap * 15.0)
        else:
            score = 18.0 - (horizontal_gap * 12.0) - (vertical_gap * 12.0)
        best = max(best, score)
    return best


def _select_best_numeric_candidate(
    boxes_and_text: list[tuple[str, float, float, float, float]],
    image_width: int,
    image_height: int,
) -> tuple[str, float] | None:
    mgdl_boxes: list[tuple[float, float, float, float]] = []
    for text, left, top, width, height in boxes_and_text:
        normalized = text.lower().replace(" ", "")
        if normalized in {"mg/dl", "mgdl", "mg/dt"}:
            mgdl_boxes.append((left, top, width, height))

    best: tuple[str, float] | None = None
    for text, left, top, width, height in boxes_and_text:
        tokens = re.findall(r"\d{2,3}", text)
        for token in tokens:
            value = int(token)
            if not 20 <= value <= 700:
                continue
            center_y = top + (height / 2)
            center_x = left + (width / 2)
            bottom_y = top + height

            score = 0.0
            score += min(height / max(image_height, 1), 0.4) * 160.0
            score += min(width / max(image_width, 1), 0.5) * 80.0
            score += min(center_y / max(image_height, 1), 1.0) * 40.0
            if center_y / max(image_height, 1) < 0.28:
                score -= 55.0
            if len(token) == 3:
                score += 10.0
            if token.startswith("1"):
                score += 4.0
            score += _nearest_mgdl_bonus(center_x, bottom_y, mgdl_boxes, image_width, image_height)

            if best is None or score > best[1]:
                best = (token, score)
    return best


def extract_text_from_image_base64(image_base64: str) -> str:
    image = _normalize_display_surface(_decode_image_base64(image_base64))
    output = _rapidocr_output(_prepare_image(image))
    text = _rapidocr_text(output)
    if not text:
        raise ValueError("No OCR text detected in image")
    return text


@dataclass
class GlucoseOCRResult:
    value_mg_dl: float
    raw_text: str
    matched_text: str
    unit: str


def extract_glucose_value_from_image_base64(image_base64: str) -> GlucoseOCRResult:
    image = _normalize_display_surface(_decode_image_base64(image_base64))

    seven_segment = _recognize_seven_segment_display(image)
    if seven_segment:
        return GlucoseOCRResult(
            value_mg_dl=float(seven_segment),
            raw_text=seven_segment,
            matched_text=seven_segment,
            unit="mg/dL",
        )

    best_result: GlucoseOCRResult | None = None
    best_score = float("-inf")
    for _, variant in _image_variants(image):
        output = _rapidocr_output(variant)
        raw_text = _rapidocr_text(output)
        boxes_and_text = _boxes_from_output(output)
        best_candidate = _select_best_numeric_candidate(boxes_and_text, variant.size[0], variant.size[1])
        if best_candidate:
            token, score = best_candidate
            if score > best_score:
                best_score = score
                best_result = GlucoseOCRResult(
                    value_mg_dl=float(token),
                    raw_text=raw_text,
                    matched_text=token,
                    unit="mg/dL",
                )

        if raw_text and best_result is None:
            try:
                parsed_text = parse_glucose_value(raw_text)
            except ValueError:
                parsed_text = None
            if parsed_text:
                best_result = parsed_text

    if best_result is not None:
        return best_result
    return parse_glucose_value(extract_text_from_image_base64(image_base64))


def parse_glucose_value(raw_text: str) -> GlucoseOCRResult:
    cleaned = " ".join((raw_text or "").split())
    if not cleaned:
        raise ValueError("No OCR text available")

    mmol_match = re.search(r"\b(\d{1,2}[.,]\d)\s*(mmol/?l)\b", cleaned, flags=re.IGNORECASE)
    if mmol_match:
        mmol_value = float(mmol_match.group(1).replace(",", "."))
        return GlucoseOCRResult(
            value_mg_dl=round(mmol_value * 18.0, 2),
            raw_text=cleaned,
            matched_text=mmol_match.group(0),
            unit="mmol/L",
        )

    contextual_patterns = [
        r"\b(glucose|glycemie|mg/?dl)\D{0,12}(\d{2,3})\b",
        r"\b(\d{2,3})\s*(mg/?dl)\b",
    ]
    for pattern in contextual_patterns:
        match = re.search(pattern, cleaned, flags=re.IGNORECASE)
        if match:
            number = next(group for group in match.groups() if group and group.isdigit())
            value = float(number)
            if 20 <= value <= 700:
                return GlucoseOCRResult(
                    value_mg_dl=value,
                    raw_text=cleaned,
                    matched_text=match.group(0),
                    unit="mg/dL",
                )

    candidates = [int(token) for token in re.findall(r"\b\d{2,3}\b", cleaned) if 20 <= int(token) <= 700]
    if not candidates:
        raise ValueError("No glucose value detected in OCR text")

    preferred = sorted(
        candidates,
        key=lambda value: (
            0 if 40 <= value <= 450 else 1,
            abs(value - 120),
        ),
    )[0]
    return GlucoseOCRResult(
        value_mg_dl=float(preferred),
        raw_text=cleaned,
        matched_text=str(preferred),
        unit="mg/dL",
    )
