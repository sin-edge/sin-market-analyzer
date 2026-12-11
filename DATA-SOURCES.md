# 日次マーケットのデータ調査

確認日：2026年12月11日。料金はデータ取得と一般提供を分けて確認した。無償で閲覧できるページ、公開API、再配信できるデータは同義ではない。

| 分野・提供元 | 頻度・取得方法・技術面 | 採否・費用・権利 |
|---|---|---|
| **為替・ECB** | **日次参考値**。欧州の営業日16:00頃（中央ヨーロッパ時間）。公式90日XMLをキーなしで取得。休日の行は補完しない。観測日と取得・確認日時を別表示。 | **採用、無料**。ECBのサイト条件は正確な出典表記と加工の明示を条件に利用を認め、販売文書での追加条件も明記。元のEUR/USD・EUR/JPY値は改変せず保持し、USD/JPYと前回比はSINの計算と明示。ECBの取引レートではない。[公表・ダウンロード](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) · [サイト条件](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html) · [統計再利用条件](https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html) |
| **米国債利回り・米財務省** | **日次**。米取引日15:30 ET頃の指標をもとに、通常18:00 ET頃まで公表。公式の年別CSVをキーなしで取得。年初は前年も確認。公式XMLもある。 | **採用、無料**。対象は米財務省が公表する2年・10年の数値に限定。基礎気配値や第三者コンテンツは取り込まない。米政府の公務著作物については米国著作権法17 USC §105も確認。10年−2年の差は算出値と明記。[公式フィード](https://home.treasury.gov/treasury-daily-interest-rate-xml-feed) · [算出法・時刻](https://home.treasury.gov/policy-issues/financing-the-government/interest-rate-statistics/treasury-yield-curve-methodology) · [17 USC §105](https://www.law.cornell.edu/uscode/text/17/105) |
| **日本国債利回り・財務省** | **日次、翌営業日9:30 JST頃**。CSVを無料取得可。 | **候補保留**。財務省のPDLは第三者権利を除外し、算出には日本証券業協会の参照値が使われる。公開用の派生系列について当該系列の扱いを確認してから追加する。[系列・公表時刻](https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/qa.htm) · [財務省利用条件](https://www.mof.go.jp/about_mof/notice/index.html) |
| **国内主要株価指数・日経225、TOPIX** | **リアルタイム・遅延・終値**は提供経路ごとに異なる。日経は無料閲覧・一部履歴CSV。JPXは指数を公開表示。継続的な機械取得・公開の代替として閲覧リンクを使用。 | **未採用**。日経はサイトデータの私的利用等を超える利用や、表示・処理用途に個別条件。JPXも掲載情報の二次利用・再配信を制限。無償で一連の権利を確認できず。[日経のデータ提供条件](https://indexes.nikkei.co.jp/nkave/data/index.en.html) · [JPX利用条件](https://www.jpx.co.jp/term-of-use/) |
| **海外主要株価指数・S&P 500、Dow、Nasdaq Composite** | **リアルタイム・遅延**は配信契約別。FRED等で**日次**系列を閲覧可能。FREDにあることは商用・再配信許諾の根拠にならない。 | **未採用**。S&P 500は権利者の事前承諾なく複製不可。DowとNasdaqも出所・個別条件を確認し、必要な権利が得られるまではリンクのみ。[FREDの系列注記](https://fred.stlouisfed.org/graph/?id=SP500%2CDJIA%2CNASDAQCOM%2C) |
| **業種別騰落率、株式売買代金、出来高・JPX/J-Quants** | 取引所・ベンダの**リアルタイム/遅延**とAPIの日足は別。J-Quants Freeは**日足・12週間遅延・直近を除く過去2年、毎分5件、登録鍵が必要**。JPXにはランキングや月次統計がある。 | **未採用**。J-Quants Freeは私的使用。JPX公式ランキングも第三者提供目的の加工・再配信を制限。終値×出来高で約定売買代金を代用しない。[プラン](https://jpx-jquants.com/ja) · [利用規約](https://jpx-jquants.com/ja/termsofservice?lang=ja) · [売買代金ランキング](https://www.jpx.co.jp/markets/equities/ranking/) |
| **適時開示・TDnet** | **イベント発生時**。閲覧ページは公式、外部配信が可能な公式APIは料金・契約あり。 | **リンクのみ**。有料契約をせず、閲覧サイトの自動転用や非公式API経由の転載はしない。[TDnet概要](https://www.jpx.co.jp/equities/listing/disclosure/tdnet/) · [TDnet APIと料金](https://www.jpx.co.jp/markets/paid-info-listing/tdnet/02.html) |
| **法定開示・金融庁EDINET** | **提出・訂正時**。無料の公式APIは登録・鍵が必要。TDnet適時開示とは収録範囲が異なる。 | **次の候補**。公式FAQは商用利用に固有の禁止なしと明記。PDL、第三者権利、個人情報に従い、まず法人の許諾済み項目と原典リンクに限定する。鍵はGitHub Actions Secrets等でサーバー側だけに渡し、公開ファイルやログに含めない。今回は鍵の登録・利用なし。[公式FAQ](https://disclosure2dl.edinet-fsa.go.jp/guide/static/disclosure/WZEK0090_001.html) · [API利用規約](https://disclosure2dl.edinet-fsa.go.jp/guide/static/disclosure/download/ESE140191.pdf) |
| **財務省の対内証券投資** | **週次**。従来どおり公式予定表とCSVを突合。 | **維持、無料**。日次データと観測期間・市場範囲を分けて表示。[公表表](https://www.mof.go.jp/policy/international_policy/reference/itn_transactions_in_securities/data.htm) |

初回候補は、為替・米金利・週報を一緒に確認できる日次入口とする。現在の毎日9:47 JSTの標準GitHub Actions枠にキー不要の取得を追加する構成。予定実行に遅延があり得るため、値に観測日を付ける。障害時は系列単位で確認済みデータを保持し、未取得時に架空数値を表示しない。データ元と契約条件が異なるため、将来の日次株価・開示追加は系列単位で審査する。

## 公開前の再照合

2026年12月11日に両公式ファイルを再取得し、公開候補のECB45件・米財務省45件の全項目を、更新スクリプトとは別の読み取り処理で照合した。最新観測はどちらも2026年12月10日。ECBの1ユーロあたり1.0855ドル・174.98円から算出したドル円は161.20円。米財務省の2年4.78%、10年4.93%から算出した差は15bp。同じデータで更新を実行し、既存JSONが変化しないことも確認した。
