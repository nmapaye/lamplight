"""Convert eBible.org's engwebp_vpl.zip into the offline reader's JSON asset."""

import json
import re
import sys
from pathlib import Path
from zipfile import ZipFile


def convert(source: str) -> dict:
    with ZipFile(source) as archive:
        lines = archive.read("engwebp_vpl.txt").decode("utf-8-sig").splitlines()
    books = {}
    for line in filter(None, lines):
        match = re.fullmatch(r"([A-Z0-9]{3}) (\d+):(\d+) (.*)", line)
        if match is None:
            raise ValueError(f"Invalid VPL record: {line!r}")
        book, chapter, verse, content = match.groups()
        verses = books.setdefault(book, {}).setdefault(chapter, [])
        verses.append([int(verse), content])
    if len(books) != 66 or sum(len(chapters) for chapters in books.values()) != 1189:
        raise ValueError("Expected all 66 books and 1,189 chapters")
    return books


if __name__ == "__main__":
    destination = Path(__file__).resolve().parents[1] / "assets" / "scripture" / "webp.json"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(
        json.dumps(convert(sys.argv[1]), ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
