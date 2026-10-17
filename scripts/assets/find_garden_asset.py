"""Search reusable Garden source assets by ID, source, file name or status.

Examples:
    python3 scripts/assets/find_garden_asset.py oak
    python3 scripts/assets/find_garden_asset.py fish --status candidate
    python3 scripts/assets/find_garden_asset.py          # list all indexed assets
Research-only libraries without downloaded catalogs are not shown as assets.
"""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REGISTRY = ROOT / "assets/garden/catalog.json"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("query", nargs="?", default="", help="Case-insensitive text to search")
    parser.add_argument("--status", default="", help="Case-insensitive status filter")
    args = parser.parse_args()
    data = json.loads(REGISTRY.read_text(encoding="utf-8"))
    rows = []
    for library in data["libraries"]:
        path = library.get("catalog")
        if not path:
            continue
        for item in json.loads((ROOT / path).read_text(encoding="utf-8")):
            name = f"{library['id']}/{item['id']}"
            status = item.get("status", "")
            searchable = " ".join(
                str(item.get(field, "")) for field in
                ("id", "source", "file", "status", "type", "category", "name")
            )
            if args.query.casefold() not in (name + " " + searchable).casefold():
                continue
            if args.status and args.status.casefold() not in status.casefold():
                continue
            rows.append((name, status, item.get("file", "")))
    for name, status, path in sorted(rows):
        print(f"{name} | {status} | {path}")
    print(f"{len(rows)} matched asset(s)")


if __name__ == "__main__":
    main()
