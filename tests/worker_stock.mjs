// Worker 시장 시간 작업 시험(2026-12-10) — 가짜 Firestore(REST)
//  · mkStockTick: 아무도 접속하지 않은 시간의 주가(사이트가 적어 둔 기준값 fair로) · 경기 결과·배당 · 지운 선수 멈춤 · 급락·상장폐지 채팅 · 차트 기록 · 사이트와 동시 처리
//  · mkPayout: 하루 한 번 정기예금 만기·배당 지급 + 만기 알림 · 두 번 지급 안 함
import fs from 'fs';
import os from 'os'; import path from 'path'; import { fileURLToPath } from 'url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'); const dir = os.tmpdir();
fs.writeFileSync(path.join(dir, 'naejeon-wmodstk.mjs'), fs.readFileSync(path.join(ROOT, 'worker/worker.js'), 'utf8') + '\nexport { mkStockTick, mkPayout, kstHM };\n');
const env = { LEAGUE_KEY: 'k', DISCORD_WEBHOOK: 'https://discord.test/hook' };
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const dec = (v) => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? +v.integerValue : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : 'nullValue' in v ? null : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)])) : null;
const encv = (x) => x === null || x === undefined ? { nullValue: null } : typeof x === 'boolean' ? { booleanValue: x } : typeof x === 'number' ? (Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x }) : typeof x === 'string' ? { stringValue: x } : Array.isArray(x) ? { arrayValue: { values: x.map(encv) } } : { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, y]) => [k, encv(y)])) } };
const db = {}; let clock = 1; const ut = {}; const stats = { reads: 0, writes: 0, queries: 0, discord: 0 };
const put = (key, d) => { db[key] = d; ut[key] = 't' + (clock++); };
const NOW = Date.parse('2026-12-10T03:00:00+09:00'), H = 3600e3;
let hook = null; // 질의 직후 '사이트가 먼저 정리'를 흉내 낼 때
globalThis.fetch = async (url, opt = {}) => {
  url = String(url);
  if (url.includes('discord.test')) { stats.discord++; return new Response('{}'); }
  if (url.includes(':runQuery')) {
    stats.queries++; const q = JSON.parse(opt.body).structuredQuery; const col = q.from[0].collectionId;
    const fs2 = q.where.compositeFilter ? q.where.compositeFilter.filters : [q.where];
    const pass = (d) => fs2.every(({ fieldFilter: f }) => { const v = d[f.field.fieldPath], c = dec(f.value); if (typeof v !== 'number') return false; return f.op === 'GREATER_THAN' ? v > c : f.op === 'LESS_THAN_OR_EQUAL' ? v <= c : f.op === 'GREATER_THAN_OR_EQUAL' ? v >= c : false; });
    const out = Object.entries(db).filter(([k, d]) => k.startsWith(col + '/') && pass(d)).map(([k, d]) => ({ document: { name: `projects/p/databases/(default)/documents/leagues/k/${k}`, fields: encv(d).mapValue.fields, updateTime: ut[k] } }));
    if (hook) { const h = hook; hook = null; await h(); }
    return new Response(JSON.stringify(out.length ? out : [{ readTime: 'x' }]));
  }
  if (url.includes(':commit')) {
    const ws = JSON.parse(opt.body).writes;
    for (const w of ws) {
      const key = w.update.name.split('/documents/leagues/k/')[1]; const cd = w.currentDocument || {};
      if (cd.exists === false && db[key]) return new Response('{"error":{"status":"ALREADY_EXISTS"}}', { status: 409 });
      if (cd.exists === true && !db[key]) return new Response('{"error":{"status":"NOT_FOUND"}}', { status: 404 });
      if (cd.updateTime && ut[key] !== cd.updateTime) return new Response('{"error":{"status":"FAILED_PRECONDITION"}}', { status: 400 });
    }
    for (const w of ws) {
      const key = w.update.name.split('/documents/leagues/k/')[1]; const f = dec({ mapValue: { fields: w.update.fields } });
      stats.writes++; put(key, w.updateMask ? { ...(db[key] || {}), ...Object.fromEntries(w.updateMask.fieldPaths.map((p) => [p, f[p]])) } : f);
    }
    return new Response('{}');
  }
  const list = url.match(/\/documents\/leagues\/k\/(\w+)\?pageSize/);
  if (list) { const docs = Object.entries(db).filter(([k]) => k.startsWith(list[1] + '/')).map(([k, d]) => ({ name: 'x/' + k, fields: encv(d).mapValue.fields, updateTime: ut[k] })); stats.reads += docs.length; return new Response(JSON.stringify({ documents: docs })); }
  const m = url.match(/\/documents\/leagues\/k\/(\w+)\/([^?]+)\?/);
  if (m) { stats.reads++; const key = m[1] + '/' + decodeURIComponent(m[2]); const d = db[key]; return d ? new Response(JSON.stringify({ fields: encv(d).mapValue.fields, updateTime: ut[key] })) : new Response('{}', { status: 404 }); }
  return new Response('{}', { status: 404 });
};
const { mkStockTick, mkPayout, kstHM } = await import(path.join(dir, 'naejeon-wmodstk.mjs'));
const L = (id, o) => put('mlist/' + id, { at: NOW - 30 * H, fv: 2, by: 'pA', it: { k: 'item', id: 'lb3', n: 1 }, nm: '추첨 상승권 · 극', start: 1000, buy: 0, end: NOW - H, bid: { p: 'pB', v: 2500 }, nb: 1, bh: [], st: 'open', bought: null, ann: false, got: false, fin: false, upto: 9e15, deleted: false, ...o });

// ---------- 1. 주가: 사이트가 이번 정각을 처리했으면 아무것도 안 함 ----------
const HN = Math.floor(NOW / H);
put('players/pA', { name: '가나' }); put('players/pB', { name: '다라' }); put('players/pD', { name: '지운', deleted: true });
put('meta/settings', { market: { open: true, openAt: NOW - 20 * 864e5 } });
put('mkt/stock', { h: HN, px: { pA: 1000, pB: 1000, pD: 777 }, dps: {}, dl: {}, ap: {}, sx: [], fair: { pA: 1200, pB: 800 }, at: NOW - 600e3 });
let s0 = { ...stats }, r = await mkStockTick(env, NOW);
ok(r.skip === 'fresh' && stats.writes === s0.writes && stats.reads - s0.reads === 1, `이번 정각을 사이트가 이미 처리: 읽기 1번 · 쓰기 없음 → ${JSON.stringify(r)}`);
// fair 가 없으면(옛 사이트가 마지막으로 처리) 기다림
put('mkt/stock', { ...db['mkt/stock'], h: HN - 3, fair: undefined });
r = await mkStockTick(env, NOW);
ok(r.skip === 'no fair', '기준값(fair)을 적은 적 없으면: 건드리지 않음');
// 시장이 닫혀 있으면 안 움직임
put('mkt/stock', { ...db['mkt/stock'], fair: { pA: 1200, pB: 800 } });
put('meta/settings', { market: { open: false, openAt: NOW - 20 * 864e5 } });
r = await mkStockTick(env, NOW);
ok(r.skip === 'market closed' && db['mkt/stock'].h === HN - 3, '시장이 닫혀 있으면: 안 움직임');
put('meta/settings', { market: { open: true, openAt: NOW - 20 * 864e5 } });

// ---------- 2. 3시간 밀림 → 3번 움직임 · 경기 결과(bias·배당) · 지운 선수 멈춤 · 차트 기록 ----------
const oldAt = (HN - 3) * H + 60e3;
put('mkt/stock', { h: HN - 3, px: { pA: 1000, pB: 1000, pD: 777 }, dps: { pA: 1 }, dl: {}, ap: { old1: HN - 4 }, sx: [{ id: 'pA', h: HN - 40, r: 0.13 }], fair: { pA: 1200, pB: 800 }, at: oldAt, vol: { x: 1 } });
put('mkh/stock', { h: HN - 3, hist: { pA: [990, 1000], pB: [1000], pD: [777] }, vol: {}, tr: [] });
put('matches/g1', { at: NOW - 2 * H, winner: 'blue', blue: ['pA'], red: ['pB'], deleted: false });   // 새 경기 → 반영
put('matches/old1', { at: NOW - 5 * H, winner: 'red', blue: ['pA'], red: ['pB'], deleted: false });  // 이미 반영(ap)
put('matches/gdel', { at: NOW - H, winner: 'red', blue: ['pA'], red: ['pB'], deleted: true });      // 지운 경기
put('matches/gopen', { at: NOW - H, blue: ['pA'], red: ['pB'], deleted: false });                    // 아직 결과 없음
// 난수 고정: 급등락 없음(R=0.5), 흔들림 0 → 결과를 계산으로 확인
const seq = { R: () => 0.5, N: () => 0 };
r = await mkStockTick(env, NOW, seq);
const st = db['mkt/stock'];
const step = (p, bias, base) => { let x = -0.02 * Math.log(p / base) - 0.0003 + bias; x = Math.max(-0.1, Math.min(0.1, x)); return Math.max(10, Math.min(Math.floor(p * 1.1), Math.max(Math.ceil(p * 0.9), Math.round(p * (1 + x))))); };
let eA = 1000, eB = 1000; const tA = [], tB = [];
for (let i = 0; i < 3; i++) { eA = step(eA, i === 2 ? 0.04 : 0, 1200); eB = step(eB, i === 2 ? -0.05 : 0, 800); tA.push(eA); tB.push(eB); }
ok(r.steps === 3 && st.h === HN && st.px.pA === eA && st.px.pB === eB, `3시간 밀림 → 3번 움직임(기준값 쪽 + 마지막 시간에 경기 결과) A ${st.px.pA}=${eA} · B ${st.px.pB}=${eB}`);
ok(st.px.pD === 777, '지운 선수(fair 에 없음) 코인: 그 값 그대로');
ok(st.ap.g1 === HN && st.ap.old1 === HN - 4 && !st.ap.gdel && !st.ap.gopen, `반영한 경기 기록(ap): 새 경기만 추가 → ${JSON.stringify(st.ap)}`);
ok(Math.abs(st.dps.pA - (1 + 1000 * 0.0015)) < 1e-9 && !st.dps.pB, `배당: 이긴 사람 1주당 +0.15%(오르기 전 값 기준) → ${JSON.stringify(st.dps)}`);
ok(st.at === NOW && st.wk === HN && st.sx.length === 1 && st.fair.pA === 1200 && !('vol' in st), '갱신 시각·급등락 기록 유지·기준값 유지·옛 차트 필드 정리');
const hs = db['mkh/stock'];
ok(hs.h === HN && JSON.stringify(hs.hist.pA) === JSON.stringify([990, 1000, ...tA]) && JSON.stringify(hs.hist.pB) === JSON.stringify([1000, ...tB]) && JSON.stringify(hs.hist.pD) === '[777]', `차트 기록(mkh/stock)에 시간마다 붙임 → A ${hs.hist.pA}`);
s0 = { ...stats }; r = await mkStockTick(env, NOW + 10 * 60e3, seq);
ok(r.skip === 'fresh' && stats.writes === s0.writes, '같은 정각에 다시: 아무것도 안 함(30분마다 돌아도 한 번만)');

// ---------- 3. 급락·상장폐지 → 채팅 ----------
put('mkt/stock', { ...db['mkt/stock'], h: HN - 1, px: { pA: 320, pB: 1000, pD: 777 }, fair: { pA: 400, pB: 800 }, at: NOW - H });
put('mkh/stock', { ...db['mkh/stock'], h: HN - 1 });
let k = 0; const shock = { R: () => [0.0001, 0.9, 0.5][k++] ?? 0.5, N: () => 0 }; // pA: 급변(−) · pB: 보통
r = await mkStockTick(env, NOW, shock);
const st3 = db['mkt/stock'], chats = Object.entries(db).filter(([key]) => key.startsWith('chat/')).map(([, d]) => d.t);
ok(r.sx === 1 && r.rs === 1 && st3.px.pA === 1000 && st3.dl.pA?.n === 1 && st3.dl.pA.p < 300, `급락으로 300 G 아래 → 상장폐지(1,000 G로 새로 시작·회차 +1) → ${JSON.stringify(st3.dl)}`);
ok(chats.some((t) => /💥 급락 · 가나코인 -1[2-5]\.\d%/.test(t)) && chats.some((t) => /📉 상장폐지 · 가나코인이\(가\) \d+ G까지 떨어져/.test(t)), `채팅 알림 → ${chats.join(' / ')}`);
ok(JSON.stringify(db['mkh/stock'].hist.pA) === '[1000]', '상장폐지된 종목 차트는 새로 시작');

// ---------- 4. 사이트와 동시에: 사이트가 먼저 쓰면 Worker는 물러남 ----------
put('mkt/stock', { ...db['mkt/stock'], h: HN - 1, at: NOW - H });
const real = globalThis.fetch; let once = true;
globalThis.fetch = async (url, opt) => { if (once && String(url).includes(':runQuery')) { once = false; put('mkt/stock', { ...db['mkt/stock'], h: HN, px: { ...db['mkt/stock'].px, pB: 4321 } }); } return real(url, opt); };
r = await mkStockTick(env, NOW, seq); globalThis.fetch = real;
ok(r.skip === 'site first' && db['mkt/stock'].px.pB === 4321, '그사이 사이트가 먼저 갱신: 덮어쓰지 않음');

// ---------- 5. 하루 한 번 지급: 정기예금 만기 · 배당 ----------
const D = 864e5;
put('mkt/stock', { ...db['mkt/stock'], dps: { pA: 5, pB: 2 }, dl: { pB: { n: 1 } } });
put('wallet/pA', { pid: 'pA', adj: 100, fd: { f1: { a: 1000, r: 0.02, days: 7, at: NOW - 8 * D }, f2: { a: 500, r: 0.1, days: 30, at: NOW - 3 * D } }, stk: { pA: { q: 10, c: 9000, d: 3, e: 0 }, pB: { q: 4, c: 4000, d: 0, e: 0 } }, log: [{ at: 1, k: 'att', v: 100 }], deleted: false });
put('wallet/pB', { pid: 'pB', adj: 50, fd: {}, stk: {}, log: [], deleted: false });
put('wallet/pD', { pid: 'pD', adj: 0, fd: { f9: { a: 100, r: 0.02, days: 7, at: NOW - 9 * D } }, stk: {}, log: [], deleted: true });
s0 = { ...stats }; r = await mkPayout(env, NOW);
const wA = db['wallet/pA'];
ok(r.paid === 1 && Math.abs(wA.adj - (100 + 1020 + 20)) < 1e-9, `만기 예금 1,020 + 배당 10주×(5−3)=20 → 지갑 ${wA.adj}`);
ok(!wA.fd.f1 && wA.fd.f2?.a === 500 && wA.stk.pA.d === 5 && wA.stk.pB.d === 0, '만기된 예금만 빠지고 · 배당 받은 시점 기록 · 상장폐지된 회차 주식은 건드리지 않음(사이트가 정리)');
ok(wA.log[0].k === 'div' && wA.log[1].k === 'fdout' && wA.log[1].v === 1020 && wA.log[1].n === '7일' && wA.log[2].k === 'att', `지갑 기록 → ${JSON.stringify(wA.log.slice(0, 2))}`);
ok(db['mknt/pA']?.n?.[0]?.k === 'fd' && /정기예금 만기 · 7일 예금 1,020 G/.test(db['mknt/pA'].n[0].t) && db['mknt/pA'].n[0].h === '#/mbank', `만기 알림 → ${db['mknt/pA']?.n?.[0]?.t}`);
ok(db['wallet/pB'].adj === 50 && db['wallet/pD'].fd.f9, '받을 게 없는 사람·지운 지갑은 그대로');
ok(stats.reads - s0.reads === 2 + 3 + 1 && stats.writes - s0.writes === 2, `읽기 ${stats.reads - s0.reads}(설정·주식·지갑 3·알림 문서 1) · 쓰기 ${stats.writes - s0.writes}(지갑 1·알림 1)`);
s0 = { ...stats }; r = await mkPayout(env, NOW + 60e3);
ok(r.paid === 0 && Math.abs(db['wallet/pA'].adj - 1140) < 1e-9 && stats.writes === s0.writes, '다시 돌려도 두 번 받지 않음');
ok(JSON.stringify(kstHM(Date.parse('2026-12-10T00:05:00+09:00'))) === '[0,5]' && JSON.stringify(kstHM(Date.parse('2026-12-10T00:35:00+09:00'))) === '[0,35]', '한국 시간 0시 첫 실행만 지급(0:00~0:29)');
