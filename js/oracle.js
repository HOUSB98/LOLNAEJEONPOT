// ORACLE · 내전 예측 엔진(2026-12-18): 지금까지의 모든 내전 기록으로 배우는 승률 예측 + 팀별 승리 플랜.
// 저장하는 값 없음 — 통계(S.st)가 바뀔 때마다 경기 기록에서 다시 배운다(경기가 하나 저장될 때마다 자동으로 발전).
//
// ① 승률: 라인 점수 예상승률(기록 당시 snap)을 바탕(로그 오즈)으로, 그 위에 네 가지 보정을 경기 순서대로 배운다(Elo처럼 한 판씩, 예측 → 결과 → 고침)
//    진영(블루·레드) · 선수 실력(라인 점수로 설명 안 되는 부분) · 선수×라인 숙련 · 같은 팀 듀오 궁합.
//    각 보정을 얼마나 빨리 배울지(0 = 끔)는 '앞 경기만 보고 다음 경기 맞히기'를 지난 기록 전체에 돌려 가장 잘 맞힌 조합으로 스스로 고른다.
//    보정 하나를 켤 때마다 작은 벌점(복잡도)을 붙여, 운으로 생긴 기록은 꺼진 채 두고 기록이 쌓여 실제로 도움이 될 때 켜진다.
// ② 라인별 분석·승리 플랜(2026-12-22 전면 개편): js/roles.js의 라인별 역할 기준표로, 같은 라인끼리만 비교해서 만든다.
//    선수마다 '이번에 가는 라인' 기록만 보고, 골드를 받을 사람은 roles.js carries()가 고른다(서폿은 후보에 없음). 시험: tests/oracle.js
//    예전의 '승부처'(경기가 끝났을 때 골드가 앞선 라인의 승률)는 이겨서 골드가 많아진 결과라 근거로 쓰지 않는다.
import { esc, LANES, LANE_NAME, LANE_ICON, ic } from './core.js';
import { sk } from './stats.js';
import { ROLE, MET, RPS, fmt, roleModel, typeOf, carries, champOf } from './roles.js';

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
  // 경기 시간: 라인 점수로 유리한 팀이 30분 전/후에 이긴 비율
  const dur = { s: { w: 0, n: 0 }, l: { w: 0, n: 0 } };
  for (const m of ms) { const pb = st.MI[m.id]?.pBlue ?? 0.5; if (!(m.dur > 0) || Math.abs(pb - 0.5) < 0.01) continue; const o = m.dur < 30 * 60e3 ? dur.s : dur.l; o.n++; if ((pb > 0.5) === (m.winner === 'blue')) o.w++; }
  const role = roleModel(ms); // 라인 × 지표별 평균·꾸준함·선수 기록(js/roles.js)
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
    dur, role, vs, duo, players: new Set(ms.flatMap((m) => [...m.blue, ...m.red])).size, duoN: Object.values(duo).filter((o) => o.n >= 3).length,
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

// 팀 하나 분석: { lanes: 라인별 카드 5개, list: [{k:'초반'|'중반'|'후반'|'위험'|'참고', t:문장, ev:근거}], head: 팀 색깔 한 줄, carry: 골드 1순위 { l, id } }
const TOPSIDE = ['top', 'jg', 'mid'], BOTSIDE = ['jg', 'mid', 'adc', 'sup'];
function plan(st, M, d, ev, side, p) {
  const o = side === 'blue' ? 'red' : 'blue', me = d[side], op = d[o], f = side === 'blue' ? 'bs' : 'rs', g = side === 'blue' ? 'rs' : 'bs', RM = M.role;
  const edge = ev.lanes.map((x) => x[f] - x[g]), big = sk(1.5), ch = LANES.map((_, i) => d.champs?.[side]?.[i] || ''), out = [];
  const lanes = LANES.map((l, i) => {
    const id = me[i], n = RM.games(l, id), ty = typeOf(RM, l, id, ch[i]), h = M.vs[l + id + '|' + op[i]];
    const met = n >= 3 ? ROLE[l].w.map((k) => { const v = RM.avg(l, k, id); return v === null ? null : { k, t: MET[k].t, v: fmt(k, v), a: fmt(k, RM.R[l][k].mu), z: RM.z(l, k, id) * (k === 'dth' ? -1 : 1) }; }).filter(Boolean) : [];
    const c = champOf(ch[i]), w = c?.[2]?.[i];
    return { l, id, n, ty, edge: edge[i], job: ROLE[l].job, lane: edge[i] >= big ? ROLE[l].ah : edge[i] <= -big ? ROLE[l].be : '', met, vs: h && h.n >= 3 ? h : null, champ: ch[i], ps: w && w[1] >= 1000 ? w[0] : null };
  });
  const who = (i) => `${LANE_NAME[LANES[i]]} ${nm(st, me[i])}`, T = (i) => lanes[i].ty.k;
  // 초반: 바텀은 원딜·서폿을 한 조로 본다
  const U = [{ l: 'top', v: edge[0], i: 0 }, { l: 'jg', v: edge[1], i: 1 }, { l: 'mid', v: edge[2], i: 2 }, { l: 'bot', v: (edge[3] + edge[4]) / 2, i: 3 }].sort((a, b) => b.v - a.v), hi = U[0], lo = U[3];
  const un = (u) => (u.l === 'bot' ? `바텀 듀오(${nm(st, me[3])}·${nm(st, me[4])})` : who(u.i));
  const uv = (u) => `${u.l === 'bot' ? '원딜·서폿 평균' : '라인'} 점수 차 ${u.v >= 0 ? '+' : '−'}${Math.abs(u.v).toFixed(1)}`;
  if (hi.v >= big) out.push({ k: '초반', t: hi.l === 'jg' ? `${un(hi)} 쪽이 앞서요. 첫 캠프부터 상대 정글로 압박하고, 라이너들은 싸움이 나면 바로 합류해요` : `${un(hi)} 쪽이 가장 앞서요. 정글은 이 라인이 밀 때 뒤를 봐 주고 시야부터 함께 잡아요`, ev: uv(hi) });
  if (lo.v <= -big) out.push({ k: '초반', t: lo.l === 'jg' ? `${un(lo)} 쪽이 밀려요. 라이너가 강가 시야를 먼저 잡아 상대 정글 동선을 알려 주세요` : `${un(lo)} 쪽이 밀려요. 정글은 역갱 자리를 봐 주고, 라이너는 버티기에 집중해요`, ev: uv(lo) });
  const ea = edge[3], es = edge[4];
  if (Math.abs(ea) >= big && Math.abs(es) >= big && ea * es < 0 && !out.some((x) => x.t.startsWith('바텀 듀오'))) out.push({ k: '초반', t: ea > 0 ? '바텀은 원딜이 앞서고 서폿이 밀려요. 서폿이 먼저 싸움을 열기보다 원딜이 CS를 챙길 시간을 벌어 주세요' : '바텀은 서폿이 앞서고 원딜이 밀려요. 서폿이 견제와 시야로 상대 원딜을 묶고, 원딜은 안전한 CS만 챙겨요', ev: `원딜 ${ea > 0 ? '+' : '−'}${Math.abs(ea).toFixed(1)} · 서폿 ${es > 0 ? '+' : '−'}${Math.abs(es).toFixed(1)}` });
  if (!out.length) out.push({ k: '초반', t: '크게 벌어진 라인이 없어요. 먼저 죽지 않고 CS와 정글 캠프를 빠짐없이 챙기는 쪽이 앞서 가요', ev: `가장 큰 라인 점수 차 ${Math.max(...edge.map(Math.abs)).toFixed(1)}` });
  // 중반: 어느 쪽 강가에 힘이 실리나 + 시야(라인마다 자기 라인 평균에서 벗어난 만큼만 더함)
  const sum = (ls) => ls.reduce((a, l) => a + edge[LANES.indexOf(l)], 0) / ls.length, ts = sum(TOPSIDE), bs = sum(BOTSIDE);
  if (Math.max(ts, bs) >= sk(0.7)) out.push(bs >= ts ? { k: '중반', t: '아래쪽 힘이 더 좋아요. 드래곤이 나오기 전에 바텀과 미드 라인을 먼저 밀고 자리를 잡아요', ev: `정글·미드·바텀 점수 차 평균 +${bs.toFixed(1)}` } : { k: '중반', t: '위쪽 힘이 더 좋아요. 위쪽 강가 오브젝트를 먼저 노리고, 얻은 이득으로 탑과 미드 포탑을 압박해요', ev: `탑·정글·미드 점수 차 평균 +${ts.toFixed(1)}` });
  else if (Math.min(ts, bs) <= -sk(0.7)) out.push(bs <= ts ? { k: '중반', t: '아래쪽 힘이 밀려요. 드래곤을 억지로 다투기보다 반대편 포탑이나 캠프로 바꿔 가져요', ev: `정글·미드·바텀 점수 차 평균 −${Math.abs(bs).toFixed(1)}` } : { k: '중반', t: '위쪽 힘이 밀려요. 위쪽은 내줄 것을 정해 두고, 드래곤과 바텀 포탑에서 만회해요', ev: `탑·정글·미드 점수 차 평균 −${Math.abs(ts).toFixed(1)}` });
  const vis = (ids) => LANES.map((l, i) => { const q = RM.R[l].vis; return RM.games(l, ids[i]) >= 3 ? RM.z(l, 'vis', ids[i]) * q.sd * Math.sqrt(q.icc) : 0; });
  const va = vis(me), vb = vis(op), dv = va.reduce((a, x) => a + x, 0) - vb.reduce((a, x) => a + x, 0);
  if (Math.abs(dv) >= 0.4) { const src = dv > 0 ? va : vb, k = src.indexOf(Math.max(...src)), ids = dv > 0 ? me : op, b = RM.avg(LANES[k], 'vis', ids[k]);
    const e = b !== null && src[k] > 0 ? `${dv > 0 ? '' : '상대 '}${LANE_NAME[LANES[k]]} ${nm(st, ids[k])} 분당 시야 ${fmt('vis', b)} (라인 평균 ${fmt('vis', RM.R[LANES[k]].vis.mu)})` : '라인별 평균과 비교한 시야 점수';
    out.push({ k: '중반', t: dv > 0 ? '시야 기록이 상대보다 좋아요. 오브젝트 1분 전에 길목을 먼저 밝히고 들어오는 상대를 기다려요' : '시야 기록이 상대보다 부족해요. 서폿과 정글만 맡기지 말고 라이너도 제어 와드를 하나씩 챙겨요', ev: e }); }
  // 후반: 골드 1·2순위(서폿 제외) + 누가 지키나
  const cr = carries(RM, me, edge, sk(3)), c1 = cr[0], c2 = cr[1], C = lanes[c1.i], z = RM.z(c1.l, 'dmg', c1.id);
  const guard = c1.l === 'top' || c1.l === 'jg' ? '먼저 들어갈 때 바로 따라붙어 주세요' : T(4) === 'util' ? `서폿 ${nm(st, me[4])} 쪽 보호 스킬은 이 사람을 위해 아껴요` : T(4) === 'eng' ? '싸움을 연 뒤에도 한 명은 곁에 남아 지켜요' : '상대 돌진이 빠질 때까지 곁에서 지켜요';
  out.push({ k: '후반', t: `골드 1순위는 ${who(c1.i)}, 2순위는 ${who(c2.i)}. ${guard}`, ev: (C.n >= 3 ? `${LANE_NAME[c1.l]} 피해 비중 ${fmt('dmg', RM.avg(c1.l, 'dmg', c1.id))} (라인 평균 ${fmt('dmg', RM.R[c1.l].dmg.mu)}) · ${C.n}판` : `${LANE_NAME[c1.l]} 역할 기준 · 이 라인 상세 기록 ${C.n}판이라 참고`) + (c1.l !== 'adc' && ea <= -big ? ` · 원딜 라인 점수 차 −${Math.abs(ea).toFixed(1)}` : '') });
  const ds = M.dur.s, dl = M.dur.l;
  if (ds.n >= 12 && dl.n >= 12) {
    const rs = ds.w / ds.n, rl = dl.w / dl.n;
    if (p >= 0.53 && rs - rl >= 0.08) out.push({ k: '후반', t: '유리할 때 일찍 굳혀요. 우리 내전은 길어질수록 앞선 팀의 승률이 낮아졌어요', ev: `유리한 팀 승률: 30분 전 ${pc(rs)}% (${ds.n}판) · 30분 뒤 ${pc(rl)}% (${dl.n}판)` });
    else if (p <= 0.47 && rs - rl >= 0.08) out.push({ k: '후반', t: '길게 끌수록 기회가 와요. 초반 손해를 줄이고 아이템이 갖춰진 뒤 한타를 노려요', ev: `불리한 팀 승률: 30분 전 ${pc(1 - rs)}% (${ds.n}판) · 30분 뒤 ${pc(1 - rl)}% (${dl.n}판)` });
  }
  // 위험 하나: 구성(챔피언 다섯이 다 있을 때) → 같은 라인 평균보다 데스가 뚜렷하게 많은 사람
  const cs = ch.map(champOf);
  if (cs.every(Boolean)) {
    const ap = cs.filter((x) => x[1]).length, front = cs.some((x) => x[0].includes('T'));
    if (ap >= 4 || ap <= 0) out.push({ k: '위험', t: `피해가 ${ap ? '마법' : '물리'} 쪽으로 몰려요. 상대가 ${ap ? '마법 저항력' : '방어력'}만 올려도 막히니 관통 아이템을 일찍 챙겨요`, ev: `마법 챔피언 ${ap}명 · 물리 챔피언 ${5 - ap}명 (챔피언 분류: 라이엇 Data Dragon)` });
    else if (!front) out.push({ k: '위험', t: '앞에서 버틸 탱커가 없어요. 정면 한타보다 먼저 물고 빠지는 싸움과 오브젝트 선점이 좋아요', ev: '챔피언 분류: 라이엇 Data Dragon' });
  }
  if (!out.some((x) => x.k === '위험')) {
    const dz = lanes.map((x, i) => ({ x, i, z: x.n >= 3 ? RM.z(x.l, 'dth', x.id) - (T(i) === 'eng' || T(i) === 'front' ? 0.4 : 0) : 0 })).sort((a, b) => b.z - a.z)[0]; // 앞에서 싸움을 여는 유형은 데스를 조금 봐준다
    if (dz.z >= 0.6) out.push({ k: '위험', t: `${who(dz.i)}: ${ROLE[dz.x.l].die}`, ev: `팀 데스 비중 ${fmt('dth', RM.avg(dz.x.l, 'dth', dz.x.id))} (${LANE_NAME[dz.x.l]} 평균 ${fmt('dth', RM.R[dz.x.l].dth.mu)}) · ${dz.x.n}판` });
  }
  // 참고: 예상보다 잘 이긴 듀오(판수가 적어 참고만)
  const du = pairs(me).map((q) => ({ q, o: M.duo[q] })).filter((x) => x.o && x.o.n >= 4).map((x) => ({ ...x, e: (x.o.w - x.o.ex) / (x.o.n + 6) })).sort((a, b) => b.e - a.e)[0];
  if (du && du.e >= 0.08) { const [a, b] = du.q.split('|'); out.push({ k: '참고', t: `${nm(st, a)} + ${nm(st, b)} 조합은 같은 팀 ${du.o.n}판에서 ${du.o.w}승이에요`, ev: `예상 승률 ${pc(du.o.ex / du.o.n)}% → 실제 ${pc(du.o.w / du.o.n)}% · 판수가 적어 참고` }); }
  const hn = c1.l === 'adc' ? '바텀 중심' : c1.l === 'mid' ? '미드 중심' : c1.l === 'top' ? '탑 중심' : '정글 중심';
  const style = z >= 1.1 ? '화력 집중형' : [0, 1, 4].filter((i) => T(i) === 'front' || T(i) === 'eng').length >= 2 ? '정면 한타형' : T(4) === 'util' ? '딜러 보호형' : T(0) === 'side' ? '사이드 운영형' : '균형 운영형';
  return { list: out, head: `${hn} ${style}`, lanes, carry: { l: c1.l, id: c1.id } };
}

// ---------- 화면 ----------
// 라인 카드 한 장: 유형 · 라인 점수 차 · 할 일 · 근거 지표(이 라인 평균과 비교)
function laneHTML(st, x, first) {
  const src = x.ty.src === 'champ' ? `${esc(x.champ)} 기준` : x.ty.src === 'rec' ? `${MET[x.ty.met].t} 기록 기준` : x.ty.src === 'main' ? '자주 한 챔피언 기준' : '뚜렷한 쏠림 없음';
  const e = x.edge, met = x.met.map((m) => `<span class="${m.z >= 0.4 ? 'up' : m.z <= -0.4 ? 'dn' : ''}" title="이 라인 평균 ${m.a}">${m.t} <b>${m.v}</b><i>평균 ${m.a}</i></span>`).join('');
  return `<div class="orn-r" data-l="${x.l}"><i class="orn-i" title="${LANE_NAME[x.l]}: ${x.job}">${LANE_ICON[x.l]}</i><div>
    <p class="orn-h"><b>${nm(st, x.id)}</b><span class="orn-ty" title="${src}">${x.ty.name}</span>${first ? '<span class="orn-g">골드 1순위</span>' : ''}<em class="${e >= sk(0.5) ? 'up' : e <= -sk(0.5) ? 'dn' : ''}" title="같은 라인 상대와의 라인 점수 차">${e > 0.04 ? '+' : e < -0.04 ? '−' : '±'}${Math.abs(e).toFixed(1)}</em></p>
    ${x.lane ? `<p class="orn-t"><u>라인전</u>${x.lane}</p>` : ''}<p class="orn-t"><u>역할</u>${x.ty.t}</p>
    <p class="orn-m">${met || `<span>${LANE_NAME[x.l]} 상세 기록 ${x.n}판 · 기록 부족</span>`}${x.vs ? `<span>맞대결 <b>${x.vs.w}승 ${x.vs.n - x.vs.w}패</b></span>` : ''}${x.ps !== null ? `<span>LOL.PS ${esc(x.champ)} ${LANE_NAME[x.l]} 승률 <b>${x.ps.toFixed(1)}%</b></span>` : ''}</p></div></div>`;
}
// 라인별 기준과 출처(접어 둠)
const CN = { Fighter: '전사', Tank: '탱커', Mage: '마법사', Assassin: '암살자', Marksman: '원거리 딜러', Support: '서포터' }, SPN = { 1: '정화', 3: '탈진', 6: '유체화', 7: '회복', 11: '강타', 12: '순간이동', 14: '점화', 21: '방어막' };
let OPEN = false; document.addEventListener('toggle', (e) => { if (e.target.matches?.('.orb')) OPEN = e.target.open; }, true); // 화면을 다시 그려도 펼친 채로
function basisHTML(M) {
  const row = (l, i) => { const r = RPS.lane[i], g = ROLE[l].gold, gn = M.role.R[l].gold.n;
    return `<div class="orb-r"><b>${LANE_ICON[l]}${LANE_NAME[l]}</b><div><p>${ROLE[l].job}</p><p><u>골드 순서</u>${l === 'sup' ? '몰아주지 않음' : l === 'jg' ? '4순위 (피해 기록이 뚜렷할 때만 후보)' : g + '순위'}</p><p><u>보는 기록</u>${ROLE[l].w.map((k) => `${MET[k].t}${gn ? ` ${fmt(k, M.role.R[l][k].mu)}` : ''}`).join(' · ')} <small>내전 평균</small></p><p><u>LOL.PS</u>${r.cls.map(([k, v]) => `${CN[k]} ${v}%`).join(' · ')} / 주문 ${r.sp.map(([k, v]) => `${SPN[k] || k} ${v}%`).join(' · ')} <small>표본 ${r.n.toLocaleString()}</small></p></div></div>`; };
  return `<details class="orb"${OPEN ? ' open' : ''}><summary>라인별 기준과 출처</summary>${LANES.map(row).join('')}
    <p class="orb-s"><b>출처</b> 챔피언·소환사 주문 통계: <a href="https://lol.ps/statistics" target="_blank" rel="noopener">LOL.PS</a> 한국 ${esc(RPS.tier)} ${esc(RPS.patch)} 패치 (${esc(RPS.at)} 저장, 픽률로 가중해 직접 계산, 주문은 챔피언별 인기 조합 2개, 점멸 제외) · 챔피언 분류: 라이엇 Data Dragon ${esc(RPS.dd)} · 선수 기록과 평균: 우리 내전 상세 기록 ${M.sn}판 · 역할 설명, 골드 순서와 조언 문장: 이 사이트가 정한 기준 (LOL.PS의 글이 아님)</p>
    <p class="orb-s"><b>한계</b> 경기가 끝난 뒤의 합계만 있어 시간대별 골드 차이는 알 수 없어요. 초반 조언은 라인 점수 차를 근거로 해요.</p></details>`;
}
// state: wait(10명 전) · idle(분석 전, 연출 대기) · run(연출 중) · done(결과)
export function oracleSig(d) { return [...d.blue, ...d.red].join(',') + '/' + (d.ai || ''); }
export function oracleHTML(st, d, ev, full, state) {
  const n = [...d.blue, ...d.red].filter(Boolean).length;
  const M = oracleModel(st), acc = M.hn >= 10 ? pc(M.hit / M.hn) : null; // 적중률: 처음 15판 뒤 모든 판(앞 경기만 보고 다음 경기 맞히기)
  const on = GROUPS.map(([k, t]) => `<span class="${M.c[k] ? 'on' : ''}" title="${M.c[k] ? '기록으로 효과가 확인되어 켜짐' : '아직 운과 구별이 안 돼 꺼짐 — 기록이 쌓이면 스스로 켜져요'}">${t}</span>`).join('');
  const hd = `<div class="orc-hd"><span class="orc-logo"><i class="orc-mk">${ic('bolt')}</i><span><b>ORACLE</b><small>내전 예측 엔진 · 학습 ${M.n}판</small></span></span><span class="orc-sw">진영 교체 반영</span><span class="grow"></span>${acc !== null ? `<span class="orc-acc" title="앞 경기만 보고 다음 경기를 맞힌 비율(${M.hn}판 · 라인 점수만 쓰면 ${pc(M.base.hit / Math.max(1, M.base.hn))}%)${M.recent ? ` · 최근 ${M.recent.n}판 ${pc(M.recent.a / M.recent.n)}%` : ''}"><em>예측 적중</em><span><b class="mono">${acc}%</b><small>${M.hn}판</small></span></span>` : ''}</div>`;
  if (!full) return `<div class="ana orc wait" data-k="tk">${hd}<p class="orc-wait"><i class="orc-cur" aria-hidden="true"></i>열 명이 모이면 분석을 시작해요 <b class="mono">${n}/10</b></p></div>`;
  const R = oracleRead(st, d, ev);
  const log = [
    `경기 기록 ${M.n}판 학습`, `선수 ${M.players}명 실력·라인 보정 계산`, `듀오 ${M.duoN}쌍 · 맞대결 5개 대조`,
    `상세 기록 ${M.sn}판 라인별 평균 계산`, '같은 라인끼리 역할 유형 판정',
    `자체 검증: ${acc !== null ? `${M.hn}판 적중 ${acc}%` : '판수 부족'}`,
  ].map((t, i) => `<li style="--i:${i}"><span>0${i + 1}</span>${t}<i>✓</i></li>`).join('');
  const why = R.why.filter((w) => Math.abs(w.v) >= 0.5).map((w) => `<span class="${w.v > 0 ? 'blue' : 'red'}">${w.t} ${w.v > 0 ? '블루' : '레드'} +${Math.abs(w.v).toFixed(1)}%p</span>`).join('');
  const KC = { 초반: 'e', 중반: 'm', 후반: 'l', 위험: 'w', 참고: 'r' };
  const team = (side, T) => { const x = R[side]; return `<div class="orc-t ${side}"><div class="orc-th"><small>${T}</small><em>${x.head}</em></div><div class="orn">${x.lanes.map((l) => laneHTML(st, l, x.carry.l === l.l)).join('')}</div><ul>${x.list.map((l, i) => `<li class="k-${KC[l.k]}" style="--j:${i}"><i>${l.k}</i><span>${l.t}<small>${l.ev}</small></span></li>`).join('')}</ul></div>`; };
  return `<div class="ana orc ${state}" data-k="tk" data-sig="${esc(oracleSig(d))}">${hd}
    <div class="orc-body"><ol class="orc-log">${log}</ol>
    <div class="orc-calc" aria-hidden="true"><b class="mono">SIMULATING</b><span>라인업 ${M.players ? 10 : 0}명 × 과거 ${M.n}판 대조 중</span><i><u></u></i></div>
    <div class="orc-res">${why ? `<div class="orc-why"><em class="orc-lb">기록 보정</em>${why}</div>` : ''}
      <div class="orc-ts">${team('blue', 'BLUE 분석')}${team('red', 'RED 분석')}</div>
      ${basisHTML(M)}
      <p class="orc-foot"><em>학습 상태</em>${on}<small>기록이 쌓일수록 스스로 다시 배워요 · 판수가 적은 기록은 '참고'</small></p></div></div>
    <i class="orc-scan" aria-hidden="true"></i></div>`;
}
