from dataclasses import dataclass
from pathlib import Path

from PIL import Image, UnidentifiedImageError

from reonsight.evidence.errors import EvidenceRejected
from reonsight.evidence.limits import PHOTO_MAX_BYTES, PHOTO_MAX_PIXELS

Image.MAX_IMAGE_PIXELS = PHOTO_MAX_PIXELS  # Pillow raises DecompressionBombError above 2x this

CONTENT_TYPES = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}


@dataclass(frozen=True)
class PhotoInfo:
    content_type: str
    width: int
    height: int


def inspect(path: Path, size_bytes: int) -> PhotoInfo | None:
    """None when the file is not an image at all; rejects broken, huge or unsupported images."""
    try:
        with Image.open(path) as img:
            fmt, (width, height) = img.format, img.size
            img.verify()
        with Image.open(path) as img:
            img.load()  # verify() does not decode pixel data
    except UnidentifiedImageError:
        return None
    except Image.DecompressionBombError:
        raise EvidenceRejected("too_many_pixels", "Image has too many pixels.") from None
    except Exception:  # noqa: BLE001 — any decoder failure means a corrupt upload
        raise EvidenceRejected("corrupt_image", "Image could not be decoded.") from None
    if fmt not in CONTENT_TYPES:
        raise EvidenceRejected("unsupported_type", f"{fmt} images are not supported; use JPEG, PNG or WebP.")
    if size_bytes > PHOTO_MAX_BYTES:
        raise EvidenceRejected("too_large", "Photo exceeds 30 MB.", 413)
    if width * height > PHOTO_MAX_PIXELS:
        raise EvidenceRejected("too_many_pixels", "Image has too many pixels.")
    return PhotoInfo(CONTENT_TYPES[fmt], width, height)
