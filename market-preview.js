'use strict';

const mount = document.querySelector('#live-widget');
function renderQuotes() {
  const container = document.createElement('div');
  container.className = 'tradingview-widget-container';

  const frameHost = document.createElement('div');
  frameHost.className = 'tradingview-widget-container__widget';

  const attribution = document.createElement('div');
  attribution.className = 'tradingview-widget-copyright';
  const link = document.createElement('a');
  link.href = 'https://www.tradingview.com/markets/';
  link.target = '_blank';
  link.rel = 'noopener nofollow';
  const label = document.createElement('span');
  label.className = 'blue-text';
  label.textContent = 'World markets';
  link.append(label);
  const credit = document.createElement('span');
  credit.className = 'trademark';
  credit.textContent = ' by TradingView';
  attribution.append(link, credit);

  const loader = document.createElement('script');
  loader.src = 'https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js';
  loader.async = true;
  loader.textContent = JSON.stringify({
    colorTheme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
    isTransparent: false,
    locale: 'ja',
    width: '100%',
    // Leave room below the last quote for TradingView’s branding.
    height: '380',
    showChart: false,
    showSymbolLogo: false,
    tabs: [{
      title: '相場',
      symbols: [
        {s: 'OANDA:USDJPY', d: 'ドル円'},
        {s: 'FOREXCOM:JP225', d: '日本225 CFD'},
        {s: 'FOREXCOM:SPXUSD', d: '米国500 CFD'},
        {s: 'FOREXCOM:NSXUSD', d: '米国100 CFD'},
        {s: 'FOREXCOM:DJI', d: '米国30 CFD'},
      ],
    }],
  });
  loader.addEventListener('error', () => {
    frameHost.textContent = '相場一覧を読み込めません。下のTradingViewリンクから確認できます。';
  });
  container.append(frameHost, attribution, loader);
  mount.replaceChildren(container);
}

renderQuotes();
document.addEventListener('sin-theme-change', renderQuotes);
