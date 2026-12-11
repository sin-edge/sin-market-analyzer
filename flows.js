'use strict';

const Flows = (() => {
  const day = 86400000;
  const date = value => Date.parse(value + 'T00:00:00Z');
  const key = value => new Date(value).toISOString().slice(0,10);
  const amounts = ['acquisition','disposition','net'];

  function validate(snapshot) {
    if (snapshot?.schema !== 1 || snapshot.sourceId !== 'mof-its-weekly-inward-equity' ||
        snapshot.unit !== 'JPY_100M' || !Array.isArray(snapshot.rows) || !snapshot.rows.length ||
        snapshot.rows.length > 104 || !Array.isArray(snapshot.revisions)) throw Error('データ形式を確認できません。');
    let previous = -Infinity;
    for (const row of snapshot.rows) {
      const start = date(row.start), end = date(row.end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || key(start) !== row.start ||
          key(end) !== row.end || new Date(start).getUTCDay() !== 0 ||
          start <= previous || end - start !== 6*day ||
          !amounts.every(field => Number.isSafeInteger(row[field]) && Math.abs(row[field]) <= 1e9) ||
          Math.min(row.acquisition,row.disposition) < 0 || Math.abs(row.acquisition-row.disposition-row.net)>1) {
        throw Error('観測日または金額を確認できません。');
      }
      previous = start;
    }
    const times = ['publishedAt','updatedAt','revisionTrackingSince'];
    if (times.some(field => !Number.isFinite(Date.parse(snapshot[field]))) ||
        Date.parse(snapshot.updatedAt) < Date.parse(snapshot.publishedAt) ||
        (snapshot.nextPublicationAt != null && !(Date.parse(snapshot.nextPublicationAt) > Date.parse(snapshot.publishedAt)))) {
      throw Error('公表日時を確認できません。');
    }
    for (const revision of snapshot.revisions) {
      if (!snapshot.rows.some(row => row.start === revision.start) ||
          !Number.isFinite(Date.parse(revision.detectedAt)) ||
          !amounts.every(field => Number.isSafeInteger(revision.before?.[field]) && Number.isSafeInteger(revision.after?.[field]))) {
        throw Error('改訂履歴を確認できません。');
      }
    }
    return snapshot;
  }

  function windowFor(rows, length, anchor = rows.at(-1)?.start) {
    if (!anchor) return [];
    const indexed = new Map(rows.map(row => [row.start,row]));
    return Array.from({length}, (_,i) => {
      const start = key(date(anchor) - (length-1-i)*7*day);
      return indexed.get(start) || {start, end:key(date(start)+6*day), net:null};
    });
  }

  function axisLimit(rows) {
    const maximum = Math.max(1,...rows.map(row=>Math.abs(row.net ?? 0)));
    const magnitude = 10 ** Math.floor(Math.log10(maximum));
    return [1,2,5,10].find(step=>step*magnitude>=maximum)*magnitude;
  }

  function median(values) {
    const ordered = [...values].sort((a,b) => a-b);
    const middle = Math.floor(ordered.length/2);
    return ordered.length % 2 ? ordered[middle] : (ordered[middle-1]+ordered[middle])/2;
  }

  function summary(rows) {
    const latest = rows.at(-1);
    const recent = windowFor(rows,4);
    const previous = recent.at(-2);
    const basis = windowFor(rows,53).slice(0,-1);
    const values = basis.map(row=>row.net).filter(value=>value!==null);
    const center = values.length ? median(values) : null;
    const mad = values.length ? median(values.map(value=>Math.abs(value-center))) : null;
    const z = values.length>=26 && mad>0 ? 0.67448975*(latest.net-center)/mad : null;
    let streak = 0;
    const sign = Math.sign(latest.net);
    const chronological = windowFor(rows,104).reverse();
    if (sign !== 0) {
      for (const row of chronological) {
        if (row.net===null || Math.sign(row.net)!==sign) break;
        streak++;
      }
    }
    return {latest, previous, streak, streakIsLowerBound:streak===chronological.length, delta:previous.net===null ? null : latest.net-previous.net,
      sum:recent.every(row=>row.net!==null) ? recent.reduce((sum,row)=>sum+row.net,0) : null,
      center, mad, z, count:values.length, basisStart:basis[0].start, basisEnd:basis.at(-1).end};
  }

  function freshness(snapshot, now = Date.now()) {
    if (!snapshot.nextPublicationAt) return 'unknown';
    const elapsed = now-Date.parse(snapshot.nextPublicationAt);
    return elapsed<0 ? 'waiting' : elapsed<24*60*60*1000 ? 'pending' : 'stale';
  }
  function latestVerified(primary, backup) {
    if (!primary || !backup) return primary || backup;
    const byPeriod = primary.rows.at(-1).start.localeCompare(backup.rows.at(-1).start);
    return byPeriod > 0 || (byPeriod === 0 && Date.parse(primary.updatedAt) >= Date.parse(backup.updatedAt))
      ? primary : backup;
  }
  return {validate,windowFor,axisLimit,summary,freshness,latestVerified};
})();
if (typeof module !== 'undefined') module.exports=Flows;
