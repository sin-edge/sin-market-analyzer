'use strict';

const Market = (() => {
  const clean = value => String(value ?? '').normalize('NFKC').trim();
  const key = value => clean(value).replace(/\s/g, '').toLowerCase();

  function decode(bytes) {
    try {
      return new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    } catch {
      return new TextDecoder('shift_jis', {fatal: true}).decode(bytes);
    }
  }

  function parse(csv, lineNumbers = []) {
    const rows = [];
    let row = [], field = '', quoted = false, closed = false;
    let line = 1, rowStart = 1;
    function finishRow() {
      finishField();
      if (row.some(Boolean)) {
        rows.push(row);
        lineNumbers.push(rowStart);
      }
      row = [];
    }
    function finishField() {
      row.push(field.trim());
      field = '';
      closed = false;
    }
    for (let i = 0; i < csv.length; i++) {
      const c = csv[i];
      if (quoted) {
        if (c === '"' && csv[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') { quoted = false; closed = true; }
        else {
          field += c;
          if (c === '\n' || (c === '\r' && csv[i + 1] !== '\n')) line++;
        }
      } else if (c === ',') {
        finishField();
      } else if (c === '\n' || c === '\r') {
        finishRow();
        if (c === '\r' && csv[i + 1] === '\n') i++;
        rowStart = ++line;
      } else if (c === '"' && !closed && !field.trim()) {
        field = '';
        quoted = true;
      } else if ((closed && !/\s/.test(c)) || c === '"') {
        throw Error('CSVの引用符を確認してください。');
      } else if (!closed) field += c;
    }
    if (quoted) throw Error('CSVの引用符が閉じていません。');
    finishRow();
    return rows;
  }

  const columns = {
    code: ['銘柄コード', 'コード', 'code', 'symbol', '銘柄'],
    name: ['銘柄名', '名称', 'name'],
    market: ['市場', '市場区分', 'market'],
    sector: ['業種', '業種名', '33業種', 'sector'],
    value: ['売買代金', 'turnover'],
    change: ['前日比(%)', '前日比率(%)', '前日比率', '騰落率', '騰落率(%)', 'change_pct'],
    volume: ['出来高', 'volume'],
    ticks: ['ティック回数', 'ティック回数(回)', 'tick_count', 'ticks'],
    cap: ['時価総額', 'market_cap'],
    date: ['日付', '年月日', 'date'],
    close: ['終値', 'close'],
    open: ['始値', 'open'],
    high: ['高値', 'high'],
    low: ['安値', 'low']
  };

  function auto(headers) {
    return Object.fromEntries(Object.entries(columns).map(([field, aliases]) => [
      field, headers.findIndex(h => aliases.some(alias => key(h) === key(alias)
        || (['value', 'cap', 'volume'].includes(field) && key(h).replace(/\((?:円|千円|百万円|億円|株)\)$/, '') === key(alias))))
    ]));
  }

  function inspect(csv) {
    const lines = [];
    const rows = parse(csv, lines);
    const index = rows.findIndex(row => {
      const map = auto(row);
      return (map.date >= 0 && map.close >= 0) || (map.code >= 0 && ['value','change','volume','ticks','cap','sector'].some(f => map[f] >= 0));
    });
    const headerIndex = Math.max(0, index);
    const headers = rows[headerIndex];
    if (rows.length > 25001) throw Error('1ファイルの上限は25,000行です。');
    if (!headers || rows.length <= headerIndex + 1) throw Error('ヘッダーと1件以上のデータが必要です。');
    const map = auto(headers);
    const body = rows.slice(headerIndex + 1);
    if (body.some(row => row.length !== headers.length)) throw Error('ヘッダーと列数が異なる行があります。CSVを確認してください。');
    const code = map.code;
    const sbi = code > 0 && key(headers[code - 1]) === '順位' &&
      headers.slice(code, code + 3).map(key).join('/') === '銘柄/銘柄/銘柄' &&
      key(headers[map.value]) === '売買代金(千円)' &&
      key(headers[map.cap]) === '時価総額(億円)' && key(headers[map.sector]) === '33業種';
    if (sbi) {
      map.name = code + 1;
      map.market = code + 2;
    }
    return {headers, map, body, sbi, lines:lines.slice(headerIndex + 1), history: map.date >= 0 && map.close >= 0 && map.code < 0};
  }

  function number(value) {
    const s = clean(value).replace(/^([▲△▼])/u, sign => sign === '△' ? '+' : '-').replace(/−/g, '-').replace(/\s*%$/, '');
    if (!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s)) return null;
    const result = Number(s.replace(/,/g, ''));
    return Number.isFinite(result) && Math.abs(result) <= Number.MAX_SAFE_INTEGER ? result : null;
  }

  function scaledInteger(value, factor) {
    const input = clean(value).replace(/−/g, '-');
    if (input.length > 32 || !/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(input)) return null;
    const [whole, fraction = ''] = input.replace(/^[+-]/, '').replace(/,/g, '').split('.');
    const divisor = 10n ** BigInt(fraction.length);
    const scaled = BigInt(whole + fraction) * BigInt(factor);
    if (scaled % divisor !== 0n || scaled / divisor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    return (input.startsWith('-') ? -1 : 1) * Number(scaled / divisor);
  }

  function instrumentKey(row) {
    return JSON.stringify([row.market || '',row.code]);
  }

  function moneyUnit(header) {
    const suffix = key(header).match(/\((円|千円|百万円|億円)\)$/);
    return suffix ? {円: 1, 千円: 1e3, 百万円: 1e6, 億円: 1e8}[suffix[1]] : null;
  }

  function dateKey(value) {
    const match = clean(value).match(/^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})$/);
    if (!match) return null;
    const result = [match[1], match[2].padStart(2, '0'), match[3].padStart(2, '0')].join('-');
    const date = new Date(result + 'T00:00:00Z');
    return Number.isFinite(+date) && date.toISOString().slice(0,10) === result ? result : null;
  }

  function filenameDate(name) {
    const matches = [...clean(name).matchAll(/(?<!\d)(20\d{2})[-_./]?(\d{2})[-_./]?(\d{2})(?!\d)/g)];
    const dates = [...new Set(matches.map(([, y, m, d]) => dateKey(`${y}-${m}-${d}`)).filter(Boolean))];
    return dates.length === 1 ? dates[0] : '';
  }

  const blank = value => /^(?:[-–—―−]+|n\/a)?$/i.test(clean(value));

  function importRows(source, map, options) {
    const required = options.history ? ['date', 'close'] : ['code'];
    if (required.some(f => !(map[f] >= 0))) throw Error('必須列を選択してください。');
    const selected = Object.values(map).filter(index => index >= 0);
    if (new Set(selected).size !== selected.length) throw Error('同じ列を複数の項目には割り当てられません。');
    for (const field of ['value', 'cap']) {
      if (map[field] >= 0 && !options[field]) throw Error('売買代金と時価総額の単位を確認してください。');
    }
    const rankColumn = source.headers.findIndex(header => key(header) === '順位');
    const rows = [];
    const seen = new Set();
    const issues = [];
    let skipped = 0;
    for (const [index, row] of source.body.entries()) {
      const get = field => clean(row[map[field]]);
      const combined = get('code').match(/^([0-9A-Z]{4})(?:[\s:：]+(.+))?$/i);
      const code = options.history ? clean(options.code).toUpperCase() : combined?.[1].toUpperCase();
      const date = options.history || map.date >= 0 ? dateKey(get('date')) : options.date || null;
      if (!/^[0-9A-Z]{4}$/.test(code || '') || ((options.history || map.date >= 0) && !date)) {
        skipped++;
        continue;
      }
      const id = options.history ? date : instrumentKey({code,market:get('market')});
      if (seen.has(id)) throw Error(`同じ市場に重複データがあります（${options.history ? date : code}）。市場・対象期間を揃えてください。`);
      seen.add(id);
      const sector = get('sector');
      const rank = scaledInteger(row[rankColumn],1);
      const entry = {code, date, rank, name: get('name') || combined?.[2] || code,
        market: get('market'), sector: blank(sector) ? '業種不明' : sector};
      for (const field of ['value', 'cap', 'change', 'volume', 'ticks', 'close', 'open', 'high', 'low']) {
        const amount = ['value','cap','volume','ticks'].includes(field)
          ? scaledInteger(get(field),options[field] || 1) : number(get(field));
        entry[field] = amount !== null && Number.isFinite(amount) && (field === 'change' || amount >= 0) ? amount : null;
        if (map[field] >= 0 && entry[field] === null) {
          const raw = row[map[field]];
          issues.push({row: source.lines[index], code, market: entry.market, field,
            column: source.headers[map[field]], raw, kind: blank(raw) ? 'missing' : 'invalid'});
        }
      }
      entry.ratio = entry.value !== null && entry.cap > 0 ? 100 * (entry.value / entry.cap) : null;
      rows.push(entry);
    }
    if (!rows.length) throw Error('有効な行がありません。銘柄コード、日付、割り当てを確認してください。');
    if (!options.history && new Set(rows.map(row => row.date)).size > 1) throw Error('市場一覧は同一日付のデータを指定してください。');
    if (options.history) {
      rows.sort((a,b) => a.date.localeCompare(b.date));
      rows.forEach((row, i) => {
        const previous = rows[i - 1]?.close;
        row.change = previous > 0 && row.close !== null ? (row.close / previous - 1) * 100 : null;
      });
    }
    return {rows, skipped, issues, missing: issues.length};
  }

  function observations(files) {
    const groups = new Map();
    for (const [index, file] of files.entries()) {
      const date = file.rows[0].date;
      const time = file.time || '';
      const id = date && time ? `${date}T${time}` : `unconfirmed-${index}`;
      if (!groups.has(id)) groups.set(id, {id, date, time, files:[], issues:[], skipped:0});
      const group = groups.get(id);
      group.files.push(file);
      group.skipped += file.skipped;
      group.issues.push(...file.issues.map(issue => ({...issue, file: file.name})));
    }
    const compareFields = ['name','market','sector','value','change','volume','cap'];
    return [...groups.values()].map(group => {
      const unique = new Map(), sourceStats = [], conflicts = new Set();
      let duplicates = 0;
      for (const file of group.files) {
        let added = 0;
        for (const row of file.rows) {
          const id = instrumentKey(row);
          const first = unique.get(id);
          if (!first) {
            unique.set(id, row);
            added++;
          } else {
            duplicates++;
            const hasDifferentTicks = first.ticks != null && row.ticks != null && first.ticks !== row.ticks;
            if (hasDifferentTicks || compareFields.some(field => first[field] !== row[field])) {
              conflicts.add([row.market,row.code].filter(Boolean).join(' '));
            }
            if (first.ticks == null && row.ticks != null) unique.set(id, {...first,ticks:row.ticks});
          }
        }
        sourceStats.push({name:file.name, count:file.rows.length, added, duplicates:file.rows.length - added});
      }
      return {...group, rows:[...unique.values()], duplicates, conflicts:[...conflicts], sourceStats};
    }).sort((a,b) => (b.date || '').localeCompare(a.date || '') || b.time.localeCompare(a.time));
  }

  function median(values) {
    const ordered = [...values].sort((a,b) => a-b);
    const middle = Math.floor(ordered.length / 2);
    return ordered.length % 2 ? ordered[middle] : (ordered[middle-1] + ordered[middle]) / 2;
  }

  function rankingType(name, rows) {
    if (!rows.length || !rows.every((row, i) => row.rank === i + 1)) return null;
    const filename = key(name);
    if (filename.includes('ランキング') && filename.includes('ティック回数') &&
        rows.every((row, i) => row.ticks != null && (!i || rows[i-1].ticks >= row.ticks))) {
      return 'ticks';
    }
    if (filename.includes('ランキング') && filename.includes('売買代金上位') &&
        rows.every((row, i) => row.value != null && (!i || rows[i-1].value >= row.value))) {
      return 'value';
    }
    return null;
  }

  function pairedRank(rows, field) {
    const pairs = rows.filter(row => Number.isFinite(row.ticks) && Number.isFinite(row[field]));
    const count = pairs.length;
    if (count < 5) return {count, correlation:null};
    function ranks(key) {
      const ordered = pairs.map((row, index) => ({value:row[key],index})).sort((a,b) => a.value-b.value);
      const result = Array(count);
      for (let start=0; start<count;) {
        let end=start+1;
        while (end<count && ordered[end].value===ordered[start].value) end++;
        for (let i=start;i<end;i++) result[ordered[i].index]=(start+end-1)/2;
        start=end;
      }
      return result;
    }
    const ticks = ranks('ticks'), other = ranks(field), center=(count-1)/2;
    let covariance=0, tickSquares=0, otherSquares=0;
    ticks.forEach((rank,i)=>{
      const x=rank-center, y=other[i]-center;
      covariance+=x*y; tickSquares+=x*x; otherSquares+=y*y;
    });
    return {count, correlation:tickSquares && otherSquares ? covariance/Math.sqrt(tickSquares*otherSquares) : null};
  }

  function analyze(rows, benchmark) {
    const sectors = new Map();
    let exact = 0n, covered = 0;
    for (const row of rows) {
      if (row.value === null) continue;
      covered++;
      const amount = BigInt(row.value);
      exact += amount;
      sectors.set(row.sector, (sectors.get(row.sector) ?? 0n) + amount);
    }
    const overflow = exact > BigInt(Number.MAX_SAFE_INTEGER);
    const total = overflow || !covered ? null : Number(exact);
    const groups = overflow ? [] : [...sectors].map(([name, value]) => ({
      name, value:Number(value), share:total ? 100 * Number(value) / total : null
    })).sort((a,b) => b.value - a.value);
    const anomalies = new Map(), criteria = [];
    for (const [field,label] of [['change','騰落率'], ['value','売買代金'], ['volume','出来高'], ['ticks','ティック回数'], ['ratio','時価総額比売買代金']]) {
      const values = rows.map(row => row[field]).filter(Number.isFinite);
      const center = values.length ? median(values) : null;
      const mad = values.length ? median(values.map(value => Math.abs(value - center))) : null;
      const evaluated = values.length >= 5 && mad > 0;
      criteria.push({field, label, count:values.length, center, mad, evaluated});
      if (!evaluated) continue;
      for (const row of rows) {
        if (!Number.isFinite(row[field])) continue;
        const score = 0.67448975 * (row[field] - center) / mad;
        if (Math.abs(score) >= 3.5) {
          if (!anomalies.has(row)) anomalies.set(row, []);
          anomalies.get(row).push({field, label, score, center, mad});
        }
      }
    }
    const contrarians = againstMarket(rows, benchmark);
    const tickCount = rows.filter(row => Number.isFinite(row.ticks)).length;
    const comparisons = tickCount ? ['value','volume','ratio'].map(field=>({field,...pairedRank(rows,field)})) : [];
    return {groups, total, overflow, covered, anomalies, criteria, contrarians, tickCount, comparisons};
  }

  function againstMarket(rows, benchmark) {
    return benchmark < 0
      ? rows.filter(row => row.change > 0).sort((a,b) => b.change-a.change) : [];
  }

  return {rankingType, againstMarket, decode, parse, inspect, importRows, analyze, moneyUnit, number, filenameDate, observations};
})();

if (typeof module !== 'undefined') module.exports = Market;
