"""Upload limits (ARCHITECTURE §3, D11)."""

MB = 1024 * 1024
PHOTO_MAX_BYTES = 30 * MB
PHOTO_MAX_PIXELS = 60_000_000
VIDEO_MAX_BYTES = 200 * MB
VIDEO_MAX_SECONDS = 120.0
TRANSCRIPT_MAX_BYTES = 5 * MB
NOTE_MAX_CHARS = 10_000
VOICE_MAX_BYTES = 25 * MB
VOICE_MAX_SECONDS = 120.0
MAX_UPLOAD_BYTES = VIDEO_MAX_BYTES  # hard cap while streaming, before the type is known

VIDEO_FORMATS = {"mov", "mp4", "webm", "matroska"}  # ffprobe format_name parts
VIDEO_CODECS = {"h264", "hevc", "vp8", "vp9", "av1"}
