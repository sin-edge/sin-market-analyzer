#!/usr/bin/env python3
"""Copy only audited public assets to a fresh Pages directory."""
import argparse
import json
import re
from pathlib import Path
from shutil import copyfile

ASSETS = (
    "index.html", "csv.html", "flows.css", "style.css", "flows.js", "dashboard.js",
    "app.js", "market.js", "csv-worker.js", "data/weekly-flows.json",
    "daily.html", "daily.js", "data/daily-market.json",
    "market-preview.html", "market-preview.css", "market-preview.js", "theme.css", "theme.js",
)
SENSITIVE = re.compile(
    r"github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|"
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:/Users/|/home/)[^/ \n]+/|"
    r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.I
)


def package(root, output):
    public = {}
    for name in ASSETS:
        src = root / name
        if src.is_symlink() or src.resolve() != src.absolute() or not src.is_file():
            raise ValueError(f"Expected a regular public file: {name}")
        text = src.read_text(encoding="utf-8")
        if SENSITIVE.search(text):
            raise ValueError(f"Potential personal information or credentials: {name}")
        if name.endswith(".html") and re.search(
            r"""<script\b(?![^>]*\bsrc=["'][a-z-]+\.js(?:\?v=[0-9]+)?["'][^>]*>\s*</script>)|\son[a-z]+=|<iframe\b""",
            text, re.I
        ):
            raise ValueError(f"Unexpected script or iframe: {name}")
        public[name] = src
    if "connect-src 'none'" not in public["csv.html"].read_text():
        raise ValueError("CSV network isolation is missing")
    if "connect-src 'self'" not in public["index.html"].read_text():
        raise ValueError("Dashboard same-origin policy is missing")
    snapshot = json.loads(public["data/weekly-flows.json"].read_text())
    if snapshot.get("sourceId") != "mof-its-weekly-inward-equity":
        raise ValueError("Unapproved snapshot source")
    daily = json.loads(public["data/daily-market.json"].read_text())
    if daily.get("schema") != 1 or not all(daily.get(name, {}).get("rows") for name in ("ecb", "treasury")):
        raise ValueError("Invalid or incomplete daily snapshot")
    output.mkdir()
    for name, src in public.items():
        destination = output / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        copyfile(src,destination)
    return len(public)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("output", type=Path)
    parsed = args.parse_args()
    print(f"Packaged {package(Path(__file__).resolve().parents[1], parsed.output)} approved public files.")
