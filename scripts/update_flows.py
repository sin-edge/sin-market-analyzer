#!/usr/bin/env python3
"""Refresh a weekly snapshot from the official MOF CSV after checking the release schedule."""
import argparse
import io
import json
import time
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.request import HTTPRedirectHandler, Request, build_opener

from build_flows import SCHEDULE, build, parse, save_snapshot, timestamp
from release_schedule import schedule_for

CSV_URL = "https://www.mof.go.jp/policy/international_policy/reference/itn_transactions_in_securities/week.csv"
MAX_BYTES = 2 * 1024 * 1024


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def download(url=CSV_URL):
    request = Request(url, headers={"Accept": "text/csv, text/html, application/octet-stream"})
    with build_opener(NoRedirect()).open(request, timeout=20) as response:
        data = response.read(MAX_BYTES + 1)
    if not data or len(data) > MAX_BYTES:
        raise ValueError("Official response is empty or larger than 2 MiB")
    return data


def refresh(output, expected_end, published, next_publication, now, fetch=download):
    previous = json.loads(output.read_text(encoding="utf-8")) if output.exists() else None
    with io.StringIO(fetch().decode("cp932"), newline="") as stream:
        rows = parse(stream)
    if not rows or rows[-1]["end"] != expected_end.isoformat():
        raise ValueError("Latest CSV period does not match the verified release schedule")
    result = build(rows, now, published, next_publication, previous)
    if previous and all(previous.get(field) == result[field] for field in
                        ("rows", "publishedAt", "nextPublicationAt", "revisions")):
        return previous
    save_snapshot(result, output)
    return result


def refresh_auto(output, now, fetch=download, sleep=time.sleep):
    for delay in (0, 15, 45):
        if delay:
            sleep(delay)
        try:
            expected, published, upcoming = schedule_for(fetch(SCHEDULE).decode("utf-8-sig"), now)
            return refresh(output, expected, published, upcoming, now, fetch=lambda: fetch(CSV_URL))
        except (OSError, ValueError) as error:
            last_error = error
    raise last_error


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("data/weekly-flows.json"))
    parser.add_argument("--auto", action="store_true", help="Read the official weekly release calendar")
    parser.add_argument("--expected-end", type=date.fromisoformat)
    parser.add_argument("--published-at", type=timestamp)
    parser.add_argument("--next-publication-at", type=timestamp)
    args = parser.parse_args()
    manual = args.expected_end or args.published_at or args.next_publication_at
    if (args.auto and manual) or (not args.auto and not (args.expected_end and args.published_at)):
        parser.error("Use --auto or explicitly provide --expected-end and --published-at")
    now = datetime.now(timezone.utc)
    try:
        result = (refresh_auto(args.output, now) if args.auto else
                  refresh(args.output, args.expected_end, args.published_at, args.next_publication_at, now))
    except (OSError, ValueError) as error:
        parser.exit(1, f"Update failed; previous snapshot preserved. {error}\n")
    latest = result["rows"][-1]
    print(f"Verified {len(result['rows'])} weeks through {latest['end']}; "
          f"net {latest['net']:+,} hundred million yen; {len(result['revisions'])} recorded revisions.")


if __name__ == "__main__":
    main()
