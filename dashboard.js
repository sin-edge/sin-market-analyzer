'use strict';

const $ = id => document.getElementById(id);
const integer = new Intl.NumberFormat('ja-JP');
const signed = new Intl.NumberFormat('ja-JP',{signDisplay:'exceptZero'});
const calendar = new Intl.DateTimeFormat('ja-JP',{dateStyle:'short',timeZone:'Asia/Tokyo'});
const clock = new Intl.DateTimeFormat('ja-JP',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tokyo'});
const timestamp = value => clock.format(new Date(value)) + ' JST';
const formatDate = value => calendar.format(new Date(value + 'T00:00:00Z'));
const span = row => `${formatDate(row.start)} ～ ${formatDate(row.end)}`;
const amount = (value, useSign=false) => value===null ? '—' : (useSign?signed:integer).format(value)+'億円';
const direction = value => value>0 ? '取得超' : value<0 ? '処分超' : '均衡';
const element = (tag,text) => {
  const node=document.createElement(tag);
  if (text!=null) node.textContent=text;
  return node;
};
let snapshot, visible, weeks=13;

function selectWeek(index) {
  const row=visible[index];
  if (!row) return;
  $('week').value=String(index);
  for (const [i,bar] of [...$('chart').children].entries()) bar.classList.toggle('selected-bar',i===index);
  $('selection').textContent=row.net===null ? `${span(row)} ｜ 公表値なし` :
    `${span(row)} ｜ ${direction(row.net)} ${amount(row.net,true)} · 取得 ${amount(row.acquisition)} · 処分 ${amount(row.disposition)}`;
}

function renderChart() {
  visible=Flows.windowFor(snapshot.rows,weeks);
  const extent=Flows.axisLimit(visible);
  $('axis-max').textContent=signed.format(extent);
  $('axis-min').textContent=signed.format(-extent);
  const chart=$('chart'), select=$('week'), table=$('table');
  chart.replaceChildren(); select.replaceChildren(); table.replaceChildren();
  for (const [index,row] of visible.entries()) {
    const slot=element('div');
    slot.dataset.index=index;
    slot.className='slot';
    const bar=element('span');
    const side=row.net===null ? 'missing' : row.net===0 ? 'zero' : row.net>0 ? 'positive' : 'negative';
    bar.className='bar '+side;
    bar.style.setProperty('--bar-height',`${Math.abs(row.net ?? 0)/extent*49}%`);
    slot.append(bar);
    chart.append(slot);

    const option=element('option',`${formatDate(row.end)}週 · ${row.net===null ? '公表値なし' : amount(row.net,true)}`);
    option.value=index;
    select.append(option);

    const tr=element('tr'), heading=element('th',formatDate(row.end));
    heading.scope='row';
    tr.append(heading);
    for (const field of ['acquisition','disposition','net']) {
      const value=row[field] ?? null;
      tr.append(element('td',value===null?'—':(field==='net'?signed:integer).format(value)));
    }
    table.prepend(tr);
  }
  $('chart-from').textContent=formatDate(visible[0].end);
  $('chart-to').textContent=formatDate(visible.at(-1).end);
  selectWeek(visible.length-1);
}

function render() {
  const stats=Flows.summary(snapshot.rows), latest=stats.latest;
  $('period').textContent='対象週 '+span(latest);
  $('published').textContent='公表 '+timestamp(snapshot.publishedAt);
  $('net-label').textContent='最新週 · '+direction(latest.net);
  $('net').textContent=amount(latest.net,true);
  $('net').dataset.direction=latest.net<0?'down':latest.net>0?'up':'neutral';
  $('net-note').textContent=`取得 ${amount(latest.acquisition)} ／ 処分 ${amount(latest.disposition)}`;
  $('delta').textContent=amount(stats.delta,true);
  $('sum').textContent=amount(stats.sum,true);
  $('sum-note').textContent=stats.sum===null ? '連続4週の公表値が必要' : direction(stats.sum);
  $('comparison').textContent=stats.z===null ? '有効週数またはMADが不足しているため評価を保留しました。' :
    `${Math.abs(stats.z)>=3.5 ? '過去範囲から大きく離れています。' : '今回の値は異常値の基準に達していません。'} 修正Z ${stats.z.toFixed(2)}`;
  $('method').textContent=`比較期間 ${formatDate(stats.basisStart)} ～ ${formatDate(stats.basisEnd)}。有効 ${stats.count}/52週、中央値 ${amount(stats.center,true)}、MAD ${amount(stats.mad)}。修正Zは 0.67448975 ×（公表ネット − 中央値）÷ MAD。|Z| ≥ 3.5を検出し、26週未満またはMADが0の場合は評価しません。`;
  $('updated').textContent='データ確認 '+timestamp(snapshot.updatedAt);
  $('next').textContent=snapshot.nextPublicationAt ? '次回公表予定 '+timestamp(snapshot.nextPublicationAt) : '次回公表予定を未確認';
  $('revision-status').textContent='記録開始 '+timestamp(snapshot.revisionTrackingSince)+
    (snapshot.revisions.length?'。取得・処分・ネットの順に表示します。':'。記録開始後に検出した改訂はありません。');
  $('revisions').replaceChildren(...[...snapshot.revisions].reverse().map(item=>
    element('li',`${formatDate(item.start)}の週 · ${timestamp(item.detectedAt)}に検出。旧 ${amount(item.before.acquisition)}／${amount(item.before.disposition)}／${amount(item.before.net,true)} → 新 ${amount(item.after.acquisition)}／${amount(item.after.disposition)}／${amount(item.after.net,true)}`)));
  const state=Flows.freshness(snapshot);
  $('status').dataset.state=state;
  $('status').textContent={
    waiting:'公式統計を掲載中 · 次の対象週は公表待ち',
    pending:'次回の公表予定時刻を過ぎました · 現在は前回確認値',
    stale:'更新遅延 · 最終確認時点の公表値を表示しています',
    unknown:'次回公表予定は未確認 · 最終確認時点の公表値を表示しています'
  }[state];
  renderChart();
  $('report').hidden=false;
}

for (const button of document.querySelectorAll('[data-weeks]')) {
  button.addEventListener('click',()=>{
    weeks=Number(button.dataset.weeks);
    for (const sibling of document.querySelectorAll('[data-weeks]')) {
      sibling.setAttribute('aria-pressed',String(sibling===button));
    }
    renderChart();
  });
}
$('week').addEventListener('change',event=>selectWeek(Number(event.target.value)));
$('chart').addEventListener('click',event=>{
  const slot=event.target.closest('.slot');
  if (slot) selectWeek(Number(slot.dataset.index));
});

fetch('data/weekly-flows.json',{cache:'no-cache'})
  .then(response=>{
    if (!response.ok) throw Error('Snapshot unavailable');
    return response.json();
  })
  .then(data=>{snapshot=Flows.validate(data); render();})
  .catch(()=>{
    $('status').dataset.state='stale';
    $('status').textContent=location.protocol==='file:' ?
      '週報はローカルHTTPサーバーから開いてください。CSV分析は右上から利用できます。' :
      '公表値を読み込めませんでした。下の「公式統計」から最新の公表内容を確認できます。';
  });
