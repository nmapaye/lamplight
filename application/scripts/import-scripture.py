"""Convert an eBible.org verse-per-line archive into an offline reader asset."""

import json
import re
import sys
from pathlib import Path
from zipfile import ZipFile


EDITIONS = {
    "webp": "engwebp",
    "asv": "eng-asv",
    "rv1909": "spaRV1909",
    "lsg": "fraLSG",
}


def convert(source: str, edition: str) -> dict:
    with ZipFile(source) as archive:
        lines = archive.read(f"{EDITIONS[edition]}_vpl.txt").decode("utf-8-sig").splitlines()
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
    edition, source = sys.argv[1:]
    destination = Path(__file__).resolve().parents[1] / "assets" / "scripture" / f"{edition}.json"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(
        json.dumps(convert(source, edition), ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
