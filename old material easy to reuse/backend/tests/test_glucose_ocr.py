from app.services import glucose_ocr
from PIL import Image
from PIL import ImageDraw


def test_select_best_numeric_candidate_prefers_large_display_value_over_clock() -> None:
    ocr_data = [
        ("9", 40, 18, 12, 16),
        ("38", 70, 18, 22, 16),
        ("am", 105, 18, 20, 16),
        ("5", 180, 18, 10, 16),
        ("11", 205, 18, 18, 16),
        ("106", 60, 150, 150, 95),
        ("mg/dL", 120, 250, 70, 28),
    ]

    best = glucose_ocr._select_best_numeric_candidate(ocr_data, image_width=280, image_height=420)

    assert best is not None
    assert best[0] == "106"


def test_parse_glucose_value_supports_mmol() -> None:
    parsed = glucose_ocr.parse_glucose_value("Resultat 6.4 mmol/L")

    assert parsed.unit == "mmol/L"
    assert parsed.value_mg_dl == 115.2


_SEGMENTS = {
    "a": (0.22, 0.02, 0.78, 0.14),
    "g": (0.22, 0.44, 0.78, 0.56),
    "d": (0.22, 0.86, 0.78, 0.98),
    "f": (0.04, 0.12, 0.20, 0.48),
    "b": (0.80, 0.12, 0.96, 0.48),
    "e": (0.04, 0.52, 0.20, 0.88),
    "c": (0.80, 0.52, 0.96, 0.88),
}

_DIGIT_SEGMENTS = {
    "0": {"a", "b", "c", "d", "e", "f"},
    "1": {"b", "c"},
    "2": {"a", "b", "g", "e", "d"},
    "3": {"a", "b", "g", "c", "d"},
    "4": {"f", "g", "b", "c"},
    "5": {"a", "f", "g", "c", "d"},
    "6": {"a", "f", "g", "e", "c", "d"},
    "7": {"a", "b", "c"},
    "8": {"a", "b", "c", "d", "e", "f", "g"},
    "9": {"a", "b", "c", "d", "f", "g"},
}


def _draw_digit(draw: ImageDraw.ImageDraw, left: int, top: int, width: int, height: int, digit: str) -> None:
    for name in _DIGIT_SEGMENTS[digit]:
        box = _SEGMENTS[name]
        coords = (
            left + int(box[0] * width),
            top + int(box[1] * height),
            left + int(box[2] * width),
            top + int(box[3] * height),
        )
        draw.rectangle(coords, fill=0)


def _synthetic_meter_image(value: str) -> Image.Image:
    image = Image.new("L", (320, 480), color=255)
    draw = ImageDraw.Draw(image)
    digit_width = 58
    digit_height = 128
    gap = 16
    total_width = (digit_width * len(value)) + (gap * (len(value) - 1))
    start_x = (320 - total_width) // 2
    for idx, digit in enumerate(value):
        left = start_x + idx * (digit_width + gap)
        _draw_digit(draw, left, 170, digit_width, digit_height, digit)
    draw.rectangle((132, 326, 214, 344), fill=0)
    return image


def test_recognize_seven_segment_display_handles_95() -> None:
    image = _synthetic_meter_image("95")

    token = glucose_ocr._recognize_seven_segment_display(image)

    assert token == "95"


def test_recognize_seven_segment_display_handles_106() -> None:
    image = _synthetic_meter_image("106")

    token = glucose_ocr._recognize_seven_segment_display(image)

    assert token == "106"
