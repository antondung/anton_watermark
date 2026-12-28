"""Download fixed model revisions and verify the bytes before enabling offline use."""
import hashlib
import json
import os
from pathlib import Path
import sys
import time
import urllib.request

ROOT = Path(__file__).resolve().parent
CACHE = ROOT.parent / "models" / "video-ai"


def valid(path, meta):
    if not path.is_file() or path.stat().st_size != meta["size"]:
        return False
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest() == meta["sha256"]


def download(repo, name, meta):
    path = CACHE / name
    if valid(path, meta):
        print("OK", name)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".part")
    url = f"https://huggingface.co/{repo['repo']}/resolve/{repo['revision']}/{meta['source']}"
    for attempt in range(3):
        try:
            print(f"Tải {name} ({meta['size'] / 1e6:.1f} MB)", flush=True)
            with urllib.request.urlopen(url, timeout=120) as response, temp.open("wb") as out:
                while chunk := response.read(1024 * 1024):
                    out.write(chunk)
            if not valid(temp, meta):
                raise ValueError(f"Tệp không khớp SHA-256: {name}")
            os.replace(temp, path)
            return
        except (OSError, ValueError):
            temp.unlink(missing_ok=True)
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


if __name__ == "__main__":
    if sys.version_info < (3, 11):
        raise SystemExit("Cần Python 3.11 trở lên.")
    import ctranslate2, faster_whisper, onnxruntime, soundfile, soxr, vieneu
    for model in json.loads((ROOT / "models.json").read_text(encoding="utf8")):
        for name, meta in model["files"].items():
            download(model, name, meta)
    source = Path(vieneu.__file__).parent / "assets" / "voices_v3_nano.json"
    presets = json.loads(source.read_text(encoding="utf8"))["presets"]
    order = ["Mỹ Duyên", "Trúc Ly", "Anh Khôi", "Mai Anh"]
    voices = [{"id": key, "description": presets[key].get("description", "")}
              for key in dict.fromkeys(order + list(presets)) if key in presets]
    (CACHE / "voices.json").write_text(json.dumps(voices, ensure_ascii=False), encoding="utf8")
    print("Đã kiểm tra thư viện và mô hình AI. Mở Edit video → AI âm thanh.")
