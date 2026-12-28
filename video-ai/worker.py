"""Run exactly one local video audio task in a private working directory."""
import json
import os
import re
from pathlib import Path
import sys

import numpy as np
import soundfile as sf
import soxr

MODELS = Path(__file__).resolve().parents[1] / "models" / "video-ai"
RATE = 48000
THREADS = min(6, max(1, (os.cpu_count() or 4) // 2))


def progress(value):
    print(f"progress {int(value)}", flush=True)


def separate(samples, options):
    """Infer vocals with overlapping 7.8 s windows. Subtract at 48 kHz for a time-aligned residual."""
    import onnxruntime as ort
    config = ort.SessionOptions()
    config.intra_op_num_threads = THREADS
    config.inter_op_num_threads = 1
    config.enable_cpu_mem_arena = False
    model = ort.InferenceSession(str(MODELS / "vocals.onnx"), config,
                                 providers=["CPUExecutionProvider"])
    # HTDemucs works on 343980 stereo frames at 44.1 kHz.
    window = 374400
    overlap = window // 4
    hop = window - overlap
    fade = np.linspace(0, 1, overlap, dtype=np.float32)[:, None]
    carry = np.zeros((overlap, 2), dtype=np.float32)
    n = len(samples)
    progress(5)
    with sf.SoundFile("vocals.wav", "w", RATE, 2, subtype="PCM_16") as voice, \
            sf.SoundFile("backing.wav", "w", RATE, 2, subtype="PCM_16") as backing:
        for start in range(0, n, hop):
            count = min(window, n-start)
            original = samples[start:start+count].astype(np.float32) / 32768
            audio = np.zeros((window, 2), dtype=np.float32)
            audio[:count] = original
            x = soxr.resample(audio, RATE, 44100)
            vocals = model.run(["stems"], {"mix": x.T[None].copy()})[0][0, 3]
            estimate = soxr.resample(vocals.T.copy(), 44100, RATE)
            if start:
                estimate[:overlap] = carry * (1 - fade) + estimate[:overlap] * fade
            carry[:] = estimate[hop:]
            written = min(hop, count) if start + window < n else count
            voice.write(estimate[:written])
            backing.write(original[:written] - estimate[:written])
            progress(5 + 94 * (start + written) / n)
            if start + written == n:
                break
    return {"files": ["vocals", "backing"]}


def denoise(samples, options):
    """Clean speech in mono blocks with 250 ms of context on each side."""
    import onnxruntime as ort
    from vieneu._v3_turbo_engine.onnx_denoiser import OnnxDenoiser
    config = ort.SessionOptions()
    config.intra_op_num_threads = THREADS
    config.inter_op_num_threads = 1
    model = OnnxDenoiser(str(MODELS / "voice" / "denoiser.onnx"), sess_options=config)
    block, overlap = 6 * RATE, RATE // 4
    with sf.SoundFile("clean.wav", "w", RATE, 1, subtype="PCM_16") as output:
        for start in range(0, len(samples), block):
            begin = max(0, start - overlap)
            end = min(start + block, len(samples))
            audio = samples[begin:end+overlap].mean(axis=1, dtype=np.float32) / 32768
            if len(audio) < RATE:
                audio = np.pad(audio, (0, RATE-len(audio)))
            clean = soxr.resample(model.denoise(audio, RATE), 44100, RATE)
            if len(clean) < end - begin:
                clean = np.pad(clean, (0, end - begin - len(clean)))
            output.write(clean[start-begin:end-begin])
            progress(5 + 94 * end / len(samples))
    return {"files": ["clean"]}


def captions(samples, options):
    from faster_whisper import WhisperModel
    language = options.get("language", "vi")
    if language not in {"auto", "vi", "en", "zh", "ja", "ko", "fr", "es"}:
        raise ValueError("language")
    duration = len(samples) / RATE
    audio = soxr.resample(samples.mean(axis=1, dtype=np.float32) / 32768, RATE, 16000)
    model = WhisperModel(str(MODELS / "whisper"), device="cpu", cpu_threads=THREADS,
                         compute_type="int8", local_files_only=True)
    progress(8)
    segments, info = model.transcribe(audio, language=None if language == "auto" else language,
        beam_size=4, word_timestamps=True, condition_on_previous_text=False,
        vad_filter=True, vad_parameters={"min_silence_duration_ms": 450})
    words = []
    for segment in segments:
        for item in segment.words or [segment]:
            text = getattr(item, "word", None) or getattr(item, "text", "")
            if text.strip() and item.start < duration:
                words.append({"text": text, "start": round(max(0, item.start), 3),
                              "end": round(min(duration, item.end), 3)})
        progress(min(99, 8 + 91 * segment.end / duration))
    return {"words": words, "language": info.language}


def clone(samples, options):
    from vieneu import Vieneu
    text = options["text"].strip()
    if not 1 <= len(text) <= 800:
        raise ValueError("text")
    progress(10)
    tts = Vieneu(mode="v3nano", onnx_dir=str(MODELS / "voice"), threads=THREADS)
    progress(30)
    if options["task"] == "speak":
        voice = options["voice"]
        if voice.startswith("sample:"):
            key = voice.removeprefix("sample:")
            if not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", key):
                raise ValueError("voice")
            base = MODELS / "speakers" / key
            info = json.loads(base.with_suffix(".json").read_text(encoding="utf8"))
            if info.get("consent") is not True:
                raise ValueError("consent")
            with sf.SoundFile(base.with_suffix(".wav")) as sample:
                if sample.format not in {"WAV", "WAVEX"} or not 3 <= sample.frames / sample.samplerate <= 8:
                    return {"error": "Mẫu giọng trên máy chủ cần là WAV dài từ 3 đến 8 giây."}
                audio = sample.read(dtype="float32", always_2d=True).mean(axis=1)
                embedding, style = tts.engine.prepare_reference(audio, sr=sample.samplerate, denoise=True)
                voice = {"speaker_emb": embedding, "style": style}
    else:
        if not 3*RATE <= len(samples) <= 8*RATE or options.get("consent") is not True:
            raise ValueError("reference")
        audio = samples.mean(axis=1, dtype=np.float32) / 32768
        peak = np.max(np.abs(audio))
        if peak < 0.003:
            return {"error": "Bản mẫu quá nhỏ hoặc im lặng. Hãy thu lại ở nơi yên tĩnh."}
        audio *= min(8, .92/peak, .12/max(.0001, np.sqrt(np.mean(audio**2))))
        embedding, style = tts.engine.prepare_reference(audio, sr=RATE, denoise=bool(options.get("clean", True)))
        voice = {"speaker_emb": embedding, "style": style}
    progress(55)
    output = tts.infer(text, voice=voice, speed=options.get("speed", 1))
    if not len(output) or not np.isfinite(output).all():
        raise ValueError("empty audio")
    sf.write("speech.wav", output, tts.sample_rate, subtype="PCM_16")
    return {"files": ["speech"]}


if __name__ == "__main__":
    options = json.loads(Path("options.json").read_text(encoding="utf8"))
    samples = np.memmap("input.pcm", dtype="<i2", mode="r").reshape(-1, 2)
    progress(1)
    handlers = {"separate": separate, "captions": captions, "clone": clone, "speak": clone, "denoise": denoise}
    result = handlers[options["task"]](samples, options)
    Path("result.json").write_text(json.dumps(result, ensure_ascii=False), encoding="utf8")
