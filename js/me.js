// 내 페이지 = 스카우팅 리포트(2026-12-16 개편). 롤 내전 기록만으로 한 사람을 분석한다.
// 표지(등급·순위·OVR·MMR) → 01 요약(분석관 총평·능력치 레이더·능력치 카드) → 02 강점 · 03 약점 → 04 개선 과제·다음 목표 → 05 데이터 부록(그래프).
// 저장하는 값 없음: 통계(S.st, 시즌이면 szStats)를 그대로 읽어 규칙으로 문장을 만든다. 리그 비교는 5판 이상 뛴 선수들(없으면 1판 이상)의 백분위.
// 무거운 계산은 통계 객체가 바뀔 때만 다시 한다(WeakMap). DB 읽기·쓰기는 롤 계정 저장뿐.
import { gname, S, page, act, esc, ic, refresh, modal, closeModal, mh, toast, champIcon, artUrl, tileUrl, cardChamp, fmtDay, countUp, calm, szStats, LANES, LANE_NAME, LANE_ICON, LANE_COLOR, pct } from './core.js';
import { chem, dayKey, ovrOf, SC_MAX, szCur, szName } from './stats.js';
import { loginPid } from './login.js';

const meKey = () => 'naejeon:me:' + S.key;
// 로그인했으면 내 페이지는 늘 로그인한 선수부터 보여 준다. '선수 바꾸기'로 고른 사람(VIEW)은 내 페이지에 있는 동안만 유지
let VIEW = '', MODE = ''; // MODE: '' 통산 · 'sz' 이번 시즌
addEventListener('hashchange', () => { if (!/^#\/?me(\/|$)/.test(location.hash)) VIEW = ''; });
function myId() {
  const lp = loginPid();
  if (lp) { const v = VIEW && S.st.P[VIEW] ? VIEW : lp; return S.st.P[v] ? v : ''; }
  let id = '';
  try { id = localStorage.getItem(meKey()) || localStorage.getItem('naejeon:bdme:' + S.key) || JSON.parse(localStorage.getItem('naejeon:gme:' + S.key) || 'null')?.pid || ''; } catch {}
  return S.st.P[id] ? id : '';
}

// ---------- 순위(랭킹 화면 기본 정렬과 같음: 1판 이상, OVR 높은 순) + 지난 내전 전 순위 ----------
const MEMO = new WeakMap();
function derived(st) {
  let d = MEMO.get(st);
  if (d) return d;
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
  d = { order, rank, n: order.length, prev, mine: {}, an: {}, lg: null };
  MEMO.set(st, d);
  return d;
}
// 내 경기 목록: hist는 내가 뛴 경기마다 한 칸씩 같은 순서로 쌓이므로 k번째 경기의 MMR 변화 = hist[k] - hist[k-1]
// myP = 기록 당시 라인 점수로 본 우리 팀 예상 승률, di = 그날 내가 뛴 몇 번째 판
function myGames(st, id) {
  const d = derived(st);
  if (d.mine[id]) return d.mine[id];
  const s = st.P[id], out = [];
  let k = 0, day = '', di = 0;
  for (const m of st.matches) {
    const side = m.blue.includes(id) ? 'blue' : m.red.includes(id) ? 'red' : '';
    if (!side) continue;
    const h = s.hist[k], before = k ? s.hist[k - 1].mmr : s.mmrInit, i = m[side].indexOf(id), mi = st.MI[m.id] || {};
    const dk = mi.day || dayKey(m.at); if (dk !== day) { day = dk; di = 0; } di++;
    out.push({ m, side, lane: LANES[i], champ: m.champs?.[side]?.[i] || '', kda: m.kda?.[id] || null, win: m.winner === side, dm: h ? h.mmr - before : 0, mmr: h ? h.mmr : before,
      myP: side === 'blue' ? mi.pBlue ?? 0.5 : 1 - (mi.pBlue ?? 0.5), day: dk, di });
    k++;
  }
  return (d.mine[id] = out);
}

// ---------- 분석 지표 ----------
const wins = (a) => a.filter((g) => g.win).length;
const rate = (a, min = 1) => (a.length >= min ? (wins(a) / a.length) * 100 : null);
// 상황별 묶음(리그 평균과 견주는 막대에도 쓴다)
const SITS = [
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
function metrics(st, id) {
  const s = st.P[id], G = myGames(st, id), n = G.length, sit = {};
  for (const [k, , f] of SITS) sit[k] = G.filter((g, i) => f(g, s, i, G));
  const exp = G.reduce((a, g) => a + g.myP, 0);
  const kd = s.kdaG >= 3 ? { k: s.kda[0] / s.kdaG, d: s.kda[1] / s.kdaG, a: s.kda[2] / s.kdaG } : null;
  return {
    s, G, n, sit,
    ovr: s.ovr, wr: s.rg ? s.wr : null,
    form: rate(G.slice(-10), 5),
    clutch: rate(sit.dog, 3), stable: rate(sit.fav, 3),
    pool: s.champKinds, exceed: n >= 5 ? ((wins(G) - exp) / n) * 10 : null,
    recover: rate(sit.afterL, 4), deaths: kd ? kd.d : null, kd,
  };
}
// 리그: 5판 이상 뛴 선수(4명 미만이면 1판 이상)의 지표 + 상황별 전체 승률
function league(st) {
  const d = derived(st);
  if (d.lg) return d.lg;
  let pool = st.list.filter((s) => s.g >= 5);
  if (pool.length < 4) pool = st.list.filter((s) => s.g >= 1);
  const ms = pool.map((s) => metrics(st, s.id)), sit = {};
  for (const [k] of SITS) { let w = 0, g = 0; for (const x of st.list.filter((s) => s.g)) { const a = metrics(st, x.id).sit[k]; g += a.length; w += wins(a); } sit[k] = g ? (w / g) * 100 : null; }
  const avg = (k) => { const v = ms.map((m) => m[k]).filter((x) => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  return (d.lg = { ms, sit, avg, n: pool.length });
}
// 백분위(0~100, 높을수록 좋음). lower=true면 낮을수록 좋은 지표
function pctile(st, k, v, lower = false) {
  if (v === null || v === undefined) return null;
  const arr = league(st).ms.map((m) => m[k]).filter((x) => x !== null);
  if (arr.length < 3) return null;
  let below = 0, tie = 0; for (const x of arr) { if (lower ? x > v : x < v) below++; else if (x === v) tie++; }
  return Math.round(((below + tie / 2) / arr.length) * 100);
}
const topPct = (p) => Math.max(1, 100 - p);
const AXES = [['ovr', '실력', 'OVR'], ['wr', '승률', '승률'], ['form', '폼', '최근 10판 승률'], ['clutch', '역전력', '열세 예상 경기 승률'], ['stable', '안정감', '우세 예상 경기 승률'], ['pool', '챔프 폭', '챔피언 가짓수']];
const GRADES = [[85, 'S'], [65, 'A'], [40, 'B'], [20, 'C'], [0, 'D']];

// 받침 있으면 a, 없으면 b(한글이 아니면 'a(b)' 꼴)
function jo(w, a, b) {
  const c = String(w).trim().slice(-1).charCodeAt(0);
  if (c >= 0xac00 && c <= 0xd7a3) return w + ((c - 0xac00) % 28 ? a : b);
  return `${w}${a}(${b})`;
}
const r0 = (v) => Math.round(v);
const sgn = (v, f = 0) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(f);
const SE = (n) => 50 / Math.sqrt(Math.max(1, n)); // 50% 근처 승률의 표준오차(%p)

// 라인별 한 줄 처방(롤 기본기)
const LANE_TIP = {
  top: '탑은 고립되기 쉬운 라인이에요. 상대 정글 위치를 모르면 딜교환 전에 강가 와드부터, 텔·순간이동 타이밍은 용 한타에 맞추세요.',
  jg: '정글은 첫 동선이 반이에요. 시작 전에 첫 갱 라인과 3분대 동선을 정하고, 용·전령 1분 전에는 그쪽 라인을 밀어 두게 핑을 찍으세요.',
  mid: '미드는 로밍 싸움이에요. 라인을 먼저 밀어 두고 움직이는 습관, 상대 미드가 사라지면 곧바로 핑을 찍는 것부터.',
  adc: '원딜은 살아 있어야 딜이 나와요. 한타에선 가장 가까운 적부터 치고, 우리 탱커보다 앞에 서지 않는 위치를 지키세요.',
  sup: '서폿은 시야와 동선이에요. 귀환 타이밍을 원딜과 맞추고, 오브젝트 1분 전에 시야를 먼저 잡아 두세요.',
};
const SIDE_TIP = {
  blue: '블루는 선픽 진영이에요. 밴 당하기 어렵고 카운터에 덜 흔들리는 무난한 챔피언을 먼저 잡고, 위험한 픽은 레드 픽을 본 뒤로 미루세요.',
  red: '레드는 마지막 픽 진영이에요. 상대 조합을 보고 카운터·조합 보완 픽을 적극적으로 고르면 이점을 살릴 수 있어요.',
};

// ---------- 규칙 기반 분석: 강점·약점·특징·개선 과제 ----------
function analyze(st, id) {
  const d = derived(st);
  if (d.an[id]) return d.an[id];
  const M = metrics(st, id), L = league(st), s = M.s, G = M.G, n = M.n, str = [], wk = [];
  const P = st.P, nm = (x) => P[x]?.name || '?';
  const lgSit = (k) => L.sit[k];
  const push = (arr, o) => arr.push(o);
  const sideN = { blue: '블루', red: '레드' };

  // 1) 진영
  const B = M.sit.blue, R = M.sit.red;
  if (B.length >= 4 && R.length >= 4) {
    const bw = rate(B), rw = rate(R), df = bw - rw, z = Math.abs(df) / Math.sqrt(2500 / B.length + 2500 / R.length);
    if (Math.abs(df) >= 10 && z >= 0.9) {
      const [hi, lo] = df > 0 ? ['blue', 'red'] : ['red', 'blue'], hw = df > 0 ? bw : rw, lw = df > 0 ? rw : bw, hn = df > 0 ? B.length : R.length, ln = df > 0 ? R.length : B.length;
      push(str, { ic: 'flag', k: 'side', t: `${sideN[hi]} 진영 강세`, ev: `${sideN[hi]} ${r0(hw)}% · ${hn}판`, body: `${sideN[hi]} 진영에서 승률 ${r0(hw)}%로 ${sideN[lo]}(${r0(lw)}%)보다 ${r0(Math.abs(df))}%p 높아요.`, z, bar: { me: hw, lg: lgSit(hi) } });
      push(wk, { ic: 'flag', k: 'side', t: `${sideN[lo]} 진영 약세`, ev: `${sideN[lo]} ${r0(lw)}% · ${ln}판`, body: `${sideN[lo]} 진영일 때 승률이 ${r0(lw)}%로 떨어져요(리그 평균 ${r0(lgSit(lo))}%).`, z, fix: SIDE_TIP[lo], bar: { me: lw, lg: lgSit(lo) } });
    }
  }
  // 2) 라인
  const lw = LANES.map((l) => ({ l, g: s.lanes[l].g, w: s.lanes[l].w, r: rate(G.filter((g) => g.lane === l)) })).filter((x) => x.g >= 5);
  const bestL = [...lw].sort((a, b) => b.r - a.r)[0], worstL = [...lw].sort((a, b) => a.r - b.r)[0];
  if (bestL && bestL.r >= 60 && (bestL.r - 50) / SE(bestL.g) >= 1) push(str, { ic: 'crown', k: 'lane', t: `${LANE_NAME[bestL.l]} 장악`, ev: `${LANE_NAME[bestL.l]} ${r0(bestL.r)}% · ${bestL.g}판`, body: `${LANE_NAME[bestL.l]}에서 ${bestL.g}판 ${bestL.w}승, 승률 ${r0(bestL.r)}%. 팀을 짤 때 이 라인에 두면 가장 믿음직해요.`, z: (bestL.r - 50) / SE(bestL.g), bar: { me: bestL.r, lg: 50 } });
  if (worstL && worstL !== bestL && worstL.r <= 38 && (50 - worstL.r) / SE(worstL.g) >= 1) push(wk, { ic: 'alert', k: 'lane', t: `${LANE_NAME[worstL.l]} 고전`, ev: `${LANE_NAME[worstL.l]} ${r0(worstL.r)}% · ${worstL.g}판`, body: `${LANE_NAME[worstL.l]}에서 ${worstL.g}판 ${worstL.w}승(${r0(worstL.r)}%)으로 가장 어려워해요.`, z: (50 - worstL.r) / SE(worstL.g), fix: LANE_TIP[worstL.l], bar: { me: worstL.r, lg: 50 } });
  const Mn = M.sit.main, Of = M.sit.off;
  if (Mn.length >= 5 && Of.length >= 4) {
    const df = rate(Mn) - rate(Of), z = Math.abs(df) / Math.sqrt(2500 / Mn.length + 2500 / Of.length);
    if (df >= 15 && z >= 0.9) {
      const offs = LANES.filter((l) => l !== s.mainLane).sort((a, b) => (+s.p.scores?.[b] || 0) - (+s.p.scores?.[a] || 0));
      push(wk, { ic: 'swap', k: 'off', t: '부라인 적응', ev: `부라인 ${r0(rate(Of))}% · ${Of.length}판`, body: `주라인(${r0(rate(Mn))}%)과 부라인(${r0(rate(Of))}%) 승률 차이가 ${r0(df)}%p예요.`, z, fix: `부라인으로 갈 때를 대비해 ${LANE_NAME[offs[0]]}에서 쓸 쉬운 챔피언 1~2개를 정해 두세요. 익숙한 챔피언 하나가 부라인 승률을 가장 빨리 올려요.`, bar: { me: rate(Of), lg: lgSit('off') } });
    } else if (df <= -8 || (rate(Of) >= 55 && Math.abs(df) < 8 && Of.length >= 6)) {
      push(str, { ic: 'swap', k: 'off', t: '라인을 가리지 않음', ev: `부라인 ${r0(rate(Of))}% · ${Of.length}판`, body: `부라인에서도 승률 ${r0(rate(Of))}%(주라인 ${r0(rate(Mn))}%). 라인 지원에서 밀려도 걱정 없는 유형이에요.`, z: 1 + Math.max(0, -df) / 15, bar: { me: rate(Of), lg: lgSit('off') } });
    }
  }
  // 3) 열세·우세 예상 경기(라인 점수로 본 예상 승률)
  const pc = pctile(st, 'clutch', M.clutch), ps = pctile(st, 'stable', M.stable);
  if (pc !== null && M.sit.dog.length >= 4) {
    const t = `예상 승률이 낮았던 ${M.sit.dog.length}판에서 ${wins(M.sit.dog)}승(${r0(M.clutch)}%)`;
    if (pc >= 75) push(str, { ic: 'bolt', k: 'clutch', t: '언더독 해결사', ev: `역전력 상위 ${topPct(pc)}%`, body: `${t}. 리그 평균 ${r0(lgSit('dog'))}%보다 높아요 — 불리한 판을 뒤집는 힘이 있어요.`, z: (pc - 50) / 25, bar: { me: M.clutch, lg: lgSit('dog') } });
    else if (pc <= 25) push(wk, { ic: 'bolt', k: 'clutch', t: '열세 경기에서 무력', ev: `역전력 하위 ${pc || 1}%`, body: `${t}. 리그 평균 ${r0(lgSit('dog'))}%보다 낮아요.`, z: (50 - pc) / 25, fix: '불리한 조합일수록 라인에서 버티고 한타·오브젝트 한 번에 승부를 거세요. 초반 무리한 교전으로 차이를 벌리지 않는 게 먼저예요.', bar: { me: M.clutch, lg: lgSit('dog') } });
  }
  if (ps !== null && M.sit.fav.length >= 4) {
    const t = `예상 승률이 높았던 ${M.sit.fav.length}판에서 ${wins(M.sit.fav)}승(${r0(M.stable)}%)`;
    if (ps >= 75) push(str, { ic: 'shield', k: 'stable', t: '이길 판은 이긴다', ev: `안정감 상위 ${topPct(ps)}%`, body: `${t}. 유리한 판을 놓치지 않는 믿을맨이에요.`, z: (ps - 50) / 25, bar: { me: M.stable, lg: lgSit('fav') } });
    else if (ps <= 25) push(wk, { ic: 'shield', k: 'stable', t: '유리한 판을 놓침', ev: `안정감 하위 ${ps || 1}%`, body: `${t}. 리그 평균 ${r0(lgSit('fav'))}%보다 낮아요.`, z: (50 - ps) / 25, fix: '앞서 있을 때 무리한 다이브·끝없는 추격은 금물. 시야를 잡고 용·바론으로 굳히는 운영으로 마무리하세요.', bar: { me: M.stable, lg: lgSit('fav') } });
  }
  // 4) 점수 대비 결과(예상 승수와 실제 승수 차이, 10판당)
  if (M.exceed !== null && n >= 8) {
    const z = Math.abs(M.exceed / 10) / (0.5 / Math.sqrt(n));
    if (M.exceed >= 1.2 && z >= 1) push(str, { ic: 'star', k: 'exceed', t: '점수보다 잘하는 선수', ev: `10판당 ${sgn(M.exceed, 1)}승`, body: `라인 점수로 본 예상보다 10판당 ${M.exceed.toFixed(1)}승을 더 거뒀어요. 지금 점수가 실력보다 낮게 잡혀 있을 수 있어요.`, z });
    else if (M.exceed <= -1.2 && z >= 1) push(wk, { ic: 'scale', k: 'exceed', t: '점수 대비 아쉬운 결과', ev: `10판당 ${sgn(M.exceed, 1)}승`, body: `라인 점수로 본 예상보다 10판당 ${Math.abs(M.exceed).toFixed(1)}승을 덜 거뒀어요.`, z, fix: '점수가 높아 강한 상대와 자주 붙는 편이에요. 모스트 챔피언 2~3개로 좁혀 판마다 실력을 고르게 내는 데 집중해 보세요.' });
  }
  // 5) 멘탈: 패배 직후 판
  const aL = M.sit.afterL, lgL = lgSit('afterL');
  if (aL.length >= 5 && lgL !== null) {
    const r = rate(aL), z = (r - lgL) / SE(aL.length);
    if (r - lgL >= 12 && z >= 1) push(str, { ic: 'flame', k: 'recover', t: '멘탈 회복력', ev: `패배 직후 ${r0(r)}% · ${aL.length}판`, body: `진 다음 판 승률이 ${r0(r)}%(리그 평균 ${r0(lgL)}%). 지고 나서 곧바로 반등해요.`, z, bar: { me: r, lg: lgL } });
    else if (lgL - r >= 12 && -z >= 1) push(wk, { ic: 'flame', k: 'recover', t: '패배 후 흔들림', ev: `패배 직후 ${r0(r)}% · ${aL.length}판`, body: `진 다음 판 승률이 ${r0(r)}%로 리그 평균(${r0(lgL)}%)보다 낮아요. 연패가 길어지기 쉬워요.`, z: -z, fix: '진 다음 판은 가장 자신 있는 챔피언으로 시작하고, 지난 판 얘기는 잠깐 접어 두세요. 전체 채팅·핑 싸움을 끄는 것도 도움이 돼요.', bar: { me: r, lg: lgL } });
  }
  // 6) 체력: 그날 4번째 판부터
  const E = M.sit.early, La = M.sit.late;
  if (E.length >= 5 && La.length >= 5) {
    const df = rate(La) - rate(E), z = Math.abs(df) / Math.sqrt(2500 / E.length + 2500 / La.length);
    if (df >= 15 && z >= 0.9) push(str, { ic: 'clock', k: 'late', t: '뒷심', ev: `4판째부터 ${r0(rate(La))}%`, body: `그날 4번째 판부터 승률 ${r0(rate(La))}%(1~3판 ${r0(rate(E))}%). 몸이 풀릴수록 강해져요.`, z, bar: { me: rate(La), lg: lgSit('late') } });
    else if (df <= -15 && z >= 0.9) push(wk, { ic: 'clock', k: 'late', t: '후반 판 집중력', ev: `4판째부터 ${r0(rate(La))}%`, body: `그날 4번째 판부터 승률이 ${r0(rate(La))}%로 떨어져요(1~3판 ${r0(rate(E))}%).`, z, fix: '3판을 넘기면 판 사이에 3~5분 쉬어 가세요. 피곤할수록 손이 익은 챔피언이 실수를 줄여 줘요.', bar: { me: rate(La), lg: lgSit('late') } });
  }
  // 7) 최근 흐름
  if (n >= 15 && M.form !== null && M.wr !== null) {
    const df = M.form - M.wr, z = Math.abs(df) / SE(10);
    if (df >= 15) push(str, { ic: 'rank', k: 'form', t: '최근 상승세', ev: `최근 10판 ${r0(M.form)}%`, body: `최근 10판 승률 ${r0(M.form)}%로 통산(${M.wr}%)보다 ${r0(df)}%p 높아요. 지금이 최고 컨디션이에요.`, z, bar: { me: M.form, lg: M.wr } });
    else if (df <= -15) push(wk, { ic: 'down', k: 'form', t: '최근 부진', ev: `최근 10판 ${r0(M.form)}%`, body: `최근 10판 승률 ${r0(M.form)}%로 통산(${M.wr}%)보다 ${r0(-df)}%p 낮아요.`, z, fix: '아래 최근 경기에서 진 판의 공통점(라인·챔피언·진영)을 찾아보세요. 잘 되던 때의 모스트 챔피언으로 돌아가는 게 가장 빠른 처방이에요.', bar: { me: M.form, lg: M.wr } });
  }
  // 8) 챔피언
  const ch = Object.entries(s.champs).map(([c, o]) => ({ c, g: o.g, w: o.w, r: (o.w / o.g) * 100 }));
  const bestC = ch.filter((x) => x.g >= 5 && x.r >= 60).sort((a, b) => b.r - a.r || b.g - a.g)[0];
  const worstC = ch.filter((x) => x.g >= 4 && x.r <= 34).sort((a, b) => a.r - b.r || b.g - a.g)[0];
  if (bestC) push(str, { ic: 'champs', k: 'champ', t: `${bestC.c} 필승 카드`, ev: `${bestC.g}판 ${r0(bestC.r)}%`, body: `${jo(bestC.c, '은', '는')} ${bestC.g}판 ${bestC.w}승, 승률 ${r0(bestC.r)}%. 중요한 판에 꺼낼 확실한 카드예요.`, z: (bestC.r - 50) / SE(bestC.g), champ: bestC.c });
  if (worstC) {
    const alt = ch.filter((x) => x.g >= 3 && x.r >= 55 && x.c !== worstC.c).sort((a, b) => b.r - a.r)[0];
    push(wk, { ic: 'champs', k: 'champ', t: `${worstC.c} 재검토`, ev: `${worstC.g}판 ${r0(worstC.r)}%`, body: `${jo(worstC.c, '은', '는')} ${worstC.g}판 ${worstC.w}승(${r0(worstC.r)}%)으로 성적이 낮아요.`, z: (50 - worstC.r) / SE(worstC.g), champ: worstC.c,
      fix: `${jo(worstC.c, '은', '는')} 일반 게임에서 몇 판 더 연습한 뒤 꺼내고, 내전에선 ${alt ? `${alt.c}(승률 ${r0(alt.r)}%)` : '손에 익은 모스트 챔피언'}부터 고르세요.` });
  }
  const pp = pctile(st, 'pool', M.pool);
  if (pp !== null && n >= 10) {
    if (pp >= 80) push(str, { ic: 'champs', k: 'pool', t: '넓은 챔피언 폭', ev: `${M.pool}종 · 상위 ${topPct(pp)}%`, body: `지금까지 ${M.pool}가지 챔피언을 썼어요. 밴·카운터에 잘 흔들리지 않아요.`, z: (pp - 50) / 25 });
    else if (pp <= 20) push(wk, { ic: 'champs', k: 'pool', t: '좁은 챔피언 폭', ev: `${M.pool}종 · 하위 ${pp || 1}%`, body: `${n}판 동안 ${M.pool}가지 챔피언만 썼어요. 모스트가 밴 당하면 크게 흔들릴 수 있어요.`, z: (50 - pp) / 25, fix: `${LANE_NAME[s.mainLane]}에서 쓸 예비 챔피언을 2개 정해 일반 게임에서 연습해 두세요. 모스트와 비슷한 성향이면 익히기 쉬워요.` });
  }
  // 9) 케미
  const c = chem(st, id, 4);
  if (c.best && c.best.wr >= 65) push(str, { ic: 'chem', k: 'duo', t: `${nm(c.best.id)}와 찰떡`, ev: `같은 팀 ${c.best.wr}% · ${c.best.g}판`, body: `${nm(c.best.id)}님과 같은 팀일 때 ${c.best.g}판 ${c.best.w}승(${c.best.wr}%). 팀 짜기에서 묶어 두면 좋아요.`, z: (c.best.wr - 50) / SE(c.best.g) });
  if (c.prey && c.prey.wr >= 70) push(str, { ic: 'target', k: 'prey', t: `${nm(c.prey.id)} 상대 강세`, ev: `맞대결 ${c.prey.wr}% · ${c.prey.g}판`, body: `${nm(c.prey.id)}님을 상대로 ${c.prey.g}판 ${c.prey.w}승. 상대 팀에 있으면 자신감을 가져도 좋아요.`, z: (c.prey.wr - 50) / SE(c.prey.g) });
  if (c.nemesis && c.nemesis.wr <= 30) push(wk, { ic: 'target', k: 'nemesis', t: `천적 ${nm(c.nemesis.id)}`, ev: `맞대결 ${c.nemesis.wr}% · ${c.nemesis.g}판`, body: `${nm(c.nemesis.id)}님을 상대로 ${c.nemesis.g}판 ${c.nemesis.w}승에 그쳤어요.`, z: (50 - c.nemesis.wr) / SE(c.nemesis.g), fix: `${nm(c.nemesis.id)}님과 맞라인이면 무리한 딜교환 대신 CS·경험치를 지키고 정글 도움을 먼저 요청하세요.` });
  if (c.worst && c.worst.wr <= 30) push(wk, { ic: 'chem', k: 'worst', t: `${nm(c.worst.id)}와 엇박자`, ev: `같은 팀 ${c.worst.wr}% · ${c.worst.g}판`, body: `${nm(c.worst.id)}님과 같은 팀일 때 ${c.worst.g}판 ${c.worst.w}승이에요.`, z: (50 - c.worst.wr) / SE(c.worst.g), fix: '게임 시작 때 한타 위치·오브젝트 우선순위를 미리 짧게 맞춰 보세요. 성향이 다른 듀오일수록 첫 1분의 대화가 효과가 커요.' });
  // 10) KDA(입력된 판만)
  if (M.kd) {
    const pd = pctile(st, 'deaths', M.deaths, true), lgD = L.avg('deaths');
    if (pd !== null && pd <= 25) push(wk, { ic: 'alert', k: 'deaths', t: '데스가 많음', ev: `평균 ${M.deaths.toFixed(1)}데스`, body: `KDA가 기록된 ${s.kdaG}판 평균 ${M.deaths.toFixed(1)}데스(리그 평균 ${lgD.toFixed(1)}).`, z: (50 - pd) / 25, fix: '시야가 없는 곳으로 먼저 들어가지 않기, 상대 정글이 안 보이면 라인을 당겨 서기. 데스 1개를 줄이는 게 킬 1개보다 값져요.' });
    else if (pd !== null && pd >= 80) push(str, { ic: 'shield', k: 'deaths', t: '잘 죽지 않음', ev: `평균 ${M.deaths.toFixed(1)}데스`, body: `KDA가 기록된 ${s.kdaG}판 평균 ${M.deaths.toFixed(1)}데스(리그 평균 ${lgD.toFixed(1)}). 위치 선정이 좋아요.`, z: (pd - 50) / 25 });
  }
  // 11) 리플레이 지표(라인 평균 = 100)
  const dx = s.dx;
  if (dx && dx.g >= 3) {
    const IX = [['gold', '골드 획득', '성장', '웨이브를 끝까지 먹고 귀환하는 습관, 사이드 라인 정리로 골드를 챙기세요.'], ['dmg', '챔피언 피해량', '딜량', '한타에서 사거리 끝에서 꾸준히 때리는 위치를 잡고, 스킬을 아끼지 말고 쓰세요.'], ['vis', '시야 점수', '시야', '귀환할 때마다 제어 와드 1개, 장신구는 쿨마다 쓰는 습관을 들이세요.']];
    if (s.mainLane !== 'sup') IX.unshift(['cs', 'CS', '파밍', '라인전 막타 연습(일반 게임 10분 CS 80개 목표), 한타 없을 땐 사이드 웨이브를 먹으세요.']);
    for (const [k, nmx, short, tip] of IX) {
      const v = dx.idx[k];
      if (v >= 118) push(str, { ic: 'replay', k: 'dx' + k, t: `${short} 우위`, ev: `${nmx} ${v}`, body: `리플레이 ${dx.g}판 기준 ${nmx}가 같은 라인 평균의 ${v}%예요.`, z: (v - 100) / 15, bar: { me: Math.min(100, v / 2), lg: 50, raw: true } });
      else if (v <= 82) push(wk, { ic: 'replay', k: 'dx' + k, t: `${short} 부족`, ev: `${nmx} ${v}`, body: `리플레이 ${dx.g}판 기준 ${nmx}가 같은 라인 평균의 ${v}%예요.`, z: (100 - v) / 15, fix: tip, bar: { me: v / 2, lg: 50, raw: true } });
    }
  }
  str.sort((a, b) => b.z - a.z); wk.sort((a, b) => b.z - a.z);

  // 능력치(백분위)·등급
  const ax = AXES.map(([k, label, desc]) => ({ k, label, desc, v: M[k], p: pctile(st, k, M[k]) }));
  const have = ax.filter((a) => a.p !== null);
  const comp = n >= 5 && have.length >= 3 ? have.reduce((a, b) => a + b.p, 0) / have.length : null;
  const grade = comp === null ? null : GRADES.find(([t]) => comp >= t)[1];
  // 플레이 스타일(가장 높은 능력치 + 라인)
  const ARCH = { ovr: '에이스', wr: '승리 청부사', form: '상승 기류', clutch: '역전의 명수', stable: '믿을맨', pool: '만능 챔프폭' };
  const top = [...have].sort((a, b) => b.p - a.p)[0];
  const arch = n < 5 ? '분석 대기' : `${top && top.p >= 60 ? ARCH[top.k] : '밸런스'}형 ${LANE_NAME[s.mainLane]}`;
  // 특징 태그
  const tags = [];
  if (B.length >= 5 && R.length >= 5) { const df = rate(B) - rate(R); if (df >= 10) tags.push('블루파'); else if (df <= -10) tags.push('레드파'); }
  const most = Object.values(s.champs).sort((a, b) => b.g - a.g)[0];
  if (most && s.champG >= 8 && most.g / s.champG >= 0.4) tags.push('원챔 성향');
  if (s.lanesPlayed >= 4 && n >= 10) tags.push('올라운더');
  if (n >= 8 && s.dawn / n >= 0.3) tags.push('새벽형');
  if (s.maxStreak >= 5) tags.push(`최다 ${s.maxStreak}연승`);
  if (s.masters?.length) tags.push(`${s.masters[0].c} 장인`);
  if (M.exceed !== null && M.exceed >= 1) tags.push('저평가');
  if (E.length >= 5 && La.length >= 5) { const df = rate(La) - rate(E); if (df >= 12) tags.push('뒷심형'); else if (df <= -12) tags.push('초반형'); }

  // 분석관 총평(한 문단)
  let sum;
  if (n < 5) sum = `아직 ${n}판뿐이라 분석을 미뤄 둘게요. 5판부터 리그 비교, 10판부터 강점·약점이 또렷해져요.`;
  else {
    const a = str[0], b = wk[0];
    sum = `${jo(s.name, '은', '는')} ${n}판 ${wins(G)}승을 거둔 ${LANE_NAME[s.mainLane]} 주력${grade ? `, 리그 안 종합 ${grade}등급` : ''}이에요. `
      + (a ? `가장 큰 무기는 '${a.t}'(${a.ev})` : '눈에 띄게 튀는 강점은 아직 없고')
      + (b ? `, 가장 먼저 손볼 곳은 '${b.t}'(${b.ev})예요.` : a ? '이고, 뚜렷한 약점이 보이지 않아요.' : ' 뚜렷한 약점도 없어 고르게 안정적이에요.');
  }
  return (d.an[id] = { M, L, str, wk, ax, comp, grade, arch, tags, sum, chem: c });
}

// 다음 목표: 순위 한 칸 · 승률 5% 단위 · 연승 기록 · 챔피언 장인
function goals(st, id, A) {
  const d = derived(st), s = st.P[id], out = [], r = d.rank[id], G = A.M.G;
  const avgD = G.length ? G.slice(-20).reduce((a, g) => a + Math.abs(g.dm), 0) / Math.min(20, G.length) : 0;
  if (r > 1 && avgD > 0) {
    const above = d.order[r - 2]; let m = s.mmr, lim = s.mmr + 800;
    while (m < lim && ovrOf(s.p, m) <= above.ovr) m += 1;
    if (m < lim) { const need = Math.ceil(m - s.mmr), w = Math.max(1, Math.ceil(need / avgD)); out.push({ ic: 'rank', t: `${r - 1}위로 올라서기`, b: `${esc(above.name)}님(OVR ${above.ovr})을 넘으려면 MMR +${need}`, v: `약 ${w}승`, p: Math.max(4, Math.min(96, 100 - (need / Math.max(need, avgD * 8)) * 100)) }); }
  }
  if (s.rg >= 5) {
    const t = Math.min(95, (Math.floor(s.wr / 5) + 1) * 5) / 100, x = Math.ceil((t * s.rg - s.rw) / (1 - t));
    if (x >= 1 && x <= 12) out.push({ ic: 'target', t: `승률 ${Math.round(t * 100)}% 달성`, b: `지금 ${s.wr}% · 남은 판을 연달아 이기면`, v: `${x}연승`, p: Math.max(4, Math.min(96, 100 - x * 8)) });
  }
  if (s.cur >= 1 && s.maxStreak >= 2) {
    const need = s.maxStreak - s.cur + 1;
    out.push({ ic: 'flame', t: '최다 연승 경신', b: `지금 ${s.cur}연승 · 기록 ${s.maxStreak}연승`, v: `${need}승 더`, p: Math.round((s.cur / (s.maxStreak + 1)) * 100) });
  }
  const nearM = Object.entries(s.champs).filter(([c]) => !s.masters?.some((m) => m.c === c)).map(([c, o]) => ({ c, g: o.g, w: o.w })).filter((x) => x.g >= 4 && x.w / x.g >= 0.5).sort((a, b) => b.g - a.g)[0];
  if (nearM) {
    let k = 0; while ((nearM.g + k < 10 || (nearM.w + k) / (nearM.g + k) < 0.6) && k < 20) k++;
    if (k <= 10) out.push({ ic: 'crown', t: `${esc(nearM.c)} 장인`, b: `${nearM.g}판 ${nearM.w}승 · 기준 10판·승률 60%`, v: `${k}승 더`, p: Math.round((nearM.g / 10) * 100) });
  }
  return out.slice(0, 4);
}

// ---------- 그리기 조각 ----------
function rankPill(id, d) {
  if (!d.prev || !d.rank[id]) return '';
  const was = d.prev[id], now = d.rank[id], day = fmtDay(S.st.lastDay).slice(5);
  if (!was) return `<span class="me-pill new" title="${day} 내전에서 첫 순위">NEW</span>`;
  const v = was - now;
  return `<span class="me-pill ${v > 0 ? 'up' : v < 0 ? 'down' : ''}" title="${day} 내전 전 ${was}위 → 지금 ${now}위">${v > 0 ? `▲ ${v}` : v < 0 ? `▼ ${-v}` : '― 유지'}</span>`;
}
const chap = (no, en, ko, body, cls = '') => `<section class="rp-ch rv ${cls}"><header class="rp-chh"><span class="rp-no mono">${no}</span><span class="rp-en mono">${en}</span><h2>${ko}</h2><i class="rp-rule"></i></header>${body}</section>`;
const card = (cls, icon, title, body, more = '') => `<div class="rp-card rv ${cls}"><header>${ic(icon)}<h3>${title}</h3><span class="grow"></span>${more}</header>${body}</div>`;
const tone = (r) => (r === null ? '' : r >= 58 ? 'good' : r <= 42 ? 'bad' : '');

// 육각 레이더: 리그 평균(50) 기준선 + 내 백분위
function radar(ax) {
  const R = 100, cx = 130, cy = 122, n = ax.length, pt = (i, v) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; };
  const poly = (f) => ax.map((a, i) => pt(i, f(a)).map((x) => x.toFixed(1)).join(',')).join(' ');
  const rings = [0.25, 0.5, 0.75, 1].map((k) => `<polygon class="rd-ring${k === 0.5 ? ' mid' : ''}" points="${poly(() => k)}"/>`).join('');
  const spokes = ax.map((a, i) => { const [x, y] = pt(i, 1); return `<line class="rd-sp" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join('');
  const labels = ax.map((a, i) => { const [x, y] = pt(i, 1.2); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" class="rd-lb">${a.label}<tspan class="rd-v" x="${x.toFixed(1)}" dy="14">${a.p === null ? '—' : a.p}</tspan></text>`; }).join('');
  const me = poly((a) => Math.max(0.06, (a.p ?? 50) / 100));
  const dots = ax.map((a, i) => { const [x, y] = pt(i, Math.max(0.06, (a.p ?? 50) / 100)); return `<circle class="rd-dot${a.p === null ? ' na' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.6" style="--d:${0.5 + i * 0.07}s"/>`; }).join('');
  return `<div class="rp-radar"><svg viewBox="0 0 260 252" role="img" aria-label="능력치 레이더(리그 백분위)">${rings}${spokes}<polygon class="rd-avg" points="${poly(() => 0.5)}"/><g class="rd-me" style="transform-origin:${cx}px ${cy}px"><polygon points="${me}"/></g>${dots}${labels}</svg>
    <p class="rp-legend"><i class="lg-me"></i>나 <i class="lg-avg"></i>리그 평균(50)</p></div>`;
}
function abilityCards(ax) {
  return `<div class="rp-abs">${ax.map((a, i) => {
    const val = a.v === null ? '—' : a.k === 'pool' ? `${a.v}종` : a.k === 'ovr' ? a.v : `${r0(a.v)}%`;
    return `<div class="rp-ab ${a.p === null ? 'na' : a.p >= 75 ? 'hi' : a.p <= 25 ? 'lo' : ''}" style="--i:${i}" title="${a.desc}">
      <small>${a.label}</small><b class="mono">${val}</b>
      <span class="rp-abar"><i style="--w:${(a.p ?? 0) / 100}"></i><em></em></span>
      <span class="rp-tp">${a.p === null ? '데이터 부족' : a.p >= 50 ? `상위 <b class="mono">${topPct(a.p)}</b>%` : `하위 <b class="mono">${a.p || 1}</b>%`}</span></div>`;
  }).join('')}</div>`;
}
function itemHTML(o, kind, i) {
  const bar = o.bar && o.bar.me !== null && o.bar.lg !== null && o.bar.lg !== undefined ? `<span class="rp-cmp" title="${o.bar.raw ? '라인 평균 = 가운데' : `나 ${r0(o.bar.me)}% · 비교 ${r0(o.bar.lg)}%`}"><i style="--w:${Math.max(0, Math.min(100, o.bar.me)) / 100}"></i><em style="left:${Math.max(0, Math.min(100, o.bar.lg))}%"></em></span>` : '';
  return `<li class="rp-it ${kind}" style="--i:${i}"><span class="rp-iic">${o.champ ? champIcon(o.champ) : ic(o.ic)}</span><div><b>${esc(o.t)}</b><span class="rp-ev mono">${esc(o.ev)}</span><p>${esc(o.body)}</p>${bar}</div></li>`;
}
function swHTML(A, which) {
  const list = which === 's' ? A.str : A.wk, max = 4;
  if (A.M.n < 5) return `<p class="rp-empty">5판부터 분석해요. 지금 ${A.M.n}판.</p>`;
  if (!list.length) return `<p class="rp-empty">${which === 's' ? '아직 리그 평균보다 뚜렷하게 앞서는 지표가 없어요. 판수가 쌓이면 보이기 시작해요.' : '리그 평균보다 뚜렷하게 처지는 지표가 없어요. 고르게 안정적인 편이에요.'}</p>`;
  return `<ol class="rp-its">${list.slice(0, max).map((o, i) => itemHTML(o, which === 's' ? 'pos' : 'neg', i)).join('')}</ol>`;
}
function fixHTML(A, G) {
  const fx = A.wk.filter((o) => o.fix).slice(0, 3);
  const plan = fx.length ? `<ol class="rp-fix">${fx.map((o, i) => `<li style="--i:${i}"><span class="rp-fn mono">${String(i + 1).padStart(2, '0')}</span><div><b>${esc(o.t)}</b><p>${esc(o.fix)}</p><small class="mono">근거 · ${esc(o.ev)}</small></div></li>`).join('')}</ol>`
    : `<p class="rp-empty">${A.M.n < 5 ? '5판부터 개선 과제를 뽑아 드려요.' : '급한 과제는 없어요. 강점을 더 자주 꺼낼 수 있게 아래 목표를 노려 보세요.'}</p>`;
  const gl = G.length ? `<div class="rp-goals">${G.map((g, i) => `<div class="rp-goal" style="--i:${i}"><span class="rp-gi">${ic(g.ic)}</span><div><b>${g.t}</b><small>${g.b}</small><span class="rp-gbar"><i style="--w:${g.p / 100}"></i></span></div><em class="mono">${g.v}</em></div>`).join('')}</div>` : '<p class="rp-empty">경기가 쌓이면 다음 목표가 생겨요.</p>';
  return `<div class="rp-two">${card('plan', 'edit', '처방전', plan)}${card('goal', 'target', '다음 목표', gl)}</div>`;
}

// MMR 추이(최근 40판): 승리 금색 점·패배 붉은 점, 최고점 표시
function mmrChart(s, G) {
  const sl = G.slice(-40), first = G.length > 40 ? G[G.length - 41].mmr : s.mmrInit;
  if (!sl.length) return '<p class="rp-empty">경기를 하면 MMR 흐름이 그려져요.</p>';
  const v = [first, ...sl.map((g) => g.mmr)], W = 640, H = 200, padT = 16, padB = 22;
  const lo = Math.min(...v), hi = Math.max(...v), pad = Math.max(6, (hi - lo) * 0.12), a = lo - pad, b = hi + pad;
  const X = (i) => 8 + (i / Math.max(1, v.length - 1)) * (W - 16), Y = (y) => padT + (1 - (y - a) / (b - a)) * (H - padT - padB);
  const line = v.map((y, i) => `${X(i).toFixed(1)},${Y(y).toFixed(1)}`).join(' ');
  const grid = [0, 0.5, 1].map((k) => { const val = a + (b - a) * (1 - k), y = Y(val); return `<line class="mc-g" x1="0" x2="${W}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="mc-t" x="${W - 4}" y="${(y - 4).toFixed(1)}" text-anchor="end">${Math.round(val)}</text>`; }).join('');
  const pk = v.indexOf(Math.max(...v));
  const dots = sl.map((g, i) => `<circle class="mc-d ${g.win ? 'w' : 'l'}" cx="${X(i + 1).toFixed(1)}" cy="${Y(g.mmr).toFixed(1)}" r="3.4" style="--d:${(0.4 + (i / sl.length) * 1.1).toFixed(2)}s"><title>${fmtDay(g.day)} · ${g.win ? '승' : '패'} ${sgn(g.dm, 1)} → ${Math.round(g.mmr)}${g.champ ? ' · ' + g.champ : ''}</title></circle>`).join('');
  const last = v[v.length - 1], diff = last - first, w = wins(sl);
  return `<div class="rp-mc"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 ${sl.length}경기 MMR 추이">
      <defs><linearGradient id="rp-ar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--rp-c1)" stop-opacity=".28"/><stop offset="1" stop-color="var(--rp-c1)" stop-opacity="0"/></linearGradient></defs>
      ${grid}<line class="mc-base" x1="0" x2="${W}" y1="${Y(first).toFixed(1)}" y2="${Y(first).toFixed(1)}"/>
      <polygon class="mc-area" points="${X(0)},${H - padB} ${line} ${X(v.length - 1)},${H - padB}" fill="url(#rp-ar)"/>
      <polyline class="mc-ln" points="${line}" pathLength="1"/>${dots}
      <g class="mc-pk" transform="translate(${X(pk).toFixed(1)},${Y(v[pk]).toFixed(1)})"><circle r="7"/><text y="-12" text-anchor="middle">최고 ${Math.round(v[pk])}</text></g>
    </svg></div>
    <div class="rp-mcf"><span>최근 <b class="mono">${sl.length}</b>판 <b class="mono ${diff >= 0 ? 'good' : 'bad'}">${sgn(Math.round(diff))}</b></span><span><i class="dw"></i>${w}승 <i class="dl"></i>${sl.length - w}패</span><span>통산 최고 <b class="mono">${Math.round(Math.max(s.mmrInit, ...s.hist.map((h) => h.mmr))).toLocaleString()}</b></span></div>`;
}
// 최근 20전 요약(lol.ps 참고): 승률 도넛 · 한 줄 평가 칩 · 라인 분포 · 챔피언별 MMR 증감(가운데 0 기준 막대)
function r20HTML(A, G) {
  const sl = G.slice(-20);
  if (!sl.length) return '<p class="rp-empty">아직 출전한 경기가 없어요.</p>';
  const w = wins(sl), wr = Math.round((w / sl.length) * 100), dm = sl.reduce((a, g) => a + g.dm, 0), C = 2 * Math.PI * 30;
  const M = A.M, lgL = A.L.sit.afterL, rec = rate(M.sit.afterL.slice(-10), 3);
  const chip = (k, v, c = '') => `<span class="rp-chip ${c}"><small>${k}</small><b>${v}</b></span>`;
  const carry = M.exceed === null ? null : Math.max(0, Math.min(99, Math.round(50 + M.exceed * 12)));
  const mental = rec === null || lgL === null ? null : rec >= lgL + 8 ? ['강함', 'good'] : rec <= lgL - 8 ? ['약함', 'bad'] : ['보통', ''];
  const up = sl.filter((g) => g.win && g.myP < 0.45).length;
  const chips = [chip('MMR 증감', `${sgn(Math.round(dm))}`, dm >= 0 ? 'good' : 'bad'), carry !== null ? chip('캐리력', carry, carry >= 60 ? 'good' : carry <= 40 ? 'bad' : '') : '', mental ? chip('멘탈', mental[0], mental[1]) : '', chip('이변승', `${up}회`, up ? 'good' : '')].join('');
  const ln = LANES.map((l) => ({ l, n: sl.filter((g) => g.lane === l).length })), mx = Math.max(...ln.map((x) => x.n));
  const lanes = `<div class="rp-pos">${ln.map((x) => `<span class="${x.n === mx && x.n ? 'top' : ''}" style="--lc:${LANE_COLOR[x.l]}" title="${LANE_NAME[x.l]} ${x.n}판">${LANE_ICON[x.l]}<i style="--h:${x.n / Math.max(1, mx)}"></i><small class="mono">${Math.round((x.n / sl.length) * 100)}%</small></span>`).join('')}</div>`;
  const by = {}; sl.forEach((g) => { if (!g.champ) return; const o = (by[g.champ] ||= { c: g.champ, g: 0, w: 0, dm: 0 }); o.g++; if (g.win) o.w++; o.dm += g.dm; });
  const cs = Object.values(by).sort((a, b) => b.g - a.g || b.dm - a.dm).slice(0, 5), cm = Math.max(1, ...cs.map((x) => Math.abs(x.dm)));
  const champs = cs.length ? `<div class="rp-cdm">${cs.map((x, i) => `<div style="--i:${i}">${champIcon(x.c)}<span class="rp-cdn">${esc(x.c)}</span><span class="rp-cdb"><i class="${x.dm >= 0 ? 'up' : 'dn'}" style="--w:${(Math.abs(x.dm) / cm / 2).toFixed(3)}"></i><em></em></span><b class="mono ${x.dm >= 0 ? 'good' : 'bad'}">${sgn(x.dm, 1)}</b><small class="mono">${x.g}판</small></div>`).join('')}</div>` : '';
  return `<div class="rp-r20"><div class="rp-dn"><svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="30" class="dn-bg"/><circle cx="36" cy="36" r="30" class="dn-fg ${tone(wr)}" style="--c:${C.toFixed(1)};--o:${(C * (1 - wr / 100)).toFixed(1)}"/></svg><b class="mono"><span data-count="${wr}">${wr}</span>%</b></div>
    <div class="rp-r20t"><b>${sl.length}전 ${w}승 ${sl.length - w}패</b><div class="rp-chips">${chips}</div></div></div>${lanes}${champs}
    <p class="rp-foot">캐리력 = 라인 점수로 본 예상 승수 대비 실제 승수(50 = 예상대로) · 멘탈 = 패배 직후 판 승률 vs 리그 평균 · 이변승 = 예상 승률 45% 미만 경기 승리</p>`;
}
// 상황별 승률: 내 막대 + 리그 평균 눈금
function sitHTML(A) {
  const rows = SITS.map(([k, label]) => { const a = A.M.sit[k]; return { k, label, n: a.length, r: rate(a), lg: A.L.sit[k] }; }).filter((x) => x.n >= 3);
  if (!rows.length) return '<p class="rp-empty">상황별로 3판 이상 쌓이면 보여요.</p>';
  return `<div class="rp-sits">${rows.map((x, i) => { const df = x.lg === null ? null : x.r - x.lg; return `<div class="rp-sit" style="--i:${i}"><span class="rp-sl">${x.label}</span>
    <span class="rp-sb"><i class="${tone(x.r)}" style="--w:${x.r / 100}"></i>${x.lg !== null ? `<em style="left:${x.lg.toFixed(1)}%" title="리그 평균 ${r0(x.lg)}%"></em>` : ''}</span>
    <b class="mono ${tone(x.r)}">${r0(x.r)}%</b><small class="mono">${x.n}판${df !== null ? ` · <span class="${df >= 5 ? 'good' : df <= -5 ? 'bad' : ''}">${sgn(r0(df))}</span>` : ''}</small></div>`; }).join('')}</div>
    <p class="rp-foot"><i class="tick"></i> 눈금 = 리그 전체 평균 · 우세·열세 예상 = 기록 당시 라인 점수로 본 예상 승률 55% 초과·45% 미만</p>`;
}
function laneHTML(st, s) {
  return `<div class="rp-ls">${LANES.map((l, i) => {
    const v = +s.p.scores?.[l] || 0, o = s.lanes[l], r = pct(o.w, o.g), lr = st.laneRank?.[s.id]?.[l];
    return `<div class="rp-l ${l === s.mainLane ? 'main' : ''}" style="--lc:${LANE_COLOR[l]};--i:${i}"><span class="rp-ln">${LANE_ICON[l]}${LANE_NAME[l]}${l === s.mainLane ? '<em>주</em>' : ''}</span>
      <span class="rp-lb"><i style="--w:${Math.min(1, v / SC_MAX).toFixed(3)}"></i></span><b class="mono">${v}</b>
      <small class="mono rp-lr">${lr ? `${lr}위` : ''}</small>
      <span class="rp-lw mono">${o.g ? `<b class="${tone(r)}">${r}%</b> ${o.g}판` : '<span class="mut">—</span>'}</span></div>`;
  }).join('')}</div><p class="rp-foot">막대 = 라인 점수(최대 ${SC_MAX}) · 순위 = 리그 안 그 라인 점수 순위</p>`;
}
function champHTML(s) {
  const top = Object.entries(s.champs).sort((a, b) => b[1].g - a[1].g || b[1].w - a[1].w).slice(0, 6);
  if (!top.length) return '<p class="rp-empty">챔피언 기록이 아직 없어요.</p>';
  const mx = top[0][1].g;
  return `<div class="rp-cps">${top.map(([n, o], i) => { const r = pct(o.w, o.g), ms = s.masters?.some((m) => m.c === n); return `<div class="rp-cp" style="--i:${i}"><i class="mono rp-cn">${i + 1}</i>${champIcon(n)}<span class="rp-cnm"><b>${esc(n)}${ms ? '<em>장인</em>' : ''}</b><small class="mono">${o.g}판 ${o.w}승</small></span>
    <span class="rp-cg"><i style="--w:${(o.g / mx).toFixed(3)}"></i></span><b class="mono ${tone(r)}">${r}%</b></div>`; }).join('')}</div>
    <p class="rp-foot">지금까지 챔피언 <b class="mono">${s.champKinds}</b>종 · 막대 = 판수</p>`;
}
function chemHTML(c, P) {
  const tile = (x, label, tn) => `<a class="rp-chm ${tn}" ${x ? `href="#/players/${x.id}"` : ''}><small>${label}</small>${x ? `<b>${esc(P[x.id]?.name || '?')}</b><span class="mono">${x.wr}% · ${x.g}판</span>` : '<b class="mut">—</b><span>4판 이상부터</span>'}</a>`;
  return `<div class="rp-chs">${tile(c.best, '베스트 듀오', 'pos')}${tile(c.worst, '상극 듀오', 'neg')}${tile(c.prey, '내가 강한 상대', 'pos')}${tile(c.nemesis, '천적', 'neg')}</div>`;
}
function recentHTML(G) {
  if (!G.length) return '<p class="rp-empty">아직 출전한 경기가 없어요.</p>';
  return `<div class="rp-ms">${G.slice(-8).reverse().map((g, i) => `<button class="rp-m ${g.win ? 'w' : 'l'}" data-a="matchDetail" data-id="${g.m.id}" style="--i:${i}">
    <span class="rp-wl">${g.win ? 'W' : 'L'}</span>${g.champ ? champIcon(g.champ) : `<span class="rp-nc">${LANE_ICON[g.lane]}</span>`}
    <span class="rp-mt"><b>${g.champ ? esc(g.champ) : LANE_NAME[g.lane]}${g.win && g.myP < 0.45 ? '<em class="bd up">이변승</em>' : ''}${!g.win && g.myP > 0.55 ? '<em class="bd dn">아쉬운 패</em>' : ''}</b><small>${fmtDay(g.day).slice(5)} · ${LANE_NAME[g.lane]} · ${g.side === 'blue' ? '블루' : '레드'}${g.kda ? ` · ${g.kda.join('/')}` : ''}</small></span>
    <span class="rp-dm mono ${g.dm >= 0 ? 'good' : 'bad'}">${sgn(g.dm, 1)}</span></button>`).join('')}</div>`;
}
// 출전 달력(최근 18주, 열 = 주, 행 = 요일)
function heatHTML(s) {
  const W = 18, today = new Date(); today.setHours(12, 0, 0, 0);
  const start = new Date(today); start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - (W - 1) * 7);
  let cells = '', tot = 0, act = 0;
  for (let w = 0; w < W; w++) for (let dd = 0; dd < 7; dd++) {
    const t = new Date(start); t.setDate(start.getDate() + w * 7 + dd);
    const k = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`, o = s.days[k], fut = t > today;
    const lv = !o ? 0 : o.g >= 6 ? 4 : o.g >= 4 ? 3 : o.g >= 2 ? 2 : 1;
    if (o) { tot += o.g; act++; }
    cells += `<i class="hm l${lv}${fut ? ' fut' : ''}${o && o.w * 2 > o.g ? ' up' : o && o.w * 2 < o.g ? ' dn' : ''}" style="grid-column:${w + 1};grid-row:${dd + 1};--i:${w}"${o ? ` title="${k.slice(5)} · ${o.g}판 ${o.w}승"` : ''}></i>`;
  }
  return `<div class="rp-heat"><div class="rp-hd">${['월', '', '수', '', '금', '', '일'].map((x) => `<small>${x}</small>`).join('')}</div><div class="rp-hg">${cells}</div></div>
    <p class="rp-foot">최근 ${W}주 · 내전 ${act}일 ${tot}판 · 진할수록 판수 많음 · 금색 테두리 = 그날 승이 더 많음</p>`;
}
function dxHTML(s) {
  const dx = s.dx;
  if (!dx || !dx.g) return '';
  const rows = [['cs', 'CS'], ['gold', '골드'], ['dmg', '피해량'], ['vis', '시야']].map(([k, n], i) => { const v = dx.idx[k], f = Math.max(-1, Math.min(1, (v - 100) / 50)); return `<div class="rp-dx" style="--i:${i}"><span>${n}</span><span class="rp-dxb"><i class="${f >= 0 ? 'up' : 'dn'}" style="--w:${Math.abs(f) / 2};${f >= 0 ? 'left:50%' : 'right:50%'}"></i><em></em></span><b class="mono ${v >= 110 ? 'good' : v <= 90 ? 'bad' : ''}">${v}</b></div>`; }).join('');
  const kda = dx.kda ? `<span>KDA <b class="mono">${dx.kda.map((x) => x.toFixed(1)).join(' / ')}</b></span>` : '';
  return card('dx', 'replay', '리플레이 지표', `<div class="rp-dxs">${rows}</div><p class="rp-dxf">${kda}${dx.kp !== null ? `<span>킬 관여 <b class="mono">${Math.round(dx.kp * 100)}%</b></span>` : ''}${dx.csd !== null ? `<span>맞라인 CS 차 <b class="mono">${sgn(dx.csd)}</b></span>` : ''}</p><p class="rp-foot">리플레이 ${dx.g}판 · 같은 라인 리그 평균 = 100</p>`);
}
function tickerHTML(G) {
  if (!G.length) return '';
  const it = G.slice(-12).reverse().map((g) => `<span class="${g.win ? 'w' : 'l'}"><b>${g.win ? 'WIN' : 'LOSS'}</b>${g.champ ? esc(g.champ) : LANE_NAME[g.lane]}<em class="mono">${sgn(g.dm, 1)}</em></span>`).join('');
  return `<div class="rp-tick" aria-hidden="true"><div>${it}${it}</div></div>`;
}

// ---------- 롤 계정(솔랭·부계정): 창 없이 바로 입력하고 저장 ----------
// players.riotId = '솔랭#태그,부계정1#태그,부계정2#태그' (첫 번째가 솔랭 계정, 나머지가 부계정. 라이엇 갱신·게임 불러오기·리플레이가 모두 이 값을 쓴다)
const splitIds = (v) => String(v || '').split(/[,/\n]/).map((x) => x.trim()).filter(Boolean);
function acctHTML(s) {
  const [main = '', ...subs] = splitIds(s.p.riotId);
  return `<form class="me-acct" onsubmit="return false" autocomplete="off">
    <label><span>솔랭 아이디</span><input class="inp" id="meMain" value="${esc(main)}" placeholder="이름#태그" spellcheck="false"></label>
    <label><span>부계정</span><input class="inp" id="meSubs" value="${esc(subs.join(', '))}" placeholder="부계정#태그, 부계정2#태그" spellcheck="false"></label>
    <button class="btn pri xs" type="submit" data-a="meAcct" data-id="${s.id}">${ic('save')}저장</button>
  </form>`;
}
act('meAcct', async (d, btn) => {
  const f = btn.closest('.me-acct'), main = f.querySelector('#meMain').value.trim(), subs = splitIds(f.querySelector('#meSubs').value);
  const bad = [main, ...subs].filter((x) => x && !/^[^#]+#[^#]+$/.test(x));
  if (bad.length) return toast(`'이름#태그' 형식으로 입력해 주세요: ${bad.join(', ')}`);
  if (!main && subs.length) return toast('솔랭 아이디를 먼저 입력해 주세요');
  const riotId = [...new Set([main, ...subs].filter(Boolean))].join(',');
  if (riotId === String(S.store.data.players[d.id]?.riotId || '')) return toast('바뀐 내용이 없어요');
  btn.disabled = true;
  try { await S.store.patch('players', d.id, { riotId }); toast('롤 계정을 저장했어요'); }
  catch (e) { toast('저장 실패: ' + (e.code || e.message)); }
  btn.disabled = false;
});

// ---------- 이름 고르기: 검색 + 라인 묶음 + 챔피언 그림 카드(OVR·주라인). 같은 함수를 '다른 선수 보기' 창에서도 쓴다 ----------
const PK = { q: '', lane: '' };
function picker(cur) {
  const list = [...S.st.list].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const tabs = [['', '전체'], ...LANES.map((l) => [l, LANE_NAME[l]])];
  return `<div class="me-pick-w">
    <div class="me-pk-bar"><label class="me-pk-q">${ic('search')}<input class="inp" type="search" placeholder="이름 검색" value="${esc(PK.q)}" data-i="meQ" autocomplete="off" aria-label="선수 이름 검색"></label>
      <div class="me-pk-l" role="tablist">${tabs.map(([l, t]) => `<button class="${PK.lane === l ? 'on' : ''}" data-a="meLane" data-l="${l}" ${l ? `style="--lc:${LANE_COLOR[l]}"` : ''}>${l ? LANE_ICON[l] : ''}${t}</button>`).join('')}</div></div>
    <div class="me-pick">${list.map((s) => `<button class="${s.id === cur ? 'on' : ''}" data-a="meSet" data-id="${s.id}" data-n="${esc(s.name.toLowerCase())}" data-l="${s.mainLane}" style="--lc:${LANE_COLOR[s.mainLane]};--img:url('${tileUrl(cardChamp(s))}')" ${pkHide(s) ? 'hidden' : ''}>
      <i class="mp-art" aria-hidden="true"></i><span class="mp-l">${LANE_ICON[s.mainLane]}</span><span class="mp-n">${esc(s.name)}</span><small class="mp-o mono"><em>OVR</em>${s.ovr}</small></button>`).join('')}</div>
    <p class="mut sm me-pk-none" ${list.some((s) => !pkHide(s)) ? 'hidden' : ''}>찾는 이름이 없어요</p></div>`;
}
const pkHide = (s) => (PK.lane && s.mainLane !== PK.lane) || (PK.q && !s.name.toLowerCase().includes(PK.q.toLowerCase()));
const pkApply = () => document.querySelectorAll('.me-pick-w').forEach((w) => {
  let n = 0; w.querySelectorAll('.me-pick button').forEach((b) => { const h = (PK.lane && b.dataset.l !== PK.lane) || (PK.q && !b.dataset.n.includes(PK.q.toLowerCase())); b.hidden = h; if (!h) n++; });
  w.querySelectorAll('.me-pk-l button').forEach((b) => b.classList.toggle('on', b.dataset.l === PK.lane));
  const none = w.querySelector('.me-pk-none'); if (none) none.hidden = n > 0;
});
act('meQ', (d, el) => { PK.q = el.value.trim(); pkApply(); });
act('meLane', (d) => { PK.lane = d.l || ''; pkApply(); });

// ---------- 화면 ----------
// 살아 있는 효과: 표지(그림 천천히 확대·훑는 빛·먼지·등급 도장·한 줄 평 타자), 최근 경기 흐르는 띠, 구역은 화면에 들어올 때 차례로 등장(막대가 자라고 선이 그려지고 숫자가 올라감),
// 카드 위 마우스 빛. 가벼운 모드·동작 줄이기에선 모두 멈추고 처음부터 다 보인 상태.
let rvIO = null;
function reveal(main, entering) {
  const els = main.querySelectorAll('.rp .rv');
  if (!entering || calm() || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  rvIO?.disconnect();
  rvIO = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { rvIO.unobserve(e.target); e.target.classList.add('in'); countUp(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  els.forEach((e) => rvIO.observe(e));
}
let spotOn = false;
function spot() {
  if (spotOn) return; spotOn = true;
  document.addEventListener('pointermove', (e) => {
    if (S.page !== 'me' || e.pointerType !== 'mouse') return;
    const c = e.target.closest?.('.rp-card,.rp-cover'); if (!c) return;
    const r = c.getBoundingClientRect(); c.style.setProperty('--mx', `${e.clientX - r.left}px`); c.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
}
page('me', {
  render() {
    if (!S.st.list.length) return `<h1>${ic('user')}내 페이지</h1><div class="panel empty">등록된 선수가 없어요.</div>`;
    const id = myId();
    if (!id) return `<div class="me-hello"><h1>${ic('user')}내 페이지</h1><p>누구신가요? 이름을 한 번 고르면 이 기기에서 기억해요.<br><small>다른 사람의 페이지도 언제든 바꿔 볼 수 있어요. 아무것도 저장되지 않아요.</small></p>${picker('')}</div>`;
    const szk = szCur(), st = MODE === 'sz' && S.st.matches.length ? szStats(szk).st : S.st;
    const base = S.st.P[id], s = st.P[id] || base;
    const d = derived(st), r = d.rank[id], A = analyze(st, id), G = A.M.G, sig = cardChamp(base);
    const l = s.g - s.w, last = G[G.length - 1];
    const streakTxt = s.cur >= 2 ? `${s.cur}연승` : s.cur <= -2 ? `${-s.cur}연패` : last ? (last.win ? '직전 승' : '직전 패') : '—';
    const gp = A.comp === null ? null : Math.round(A.comp);
    const btns = `${loginPid() && id !== loginPid() ? `<button class="btn ghost xs me-sw me-back" data-a="meSet" data-id="${loginPid()}" aria-label="내 페이지로">${ic('user')}<span>나로</span></button>` : ''}${loginPid() && id === loginPid() ? `<button class="btn ghost xs me-sw me-pin" data-a="myPinChange" aria-label="PIN 바꾸기">${ic('lock')}<span>PIN</span></button>` : ''}<button class="btn ghost xs me-sw" data-a="meSwitch" aria-label="선수 바꾸기">${ic('swap')}<span>선수 바꾸기</span></button>`;
    const modeTabs = S.st.matches.length ? `<div class="rp-mode" role="tablist" aria-label="분석 기간"><button class="${MODE ? '' : 'on'}" data-a="meMode" data-m="">통산</button><button class="${MODE ? 'on' : ''}" data-a="meMode" data-m="sz">${esc(szName(szk).split(' · ')[0])}</button></div>` : '';
    const goalsL = goals(st, id, A);
    return `<div class="rp" style="--tc:${LANE_COLOR[base.mainLane]}">
    <section class="rp-cover" style="--img:url('${artUrl(sig)}')">
      <i class="rp-art" aria-hidden="true"></i><i class="rp-veil" aria-hidden="true"></i><i class="rp-scan" aria-hidden="true"></i><span class="rp-dust" aria-hidden="true">${'<i></i>'.repeat(10)}</span>
      <div class="rp-top"><span class="rp-tag mono"><i class="rp-live"></i>SCOUTING REPORT${r ? ` · NO.${String(r).padStart(2, '0')}` : ''}</span><span class="rp-conf mono">CONFIDENTIAL</span><span class="grow"></span>${modeTabs}<div class="rp-btns">${btns}</div></div>
      <div class="rp-id">
        <span class="rp-lane">${LANE_ICON[base.mainLane]}</span>
        <div class="me-nm"><small class="mono">${LANE_NAME[base.mainLane]} · 주라인${sig ? ` · 시그니처 ${esc(sig)}` : ''}</small><h1>${gname(base.id, base.name)}</h1>
          <p class="rp-arch"><span>${esc(A.arch)}</span></p>
          ${A.tags.length ? `<div class="rp-tags">${A.tags.map((t, i) => `<span style="--i:${i}">${esc(t)}</span>`).join('')}</div>` : ''}</div>
        <div class="rp-grade ${A.grade ? 'g-' + A.grade : 'g-na'}" title="${gp === null ? '5판 이상 + 능력치 3개 이상부터 등급' : `능력치 백분위 평균 ${gp} (S 85↑ · A 65↑ · B 40↑ · C 20↑)`}"><i class="rp-ring"></i><small class="mono">GRADE</small><b>${A.grade || '?'}</b><span class="mono">${gp === null ? '평가 대기' : `상위 ${topPct(gp)}%`}</span></div>
      </div>
      <div class="rp-stats">
        <div><small>랭킹</small>${r ? `<b class="mono"><span data-count="${r}">${r}</span><i>위</i></b><span class="mono">/ ${d.n}명 ${rankPill(id, d)}</span>` : '<b class="me-na">—</b><span>1판부터</span>'}</div>
        <div><small>OVR</small><b class="mono" data-count="${s.ovr}">${s.ovr}</b><span>라인 점수 + MMR</span></div>
        <div><small>MMR</small><b class="mono" data-count="${Math.round(s.mmr)}">${Math.round(s.mmr).toLocaleString()}</b><span>${last ? `지난 판 <b class="${last.dm >= 0 ? 'good' : 'bad'}">${sgn(last.dm, 1)}</b>` : '시작 값'}</span></div>
        <div><small>승률</small><b class="mono ${tone(s.rg ? s.wr : null)}">${s.rg ? `<span data-count="${s.wr}">${s.wr}</span><i>%</i>` : '—'}</b><span>${s.g}판 ${s.w}승 ${l}패</span></div>
        <div><small>흐름</small><b class="mono ${s.cur >= 2 ? 'good' : s.cur <= -2 ? 'bad' : ''}">${streakTxt}</b><span>최다 ${s.maxStreak}연승</span></div>
      </div>
      ${acctHTML(base)}
    </section>
    ${tickerHTML(G)}
    ${MODE === 'sz' && !s.g ? `<div class="panel empty">${esc(szName(szk))}에는 아직 출전 기록이 없어요. '통산'으로 보면 전체 기록을 분석해요.</div>` : `
    ${chap('01', 'EXECUTIVE SUMMARY', '요약', `<div class="rp-sum">${card('verdict', 'mega', '분석관 총평', `<p class="rp-say">${esc(A.sum)}</p><p class="rp-meta mono">${MODE === 'sz' ? esc(szName(szk)) : '통산'} · ${A.M.n}판 · 비교 대상 ${A.L.n}명 · ${st.lastDay ? `마지막 내전 ${fmtDay(st.lastDay)}` : ''}</p>${abilityCards(A.ax)}`)}${card('radar', 'star', '능력치 레이더', radar(A.ax), '<small class="mut">리그 백분위</small>')}</div>`)}
    <div class="rp-sw">
      ${chap('02', 'STRENGTHS', '강점', swHTML(A, 's'), 'pos')}
      ${chap('03', 'WEAKNESSES', '약점', swHTML(A, 'w'), 'neg')}
    </div>
    ${chap('04', 'ACTION PLAN', '개선 과제 · 다음 목표', fixHTML(A, goalsL))}
    ${chap('05', 'DATA APPENDIX', '데이터 부록', `<div class="rp-data">
      ${card('r20', 'bolt', '최근 20전', r20HTML(A, G))}
      ${card('mmr', 'rank', 'MMR 추이', mmrChart(s, G), G.length ? '<a class="lnk sm" href="#/matches">전체 기록</a>' : '')}
      ${card('sit', 'scale', '상황별 승률', sitHTML(A))}
      ${card('lanes', 'players', '라인별 점수 · 승률', laneHTML(st, s))}
      ${card('champs', 'champs', '챔피언 풀', champHTML(s))}
      ${card('recent', 'matches', '최근 경기', recentHTML(G))}
      ${card('chem', 'chem', '케미', chemHTML(A.chem, st.P))}
      ${card('heat', 'cal', '출전 달력', heatHTML(s))}
      ${dxHTML(s)}
    </div>`)}`}
    <p class="hint rp-hint">이 리포트는 내전 기록만으로 자동 작성돼요(저장하지 않고 볼 때마다 다시 계산). 리그 비교는 5판 이상 뛴 선수 기준 백분위, 강점·약점은 판수가 적으면 우연일 수 있어 표본 크기를 함께 따져 골라요. 랭킹은 1판 이상 OVR 순. <a class="lnk" href="#/players/${id}">선수 카드 보기</a></p>
    </div>`;
  },
  after(entering) {
    const main = document.getElementById('main');
    if (!main.querySelector('.rp')) return;
    const rp = main.querySelector('.rp'); rp.classList.toggle('now', !entering); rp.classList.toggle('still', calm()); // now: 다시 그릴 때는 등장 효과 없이 바로 · still: 가벼운 모드·동작 줄이기면 움직임 모두 끔
    if (entering) countUp(main.querySelector('.rp-cover'));
    reveal(main, entering);
    spot();
  },
});
act('meMode', (d) => { MODE = d.m || ''; refresh(); });
act('meSet', (d) => { if (loginPid()) VIEW = d.id === loginPid() ? '' : d.id; else try { localStorage.setItem(meKey(), d.id); } catch {} closeModal(); window.scrollTo(0, 0); refresh(); });
act('meSwitch', () => { const lp = loginPid(), nm = lp && esc(S.st.P[lp]?.name || ''); modal(`${mh('누구의 페이지를 볼까요?')}<p class="mut sm">${lp ? `다른 사람을 봐도 내 페이지를 다시 열면 <b>${nm}</b>님이 먼저 보여요.` : '고른 사람은 이 기기에서 기억해요.'}</p>${picker(myId())}${lp ? `<p class="me-out"><span class="mut sm">${nm}님으로 로그인 중</span><span class="row" style="margin:0"><button class="btn ghost xs" data-a="myPinChange">PIN 바꾸기</button><button class="btn ghost xs" data-a="logout">로그아웃</button></span></p>` : ''}`, 'me-sheet'); });
