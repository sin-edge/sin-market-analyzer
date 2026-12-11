'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Flows = require('../flows.js');
const Market = require('../market.js');
const snapshot = require('../data/weekly-flows.json');

test('official snapshot: endpoint values, independent cross-check and rolling metrics', () => {
  const {rows} = Flows.validate(snapshot);
  const actual = Flows.summary(rows);
  assert.deepEqual(actual.latest,rows.at(-1));
  assert.ok(Math.abs(actual.latest.acquisition-actual.latest.disposition-actual.latest.net)<=1);
  assert.ok(actual.count<=52);
  const next = {nextPublicationAt:'2026-12-17T08:50:00+09:00'};
  assert.equal(Flows.freshness(next,Date.parse(next.nextPublicationAt)-1),'waiting');
  assert.equal(Flows.freshness(next,Date.parse(next.nextPublicationAt)),'pending');
  assert.equal(Flows.freshness(next,Date.parse(next.nextPublicationAt)+86400000),'stale');
});

test('missing week is a gap and blocks consecutive calculations', () => {
  const rows = snapshot.rows.filter((_,i)=>i!==snapshot.rows.length-2);
  assert.equal(Flows.windowFor(rows,13).at(-2).net,null);
  assert.equal(Flows.summary(rows).delta,null);
  assert.equal(Flows.summary(rows).sum,null);
  assert.throws(()=>Flows.validate({...snapshot,rows:[...rows,rows.at(-1)]}));
});

test('observations distinguish exchange and PTS, and deduplicate within a venue', () => {
  const csv = '銘柄コード,市場,売買代金(円)\n1234,東P,11\n1234,PTS,25';
  const source = Market.inspect(csv);
  const imported = Market.importRows(source,source.map,{date:'2026-12-11',value:1});
  const groups = Market.observations([{...imported,name:'a'},{...imported,name:'b'}]);
  assert.equal(groups[0].rows.length,2);
  assert.equal(groups[0].duplicates,2);
  assert.equal(Market.analyze(groups[0].rows,null).total,36);
});

test('numeric parser preserves integer yen and rejects unsafe values', () => {
  const source = Market.inspect('銘柄コード,売買代金(億円)\n1234,0.00000001\n2345,0.000000001\n4567,90071992.54740993');
  const results = Market.importRows(source,source.map,{value:1e8});
  assert.deepEqual(results.rows.map(row=>row.value),[1,null,null]);
  assert.equal(results.missing,2);
  assert.equal(Market.number('9007199254740993'),null);
  const unsafe = [{...results.rows[0],value:Number.MAX_SAFE_INTEGER},results.rows[0]];
  assert.equal(Market.analyze(unsafe,null).total,null);
  assert.equal(Market.analyze(unsafe,null).overflow,true);
});

test('symmetric chart ticks cover observed values and distinguish missing from zero', () => {
  assert.equal(Flows.axisLimit([{net:1234},{net:-2608},{net:null}]),5000);
  assert.equal(Flows.axisLimit([{net:1000},{net:-2000}]),2000);
  assert.equal(Flows.axisLimit([{net:null},{net:0}]),1);
});

test('flow streak ends at a missing week and weekly comparisons keep their signs', () => {
  const sample = Flows.windowFor(snapshot.rows,5).map(row=>({...row,net:-1}));
  assert.equal(Flows.summary(sample).streak,5);
  const shortened = sample.filter((_,i)=>i!==3);
  assert.equal(Flows.summary(shortened).streak,1);
  assert.equal(Flows.summary(shortened).previous.net,null);
  sample.at(-1).net=2;
  assert.equal(Flows.summary(sample).delta,3);
  assert.equal(Flows.summary(sample).sum,-1);
});

test('last verified selection rejects an older release or revision', () => {
  const newer = {...snapshot,updatedAt:'2026-12-12T10:00:00+09:00'};
  const older = {...snapshot,rows:snapshot.rows.slice(0,-1),updatedAt:'2026-12-13T10:00:00+09:00'};
  assert.equal(Flows.latestVerified(snapshot,newer),newer);
  assert.equal(Flows.latestVerified(older,newer),newer);
  assert.equal(Flows.latestVerified(null,snapshot),snapshot);
});

test('tick rankings map units, detect an outlier and compare paired ranks with ties', () => {
  const input = Market.inspect('コード,ティック回数(回),売買代金(千円),出来高,時価総額(億円)\n1111,100,20,1,5\n2222,6,5,2,5\n3333,5,4,2,5\n4444,4,3,3,5\n5555,3,2,3,5\n6666,2,1,4,5\n7777,--,1,4,5');
  const result = Market.importRows(input,input.map,{value:1000,cap:1e8});
  assert.equal(input.map.ticks,1);
  assert.equal(result.rows[0].ticks,100);
  assert.equal(result.issues[0].field,'ticks');
  assert.equal(Market.rankingType('ランキング_ティック回数20261211.csv',result.rows.slice(0,6)),'ticks');
  assert.equal(Market.rankingType('ランキング_ティック回数20261211.csv',result.rows),null);
  const stats = Market.analyze(result.rows,null);
  assert.equal(stats.tickCount,6);
  assert.ok(stats.anomalies.get(result.rows[0]).some(item=>item.field==='ticks'));
  assert.deepEqual(stats.comparisons.map(item=>item.count),[6,6,6]);
  assert.equal(stats.comparisons[0].correlation,1);
  assert.ok(stats.comparisons[1].correlation < -.9);
  assert.equal(stats.comparisons[2].correlation,1);
});
