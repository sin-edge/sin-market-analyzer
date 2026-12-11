#!/usr/bin/env python3
"""Fetch official ECB FX reference observations and US Treasury par yields."""
import argparse
import csv
import io
import json
import re
import sys
import time
from datetime import date, datetime, timezone
from pathlib import Path
from xml.etree import ElementTree

from build_flows import save_snapshot
from update_flows import download

ECB = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml"
TREASURY = ("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
            "daily-treasury-rates.csv/{year}/all?type=daily_treasury_yield_curve"
            "&field_tdr_date_value={year}&page&_format=csv")
CUBE = "{http://www.ecb.int/vocabulary/2002-08-01/eurofxref}Cube"
DECIMAL = re.compile(r"-?\d{1,5}(?:\.\d{1,8})?")


def numeric(value, low, high):
    if not value or not DECIMAL.fullmatch(value) or not low <= float(value) <= high:
        raise ValueError("Unexpected numeric observation")
    return value


def fx(data):
    if b"<!DOCTYPE" in data.upper() or b"<!ENTITY" in data.upper():
        raise ValueError("Unexpected XML declaration")
    rows = []
    for day in ElementTree.fromstring(data).iter(CUBE):
        if "time" not in day.attrib:
            continue
        observed = date.fromisoformat(day.attrib["time"]).isoformat()
        values = {item.get("currency"): item.get("rate") for item in day.findall(CUBE)}
        rows.append(dict(date=observed, usd=numeric(values.get("USD"), 0.01, 100),
                         jpy=numeric(values.get("JPY"), 1, 10000)))
    return rows


def yields(data):
    rows = []
    stream = csv.DictReader(io.StringIO(data.decode("utf-8-sig"), newline=""))
    if not {"Date", "2 Yr", "10 Yr"} <= set(stream.fieldnames or []):
        raise ValueError("Unexpected Treasury CSV header")
    for row in stream:
        observed = datetime.strptime(row["Date"], "%m/%d/%Y").date().isoformat()
        pairs = [row["2 Yr"], row["10 Yr"]]
        if any(value in ("", "N/A") for value in pairs):
            continue
        rows.append(dict(date=observed, two=numeric(pairs[0], 0, 100),
                         ten=numeric(pairs[1], 0, 100)))
    return rows


def series(rows, today, old, now):
    indexed = {row["date"]: row for row in rows}
    if not rows or len(indexed) != len(rows) or max(indexed) > today.isoformat():
        raise ValueError("Missing, duplicate or future observations")
    previous = (old or {}).get("rows", [])
    if previous and max(indexed) < previous[-1]["date"]:
        raise ValueError("Upstream observation moved backwards")
    if (today - date.fromisoformat(max(indexed))).days > 10:
        raise ValueError("Official feed has not published in over ten calendar days")
    combined = {row["date"]: row for row in previous}
    combined.update(indexed)
    retained = [combined[key] for key in sorted(combined)[-45:]]
    if len(retained) < 2:
        raise ValueError("Not enough observations")
    return old if previous == retained else {"updatedAt": now.isoformat(timespec="seconds"), "rows": retained}


def refresh(output, now, fetch=download, sleep=time.sleep):
    old = json.loads(output.read_text()) if output.exists() else {"schema": 1}
    snapshot = dict(old)
    today = now.date()

    def treasury_rows():
        years = [today.year - 1, today.year] if today.month <= 3 else [today.year]
        return [row for year in years for row in yields(fetch(TREASURY.format(year=year)))]

    errors = []
    for name, load in (("ecb", lambda: fx(fetch(ECB))), ("treasury", treasury_rows)):
        for delay in (0, 15, 45):
            if delay:
                sleep(delay)
            try:
                snapshot[name] = series(load(), today, old.get(name), now)
                break
            except (ValueError, OSError, ElementTree.ParseError) as error:
                last_error = error
        else:
            errors.append(f"{name}: {last_error}")
    if snapshot != old:
        if not {"ecb", "treasury"} <= snapshot.keys():
            raise ValueError("Initial snapshot requires both official sources")
        save_snapshot(snapshot, output)
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("data/daily-market.json"))
    args = parser.parse_args()
    errors = refresh(args.output, datetime.now(timezone.utc))
    for error in errors:
        print(f"Official feed failed; previously verified series retained. {error}", file=sys.stderr)
    return int(bool(errors))


if __name__ == "__main__":
    sys.exit(main())
