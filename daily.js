'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const clock = new Intl.DateTimeFormat('ja-JP',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tokyo'});
  const fmt = new Intl.NumberFormat('ja-JP',{minimumFractionDigits:2,maximumFractionDigits:2});
  const signed = new Intl.NumberFormat('ja-JP',{signDisplay:'exceptZero',maximumFractionDigits:2});
  const daysOld = date => (Date.now()-Date.parse(date+'T00:00:00Z'))/86400000;
  const element = (tag,text) => {
    const node=document.createElement(tag);
    if (text!=null) node.textContent=text;
    return node;
  };

  const panels = [
    {key:'ecb',id:'fx',fields:['usd','jpy'], values:r=>[Number(r.jpy)/Number(r.usd),Number(r.jpy),Number(r.usd)],
      labels:['ドル円（算出値）','ユーロ円','ユーロドル'],units:['円','円','ドル'],
      decimals:[2,2,4], change:(a,b)=>((a/b-1)*100), changeUnit:'%',
      limits:[[.01,100],[1,10000]]},
    {key:'treasury',id:'rates',fields:['two','ten'],values:r=>[Number(r.two),Number(r.ten),(Number(r.ten)-Number(r.two))*100],
      labels:['2年債','10年債','10年−2年'],units:['%','%','bp'],decimals:[2,2,0],
      change:(a,b,index)=>(a-b)*(index===2?1:100),changeUnit:'bp',limits:[[0,100],[0,100]]}
  ];

  function render(panel, source) {
    if (!source || !Array.isArray(source.rows) || source.rows.length<2 || source.rows.length>45 ||
        !Number.isFinite(Date.parse(source.updatedAt))) throw Error('Invalid series');
    let previousDate='';
    for (const row of source.rows) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !Number.isFinite(Date.parse(row.date)) ||
          row.date<=previousDate || daysOld(row.date)<-1 ||
          !panel.fields.every((key,i)=>typeof row[key]==='string' && /^\d+(?:\.\d+)?$/.test(row[key]) &&
            Number(row[key])>=panel.limits[i][0] && Number(row[key])<=panel.limits[i][1])) throw Error('Invalid row');
      previousDate=row.date;
    }
    const latest=source.rows.at(-1), previous=source.rows.at(-2);
    const last=panel.values(latest), prior=panel.values(previous);
    const value=(n,i)=>panel.decimals[i]===2?fmt.format(n):n.toFixed(panel.decimals[i]);
    const prefix=panel.id;
    $(prefix+'-date').textContent=`観測日 ${latest.date} ｜ 前回 ${previous.date} ｜ データ確認 ${clock.format(new Date(source.updatedAt))} JST`;
    if (daysOld(latest.date)>4) $(prefix+'-date').textContent+=' ｜ 前回確認値を表示中';
    $(prefix+'-metrics').replaceChildren(...panel.labels.map((label,i)=>{
      const article=element('article'), diff=panel.change(last[i],prior[i],i);
      article.append(element('h3',label),element('strong',value(last[i],i)+panel.units[i]),
        element('p','前回比 '+signed.format(Math.round(diff*100)/100)+panel.changeUnit));
      return article;
    }));
    $(prefix+'-table').replaceChildren(...source.rows.slice(-20).reverse().map(row=>{
      const tr=element('tr'), heading=element('th',row.date);
      heading.scope='row';
      tr.append(heading,...panel.values(row).map((n,i)=>element('td',value(n,i))));
      return tr;
    }));
    $(prefix+'-panel').hidden=false;
  }

  fetch('data/daily-market.json',{cache:'no-cache'})
    .then(response=>{if(!response.ok) throw Error('Unavailable'); return response.json();})
    .then(data=>{
      if (data.schema!==1) throw Error('Invalid snapshot');
      let count=0;
      for (const panel of panels) {
        try { render(panel,data[panel.key]); count++; } catch { /* Keep the other verified series visible. */ }
      }
      $('daily-status').textContent=count===2?'提供元ごとの観測日を表示しています。':'一部の公表データを確認できませんでした。';
      $('daily-status').dataset.state=count===2?'waiting':'stale';
    })
    .catch(()=>{
      $('daily-status').dataset.state='stale';
      $('daily-status').textContent='日次データを読み込めませんでした。週報とCSV分析は引き続き利用できます。';
    });
})();
