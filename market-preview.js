'use strict';

const markets = [
  ['japan', '日本株', [
    ['日経平均', 'INDEX:NKY', '鮮度未確認', 'https://indexes.nikkei.co.jp/nkave/'],
    ['TOPIX', 'TSE:TOPIX', '外部埋め込み非対応', 'https://www.jpx.co.jp/markets/indices/realvalues/'],
    ['東証グロース市場250指数', 'TSE:MOS', '外部埋め込み非対応', 'https://www.jpx.co.jp/markets/indices/realvalues/'],
  ]],
  ['us', '米国株', [
    ['S&P 500', 'SP:SPX', '外部埋め込み非対応'],
    ['NASDAQ-100', 'NASDAQ:NDX', '外部埋め込み非対応'],
    ['ダウ平均', 'DJ:DJI', '外部埋め込み非対応'],
    ['米国500 CFD（参考）', 'FOREXCOM:SPXUSD', 'リアルタイムCFD（FOREX.com）'],
    ['米国100 CFD（参考）', 'FOREXCOM:NSXUSD', 'リアルタイムCFD（FOREX.com）'],
    ['米国30 CFD（参考）', 'FOREXCOM:DJI', 'リアルタイムCFD（FOREX.com）'],
  ]],
  ['fx', '為替', [
    ['ドル円', 'OANDA:USDJPY', 'リアルタイム（OANDA）'],
    ['ドル円・ECB参考値', null, '日次参考値', 'daily.html#fx-panel'],
  ]],
  ['rates', '長期金利', [
    ['日本国債10年利回り', 'TVC:JP10Y', '外部埋め込み非対応', 'https://www.mof.go.jp/jgbs/reference/interest_rate/index.htm'],
    ['米国債10年利回り', 'TVC:US10Y', '外部埋め込み非対応', 'daily.html#rates-panel'],
    ['米国債・米財務省公表値', null, '日次', 'daily.html#rates-panel'],
  ]],
];

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function widget(name, symbol, source) {
  const container = element('div', '', 'tradingview-widget-container');
  const display = element('div', '', 'tradingview-widget-container__widget');
  const attribution = element('div', '', 'tradingview-widget-copyright');
  const link = element('a');
  link.href = source;
  link.target = '_blank';
  link.rel = 'noopener nofollow';
  link.append(element('span', name, 'blue-text'));
  attribution.append(link, element('span', ' by TradingView', 'trademark'));
  const loader = element('script');
  loader.src = 'https://s3.tradingview.com/external-embedding/embed-widget-symbol-info.js';
  loader.async = true;
  loader.textContent = JSON.stringify({symbol, colorTheme: 'light', isTransparent: false, locale: 'ja', width: '100%'});
  loader.addEventListener('error', () => {
    display.replaceChildren(element('p', 'ウィジェットを読み込めません。上のリンクから確認できます。'));
  });
  container.append(display, attribution, loader);
  return container;
}

function card([name, symbol, freshness, official]) {
  const article = element('article', '', 'watch-card');
  const status = element('p', freshness, 'watch-status');
  if (freshness.startsWith('リアルタイム')) status.dataset.live = '';
  article.append(element('h3', name), status);
  const source = symbol && 'https://jp.tradingview.com/symbols/' + symbol.replace(':', '-') + '/';
  if (symbol && freshness !== '外部埋め込み非対応') {
    const button = element('button', '表示');
    button.type = 'button';
    button.setAttribute('aria-label', name + 'のウィジェットを表示');
    button.setAttribute('aria-expanded', 'false');
    const panel = element('div');
    panel.id = 'quote-' + symbol.replace(':', '-');
    panel.hidden = true;
    button.setAttribute('aria-controls', panel.id);
    button.addEventListener('click', () => {
      const show = panel.hidden;
      panel.hidden = !show;
      panel.replaceChildren(...(show ? [widget(name, symbol, source)] : []));
      button.textContent = show ? '閉じる' : '表示';
      button.setAttribute('aria-label', name + 'のウィジェットを' + (show ? '閉じる' : '表示'));
      button.setAttribute('aria-expanded', String(show));
    });
    article.append(button, panel);
  }
  if (source) {
    const link = element('a', 'TradingView');
    link.href = source;
    article.append(link);
  }
  if (official) {
    const link = element('a', official.startsWith('daily.html') ? '日次公表値' : '公式データ');
    link.href = official;
    article.append(link);
  }
  return article;
}

const sections = document.querySelector('#market-sections');
for (const [id, title, symbols] of markets) {
  const section = element('section', '', 'panel');
  section.id = id;
  const heading = element('h2', title);
  heading.id = id + '-heading';
  section.setAttribute('aria-labelledby', heading.id);
  const list = element('div', '', 'watch-list');
  list.append(...symbols.map(card));
  section.append(heading, list);
  sections.append(section);
}
