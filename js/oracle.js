// ORACLE · 내전 예측 엔진(2026-12-18): 지금까지의 모든 내전 기록으로 배우는 승률 예측 + 팀별 승리 플랜.
// 저장하는 값 없음 — 통계(S.st)가 바뀔 때마다 경기 기록에서 다시 배운다(경기가 하나 저장될 때마다 자동으로 발전).
//
// ① 승률: 라인 점수 예상승률(기록 당시 snap)을 바탕(로그 오즈)으로, 그 위에 네 가지 보정을 경기 순서대로 배운다(Elo처럼 한 판씩, 예측 → 결과 → 고침)
//    진영(블루·레드) · 선수 실력(라인 점수로 설명 안 되는 부분) · 선수×라인 숙련 · 같은 팀 듀오 궁합.
//    각 보정을 얼마나 빨리 배울지(0 = 끔)는 '앞 경기만 보고 다음 경기 맞히기'를 지난 기록 전체에 돌려 가장 잘 맞힌 조합으로 스스로 고른다.
//    보정 하나를 켤 때마다 작은 벌점(복잡도)을 붙여, 운으로 생긴 기록은 꺼진 채 두고 기록이 쌓여 실제로 도움이 될 때 켜진다.
// ② 승리 플랜: 판마다 꾸준히 같게 나오는 스타일 지표(골드·피해 비중, 골드당 피해, 데스 비중, 분당 시야 — 2026-12-18 분석에서 반반 상관 0.66~0.91)와
//    리그 기록에서 배운 승부처(라인별 '골드가 앞선 팀의 승률')·경기 시간 흐름(유리한 팀이 짧은/긴 경기에서 이긴 비율)·맞대결·듀오(참고)로 만든다.
import { esc, LANES, LANE_NAME, ic } from './core.js';
import { sk } from './stats.js';

const lg = (p) => Math.log(p / (1 - p)), sg = (x) => 1 / (1 + Math.exp(-x)), cl = (p) => Math.min(0.97, Math.max(0.03, p));
const WARM = 15; // 처음 15판은 배우기만(검증 점수에 넣지 않음)
const GRID = { p: [0, 0.04, 0.08, 0.15], l: [0, 0.04, 0.08], d: [0, 0.02, 0.05], s: [0, 0.02] };
const PEN = 0.002, SIG = 1.6; // 보정 하나를 켤 때 붙는 벌점(로그 손실 단위) · 나아진 정도가 흔들림의 몇 배는 돼야 하는지
const GROUPS = [['s', '진영'], ['p', '선수 실력'], ['l', '라인 숙련'], ['d', '듀오 궁합']];
const pairs = (ids) => { const o = []; for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) o.push(ids[i] < ids[j] ? ids[i] + '|' + ids[j] : ids[j] + '|' + ids[i]); return o; };

// 한 가지 학습 속도 조합으로 모든 경기를 순서대로 돌린다. 돌려주는 값: 검증 점수 + 마지막 상태(지금 라인업 예측에 씀)
function run(ms, base, c, keep) {
  const th = {}, tl = {}, td = {}, lv = []; let side = 0, ll = 0, n = 0, hit = 0, hn = 0;
  const tail = []; // 최근 판 적중(맨 끝 30판)
  for (let k = 0; k < ms.length; k++) {
    const m = ms[k], y = m.winner === 'blue' ? 1 : 0;
    let x = base[k] + side;
    const bp = c.d ? pairs(m.blue) : null, rp = c.d ? pairs(m.red) : null;
    for (let i = 0; i < 5; i++) {
      const b = m.blue[i], r = m.red[i], l = LANES[i];
      if (c.p) x += (th[b] || 0) - (th[r] || 0);
      if (c.l) x += (tl[b + l] || 0) - (tl[r + l] || 0);
    }
    if (c.d) { for (const q of bp) x += td[q] || 0; for (const q of rp) x -= td[q] || 0; }
    const p = sg(x);
    if (k >= WARM) {
      const q = -(y ? Math.log(p) : Math.log(1 - p)); ll += q; lv.push(q); n++;
      if (Math.abs(p - 0.5) > 0.005) { hn++; if ((p > 0.5) === !!y) hit++; }
    }
    if (keep) tail.push(Math.abs(p - 0.5) > 0.005 ? ((p > 0.5) === !!y ? 1 : 0) : null);
    const e = y - p;
    side += c.s * e;
    for (let i = 0; i < 5; i++) {
      const b = m.blue[i], r = m.red[i], l = LANES[i];
      if (c.p) { th[b] = (th[b] || 0) + c.p * e; th[r] = (th[r] || 0) - c.p * e; }
      if (c.l) { tl[b + l] = (tl[b + l] || 0) + c.l * e; tl[r + l] = (tl[r + l] || 0) - c.l * e; }
    }
    if (c.d) { for (const q of bp) td[q] = (td[q] || 0) + c.d * e; for (const q of rp) td[q] = (td[q] || 0) - c.d * e; }
  }
  return { ll: n ? ll / n : Math.LN2, lv, n, hit, hn, th, tl, td, side, tail };
}

// ---------- 모델(통계 객체마다 한 번만 계산해 기억) ----------
const CACHE = new WeakMap();
export function oracleModel(st) {
  if (CACHE.has(st)) return CACHE.get(st);
  const ms = st.matches.filter((m) => m.blue?.length === 5 && m.red?.length === 5 && m.blue.every(Boolean) && m.red.every(Boolean));
  const base = ms.map((m) => lg(cl(st.MI[m.id]?.pBlue ?? 0.5)));
  // 학습 속도 조합 고르기: 라인 점수만 쓴 것(모두 끔)보다 판마다 나아진 정도의 평균이 '흔들림(표준오차)의 SIG배 + 켠 보정 수 × PEN'보다 커야 채택.
  // 운으로 생긴 기록에 속지 않게(무작위 결과로 시험: 잘못 켜짐 30번 중 1번 이하) — 채택된 것 중 로그 손실이 가장 작은 조합
  const B0 = run(ms, base, { p: 0, l: 0, d: 0, s: 0 }, false);
  let best = { sc: B0.ll, c: { p: 0, l: 0, d: 0, s: 0 } };
  for (const p of GRID.p) for (const l of GRID.l) for (const d of GRID.d) for (const s of GRID.s) {
    const on = [p, l, d, s].filter(Boolean).length; if (!on) continue;
    const c = { p, l, d, s }, r = run(ms, base, c, false); if (r.n < 20) continue;
    const df = r.lv.map((q, i) => B0.lv[i] - q), mu = df.reduce((a, x) => a + x, 0) / df.length, se = Math.sqrt(df.reduce((a, x) => a + (x - mu) ** 2, 0) / (df.length - 1) / df.length);
    if (mu - SIG * se > PEN * on && r.ll < best.sc - 1e-9) best = { sc: r.ll, c };
  }
  const c = best.c, R = run(ms, base, c, true), B = run(ms, base, { p: 0, l: 0, d: 0, s: 0 }, true);
  const lastN = (t) => { const v = t.slice(-30).filter((x) => x !== null); return v.length ? { a: v.filter(Boolean).length, n: v.length } : null; };
  // 리그에서 배운 흐름 ------------------------------------------------------------
  const SM = ms.filter((m) => m.stats && m.dur > 0 && [...m.blue, ...m.red].every((id) => m.stats[id]));
  // 승부처: 라인마다 '그 라인 골드가 상대보다 많았던 팀'의 승률
  const lev = LANES.map((l, i) => { let w = 0, n = 0; for (const m of SM) { const g = (+m.stats[m.blue[i]].gold || 0) - (+m.stats[m.red[i]].gold || 0); if (!g) continue; n++; if ((g > 0) === (m.winner === 'blue')) w++; } return { l, i, w, n, r: n ? w / n : 0.5 }; });
  // 경기 시간: 라인 점수로 유리한 팀이 30분 전/후에 이긴 비율
  const dur = { s: { w: 0, n: 0 }, l: { w: 0, n: 0 } };
  for (const m of ms) { const pb = st.MI[m.id]?.pBlue ?? 0.5; if (!(m.dur > 0) || Math.abs(pb - 0.5) < 0.01) continue; const o = m.dur < 30 * 60e3 ? dur.s : dur.l; o.n++; if ((pb > 0.5) === (m.winner === 'blue')) o.w++; }
  // 선수 스타일(상세 기록): 팀 골드·피해 비중, 골드당 피해, 데스 비중, 킬 관여, 분당 시야
  const sty = {};
  for (const m of SM) {
    const min = m.dur / 60e3;
    for (const side of ['blue', 'red']) {
      const ids = m[side], sum = (f) => ids.reduce((a, id) => a + (+m.stats[id][f] || 0), 0), tg = sum('gold') || 1, tdm = sum('dmg') || 1;
      const kd = (id, j) => +m.kda?.[id]?.[j] || 0, tk = ids.reduce((a, id) => a + kd(id, 0), 0) || 1, tdd = ids.reduce((a, id) => a + kd(id, 1), 0) || 1;
      for (const id of ids) {
        const x = m.stats[id], o = (sty[id] ||= { n: 0, gs: 0, ds: 0, dpg: 0, dth: 0, kp: 0, vpm: 0 });
        o.n++; o.gs += (+x.gold || 0) / tg; o.ds += (+x.dmg || 0) / tdm; o.dpg += (+x.dmg || 0) / Math.max(1, +x.gold || 0);
        o.dth += kd(id, 1) / tdd; o.kp += (kd(id, 0) + kd(id, 2)) / tk; o.vpm += (+x.vis || 0) / min;
      }
    }
  }
  for (const o of Object.values(sty)) for (const k of ['gs', 'ds', 'dpg', 'dth', 'kp', 'vpm']) o[k] /= o.n;
  // 맞대결(같은 라인 상대) 기록 · 듀오 기록(예상 대비)
  const vs = {}, duo = {};
  for (const m of ms) {
    const pb = st.MI[m.id]?.pBlue ?? 0.5;
    for (let i = 0; i < 5; i++) {
      const a = m.blue[i], b = m.red[i], k = LANES[i] + a + '|' + b, k2 = LANES[i] + b + '|' + a;
      const g = m.stats?.[a] && m.stats?.[b] ? (+m.stats[a].gold || 0) - (+m.stats[b].gold || 0) : null;
      for (const [kk, me, gg] of [[k, m.winner === 'blue', g], [k2, m.winner === 'red', g === null ? null : -g]]) { const o = (vs[kk] ||= { n: 0, w: 0, gn: 0, gd: 0 }); o.n++; if (me) o.w++; if (gg !== null) { o.gn++; o.gd += gg; } }
    }
    for (const [side, pe] of [['blue', pb], ['red', 1 - pb]]) for (const q of pairs(m[side])) { const o = (duo[q] ||= { n: 0, w: 0, ex: 0 }); o.n++; o.ex += pe; if (m.winner === side) o.w++; }
  }
  const model = {
    n: ms.length, sn: SM.length, c, ll: R.ll, base: { ll: B.ll, hit: B.hit, hn: B.hn }, hit: R.hit, hn: R.hn,
    recent: lastN(R.tail), recentBase: lastN(B.tail), th: R.th, tl: R.tl, td: R.td, side: R.side,
    lev, dur, sty, vs, duo, players: new Set(ms.flatMap((m) => [...m.blue, ...m.red])).size, duoN: Object.values(duo).filter((o) => o.n >= 3).length,
  };
  CACHE.set(st, model);
  return model;
}

// ---------- 지금 라인업 읽기 ----------
const nm = (st, id) => esc(st.P[id]?.name || '?');
const jo = (w, a, b) => { const t = w.replace(/<[^>]+>/g, ''), c = t.charCodeAt(t.length - 1) - 0xac00; return w + (c >= 0 && c <= 11171 && c % 28 ? a : b); }; // 받침 있으면 a(은·이·을), 없으면 b
const pc = (x) => Math.round(x * 100);
export function oracleRead(st, d, ev) {
  const M = oracleModel(st), B = d.blue, R = d.red, c = M.c;
  // 승률과 보정별 기여(앞에서부터 하나씩 더해 몇 %p 움직였는지)
  const parts = [['라인 점수', lg(cl(ev.pBlue))]];
  if (c.s) parts.push(['진영', M.side]);
  if (c.p) parts.push(['선수 실력', B.reduce((a, id) => a + (M.th[id] || 0), 0) - R.reduce((a, id) => a + (M.th[id] || 0), 0)]);
  if (c.l) parts.push(['라인 숙련', B.reduce((a, id, i) => a + (M.tl[id + LANES[i]] || 0), 0) - R.reduce((a, id, i) => a + (M.tl[id + LANES[i]] || 0), 0)]);
  if (c.d) parts.push(['듀오 궁합', pairs(B).reduce((a, q) => a + (M.td[q] || 0), 0) - pairs(R).reduce((a, q) => a + (M.td[q] || 0), 0)]);
  let x = 0; const why = [];
  parts.forEach(([t, v], i) => { const p0 = sg(x); x += v; if (i) why.push({ t, v: (sg(x) - p0) * 100 }); });
  const pB = Math.min(0.9, Math.max(0.1, sg(x)));
  return { M, pB, why, blue: plan(st, M, d, ev, 'blue', pB), red: plan(st, M, d, ev, 'red', 1 - pB) };
}

// 팀 하나의 승리 플랜: [{k:'초반'|'중반'|'후반'|'주의'|'참고', t:문장, ev:근거}] + 한 줄 요약
function plan(st, M, d, ev, side, p) {
  const o = side === 'blue' ? 'red' : 'blue', me = d[side], op = d[o], f = side === 'blue' ? 'bs' : 'rs', g = side === 'blue' ? 'rs' : 'bs';
  const out = [], one = [];
  // 초반: 라인 점수 우위가 가장 큰 라인(+ 맞대결 기록)
  const gaps = ev.lanes.map((x, i) => ({ i, l: x.lane, v: x[f] - x[g], id: me[i], oid: op[i] })).sort((a, b) => b.v - a.v);
  const top = gaps[0], low = gaps[gaps.length - 1];
  const vsOf = (x) => M.vs[x.l + x.id + '|' + x.oid];
  if (top.v >= sk(1.5)) {
    const h = vsOf(top), hx = h && h.n >= 2 ? ` · 맞대결 ${h.n}판 ${h.w}승${h.gn ? ` (골드 평균 ${h.gd / h.gn >= 0 ? '+' : ''}${Math.round(h.gd / h.gn).toLocaleString()})` : ''}` : '';
    const bad = h && h.n >= 2 && h.w / h.n < 0.4; // 점수는 앞서도 맞대결 기록이 나쁘면 경고로
    out.push({ k: '초반', t: bad ? `${LANE_NAME[top.l]} ${jo(nm(st, top.id), '이', '가')} 라인 점수 +${top.v.toFixed(1)} 우위지만 이 상대에게 약했어요 — 방심하지 말고 정글과 함께 주도권을 잡아요` : `${LANE_NAME[top.l]} ${jo(nm(st, top.id), '이', '가')} 라인 점수 +${top.v.toFixed(1)} 우위 — 초반 주도권을 잡고 정글이 이 라인부터 굴려요`, ev: `라인 점수${hx}` });
    one.push(`${LANE_NAME[top.l]} 주도`);
  } else if (low.v <= -sk(1.5)) {
    out.push({ k: '초반', t: `${LANE_NAME[low.l]} 라인이 ${Math.abs(low.v).toFixed(1)}점 밀려요 — ${jo(nm(st, low.id), '은', '는')} 무리하지 말고 CS·경험치를 지키며 버텨요`, ev: '라인 점수' });
    one.push('초반 버티기');
  } else {
    out.push({ k: '초반', t: '라인 힘이 고르게 맞서요 — 무리한 싸움보다 CS와 정글 동선 싸움으로 작은 이득을 쌓아요', ev: '라인 점수' });
  }
  // 중반: 리그에서 배운 승부처(골드 우위 → 승률이 가장 높은 라인) — 바텀은 원딜·서폿을 묶어서
  const L = M.lev.filter((x) => x.n >= 10);
  if (L.length) {
    const unit = [...L.filter((x) => x.l !== 'adc' && x.l !== 'sup').map((x) => ({ k: x.l, name: LANE_NAME[x.l], r: x.r, n: x.n, idx: [x.i] }))];
    const bt = L.filter((x) => x.l === 'adc' || x.l === 'sup');
    if (bt.length) unit.push({ k: 'bot', name: '바텀', r: bt.reduce((a, x) => a + x.r, 0) / bt.length, n: Math.min(...bt.map((x) => x.n)), idx: bt.map((x) => x.i) });
    unit.sort((a, b) => b.r - a.r);
    const u = unit[0], edge = u.idx.reduce((a, i) => a + ev.lanes[i][f] - ev.lanes[i][g], 0) / u.idx.length;
    const who = u.idx.map((i) => nm(st, me[i])).join('·');
    if (edge >= sk(0.5)) { out.push({ k: '중반', t: `승부처는 ${u.name} — ${who} 쪽에 시야·합류를 몰아 골드를 굴려요`, ev: `리그 기록: ${u.name} 골드가 앞선 팀 승률 ${pc(u.r)}% (${u.n}판)` }); one.push(`${u.name} 굴리기`); }
    else if (edge <= -sk(0.5)) { out.push({ k: '중반', t: `승부처인 ${u.name}이 불리해요 — 정글·미드가 자주 내려가 ${who}의 골드 차이를 막아요`, ev: `리그 기록: ${u.name} 골드가 앞선 팀 승률 ${pc(u.r)}% (${u.n}판)` }); one.push(`${u.name} 지키기`); }
    else out.push({ k: '중반', t: `승부처 ${u.name}이 팽팽해요 — ${u.name} 오브젝트 타이밍에 먼저 자리 잡는 팀이 이겨요`, ev: `리그 기록: ${u.name} 골드가 앞선 팀 승률 ${pc(u.r)}% (${u.n}판)` });
  }
  // 시야
  const vp = (ids) => { const v = ids.map((id) => M.sty[id]).filter((s) => s && s.n >= 3); return v.length >= 4 ? (v.reduce((a, s) => a + s.vpm, 0) / v.length) * 5 : null; };
  const va = vp(me), vb = vp(op);
  if (va !== null && vb !== null && Math.abs(va - vb) / Math.max(va, vb) >= 0.12) {
    out.push(va > vb ? { k: '중반', t: `시야 싸움 우위(분당 ${va.toFixed(1)} vs ${vb.toFixed(1)}) — 오브젝트 1분 전에 와드를 먼저 깔고 상대를 기다려요`, ev: '선수별 평균 분당 시야 점수' }
      : { k: '중반', t: `시야가 밀려요(분당 ${va.toFixed(1)} vs ${vb.toFixed(1)}) — 제어 와드를 챙기고 어두운 곳으로 혼자 들어가지 않아요`, ev: '선수별 평균 분당 시야 점수' });
  }
  // 후반: 캐리(팀 피해 비중이 가장 큰 사람, 골드당 피해 함께)
  const cs = me.map((id) => ({ id, s: M.sty[id] })).filter((x) => x.s && x.s.n >= 3).sort((a, b) => b.s.ds * b.s.dpg - a.s.ds * a.s.dpg);
  if (cs.length) {
    const x = cs[0];
    out.push({ k: '후반', t: `캐리는 ${nm(st, x.id)} — 골드를 몰아주고 한타에서 지켜 주세요`, ev: `팀 피해 평균 ${pc(x.s.ds)}% · 골드당 피해 ${x.s.dpg.toFixed(2)} (${x.s.n}판)` });
    one.push(`${nm(st, x.id)} 캐리`);
  } else { // 상세 기록이 없으면 라인 점수가 가장 높은 사람(서폿 제외)을 캐리로
    const x = ev.lanes.map((y, i) => ({ id: me[i], v: y[f], l: y.lane })).filter((y) => y.l !== 'sup').sort((a, b) => b.v - a.v)[0];
    if (x) { out.push({ k: '후반', t: `캐리는 ${nm(st, x.id)} — 팀에서 라인 점수가 가장 높아요(${LANE_NAME[x.l]} ${x.v.toFixed(1)}). 골드를 몰아주세요`, ev: '라인 점수 · 상세 기록이 쌓이면 실제 피해량으로 바뀌어요' }); one.push(`${nm(st, x.id)} 캐리`); }
  }
  // 경기 시간(리그 기록): 유리한 팀이 짧은/긴 경기에서 이긴 비율
  const ds = M.dur.s, dl = M.dur.l;
  if (ds.n >= 12 && dl.n >= 12) {
    const rs = ds.w / ds.n, rl = dl.w / dl.n;
    if (p >= 0.53 && rs - rl >= 0.08) out.push({ k: '후반', t: `유리할 때 빨리 끝내요 — 30분 전에 끝나면 이기던 쪽이 ${pc(rs)}%, 길어지면 ${pc(rl)}%로 떨어져요`, ev: `리그 기록(30분 전 ${ds.n}판 · 뒤 ${dl.n}판)` });
    else if (p <= 0.47 && rs - rl >= 0.08) out.push({ k: '후반', t: `길게 끌수록 기회 — 30분이 넘으면 불리한 팀의 승률이 ${pc(1 - rl)}%까지 올라요. 초반 손해를 줄이고 한타를 노려요`, ev: `리그 기록(30분 뒤 ${dl.n}판)` });
  }
  // 주의: 팀 데스 비중이 가장 큰 사람
  const dz = me.map((id) => ({ id, s: M.sty[id] })).filter((x) => x.s && x.s.n >= 3 && x.s.dth >= 0.23).sort((a, b) => b.s.dth - a.s.dth)[0];
  if (dz) out.push({ k: '주의', t: `${jo(nm(st, dz.id), '이', '가')} 팀 데스의 ${pc(dz.s.dth)}%를 맡아요 — 혼자 앞으로 나가지 않게 함께 움직여요`, ev: `상세 기록 ${dz.s.n}판` });
  // 참고: 예상보다 잘 이긴 듀오(판수가 적어 참고만)
  const du = pairs(me).map((q) => ({ q, o: M.duo[q] })).filter((x) => x.o && x.o.n >= 4).map((x) => ({ ...x, e: (x.o.w - x.o.ex) / (x.o.n + 6) })).sort((a, b) => b.e - a.e)[0];
  if (du && du.e >= 0.08) { const [a, b] = du.q.split('|'); out.push({ k: '참고', t: `${nm(st, a)} + ${nm(st, b)} 호흡 — 같은 팀 ${du.o.n}판 ${du.o.w}승, 둘이 함께 움직이면 좋아요`, ev: `예상 승률 ${pc(du.o.ex / du.o.n)}% → 실제 ${pc(du.o.w / du.o.n)}% · 판수가 적어 참고` }); }
  return { list: out.slice(0, 6), head: one.slice(0, 3).join(' → ') || '고른 힘으로 운영 싸움' };
}

// ---------- 화면 ----------
// state: wait(10명 전) · idle(분석 전, 연출 대기) · run(연출 중) · done(결과)
export function oracleSig(d) { return [...d.blue, ...d.red].join(',') + '/' + (d.ai || ''); }
export function oracleHTML(st, d, ev, full, state) {
  const n = [...d.blue, ...d.red].filter(Boolean).length;
  const M = oracleModel(st), acc = M.hn >= 10 ? pc(M.hit / M.hn) : null; // 적중률: 처음 15판 뒤 모든 판(앞 경기만 보고 다음 경기 맞히기)
  const on = GROUPS.map(([k, t]) => `<span class="${M.c[k] ? 'on' : ''}" title="${M.c[k] ? '기록으로 효과가 확인되어 켜짐' : '아직 운과 구별이 안 돼 꺼짐 — 기록이 쌓이면 스스로 켜져요'}">${t}</span>`).join('');
  const hd = `<div class="orc-hd"><span class="orc-logo"><i class="orc-mk">${ic('bolt')}</i><span><b>ORACLE</b><small>내전 예측 엔진 · 학습 ${M.n}판</small></span></span><span class="orc-sw">진영 교체 반영</span><span class="grow"></span>${acc !== null ? `<span class="orc-acc" title="앞 경기만 보고 다음 경기를 맞힌 비율(${M.hn}판 · 라인 점수만 쓰면 ${pc(M.base.hit / Math.max(1, M.base.hn))}%)${M.recent ? ` · 최근 ${M.recent.n}판 ${pc(M.recent.a / M.recent.n)}%` : ''}"><em>예측 적중</em><span><b class="mono">${acc}%</b><small>${M.hn}판</small></span></span>` : ''}</div>`;
  if (!full) return `<div class="ana orc wait" data-k="tk">${hd}<p class="orc-wait"><i class="orc-cur" aria-hidden="true"></i>열 명이 모이면 분석을 시작해요 <b class="mono">${n}/10</b></p></div>`;
  const R = oracleRead(st, d, ev), pb = Math.round(R.pB * 100);
  const lev = M.lev.filter((x) => x.n >= 10).sort((a, b) => b.r - a.r)[0];
  const log = [
    `경기 기록 ${M.n}판 학습`, `선수 ${M.players}명 실력·라인 보정 계산`, `듀오 ${M.duoN}쌍 · 맞대결 5개 대조`,
    `상세 기록 ${M.sn}판 스타일 추출`, lev ? `승부처: ${LANE_NAME[lev.l]} 골드 우위 ${pc(lev.r)}% 승` : '승부처: 기록 부족',
    `자체 검증: ${acc !== null ? `${M.hn}판 적중 ${acc}%` : '판수 부족'}`,
  ].map((t, i) => `<li style="--i:${i}"><span>0${i + 1}</span>${t}<i>✓</i></li>`).join('');
  const why = R.why.filter((w) => Math.abs(w.v) >= 0.5).map((w) => `<span class="${w.v > 0 ? 'blue' : 'red'}">${w.t} ${w.v > 0 ? '블루' : '레드'} +${Math.abs(w.v).toFixed(1)}%p</span>`).join('');
  const team = (side, T) => { const x = R[side]; return `<div class="orc-t ${side}"><div class="orc-th"><small>${T}</small><b class="mono">${side === 'blue' ? pb : 100 - pb}%</b><em>${x.head}</em></div><ul>${x.list.map((l, i) => `<li class="k-${{ 초반: 'e', 중반: 'm', 후반: 'l', 주의: 'w', 참고: 'r' }[l.k]}" style="--j:${i}"><i>${l.k}</i><span>${l.t}<small>${l.ev}</small></span></li>`).join('')}</ul></div>`; };
  return `<div class="ana orc ${state}" data-k="tk" data-sig="${esc(oracleSig(d))}">${hd}
    <div class="orc-body"><ol class="orc-log">${log}</ol>
    <div class="orc-calc" aria-hidden="true"><b class="mono">SIMULATING</b><span>라인업 ${M.players ? 10 : 0}명 × 과거 ${M.n}판 대조 중</span><i><u></u></i></div>
    <div class="orc-res"><div class="orc-bar" style="--p:${pb}%"><div class="orc-bl"><span class="bl">BLUE <b class="mono">${pb}%</b></span><small class="orc-lb">예상 승률</small><span class="rl"><b class="mono">${100 - pb}%</b> RED</span></div><div class="orc-tr"><i class="b"></i><i class="r"></i><i class="mid"></i></div></div>
      <div class="orc-why"><span class="base">라인 점수 기준 블루 ${Math.round(ev.pBlue * 100)}%</span>${why}</div>
      <div class="orc-ts">${team('blue', 'BLUE 승리 플랜')}${team('red', 'RED 승리 플랜')}</div>
      <p class="orc-foot"><em>학습 상태</em>${on}<small>기록이 쌓일수록 스스로 다시 배워요 · 판수가 적은 기록은 '참고'</small></p></div></div>
    <i class="orc-scan" aria-hidden="true"></i></div>`;
}
