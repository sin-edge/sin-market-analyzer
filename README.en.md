# SIN Market Analyzer

[日本語 README](README.md) · [Open the web app](https://sin-edge.github.io/sin-market-analyzer/)

## v2.0

The [web app](https://sin-edge.github.io/sin-market-analyzer/) shows the weekly investment flows dashboard. To run it locally, run `python3 -m http.server 8080 --bind 127.0.0.1` from the project root and open `http://127.0.0.1:8080/`. The network-disabled CSV tool lives at `csv.html` and may also be opened directly as a local file.

The dashboard shows Ministry of Finance figures for non-resident transactions in domestic equity and investment fund shares reported by designated institutions. It does not represent exchange-wide turnover or daily price changes. The dashboard includes coverage, attribution, publication time and snapshot verification time.

Download the weekly CSV from the [official publication page](https://www.mof.go.jp/policy/international_policy/reference/itn_transactions_in_securities/data.htm) outside the repository. Confirm its latest period against the [official release schedule](https://www.mof.go.jp/english/policy/international_policy/reference/itn_transactions_in_securities/schedule.htm). Run the builder with verified times and keep the previous JSON in place for revision tracking. The command in the [Japanese README](README.md) shows the timestamps for the initial snapshot. Run `node --test tests/core.test.js` and `python3 -B tests/test_build_flows.py` for regression tests.

CSV imports are limited to 12 files, 12 MB and 50,000 rows combined, with a 25,000-row limit per file. Duplicates are matched by observation, venue and instrument code. Yen amounts outside the safe integer range are flagged, and oversized totals are excluded from display.

[Official data update and recovery runbook (Japanese)](UPDATE.md)

## Daily market

`daily.html` shows ECB FX references and US Treasury yields. See [sources and usage conditions](DATA-SOURCES.md) (Japanese).

## CSV analysis tool

An offline browser tool for analyzing Japanese equities from CSV files on macOS. It uses no accounts, paid services, or external APIs. Imported data stays in the tab's memory and is cleared on reload.

### Tick-count rankings

Tick count is mapped automatically and can be sorted or used to filter outliers. The analyzer compares it with turnover, volume and turnover-to-market-cap using Spearman rank correlations. Sector turnover shares and outliers are based on the imported sample. An unknown observation time stays unspecified; enter a verified time in JST if available. A top-N label requires contiguous source ranks starting at 1 and descending metric values. A single snapshot cannot establish normal trading activity or the start of a trend.

## Use

1. Open `index.html` in Safari or Chrome.
2. Choose **CSVを読み込む** (Import CSV) and select one or more ranking CSVs. Confirm the mapping, monetary units and observation date, and optionally enter the observation time in JST. A single valid date in the filename is prefilled.
3. To find stocks rising against the market, enter the percent change of an index for the same market and session. Enter `-0.8` for a 0.8% decline.
4. Search, sort, or filter the table. Use **PNG保存** to export the chart, or **コピー** to copy a draft based on publishable data.

## Input formats

CSV files up to 12 MB can use UTF-8 (including BOM) or Shift_JIS / Windows-31J compatible encoding. Quoted fields are supported.

| Format | Inputs |
|---|---|
| HYPER SBI 2 historical data | From the chart, open the historical data screen, query it, and select CSV export. Map the date and close columns and enter the four-character security code. Open, high, low, and volume are optional. Use one security and one frequency per file. |
| Market snapshot | Use one row per security for a single market and session. The code is required. Optional columns include name, industry, traded value, percent change, volume, market capitalization, and date. Percent changes are in percentage points. Confirm the units for monetary columns if the header does not state them. |

Example accepted snapshot header:

```csv
銘柄コード,銘柄名,業種,売買代金(千円),前日比(%),出来高,時価総額(億円),日付
```

A native SBI turnover ranking export confirmed UTF-8 encoding, three adjacent 銘柄 headers for code, name and market, traded value in thousands of yen, market cap in hundred millions of yen, percentage change, and sector. Known headers are mapped automatically, with manual mapping available for other exports.

- [SBI historical CSV export guide](https://search.sbisec.co.jp/v2/popwin/guide/tool/hyper_sbi_2/02_basic/download.html)
- [SBI rankings guide](https://search.sbisec.co.jp/v2/popwin/guide/tool/hyper_sbi_2/03_stock/ck_market_04.html)
- [Published historical CSV export example](https://aitrends.top/archives/2553)

## Multiple rankings and import diagnostics

- Files with matching dates and observation times are combined. A missing date or time keeps the file separate.
- For a duplicate security code at the same venue and observation, the first confirmed file supplies the row, with a missing tick count filled from a later duplicate in the same observation. The comparison panel shows unique additions, duplicates and differing rows. The same code can appear in separate observations.
- Import diagnostics identify the file, CSV row, security code, column and raw value for missing and invalid numeric cells. Diagnostic counts include source rows before deduplication.
- Amounts are displayed in hundreds of millions of yen, and sector shares are displayed as percentages, both with two decimals. Rounding is applied to the display.

## Metrics

- **Turnover to market cap** is traded value divided by market capitalization, multiplied by 100. Traded value comes from the file.
- **Sector share** is sector traded value divided by all available traded value in the import. Missing sectors are grouped under “Unknown industry.” A ranking file covers only the securities included in its export.
- **Against-market gainers** have a positive percent change when the entered index change is negative.
- **Outliers** have an absolute modified Z-score of at least 3.5. Each metric needs at least five valid values and a positive median absolute deviation. The dashboard shows the sample size, median and MAD per metric, plus the modified Z-score in flagged rows. Comparisons are across securities for snapshots and across observations for historical data.
- **Historical return** compares the close with the preceding recorded period. Missing values are excluded from calculations. Duplicate codes or dates raise an import error.

`market.js` provides CSV parsing and analytics. `app.js` provides the browser interface, Canvas charts, and export actions.

## Data use and sharing

Article 6 of the HYPER SBI 2 rules restricts providing information to third parties and processing or reusing it for that purpose. Recognized SBI ranking exports and historical data are treated as private-use inputs. PNGs remain available for personal analysis with a private-use label. X drafts are available for snapshots once you confirm rights to publish both the source data and its derived results.

- [SBI HYPER SBI 2 terms (Japanese)](https://search.sbisec.co.jp/v2/popwin/info/account/pop6040_het2_riyou.html)
- [Japan Exchange Group website terms](https://www.jpx.co.jp/term-of-use/)

## GitHub Pages and updates

The existing site URL opens the weekly dashboard. The network-isolated CSV analyzer remains available at `csv.html`, and legacy links such as `#stocks`, `#guide`, and `#share` redirect to the corresponding CSV sections. After release approval, GitHub Actions will check the official weekly release calendar daily, retry late data, and retain the last verified snapshot if validation fails. The [update and recovery runbook](UPDATE.md) documents activation and manual recovery.

The Pages artifact includes only the thirteen allowlisted static files. Keep raw CSV files, personal information, credentials, and private investment strategies out of the repository. CSV imports are processed in the browser.
