// Worker 시장 거래장 마감 정리(mkSettle, 30분 예약 실행) 시험 — 가짜 Firestore(REST: runQuery·문서 읽기·commit 전제 조건)
// 끝난 경매(입찰 있음·알림 없음·이름 있음)만 → ann 선점 → 채팅 알림 1개 + 산 사람 won · 판 사람 sold 알림. 사이트가 먼저 정리했으면 아무것도 안 함
import fs from 'fs';
import os from 'os'; import path from 'path'; import { fileURLToPath } from 'url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'); const dir = os.tmpdir();
fs.writeFileSync(path.join(dir, 'naejeon-wmodmk.mjs'), fs.readFileSync(path.join(ROOT, 'worker/worker.js'), 'utf8') + '\nexport { mkSettle, MEM };\n');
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
  if (list) { const docs = Object.entries(db).filter(([k]) => k.startsWith(list[1] + '/')).map(([k, d]) => ({ name: 'x/' + k, fields: encv(d).mapValue.fields })); stats.reads += docs.length; return new Response(JSON.stringify({ documents: docs })); }
  const m = url.match(/\/documents\/leagues\/k\/(\w+)\/([^?]+)\?/);
  if (m) { stats.reads++; const key = m[1] + '/' + decodeURIComponent(m[2]); const d = db[key]; return d ? new Response(JSON.stringify({ fields: encv(d).mapValue.fields, updateTime: ut[key] })) : new Response('{}', { status: 404 }); }
  return new Response('{}', { status: 404 });
};
const { mkSettle } = await import(path.join(dir, 'naejeon-wmodmk.mjs'));
const L = (id, o) => put('mlist/' + id, { at: NOW - 30 * H, fv: 2, by: 'pA', it: { k: 'item', id: 'lb3', n: 1 }, nm: '추첨 상승권 · 극', start: 1000, buy: 0, end: NOW - H, bid: { p: 'pB', v: 2500 }, nb: 1, bh: [], st: 'open', bought: null, ann: false, got: false, fin: false, upto: 9e15, deleted: false, ...o });

// 1) 시장이 닫혀 있으면 아무것도 안 씀
put('players/pA', { name: '판매자' }); put('players/pB', { name: '구매자' }); put('players/pC', { name: '다른사람' });
put('meta/settings', { market: { open: false } });
L('a1', {});
let r = await mkSettle(env, NOW);
ok(r.skipped === 'market closed' && db['mlist/a1'].ann === false && !Object.keys(db).some((k) => k.startsWith('chat/')), '시장이 닫혀 있으면: 알림 없음');

// 2) 대상만 골라 정리
put('meta/settings', { market: { open: true } });
L('a2', { nm: '확성기 ×2', bid: { p: 'pC', v: 1200 }, by: 'pB' });
L('x_open', { end: NOW + H });                                  // 아직 진행 중
L('x_nobid', { bid: null, nb: 0 });                             // 유찰
L('x_bought', { bought: { p: 'pB', v: 3000, at: NOW - 2 * H }, ann: true }); // 즉시 구매(산 사람이 이미 알림)
L('x_ann', { ann: true });                                      // 사이트가 이미 정리
L('x_old', { nm: '' });                                         // 이름 없는 옛 경매 → 사이트에 맡김
L('x_cancel', { st: 'cancel', bid: null });                     // 내린 경매
L('x_far', { end: NOW - 7 * H });                               // 6시간보다 오래됨(질의 밖, 사이트가 정리)
L('x_fin', { fin: true });
put('mknt/pB', { pid: 'pB', deleted: false, n: [{ id: 'old', k: 'gift', t: '예전 알림', at: NOW - 9 * H, h: '#/market' }] });
r = await mkSettle(env, NOW);
const chats = Object.entries(db).filter(([k]) => k.startsWith('chat/')).map(([, d]) => d).sort((a, b) => a.at - b.at);
ok(r.done === 2 && db['mlist/a1'].ann === true && db['mlist/a2'].ann === true, `끝난 경매 2개 정리(대상 ${r.done}개, 조회 ${r.checked}개)`);
ok(['x_open', 'x_nobid', 'x_old', 'x_far', 'x_fin'].every((id) => db['mlist/' + id].ann === false), '진행 중·유찰·이름 없음·6시간 넘음·마무리된 경매는 그대로');
ok(chats.length === 2 && chats[0].k === 'sys' && chats[0].cid === 'worker' && /🏷️ 거래장 · 판매자님의 '추첨 상승권 · 극' → 구매자님이 2,500 G에 낙찰했어요/.test(chats.map((c) => c.t).join('\n')) && chats[0].at < chats[1].at, '채팅 알림 2개(사이트와 같은 문구 · 시각 겹치지 않음)');
const nB = db['mknt/pB'].n, nA = db['mknt/pA'].n, nC = db['mknt/pC'].n;
ok(nB[0].k === 'won' || nB[1].k === 'won', '산 사람(pB): won 알림');
ok(nB.some((n) => n.k === 'sold' && /확성기 ×2/.test(n.t) && /다른사람님에게 1,200 G에 낙찰됐어요/.test(n.t)) && nB.some((n) => n.id === 'old') && nB.length === 3, '같은 사람이 판 경매(a2): sold 알림 · 예전 알림 유지');
ok(nA.length === 1 && nA[0].k === 'sold' && /구매자님에게 2,500 G/.test(nA[0].t) && nA[0].h === '#/mauc' && db['mknt/pA'].pid === 'pA' && db['mknt/pA'].deleted === false, '판 사람(pA): sold 알림(새 문서 · 사이트와 같은 모양)');
ok(nC.length === 1 && nC[0].k === 'won' && /'확성기 ×2' 낙찰! 1,200 G · 시장 화면을 열면 보관함에 들어와요/.test(nC[0].t), '산 사람(pC): won 알림');
ok(db['mlist/a1'].bid.v === 2500 && db['mlist/a1'].nm === '추첨 상승권 · 극' && db['mlist/a1'].got === false, '경매 문서는 ann 만 바뀜(다른 필드 그대로)');

// 3) 다시 돌려도 중복 없음
const w0 = stats.writes; r = await mkSettle(env, NOW + 60e3);
ok(r.done === 0 && stats.writes === w0 && Object.keys(db).filter((k) => k.startsWith('chat/')).length === 2, '다시 실행: 쓰기 0 · 알림 그대로');

// 4) 질의와 저장 사이에 사이트가 먼저 정리(ann) → Worker 는 건너뜀
L('race', { end: NOW + 30 * 60e3 - H });
hook = async () => { put('mlist/race', { ...db['mlist/race'], ann: true }); };
r = await mkSettle(env, NOW + 30 * 60e3);
ok(r.done === 0 && Object.keys(db).filter((k) => k.startsWith('chat/')).length === 2, '사이트가 먼저 정리하면: Worker 는 알림 안 함(한 번만)');

// 5) 알림 문서를 동시에 누가 고치면 다시 읽어서 붙임
put('mlist/x_open', { ...db['mlist/x_open'], ann: true }); // 앞에서 '진행 중'이던 경매도 이 시각엔 끝나므로 정리된 것으로
L('race2', { end: NOW + 60 * 60e3 - H, by: 'pC', bid: { p: 'pA', v: 900 } });
const realFetch = globalThis.fetch; let bumped = false;
globalThis.fetch = async (url, opt) => { if (!bumped && String(url).includes(':commit') && String(opt?.body).includes('mknt/pA')) { bumped = true; put('mknt/pA', { ...db['mknt/pA'], n: [{ id: 'mid', k: 'gift', t: '사이에 온 알림', at: NOW, h: '#/market' }, ...db['mknt/pA'].n] }); } return realFetch(url, opt); };
r = await mkSettle(env, NOW + 60 * 60e3);
globalThis.fetch = realFetch;
ok(r.done === 1 && db['mknt/pA'].n[0].k === 'won' && db['mknt/pA'].n.some((n) => n.id === 'mid') && db['mknt/pA'].n.length === 3, '알림 문서가 사이에 바뀌면 다시 읽어서 붙임(사이에 온 알림 유지)');

// 6) 끝난 경매가 없으면 질의 1번뿐(설정·선수 안 읽음)
const q0 = stats.queries, rd0 = stats.reads; r = await mkSettle(env, NOW + 10 * 24 * H);
ok(r.done === 0 && stats.queries === q0 + 1 && stats.reads === rd0, '정리할 게 없으면: 질의 1번 · 문서 읽기 0');

// 7) 30분 예약 실행에 붙어 있음
const src = fs.readFileSync(path.join(ROOT, 'worker/worker.js'), 'utf8');
ok(/ctx\.waitUntil\(mkSettle\(env\)/.test(src) && /'\*\/30 \* \* \* \*'/.test(src), '30분 예약 실행에서 mkSettle 실행');
ok(stats.discord === 0, '디스코드로는 안 보냄(사이트 채팅·알림만)');
