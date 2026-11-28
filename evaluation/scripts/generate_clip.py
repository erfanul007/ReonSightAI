"""Build a test walkthrough clip from dataset photos (D25): slow pan/zoom per photo, narration from macOS `say`.
Usage: python evaluation/scripts/generate_clip.py evaluation/fixtures/V1/clip.json"""

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PHOTOS = ROOT / "data/data_reonic_big_hack/Hackathon Images"
FPS = 25


def run(*args: str) -> None:
    subprocess.run(args, check=True, capture_output=True)  # noqa: S603 — fixed tools, generated paths


def main(spec_path: Path) -> None:
    spec = json.loads(spec_path.read_text())
    out = spec_path.parent / spec["output"]
    ffmpeg, say = shutil.which("ffmpeg"), shutil.which("say")
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        parts = []
        for i, shot in enumerate(spec["shots"]):
            frames = int(shot["seconds"] * FPS)
            zoom = "min(zoom+0.0008,1.25)" if i % 2 == 0 else "if(eq(on,0),1.25,max(zoom-0.0008,1.0))"
            part = tmp / f"shot{i}.mp4"
            run(
                ffmpeg,
                "-y",
                "-loop",
                "1",
                "-i",
                str(PHOTOS / shot["photo"]),
                "-vf",
                f"scale=2560:-2,zoompan=z='{zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s=1280x720:fps={FPS}",
                "-frames:v",
                str(frames),
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                str(part),
            )
            parts.append(part)
        listing = tmp / "list.txt"
        listing.write_text("".join(f"file '{p}'\n" for p in parts))
        video = tmp / "video.mp4"
        run(ffmpeg, "-y", "-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", str(video))
        inputs, filters = [], []
        for i, line in enumerate(spec["narration"]):
            aiff = tmp / f"line{i}.aiff"
            run(say, "-v", spec.get("voice", "Samantha"), "-o", str(aiff), line["text"])
            inputs += ["-i", str(aiff)]
            delay = int(line["t_seconds"] * 1000)
            filters.append(f"[{i + 1}:a]adelay={delay}|{delay}[a{i}]")
        mix = "".join(f"[a{i}]" for i in range(len(spec["narration"])))
        filters.append(f"{mix}amix=inputs={len(spec['narration'])}:normalize=0,apad[aout]")
        run(
            ffmpeg,
            "-y",
            "-i",
            str(video),
            *inputs,
            "-filter_complex",
            ";".join(filters),
            "-map",
            "0:v",
            "-map",
            "[aout]",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-shortest",
            str(out),
        )
    print(f"wrote {out}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
