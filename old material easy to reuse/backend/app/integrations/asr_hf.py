from __future__ import annotations

import base64
import importlib.util
import io
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path
import subprocess
import tempfile
from typing import Any

import httpx
import torch

from app.core.config import settings

_SALAHZA_REPO = "SalahZa/Tunisian_Automatic_Speech_Recognition"


def _normalize_audio_base64(audio_base64: str | None) -> str:
    value = (audio_base64 or "").strip()
    if value.startswith("data:") and "," in value:
        return value.split(",", 1)[1]
    return value


def _decode_audio_bytes(audio_base64: str | None) -> tuple[bytes | None, dict[str, Any] | None]:
    normalized = _normalize_audio_base64(audio_base64)
    if not normalized:
        return None, {
            "transcript_text": "No audio sample available in development mode.",
            "asr_model": settings.hf_asr_model,
            "mode": "hint",
        }
    try:
        return base64.b64decode(normalized), None
    except Exception:
        return None, {
            "transcript_text": "Invalid base64 audio payload.",
            "asr_model": settings.hf_asr_model,
            "mode": "invalid_payload",
        }


def _is_salahza_model(model_id: str) -> bool:
    return model_id.strip().lower() == _SALAHZA_REPO.lower()


def _transcribe_via_hf_api(audio_bytes: bytes, transcript_hint: str = "") -> dict[str, Any]:
    if not settings.hf_api_token:
        return {
            "transcript_text": transcript_hint or "ASR token is not configured.",
            "asr_model": settings.hf_asr_model,
            "mode": "dry_run_no_token",
        }

    url = f"https://api-inference.huggingface.co/models/{settings.hf_asr_model}"
    headers = {"Authorization": f"Bearer {settings.hf_api_token}"}
    try:
        with httpx.Client(timeout=45.0) as client:
            response = client.post(url, headers=headers, content=audio_bytes)
            response.raise_for_status()
        data: Any = response.json()
        if isinstance(data, dict):
            text = data.get("text") or data.get("generated_text")
            if text:
                return {"transcript_text": text, "asr_model": settings.hf_asr_model, "mode": "live_hf_api"}
        return {
            "transcript_text": transcript_hint or "Transcription unavailable.",
            "asr_model": settings.hf_asr_model,
            "mode": "unexpected_response",
            "error": str(data)[:400],
        }
    except Exception as exc:
        return {
            "transcript_text": transcript_hint or "ASR request failed.",
            "asr_model": settings.hf_asr_model,
            "mode": "error_fallback",
            "error": str(exc),
        }


def _decode_audio_for_local(audio_bytes: bytes) -> tuple[torch.Tensor | None, int | None, str | None]:
    import numpy as np
    import soundfile as sf

    try:
        arr, sample_rate = sf.read(io.BytesIO(audio_bytes), dtype="float32")
    except Exception:
        try:
            with tempfile.TemporaryDirectory() as tmpdir:
                src = Path(tmpdir) / "input.audio"
                dst = Path(tmpdir) / "decoded.wav"
                src.write_bytes(audio_bytes)
                proc = subprocess.run(
                    ["ffmpeg", "-y", "-i", str(src), "-ac", "1", "-ar", "16000", str(dst)],
                    check=False,
                    capture_output=True,
                    text=True,
                )
                if proc.returncode != 0 or not dst.exists():
                    return None, None, (proc.stderr or proc.stdout or "ffmpeg decode failed.")[:400]
                arr, sample_rate = sf.read(str(dst), dtype="float32")
        except Exception as exc:
            return None, None, str(exc)
    if getattr(arr, "ndim", 1) > 1:
        arr = arr.mean(axis=1)
    audio_tensor = torch.tensor(np.asarray(arr), dtype=torch.float32).unsqueeze(0)
    return audio_tensor, int(sample_rate), None


@contextmanager
def _asr_lock():
    lock_dir = Path(settings.asr_local_cache_dir).resolve()
    lock_dir.mkdir(parents=True, exist_ok=True)
    lock_path = lock_dir / "asr-init.lock"
    handle = lock_path.open("w")
    try:
        try:
            import fcntl

            fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
        except Exception:
            pass
        yield
    finally:
        try:
            import fcntl

            fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
        except Exception:
            pass
        handle.close()


@lru_cache(maxsize=1)
def _load_salahza_local_bundle() -> dict[str, Any]:
    from huggingface_hub import snapshot_download
    from hyperpyyaml import load_hyperpyyaml
    import speechbrain as sb
    import torchaudio

    if not hasattr(torchaudio, "list_audio_backends"):
        setattr(torchaudio, "list_audio_backends", lambda: ["ffmpeg", "soundfile"])  # type: ignore[attr-defined]

    cache_dir = Path(settings.asr_local_cache_dir).resolve()
    cache_dir.mkdir(parents=True, exist_ok=True)

    with _asr_lock():
        repo_path = Path(
            snapshot_download(
                repo_id=settings.hf_asr_model,
                cache_dir=str(cache_dir / "hf"),
                token=settings.hf_api_token or None,
            )
        )
        train_py = repo_path / "train_with_wavlm.py"
        hp_file = repo_path / "semi_wavlm_large_tunisian_ctc" / "1234" / "hyperparams.yaml"
        label_path = repo_path / "semi_wavlm_large_tunisian_ctc" / "1234" / "save" / "label_encoder.txt"
        if not train_py.exists() or not hp_file.exists() or not label_path.exists():
            raise RuntimeError("SalahZa repo snapshot is missing required files.")

        spec = importlib.util.spec_from_file_location("salahza_train_with_wavlm", str(train_py))
        if spec is None or spec.loader is None:
            raise RuntimeError("Unable to load SalahZa training module.")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)

        overrides = {
            "save_folder": str(repo_path / "semi_wavlm_large_tunisian_ctc" / "1234" / "save"),
            "output_folder": str(repo_path / "semi_wavlm_large_tunisian_ctc" / "1234"),
            "wav2vec2": {
                "source": "microsoft/wavlm-large",
                "save_path": str(repo_path / "semi_wavlm_large_tunisian_ctc" / "1234" / "save" / "wav2vec2_checkpoint"),
            },
            "checkpointer": {
                "checkpoints_dir": str(repo_path / "semi_wavlm_large_tunisian_ctc" / "1234" / "save"),
            },
            "use_language_modelling": False,
        }
        with hp_file.open("r", encoding="utf-8", errors="ignore") as handle:
            hparams = load_hyperpyyaml(handle, overrides)

        asr_brain = module.ASR(
            modules=hparams["modules"],
            hparams=hparams,
            run_opts={"device": "cpu"},
            checkpointer=hparams["checkpointer"],
        )
        asr_brain.checkpointer.recover_if_possible()

        label_encoder = sb.dataio.encoder.CTCTextEncoder()
        label_encoder.load(str(label_path))
        asr_brain.tokenizer = label_encoder
        return {"brain": asr_brain, "hparams": hparams, "label_encoder": label_encoder}


def _transcribe_salahza_local(audio_bytes: bytes, transcript_hint: str = "") -> dict[str, Any]:
    try:
        bundle = _load_salahza_local_bundle()
    except Exception as exc:
        return {
            "transcript_text": transcript_hint or "Failed to load SalahZa local SpeechBrain model.",
            "asr_model": settings.hf_asr_model,
            "mode": "salahza_local_load_error",
            "error": str(exc)[:700],
        }

    audio_tensor, sample_rate, decode_error = _decode_audio_for_local(audio_bytes)
    if audio_tensor is None or sample_rate is None:
        return {
            "transcript_text": transcript_hint or "Unable to decode local audio bytes.",
            "asr_model": settings.hf_asr_model,
            "mode": "local_decode_error",
            "error": f"{decode_error}. Install ffmpeg: sudo apt-get install -y ffmpeg",
        }

    try:
        import speechbrain as sb
        import torchaudio

        if sample_rate != 16000:
            audio_tensor = torchaudio.functional.resample(audio_tensor, sample_rate, 16000)
        wav_lens = torch.tensor([1.0], dtype=torch.float32)

        class _Batch:
            def __init__(self, sig_tensor: torch.Tensor, lens_tensor: torch.Tensor) -> None:
                self.sig = (sig_tensor, lens_tensor)

            def to(self, device: str):
                self.sig = (self.sig[0].to(device), self.sig[1].to(device))
                return self

        asr_brain = bundle["brain"]
        hparams = bundle["hparams"]
        label_encoder = bundle["label_encoder"]
        batch = _Batch(audio_tensor, wav_lens)
        p_ctc, wav_lens_out = asr_brain.compute_forward(batch, sb.Stage.TEST)
        predicted_tokens = sb.decoders.ctc_greedy_decode(p_ctc, wav_lens_out, blank_id=hparams["blank_index"])
        text = "".join(label_encoder.decode_ndim(predicted_tokens[0])).strip()
        if text:
            return {"transcript_text": text, "asr_model": settings.hf_asr_model, "mode": "live_local_salahza"}
        return {
            "transcript_text": transcript_hint or "Local SalahZa transcription unavailable.",
            "asr_model": settings.hf_asr_model,
            "mode": "salahza_local_unexpected_response",
            "error": "Decoded empty text.",
        }
    except Exception as exc:
        return {
            "transcript_text": transcript_hint or "Local SalahZa inference failed.",
            "asr_model": settings.hf_asr_model,
            "mode": "salahza_local_error_fallback",
            "error": str(exc),
        }


def prewarm_asr_models() -> None:
    if not settings.asr_prewarm:
        return
    if (settings.asr_mode or "hf_api").strip().lower() != "local":
        return
    if _is_salahza_model(settings.hf_asr_model):
        try:
            _load_salahza_local_bundle()
        except Exception:
            pass


def transcribe_tunisian_audio(audio_base64: str | None, transcript_hint: str = "") -> dict[str, Any]:
    audio_bytes, early = _decode_audio_bytes(audio_base64)
    if early:
        if transcript_hint and early["mode"] == "hint":
            early["transcript_text"] = transcript_hint
        return early
    assert audio_bytes is not None

    mode = (settings.asr_mode or "hf_api").strip().lower()
    if _is_salahza_model(settings.hf_asr_model):
        if mode == "local":
            local = _transcribe_salahza_local(audio_bytes, transcript_hint=transcript_hint)
            if (
                local["mode"] in {"salahza_local_load_error", "salahza_local_error_fallback"}
                and settings.asr_allow_hosted_fallback
                and settings.env != "prod"
                and settings.hf_api_token
            ):
                hosted = _transcribe_via_hf_api(audio_bytes, transcript_hint=transcript_hint)
                hosted["mode"] = "fallback_hf_api_from_salahza_local"
                hosted["local_error"] = local.get("error")
                return hosted
            return local
        return _transcribe_via_hf_api(audio_bytes, transcript_hint=transcript_hint)

    if mode == "local":
        return {
            "transcript_text": transcript_hint or "Local mode currently supports SalahZa model flow only.",
            "asr_model": settings.hf_asr_model,
            "mode": "local_model_not_supported",
            "error": f"Set HF_ASR_MODEL={_SALAHZA_REPO} for local SpeechBrain flow.",
        }
    return _transcribe_via_hf_api(audio_bytes, transcript_hint=transcript_hint)
