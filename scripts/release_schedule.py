"""Read weekly release dates from the Ministry of Finance English calendar."""
import re
from datetime import date, datetime, time, timedelta, timezone
from html.parser import HTMLParser

JST = timezone(timedelta(hours=9))
MONTHS = "January February March April May June July August September October November December".split()
MONTH = "|".join(MONTHS)
DAY = re.compile(rf"({MONTH}) (\d{{1,2}}), (20\d{{2}})")
WEEK = re.compile(rf"({MONTH}) (\d{{1,2}})(?:, (20\d{{2}}))?\s*[-–−]\s*(?:({MONTH}) )?(\d{{1,2}}), (20\d{{2}})")


class CalendarRows(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows = []
        self.row = None
        self.cell = None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.row = []
        if tag in ("td", "th") and self.row is not None:
            self.cell = []
        if tag == "br" and self.cell is not None:
            self.cell.append(" ")

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None:
            self.row.append(" ".join("".join(self.cell).split()))
            self.cell = None
        if tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None


def month(value):
    return MONTHS.index(value) + 1


def schedule_for(html, now):
    if not re.search(r"Release time is\s*8:50\s*A\.?M\.?", " ".join(html.split()), re.I):
        raise ValueError("Official publication time changed or is unavailable")
    reader = CalendarRows()
    reader.feed(html)
    if ["Release Date", "Subject"] not in reader.rows:
        raise ValueError("Official schedule table not found")
    dates = {}
    for row in reader.rows:
        match = DAY.fullmatch(row[0]) if len(row) == 2 else None
        if not match:
            continue
        release_month, release_day, release_year = match.groups()
        publication = datetime.combine(date(int(release_year),month(release_month),int(release_day)),time(8,50),JST)
        for period in row[1].split("/"):
            period = period.strip()
            if re.fullmatch(rf"(?:{MONTH}), 20\d{{2}}",period):
                continue
            weekly = WEEK.fullmatch(period)
            if not weekly:
                raise ValueError("Official schedule has an unrecognized period")
            start_month, start_day, start_year, end_month, end_day, end_year = weekly.groups()
            end_year = int(end_year)
            start_m, end_m = month(start_month), month(end_month or start_month)
            start = date(int(start_year) if start_year else end_year - (start_m > end_m),start_m,int(start_day))
            end = date(end_year,end_m,int(end_day))
            if start.weekday() != 6 or end-start != timedelta(days=6) or end >= publication.date():
                raise ValueError("Official schedule contains an inconsistent weekly period")
            if end in dates and dates[end] != publication:
                raise ValueError("Official schedule has conflicting publication dates")
            dates[end] = publication
    elapsed = [(end,published) for end,published in dates.items() if published <= now]
    future = [published for published in dates.values() if published > now]
    if not elapsed:
        raise ValueError("No verifiable completed weekly release in the schedule")
    latest = max(elapsed)
    if now-latest[1] > timedelta(days=14):
        raise ValueError("Official calendar is out of date")
    return (*latest, min(future) if future else None)
