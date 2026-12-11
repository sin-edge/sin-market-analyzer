"""Regression tests for the government CSV import contract."""
import csv
import io
import runpy
import sys
from tempfile import TemporaryDirectory
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

BUILDER = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts" / "build_flows.py"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from update_flows import refresh

parse = BUILDER["parse"]
build = BUILDER["build"]


def fixture(unit="単位：億円", net="99"):
    data = io.StringIO()
    writer = csv.writer(data)
    writer.writerows([
        [unit],
        ["期間", "2. Portfolio Investment Liabilities"],
        ["", "Equity and investment fund shares"],
        ["", "取得", "処分", "ネット"],
        ["2025．12．28～2026．1．3", "1,200", "1,100", net],
        ["（注）", "四捨五入のため、合計に合わないことがある。"],
    ])
    data.seek(0)
    return data


class WeeklyFlowBuilderTest(unittest.TestCase):
    def test_parses_era_boundary_and_uses_published_net(self):
        self.assertEqual(parse(fixture()), [{
            "start": "2025-12-28", "end": "2026-01-03", "acquisition": 1200,
            "disposition": 1100, "net": 99,
        }])

    def test_rejects_changed_units_and_unexplained_difference(self):
        with self.assertRaisesRegex(ValueError, "unit"):
            parse(fixture(unit="単位：万円"))
        with self.assertRaisesRegex(ValueError, "rounding"):
            parse(fixture(net="97"))

    def test_revisions_compare_all_amounts_and_keep_publication_time(self):
        first = date(2024, 12, 29)
        rows = []
        for i in range(53):
            start = first + timedelta(weeks=i)
            rows.append(dict(start=start.isoformat(), end=(start + timedelta(days=6)).isoformat(),
                             acquisition=20, disposition=10, net=10))
        jst = timezone(timedelta(hours=9))
        published = datetime(2026, 1, 8, 8, 50, tzinfo=jst)
        original = build(rows, published + timedelta(hours=1), published, None)
        changed = [*rows[:-1], {**rows[-1], "acquisition": 21, "disposition": 11}]
        updated = build(changed, published + timedelta(hours=2), published, None, original)
        self.assertEqual(updated["revisionTrackingSince"], original["revisionTrackingSince"])
        self.assertEqual(updated["publishedAt"], original["publishedAt"])
        revision = updated["revisions"][0]
        self.assertEqual(revision["before"], {"acquisition":20, "disposition":10, "net":10})
        self.assertEqual(revision["after"], {"acquisition":21, "disposition":11, "net":10})
        with self.assertRaisesRegex(ValueError, "original publication date"):
            build(changed, published + timedelta(hours=2), published + timedelta(minutes=1), None, original)

    def test_failed_fetch_wrong_period_and_invalid_unit_leave_previous_bytes(self):
        published = datetime(2026, 1, 8, 8, 50, tzinfo=timezone.utc)

        def fail():
            raise TimeoutError("simulated network timeout")

        with TemporaryDirectory() as directory:
            output = Path(directory) / "weekly.json"
            original = b'{"existing":true}\n'
            output.write_bytes(original)
            attempts = (
                (fail, TimeoutError),
                (lambda: fixture().getvalue().encode("cp932"), ValueError),
                (lambda: fixture(unit="単位：万円").getvalue().encode("cp932"), ValueError),
            )
            for fetch, expected_error in attempts:
                with self.subTest(fetch=fetch), self.assertRaises(expected_error):
                    refresh(output, date(2026, 1, 10), published, None, published, fetch=fetch)
                self.assertEqual(output.read_bytes(), original)


if __name__ == "__main__":
    unittest.main()
