'use strict';

const $ = id => document.getElementById(id);
const fields = {
  code:'銘柄コード', name:'銘柄名', market:'市場区分', sector:'業種', date:'日付', value:'売買代金',
  ticks:'ティック回数', change:'騰落率（%）', volume:'出来高', cap:'時価総額', close:'終値', open:'始値', high:'高値', low:'安値'
};
const fmt = new Intl.NumberFormat('ja-JP', {maximumFractionDigits: 4});
const num = v => v == null ? '—' : fmt.format(v);
const two = new Intl.NumberFormat('ja-JP', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const pct = (v, signed = false) => v == null ? '—' : (signed && v > 0 ? '+' : '') + two.format(v) + '%';
const yen = v => v == null ? '—' : two.format(v / 1e8) + '億円';
const metric = (field, value) => field === 'value' || field === 'cap' ? yen(value) :
  ['change','ratio'].includes(field) ? pct(value) : num(value);
const pageSize = 25;
const maxFiles = 12;
const maxBytes = 12 * 1024 * 1024;
const maxRows = 50000;

function inspectInWorker(bytes) {
  if (location.protocol === 'file:' || typeof Worker !== 'function') {
    return Promise.resolve(Market.inspect(Market.decode(bytes)));
  }
  return new Promise((resolve,reject) => {
    const worker = new Worker('csv-worker.js');
    worker.onmessage = ({data}) => {
      worker.terminate();
      if (data.error) reject(Error(data.error));
      else resolve(data.source);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(Error('CSVの処理を開始できませんでした。ページを再読み込みしてください。'));
    };
    worker.postMessage(bytes,[bytes]);
  });
}
let source, dataset, cachedStats, pending = [], committed = [], staged = [], loadId = 0, page = 0, sort = 'value', direction = -1;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function notice(text, error = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', error);
}
function option(label, value) {
  const node = element('option', label);
  node.value = value;
  return node;
}

function mapping() {
  const history = $('mode').value === 'history';
  const keys = history ? ['date','close','open','high','low','volume','value'] :
    ['code','name','market','sector','date','value','change','volume','ticks','cap'];
  $('code-wrap').hidden = !history;
  $('history-code').required = history;
  $('date-wrap').hidden = history;
  $('time-wrap').hidden = history;
  $('share-permission-wrap').hidden = history || source.sbi;
  $('fields').replaceChildren();
  for (const key of keys) {
    const label = element('label', fields[key]);
    const select = element('select');
    select.name = key;
    select.append(option('割り当てなし', -1));
    source.headers.forEach((header, i) => {
      const recognized = source.sbi && ['code','name','market'].find(field => source.map[field] === i);
      select.append(option(`${i+1}. ${header || '無題'}${recognized ? ' / ' + fields[recognized] : ''}`, i));
    });
    select.value = source.map[key];
    label.append(select);
    $('fields').append(label);
    if (['value','cap'].includes(key)) {
      const units = element('label', fields[key] + 'の単位');
      const unit = element('select');
      unit.name = key + '-unit';
      for (const [label, multiplier] of [['単位を選択',''],['円',1],['千円',1e3],['百万円',1e6],['億円',1e8]]) {
        unit.append(option(label, multiplier));
      }
      const sync = () => {
        units.hidden = +select.value < 0;
        unit.value = Market.moneyUnit(source.headers[+select.value]) || '';
      };
      units.append(unit);
      $('fields').append(units);
      select.addEventListener('change', sync);
      sync();
    }
  }
}

function showPending() {
  source = pending[0];
  $('mode').value = source.history ? 'history' : 'snapshot';
  $('file-info').textContent = `${source.fileName}｜${num(source.body.length)} 行${source.sbi ? '｜SBIランキング形式を識別' : ''}`;
  $('snapshot-date').value = Market.filenameDate(source.fileName);
  $('snapshot-time').value = '';
  $('history-code').value = '';
  $('share-permission').checked = false;
  $('confirm-import').textContent = pending.length > 1 ? `次のCSVへ（残り ${pending.length} 件）` : '分析を表示';
  mapping();
  $('mapping').hidden = false;
  notice('列・金額単位と対象日を確認し、必要に応じて観測時刻（JST）を設定してください。');
}

$('file').addEventListener('change', async event => {
  const files = Array.from(event.target.files);
  if (!files.length) return;
  event.target.value = '';
  const id = ++loadId;
  $('mapping').hidden = true;
  try {
    const previousBytes = committed.reduce((sum,file)=>sum+file.bytes,0);
    const previousRows = committed.reduce((sum,file)=>sum+file.rows.length,0);
    if (committed.length + files.length > maxFiles || previousBytes + files.reduce((sum,file)=>sum+file.size,0) > maxBytes) {
      throw Error('CSVは合計12ファイル・12 MBまでです。不要な観測を消去してから追加してください。');
    }
    const batch = [];
    let rowCount = previousRows;
    for (const file of files) {
      try {
        const parsed = await inspectInWorker(await file.arrayBuffer());
        rowCount += parsed.body.length;
        if (rowCount > maxRows) throw Error('取り込めるCSVは合計50,000行までです。');
        batch.push({...parsed, bytes:file.size, fileName:file.name});
      } catch (error) {
        throw Error(`${file.name}｜${error.message}`);
      }
      if (id !== loadId) return;
    }
    pending = batch;
    staged = [];
    showPending();
  } catch (error) {
    if (id === loadId) notice(error.message, true);
  }
});
$('cancel-import').addEventListener('click', () => {
  pending = []; staged = [];
  $('mapping').hidden = true;
  notice('今回の取り込みを中止しました。');
});
$('mode').addEventListener('change', mapping);
$('import-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = new FormData(event.target);
  const history = $('mode').value === 'history';
  const map = Object.fromEntries(Object.keys(fields).map(key => [key, form.has(key) ? +form.get(key) : -1]));
  try {
    if ((history && (pending.length > 1 || staged.length)) || staged.some(file => file.history)) {
      throw Error('時系列CSVは単独で取り込んでください。');
    }
    const result = Market.importRows(source, map, {
      history, code:$('history-code').value, date:$('snapshot-date').value,
      value:+form.get('value-unit'), cap:+form.get('cap-unit')
    });
    staged.push({...result, bytes:source.bytes, name:source.fileName, time:$('snapshot-time').value, history, ranking:history || result.skipped ? null : Market.rankingType(source.fileName,result.rows),
      shareable:!history && !source.sbi && $('share-permission').checked});
    pending.shift();
    if (pending.length) {
      showPending();
      return;
    }
    $('mapping').hidden = true;
    if (history) {
      committed = [];
      setDataset({...result, issues:result.issues.map(issue => ({...issue, file:source.fileName})), history});
      notice(`CSVから ${num(result.rows.length)} 期を取り込みました。`);
    } else {
      committed = [...committed, ...staged];
      selectObservation(undefined,committed.at(-1));
      notice(`ランキングCSVを ${num(staged.length)} 件追加しました。`);
    }
    staged = [];
  } catch (error) {
    notice(error.message, true);
    $('message').scrollIntoView({block:'nearest'});
  }
});

let observationGroups = [];
const observationLabel = group => `${group.date || '日付未指定'} ${group.time ? group.time + ' JST' : '時刻未設定'}`;
function selectObservation(preferred, importedFile) {
  observationGroups = Market.observations(committed);
  const select = $('observation');
  select.replaceChildren(...observationGroups.map(group => {
    const identification = group.date && group.time ? '' : `｜${group.files[0].name}`;
    return option(`${observationLabel(group)}｜${group.rows.length} 市場別行${identification}`,group.id);
  }));
  const desired = preferred ?? observationGroups.find(group => group.files.includes(importedFile))?.id;
  if (desired) select.value = desired;
  const group = observationGroups.find(item => item.id === select.value);
  setDataset(group);
}
$('observation').addEventListener('change', event => selectObservation(event.target.value));
$('clear').addEventListener('click', () => {
  loadId++;
  committed = []; pending = []; staged = []; observationGroups = [];
  $('mapping').hidden = true;
  setDataset(undefined);
  notice('取り込んだランキングCSVをすべて消去しました。');
});

function setDataset(next) {
  dataset = next;
  cachedStats = Market.analyze(next?.rows || [], null);
  page = 0;
  sort = next?.history ? 'date' : next?.files?.every(file=>file.ranking==='ticks') ? 'ticks' : 'value';
  direction = -1;
  $('search').value = '';
  $('filter').value = 'all';
  $('filter').querySelector('[value=tick-anomalies]').disabled = !cachedStats.tickCount;
  $('benchmark').value = '';
  $('benchmark').disabled = !!next?.history;
  $('filter').querySelector('[value=contrarians]').disabled = !!next?.history;
  $('copy-status').textContent = '';
  render();
}
function signal(title, description) {
  const article = element('article');
  article.append(element('strong', title), element('p', description));
  $('signal-list').append(article);
}

function renderSources() {
  $('sources').hidden = !dataset?.sourceStats;
  if (!dataset?.sourceStats) return;
  const list = $('source-list');
  list.replaceChildren();
  const summary = element('ul', null, 'report-list');
  for (const group of observationGroups) {
    summary.append(element('li', `${observationLabel(group)}｜${group.files.length} ファイル・${group.rows.length} 行`));
  }
  const breakdown = element('ul', null, 'report-list');
  for (const file of dataset.sourceStats) {
    breakdown.append(element('li', `${file.name}｜${file.count} 銘柄・採用 ${file.added}・重複 ${file.duplicates}`));
  }
  list.append(element('h3','観測別'), summary, element('h3','表示中の観測 · ファイル別'), breakdown);
  list.append(element('p', `重複除外 ${dataset.duplicates} 行・内容に差のある重複 ${dataset.conflicts.length} 銘柄。`, 'note'));
  if (dataset.conflicts.length) list.append(element('p', dataset.conflicts.join('、'), 'note'));
}

function renderDiagnostics() {
  const issues = dataset?.issues || [];
  const skipped = dataset?.skipped || 0;
  $('diagnostics').hidden = !issues.length && !skipped;
  const invalid = issues.filter(issue => issue.kind === 'invalid').length;
  $('diagnostic-summary').textContent = `取り込み診断｜欠損 ${issues.length - invalid} セル・不正数値 ${invalid} セル・除外 ${skipped} 行${issues.length > 200 ? '（先頭200セルを表示）' : ''}`;
  const body = $('diagnostic-rows');
  body.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const issue of issues.slice(0,200)) {
    const row = element('tr');
    for (const value of [issue.file, issue.row, [issue.code, issue.market].filter(Boolean).join('・'),
      issue.column, issue.raw || '（空欄）', issue.kind === 'missing' ? '欠損' : '不正数値']) {
      row.append(element('td', value));
    }
    fragment.append(row);
  }
  body.append(fragment);
}

function render() {
  const rows = dataset?.rows || [];
  const history = dataset?.history;
  const sample = dataset?.sample;
  const benchmark = history ? null : Market.number($('benchmark').value);
  cachedStats ??= Market.analyze(rows, null);
  const stats = {...cachedStats, contrarians:Market.againstMarket(rows,benchmark)};
  const known = rows.filter(row => row.change !== null);
  const gains = known.filter(row => row.change > 0).length;
  const latest = rows.at(-1)?.date;
  const date = history ? `${rows[0].date} ～ ${latest}` : latest;
  const time = dataset?.time;
  const sameRanking = dataset?.files?.every(file=>file.ranking==='ticks') ? 'ticks' :
    dataset?.files?.every(file=>file.ranking==='value') ? 'value' : null;
  const count = history ? rows.length : new Set(rows.map(row => row.code)).size;
  const markets = [...new Set(rows.map(row=>row.market).filter(Boolean))];
  const market = markets.length===1 && rows.every(row=>row.market) ? (markets[0]==='東P' ? '東証プライム' : markets[0]) : '';
  const context = sample ? '架空のサンプル' : history ? date : dataset ? observationLabel({date, time}) : date || '対象日未指定';
  const scope = sample ? '架空のサンプル' : history ? '時系列CSV' : dataset?.files?.length > 1 ? '複数CSVの統合範囲' :
    sameRanking ? `${sameRanking==='ticks'?'ティック回数':'売買代金'}上位${count}銘柄（取込CSV）` : '取り込みCSV';
  $('jump-to-stocks').hidden = !dataset;
  $('tick-comparison').hidden = history || !stats.tickCount;
  const comparison = $('tick-results');
  comparison.replaceChildren(...stats.comparisons.map(result=>{
    const item=element('div'), name=result.field==='ratio'?'時価総額比売買代金':fields[result.field];
    item.append(element('dt',name),element('dd',result.correlation===null ?
      `算出不可（${num(result.count)}件）` : `${two.format(result.correlation)}（${num(result.count)}件）`));
    return item;
  }));
  $('source-tag').textContent = dataset ? scope : '未読み込み';
  $('source-tag').classList.toggle('demo', !!sample);
  $('coverage').textContent = sample ? '架空7銘柄の集計' : dataset && !history ? [market,`読み込んだCSV内の集計・${dataset.files?.length || 1}ファイル`].filter(Boolean).join(' ｜ ') : '';
  $('session-date').textContent = sample ? '架空データ・観測日なし' : dataset ? (history ? context : '観測 '+context) : '対象日 —';
  $('count').textContent = dataset ? num(count) + (history ? ' 期' : ' 銘柄') : '—';
  $('count-note').textContent = history ? '銘柄コード ' + rows[0].code : sample ? '架空の銘柄数' : dataset ? `CSV内の銘柄数｜${num(rows.length)} 市場別行` : 'CSV内の銘柄数';
  $('turnover').textContent = yen(stats.total);
  $('turnover-note').textContent = dataset ? stats.overflow ? '集計可能な金額の上限を超えました' : `売買代金あり ${stats.covered} / ${rows.length} 行` : '売買代金のある行を集計';
  $('breadth').textContent = known.length ? pct(100 * gains / known.length) : '—';
  $('breadth-note').textContent = dataset ? `上昇 ${gains} / 騰落率あり ${known.length} 行` : '騰落率が判明した行に占める割合';
  $('contrarian').textContent = dataset && benchmark < 0 && known.length ? num(stats.contrarians.length) + ' 銘柄' : '—';
  $('contrarian-note').textContent = benchmark === null ? (history ? '市場一覧で利用できます' : '指数騰落率がマイナスのときに抽出') : `比較指数 ${pct(benchmark, true)}`;
  $('chart-title').textContent = history ? '終値の推移' : '業種別売買代金構成比';
  $('chart-note').textContent = history ? '横軸は収録期の順序です。欠損のある箇所は線をつなぎません。' : `${scope}の売買代金合計が分母です。グラフは上位6業種を表示します。`;
  $('table-title').textContent = history ? '時系列データ' : '銘柄一覧';
  $('signal-list').replaceChildren();
  const top = stats.groups[0];
  if (!history) signal('売買代金の集中', top ? `${top.name}  ${pct(top.share)}` : '売買代金列と業種列を確認してください。');
  const evaluated = stats.criteria.filter(item => item.evaluated).length;
  signal(history ? '収録期間内の異常値' : 'ランキング・取込範囲内の異常値', evaluated ? `${stats.anomalies.size} 件（${evaluated}指標を評価）。銘柄一覧に修正Zを表示します。` : '評価できる指標がありません。');
  $('criteria').hidden = !dataset;
  $('criteria-list').replaceChildren(...stats.criteria.map(item => element('li',
    `${item.label}｜n=${item.count}、中央値 ${metric(item.field,item.center)}、MAD ${metric(item.field,item.mad)}${item.evaluated ? '' : '（評価対象外）'}`)));
  if (!history) {
    const leaders = stats.contrarians.slice(0, 3);
    signal('逆行高', benchmark === null ? '指数騰落率を入力してください。' : benchmark >= 0 ? '指数は下落していません。' :
      leaders.length ? leaders.map(row => `${row.code} ${pct(row.change,true)}`).join(' ／ ') : '抽出対象なし');
  }
  const sectorRows = $('sector-rows');
  sectorRows.replaceChildren();
  $('sector-details').hidden = history || !stats.groups.length;
  if (!history) {
    for (const group of stats.groups) {
      const tr = element('tr');
      tr.append(element('td', group.name), element('td', yen(group.value)), element('td', pct(group.share)));
      sectorRows.append(tr);
    }
  }
  const shareable = dataset?.files?.every(file => file.shareable);
  renderChart(rows, stats.groups, history, dataset ?
    `${context}${history ? '' : ` / ${scope}・${count}銘柄`}` : '', dataset && !shareable);
  renderSectorChart(stats.groups, history);
  renderSources();
  renderDiagnostics();
  renderTable(rows, stats, history);
  const post = $('post');
  $('share-note').textContent = dataset && !shareable ?
    'この取り込みは手元での分析用です。X投稿文は、公開権限を確認した市場一覧CSVで利用できます。' :
    'コピー前に投稿文をご確認ください。アプリからXに送信されることはありません。';
  post.value = shareable ? [
    history ? `【${rows[0].code} 時系列】` : '【日本株｜売買動向】',
    context,
    history ? `対象：${rows.length}期` : `対象：取込CSV内 ${count}銘柄`,
    stats.total === null ? null : `売買代金：${yen(stats.total)}`,
    !history && top?.share != null ? `集中上位：${stats.groups.filter(g => g.value > 0).slice(0,2).map(g => `${g.name.slice(0,18)} ${pct(g.share)}`).join('、')}` : null,
    benchmark < 0 && known.length ? `逆行高：${stats.contrarians.length}銘柄（指数 ${pct(benchmark,true)}）` : null,
    stats.anomalies.size ? `異常値：${stats.anomalies.size}件` : null
  ].filter(Boolean).join('\n') : '';
  $('copy').disabled = !shareable;
}

function renderRows() {
  const rows=dataset?.rows || [];
  const history=dataset?.history;
  const benchmark=history ? null : Market.number($('benchmark').value);
  renderTable(rows,{...cachedStats,contrarians:Market.againstMarket(rows,benchmark)},history);
}

function renderTable(rows, stats, history) {
  const specs = history
    ? [['date','日付'],['open','始値'],['high','高値'],['low','安値'],['close','終値'],['change','前期比'],['volume','出来高'],['value','売買代金']]
    : [['code','コード'],['name','銘柄名'],['market','市場'],['sector','業種'],...(stats.tickCount ? [['ticks','ティック回数']] : []),['value','売買代金'],['change','騰落率'],['volume','出来高'],['cap','時価総額'],['ratio','時価総額比売買代金']];
  const mobileSort = $('mobile-sort');
  if ([...mobileSort.options].map(item=>item.value).join() !== specs.map(([key])=>key).join()) {
    mobileSort.replaceChildren(...specs.map(([key, label]) => option(label, key)));
  }
  mobileSort.value = sort;
  $('mobile-direction').textContent = direction < 0 ? '降順 ↓' : '昇順 ↑';
  const headings = $('headers');
  headings.replaceChildren();
  for (const [key,label] of specs) {
    const th = element('th'); th.scope = 'col';
    if (sort === key) th.setAttribute('aria-sort', direction > 0 ? 'ascending' : 'descending');
    const button = element('button', label + (sort === key ? (direction > 0 ? ' ↑' : ' ↓') : ''));
    button.type = 'button';
    button.addEventListener('click', () => {
      direction = sort === key ? -direction : typeof rows.find(row => row[key] != null)?.[key] === 'number' ? -1 : 1;
      sort = key; page = 0; renderRows();
      $('headers').querySelectorAll('button')[specs.findIndex(([field]) => field === key)]?.focus();
    });
    th.append(button); headings.append(th);
  }
  const signalHead = element('th','シグナル'); signalHead.scope = 'col'; headings.append(signalHead);
  const selected = $('filter').value;
  const term = $('search').value.trim().normalize('NFKC').toLowerCase();
  const contrarians = new Set(stats.contrarians);
  const matching = rows.filter(row =>
    [row.code,row.name,row.market,row.sector,row.date].some(value => value?.toLowerCase().includes(term)) &&
    (selected === 'all' || (selected === 'anomalies' ? stats.anomalies.has(row) : selected === 'tick-anomalies' ? stats.anomalies.get(row)?.some(item=>item.field==='ticks') : contrarians.has(row))));
  matching.sort((a,b) => {
    if (a[sort] == null || b[sort] == null) return (a[sort] == null) - (b[sort] == null);
    return direction * (typeof a[sort] === 'number' ? a[sort] - b[sort] : String(a[sort]).localeCompare(b[sort], 'ja'));
  });
  const body = $('rows');
  body.replaceChildren();
  if (!matching.length) {
    const td = element('td', dataset ? '条件に一致するデータがありません。' : 'CSVを読み込むと、ここにデータが表示されます。', 'empty');
    td.colSpan = specs.length + 1;
    body.append(element('tr'));
    body.lastElementChild.append(td);
  }
  for (const row of matching.slice(page * pageSize, (page+1) * pageSize)) {
    const tr = element('tr');
    for (const [key,label] of specs) {
      const value = row[key];
      const text = ['value','cap'].includes(key) ? yen(value) : key === 'change' ? pct(value,true) :
        key === 'ratio' ? pct(value) : typeof value === 'number' ? num(value) : value ?? '—';
      const td = element('td', text || '—', typeof value === 'number' ? 'numeric' : '');
      td.dataset.label = label;
      td.dataset.field = key;
      if (key === 'change' && value) td.classList.add(value > 0 ? 'up' : 'down');
      tr.append(td);
    }
    const alerts = [];
    if (contrarians.has(row)) alerts.push('逆行高');
    const abnormal = stats.anomalies.get(row) || [];
    if (abnormal.length) alerts.push(...abnormal.map(item => `${item.label} Z=${two.format(item.score)}`));
    const cell = element('td', alerts.join(' ／ ') || '—');
    cell.dataset.label = 'シグナル';
    tr.append(cell);
    body.append(tr);
  }
  $('page-info').textContent = matching.length ? `${page*pageSize+1}–${Math.min((page+1)*pageSize,matching.length)} / ${matching.length} 件` : '0 件';
  $('prev').disabled = page === 0;
  $('next').disabled = (page+1)*pageSize >= matching.length;
}

function renderChart(rows, groups, history, context, privateUse) {
  const theme = getComputedStyle(document.documentElement);
  const color = token => theme.getPropertyValue(token).trim();
  const ink = color('--ink');
  const muted = color('--muted');
  const surface = color('--surface-alt');
  const accent = color('--accent');
  const grid = color('--line');
  const canvas = $('chart');
  const displayed = groups.slice(0,6);
  const height = history || !displayed.length ? 450 : 170 + displayed.length * 47;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d');
  const {width:w,height:h} = canvas;
  const title = history ? '終値の推移' : '業種別売買代金構成比';
  const font = (size, weight = 500) => `${weight} ${size}px -apple-system, "Hiragino Sans", sans-serif`;
  function label(value, x, y, size, color, weight = 500, maxWidth = w) {
    ctx.font = font(size, weight);
    ctx.fillStyle = color;
    ctx.fillText(value, x, y, maxWidth);
  }
  function rightLabel(value, x, y, size, color, weight, maxWidth) {
    ctx.textAlign = 'right';
    label(value, x, y, size, color, weight, maxWidth);
    ctx.textAlign = 'left';
  }
  function sectorLabel(value, x, y) {
    ctx.font = font(20, 600);
    const chars = [...value.slice(0, 64)];
    let hasMore = value.length > 64;
    while (chars.length && ctx.measureText(chars.join('') + (hasMore ? '…' : '')).width > 200) {
      chars.pop();
      hasMore = true;
    }
    const text = chars.join('') + (hasMore ? '…' : '');
    label(text, x, y, 20, ink, 600);
  }
  ctx.fillStyle = surface;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  ctx.fillRect(34, 28, 4, 52);
  label(title, 51, 53, 28, ink, 700);
  label(context || 'SIN Market Analyzer', 51, 77, 16, muted, 500, 900);
  const bottom = 378;
  const points = rows.filter(row => row.close !== null);
  const hasChart = history ? points.length > 0 : groups.length > 0;
  $('png').disabled = !hasChart;
  canvas.setAttribute('aria-label', hasChart && !history ?
    title + '。' + groups.slice(0,6).map(g => `${g.name} ${yen(g.value)}`).join('、') : title);
  if (!hasChart) {
    ctx.textAlign = 'center';
    label(dataset ? 'グラフに必要な値がありません' : 'CSVを読み込んで可視化', w/2, 241, 24, muted, 650, 880);
    ctx.textAlign = 'left';
  } else if (history) {
    let min = Infinity, max = -Infinity;
    for (const point of points) { min = Math.min(min, point.close); max = Math.max(max, point.close); }
    const flat = min === max;
    const x = i => 156 + (rows.length === 1 ? 390 : i / (rows.length-1) * 778);
    const y = close => flat ? 247 : bottom - 18 - (close - min) / (max - min) * 224;
    const ticks = flat ? [min] : [max, min + (max - min) / 2, min];
    for (const tick of ticks) {
      ctx.fillStyle = grid;
      ctx.fillRect(153, y(tick), 789, 1);
      rightLabel(num(tick) + '円', 137, y(tick) + 5, 16, muted, 500, 97);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    let connected = false;
    rows.forEach((row, i) => {
      if (row.close === null) { connected = false; return; }
      if (connected) ctx.lineTo(x(i), y(row.close));
      else ctx.moveTo(x(i), y(row.close));
      connected = true;
    });
    ctx.stroke();
    rows.forEach((row, i) => {
      if (row.close === null || (rows[i-1]?.close != null || rows[i+1]?.close != null)) return;
      ctx.beginPath();
      ctx.arc(x(i), y(row.close), 4, 0, Math.PI*2);
      ctx.fillStyle = accent;
      ctx.fill();
    });
    label(rows[0].date, 156, 400, 16, muted);
    if (rows.length > 1) rightLabel(rows.at(-1).date, 934, 400, 16, muted, 500, 180);
  } else {
    label('業種別  /  上位 ' + displayed.length, 44, 115, 15, muted, 700);
    rightLabel('売買代金', 836, 115, 15, muted, 700, 145);
    rightLabel('構成比', 953, 115, 15, muted, 700, 105);
    displayed.forEach((group, i) => {
      const y = 132 + i * 47;
      const width = groups[0].value ? (group.share ?? 0) * 3.84 : 0;
      sectorLabel(group.name, 44, y+23);
      ctx.fillStyle = grid;
      ctx.fillRect(266, y+7, 384, 20);
      ctx.fillStyle = accent;
      ctx.fillRect(266, y+7, width, 20);
      rightLabel(yen(group.value), 836, y+23, 18, ink, 650, 171);
      rightLabel(pct(group.share), 953, y+23, 18, ink, 650, 108);
    });
  }
  label('SIN MARKET ANALYZER  /  取込データ集計', 44, h-15, 13, muted, 700);
  if (privateUse) rightLabel('個人利用向け  /  公開・再配布不可', 953, h-15, 14, color('--warning'), 700, 395);

}

function renderSectorChart(groups, history) {
  const chart = $('mobile-chart');
  chart.hidden = history || !groups.length;
  $('chart').classList.toggle('has-sector-chart', !chart.hidden);
  chart.replaceChildren();
  for (const group of groups.slice(0,6)) {
    const row = element('div', null, 'sector-bar');
    const label = element('strong', group.name);
    const value = element('span', `${yen(group.value)} · ${pct(group.share)}`);
    const bar = document.createElement('meter');
    bar.min = 0;
    bar.max = 100;
    bar.value = group.share ?? 0;
    bar.setAttribute('aria-label', `${group.name}の売買代金構成比`);
    row.append(label, value, bar);
    chart.append(row);
  }
}

document.addEventListener('sin-theme-change', render);

$('mobile-sort').addEventListener('change', event => {sort = event.target.value; page = 0; renderRows();});
$('mobile-direction').addEventListener('click', () => {direction *= -1; page = 0; renderRows();});
$('benchmark').addEventListener('input', () => {page = 0; render();});
$('search').addEventListener('input', () => {page = 0; renderRows();});
$('filter').addEventListener('change', () => {page = 0; renderRows();});
$('prev').addEventListener('click', () => {page--; renderRows();});
$('next').addEventListener('click', () => {page++; renderRows();});
$('png').addEventListener('click', () => {
  const name = 'sin-market-chart.png';
  $('chart').toBlob(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = element('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
});
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('post').value);
    $('copy-status').textContent = '投稿用テキストをコピーしました。';
  } catch {
    $('post').focus();
    $('post').select();
    $('copy-status').textContent = 'テキストを選択しました。⌘Cでコピーできます。';
  }
});
if (new URLSearchParams(location.search).get('sample') === '1') {
  const sample = Market.inspect(`銘柄コード,銘柄名,業種,売買代金(億円),騰落率
ZZZ1,サンプル電機A,電気機器,35,1.8
ZZZ2,サンプル電機B,電気機器,25,-1.4
ZZZ3,サンプル機械C,機械,15,0.8
ZZZ4,サンプル小売D,小売業,10,-4.0
ZZZ5,サンプル通信E,情報・通信業,7,-2.1
ZZZ6,サンプル食品F,食料品,5,-0.5
ZZZ7,サンプル化学G,化学,3,-3.7`);
  setDataset({...Market.importRows(sample, sample.map, {value: 1e8}), sample: true});
  $('benchmark').value = '-3';
  render();
  notice('架空の7銘柄を表示しています。実際の市場データではありません。CSVを読み込むと、その結果に切り替わります。');
} else {
  render();
}
