# 投資フロー週報の更新手順

## 自動更新と配信

公開承認後に、GitHub Pagesの公開元を GitHub Actions に切り替え、リポジトリ変数 `SIN_V2_PAGES_ENABLED` を `true` に設定します。それまではワークフローの配信ジョブは動作しません。既存のPages URLを使用し、旧CSV画面の主要なページ内リンクは `csv.html` に転送します。

`.github/workflows/weekly-pages.yml` は標準Ubuntuランナーで毎日9:47 JSTに週次統計を確認します。財務省の公表予定表から最新の対象週と次回予定を選び、遅れて反映されたCSVは15秒後とさらに45秒後に再試行します。公表値・改訂・予定の変更がない場合はデータのコミットを作りません。更新・検証に失敗した場合は既存の配信を維持し、次回の予定実行または `Run workflow` で再試行できます。正常な実行でも公式の公表時刻・GitHubの起動時刻・配信時刻には差があります。

承認時の初回確認では、Pages環境の書き込み条件、`main` へのワークフローのデータ更新権限、認証側のワークフロー更新権限を確認します。GitHubの予定実行には遅延があり、公開リポジトリの無活動が60日続くと停止する場合があります。設定変更や障害時は手動実行を使います。[GitHub Actionsの予定実行](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) · [標準ランナーの料金](https://docs.github.com/en/actions/concepts/billing-and-usage)

公開アーティファクトは `scripts/package_pages.py` が許可する静的ファイル13点だけです。リポジトリのREADME、テスト、運用コード、作業用CSVはサイトのアーティファクトに含めません。通常の更新では次のコマンドをローカルでも実行できます。

```sh
python3 -B scripts/update_flows.py --auto
python3 -B scripts/update_daily.py
node --test tests/core.test.js
python3 -B tests/test_build_flows.py
python3 -B scripts/package_pages.py /tmp/sin-pages-review
```

出力先はまだ存在しないディレクトリを指定してください。下記は予定表の形式変更などで自動更新を使えない場合の手順です。

日次マーケットは、ECBと米財務省のどちらかの取得・検証に失敗すると、その提供元を15秒後、さらに45秒後に再試行します。失敗が続く場合は、その系列の前回確認値を保持し、成功した系列と週報は更新を続けます。初回の準備では両方の公式系列が必要です。

## 1. 対象週と公表日時を確認

[財務省の統計表](https://www.mof.go.jp/policy/international_policy/reference/itn_transactions_in_securities/data.htm)と[公表予定](https://www.mof.go.jp/english/policy/international_policy/reference/itn_transactions_in_securities/schedule.htm)を確認します。週次の「指定報告機関ベース」を使います。同日に2週が公表される場合は、最新の対象期間の終了日を指定します。月次の公表予定は週報の次回予定に含めません。日時は日本時間のオフセット `+09:00` を明示します。

データは非居住者による国内の株式・投資ファンド持分の取得・処分・公表ネットです。出典と加工主体を画面に表示します。財務省の[利用条件](https://www.mof.go.jp/about_mof/notice/index.html)に変更がある場合は、該当系列の利用可否を再確認します。

## 2. 取得・検証してJSONを更新

v2.0のローカルブランチで実行します。以下は2026年12月10日公表分の例です。次回更新では値を予定表と照合して置き換えます。

```sh
python3 -B scripts/update_flows.py \
  --expected-end 2026-12-05 \
  --published-at 2026-12-10T08:50:00+09:00 \
  --next-publication-at 2026-12-17T08:50:00+09:00
node --test tests/core.test.js
python3 -B tests/test_build_flows.py
git diff --check
git diff --stat
```

次回日が未確認の場合は `--next-publication-at` を省略します。取得先は財務省の公式週次CSVに固定されています。タイムアウト、応答サイズ、CP932、見出し、単位、既知の週の欠落、対象週、公表ネットを検証してから公開用JSONを置き換えます。原本は保存しません。確認済みファイルを手動で渡す手順は[README](README.md)にあります。

## 3. 失敗・改訂時の確認

- **取得失敗や対象週の不一致**。終了コード1と理由を確認します。直前のJSONが維持されるので、別ソースや推計値に差し替えず、財務省の公表を確認して再試行します。ブラウザでも取得できなければ、同じブラウザで最後に確認した公開値に確認日時を添えて表示します。初回アクセス等で確認済みの値がない場合は、値欄を出さずに公式統計への導線を表示します。
- **公表値の改訂**。既存JSONをそのまま使って更新すると、既知の週の取得・処分・ネットに変更があれば、新旧値と検出日時が格納されます。同じ最新週を再取得する場合は、公表予定時刻を元の週のまま指定します。画面で対象週と変更内容を照合します。
- **配信前の確認**。ローカルで対象週、最新週と前週、4週累計、次回公表予定、改訂履歴を確認します。公開版を切り替える前に承認を得ます。手順は標準PythonとNode.jsで動作し、外部API契約や有料実行サービスは不要です。

## 公開サイトをv1.0に戻す

1. リポジトリ変数 `SIN_V2_PAGES_ENABLED` を `false` に設定し、進行中のv2.0配信があれば停止します。
2. リポジトリの **Settings → Pages** で公開元を **Deploy from a branch** に切り替え、`rollback-v1.0` のルートを指定します。このブランチは正式リリース `v1.0` と同じコミットを指します。
3. Pagesのデプロイ完了後、既存URLでv1.0のCSV分析が表示されることを確認します。復旧用ブランチを使うため、`main` の履歴や検証済みの更新履歴を変更せずに戻せます。
4. v2.0を再開するときは、修正済みの `main` を確認し、Pagesの公開元をGitHub Actionsに戻し、変数を `true` に設定して手動で配信を実行します。
