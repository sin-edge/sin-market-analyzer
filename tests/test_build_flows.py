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
from release_schedule import schedule_for
from update_flows import CSV_URL, refresh, refresh_auto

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

    def test_automatic_calendar_ignores_monthly_and_handles_two_weeks_at_year_end(self):
        calendar = '''<table><tr><th>Release Date</th><th>Subject</th></tr>
        <tr><td>December 24, 2026</td><td>December 13 - 19, 2026 / November, 2026</td></tr>
        <tr><td>January 7, 2027</td><td>December 20 - 26, 2026 / December 27, 2026 - January 2, 2027</td></tr>
        <tr><td>January 12, 2027</td><td>December, 2026</td></tr>
        <tr><td>January 15, 2027</td><td>January 3 - 9, 2027</td></tr></table>
        <p>Release time is 8:50 AM (Japan Standard Time).</p>'''
        jst = timezone(timedelta(hours=9))
        before = datetime(2027, 1, 7, 8, 49, tzinfo=jst)
        after = datetime(2027, 1, 7, 8, 50, tzinfo=jst)
        self.assertEqual(schedule_for(calendar,before), (
            date(2026,12,19),datetime(2026,12,24,8,50,tzinfo=jst),after))
        self.assertEqual(schedule_for(calendar,after), (
            date(2027,1,2),after,datetime(2027,1,15,8,50,tzinfo=jst)))

    def test_auto_retries_late_csv_then_keeps_identical_release(self):
        calendar = b'''<table><tr><th>Release Date</th><th>Subject</th></tr>
        <tr><td>January 8, 2026</td><td>December 28, 2025 - January 3, 2026</td></tr>
        <tr><td>January 15, 2026</td><td>January 4 - 10, 2026</td></tr></table>
        <p>Release time is 8:50 AM (Japan Standard Time).</p>'''
        data = fixture().getvalue()
        lines = []
        first = date(2024,12,29)
        for i in range(52):
            start = first + timedelta(weeks=i)
            end = start + timedelta(days=6)
            lines.append(f"{start:%Y.%m.%d}~{end:%Y.%m.%d},100,90,10")
        full = (data + "\n".join(lines)).encode("cp932")
        older = full.replace("2025．12．28～2026．1．3".encode("cp932"), b"not yet released")
        responses = iter((older, full, full))
        delays = []

        def fetch(url):
            return next(responses) if url == CSV_URL else calendar

        now = datetime(2026,1,8,1,tzinfo=timezone.utc)
        with TemporaryDirectory() as directory:
            output = Path(directory)/"weekly.json"
            result = refresh_auto(output,now,fetch=fetch,sleep=delays.append)
            self.assertEqual(result["rows"][-1]["end"],"2026-01-03")
            self.assertEqual(delays,[15])
            first_bytes = output.read_bytes()
            refresh_auto(output,now+timedelta(hours=1),fetch=fetch,sleep=delays.append)
            self.assertEqual(output.read_bytes(),first_bytes)


if __name__ == "__main__":
    unittest.main()
