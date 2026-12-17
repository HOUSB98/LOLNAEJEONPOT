// 스카우팅 분석(내 페이지 전용, 2026-12-16): 저장하지 않고 통계(st)에서 매번 계산한다. 통계 객체가 바뀔 때만 다시 계산(WeakMap).
// 1) 경기별 성과표(perf): 리플레이 상세 기록이 있는 경기마다 10명의 N인분·등수·MVP/ACE·맞라인 비율·분당 지표·팀운
//    N인분 = 팀 안 비중(킬+어시·피해·골드·탱킹·시야·CC·오브젝트·생존)을 가중합한 값 × 5 → 팀 합계가 늘 5인분
// 2) 선수 집계(agg): 평균·라인 보정 지수(그 라인 리그 평균 = 100)·6대 플레이 지표(라인전·교전·성장·시야·생존·팀 기여)
// 3) 결과 지표(metrics): 승률·폼·역전력(열세 예상 경기)·안정감(우세 예상 경기)·상황별 승률
// 4) analyze: 강점·약점·처방·특징 태그·총평·지난 내전 리뷰 문장(같은 내전 날에는 같은 문장, 내전이 끝나면 새로 고름)
import { LANES, LANE_NAME } from './core.js';
import { dayKey, ovrOf, SC_MAX } from './stats.js';

const M1 = new WeakMap();
const memo = (st) => { let o = M1.get(st); if (!o) M1.set(st, (o = {})); return o; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const wins = (a) => a.filter((g) => g.win).length;
export const rate = (a, min = 1) => (a.length >= min ? (wins(a) / a.length) * 100 : null);
export const r0 = (v) => Math.round(v);
export const sgn = (v, f = 0) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(f);
const SE = (n) => 50 / Math.sqrt(Math.max(1, n)); // 50% 근처 승률의 표준오차(%p)
// 받침 있으면 a, 없으면 b(한글이 아니면 'a(b)')
export function jo(w, a, b) {
  const w0 = w; w = String(w).replace(/\s*\([^()]*\)\s*$/, '') || String(w0); // 끝 괄호(설명)는 빼고 그 앞 글자로 판단
  const r = jo0(w, a, b); return String(w0) + r.slice(w.length);
}
function jo0(w, a, b) {
  const c = String(w).trim().slice(-1).charCodeAt(0);
  if (c >= 0xac00 && c <= 0xd7a3) return w + ((c - 0xac00) % 28 ? a : b);
  // 영문(챔피언 이름 등)·숫자: 한국어로 읽을 때 끝소리 기준(대략). l은 'ㄹ' 받침이라 '로'
  const ch = String(w).trim().slice(-1).toLowerCase();
  if (/[a-z]/.test(ch)) { const t2 = String(w).trim().toLowerCase(); if (ch === 'l') return w + (b === '로' ? b : a); return w + (/(m|n|ng|[aeiou][kc])$/.test(t2) ? a : b); } // 제드·킨드레드는 받침 없음, 잭(Zac)·신은 받침
  if (/[0-9]/.test(ch)) return w + ('2459'.includes(ch) || (b === '로' && '178'.includes(ch)) ? b : a);
  return `${w}${a}(${b})`;
}
// 같은 내전 날·같은 사람이면 같은 문장, 다음 내전엔 다른 문장
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const pick = (arr, seed) => arr[hash(seed) % arr.length];
// '제목'+조사(따옴표는 조사 판단에서 뺀다)
// cop(이름) = 이름 + 이에요/예요(받침 따라). 괄호가 뒤에 붙어도 이름 끝소리로 고른다
const cop = (w) => jo(w, '이에요', '예요').slice(String(w).length);
const q = (t, a, b) => `'${t}'${jo(t, a, b).slice(String(t).length)}`;

// ---------- 순위(랭킹 화면 기본 정렬과 같음: 1판 이상, OVR 높은 순) + 지난 내전 전 순위 ----------
export function derived(st) {
  const o = memo(st);
  if (o.d) return o.d;
  const order = st.list.filter((s) => s.g >= 1).sort((a, b) => b.ovr - a.ovr);
  const rank = Object.fromEntries(order.map((s, i) => [s.id, i + 1]));
  let prev = null;
  if (st.days.length >= 2) {
    const last = st.lastDay, rows = [];
    for (const s of st.list) {
      let g = 0; while (g < s.hist.length && dayKey(s.hist[g].at) < last) g++;
      if (g) rows.push({ id: s.id, ovr: ovrOf(s.p, s.hist[g - 1].mmr) });
    }
    rows.sort((a, b) => b.ovr - a.ovr);
    prev = Object.fromEntries(rows.map((r, i) => [r.id, i + 1]));
  }
  return (o.d = { order, rank, n: order.length, prev });
}

// ---------- 경기별 성과표 ----------
const W_BASE = { ka: 0.26, dmg: 0.22, gold: 0.13, tank: 0.12, vis: 0.1, live: 0.09, cc: 0.05, obj: 0.03 };
export function perf(st) {
  const o = memo(st);
  if (o.perf) return o.perf;
  const rows = [], byPid = {}, byMatch = {};
  for (const m of st.matches) {
    const min = (m.dur || 0) / 60000;
    if (!m.stats || min < 5) continue;
    if (![...m.blue, ...m.red].every((id) => m.stats[id])) continue;
    const mr = [];
    for (const side of ['blue', 'red']) {
      const ids = m[side], opp = m[side === 'blue' ? 'red' : 'blue'], X = ids.map((id) => m.stats[id]), v2 = X.every((x) => x.v >= 2);
      const K = ids.map((id) => m.kda?.[id] || [0, 0, 0]).map((k) => k.map((v) => +v || 0));
      const tank = (x) => (+x.taken || 0) + (v2 ? +x.mit || 0 : 0);
      const T = { ka: 0, k: 0, d: 0, dmg: 0, gold: 0, tank: 0, vis: 0, cc: 0, obj: 0 };
      ids.forEach((id, i) => { const x = X[i]; T.ka += K[i][0] + K[i][2]; T.k += K[i][0]; T.d += K[i][1]; T.dmg += +x.dmg || 0; T.gold += +x.gold || 0; T.tank += tank(x); T.vis += +x.vis || 0; T.cc += +x.cc || 0; T.obj += +x.obj || 0; });
      const sh = (v, t) => (t > 0 ? v / t : 0.2);
      const w = v2 ? W_BASE : { ...W_BASE, ka: W_BASE.ka + 0.04, dmg: W_BASE.dmg + 0.04, cc: 0, obj: 0 };
      ids.forEach((id, i) => {
        const x = X[i], [k, d, a] = K[i], ox = m.stats[opp[i]], lane = LANES[i], oid = opp[i];
        const live = T.d > 0 ? (1 - d / T.d) / 4 : 0.2;
        const score = w.ka * sh(k + a, T.ka) + w.dmg * sh(+x.dmg || 0, T.dmg) + w.gold * sh(+x.gold || 0, T.gold) + w.tank * sh(tank(x), T.tank) + w.vis * sh(+x.vis || 0, T.vis) + w.live * live + w.cc * sh(+x.cc || 0, T.cc) + w.obj * sh(+x.obj || 0, T.obj);
        const r = {
          m, id, oid, side, lane, win: m.winner === side, champ: m.champs?.[side]?.[i] || '', min, v2, k, d, a,
          kda: (k + a) / Math.max(1, d), kp: T.k ? (k + a) / T.k : 0, dmgSh: sh(+x.dmg || 0, T.dmg), goldSh: sh(+x.gold || 0, T.gold), tankSh: sh(tank(x), T.tank),
          cspm: (+x.cs || 0) / min, gpm: (+x.gold || 0) / min, dpm: (+x.dmg || 0) / min, vpm: (+x.vis || 0) / min, wpm: (+x.wards || 0) / min, dthpm: d / min,
          tankpm: tank(x) / min, jkpm: v2 ? (+x.jk || 0) / min : null, wkpm: v2 ? (+x.wk || 0) / min : null, cw: v2 ? +x.cw || 0 : null,
          ccpm: v2 ? (+x.cc || 0) / min : null, objpm: v2 ? (+x.obj || 0) / min : null, turpm: v2 ? (+x.tur || 0) / min : null, utilpm: v2 ? ((+x.healT || 0) + (+x.shT || 0)) / min : null,
          eff: (+x.gold || 0) > 0 ? (+x.dmg || 0) / (+x.gold || 1) : 0, deadSh: v2 && m.dur ? (+x.dead || 0) / (m.dur / 1000) : null,
          laneG: ox ? (+x.gold || 0) / Math.max(1, (+x.gold || 0) + (+ox.gold || 0)) : null, laneC: ox ? (+x.cs || 0) / Math.max(1, (+x.cs || 0) + (+ox.cs || 0)) : null,
          dk: +x.dk || 0, tk: +x.tk || 0, qk: +x.qk || 0, pk: +x.pk || 0, multi: +x.multi || 0, spree: +x.spree || 0,
          pd: v2 ? +x.pd || 0 : 0, md: v2 ? +x.md || 0 : 0, td: v2 ? +x.td || 0 : 0,
          inb: 5 * score,
        };
        mr.push(r);
      });
    }
    mr.sort((a, b) => b.inb - a.inb).forEach((r, i) => (r.rank = i + 1));
    const top = (win) => mr.filter((r) => r.win === win)[0];
    const mv = top(true), ac = top(false); if (mv) mv.mvp = true; if (ac) ac.ace = true;
    for (const r of mr) {
      r.luck = r.win ? (r.inb < 0.75 ? 2 : r.inb < 0.95 ? 1 : 0) : r.inb >= 1.3 ? -2 : r.inb >= 1.05 ? -1 : 0; // 2 매우 좋음 … −2 매우 나쁨
      r.carry = r.win && r.inb >= 1.3;
      rows.push(r); (byPid[r.id] ||= []).push(r);
    }
    byMatch[m.id] = mr;
  }
  // 맞라인 상대 수준 보정: od = 상대 라인 점수 − 내 라인 점수(지금 점수 기준). 리그 전체에서 '점수 차 1점당 골드·CS 비율이 얼마나 줄어드는지'(b)를 구해
  // 그만큼 되돌린 값(laneGa·laneCa)을 따로 둔다. 강한 상대에게 52:48이면 보정 후엔 그보다 높게, 약한 상대를 잡은 70:30은 낮게
  const scOf = (pid, l) => +st.P[pid]?.p?.scores?.[l] || 0;
  for (const r of rows) { const a = scOf(r.id, r.lane), b = scOf(r.oid, r.lane); r.od = a && b ? b - a : 0; }
  const fit = (k) => { let sxy = 0, sxx = 0; for (const r of rows) if (r[k] !== null && r[k] !== undefined && r.od) { sxy += r.od * (r[k] - 0.5); sxx += r.od * r.od; } return sxx ? Math.min(0, sxy / sxx) : 0; };
  const oppFit = { G: fit('laneG'), C: fit('laneC') }, clip = (v) => Math.min(0.95, Math.max(0.05, v));
  for (const r of rows) { r.laneGa = r.laneG === null ? null : clip(r.laneG - oppFit.G * r.od); r.laneCa = r.laneC === null ? null : clip(r.laneC - oppFit.C * r.od); }
  // 라인별 리그 평균(라인 보정 지수의 기준 = 100)
  const KEYS = ['cspm', 'gpm', 'dpm', 'vpm', 'wpm', 'kp', 'kda', 'dmgSh', 'tankSh', 'tankpm', 'dthpm', 'inb', 'jkpm', 'wkpm', 'cw', 'ccpm', 'objpm', 'turpm', 'utilpm', 'eff', 'laneG', 'laneC', 'laneGa', 'laneCa', 'deadSh', 'goldSh'];
  const LA = {};
  for (const l of LANES) {
    const rs = rows.filter((r) => r.lane === l); LA[l] = { n: rs.length };
    for (const k of KEYS) LA[l][k] = mean(rs.map((r) => r[k]).filter((v) => v !== null && v !== undefined));
  }
  return (o.perf = { rows, byPid, byMatch, LA, KEYS, oppFit });
}

// ---------- 선수 집계 ----------
const CATS = [['lane', '라인전'], ['fight', '교전'], ['grow', '성장'], ['vision', '시야'], ['live', '생존'], ['team', '팀 기여']];
export { CATS };
function aggRows(rs, LA) {
  if (!rs.length) return null;
  const av = (k) => mean(rs.map((r) => r[k]).filter((v) => v !== null && v !== undefined));
  const ix = (k, inv = false) => { const v = rs.map((r) => { const b = LA[r.lane]?.[k], x = r[k]; if (x === null || x === undefined || !b) return null; return [x, b]; }).filter((v) => v !== null); if (!v.length) return null; const sx = mean(v.map((p) => p[0])), sb = mean(v.map((p) => p[1])); return (inv ? sb / Math.max(sb * 0.4, sx) : sx / sb) * 100; }; // 경기 평균끼리 비율(데스 0판 폭주 방지)
  const n = rs.length, ib = rs.map((r) => r.inb), ibm = mean(ib);
  const o = {
    n, win: wins(rs), inb: ibm, inbSd: Math.sqrt(mean(ib.map((v) => (v - ibm) ** 2))), inbW: mean(rs.filter((r) => r.win).map((r) => r.inb)), inbL: mean(rs.filter((r) => !r.win).map((r) => r.inb)),
    mvp: rs.filter((r) => r.mvp).length, ace: rs.filter((r) => r.ace).length, carry: rs.filter((r) => r.carry).length, bus: rs.filter((r) => r.win && r.inb < 0.8).length, unlucky: rs.filter((r) => !r.win && r.inb >= 1.2).length,
    rank: av('rank'), kda: (rs.reduce((a, r) => a + r.k + r.a, 0)) / Math.max(1, rs.reduce((a, r) => a + r.d, 0)), k: av('k'), d: av('d'), a: av('a'),
    multi: { dk: rs.reduce((a, r) => a + r.dk, 0), tk: rs.reduce((a, r) => a + r.tk, 0), qk: rs.reduce((a, r) => a + r.qk, 0), pk: rs.reduce((a, r) => a + r.pk, 0) }, spree: Math.max(...rs.map((r) => r.spree)),
    dmgMix: (() => { const p = rs.reduce((a, r) => a + r.pd, 0), m = rs.reduce((a, r) => a + r.md, 0), t = rs.reduce((a, r) => a + r.td, 0), s = p + m + t; return s ? { p: p / s, m: m / s, t: t / s } : null; })(),
    idx: {}, v: {},
  };
  for (const k of ['cspm', 'gpm', 'dpm', 'vpm', 'wpm', 'kp', 'dmgSh', 'tankSh', 'tankpm', 'dthpm', 'jkpm', 'wkpm', 'cw', 'ccpm', 'objpm', 'turpm', 'utilpm', 'eff', 'laneG', 'laneC', 'laneGa', 'laneCa', 'deadSh', 'goldSh', 'kda']) { o.v[k] = av(k); o.idx[k] = ix(k, k === 'dthpm' || k === 'deadSh'); }
  const m2 = (...a) => { const v = a.filter((x) => x !== null && x !== undefined); return v.length ? mean(v) : null; };
  o.cat = {
    lane: o.v.laneGa === null ? null : (o.v.laneGa * 0.6 + (o.v.laneCa ?? o.v.laneGa) * 0.4) * 200, // 100 = 맞라인과 같음(상대 수준 보정 후)
    fight: m2(o.idx.kp, o.idx.dpm, o.idx.dmgSh, o.idx.kda && Math.min(220, o.idx.kda)),
    grow: m2(o.idx.gpm, o.idx.cspm),
    vision: m2(o.idx.vpm, o.idx.wpm, o.idx.wkpm),
    live: m2(o.idx.dthpm, o.idx.deadSh),
    team: m2(o.idx.tankSh, o.idx.ccpm, o.idx.utilpm, o.idx.objpm),
  };
  return o;
}
export function agg(st, id, lane = '') {
  const o = memo(st), key = id + '|' + lane;
  (o.agg ||= {});
  if (key in o.agg) return o.agg[key];
  const P = perf(st), rs = (P.byPid[id] || []).filter((r) => !lane || r.lane === lane);
  return (o.agg[key] = aggRows(rs, P.LA));
}

// ---------- 결과 지표 ----------
// 내 경기 목록: hist는 내가 뛴 경기마다 한 칸씩 같은 순서로 쌓이므로 k번째 경기의 MMR 변화 = hist[k] - hist[k-1]
// myP = 기록 당시 라인 점수로 본 우리 팀 예상 승률, di = 그날 내가 뛴 몇 번째 판, pf = 성과표 줄(리플레이 있으면)
export function myGames(st, id) {
  const o = memo(st); (o.mine ||= {});
  if (o.mine[id]) return o.mine[id];
  const s = st.P[id], out = [], P = perf(st);
  const pf = Object.fromEntries((P.byPid[id] || []).map((r) => [r.m.id, r]));
  let k = 0, day = '', di = 0;
  for (const m of st.matches) {
    const side = m.blue.includes(id) ? 'blue' : m.red.includes(id) ? 'red' : '';
    if (!side) continue;
    const h = s.hist[k], before = k ? s.hist[k - 1].mmr : s.mmrInit, i = m[side].indexOf(id), mi = st.MI[m.id] || {};
    const dk = mi.day || dayKey(m.at); if (dk !== day) { day = dk; di = 0; } di++;
    out.push({ m, side, lane: LANES[i], champ: m.champs?.[side]?.[i] || '', kda: m.kda?.[id] || null, win: m.winner === side, dm: h ? h.mmr - before : 0, mmr: h ? h.mmr : before,
      myP: side === 'blue' ? mi.pBlue ?? 0.5 : 1 - (mi.pBlue ?? 0.5), day: dk, di, pf: pf[m.id] || null });
    k++;
  }
  return (o.mine[id] = out);
}
export const SITS = [
  ['blue', '블루 진영', (g) => g.side === 'blue'],
  ['red', '레드 진영', (g) => g.side === 'red'],
  ['fav', '우세 예상 경기', (g) => g.myP > 0.55],
  ['dog', '열세 예상 경기', (g) => g.myP < 0.45],
  ['main', '주라인', (g, s) => g.lane === s.mainLane],
  ['off', '부라인', (g, s) => g.lane !== s.mainLane],
  ['afterL', '패배 직후 판', (g, s, i, G) => i > 0 && !G[i - 1].win],
  ['afterW', '승리 직후 판', (g, s, i, G) => i > 0 && G[i - 1].win],
  ['early', '그날 1~3번째 판', (g) => g.di <= 3],
  ['late', '그날 4번째 판부터', (g) => g.di >= 4],
];
// 판수 보정(축소 추정): 판수가 적을수록 리그 평균 쪽으로 당긴 값으로 백분위·등급을 매긴다. 보정값 = (n·내 값 + k·기준) ÷ (n + k)
// k = 가상 판수(클수록 많이 당김). 판이 쌓이면 n/(n+k)가 1에 가까워져 실제 값과 같아진다. 화면의 숫자는 실제 값 그대로
export const shrink = (v, n, mu, k) => (v === null || v === undefined || Number.isNaN(v) ? null : mu === null || mu === undefined || !k ? v : (n * v + k * mu) / (n + k));
export const SHRINK = { wr: [50, 10], form: [50, 10], clutch: [50, 10], stable: [50, 10], exceed: [0, 10], inb: [1, 5], c_lane: [100, 5], c_fight: [100, 5], c_grow: [100, 5], c_vision: [100, 5], c_live: [100, 5], c_team: [100, 5] };
export const adj = (M, k) => (M.sh && k in M.sh ? M.sh[k] : M[k]);
export function metrics(st, id) {
  const o = memo(st); (o.met ||= {});
  if (o.met[id]) return o.met[id];
  const s = st.P[id], G = myGames(st, id), n = G.length, sit = {};
  for (const [k, , f] of SITS) sit[k] = G.filter((g, i) => f(g, s, i, G));
  const exp = G.reduce((a, g) => a + g.myP, 0), A = agg(st, id);
  const res = {
    s, G, n, sit, A,
    ovr: s.ovr, wr: s.rg ? s.wr : null, form: rate(G.slice(-10), 5),
    clutch: rate(sit.dog, 3), stable: rate(sit.fav, 3), pool: s.champKinds,
    exceed: n >= 5 ? ((wins(G) - exp) / n) * 10 : null, recover: rate(sit.afterL, 4),
    inb: A && A.n >= 3 ? A.inb : null,
  };
  if (A && A.n >= 3) for (const [k] of CATS) res['c_' + k] = A.cat[k];
  // 지표마다 표본 판수: 승률 = 랭크 반영 판, 폼 = 최근 10판, 역전력·안정감 = 그 상황 판수, 플레이 지표 = 리플레이 판수
  res.sn = { wr: s.rg || 0, form: Math.min(n, 10), clutch: sit.dog.length, stable: sit.fav.length, exceed: n, inb: A ? A.n : 0 };
  for (const [k] of CATS) res.sn['c_' + k] = A ? A.n : 0;
  res.sh = {}; for (const k in SHRINK) res.sh[k] = shrink(res[k] ?? null, res.sn[k] || 0, SHRINK[k][0], SHRINK[k][1]);
  return (o.met[id] = res);
}
// 리그: 5판 이상 뛴 선수(4명 미만이면 1판 이상)의 지표 + 상황별 전체 승률
export function league(st) {
  const o = memo(st);
  if (o.lg) return o.lg;
  let pool = st.list.filter((s) => s.g >= 5);
  if (pool.length < 4) pool = st.list.filter((s) => s.g >= 1);
  const ms = pool.map((s) => metrics(st, s.id)), sit = {};
  for (const [k] of SITS) { let w = 0, g = 0; for (const x of st.list.filter((s) => s.g)) { const a = metrics(st, x.id).sit[k]; g += a.length; w += wins(a); } sit[k] = g ? (w / g) * 100 : null; }
  const avg = (k) => { const v = ms.map((m) => m[k]).filter((x) => x !== null && x !== undefined); return v.length ? mean(v) : null; };
  return (o.lg = { ms, sit, avg, n: pool.length });
}
// 백분위(0~100, 높을수록 좋음). 리그 쪽은 판수 보정값(adj)과 비교하므로 v도 adj(M, k)를 넘긴다
export function pctile(st, k, v, lower = false) {
  if (v === null || v === undefined) return null;
  const arr = league(st).ms.map((m) => adj(m, k)).filter((x) => x !== null && x !== undefined);
  if (arr.length < 3) return null;
  let below = 0, tie = 0; for (const x of arr) { if (lower ? x > v : x < v) below++; else if (x === v) tie++; }
  return Math.round(((below + tie / 2) / arr.length) * 100);
}
export const topPct = (p) => Math.max(1, 100 - p);

// ---------- 라인별 분석: 라인마다 중요한 지표(그 라인을 뛴 판끼리 비교) ----------
// [키, 이름, 단위 꼴, 낮을수록 좋음]
const F = { n1: (v) => v.toFixed(1), n2: (v) => v.toFixed(2), p: (v) => `${Math.round(v * 100)}%`, i: (v) => Math.round(v).toLocaleString(), rt: (v) => `${Math.round(v * 100)}:${100 - Math.round(v * 100)}` };
export const LANE_KEYS = {
  top: [['laneG', '맞라인 골드', F.rt], ['laneC', '맞라인 CS', F.rt], ['tankpm', '분당 탱킹', F.i], ['turpm', '분당 포탑 피해', F.i], ['cspm', '분당 CS', F.n1], ['dthpm', '분당 데스', F.n2, true]],
  jg: [['kp', '킬 관여', F.p], ['objpm', '분당 오브젝트 피해', F.i], ['jkpm', '분당 정글몹', F.n1], ['vpm', '분당 시야', F.n2], ['ccpm', '분당 CC(초)', F.n1], ['laneG', '상대 정글 대비 골드', F.rt]],
  mid: [['dpm', '분당 딜', F.i], ['dmgSh', '팀 내 딜 비중', F.p], ['laneC', '맞라인 CS', F.rt], ['kp', '킬 관여', F.p], ['cspm', '분당 CS', F.n1], ['dthpm', '분당 데스', F.n2, true]],
  adc: [['cspm', '분당 CS', F.n1], ['dmgSh', '팀 내 딜 비중', F.p], ['dpm', '분당 딜', F.i], ['eff', '골드당 딜', F.n2], ['laneG', '맞라인 골드', F.rt], ['dthpm', '분당 데스', F.n2, true]],
  sup: [['vpm', '분당 시야', F.n2], ['wpm', '분당 와드 설치', F.n2], ['wkpm', '분당 와드 제거', F.n2], ['kp', '킬 관여', F.p], ['ccpm', '분당 CC(초)', F.n1], ['utilpm', '분당 팀 힐·보호막', F.i]],
};
export function laneReport(st, id, lane) {
  const P = perf(st), A = agg(st, id, lane), s = st.P[id], L = s.lanes[lane];
  if (!A) return { lane, g: L.g, w: L.w, A: null, items: [] };
  // 비교 대상: 이 라인을 2판 이상(상세 기록) 뛴 선수들의 같은 지표 평균
  const peers = Object.keys(P.byPid).map((pid) => agg(st, pid, lane)).filter((x) => x && x.n >= 2);
  const items = LANE_KEYS[lane].map(([k, name, fmt, lower]) => {
    const v = A.v[k], base = P.LA[lane][k];
    if (v === null || v === undefined || base === null || base === undefined) return null;
    // 백분위는 판수 보정값(이 라인 리그 평균 쪽으로 가상 4판)으로. 맞라인 골드·CS는 상대 수준 보정 값(laneGa·laneCa)으로 비교
    const ka = k === 'laneG' || k === 'laneC' ? k + 'a' : k, mu = P.LA[lane][ka] ?? base, K = 4, sv = (x) => shrink(x.v[ka], x.n, mu, K);
    const me = sv(A), arr = peers.map(sv).filter((x) => x !== null && x !== undefined), raw = peers.map((x) => x.v[k]).filter((x) => x !== null && x !== undefined);
    let p = null; if (arr.length >= 3 && me !== null) { let b = 0, t = 0; for (const x of arr) { if (lower ? x > me : x < me) b++; else if (x === me) t++; } p = Math.round(((b + t / 2) / arr.length) * 100); }
    const ratio = k === 'laneG' || k === 'laneC' ? v / 0.5 : base ? v / base : 1;
    const T = trendAgg(st, id, lane), a2 = T ? T.r.v[k] : null, b2 = T ? T.p.v[k] : null, tr = a2 !== null && a2 !== undefined && b2 !== null && b2 !== undefined ? { d: a2 - b2, rel: b2 ? (a2 - b2) / Math.abs(b2) : 0, txt: fmt(Math.abs(a2 - b2)).replace(/:\d+$/, '') } : null;
    return { k, name, v: fmt(v), base: fmt(base), p, g: gradeOf(p), dist: arr, me, lower: !!lower, worse: !!lower, tr, c: conf(A.n), fmt, raw, rv: v, opp: ka !== k ? A.v[ka] : null, pm: A.v[ka], pa: me, mu, K, good: lower ? ratio < 0.9 : ratio > 1.1, bad: lower ? ratio > 1.12 : ratio < 0.9, ratio };
  }).filter(Boolean);
  const ps = items.map((x) => x.p).filter((x) => x !== null), sc = ps.length ? mean(ps) : null;
  const grade = gradeOf(sc === null ? null : Math.round(sc));
  const best = [...items].filter((x) => x.p !== null).sort((a, b) => b.p - a.p)[0], worst = [...items].filter((x) => x.p !== null).sort((a, b) => a.p - b.p)[0];
  const nm = LANE_NAME[lane];
  let say;
  if (A.n < 2) say = `${nm} 상세 기록이 ${A.n}판뿐이라 참고만 해 주세요.`;
  else if (best && worst && best !== worst) say = `${best.p >= 50 && best.p < 65 ? `${nm}에서 가장 나은 지표는 ${best.name}(${best.v}, 상위 ${topPct(best.p)}%)${cop(best.name)}.` : best.p >= 65 ? `${nm}에서 가장 돋보이는 지표는 ${best.name}(${best.v}, 상위 ${topPct(best.p)}%)${cop(best.name)}.` : `${nm} 핵심 지표가 대체로 리그 평균보다 낮아요. 그중 가장 나은 지표는 ${best.name}(${best.v})${cop(best.name)}.`} ${worst.p <= 35 ? `가장 먼저 끌어올릴 지표는 ${worst.name}(${worst.v}, 하위 ${worst.p || 1}%)${cop(worst.name)}.` : `가장 아쉬운 ${worst.name}(${worst.v})도 평균 수준이라 고르게 안정적이에요.`}`;
  else say = `${nm} 핵심 지표가 고르게 평균 근처예요.`;
  return { lane, g: L.g, w: L.w, A, items, grade, sc, say, peers: peers.length };
}

// ---------- 맞라인 상대 수준별: 상대 라인 점수가 나보다 높음(강함) · 비슷 · 낮음(약함)으로 나눠 승률(모든 경기)과 라인전(리플레이)을 비교 ----------
// 기준 차이 = 라인 점수 최대의 6%(50점 만점이면 3점). 점수는 지금 점수라 오래된 경기는 그때와 다를 수 있다
export const OPP_GR = [['hi', '강한 상대'], ['eq', '비슷한 상대'], ['lo', '약한 상대']];
export function vsOpp(st, id, lane) {
  const o = memo(st); (o.vo ||= {}); const key = id + '|' + lane;
  if (key in o.vo) return o.vo[key];
  const th = Math.max(1, SC_MAX * 0.06), sc = (pid) => +st.P[pid]?.p?.scores?.[lane] || 0, mine = sc(id), li = LANES.indexOf(lane);
  const grp = (oid) => { const b = sc(oid); if (!mine || !b) return null; const d = b - mine; return d >= th ? 'hi' : d <= -th ? 'lo' : 'eq'; };
  const out = Object.fromEntries(OPP_GR.map(([k, label]) => [k, { k, label, g: 0, w: 0, rs: [], opp: [] }]));
  for (const g of myGames(st, id)) {
    if (g.lane !== lane) continue;
    const oid = g.m[g.side === 'blue' ? 'red' : 'blue'][li], k = grp(oid); if (!k) continue;
    const x = out[k]; x.g++; if (g.win) x.w++; x.opp.push(sc(oid) - mine); if (g.pf) x.rs.push(g.pf);
  }
  for (const x of Object.values(out)) {
    const av = (f) => { const v = x.rs.map(f).filter((y) => y !== null && y !== undefined); return v.length ? mean(v) : null; };
    Object.assign(x, { wr: x.g ? (x.w / x.g) * 100 : null, n: x.rs.length, laneG: av((r) => r.laneG), laneC: av((r) => r.laneC), inb: av((r) => r.inb), d: x.opp.length ? mean(x.opp) : null });
    delete x.rs;
  }
  const H = out.hi, Lo = out.lo, nm = LANE_NAME[lane];
  let say = '';
  if (!mine) say = `${nm} 라인 점수가 없어 상대 수준을 나눌 수 없어요.`;
  else if (H.n >= 3 && Lo.n >= 3) {
    const h = H.laneG, l = Lo.laneG;
    say = h >= 0.5 ? `점수가 나보다 높은 상대에게도 라인전 골드가 ${jo(F.rt(h), '으로', '로')} 밀리지 않아요. 강한 상대를 만나도 버티는 힘이 진짜 실력이에요.`
      : l >= 0.53 && h < 0.47 ? `약한 상대는 확실히 잡지만(${F.rt(l)}) 강한 상대에게는 밀려요(${F.rt(h)}). 강한 상대를 만나면 무리한 딜교환보다 CS·경험치를 지키는 운영이 먼저예요.`
      : l < 0.5 ? `점수가 낮은 상대에게도 라인전 골드가 ${jo(F.rt(l), '으로', '로')} ${l < 0.47 ? '오히려 밀려요' : '앞서지 못해요'}. 상대 수준보다 라인전 기본기(CS·딜교환 타이밍)를 먼저 점검해 볼 때예요.`
      : `상대 수준에 따라 라인전이 자연스럽게 오르내려요(강한 상대 ${F.rt(h)} · 약한 상대 ${F.rt(l)}). 점수만큼 하고 있다는 뜻이에요.`;
  } else {
    // 한쪽만 표본이 있으면 그쪽만 말한다(리플레이 라인전 → 없으면 승률)
    const one = (x, strong) => x.n >= 3 ? (strong ? (x.laneG >= 0.5 ? `점수가 나보다 높은 상대에게도 라인전 골드가 ${jo(F.rt(x.laneG), '으로', '로')} 밀리지 않아요.` : `점수가 나보다 높은 상대에게는 라인전 골드가 ${jo(F.rt(x.laneG), '으로', '로')} 밀리는 편이에요.`)
        : (x.laneG >= 0.53 ? `약한 상대는 라인전 골드 ${jo(F.rt(x.laneG), '으로', '로')} 확실히 잡아요.` : `점수가 낮은 상대에게도 라인전 골드가 ${jo(F.rt(x.laneG), '으로', '로')} ${x.laneG < 0.47 ? '오히려 밀려요' : x.laneG < 0.5 ? '앞서지 못해요' : '크게 앞서지는 못해요'}.`))
      : x.g >= 3 ? `${strong ? '강한' : '약한'} 상대를 만난 ${x.g}판 승률은 ${Math.round(x.wr)}%예요.` : '';
    const t = [one(H, true), one(Lo, false)].filter(Boolean);
    say = t.length ? t.join(' ') + (t.length < 2 ? ` ${H.g < 3 ? '강한' : '약한'} 상대를 3판 이상 만나면 둘을 비교해 줘요.` : '') : '강한 상대·약한 상대를 각각 3판 이상 만나면 차이를 알려 줘요.';
  }
  return (o.vo[key] = { lane, th, mine, groups: OPP_GR.map(([k]) => out[k]), say, fit: perf(st).oppFit });
}

// ---------- 분석: 강점·약점·처방·태그·총평·지난 내전 리뷰 ----------
const LANE_TIP = {
  top: '탑은 고립되기 쉬운 라인이에요. 상대 정글 위치를 모르면 딜교환 전에 강가 와드부터, 순간이동은 용 한타에 맞춰 아껴 두세요.',
  jg: '정글은 첫 동선이 반이에요. 시작 전에 첫 갱 라인과 3분대 동선을 정하고, 용·전령 1분 전에는 근처 라인에 미리 밀어 달라고 핑을 찍으세요.',
  mid: '미드는 로밍 싸움이에요. 라인을 먼저 밀어 두고 움직이는 습관, 상대 미드가 사라지면 곧바로 핑을 찍는 것부터.',
  adc: '원딜은 살아 있어야 딜이 나와요. 한타에선 가장 가까운 적부터 치고, 우리 탱커보다 앞에 서지 않는 위치를 지키세요.',
  sup: '서폿은 시야와 동선이에요. 귀환 타이밍을 원딜과 맞추고, 오브젝트 1분 전에 시야를 먼저 잡아 두세요.',
};
const SIDE_TIP = {
  blue: '블루는 선픽 진영이에요. 밴 당하기 어렵고 카운터에 덜 흔들리는 무난한 챔피언을 먼저 잡고, 위험한 픽은 레드 픽을 본 뒤로 미루세요.',
  red: '레드는 마지막 픽 진영이에요. 상대 조합을 보고 카운터·조합 보완 픽을 적극적으로 고르면 이점을 살릴 수 있어요.',
};
const CAT_TXT = {
  lane: { s: ['라인전 압도', '라인전에서 맞라인보다 골드·CS를 꾸준히 더 챙겨요'], w: ['라인전 열세', '맞라인보다 골드·CS를 덜 챙기는 판이 많아요'], fix: (s) => LANE_TIP[s.mainLane] },
  fight: { s: ['교전 지배력', '킬 관여·딜량이 같은 라인 평균을 크게 웃돌아요'], w: ['교전 존재감 부족', '킬 관여·딜량이 같은 라인 평균보다 낮아요'], fix: () => '한타 전에 우리 팀 쪽으로 미리 합류하는 습관이 먼저예요. 혼자 사이드에 있다 늦게 오면 딜할 시간이 사라져요. 스킬은 아끼지 말고 쿨마다 쓰세요.' },
  grow: { s: ['성장 속도', '분당 골드·CS가 같은 라인 평균보다 높아요'], w: ['성장 부족', '분당 골드·CS가 같은 라인 평균보다 낮아요'], fix: () => '웨이브를 끝까지 먹고 귀환하기, 한타가 없을 땐 가까운 사이드 웨이브 정리. 일반 게임에서 10분 CS 70~80개를 목표로 막타 연습을 해 보세요.' },
  vision: { s: ['시야 장악', '시야 점수·와드가 같은 라인 평균보다 높아요'], w: ['시야 관리 부족', '시야 점수·와드가 같은 라인 평균보다 낮아요'], fix: () => '귀환할 때마다 제어 와드 1개, 장신구는 쿨이 돌면 바로. 용·바론 1분 전에 강가 시야를 먼저 잡는 습관이 가장 효과가 커요.' },
  live: { s: ['생존 능력', '같은 라인 평균보다 잘 죽지 않아요'], w: ['잦은 데스', '같은 라인 평균보다 자주, 오래 죽어요'], fix: () => '상대 정글·서폿이 미니맵에 안 보이면 라인을 당겨 서고, 시야 없는 곳으로 먼저 들어가지 마세요. 데스 1개를 줄이는 게 킬 1개보다 값져요.' },
  team: { s: ['팀 기여', '탱킹·CC·팀 힐/보호막·오브젝트 기여가 높아요'], w: ['팀 기여 부족', '탱킹·CC·오브젝트 기여가 같은 라인 평균보다 낮아요'], fix: () => '오브젝트 싸움에 먼저 도착해 자리를 잡고, CC기는 우리 딜러가 따라올 수 있을 때 쓰세요. 이겼을 때 포탑·용으로 이득을 바꾸는 콜을 해 보세요.' },
};
const CAT_LANE = {
  sup: { fight: { s: ['교전 합류', '킬 관여·CC로 싸움을 여는 횟수가 같은 라인 평균을 크게 웃돌아요'], w: ['교전 합류 부족', '킬 관여·CC 기여가 같은 라인 평균보다 낮아요'], fix: () => '원딜 옆에만 있기보다 정글과 함께 미드·강가로 움직여 싸움을 먼저 열어 보세요.' } },
  jg: { lane: { s: ['정글 주도권', '상대 정글보다 골드·CS를 꾸준히 더 챙겨요'], w: ['정글 주도권 열세', '상대 정글보다 골드·CS를 덜 챙기는 판이 많아요'], fix: (s) => LANE_TIP[s.mainLane] } },
};
// ---------- 라인별 코멘트(2026-12-17, 분석관 총평 아래): 라인마다 그 라인의 핵심 지표(LANE_KEYS)로만 말한다 ----------
const LP = { // [강점 문장, 약점 문장]
  laneG: ['라인전에서 골드 우위를 꾸준히 가져가요', '라인전 골드에서 밀리는 판이 많아요'],
  laneC: ['CS 싸움에서 맞라인보다 앞서요', 'CS 싸움에서 맞라인에게 밀려요'],
  tankpm: ['앞라인에서 피해를 잘 받아 줘요', '앞라인으로 받아 주는 피해가 적어요'],
  turpm: ['포탑을 잘 밀어 사이드 압박이 좋아요', '포탑 압박이 약한 편이에요'],
  cspm: ['파밍이 안정적이에요', '파밍 속도가 느린 편이에요'],
  dthpm: ['잘 죽지 않아요', '데스가 잦은 편이에요'],
  kp: ['싸움마다 빠짐없이 합류해요', '싸움 합류가 늦는 편이에요'],
  objpm: ['용·전령·바론 같은 오브젝트를 잘 챙겨요', '오브젝트 기여가 적은 편이에요'],
  jkpm: ['정글링 동선이 효율적이에요', '정글링 효율이 아쉬워요'],
  vpm: ['시야를 넉넉하게 밝혀요', '시야 점수가 낮은 편이에요'],
  ccpm: ['CC로 싸움을 잘 열어 줘요', 'CC 기여가 적은 편이에요'],
  dpm: ['딜을 많이 넣어 줘요', '딜량이 아쉬운 편이에요'],
  dmgSh: ['팀 딜을 책임지는 비중이 커요', '팀 안 딜 비중이 낮은 편이에요'],
  eff: ['번 골드에 비해 딜 효율이 좋아요', '골드에 비해 딜 효율이 아쉬워요'],
  wpm: ['와드를 부지런히 깔아요', '와드 설치가 적은 편이에요'],
  wkpm: ['상대 와드를 잘 지워요', '상대 와드 제거가 적은 편이에요'],
  utilpm: ['힐·보호막으로 아군을 잘 지켜 줘요', '힐·보호막 기여가 적은 편이에요'],
};
const LROLE = { top: '사이드를 버티고 미는 자리', jg: '판을 짜고 오브젝트를 챙기는 자리', mid: '딜과 합류를 함께 책임지는 자리', adc: '후반 딜을 책임지는 자리', sup: '시야와 아군 보호를 맡는 자리' };
const LFIX = { laneG: '초반 3분은 CS만 챙기고 상대 정글 위치를 확인한 뒤 싸워 보세요', laneC: '막타 연습과 웨이브 관리에 신경 써 보세요', tankpm: '한타 때 한 발 앞에서 시선을 끌어 주세요', turpm: '라인을 밀었으면 포탑에 평타 몇 대를 더 넣고 빠지세요', cspm: '귀환 전에 웨이브를 다 먹고 가는 습관을 들여 보세요', dthpm: '시야 없는 곳 진입을 줄이고 상대 정글 위치부터 확인하세요', kp: '미니맵을 자주 보고 싸움 10초 전에 미리 움직여 보세요', objpm: '오브젝트 1분 전에는 근처에서 준비해 두세요', jkpm: '캠프 사이 동선을 줄이고 쉬는 시간 없이 돌아 보세요', vpm: '귀환할 때마다 제어 와드를 하나씩 사 두세요', ccpm: '싸움 시작 신호를 CC로 먼저 걸어 보세요', dpm: '한타 때 앞 대상보다 닿는 대상을 꾸준히 때려 보세요', dmgSh: '안전한 거리에서 오래 딜을 넣는 데 집중해 보세요', eff: '코어 아이템 완성 시점을 앞당겨 보세요', wpm: '장신구 와드는 쿨마다 바로 쓰세요', wkpm: '렌즈로 바꾸고 강가·정글 입구 와드를 지워 보세요', utilpm: '싸움 직전 아군에게 보호막·힐을 먼저 걸어 주세요' };
export function laneNotes(st, id) {
  const s = st.P[id]; if (!s) return [];
  const seed = id + '|' + (st.lastDay || '');
  return LANES.filter((l) => s.lanes[l].g >= 3).sort((a, b) => (b === s.mainLane) - (a === s.mainLane) || s.lanes[b].g - s.lanes[a].g).slice(0, 3).map((l) => { // 주라인 먼저, 그다음 판수 순 · 최대 3개
    const R = laneReport(st, id, l), L = s.lanes[l], wr = Math.round((L.w / L.g) * 100), nm = LANE_NAME[l], out = [];
    const it = (R.items || []).filter((x) => x.p !== null), good = it.filter((x) => x.p >= 62).sort((a, b) => b.p - a.p), bad = it.filter((x) => x.p <= 35).sort((a, b) => a.p - b.p);
    if (!R.A || R.A.n < 2) {
      out.push(wr >= 58 ? `${nm}에서는 결과가 좋아요. 리플레이가 쌓이면 라인 지표로 이유를 짚어 드릴게요.` : wr <= 42 ? `${nm} 승률이 낮은 편이에요. 리플레이가 쌓이면 어디서 밀리는지 짚어 드릴게요.` : `${jo(nm, '은', '는')} ${LROLE[l]}예요. 리플레이가 쌓이면 라인 지표 코멘트가 붙어요.`);
    } else {
      if (good[0]) out.push(`${pick(['특히 ', '무엇보다 ', ''], seed + l)}${LP[good[0].k]?.[0] || good[0].name + '이 좋아요'}(${good[0].name} 상위 ${topPct(good[0].p)}%).` + (good[1] ? ` ${LP[good[1].k]?.[0] || ''}.` : ''));
      else out.push(`${nm} 핵심 지표가 고르게 평균 근처예요.`);
      if (bad[0]) out.push(`다만 ${LP[bad[0].k]?.[1] || bad[0].name + '이 아쉬워요'}(하위 ${bad[0].p || 1}%). ${LFIX[bad[0].k] || ''}${LFIX[bad[0].k] ? '.' : ''}`.trim());
      else if (good.length >= 2) out.push(`${LROLE[l]}에서 제 몫 이상을 해 주고 있어요.`);
    }
    const V = vsOpp(st, id, l), hi = V.groups?.find((x) => x.k === 'hi');
    if (hi && hi.g >= 3 && hi.wr !== null) out.push(hi.wr >= 55 ? `강한 상대를 만나도 ${hi.g}판 승률 ${Math.round(hi.wr)}%로 밀리지 않아요.` : hi.wr <= 30 ? `강한 상대를 만난 ${hi.g}판은 승률 ${Math.round(hi.wr)}%로 고전했어요.` : '');
    return { l, g: L.g, w: L.w, wr, grade: R.grade || null, text: out.filter(Boolean).join(' ') };
  });
}
export const AXES = [['ovr', '실력', 'OVR'], ['wr', '승률', '승률'], ['form', '폼', '최근 10판 승률'], ['clutch', '역전력', '열세 예상 경기 승률'], ['stable', '안정감', '우세 예상 경기 승률'], ['pool', '챔프 폭', '챔피언 가짓수']];
const GRADES = [[85, 'S'], [65, 'A'], [40, 'B'], [20, 'C'], [0, 'D']];
// 세부 지표 하나의 등급(리그·라인 백분위 기준, 종합 등급과 같은 기준: S 85 · A 65 · B 40 · C 20 이상)
export const gradeOf = (p) => (p === null || p === undefined ? null : GRADES.find(([t]) => p >= t)[1]);
// 핵심 스탯 등급: 리플레이 3판 이상 선수끼리 비교. 라인마다 기준이 다른 값은 라인 보정 지수(idx)로 비교해 공정하게
const SF = { n2: (v) => v.toFixed(2), n1: (v) => v.toFixed(1), p: (v) => `${Math.round(v * 100)}%`, i: (v) => Math.round(v).toLocaleString(), rt: (v) => `${Math.round(v * 100)}:${100 - Math.round(v * 100)}` };
const IXS = (k) => (A) => (A.idx[k] === null || A.idx[k] === undefined ? '' : `평균 대비 ${Math.round(A.idx[k])}`);
export const STAT_KEYS = [
  ['inb', '평균 인분', (A) => A.inb, SF.n2, (A) => A.inb, (A) => `판별 평균 ${A.rank.toFixed(1)}위`],
  ['kda', 'KDA', (A) => A.kda, SF.n2, (A) => A.idx.kda, (A) => `${A.k.toFixed(1)} / ${A.d.toFixed(1)} / ${A.a.toFixed(1)}`],
  ['kp', '킬 관여', (A) => A.v.kp, SF.p, (A) => A.idx.kp, IXS('kp')],
  ['dmgSh', '팀 내 딜 비중', (A) => A.v.dmgSh, SF.p, (A) => A.idx.dmgSh, IXS('dmgSh')],
  ['dpm', '분당 딜', (A) => A.v.dpm, SF.i, (A) => A.idx.dpm, IXS('dpm')],
  ['gpm', '분당 골드', (A) => A.v.gpm, SF.i, (A) => A.idx.gpm, IXS('gpm')],
  ['cspm', '분당 CS', (A) => A.v.cspm, SF.n1, (A) => A.idx.cspm, IXS('cspm')],
  ['vpm', '분당 시야', (A) => A.v.vpm, SF.n2, (A) => A.idx.vpm, IXS('vpm')],
  ['dthpm', '분당 데스', (A) => A.v.dthpm, SF.n2, (A) => A.idx.dthpm, (A) => (A.idx.dthpm === null ? '' : `평균 대비 ${Math.round(A.idx.dthpm)}(높을수록 덜 죽음)`)],
  ['laneG', '맞라인 골드', (A) => A.v.laneG, SF.rt, (A) => A.v.laneGa, () => '맞라인 = 50:50 · 등급은 상대 수준 보정 후'],
  ['mvpR', 'MVP 비율', (A) => A.mvp / A.n, SF.p, (A) => A.mvp / A.n, (A) => `MVP ${A.mvp} · ACE ${A.ace} · ${A.n}판`],
];
// 핵심 스탯 판수 보정의 기준(백분위에 쓰는 값의 리그 평균 꼴): 라인 보정 지수 = 100, 인분 = 1, 맞라인 = 50:50, MVP = 10판에 1번
const SG_MU = { inb: 1, laneG: 0.5, mvpR: 0.1 }, SG_K = 5;
export const sgMu = (k) => SG_MU[k] ?? 100;
// 최근 추세: 리플레이 기록 최근 10판 vs 그 전(5판 이상일 때만)
export function trendAgg(st, id, lane = '') {
  const o = memo(st); (o.tr ||= {}); const key = id + '|' + lane;
  if (key in o.tr) return o.tr[key];
  const P = perf(st), rs = (P.byPid[id] || []).filter((r) => !lane || r.lane === lane);
  return (o.tr[key] = rs.length >= 15 ? { r: aggRows(rs.slice(-10), P.LA), p: aggRows(rs.slice(0, -10), P.LA) } : null);
}
// 표본 신뢰도: 30판↑ 높음 · 12판↑ 보통 · 그 아래 낮음(참고용)
export const conf = (n) => ({ n, lv: n >= 30 ? 'hi' : n >= 12 ? 'mid' : 'lo' });
export function statGrades(st, id) {
  const o = memo(st); (o.sg ||= {});
  if (o.sg[id]) return o.sg[id];
  const A = agg(st, id); if (!A) return (o.sg[id] = []);
  const peers = (o.sgPeers ||= Object.keys(perf(st).byPid).map((pid) => agg(st, pid)).filter((x) => x && x.n >= 3));
  const T = trendAgg(st, id), ok = (x) => x !== null && x !== undefined && !Number.isNaN(x);
  return (o.sg[id] = STAT_KEYS.map(([k, label, val, fmt, pv, sub]) => {
    const v = val(A), c = conf(A.n), mu = sgMu(k), me = shrink(pv(A), A.n, mu, SG_K);
    if (v === null || v === undefined || Number.isNaN(v)) return { k, label, val: '—', sub: '', p: null, g: null, c };
    const arr = peers.map((x) => shrink(pv(x), x.n, mu, SG_K)).filter(ok), raw = peers.map(val).filter(ok);
    let p = null; if (arr.length >= 3 && me !== null && me !== undefined) { let b = 0, t = 0; for (const x of arr) { if (x < me) b++; else if (x === me) t++; } p = Math.round(((b + t / 2) / arr.length) * 100); }
    let tr = null; if (T) { const a = val(T.r), b = val(T.p); if (a !== null && b !== null && a !== undefined && b !== undefined && !Number.isNaN(a) && !Number.isNaN(b)) tr = { d: a - b, rel: b ? (a - b) / Math.abs(b) : 0, txt: fmt(Math.abs(a - b)).replace(/:\d+$/, '') }; }
    return { k, label, val: fmt(v), sub: sub(A), p, g: gradeOf(p), c, dist: arr, me, lower: false, worse: k === 'dthpm', tr, fmt, raw, rv: v, rawLower: k === 'dthpm', pm: pv(A), pa: me, mu, K: SG_K };
  }));
}
// 기대 승수: 경기 전 예상 승률(그때 라인 점수로 본 우리 팀 승률)의 합 vs 실제 승수. 운으로 설명되는 폭 = ±2 표준편차
export function expected(st, id) {
  const G = myGames(st, id); if (G.length < 5) return null;
  let exp = 0, act = 0, vr = 0; const ser = [];
  for (const g of G) { exp += g.myP; vr += g.myP * (1 - g.myP); act += g.win ? 1 : 0; ser.push({ d: act - exp, band: 2 * Math.sqrt(vr) }); }
  const sd = Math.sqrt(vr), diff = act - exp, M = metrics(st, id);
  return { n: G.length, exp, act, diff, sd, z: sd ? diff / sd : 0, ser, p: pctile(st, 'exceed', adj(M, 'exceed')), dist: league(st).ms.map((m) => adj(m, 'exceed')).filter((x) => x !== null && x !== undefined), me: adj(M, 'exceed'), raw: M.exceed };
}
// 승리 공식: 이긴 판과 진 판의 핵심 스탯 차이(상대 차이가 큰 순)
export function winGap(st, id) {
  const P = perf(st), rs = P.byPid[id] || [], w = rs.filter((r) => r.win), l = rs.filter((r) => !r.win);
  if (w.length < 3 || l.length < 3) return null;
  const aw = aggRows(w, P.LA), al = aggRows(l, P.LA);
  const out = STAT_KEYS.filter(([k]) => k !== 'mvpR' && k !== 'inb').map(([k, label, val, fmt]) => {
    const a = val(aw), b = val(al); if (a === null || b === null || a === undefined || b === undefined || Number.isNaN(a) || Number.isNaN(b)) return null;
    const base = (Math.abs(a) + Math.abs(b)) / 2 || 1, rel = (a - b) / base;
    return { k, label, w: fmt(a), l: fmt(b), rel: k === 'dthpm' ? -rel : rel, raw: [a, b] };
  }).filter(Boolean).sort((x, y) => Math.abs(y.rel) - Math.abs(x.rel));
  return { nw: w.length, nl: l.length, items: out.slice(0, 5) };
}

// 챔피언별 리포트: 챔피언마다 판수·승률·예상 대비 승수(모든 경기) + 인분·KDA·6대 지표(리플레이). 등급 = 리그 전체 '선수×챔피언'(3판↑)
// 가운데 백분위(승률은 50%로 가상 5판, 인분은 1.00으로 가상 3판 당긴 값), 두 가지가 다 있으면 평균. 한 줄 평은 '평소의 나'와 비교
const CH_K = { wr: 5, inb: 3 };
const chShr = (w, g, ib, n) => ({ wr: ((w + CH_K.wr * 0.5) / (g + CH_K.wr)) * 100, inb: ib === null || ib === undefined ? null : (n * ib + CH_K.inb) / (n + CH_K.inb) });
function chPool(st) {
  const o = memo(st); if (o.chPool) return o.chPool;
  const P = perf(st), wr = [], inb = [];
  for (const s of st.list) for (const [c, x] of Object.entries(s.champs || {})) {
    if (x.g < 3) continue;
    const rs = (P.byPid[s.id] || []).filter((r) => r.champ === c), v = chShr(x.w, x.g, rs.length ? mean(rs.map((r) => r.inb)) : null, rs.length);
    wr.push(v.wr); if (v.inb !== null) inb.push(v.inb);
  }
  return (o.chPool = { wr, inb });
}
const pIn = (arr, v) => { if (arr.length < 5 || v === null || v === undefined) return null; let b = 0, t = 0; for (const x of arr) { if (x < v) b++; else if (x === v) t++; } return Math.round(((b + t / 2) / arr.length) * 100); };
export function champReport(st, id) {
  const o = memo(st); (o.chr ||= {}); if (o.chr[id]) return o.chr[id];
  const G = myGames(st, id), P = perf(st), LA = P.LA, pool = chPool(st), me = agg(st, id), by = {};
  for (const g of G) if (g.champ) (by[g.champ] ||= []).push(g);
  const allWr = G.length ? (wins(G) / G.length) * 100 : null;
  const out = Object.entries(by).map(([c, gs]) => {
    const g = gs.length, w = wins(gs), wr = (w / g) * 100, ex = gs.reduce((a, x) => a + (x.win ? 1 : 0) - x.myP, 0);
    const rs = gs.map((x) => x.pf).filter(Boolean), A = rs.length ? aggRows(rs, LA) : null, sv = chShr(w, g, A ? A.inb : null, rs.length);
    const pw = pIn(pool.wr, sv.wr), pi = A ? pIn(pool.inb, sv.inb) : null, ps = [pw, pi].filter((x) => x !== null);
    const p = ps.length ? Math.round(mean(ps)) : null;
    const lanes = {}; for (const x of gs) lanes[x.lane] = (lanes[x.lane] || 0) + 1;
    const lane = Object.entries(lanes).sort((a, b) => b[1] - a[1])[0][0];
    const last = gs.slice(-5).map((x) => ({ win: x.win, id: x.m.id, inb: x.pf ? x.pf.inb : null }));
    return { c, g, w, wr, ex, A, n: rs.length, p, g8: gradeOf(p), pw, pi, lane, last, conf: conf(g), say: '' };
  }).sort((a, b) => b.g - a.g || b.w - a.w);
  for (const x of out) x.say = chSay(x, allWr, me);
  return (o.chr[id] = { list: out, allWr, me, kinds: out.length });
}
function chSay(x, allWr, me) {
  const c = x.c, d = allWr === null ? 0 : x.wr - allWr, A = x.A, tx = [];
  if (x.g < 3) return `아직 ${x.g}판${x.g === 1 ? `이라 ${x.w ? '이긴' : '진'} 기록 하나뿐이에요` : `에 ${x.w}승이라 참고만 해 주세요`}.`;
  if (d >= 10) tx.push(`${jo(c, '을', '를')} 잡으면 승률이 ${r0(x.wr)}%로 평소(${r0(allWr)}%)보다 ${r0(d)}%p 높아요.`);
  else if (d <= -10) tx.push(`${jo(c, '은', '는')} 승률이 ${r0(x.wr)}%로 평소(${r0(allWr)}%)보다 ${r0(-d)}%p 낮아요.`);
  else if (d >= 5) tx.push(`${c} 승률은 ${r0(x.wr)}%로 평소(${r0(allWr)}%)보다 조금 높아요.`);
  else if (d <= -5) tx.push(`${c} 승률은 ${r0(x.wr)}%로 평소(${r0(allWr)}%)보다 조금 낮아요.`);
  else tx.push(`${c} 승률은 ${r0(x.wr)}%로 평소와 비슷해요.`);
  if (x.ex >= 1.5) tx.push(`팀 전력으로 본 예상보다 ${x.ex.toFixed(1)}승 더 거뒀어요.`);
  else if (x.ex <= -1.5) tx.push(`팀 전력으로 본 예상보다 ${(-x.ex).toFixed(1)}승 덜 거뒀어요.`);
  if (A && x.n >= 2 && me) {
    const cs = CATS.map(([k, nm]) => ({ nm, v: A.cat[k], b: me.cat[k] })).filter((y) => y.v !== null && y.v !== undefined && y.b).map((y) => ({ ...y, r: y.v / y.b - 1 }));
    const hi = [...cs].sort((a, b) => b.r - a.r)[0], lo = [...cs].sort((a, b) => a.r - b.r)[0];
    const ib = A.inb - me.inb;
    if (ib >= 0.08) tx.push(`평균 ${A.inb.toFixed(2)}인분으로 평소보다 몫을 더 해내요.`);
    else if (ib <= -0.08) tx.push(`평균 ${A.inb.toFixed(2)}인분으로 평소보다 존재감이 줄어요.`);
    if (hi && hi.r >= 0.08 && lo && lo.r <= -0.08 && hi !== lo) tx.push(`${jo(hi.nm, '은', '는')} 평소보다 좋지만 ${jo(lo.nm, '은', '는')} 아쉬워요.`);
    else if (hi && hi.r >= 0.08) tx.push(`특히 ${jo(hi.nm, '이', '가')} 평소보다 돋보여요.`);
    else if (lo && lo.r <= -0.08) tx.push(`${jo(lo.nm, '이', '가')} 평소보다 낮은 편이에요.`);
  }
  if (x.g < 6) tx.push(`${x.g}판이라 조금 더 지켜볼 필요가 있어요.`);
  return tx.join(' ');
}

export function analyze(st, id) {
  const o = memo(st); (o.an ||= {});
  if (o.an[id]) return o.an[id];
  const M = metrics(st, id), L = league(st), s = M.s, G = M.G, n = M.n, A = M.A, str = [], wk = [];
  const P = st.P, nm = (x) => P[x]?.name || '?', lgSit = (k) => L.sit[k], sideN = { blue: '블루', red: '레드' }, seed = id + '|' + (st.lastDay || '');
  const push = (arr, x) => arr.push(x);

  // A) 플레이 지표(리플레이) — 6대 지표 백분위
  const cat = {};
  for (const [k, label] of CATS) cat[k] = { k, label, v: M['c_' + k] ?? null, p: pctile(st, 'c_' + k, adj(M, 'c_' + k) ?? null) };
  if (A && A.n >= 3) {
    for (const [k] of CATS) {
      // 2026-12-17 라인 특성: 서폿 주력은 성장(골드·CS)을 강점·약점으로 안 다루고, 교전은 딜 대신 킬 관여·CC로 말한다
      if (k === 'grow' && s.mainLane === 'sup') continue;
      const c = cat[k], T = (CAT_LANE[s.mainLane] || {})[k] || CAT_TXT[k]; if (c.p === null) continue;
      const vs = k === 'lane' ? `맞라인 대비 ${r0(c.v)}` : `라인 평균 대비 ${r0(c.v)}`;
      if (c.p >= 78) push(str, { ic: 'bolt', k: 'c' + k, t: T.s[0], ev: `상위 ${topPct(c.p)}% · ${vs}`, body: `${T.s[1]}. 리플레이 ${A.n}판 기준이에요.`, z: (c.p - 50) / 22 + 0.3, bar: { me: c.p, lg: 50, raw: true } });
      else if (c.p <= 22) push(wk, { ic: 'alert', k: 'c' + k, t: T.w[0], ev: `하위 ${c.p || 1}% · ${vs}`, body: `${T.w[1]}. 리플레이 ${A.n}판 기준이에요.`, z: (50 - c.p) / 22 + 0.3, fix: T.fix(s), bar: { me: c.p, lg: 50, raw: true } });
    }
    // N인분·MVP·기복·팀운
    const pi = pctile(st, 'inb', adj(M, 'inb'));
    if (pi !== null && pi >= 75) push(str, { ic: 'crown', k: 'inb', t: '팀의 중심', ev: `평균 ${A.inb.toFixed(2)}인분 · MVP ${A.mvp}회`, body: `리플레이 ${A.n}판 평균 ${A.inb.toFixed(2)}인분으로 리그 상위 ${topPct(pi)}%예요.${A.mvp ? ` MVP도 ${A.mvp}번 가져갔어요.` : ''}`, z: (pi - 50) / 20 + 0.4 });
    else if (pi !== null && pi <= 25) push(wk, { ic: 'users', k: 'inb', t: '존재감 부족', ev: `평균 ${A.inb.toFixed(2)}인분`, body: `리플레이 ${A.n}판 평균 ${A.inb.toFixed(2)}인분으로 리그 하위 ${pi || 1}%예요. 팀 안 비중(킬 관여·딜·골드·시야)이 전반적으로 낮아요.`, z: (50 - pi) / 20 + 0.3, fix: '모스트 챔피언 2~3개로 좁혀 판마다 할 일을 분명히 해 보세요. 캐리형이 아니어도 시야·CC·오브젝트로 인분을 채울 수 있어요.' });
    if (A.n >= 6 && A.inbW !== null && A.inbL !== null && A.inbW - A.inbL >= 0.45) push(wk, { ic: 'scale', k: 'swing', t: '진 판의 존재감', ev: `이긴 판 ${A.inbW.toFixed(2)} · 진 판 ${A.inbL.toFixed(2)}인분`, body: `이긴 판과 진 판의 인분 차이가 ${jo((A.inbW - A.inbL).toFixed(2), '으로', '로')} 커요. 흐름이 기울면 손을 놓는 편이에요.`, z: (A.inbW - A.inbL) * 2, fix: '지고 있을 때일수록 CS·시야처럼 확실한 것부터 챙기세요. 역전은 상대가 실수한 한 번의 한타에서 나와요.' });
    if (A.n >= 6 && A.inbSd <= 0.25 && A.inb >= 0.95) push(str, { ic: 'shield', k: 'steady', t: '기복 없는 플레이', ev: `인분 편차 ${A.inbSd.toFixed(2)}`, body: `판마다 인분 편차가 작아요(평균 ${A.inb.toFixed(2)}). 어떤 판이든 제 몫은 해 주는 선수예요.`, z: 1.2 });
    if (A.unlucky >= 3 && A.unlucky / A.n >= 0.15) push(str, { ic: 'flame', k: 'unlucky', t: '외로운 캐리', ev: `1.2인분 이상 하고 진 판 ${A.unlucky}회`, body: `혼자 1.2인분 넘게 하고도 진 판이 ${A.unlucky}번이에요. 결과보다 내용이 좋은 편이라 승률이 실력을 다 못 보여 줘요.`, z: 0.9 + A.unlucky / A.n });
    if (A.bus >= 3 && A.bus / Math.max(1, A.win) >= 0.35) push(wk, { ic: 'users', k: 'bus', t: '이긴 판의 비중', ev: `0.8인분 미만 승리 ${A.bus}회`, body: `이긴 ${A.win}판 중 ${A.bus}판은 0.8인분 미만이었어요. 이기는 판에서도 비중을 더 가져갈 여지가 있어요.`, z: 0.8 + A.bus / Math.max(1, A.win), fix: '이기고 있을 때 오브젝트·포탑 쪽으로 먼저 움직여 팀 이득을 직접 만드는 습관을 들여 보세요.' });
  }

  // B) 결과 지표
  const B = M.sit.blue, R = M.sit.red;
  if (B.length >= 4 && R.length >= 4) {
    const bw = rate(B), rw = rate(R), df = bw - rw, z = Math.abs(df) / Math.sqrt(2500 / B.length + 2500 / R.length);
    if (Math.abs(df) >= 10 && z >= 0.9) {
      const [hi, lo] = df > 0 ? ['blue', 'red'] : ['red', 'blue'], hw = df > 0 ? bw : rw, lw = df > 0 ? rw : bw, hn = df > 0 ? B.length : R.length, ln = df > 0 ? R.length : B.length;
      push(str, { ic: 'flag', k: 'side', t: `${sideN[hi]} 진영 강세`, ev: `${sideN[hi]} ${r0(hw)}% · ${hn}판`, body: `${sideN[hi]} 진영에서 승률 ${r0(hw)}%로 ${sideN[lo]}(${r0(lw)}%)보다 ${r0(Math.abs(df))}%p 높아요.`, z, bar: { me: hw, lg: lgSit(hi) } });
      push(wk, { ic: 'flag', k: 'side', t: `${sideN[lo]} 진영 약세`, ev: `${sideN[lo]} ${r0(lw)}% · ${ln}판`, body: `${sideN[lo]} 진영일 때 승률이 ${r0(lw)}%로 떨어져요(리그 평균 ${r0(lgSit(lo))}%).`, z, fix: SIDE_TIP[lo], bar: { me: lw, lg: lgSit(lo) } });
    }
  }
  const lw = LANES.map((l) => ({ l, g: s.lanes[l].g, w: s.lanes[l].w, r: rate(G.filter((g) => g.lane === l)) })).filter((x) => x.g >= 5);
  const bestL = [...lw].sort((a, b) => b.r - a.r)[0], worstL = [...lw].sort((a, b) => a.r - b.r)[0];
  if (bestL && bestL.r >= 60 && (bestL.r - 50) / SE(bestL.g) >= 1) push(str, { ic: 'crown', k: 'lane', t: `${LANE_NAME[bestL.l]} 장악`, ev: `${LANE_NAME[bestL.l]} ${r0(bestL.r)}% · ${bestL.g}판`, body: `${LANE_NAME[bestL.l]}에서 ${bestL.g}판 ${bestL.w}승, 승률 ${r0(bestL.r)}%를 기록했어요. 팀을 짤 때 이 라인에 두면 가장 믿음직해요.`, z: (bestL.r - 50) / SE(bestL.g), bar: { me: bestL.r, lg: 50 } });
  if (worstL && worstL !== bestL && worstL.r <= 38 && (50 - worstL.r) / SE(worstL.g) >= 1) push(wk, { ic: 'alert', k: 'laneW', t: `${LANE_NAME[worstL.l]} 고전`, ev: `${LANE_NAME[worstL.l]} ${r0(worstL.r)}% · ${worstL.g}판`, body: `${LANE_NAME[worstL.l]}에서 ${worstL.g}판 ${worstL.w}승(${r0(worstL.r)}%)으로 가장 어려워해요.`, z: (50 - worstL.r) / SE(worstL.g), fix: LANE_TIP[worstL.l], bar: { me: worstL.r, lg: 50 } });
  const Mn = M.sit.main, Of = M.sit.off;
  if (Mn.length >= 5 && Of.length >= 4) {
    const df = rate(Mn) - rate(Of), z = Math.abs(df) / Math.sqrt(2500 / Mn.length + 2500 / Of.length);
    if (df >= 15 && z >= 0.9) {
      const offs = LANES.filter((l) => l !== s.mainLane).sort((a, b) => (+s.p.scores?.[b] || 0) - (+s.p.scores?.[a] || 0));
      push(wk, { ic: 'swap', k: 'off', t: '부라인 적응', ev: `부라인 ${r0(rate(Of))}% · ${Of.length}판`, body: `주라인(${r0(rate(Mn))}%)과 부라인(${r0(rate(Of))}%) 승률 차이가 ${r0(df)}%p예요.`, z, fix: `부라인으로 갈 때를 대비해 ${LANE_NAME[offs[0]]}에서 쓸 쉬운 챔피언 1~2개를 정해 두세요. 익숙한 챔피언 하나가 부라인 승률을 가장 빨리 올려요.`, bar: { me: rate(Of), lg: lgSit('off') } });
    } else if (df <= -8 || (rate(Of) >= 55 && Math.abs(df) < 8 && Of.length >= 6)) {
      push(str, { ic: 'swap', k: 'off', t: '라인을 가리지 않는 적응력', ev: `부라인 ${r0(rate(Of))}% · ${Of.length}판`, body: `${df <= -8 ? `부라인 승률이 ${r0(rate(Of))}%로 주라인(${r0(rate(Mn))}%)보다 오히려 높아요` : `부라인에서도 승률 ${r0(rate(Of))}%를 기록했어요(주라인 ${r0(rate(Mn))}%)`}. 라인 지원에서 밀려도 걱정 없는 유형이에요.`, z: 1 + Math.max(0, -df) / 15, bar: { me: rate(Of), lg: lgSit('off') } });
    }
  }
  const pc = pctile(st, 'clutch', adj(M, 'clutch')), ps = pctile(st, 'stable', adj(M, 'stable'));
  if (pc !== null && M.sit.dog.length >= 4) {
    const t = `예상 승률이 낮았던 ${M.sit.dog.length}판에서 ${wins(M.sit.dog)}승(${r0(M.clutch)}%)을 거뒀어요`;
    if (pc >= 75) push(str, { ic: 'bolt', k: 'clutch', t: '언더독 해결사', ev: `역전력 상위 ${topPct(pc)}%`, body: `${t}. 리그 평균 ${r0(lgSit('dog'))}%보다 높아요. 불리한 판을 뒤집는 힘이 있어요.`, z: (pc - 50) / 25, bar: { me: M.clutch, lg: lgSit('dog') } });
    else if (pc <= 25) push(wk, { ic: 'bolt', k: 'clutch', t: '열세 경기 대응력', ev: `역전력 하위 ${pc || 1}%`, body: `${t}. 리그 평균 ${r0(lgSit('dog'))}%보다 낮아요.`, z: (50 - pc) / 25, fix: '불리한 조합일수록 라인에서 버티고 한타·오브젝트 한 번에 승부를 거세요. 초반 무리한 교전으로 차이를 벌리지 않는 게 먼저예요.', bar: { me: M.clutch, lg: lgSit('dog') } });
  }
  if (ps !== null && M.sit.fav.length >= 4) {
    const t = `예상 승률이 높았던 ${M.sit.fav.length}판에서 ${wins(M.sit.fav)}승(${r0(M.stable)}%)을 거뒀어요`;
    if (ps >= 75) push(str, { ic: 'shield', k: 'stable', t: '이길 판을 지키는 힘', ev: `안정감 상위 ${topPct(ps)}%`, body: `${t}. 유리한 판을 놓치지 않는 믿을맨이에요.`, z: (ps - 50) / 25, bar: { me: M.stable, lg: lgSit('fav') } });
    else if (ps <= 25) push(wk, { ic: 'shield', k: 'stable', t: '유리한 판 마무리', ev: `안정감 하위 ${ps || 1}%`, body: `${t}. 리그 평균 ${r0(lgSit('fav'))}%보다 낮아요.`, z: (50 - ps) / 25, fix: '앞서 있을 때 무리한 다이브·끝없는 추격은 금물. 시야를 잡고 용·바론으로 굳히는 운영으로 마무리하세요.', bar: { me: M.stable, lg: lgSit('fav') } });
  }
  if (M.exceed !== null && n >= 8) {
    const z = Math.abs(M.exceed / 10) / (0.5 / Math.sqrt(n));
    if (M.exceed >= 1.2 && z >= 1) push(str, { ic: 'star', k: 'exceed', t: '점수 이상의 실력', ev: `10판당 ${sgn(M.exceed, 1)}승`, body: `라인 점수로 본 예상보다 10판당 ${M.exceed.toFixed(1)}승을 더 거뒀어요. 지금 점수가 실력보다 낮게 잡혀 있을 수 있어요.`, z });
    else if (M.exceed <= -1.2 && z >= 1) push(wk, { ic: 'scale', k: 'exceed', t: '점수 대비 아쉬운 결과', ev: `10판당 ${sgn(M.exceed, 1)}승`, body: `라인 점수로 본 예상보다 10판당 ${Math.abs(M.exceed).toFixed(1)}승을 덜 거뒀어요.`, z, fix: '점수가 높아 강한 상대와 자주 붙는 편이에요. 모스트 챔피언 2~3개로 좁혀 판마다 실력을 고르게 내는 데 집중해 보세요.' });
  }
  const aL = M.sit.afterL, lgL = lgSit('afterL');
  if (aL.length >= 5 && lgL !== null) {
    const r = rate(aL), z = (r - lgL) / SE(aL.length);
    if (r - lgL >= 12 && z >= 1) push(str, { ic: 'flame', k: 'recover', t: '멘탈 회복력', ev: `패배 직후 ${r0(r)}% · ${aL.length}판`, body: `진 다음 판 승률이 ${r0(r)}%로 리그 평균(${r0(lgL)}%)보다 높아요. 지고 나서 곧바로 반등해요.`, z, bar: { me: r, lg: lgL } });
    else if (lgL - r >= 12 && -z >= 1) push(wk, { ic: 'flame', k: 'recover', t: '패배 후 흔들림', ev: `패배 직후 ${r0(r)}% · ${aL.length}판`, body: `진 다음 판 승률이 ${r0(r)}%로 리그 평균(${r0(lgL)}%)보다 낮아요. 연패가 길어지기 쉬워요.`, z: -z, fix: '진 다음 판은 가장 자신 있는 챔피언으로 시작하고, 지난 판 얘기는 잠깐 접어 두세요. 전체 채팅·핑 싸움을 끄는 것도 도움이 돼요.', bar: { me: r, lg: lgL } });
  }
  const E = M.sit.early, La = M.sit.late;
  if (E.length >= 5 && La.length >= 5) {
    const df = rate(La) - rate(E), z = Math.abs(df) / Math.sqrt(2500 / E.length + 2500 / La.length);
    if (df >= 15 && z >= 0.9) push(str, { ic: 'clock', k: 'late', t: '뒷심', ev: `4판째부터 ${r0(rate(La))}%`, body: `그날 4번째 판부터는 승률이 ${r0(rate(La))}%로 올라가요(1~3판 ${r0(rate(E))}%). 몸이 풀릴수록 강해져요.`, z, bar: { me: rate(La), lg: lgSit('late') } });
    else if (df <= -15 && z >= 0.9) push(wk, { ic: 'clock', k: 'late', t: '후반 판 집중력', ev: `4판째부터 ${r0(rate(La))}%`, body: `그날 4번째 판부터 승률이 ${r0(rate(La))}%로 떨어져요(1~3판 ${r0(rate(E))}%).`, z, fix: '3판을 넘기면 판 사이에 3~5분 쉬어 가세요. 피곤할수록 손이 익은 챔피언이 실수를 줄여 줘요.', bar: { me: rate(La), lg: lgSit('late') } });
  }
  if (n >= 15 && M.form !== null && M.wr !== null) {
    const df = M.form - M.wr, z = Math.abs(df) / SE(10);
    if (df >= 15) push(str, { ic: 'rank', k: 'form', t: '최근 상승세', ev: `최근 10판 ${r0(M.form)}%`, body: `최근 10판 승률 ${r0(M.form)}%로 통산(${M.wr}%)보다 ${r0(df)}%p 높아요. 지금이 가장 좋은 흐름이에요.`, z, bar: { me: M.form, lg: M.wr } });
    else if (df <= -15) push(wk, { ic: 'down', k: 'form', t: '최근 부진', ev: `최근 10판 ${r0(M.form)}%`, body: `최근 10판 승률 ${r0(M.form)}%로 통산(${M.wr}%)보다 ${r0(-df)}%p 낮아요.`, z, fix: '아래 최근 경기에서 진 판의 공통점(라인·챔피언·진영)을 찾아보세요. 잘 되던 때의 모스트 챔피언으로 돌아가는 게 가장 빠른 처방이에요.', bar: { me: M.form, lg: M.wr } });
  }
  const ch = Object.entries(s.champs).map(([c, x]) => ({ c, g: x.g, w: x.w, r: (x.w / x.g) * 100 }));
  const bestC = ch.filter((x) => x.g >= 5 && x.r >= 60).sort((a, b) => b.r - a.r || b.g - a.g)[0];
  const worstC = ch.filter((x) => x.g >= 4 && x.r <= 34).sort((a, b) => a.r - b.r || b.g - a.g)[0];
  if (bestC) push(str, { ic: 'champs', k: 'champ', t: `${bestC.c} 필승 카드`, ev: `${bestC.g}판 ${r0(bestC.r)}%`, body: `${jo(bestC.c, '으로', '로')} ${bestC.g}판 ${bestC.w}승, 승률 ${r0(bestC.r)}%를 기록했어요. 중요한 판에 꺼낼 확실한 카드예요.`, z: (bestC.r - 50) / SE(bestC.g), champ: bestC.c });
  if (worstC) {
    const alt = ch.filter((x) => x.g >= 3 && x.r >= 55 && x.c !== worstC.c).sort((a, b) => b.r - a.r)[0];
    push(wk, { ic: 'champs', k: 'champW', t: `${worstC.c} 승률 부진`, ev: `${worstC.g}판 ${r0(worstC.r)}%`, body: `${jo(worstC.c, '은', '는')} ${worstC.g}판 ${worstC.w}승(${r0(worstC.r)}%)으로 성적이 낮아요.`, z: (50 - worstC.r) / SE(worstC.g), champ: worstC.c,
      fix: `${jo(worstC.c, '은', '는')} 일반 게임에서 몇 판 더 연습한 뒤 꺼내고, 내전에선 ${alt ? `${alt.c}(승률 ${r0(alt.r)}%)` : '손에 익은 모스트 챔피언'}부터 고르세요.` });
  }
  const pp = pctile(st, 'pool', M.pool);
  if (pp !== null && n >= 10) {
    if (pp >= 80) push(str, { ic: 'champs', k: 'pool', t: '넓은 챔피언 폭', ev: `${M.pool}종 · 상위 ${topPct(pp)}%`, body: `지금까지 ${M.pool}가지 챔피언을 썼어요. 밴·카운터에 잘 흔들리지 않아요.`, z: (pp - 50) / 25 });
    else if (pp <= 20) push(wk, { ic: 'champs', k: 'pool', t: '좁은 챔피언 폭', ev: `${M.pool}종 · 하위 ${pp || 1}%`, body: `${n}판 동안 ${M.pool}가지 챔피언만 썼어요. 모스트가 밴 당하면 크게 흔들릴 수 있어요.`, z: (50 - pp) / 25, fix: `${LANE_NAME[s.mainLane]}에서 쓸 예비 챔피언을 2개 정해 일반 게임에서 연습해 두세요. 모스트와 비슷한 성향이면 익히기 쉬워요.` });
  }
  str.sort((a, b) => b.z - a.z); wk.sort((a, b) => b.z - a.z);

  // 결과 능력치(백분위)·등급
  const ax = AXES.map(([k, label, desc]) => ({ k, label, desc, v: M[k], p: pctile(st, k, adj(M, k)) }));
  const have = ax.filter((a) => a.p !== null), catHave = Object.values(cat).filter((x) => x.p !== null);
  const all = [...have.map((a) => a.p), ...catHave.map((x) => x.p)];
  const comp = n >= 5 && all.length >= 3 ? mean(all) : null;
  const grade = comp === null ? null : GRADES.find(([t]) => comp >= t)[1];
  // 플레이 스타일 이름
  const tags = [];
  const catTop = [...catHave].sort((a, b) => b.p - a.p)[0];
  const STYLE = { lane: '라인전 강자', fight: '한타 해결사', grow: '파밍 머신', vision: '시야 설계자', live: '생존 전문가', team: '팀의 방패' };
  const ARCH = { ovr: '에이스', wr: '승리 청부사', form: '상승 기류', clutch: '역전의 명수', stable: '믿을맨', pool: '만능 챔프폭' };
  const topAx = [...have].sort((a, b) => b.p - a.p)[0];
  let arch = '분석 대기';
  if (n >= 5) arch = catTop && catTop.p >= 65 ? `${STYLE[catTop.k]} · ${LANE_NAME[s.mainLane]}` : topAx && topAx.p >= 60 ? `${ARCH[topAx.k]} · ${LANE_NAME[s.mainLane]}` : `밸런스형 ${LANE_NAME[s.mainLane]}`;
  if (A && A.n >= 3) {
    if ((A.v.dmgSh ?? 0) >= 0.27) tags.push('딜러형'); if ((A.v.tankSh ?? 0) >= 0.27) tags.push('탱커형');
    if (A.dmgMix) { if (A.dmgMix.m >= 0.6) tags.push('AP 딜'); else if (A.dmgMix.p >= 0.6) tags.push('AD 딜'); }
    if (A.mvp >= 3 && A.mvp / A.n >= 0.25) tags.push(`MVP ${A.mvp}회`);
    if (A.multi.pk) tags.push(`펜타킬 ${A.multi.pk}회`); else if (A.multi.qk) tags.push(`쿼드라킬 ${A.multi.qk}회`);
    if (cat.vision.p !== null && cat.vision.p >= 80) tags.push('시야 장인');
  }
  if (B.length >= 5 && R.length >= 5) { const df = rate(B) - rate(R); if (df >= 10) tags.push('블루파'); else if (df <= -10) tags.push('레드파'); }
  const most = Object.values(s.champs).sort((a, b) => b.g - a.g)[0];
  if (most && s.champG >= 8 && most.g / s.champG >= 0.4) tags.push('원챔 성향');
  if (s.lanesPlayed >= 4 && n >= 10) tags.push('올라운더');
  if (n >= 8 && s.dawn / n >= 0.3) tags.push('새벽형');
  if (s.maxStreak >= 5) tags.push(`최다 ${s.maxStreak}연승`);
  if (s.masters?.length) tags.push(`${s.masters[0].c} 장인`);
  if (M.exceed !== null && M.exceed >= 1) tags.push('저평가');

  // 총평(자연스러운 문단, 같은 내전 날에는 같은 문장)
  const sum = [];
  if (n < 5) sum.push(`아직 ${n}판뿐이라 본격적인 분석은 조금 미뤄 둘게요. 5판부터 리그 비교, 10판쯤부터 강점과 약점이 또렷해져요.`);
  else {
    const name = s.name, lane = LANE_NAME[s.mainLane], a = str[0], b = wk[0];
    sum.push(pick([
      `${jo(name, '은', '는')} ${n}판 ${wins(G)}승을 기록한 ${lane} 주력이에요.`,
      M.wr === null ? `${n}판을 치른 지금, ${name}님은 ${wins(G)}승 ${n - wins(G)}패를 기록하고 있어요.` : `${n}판을 치른 지금, ${name}님은 승률 ${r0(M.wr)}%${A && A.n >= 3 ? `에 평균 ${A.inb.toFixed(2)}인분을` : '를'} 기록하고 있어요.`,
      `${lane} 주력 ${name}님은 통산 ${n}판에서 ${wins(G)}승을 거뒀어요.`,
    ], seed + 'a'));
    const a1 = a ? a.body.split('. ')[0].replace(/\.+$/, '') : '';
    if (a) sum.push(pick([
      `가장 큰 무기는 ${q(a.t, '이에요', '예요')}(${a.ev}). ${a1}.`,
      `가장 눈에 띄는 건 ${q(a.t, '이에요', '예요')}. ${a1}.`,
      `리포트에서 가장 먼저 짚고 싶은 강점은 ${q(a.t, '이에요', '예요')}. ${a1}.`,
    ], seed + 'b'));
    else sum.push('리그 평균을 크게 웃도는 지표는 아직 없지만, 고르게 평균 근처를 지키고 있어요.');
    if (b) sum.push(pick([
      `반대로 ${q(b.t, '은', '는')} 가장 먼저 손볼 곳이에요(${b.ev}).`,
      `다만 ${q(b.t, '은', '는')} 아쉬운 부분이에요(${b.ev}). 아래 처방전부터 확인해 보세요.`,
      `한 단계 올라서려면 ${q(b.t, '을', '를')} 보완해야 해요(${b.ev}).`,
    ], seed + 'c'));
    else sum.push('뚜렷한 약점이 보이지 않는 게 가장 큰 장점이에요.');
    // 2026-12-17 총평 보강: 두 번째 강점 · 최근 흐름 · 라인 비중 · 한마디
    const a2 = str[1];
    if (a2) sum.push(pick([`${q(a2.t, '도', '도')} 눈여겨볼 만해요(${a2.ev}).`, `여기에 ${q(a2.t, '까지', '까지')} 갖췄어요(${a2.ev}).`], seed + 'd'));
    if (n >= 10 && M.form !== null && M.wr !== null) { const df = M.form - M.wr; sum.push(df >= 10 ? `최근 10판 승률이 ${r0(M.form)}%로 통산보다 높아 흐름이 좋아요.` : df <= -10 ? `최근 10판 승률이 ${r0(M.form)}%로 통산보다 낮아 잠깐 주춤한 상태예요.` : `최근 10판도 통산과 비슷한 ${r0(M.form)}%로 꾸준해요.`); }
    const lp = LANES.filter((l) => s.lanes[l].g).sort((x, y) => s.lanes[y].g - s.lanes[x].g), l0 = lp[0], l1 = lp[1];
    if (l0) { const r = Math.round((s.lanes[l0].g / Math.max(1, s.g)) * 100); sum.push(l1 && s.lanes[l1].g >= 3 ? `경기의 ${r}%를 ${LANE_NAME[l0]}에서 뛰었고, ${LANE_NAME[l1]}에서도 ${s.lanes[l1].g}판을 소화했어요.` : `경기의 ${r}%를 ${LANE_NAME[l0]}에서 뛴 한 우물 스타일이에요.`); }
  }

  // 지난 내전 리뷰
  const review = lastDayReview(st, id, M, seed);
  return (o.an[id] = { M, L, A, cat, str, wk, ax, comp, grade, arch, tags, sum: sum.join(' '), review, lanes: n >= 3 ? laneNotes(st, id) : [] });
}

// 지난 내전(마지막 내전 날) 리뷰: 그날 내 경기만 모아 평소와 비교한다
function lastDayReview(st, id, M, seed) {
  const G = M.G; if (!G.length) return null;
  const day = G[G.length - 1].day, D = G.filter((g) => g.day === day), prevG = G.filter((g) => g.day < day);
  const w = wins(D), dm = D.reduce((a, g) => a + g.dm, 0), pf = D.map((g) => g.pf).filter(Boolean);
  const inb = pf.length ? mean(pf.map((r) => r.inb)) : null, base = M.A && M.A.n ? M.A.inb : null;
  const mvp = pf.filter((r) => r.mvp).length, ace = pf.filter((r) => r.ace).length;
  const best = [...pf].sort((a, b) => b.inb - a.inb)[0];
  const d = derived(st), now = d.rank[id], was = d.prev?.[id];
  const isLast = day === st.lastDay;
  const lines = [];
  const rec = `${D.length}판 ${w}승 ${D.length - w}패`, nD = D.length;
  lines.push(w === nD ? (nD === 1 ? pick(['한 판을 뛰어 이겼어요.', '한 판 출전해 승리를 챙겼어요.'], seed + 'r1') : pick([`${nD}판 전승, 완벽한 하루였어요.`, `${nD}판을 모두 이겼어요.`], seed + 'r1'))
    : w === 0 ? (nD === 1 ? pick(['한 판을 뛰어 아쉽게 졌어요.', '한 판 출전했지만 승리를 놓쳤어요.'], seed + 'r1') : pick([`${nD}판을 모두 져서 쉽지 않은 하루였어요.`, `${nD}판 전패로 아쉬움이 큰 날이에요.`], seed + 'r1'))
    : w * 2 > D.length ? pick([`${rec}, 이기는 날이었어요.`, `${rec}로 기분 좋게 마무리했어요.`, `${rec}. 승리가 더 많았던 하루예요.`], seed + 'r1')
    : w * 2 < D.length ? pick([`${rec}, 쉽지 않은 하루였어요.`, `${rec}로 아쉬움이 남는 날이에요.`, `${rec}. 패배가 조금 더 많았어요.`], seed + 'r1')
      : `${rec}, 반반으로 끝났어요.`);
  if (inb !== null && base !== null && pf.length >= 1) {
    const df = inb - base;
    const dd = Math.abs(+inb.toFixed(2) - +base.toFixed(2)).toFixed(2); // 보이는 두 숫자의 차이와 맞춘다
    lines.push(Math.abs(df) < 0.08 ? `평균 ${inb.toFixed(2)}인분으로 평소와 비슷한 활약이었어요.` : df > 0 ? `평균 ${inb.toFixed(2)}인분으로 평소(${base.toFixed(2)})보다 ${dd}인분 더 해냈어요.` : `평균 ${inb.toFixed(2)}인분으로 평소(${base.toFixed(2)})보다 ${dd}인분 적었어요.`);
  }
  if (mvp || ace) lines.push(`${mvp ? `MVP ${mvp}회` : ''}${mvp && ace ? ', ' : ''}${ace ? `ACE ${ace}회` : ''}도 기록했어요.`);
  if (best && best.inb >= 1.2) lines.push(`가장 빛난 판은 ${jo(best.champ || LANE_NAME[best.lane], '으로', '로')} ${best.k}/${best.d}/${best.a}, ${best.inb.toFixed(2)}인분을 해낸 ${best.win ? '승리' : '패배'}였어요.`);
  if (isLast && now && was && now !== was) lines.push(now < was ? `랭킹은 ${was}위에서 ${now}위로 올랐어요.` : `랭킹은 ${was}위에서 ${now}위로 내려갔어요.`);
  lines.push(Math.round(dm) ? `MMR은 ${Math.round(dm) > 0 ? `${Math.round(dm)}점 올랐어요` : `${-Math.round(dm)}점 내려갔어요`}.` : 'MMR은 그대로예요.');
  // 평소와 다른 점 한 가지
  if (prevG.length >= 8) {
    const champs = D.map((g) => g.champ).filter((c) => c && !prevG.some((p) => p.champ === c));
    if (champs.length) lines.push(`처음 꺼낸 챔피언(${[...new Set(champs)].join(', ')})도 있었어요.`);
  }
  return { day, D, w, dm, inb, mvp, ace, text: lines.join(' ') };
}

// 다음 목표: 순위 한 칸 · 승률 5% 단위 · 연승 기록 · 챔피언 장인
export function goals(st, id, An) {
  const d = derived(st), s = st.P[id], out = [], r = d.rank[id], G = An.M.G;
  const avgD = G.length ? G.slice(-20).reduce((a, g) => a + Math.abs(g.dm), 0) / Math.min(20, G.length) : 0;
  if (r > 1 && avgD > 0) {
    const above = d.order[r - 2]; let m = s.mmr; const lim = s.mmr + 800;
    while (m < lim && ovrOf(s.p, m) <= above.ovr) m += 1;
    if (m < lim) { const need = Math.ceil(m - s.mmr), w = Math.max(1, Math.ceil(need / avgD)); out.push({ ic: 'rank', t: `${r - 1}위로 올라서기`, b: `${above.name}님(OVR ${above.ovr})을 넘으려면 MMR +${need}`, v: `약 ${w}승`, p: Math.max(6, Math.min(94, 100 - w * 9)) }); }
  }
  if (s.rg >= 5) {
    const t = Math.min(95, (Math.floor(s.wr / 5) + 1) * 5) / 100, x = Math.ceil((t * s.rg - s.rw) / (1 - t));
    if (x >= 1 && x <= 12) out.push({ ic: 'target', t: `승률 ${Math.round(t * 100)}% 달성`, b: `지금 ${s.wr}% · 남은 판을 연달아 이기면`, v: `${x}연승`, p: Math.max(6, Math.min(94, 100 - x * 8)) });
  }
  if (s.cur >= 1 && s.maxStreak >= 2) {
    const need = s.maxStreak - s.cur + 1;
    out.push({ ic: 'flame', t: '최다 연승 경신', b: `지금 ${s.cur}연승 · 기록 ${s.maxStreak}연승`, v: `${need}승 더`, p: Math.round((s.cur / (s.maxStreak + 1)) * 100) });
  }
  const nearM = Object.entries(s.champs).filter(([c]) => !s.masters?.some((x) => x.c === c)).map(([c, x]) => ({ c, g: x.g, w: x.w })).filter((x) => x.g >= 4 && x.w / x.g >= 0.5).sort((a, b) => b.g - a.g)[0];
  if (nearM) {
    let k = 0; while ((nearM.g + k < 10 || (nearM.w + k) / (nearM.g + k) < 0.6) && k < 20) k++;
    if (k <= 10) out.push({ ic: 'crown', t: `${nearM.c} 장인`, b: `${nearM.g}판 ${nearM.w}승 · 기준 10판·승률 60%`, v: `${k}승 더`, p: Math.round((nearM.g / 10) * 100) });
  }
  return out.slice(0, 4);
}
