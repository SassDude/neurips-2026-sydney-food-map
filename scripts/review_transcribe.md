# Local review transcription

Use a local recording you are authorized to process. The URL identifies the original public post for attribution. The command reads media from disk and never downloads the post.

From the repository root in PowerShell, use uv to load the CPU transcription package. Set `$postUrl` to a supported TikTok, Instagram, YouTube or X post URL.

    uv run --no-project --python 3.10 --with faster-whisper==1.2.1 python scripts/review_transcribe.py clip.mp4 --url $postUrl --city sydney --handle '@creator'
    python scripts/review_lab.py --ingest data/review_lab/transcript.json --export

The first run downloads multilingual Whisper tiny. Add `--offline` for cached models, or `--offline --model data/review_lab/whisper-tiny` for an existing local CTranslate2 model folder. Set `--language en` to override language detection. Supported inputs include WAV and MP4 with an audio stream. No API key or separate FFmpeg installation is needed.

The CLI refuses to overwrite files. Use `--out data/review_lab/another.json` for subsequent clips and adjust the import path. Keep recordings, the virtual environment and transcripts private. The dashboard export includes transcript text. Listen to the original to verify dish names, venue names and disclosures before approving. Timestamps point to segment starts. The import is limited to the first 6,000 characters per source.
