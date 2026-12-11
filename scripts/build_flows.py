#!/usr/bin/env python3
"""Build a public snapshot from the Ministry of Finance weekly CSV."""
import argparse
import csv
import json
import re
import unicodedata
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile

SOURCE = "https://www.mof.go.jp/policy/international_policy/reference/itn_transactions_in_securities/data.htm"
SCHEDULE = "https://www.mof.go.jp/english/policy/international_policy/reference/itn_transactions_in_securities/schedule.htm"
TERMS = "https://www.mof.go.jp/about_mof/notice/index.html"
LICENSE = "https://www.digital.go.jp/resources/open_data/public_data_license_v1.0"
PERIOD = re.compile(r"(20\d\d)\.(\d{1,2})\.(\d{1,2})~(?:(20\d\d)\.)?(\d{1,2})\.(\d{1,2})")
AMOUNT = re.compile(r"[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)")


def normalize(value):
    return unicodedata.normalize("NFKC", value).strip()


def parse(stream):
    rows = list(csv.reader(stream))
    if not any("単位:億円" in normalize(cell).replace(" ", "") for row in rows[:12] for cell in row):
        raise ValueError("Expected the official unit in hundred million yen")
    header = next(((i, j) for i, row in enumerate(rows[:20]) for j, cell in enumerate(row)
                   if normalize(cell) == "2. Portfolio Investment Liabilities"), None)
    if not header:
        raise ValueError("Inward investment heading missing")
    index, column = header
    detail = rows[index + 1:index + 5]
    if not any(normalize(row[column]).casefold() == "equity and investment fund shares"
               for row in detail if len(row) > column):
        raise ValueError("Equity and investment fund shares heading missing")
    if not any([normalize(cell) for cell in row[column:column + 3]] == ["取得", "処分", "ネット"] for row in detail):
        raise ValueError("Acquisition, disposition and net columns changed")
    observations = {}
    for row in rows[index + 1:]:
        raw = re.sub(r"\s+", "", normalize(row[0])) if row else ""
        match = PERIOD.fullmatch(raw)
        if not match:
            if re.match(r"^(?:20\d\d)\.", raw):
                raise ValueError(f"Unrecognized observation date: {raw}")
            continue
        year, month, day, end_year, end_month, end_day = match.groups()
        start = date(int(year), int(month), int(day))
        if start < date(2014, 1, 5):
            continue
        end = date(int(end_year or (start.year + (int(end_month) < start.month))), int(end_month), int(end_day))
        if start.weekday() != 6 or end - start != timedelta(days=6) or start in observations:
            raise ValueError(f"Invalid or duplicate weekly period: {start}")
        cells = [normalize(cell) for cell in row[column:column + 3]]
        if len(cells) != 3 or not all(AMOUNT.fullmatch(cell) for cell in cells):
            raise ValueError(f"Missing or invalid amount: {start}")
        acquisition, disposition, net = [int(cell.replace(",", "")) for cell in cells]
        if min(acquisition, disposition) < 0 or max(acquisition, disposition, abs(net)) > 10**9:
            raise ValueError(f"Amount out of range: {start}")
        if abs(acquisition - disposition - net) > 1:
            raise ValueError(f"Published net differs beyond rounding tolerance: {start}")
        observations[start] = dict(start=start.isoformat(), end=end.isoformat(),
                                   acquisition=acquisition, disposition=disposition, net=net)
    return [observations[key] for key in sorted(observations)]


def timestamp(text):
    result = datetime.fromisoformat(text.replace("Z", "+00:00"))
    if result.tzinfo is None:
        raise ValueError("Timestamps must specify a time zone")
    return result


def build(rows, at, published, next_publication, previous=None):
    if len(rows) < 53:
        raise ValueError("At least 53 observations are required")
    if not date.fromisoformat(rows[-1]["end"]) < published.astimezone(timezone(timedelta(hours=9))).date() or published > at:
        raise ValueError("Publication date incompatible with latest period or generation time")
    if next_publication and next_publication <= published:
        raise ValueError("Next scheduled publication must follow the current publication")
    if previous:
        if previous.get("sourceId") != "mof-its-weekly-inward-equity" or previous["rows"][-1]["start"] > rows[-1]["start"]:
            raise ValueError("The source changed or the snapshot would move backwards")
        if previous["rows"][-1]["start"] == rows[-1]["start"] and timestamp(previous["publishedAt"]) != published:
            raise ValueError("For revisions, retain the original publication date")
    observed = at.isoformat(timespec="seconds")
    rows = rows[-104:]
    prior = {row["start"]: row for row in previous["rows"]} if previous else {}
    current_periods = {row["start"] for row in rows}
    if any(start >= rows[0]["start"] and start not in current_periods for start in prior):
        raise ValueError("A previously verified period is missing from the refreshed CSV")
    revisions = [item for item in (previous or {}).get("revisions", []) if item["start"] in current_periods]
    for row in rows:
        old = prior.get(row["start"])
        amounts = ("acquisition", "disposition", "net")
        if old and any(old[key] != row[key] for key in amounts):
            revisions.append(dict(start=row["start"], detectedAt=observed,
                                  before={key: old[key] for key in amounts},
                                  after={key: row[key] for key in amounts}))
    return dict(schema=1, sourceId="mof-its-weekly-inward-equity", unit="JPY_100M",
                sourceUrl=SOURCE, scheduleUrl=SCHEDULE, termsUrl=TERMS, licenseUrl=LICENSE,
                publishedAt=published.isoformat(), updatedAt=observed,
                nextPublicationAt=next_publication.isoformat() if next_publication else None,
                revisionTrackingSince=(previous or {}).get("revisionTrackingSince", observed),
                rows=rows, revisions=revisions)


def save_snapshot(result, output):
    temporary = None
    try:
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=output.parent, delete=False) as stream:
            temporary = Path(stream.name)
            json.dump(result, stream, ensure_ascii=False, separators=(",", ":"))
            stream.write("\n")
        temporary.chmod(0o644)
        temporary.replace(output)
    finally:
        if temporary:
            temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--published-at", type=timestamp, required=True,
                        help="Official publication time for the newest period (include time zone)")
    parser.add_argument("--next-publication-at", type=timestamp)
    parser.add_argument("--updated-at", type=timestamp, help="Time the CSV was verified")
    args = parser.parse_args()
    with args.csv.open(encoding="cp932", newline="") as stream:
        rows = parse(stream)
    previous = json.loads(args.output.read_text()) if args.output.exists() else None
    result = build(rows, args.updated_at or datetime.now(timezone.utc),
                   args.published_at, args.next_publication_at, previous)
    save_snapshot(result, args.output)


if __name__ == "__main__":
    main()
