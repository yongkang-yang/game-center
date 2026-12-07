"""Check the Duet Garden library registry, without modifying existing catalogs.

Run from the repository root: python3 scripts/assets/check_garden_catalog.py
The Quaternius GLB binary validator remains scripts/assets/check_library.py.
"""
import json
import re
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[2]
REGISTRY = ROOT / "assets/garden/catalog.json"
ID = re.compile(r"^[a-z0-9][a-z0-9-]*$")
STATES = {"research", "stored-candidates", "inventory", "approved"}
ASSET_STATES = {"inventory", "candidate", "reserved", "approved", "in-game", "deprecated"}


def safe_file(relative):
    """Return a path inside the repository, never an absolute or escaping path."""
    if not isinstance(relative, str) or not relative.strip():
        raise ValueError(f"Missing file path: {relative!r}")
    p = Path(relative)
    if p.is_absolute() or ".." in p.parts:
        raise ValueError(f"Unsafe repository path: {relative!r}")
    resolved = (ROOT / p).resolve()
    if not resolved.is_relative_to(ROOT.resolve()):
        raise ValueError(f"Escaping repository path: {relative!r}")
    if not resolved.is_file():
        raise ValueError(f"Missing repository file: {relative}")
    return resolved


def validate():
    data = json.loads(REGISTRY.read_text(encoding="utf-8"))
    if data.get("schema_version") != 1 or not isinstance(data.get("libraries"), list):
        raise ValueError("Expected schema_version=1 and libraries array")
    ids, total = set(), 0
    for lib in data["libraries"]:
        name = lib.get("id")
        if not isinstance(name, str) or not ID.fullmatch(name) or name in ids:
            raise ValueError(f"Invalid or duplicate library ID: {name!r}")
        ids.add(name)
        if lib.get("status") not in STATES:
            raise ValueError(f"Invalid library status for {name}")
        index = lib.get("catalog")
        if index is None:
            if lib["status"] != "research" or not lib.get("source_url"):
                raise ValueError(f"Unimported library {name} must be a sourced research candidate")
            continue
        entries = json.loads(safe_file(index).read_text(encoding="utf-8"))
        if not isinstance(entries, list):
            raise ValueError(f"Asset index is not an array: {index}")
        asset_ids = set()
        for item in entries:
            asset_id = item.get("id")
            if not isinstance(asset_id, str) or not asset_id or asset_id in asset_ids:
                raise ValueError(f"Duplicate/invalid asset ID in {name}: {asset_id!r}")
            asset_ids.add(asset_id)
            status = item.get("status")
            # Preserve the older Quaternius "candidate; price and rarity pending"
            # annotation without rewriting the original verified catalog.
            if status not in ASSET_STATES and not (
                name == "quaternius"
                and isinstance(status, str)
                and status.startswith("candidate;")
            ):
                raise ValueError(f"Unrecognized asset state: {name}/{asset_id}")
            license_value = item.get("license")
            if not license_value:
                raise ValueError(f"Missing license provenance field for {name}/{asset_id}")
            if item.get("file") is not None or status != "reserved":
                safe_file(item.get("file"))
            # Inventory entries can be incomplete. Approval cannot.
            if status in {"approved", "in-game"}:
                if license_value in {"unverified", "unknown", "needs-review"}:
                    raise ValueError(f"Unverified license for approved asset {name}/{asset_id}")
                if not item.get("source"):
                    raise ValueError(f"Missing source for approved asset {name}/{asset_id}")
                # Maintainers may archive review evidence privately without publishing its URL.
                if not (item.get("preview") or item.get("preview_url") or item.get("preview_archived") is True):
                    raise ValueError(f"Missing preview for approved asset {name}/{asset_id}")
            if item.get("preview"):
                safe_file(item["preview"])
            # Review screenshots stay out of Git; approved assets may reference hosted evidence.
            if item.get("preview_url"):
                preview = urlparse(item["preview_url"])
                if preview.scheme != "https" or not preview.netloc or preview.username or preview.password:
                    raise ValueError(f"Invalid hosted preview URL: {name}/{asset_id}")
        if lib.get("readme"):
            safe_file(lib["readme"])
        if lib.get("source_records"):
            safe_file(lib["source_records"])
        total += len(entries)
        print(f"OK {name}: {len(entries)} assets")
    print(f"OK Garden registry: {len(ids)} libraries, {total} indexed asset files")


if __name__ == "__main__":
    validate()
