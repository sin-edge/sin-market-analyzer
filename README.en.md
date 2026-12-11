# SIN Market Analyzer

[日本語 README](README.md) · [Open the web app](https://sin-edge.github.io/sin-market-analyzer/)

**First public release · v1.0**

An offline browser tool for analyzing Japanese equities from CSV files on macOS. It uses no accounts, paid services, or external APIs. Imported data stays in the tab's memory and is cleared on reload.

## Use

1. Open `index.html` in Safari or Chrome.
2. Choose **CSVを読み込む** (Import CSV) and select one or more ranking CSVs. Confirm the mapping, monetary units and observation date, and optionally enter the observation time in JST. A single valid date in the filename is prefilled.
3. To find stocks rising against the market, enter the percent change of an index for the same market and session. Enter `-0.8` for a 0.8% decline.
4. Search, sort, or filter the table. Use **PNG保存** to export the chart, or **コピー** to copy a draft based on fictional or publishable data.
5. **架空デモを表示** opens a fictional example. Its dashboard, PNG, and draft post identify it as fictional.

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

- Files with identical dates and observation times are combined. Files from the same date with no time share their own group. Undated files remain separate.
- For a duplicate security code in one observation, the first confirmed file supplies the entire row. The comparison panel shows unique additions, duplicates and differing rows. The same code can appear in separate observations.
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

Article 6 of the HYPER SBI 2 rules restricts providing information to third parties and processing or reusing it for that purpose. Recognized SBI ranking exports and historical data are treated as private-use inputs. PNGs remain available for personal analysis with a private-use label. X drafts are available for the fictional demo and other snapshots once you confirm rights to publish both the source data and its derived results.

- [SBI HYPER SBI 2 terms (Japanese)](https://search.sbisec.co.jp/v2/popwin/info/account/pop6040_het2_riyou.html)
- [Japan Exchange Group website terms](https://www.jpx.co.jp/term-of-use/)

## Static hosting

After release approval, the GitHub Free public repository can contain these files: `index.html`, `style.css`, `market.js`, `app.js`, `.nojekyll`, `.gitignore`, `README.md`, and `README.en.md`. Select the publishing branch and its root in Pages settings. No build, server, or API is required. Keep real CSV files, charts or summaries derived from restricted data, credentials, personal information, and investment strategies out of the repository. CSV processing runs in the browser and does not send CSV data to GitHub.

- [Configure a GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
