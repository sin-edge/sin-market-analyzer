"""Tests for daily market feed validation and failure isolation."""
import json
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from update_daily import ECB, fx, refresh, series, yields

FX = b'''<Cube xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
<Cube time="2026-12-09"><Cube currency="USD" rate="1.088"/><Cube currency="JPY" rate="175.38"/></Cube>
<Cube time="2026-12-10"><Cube currency="USD" rate="1.0855"/><Cube currency="JPY" rate="174.98"/></Cube>
</Cube>'''
RATES = b'Date,"2 Yr","10 Yr"\n12/09/2026,4.80,4.92\n12/10/2026,4.78,4.93\n'
NOW = datetime(2026,12,11,tzinfo=timezone.utc)


class DailyMarketTest(unittest.TestCase):
    def test_source_fields_are_not_rounded(self):
        self.assertEqual(fx(FX)[-1], {"date":"2026-12-10","usd":"1.0855","jpy":"174.98"})
        self.assertEqual(yields(RATES)[-1], {"date":"2026-12-10","two":"4.78","ten":"4.93"})

    def test_rejects_xml_declaration_and_wrong_csv(self):
        with self.assertRaises(ValueError):
            fx(b"<!DOCTYPE Cube>" + FX)
        with self.assertRaises(ValueError):
            yields(b"Date,Volume\n12/10/2026,5")

    def test_rejects_older_and_duplicate_observations(self):
        rows = fx(FX)
        with self.assertRaises(ValueError):
            series([*rows,rows[-1]],NOW.date(),None,NOW)
        with self.assertRaises(ValueError):
            series(rows[:-1],NOW.date(),{"rows":rows},NOW)

    def test_source_failure_preserves_its_series_while_other_source_updates(self):
        with TemporaryDirectory() as directory:
            output = Path(directory) / "daily.json"
            self.assertEqual(refresh(output,NOW,lambda u: FX if u==ECB else RATES),[])
            original = output.read_bytes()
            self.assertEqual(refresh(output,NOW,lambda u: FX if u==ECB else RATES),[])
            self.assertEqual(output.read_bytes(),original)

            def update(url):
                if url == ECB:
                    raise TimeoutError("test timeout")
                return RATES + b"12/11/2026,4.79,4.94\n"

            delays = []
            self.assertEqual(len(refresh(output,NOW,update,sleep=delays.append)),1)
            self.assertEqual(delays,[15,45])
            saved = json.loads(output.read_bytes())
            self.assertEqual(saved["ecb"],json.loads(original)["ecb"])
            self.assertEqual(saved["treasury"]["rows"][-1]["ten"],"4.94")

    def test_recovers_from_transient_source_timeout(self):
        attempts = 0

        def fetch(url):
            nonlocal attempts
            if url != ECB:
                return RATES
            attempts += 1
            if attempts == 1:
                raise TimeoutError("transient timeout")
            return FX

        with TemporaryDirectory() as directory:
            output = Path(directory) / "daily.json"
            delays = []
            self.assertEqual(refresh(output,NOW,fetch,sleep=delays.append),[])
            self.assertEqual(delays,[15])
            self.assertEqual(json.loads(output.read_text())["ecb"]["rows"][-1]["jpy"],"174.98")


if __name__ == "__main__":
    unittest.main()
