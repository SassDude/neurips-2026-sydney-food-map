"""Transcribe authorized local audio/video files into a Review Lab import."""
import argparse
import json
from pathlib import Path

if __package__:
    from .review_lab import LAB, identity
else:
    from review_lab import LAB, identity


def transcribe(model, media, url, handle="", city="", language=None):
    if not identity(url):
        raise ValueError("Expected a supported public source URL")
    if not media.is_file():
        raise ValueError("Expected a local media file")
    # Pass an open file rather than a URL to the decoder. Never fetch source media.
    with media.open("rb") as stream:
        segments, info = model.transcribe(stream, language=language, beam_size=3,
                                          vad_filter=True, condition_on_previous_text=False)
        lines = [f"[{int(s.start) // 60:02}:{int(s.start) % 60:02}] {s.text.strip()}"
                 for s in segments if s.text.strip()]
    if not lines:
        raise ValueError("No speech detected")
    transcript = "\n".join(lines)
    return {"url": url, "handle": handle, "city": city, "language": info.language,
            "note": transcript[:6000], "truncated": len(transcript) > 6000}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("media", type=Path)
    parser.add_argument("--url", required=True, help="Public source link for attribution")
    parser.add_argument("--handle", default="")
    parser.add_argument("--city", choices=["sydney", "melbourne"], default="")
    parser.add_argument("--language", help="Optional ISO language code, e.g. en or zh")
    parser.add_argument("--model", default="tiny", help="Whisper size or local model directory")
    parser.add_argument("--offline", action="store_true", help="Disallow model downloads")
    parser.add_argument("--out", type=Path, default=LAB / "transcript.json")
    args = parser.parse_args()
    out = args.out.resolve()
    if out.parent != LAB.resolve() or out.suffix != ".json" or out.name.lower() in {"queue.json", "dashboard.json"}:
        parser.error("Choose a new JSON file in data/review_lab")
    if out.exists():
        parser.error("Output already exists, use --out to choose another file")
    if not args.media.is_file() or not identity(args.url):
        parser.error("Provide a local file and a supported public post URL")
    if len(args.handle) > 160 or len(args.url) > 2048:
        parser.error("Handle or URL exceeds the dashboard field limit")
    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        parser.error(f"Install faster-whisper in the transcription environment ({exc})")
    try:
        model = WhisperModel(args.model, device="cpu", compute_type="int8",
                             local_files_only=args.offline)
        row = transcribe(model, args.media, args.url, args.handle, args.city, args.language)
    except (OSError, RuntimeError, ValueError) as exc:
        parser.error(str(exc))
    LAB.mkdir(exist_ok=True)
    with out.open("x", encoding="utf8") as fp:
        json.dump([row], fp, ensure_ascii=False, indent=2)
    print(f"Saved {row['language']} transcript to {out}")
    if row["truncated"]:
        print("Transcript clipped at 6000 characters. Split longer recordings into clips.")


if __name__ == "__main__":
    main()
