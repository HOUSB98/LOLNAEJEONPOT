// 모든 통계는 여기서 경기 기록으로부터 매번 다시 계산한다(저장된 수식 없음).
export const LANES = ['top', 'jg', 'mid', 'adc', 'sup'];
export const LANE_NAME = { top: '탑', jg: '정글', mid: '미드', adc: '원딜', sup: '서폿' };
export const LANE_ICON = { top: '🗡️', jg: '🌳', mid: '🪄', adc: '🏹', sup: '🛡️' };
export const DEFAULTS = { scale: 23.5, k: 12, leagueName: '친구 내전 리그' };
// 라인 점수 최대: 2026-12-14 20→30점, 2026-12-15 기본 50점(관리 화면 설정 scMax가 있으면 그 값). 점수에 따라 달라지는 기준은 아래 sk·effScale·normSnap으로 최대 점수에 맞춘다.
// 2026-12-14에 잠깐 100점 기준으로 저장된 문서(선수 sc100, 경기 snap.s100, 변경 기록 s100)는 읽을 때 ÷5로 되돌려 쓴다.
// 2026-12-15: 관리 화면 설정(meta/settings.scMax)에서 바꿀 수 있음. compute()가 설정을 읽을 때마다 맞춘다(ES 모듈 live binding이라 가져다 쓴 곳 모두 새 값)
export const SC_DEF = 50; // 2026-12-15 30 → 50
export let SC_MAX = SC_DEF;
export const setScMax = (v) => { v = Math.round(+v * 2) / 2; SC_MAX = v >= 1 && v <= 1000 ? v : SC_DEF; return SC_MAX; };
// 2026-12-15: 점수 크기에 따라 달라지는 기준(문턱 점수·예상승률 스케일·시작 MMR·경기 스냅샷)은 모두 최대 점수(SC_MAX)에 맞춘다.
// 예전 기준은 20점 만점이라 그 값을 SC_MAX/20배로 늘려 쓴다(0.5 단위). 예: 50점 만점이면 4점 → 10점
export const SC_BASE = 20;
export const sk = (v) => Math.round(((v * SC_MAX) / SC_BASE) * 2) / 2;
// 예상승률 스케일: 설정 scale은 scaleSm(그 값을 정할 때의 최대 점수, 없으면 20) 기준. 지금 최대 점수에 맞춰 늘린 값을 쓴다
// 팀 구성하기 단계 연출 문턱(2026-12-15): 접전 ≤ close < 우세 < chal ≤ 도전. 관리 화면 설정 mtClose·mtChal(정할 때의 최대 점수 mtSm 기준), 없으면 20점 만점 때 3·10점을 늘린 값
export const mtLimits = (c = {}) => {
  const f = SC_MAX / (+c.mtSm || SC_MAX), r = (v) => Math.round(v * f * 2) / 2;
  let close = +c.mtClose > 0 ? r(+c.mtClose) : sk(3), chal = +c.mtChal > 0 ? r(+c.mtChal) : sk(10);
  if (!(chal > close)) { close = sk(3); chal = sk(10); }
  return { close, chal };
};
export const effScale = (scale, sm) => Math.round(((+scale || DEFAULTS.scale) * SC_MAX) / (+sm || SC_BASE) * 100) / 100;
const fix100 = (v) => Math.round((+v || 0) * 2) / 10; // 100점 기준 값 → 예전 기준(÷5, 소수 한 자리)
export const normScores = (p) => (p?.sc100 ? Object.fromEntries(Object.entries(p.scores || {}).map(([l, v]) => [l, fix100(v)])) : { ...(p?.scores || {}) });
export const normP = (p) => (p?.sc100 ? { ...p, scores: normScores(p), sc100: false } : p);
// 경기 스냅샷(그때의 팀 점수 합) → 지금 최대 점수 기준. s100은 100점 기준, sm은 저장 때의 최대 점수, 둘 다 없으면 20점 기준
export const normSnap = (sn) => {
  if (!sn) return sn;
  const f = SC_MAX / (sn.s100 ? 100 : +sn.sm || SC_BASE);
  if (f === 1 && !sn.s100) return sn;
  return { ...sn, ...(typeof sn.bs === 'number' ? { bs: +(sn.bs * f).toFixed(2) } : {}), ...(typeof sn.rs === 'number' ? { rs: +(sn.rs * f).toFixed(2) } : {}), s100: false, sm: SC_MAX };
};
export const normLog = (items) => (items || []).map((x) => (x?.s100 ? { ...x, from: fix100(x.from), to: fix100(x.to), s100: false } : x));

const TIER_BASE = { 아이언: 800, 브론즈: 900, 실버: 1000, 골드: 1100, 플래티넘: 1200, 에메랄드: 1300, 다이아몬드: 1400 };
export function tierToMmr(t) {
  if (!t) return null;
  const lp = +(t.match(/(\d+)\s*LP/) || [0, 0])[1];
  if (/마스터|챌린저/.test(t)) return Math.round(1500 + lp * 0.1);
  const name = Object.keys(TIER_BASE).find((n) => t.includes(n));
  if (!name) return null;
  const div = +(t.match(/\s([1-4])(\s|$)/) || [0, 4])[1];
  return Math.round(TIER_BASE[name] + (4 - div) * 25 + lp * 0.25);
}
export const avgScore = (p) => LANES.reduce((s, l) => s + (+p.scores?.[l] || 0), 0) / 5;
export const initMmr = (p) => +p.mmrInit || tierToMmr(p.soloTier) || Math.round(900 + (40 * SC_BASE * avgScore(normP(p))) / SC_MAX);
// OVR = 내전 MMR 50% + 상위 3개 라인 점수 50%(2026-12-15부터 라인 점수는 최대 점수(SC_MAX, 기본 50) 기준 백분율, 예전엔 20점 = 100) (내 페이지의 '지난 내전 전 순위'도 같은 식으로 계산)
export const ovrOf = (p, mmr) => { const t = LANES.map((l) => +normP(p).scores?.[l] || 0).sort((a, b) => b - a); return Math.round(0.5 * Math.max(0, Math.min(100, (mmr - 900) / 7)) + 0.5 * Math.min(100, ((t[0] + t[1] + t[2]) / 3) * (100 / SC_MAX))); };
export const winProb = (diff, scale) => 1 / (1 + Math.pow(10, -diff / scale));
export const pct = (w, g) => (g ? Math.round((w / g) * 100) : null);
export function dayKey(at) {
  const d = new Date(at - 6 * 3600e3); // 새벽 6시 전 경기는 전날 내전으로 묶는다
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const pk = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
const blank = () => ({ g: 0, w: 0 });
const add = (o, win) => { o.g++; if (win) o.w++; };
// 리플레이에서 읽는 확장 지표(경기별 stats에 v:2와 함께 저장). 뜻은 js/replay.js의 toRows 참고
export const XKEYS = ['mk', 'jk', 'pd', 'md', 'td', 'obj', 'tur', 'heal', 'healT', 'shT', 'mit', 'cc', 'wk', 'cw', 'dk', 'tk', 'qk', 'pk', 'spree', 'tw', 'spent', 'dead', 'crit'];

export function compute(playerList, matchList, settings, opt = {}) { // opt.mmr0: 선수별 시작 MMR(시즌 계산 때 그 시즌 직전의 통산 MMR로 이어 가기)
  const cfg = { ...DEFAULTS, ...settings };
  setScMax(cfg.scMax);
  cfg.scale = effScale(cfg.scale, cfg.scaleSm); // 지금 최대 점수 기준 스케일(관리 화면도 이 값을 보여 주고 저장 때 scaleSm을 함께 적는다)
  const players = playerList.filter((p) => !p.deleted).map(normP);
  const matches = matchList.filter((m) => !m.deleted && m.winner).sort((a, b) => a.at - b.at || (a.seq || 0) - (b.seq || 0));
  const P = {};
  for (const p of players) {
    const mmr = opt.mmr0?.[p.id] ?? initMmr(p);
    P[p.id] = {
      id: p.id, name: p.name, p, g: 0, w: 0, rg: 0, rw: 0, wrAt: +p.wrAt || 0, results: [], mmrInit: mmr, mmr, mmrLast: 0,
      lanes: Object.fromEntries(LANES.map((l) => [l, blank()])), side: { blue: blank(), red: blank() },
      champs: {}, days: {}, off: blank(), upsetWins: 0, dogWins: 0, dogGames: 0, favLosses: 0, pSum: 0,
      hist: [], lastAt: 0, dawn: 0, kda: [0, 0, 0], kdaG: 0, cur: 0, maxStreak: 0, zkw: 0, dx: null, dxl: {},
      mainLane: p.mainLane || LANES.reduce((a, l) => ((p.scores?.[l] || 0) > (p.scores?.[a] || 0) ? l : a), 'top'),
    };
  }
  const together = {}, versus = {}, laneVs = {}, champs = {}, MI = {}, dayCount = {}, seriesMap = {};
  let blueW = 0, hit = 0, hitN = 0, gapSum = 0, devSum = 0, upsets = 0, maxUpset = null, hof = { n: 0, ids: [] };

  matches.forEach((m, idx) => {
    const sc = (ids) => ids.reduce((s, id, i) => s + (+P[id]?.p.scores?.[LANES[i]] || 0), 0);
    const sn = normSnap(m.snap), bs = sn?.bs ?? sc(m.blue), rs = sn?.rs ?? sc(m.red);
    const pBlue = sn?.pBlue ?? winProb(bs - rs, cfg.scale);
    const avg = (ids) => ids.reduce((s, id) => s + (P[id]?.mmr || 1200), 0) / ids.length;
    const mb = avg(m.blue), mr = avg(m.red);
    const eb = 1 / (1 + Math.pow(10, (mr - mb) / 400));
    const bw = m.winner === 'blue';
    const delta = cfg.k * ((bw ? 1 : 0) - eb);
    const pWin = bw ? pBlue : 1 - pBlue;
    const upset = pWin < 0.4;
    const day = dayKey(m.at);
    dayCount[day] = (dayCount[day] || 0) + 1;
    MI[m.id] = { no: idx + 1, bs, rs, pBlue, upset, delta, day, eb }; // eb: 경기 직전 MMR로 본 블루 기대 승률(예측 보정 비교용)
    (seriesMap[m.seriesId || m.id] ||= []).push(m);
    if (bw) blueW++;
    if (Math.abs(pBlue - 0.5) > 0.005) { hitN++; if (pWin > 0.5) hit++; }
    gapSum += Math.abs(bs - rs); devSum += Math.abs(pBlue - 0.5);
    if (upset) { upsets++; if (!maxUpset || pWin < maxUpset.p) maxUpset = { p: pWin, m }; }
    const hour = new Date(m.at).getHours();

    for (const side of ['blue', 'red']) {
      const ids = m[side], win = m.winner === side, opp = m[side === 'blue' ? 'red' : 'blue'];
      const myP = side === 'blue' ? pBlue : 1 - pBlue;
      ids.forEach((id, i) => {
        const s = P[id]; if (!s) return;
        const lane = LANES[i];
        add(s, win); if (m.at >= s.wrAt) { s.rg++; if (win) s.rw++; } add(s.lanes[lane], win); add(s.side[side], win); add((s.days[day] ||= blank()), win);
        if (lane !== s.mainLane) add(s.off, win);
        s.results.push(win); s.lastAt = m.at; s.pSum += myP;
        s.mmrLast = side === 'blue' ? delta : -delta; s.mmr += s.mmrLast;
        s.hist.push({ at: m.at, mmr: s.mmr, g: s.g, w: s.w, win }); // 성장 그래프용(경기마다 MMR·누적 승률)
        if (hour < 5) s.dawn++;
        if (myP < 0.5 && win) s.dogWins++;
        if (myP < 0.4) { s.dogGames++; if (win) s.upsetWins++; }
        if (myP >= 0.6 && !win) s.favLosses++;
        s.cur = win ? (s.cur > 0 ? s.cur + 1 : 1) : (s.cur < 0 ? s.cur - 1 : -1);
        if (s.cur > s.maxStreak) s.maxStreak = s.cur;
        if (s.cur > hof.n) hof = { n: s.cur, ids: [id] }; else if (s.cur === hof.n && s.cur > 0 && !hof.ids.includes(id)) hof.ids.push(id);
        const ch = m.champs?.[side]?.[i];
        if (ch) {
          add((s.champs[ch] ||= blank()), win);
          const c = (champs[ch] ||= { name: ch, g: 0, w: 0, ban: 0, users: {} });
          add(c, win); c.users[id] = (c.users[id] || 0) + 1;
        }
        const k = m.kda?.[id];
        if (k) { s.kdaG++; k.forEach((v, j) => (s.kda[j] += +v || 0)); if (win && !+k[0]) s.zkw++; }
        ids.forEach((o) => { if (o > id) add((together[pk(id, o)] ||= blank()), win); });
        opp.forEach((o, j) => {
          add((versus[id + '>' + o] ||= blank()), win);
          if (j === i) add(((laneVs[id] ||= {})[lane + '|' + o] ||= blank()), win);
        });
      });
      (m.bans?.[side] || []).forEach((b) => { if (b) (champs[b] ||= { name: b, g: 0, w: 0, ban: 0, users: {} }).ban++; });
    }
  });

  // 리플레이 상세 지표. 라인마다 CS·피해량 기준이 다르므로 두 가지로 보정한다:
  //  (1) 같은 경기 맞라인 상대와의 차이  (2) 그 라인의 리그 평균을 100으로 둔 지수(경기별로 계산해 평균)
  const LA = {}, rows = [];
  matches.forEach((m) => {
    const min = (m.dur || 0) / 60000;
    if (!m.stats || min <= 0) return;
    for (const side of ['blue', 'red']) {
      const other = m[side === 'blue' ? 'red' : 'blue'], tdmg = m[side].reduce((a, id) => a + (+m.stats[id]?.dmg || 0), 0);
      const tk = m[side].reduce((a, id) => a + (+m.kda?.[id]?.[0] || 0), 0);
      m[side].forEach((id, i) => {
        const x = m.stats[id], s = P[id]; if (!x || !s) return;
        const o = m.stats[other[i]], lane = LANES[i], kda = m.kda?.[id] || null;
        const r = { s, lane, x, min, kda, kp: kda && tk ? (kda[0] + kda[2]) / tk : null, win: m.winner === side, cspm: x.cs / min, gpm: x.gold / min, dpm: x.dmg / min, vpm: x.vis / min, share: tdmg ? x.dmg / tdmg : 0, taken: +x.taken || 0, gd: o ? x.gold - o.gold : null, csd: o ? x.cs - o.cs : null };
        rows.push(r);
        const a = (LA[lane] ||= { n: 0, cspm: 0, gpm: 0, dpm: 0, vpm: 0 });
        a.n++; for (const k of ['cspm', 'gpm', 'dpm', 'vpm']) a[k] += r[k];
      });
    }
  });
  // 선수별로 "전체"와 "라인별" 두 묶음에 같은 방식으로 쌓는다
  const bucket = () => ({ g: 0, w: 0, cspm: 0, gpm: 0, dpm: 0, vpm: 0, share: 0, taken: 0, wards: 0, multi: 0, on: 0, gd: 0, csd: 0, ic: 0, ig: 0, id: 0, iv: 0, kg: 0, k: 0, d: 0, a: 0, kpg: 0, kp: 0, xg: 0, xmin: 0, x: {} });
  const DT = {};
  rows.forEach((r) => {
    const a = LA[r.lane], ix = (k) => (a[k] > 0 ? r[k] / (a[k] / a.n) : 1), o = (DT[r.s.id] ||= { all: bucket(), lanes: {} });
    for (const d of [o.all, (o.lanes[r.lane] ||= bucket())]) {
      d.g++; if (r.win) d.w++;
      for (const k of ['cspm', 'gpm', 'dpm', 'vpm', 'share', 'taken']) d[k] += r[k];
      d.wards += +r.x.wards || 0; d.multi = Math.max(d.multi, +r.x.multi || 0);
      if (r.gd !== null) { d.on++; d.gd += r.gd; d.csd += r.csd; }
      d.ic += ix('cspm'); d.ig += ix('gpm'); d.id += ix('dpm'); d.iv += ix('vpm');
      if (r.kda) { d.kg++; d.k += r.kda[0]; d.d += r.kda[1]; d.a += r.kda[2]; if (r.kp !== null) { d.kpg++; d.kp += r.kp; } }
      if (r.x.v >= 2) { d.xg++; d.xmin += r.min; for (const k of XKEYS) d.x[k] = (d.x[k] || 0) + (+r.x[k] || 0); d.x.critMax = Math.max(d.x.critMax || 0, +r.x.crit || 0); }
    }
  });
  const fin = (d) => {
    const o = { g: d.g, w: d.w, cspm: d.cspm / d.g, gpm: d.gpm / d.g, dpm: d.dpm / d.g, vpm: d.vpm / d.g, share: d.share / d.g, taken: d.taken / d.g, wards: d.wards / d.g, multi: d.multi,
      gd: d.on ? d.gd / d.on : null, csd: d.on ? d.csd / d.on : null,
      kda: d.kg ? [d.k / d.kg, d.d / d.kg, d.a / d.kg] : null, kp: d.kpg ? d.kp / d.kpg : null,
      idx: { cs: Math.round((100 * d.ic) / d.g), gold: Math.round((100 * d.ig) / d.g), dmg: Math.round((100 * d.id) / d.g), vis: Math.round((100 * d.iv) / d.g) },
      xg: d.xg, xmin: d.xmin, x: d.xg ? d.x : null }; // x: 확장 지표의 합계(xg판, xmin분)
    o.score = Math.round((o.idx.gold + o.idx.dmg + o.idx.vis) / 3); // 라인 보정 종합(골드·피해·시야). CS는 서폿에게 의미가 없어 제외
    return o;
  };
  for (const s of Object.values(P)) {
    const o = DT[s.id]; if (!o) continue;
    s.dx = fin(o.all);
    s.dxl = Object.fromEntries(Object.entries(o.lanes).map(([l, d]) => [l, fin(d)]));
  }
  const list = Object.values(P);
  const days = Object.keys(dayCount).sort();
  const lastDay = days[days.length - 1] || null;
  for (const s of list) {
    s.wr = pct(s.rw, s.rg); // 승률: 승률 초기화권(players.wrAt)을 쓴 사람은 그 뒤 경기만(rg·rw). 안 쓴 사람은 g·w와 같음. 판수(g)는 그대로
    s.recent = s.results.slice(-5);
    const r = s.recent.length ? s.recent.filter(Boolean).length / s.recent.length : null;
    s.cond = r === null ? '➖' : r >= 0.8 ? '⬆️' : r >= 0.6 ? '↗️' : r === 0.5 ? '➡️' : r >= 0.2 ? '↘️' : '⬇️';
    s.rel = s.g === 0 ? ['⚪', '미검증'] : s.g < 5 ? ['🔴', '낮음'] : s.g < 15 ? ['🟡', '보통'] : ['🟢', '높음'];
    s.avg = avgScore(s.p);
    s.ovr = ovrOf(s.p, s.mmr);
    s.today = lastDay ? s.days[lastDay] || blank() : blank();
    s.lanesPlayed = LANES.filter((l) => s.lanes[l].g).length;
    s.champKinds = Object.keys(s.champs).length;
    s.champG = Object.values(s.champs).reduce((a, c) => a + c.g, 0);
  }
  const byOvr = [...list].sort((a, b) => b.ovr - a.ovr);
  byOvr.forEach((s, i) => (s.ovrRank = i + 1));
  const laneAvg = {}, laneRank = {};
  LANES.forEach((l) => {
    laneAvg[l] = list.length ? list.reduce((a, s) => a + (+s.p.scores?.[l] || 0), 0) / list.length : 0;
    [...list].sort((a, b) => (b.p.scores?.[l] || 0) - (a.p.scores?.[l] || 0)).forEach((s, i) => ((laneRank[s.id] ||= {})[l] = i + 1));
  });
  const q15 = list.filter((s) => s.rg >= 15).sort((a, b) => b.wr - a.wr)[0];
  const maxG = Math.max(0, ...list.map((s) => s.g));
  const todayTopW = Math.max(0, ...list.map((s) => s.today.w));
  const dx3 = list.filter((s) => s.dx && s.dx.g >= 3), topOf = (k) => [...dx3].sort((a, b) => b.dx[k] - a.dx[k])[0];
  const ctx = { q15, maxG, todayTopW, top: byOvr[0], together, versus, topVis: topOf('vpm'), topTank: topOf('taken'), topScore: [...dx3].sort((a, b) => b.dx.score - a.dx.score)[0] };
  for (const s of list) s.titles = TITLES.filter((t) => { try { return t.test(s, ctx); } catch { return false; } });
  // 챔피언 장인 배지(2026-12-01): 한 챔피언으로 10판 이상 · 승률 60% 이상이면 '○○ 장인'을 칭호 맨 앞에(여럿이면 승률 → 판수 순으로 가장 좋은 하나, 나머지는 설명에)
  for (const s of list) {
    const ms = Object.entries(s.champs || {}).filter(([, v]) => v.g >= MASTER_G && v.w / v.g >= MASTER_WR).sort((a, b) => b[1].w / b[1].g - a[1].w / a[1].g || b[1].g - a[1].g);
    s.masters = ms.map(([c, v]) => ({ c, g: v.g, w: v.w }));
    if (ms.length) s.titles.unshift({ e: '🛠️', n: `${ms[0][0]} 장인`, d: `챔피언 장인: 한 챔피언 ${MASTER_G}판 이상 · 승률 ${MASTER_WR * 100}% 이상 · ` + s.masters.map((m) => `${m.c} ${m.g}판 ${Math.round((m.w / m.g) * 100)}%`).join(', '), master: ms[0][0] });
  }

  const best10 = list.filter((s) => s.rg >= 10).sort((a, b) => b.wr - a.wr)[0];
  const best5 = list.filter((s) => s.rg >= 5).sort((a, b) => b.wr - a.wr)[0];
  const n = matches.length;
  const series = Object.entries(seriesMap).map(([id, ms]) => ({ id, ms, day: dayKey(ms[0].at), at: ms[0].at })).sort((a, b) => a.at - b.at);
  return {
    cfg, P, list, byOvr, matches, MI, together, versus, laneVs, laneAvg, laneRank, series, days, lastDay,
    champs: Object.values(champs).sort((a, b) => b.g - a.g || b.w - a.w),
    sum: {
      n, blueW, redW: n - blueW, days: days.length, lastDayN: lastDay ? dayCount[lastDay] : 0,
      hit: pct(hit, hitN), avgGap: n ? gapSum / n : 0, balance: n ? Math.round(100 - (devSum / n) * 200) : null, upsets, maxUpset,
      active: list.filter((s) => s.g).length, best5, best10, hof, maxG, mostIds: list.filter((s) => s.g === maxG && maxG).map((s) => s.id),
      winStreak: [...list].sort((a, b) => b.cur - a.cur)[0], loseStreak: [...list].sort((a, b) => a.cur - b.cur)[0],
    },
  };
}

// ---------- 예측 보정(관리 > 설정) ----------
// 예상승률 = 1 / (1 + 10^(−점수차/스케일)). 스케일은 '점수 몇 점 차이가 몇 % 유리한가'를 정한다(작을수록 점수 차에 민감).
// 지금까지 경기마다 '기록 당시 라인 점수 차(블루−레드)'와 실제 결과로, 결과를 가장 잘 설명하는 스케일(로그 손실 최소)을 찾는다.
// 스케일은 '누가 유리한가'를 바꾸지 않으므로 적중률은 그대로이고, '몇 %'가 실제 승률과 맞아지게 한다(60%라고 하면 실제로 10판 중 6판 정도 이김).
// ---------- 시즌: 3개월(분기, 새벽 6시 기준 dayKey). 2026년 4분기(10~12월)가 시즌 0(프리시즌) ----------
// 저장하는 값 없음. 그 시즌 경기만 골라 compute()로 다시 계산하되, MMR은 시즌 직전의 통산 MMR에서 이어 간다(초기화 없음 → 팀 균형·예측과 같은 값).
// 시즌 순위: 그 시즌 20판 이상(2026-12-17부터 고정 · 전: 최다 출전의 절반, 그 전 2/3) 뛴 사람 중 승률 순 → 같으면 판수 많은 순 → MMR 높은 순
export const SZ0 = 2026 * 4 + 3; // 2026년 4분기
const szIdx = (k) => +k.slice(0, 4) * 4 + (+k.slice(5) - 1);
const szOf = (i) => `${Math.floor(i / 4)}Q${(i % 4) + 1}`;
export const szKey = (at) => { const d = dayKey(at); return `${d.slice(0, 4)}Q${Math.ceil(+d.slice(5, 7) / 3)}`; };
export const szNo = (k) => szIdx(k) - SZ0;
export const szName = (k) => (szNo(k) === 0 ? '시즌 0 · 프리시즌' : `시즌 ${szNo(k)}`);
export const szShort = (k) => `S${szNo(k)}`;
export const szRange = (k) => { const y = +k.slice(0, 4), q = +k.slice(5); return [new Date(y, (q - 1) * 3, 1, 6).getTime(), new Date(y, q * 3, 1, 6).getTime()]; }; // [시작, 끝)
export const szMonths = (k) => { const q = +k.slice(5); return `${k.slice(0, 4)}년 ${(q - 1) * 3 + 1}~${q * 3}월`; };
export const szCur = (t = Date.now()) => szKey(t);
export const szList = (t = Date.now()) => { const out = []; for (let i = szIdx(szCur(t)); i >= SZ0; i--) out.push(szOf(i)); return out; }; // 최신 시즌부터
export const RANK_MIN_G = 20;
export function seasonCompute(full, playerList, matchList, settings, k) {
  const [a, b] = szRange(k);
  const ms = matchList.filter((m) => !m.deleted && m.winner && m.at >= a && m.at < b);
  const mmr0 = {};
  for (const s of full.list) { let v = s.mmrInit; for (const h of s.hist) { if (h.at >= a) break; v = h.mmr; } mmr0[s.id] = v; }
  const st = compute(playerList, ms, settings, { mmr0 });
  const played = st.list.filter((s) => s.g > 0), max = played.reduce((m, s) => Math.max(m, s.g), 0), need = RANK_MIN_G; // 2026-12-17 순위 자격 20판 고정(전: 최다 출전의 절반)
  const ranked = played.filter((s) => s.rg >= need).sort((x, y) => y.rw / y.rg - x.rw / x.rg || y.g - x.g || y.mmr - x.mmr); // 승률 초기화한 사람은 초기화 뒤 판수로 자격
  for (const s of st.list) s.srk = 0;
  ranked.forEach((s, i) => (s.srk = i + 1));
  const mvp = played.map((s) => ({ s, up: s.mmr - mmr0[s.id] })).sort((x, y) => y.up - x.up)[0] || null; // 시즌 중 MMR이 가장 많이 오른 사람
  const most = [...played].sort((x, y) => y.g - x.g || y.w - x.w)[0] || null;
  return { k, a, b, st, n: ms.length, max, need, ranked, mvp, most, mmr0, done: Date.now() >= b };
}

export const CAL_MIN = 30, CAL_BINS = [[0.5, 0.55], [0.55, 0.6], [0.6, 0.65], [0.65, 0.7], [0.7, 1.01]];
export function calibrate(st, scale = st.cfg.scale) {
  const rows = st.matches.map((m) => { const mi = st.MI[m.id]; return { d: mi.bs - mi.rs, w: m.winner === 'blue' ? 1 : 0, eb: mi.eb, snap: m.snap?.pBlue != null }; });
  const use = rows.filter((r) => Math.abs(r.d) > 1e-9), n = use.length; // 점수가 똑같았던 경기는 스케일과 상관없이 50%라 뺀다
  const loss = (sc) => use.reduce((a, r) => { const p = Math.min(1 - 1e-9, Math.max(1e-9, winProb(r.d, sc))); return a - Math.log(r.w ? p : 1 - p); }, 0) / (n || 1);
  const brier = (sc) => use.reduce((a, r) => a + (winProb(r.d, sc) - r.w) ** 2, 0) / (n || 1);
  let best = scale, bl = loss(scale);
  for (let sc = sk(2), hi = sk(200); sc <= hi + 1e-9; sc += 0.5) { const l = loss(sc); if (l < bl - 1e-12) { bl = l; best = sc; } }
  const bins = (sc) => CAL_BINS.map(([lo, hi]) => {
    const g = use.map((r) => { const p = winProb(r.d, sc), fav = p >= 0.5; return { p: fav ? p : 1 - p, win: fav ? r.w : 1 - r.w }; }).filter((x) => x.p >= lo && x.p < hi);
    return { lo, hi, n: g.length, pred: g.length ? g.reduce((a, x) => a + x.p, 0) / g.length : null, real: g.length ? g.reduce((a, x) => a + x.win, 0) / g.length : null };
  });
  const hitOf = (f) => { const v = rows.map(f).filter((x) => x !== null); return v.length ? { n: v.length, pct: pct(v.filter(Boolean).length, v.length) } : { n: 0, pct: null }; };
  return {
    n, total: rows.length, scale, best, capped: best >= sk(200), noSnap: rows.filter((r) => !r.snap).length,
    cur: { loss: loss(scale), brier: brier(scale), bins: bins(scale) }, rec: { loss: bl, brier: brier(best), bins: bins(best) },
    hitScore: hitOf((r) => (Math.abs(r.d) > 1e-9 ? (r.d > 0) === !!r.w : null)), // 라인 점수가 높은 팀이 이긴 비율
    hitMmr: hitOf((r) => (r.eb != null && Math.abs(r.eb - 0.5) > 0.005 ? (r.eb > 0.5) === !!r.w : null)), // 경기 직전 MMR이 높은 팀이 이긴 비율(참고)
    blue: pct(rows.filter((r) => r.w).length, rows.length),
  };
}

// 듀오(together 'a|b')·상대(versus 'a>b') 기록을 선수별로 한 번만 묶어 둔다(선수×칭호마다 전체를 훑지 않도록). 결과는 예전과 같다
const PIDX = new WeakMap();
const pairIdx = (map, self) => {
  let o = PIDX.get(map); if (!o) PIDX.set(map, (o = {}));
  const key = self ? 's' : 't'; if (o[key]) return o[key];
  const ix = new Map();
  for (const [k, v] of Object.entries(map)) {
    const ids = self ? [k.slice(0, k.indexOf('>'))] : [...new Set(k.split('|'))];
    for (const id of ids) { let a = ix.get(id); if (!a) ix.set(id, (a = [])); a.push(v); }
  }
  return (o[key] = ix);
};
const anyPair = (s, c, map, self, min, ok) => (pairIdx(map, self).get(s.id) || []).some((v) => v.g >= min && ok((v.w / v.g) * 100));
const first5 = (s) => s.results.slice(0, 5).filter(Boolean).length;
const last5 = (s) => s.recent.filter(Boolean).length;
const all8 = (s) => LANES.every((l) => (s.p.scores?.[l] || 0) >= sk(8));
export const MASTER_G = 10, MASTER_WR = 0.6; // 챔피언 장인 배지 기준(compute에서 칭호 맨 앞에 붙임)
export const TITLES = [
  { e: '👑', n: '천하제일인', d: '15판 이상 출전자 중 승률 1위 (승률 55% 이상)', test: (s, c) => c.q15 === s && s.wr >= 55 },
  { e: '🐐', n: '리그의 지배자', d: '오버롤 1위 + 10판 이상 출전', test: (s, c) => c.top === s && s.g >= 10 },
  { e: '🌟', n: '금일무쌍', d: '최근 내전에서 가장 많이 이긴 사람 (3승 이상)', test: (s, c) => s.today.w >= 3 && s.today.w === c.todayTopW },
  { e: '💯', n: '천하무적', d: '10판 이상 뛰고 한 번도 안 짐', test: (s) => s.rg >= 10 && s.rw === s.rg },
  { e: '☀️', n: '경공비상', d: '최근 내전 4판 이상 뛰고 전승', test: (s) => s.today.g >= 4 && s.today.w === s.today.g },
  { e: '🚌', n: '일기당천', d: '15판 이상, 승률 70% 이상', test: (s) => s.rg >= 15 && s.wr >= 70 },
  { e: '🔥', n: '살성강림', d: '지금 5연승 이상 진행 중', test: (s) => s.cur >= 5 },
  { e: '📈', n: '내공폭발', d: '10판 이상 + 최근 5판 중 4승 이상', test: (s) => s.g >= 10 && last5(s) >= 4 },
  { e: '🏅', n: '라인고수', d: '한 라인 10판 이상, 그 라인 승률 65% 이상', test: (s) => LANES.some((l) => s.lanes[l].g >= 10 && s.lanes[l].w / s.lanes[l].g >= 0.65) },
  { e: '🔵', n: '청룡수호', d: '블루 진영 10판 이상, 승률 70% 이상', test: (s) => s.side.blue.g >= 10 && s.side.blue.w / s.side.blue.g >= 0.7 },
  { e: '🔴', n: '주작수호', d: '레드 진영 10판 이상, 승률 70% 이상', test: (s) => s.side.red.g >= 10 && s.side.red.w / s.side.red.g >= 0.7 },
  { e: '🐶', n: '이약제강', d: '업셋(예상승률 40% 미만) 승리 4회 이상', test: (s) => s.upsetWins >= 4 },
  { e: '🎲', n: '역천자', d: '예상승률 50% 미만 팀으로 6승 이상', test: (s) => s.dogWins >= 6 },
  { e: '💞', n: '의형제', d: '같은 팀일 때 승률 75% 이상인 듀오가 있음 (함께 10판 이상)', test: (s, c) => anyPair(s, c, c.together, false, 10, (w) => w >= 75) },
  { e: '🍖', n: '흡성대법', d: '맞붙으면 75% 이상 이기는 상대가 있음 (10판 이상)', test: (s, c) => anyPair(s, c, c.versus, true, 10, (w) => w >= 75) },
  { e: '🃏', n: '땜빵장인', d: '10판 이상 + 주라인이 아닌 라인에서 5승 이상', test: (s) => s.g >= 10 && s.off.w >= 5 },
  { e: '🧭', n: '십팔반무예', d: '10판 이상 + 4개 이상 라인을 플레이', test: (s) => s.g >= 10 && s.lanesPlayed >= 4 },
  { e: '🔒', n: '일로정진', d: '10판 이상, 한 라인만 플레이', test: (s) => s.g >= 10 && s.lanesPlayed === 1 },
  { e: '🏃', n: '금강불괴', d: '최근 내전 7판 이상 출전', test: (s) => s.today.g >= 7 },
  { e: '🎖️', n: '불철주야', d: '가장 많이 출전한 사람 (10판 이상)', test: (s, c) => s.g >= 10 && s.g === c.maxG },
  { e: '🎢', n: '음양교차', d: '10판 이상 + 최근 4판이 승·패 번갈아 나옴', test: (s) => { const r = s.results.slice(-4); return s.g >= 10 && r[0] !== r[1] && r[1] !== r[2] && r[2] !== r[3]; } },
  { e: '🌱', n: '강호초출', d: '아직 1~4판만 뜀', test: (s) => s.g >= 1 && s.g <= 4 },
  { e: '😱', n: '숙적있음', d: '맞붙었을 때 승률 25% 이하인 상대가 있음 (10판 이상)', test: (s, c) => anyPair(s, c, c.versus, true, 10, (w) => w <= 25) },
  { e: '🙈', n: '내부의 적', d: '10판 이상 + 예상승률 60% 이상 팀에서 4패 이상', test: (s) => s.g >= 10 && s.favLosses >= 4 },
  { e: '🫠', n: '주화입마', d: '10판 이상 + 최근 5판 중 1승 이하', test: (s) => s.g >= 10 && last5(s) <= 1 },
  { e: '🌧️', n: '폐관수련', d: '최근 내전 4판 이상 뛰고 전패', test: (s) => s.today.g >= 4 && s.today.w === 0 },
  { e: '🧊', n: '점혈당함', d: '지금 5연패 이상 진행 중', test: (s) => s.cur <= -5 },
  { e: '🧳', n: '표국손님', d: '15판 이상, 승률 30% 이하', test: (s) => s.rg >= 15 && s.wr <= 30 },
  { e: '💤', n: '은거기인', d: '마지막 출전이 30일 이상 전', test: (s) => s.g > 0 && Date.now() - s.lastAt > 30 * 864e5 },
  { e: '😇', n: '살신성인', d: '10판 이상, 절반 이상을 주라인이 아닌 라인에서 희생', test: (s) => s.g >= 10 && s.off.g / s.g >= 0.5 },
  { e: '🌋', n: '일일천하', d: '하루에 5승 이상 기록한 적 있음', test: (s) => Object.values(s.days).some((d) => d.w >= 5) },
  { e: '🍀', n: '기연', d: '10판 이상, 실제 승률이 평균 예상 승률보다 15%p 이상 높음', test: (s) => s.rg >= 10 && s.rg === s.g && s.wr - (s.pSum / s.g) * 100 >= 15 },
  { e: '🐢', n: '대기만성', d: '10판 이상, 처음 5판 2승 이하 → 최근 5판 4승 이상', test: (s) => s.g >= 10 && first5(s) <= 2 && last5(s) >= 4 },
  { e: '📉', n: '용두사미', d: '10판 이상, 처음 5판 4승 이상 → 최근 5판 1승 이하', test: (s) => s.g >= 10 && first5(s) >= 4 && last5(s) <= 1 },
  { e: '🌈', n: '천변만화', d: '내전에서 서로 다른 챔피언 10종 이상 사용', test: (s) => s.champKinds >= 10 },
  { e: '🔂', n: '독문절기', d: '챔피언 기록 10판 이상, 절반 이상을 한 챔피언으로', test: (s) => s.champG >= 10 && Object.values(s.champs).some((c) => c.g / s.champG >= 0.5) },
  { e: '🌙', n: '야행객', d: '새벽(0시~5시)에 뛴 경기 5판 이상', test: (s) => s.dawn >= 5 },
  { e: '🧲', n: '청룡문도', d: '10판 이상, 80% 이상을 블루 진영에서만 출전', test: (s) => s.g >= 10 && s.side.blue.g / s.g >= 0.8 },
  { e: '🧲', n: '주작문도', d: '10판 이상, 80% 이상을 레드 진영에서만 출전', test: (s) => s.g >= 10 && s.side.red.g / s.g >= 0.8 },
  { e: '🎰', n: '도신', d: '10판 이상, 30% 이상을 예상 승률 40% 미만 팀에서 출전', test: (s) => s.g >= 10 && s.dogGames / s.g >= 0.3 },
  { e: '⚖️', n: '음양평형', d: '10판 이상, 승률이 딱 50%', test: (s) => s.g >= 10 && s.w * 2 === s.g },
  { e: '🍚', n: '국밥', get d() { return `모든 라인 점수 ${sk(8)}점 이상, 어디 넣어도 든든`; }, test: (s) => all8(s) },
  { e: '🦄', n: '한우물', get d() { return `한 라인 ${sk(15)}점 이상, 나머지는 모두 ${sk(6)}점 이하`; }, test: (s) => { const v = LANES.map((l) => s.p.scores?.[l] || 0).sort((a, b) => b - a); return v[0] >= sk(15) && v[1] <= sk(6); } },
  // --- 리플레이·KDA 기록 기반 ---
  { e: '💥', n: '파천신공', d: '리플레이 3판 이상, 팀 피해량의 평균 30% 이상을 혼자 담당', test: (s) => s.dx?.g >= 3 && s.dx.share >= 0.3 },
  { e: '🌾', n: '곡창지기', d: '리플레이 3판 이상, 분당 CS 7개 이상', test: (s) => s.dx?.g >= 3 && s.dx.cspm >= 7 },
  { e: '👁️', n: '천리안', d: '리플레이 3판 이상, 분당 시야 점수 리그 1위', test: (s, c) => c.topVis === s },
  { e: '🧱', n: '철포삼', d: '리플레이 3판 이상, 평균 받은 피해량 리그 1위', test: (s, c) => c.topTank === s },
  { e: '🎯', n: '기선제압', d: '리플레이 3판 이상, 맞라인 상대보다 평균 골드 1,000 이상 앞섬', test: (s) => s.dx?.g >= 3 && s.dx.gd >= 1000 },
  { e: '🏯', n: '절대고수', d: '리플레이 3판 이상, 라인 보정 종합 지수 리그 1위 (110 이상)', test: (s, c) => c.topScore === s && s.dx.score >= 110 },
  { e: '🩸', n: '살수', d: 'KDA 기록 5판 이상, 평균 8킬 이상', test: (s) => s.kdaG >= 5 && s.kda[0] / s.kdaG >= 8 },
  { e: '🤝', n: '협객', d: 'KDA 기록 5판 이상, 평균 어시스트 10 이상', test: (s) => s.kdaG >= 5 && s.kda[2] / s.kdaG >= 10 },
  { e: '💀', n: '황천길 단골', d: 'KDA 기록 5판 이상, 평균 7데스 이상', test: (s) => s.kdaG >= 5 && s.kda[1] / s.kdaG >= 7 },
  { e: '🪶', n: '불사신', d: 'KDA 기록 5판 이상, 평균 2.5데스 이하', test: (s) => s.kdaG >= 5 && s.kda[1] / s.kdaG <= 2.5 },
  { e: '🕊️', n: '무혈입성', d: '킬 없이 승리한 경기가 있음', test: (s) => s.zkw >= 1 },
  { e: '👻', n: '무영객', d: '명단에는 있는데 아직 한 판도 안 뜀', test: (s) => s.g === 0 },
];

// ---------- 케미 기준 (케미 분석, 선수 카드, 홈 공지 공용) ----------
// 1) 최소 판수(min) 이상 함께/상대한 기록만 본다.
// 2) 순위는 "보정 승률" (승+2)/(판+4) 로 매긴다. 표본이 적을수록 50%에 가깝게 당겨져 3전 3승이 20전 15승을 이기지 못한다.
// 3) 좋은 관계(베스트 듀오·내가 강한 상대)는 실제 승률이 50%를 넘을 때만, 나쁜 관계(상극 듀오·천적)는 50% 미만일 때만 선정한다.
// 4) 한 사람은 네 칸 중 한 칸에만 나온다. 겹치면 50%에서 더 멀리 벗어난(=더 뚜렷한) 관계가 그 사람을 가져가고, 다른 칸은 차순위로 채운다.
export const adjWr = (v) => (v.w + 2) / (v.g + 4);
export function chem(st, id, min) {
  const duo = [], vs = [];
  for (const [k, v] of Object.entries(st.together)) {
    const [a, b] = k.split('|');
    if ((a === id || b === id) && v.g >= min) duo.push({ id: a === id ? b : a, ...v, wr: pct(v.w, v.g), adj: adjWr(v) });
  }
  for (const [k, v] of Object.entries(st.versus)) {
    const [a, b] = k.split('>');
    if (a === id && v.g >= min) vs.push({ id: b, ...v, wr: pct(v.w, v.g), adj: adjWr(v) });
  }
  const cand = [];
  duo.forEach((x) => { if (x.w * 2 > x.g) cand.push(['best', x, x.adj - 0.5]); else if (x.w * 2 < x.g) cand.push(['worst', x, 0.5 - x.adj]); });
  vs.forEach((x) => { if (x.w * 2 > x.g) cand.push(['prey', x, x.adj - 0.5]); else if (x.w * 2 < x.g) cand.push(['nemesis', x, 0.5 - x.adj]); });
  const out = { duo, vs, best: null, worst: null, prey: null, nemesis: null }, taken = new Set();
  cand.sort((a, b) => b[2] - a[2] || b[1].g - a[1].g).forEach(([slot, x]) => { if (!out[slot] && !taken.has(x.id)) { out[slot] = x; taken.add(x.id); } });
  return out;
}
// 리그 전체 듀오 순위: 승률 50% 초과 조합만 "최강", 50% 미만 조합만 "상극" 후보가 된다(같은 조합이 양쪽에 나오지 않는다)
export function duoRank(st, min, n = 15) {
  const pairs = Object.entries(st.together).filter(([, v]) => v.g >= min).map(([k, v]) => ({ ids: k.split('|'), ...v, wr: pct(v.w, v.g), adj: adjWr(v) }));
  return {
    top: pairs.filter((x) => x.w * 2 > x.g).sort((a, b) => b.adj - a.adj || b.g - a.g).slice(0, n),
    low: pairs.filter((x) => x.w * 2 < x.g).sort((a, b) => a.adj - b.adj || b.g - a.g).slice(0, n),
  };
}

// 라인업 평가 (오늘의 내전 보드)
// 팀 점수에 쓰는 라인 점수 = 관리자가 매긴 라인 점수 그대로(2026-12-01에 넣었던 '라인 실전 보정'은 2026-12-03에 뺌)
export const laneScore = (st, id, l) => +st.P[id]?.p.scores?.[l] || 0;
// 오늘(내전 날짜, 새벽 6시 기준) 뛴 판수
export const todayG = (s) => s?.days?.[dayKey(Date.now())]?.g || 0;
export function evalLineup(blue, red, st) {
  const sc = (id, l) => (id && st.P[id] ? laneScore(st, id, l) : 0);
  const lanes = LANES.map((l, i) => ({ lane: l, b: blue[i], r: red[i], bs: sc(blue[i], l), rs: sc(red[i], l) }));
  const bs = lanes.reduce((a, x) => a + x.bs, 0), rs = lanes.reduce((a, x) => a + x.rs, 0);
  const mm = (ids) => { const v = ids.filter((id) => st.P[id]); return v.length ? v.reduce((a, id) => a + st.P[id].mmr, 0) / v.length : 0; };
  const full = blue.every(Boolean) && red.every(Boolean);
  return { lanes, bs, rs, pBlue: winProb(bs - rs, st.cfg.scale), mmrB: mm(blue), mmrR: mm(red), full };
}
// AI 팀 배정: 라인마다 두 사람이 정해져 있을 때 누가 블루/레드로 갈지 2^5가지를 모두 따져 점수 합 차이가 가장 작은 배치를 고른다.
// 규칙: 원딜 중 점수가 더 높은 사람과 서폿 중 점수가 더 높은 사람은 같은 팀이 될 수 없다(둘 중 한 라인이라도 동점이면 이 규칙은 적용하지 않음).
// 차이가 같으면 MMR 평균 차이가 작은 배치 → 지금 자리에서 덜 옮기는 배치 순으로 고른다.
// pairs: LANES 순서로 [지금 블루, 지금 레드] 5쌍. 돌려주는 값: { blue, red, diff, mmrGap, swaps }
// AI 팀 나누기 기준(2026-12-15, 2026-12-18부터는 관리 화면이 아니라 팀 구성하기 AI 추천 투표 창에서 판마다 고름 — js/aivote.js):
// 라인을 탑·정글·미드·바텀(원딜+서폿) 넷으로 보고 둘씩 묶어, 바텀은 원딜·서폿 평균(÷2)으로 봐서 네 덩어리를 같은 무게로.
// 한 팀은 앞 묶음이, 다른 팀은 뒤 묶음이 더 강하게 엇갈리도록(어느 팀이 어느 쪽인지는 상관없음) 나누고, 그중 전체 점수 차가 가장 작게.
// 'min' = 점수 최소차(전체 점수 차 최소, 같으면 바텀 차이 작은 쪽). '' = 예전 방식(바텀 합이 가장 비슷한 조합 중 전체 점수 차 최소). 엇갈리게 못 나누면 fail 표시 + 예전 방식 배치
export const AI_SPLITS = { tj: [['top', 'jg'], ['mid', 'bot']], tm: [['top', 'mid'], ['jg', 'bot']], tb: [['top', 'bot'], ['jg', 'mid']] };
export const AI_KEYS = ['tj', 'tm', 'tb', 'min']; // 투표 창 카드 순서
const GNAME = { top: '탑', jg: '정글', mid: '미드', bot: '바텀' };
export const splitName = (k) => (AI_SPLITS[k] ? AI_SPLITS[k].map((g) => g.map((x) => GNAME[x]).join('·')).join(' vs ') : k === 'min' ? '점수 최소차' : '');
// 알림 문구: '탑·정글 vs 미드·바텀 기준 · 블루 탑·정글 강세 / 레드 미드·바텀 강세'(못 맞췄으면 그 사실)
export const splitMsg = (sp) => { if (!sp) return ''; if (sp.fail) return `${sp.name} 기준으로 엇갈리게 나눌 수 없어 점수 차만 맞춤`; const [ga, gb] = sp.name.split(' vs '), o = sp.a === 'blue' ? 'red' : 'blue', T = { blue: '블루', red: '레드' }; return `${sp.name} 기준 · ${T[sp.a]} ${ga} 강세 / ${T[o]} ${gb} 강세`; };
export function aiBalance(pairs, st, k = '') {
  if (pairs.length !== 5 || pairs.some((p) => !p[0] || !p[1])) return null;
  const A = LANES.indexOf('adc'), U = LANES.indexOf('sup');
  const sc = (id, l) => laneScore(st, id, l), mmr = (id) => st.P[id]?.mmr || 1200;
  const unit = (team, g) => (g === 'bot' ? (sc(team[A], 'adc') + sc(team[U], 'sup')) / 2 : sc(team[LANES.indexOf(g)], g)); // 바텀 = 원딜·서폿 평균(다른 라인과 같은 무게, 2026-12-15)
  const better = (c, b) => !b || c.diff < b.diff || (c.diff === b.diff && (c.mmrGap < b.mmrGap - 0.5 || (Math.abs(c.mmrGap - b.mmrGap) <= 0.5 && c.swaps < b.swaps)));
  const G = AI_SPLITS[k];
  // 예전 방식: 바텀(원딜+서폿) 합 차이가 가장 작은 조합만 후보로 → 그중 전체 점수 차가 가장 작게
  const bot = (b, r) => Math.abs(unit(b, 'bot') - unit(r, 'bot'));
  let botMin = Infinity, best = null, bestG = null;
  const cands = [];
  for (let mask = 0; mask < 32; mask++) {
    const blue = [], red = [];
    pairs.forEach(([x, y], i) => { const sw = (mask >> i) & 1; blue.push(sw ? y : x); red.push(sw ? x : y); });
    const bs = blue.reduce((s, id, i) => s + sc(id, LANES[i]), 0), rs = red.reduce((s, id, i) => s + sc(id, LANES[i]), 0);
    const c = { blue, red, bs, rs, diff: Math.round(Math.abs(bs - rs) * 100) / 100, mmrGap: Math.abs(blue.reduce((s, id) => s + mmr(id), 0) - red.reduce((s, id) => s + mmr(id), 0)) / 5, swaps: [...Array(5).keys()].filter((i) => (mask >> i) & 1).length, bot: Math.round(bot(blue, red) * 100) / 100 };
    botMin = Math.min(botMin, c.bot); cands.push(c);
    if (G) {
      const da = G[0].reduce((s, g) => s + unit(blue, g) - unit(red, g), 0), db = G[1].reduce((s, g) => s + unit(blue, g) - unit(red, g), 0);
      if (da * db < 0 && better(c, bestG)) bestG = { ...c, split: { k, name: splitName(k), da: Math.round(da * 100) / 100, db: Math.round(db * 100) / 100, a: da > 0 ? 'blue' : 'red' } }; // 묶음 강한 쪽이 엇갈림
    }
  }
  if (bestG) return bestG;
  if (k === 'min') { // 점수 최소차(2026-12-18 투표 창 ④): 묶음·바텀 상관없이 전체 점수 차 최소 → 같으면 바텀 차이 작은 쪽 → MMR → 덜 옮기는 쪽
    for (const c of cands) if (!best || c.diff < best.diff || (c.diff === best.diff && (c.bot < best.bot - 1e-9 || (Math.abs(c.bot - best.bot) <= 1e-9 && better(c, best))))) best = c;
    return best;
  }
  for (const c of cands) if (c.bot <= botMin + 1e-9 && better(c, best)) best = c;
  return G ? { ...best, split: { k, name: splitName(k), fail: true } } : best;
}
export function bestDuo(ids, st, min = 3) {
  let best = null;
  ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => {
    const v = a && b && st.together[pk(a, b)];
    if (v && v.g >= min && (!best || adjWr(v) > adjWr(best))) best = { a, b, ...v };
  }));
  return best;
}
export function commentary(ev, st) {
  if (!ev.full) return '🎙️ 양 팀 10명을 모두 배치하면 해설위원이 한마디 합니다.';
  const nm = (id) => st.P[id]?.name || '?';
  const out = [];
  const d = Math.abs(ev.pBlue - 0.5);
  out.push(d < 0.04 ? '이야~ 이건 정말 누가 이길지 모르겠습니다!' : d < 0.1 ? `${ev.pBlue > 0.5 ? '블루' : '레드'}가 살짝 웃고 있지만 뚜껑은 열어봐야 압니다!` : `점수만 보면 ${ev.pBlue > 0.5 ? '블루' : '레드'} 쪽으로 기울었습니다. 팀 다시 짜야 하는 거 아닙니까?`);
  if (Math.abs(ev.mmrB - ev.mmrR) >= 5) out.push(d >= 0.04 && ev.mmrB > ev.mmrR === ev.pBlue > 0.5 ? `MMR도 ${ev.mmrB > ev.mmrR ? '블루' : '레드'}가 더 높아요!` : `그런데 MMR은 ${ev.mmrB > ev.mmrR ? '블루' : '레드'}가 더 높아요!`);
  const key = [...ev.lanes].sort((a, b) => Math.abs(b.bs - b.rs) - Math.abs(a.bs - a.rs))[0];
  if (Math.abs(key.bs - key.rs) >= sk(3)) out.push(`오늘 승부처는 ${LANE_NAME[key.lane]}! ${nm(key.bs > key.rs ? key.b : key.r)} 선수가 여기서 확실히 앞서 있어요!`);
  let h2h = null;
  ev.lanes.forEach((x) => {
    const v = st.laneVs[x.b]?.[x.lane + '|' + x.r];
    if (v && v.g >= 2 && (!h2h || v.g > h2h.v.g)) h2h = { x, v };
  });
  if (h2h) {
    const { x, v } = h2h, bw = v.w, rw = v.g - v.w;
    if (bw !== rw) out.push(`${LANE_NAME[x.lane]}에서는 ${nm(bw > rw ? x.b : x.r)} 선수가 ${nm(bw > rw ? x.r : x.b)} 선수 상대로 ${Math.max(bw, rw)}승 ${Math.min(bw, rw)}패! ${nm(bw > rw ? x.r : x.b)} 선수, 오늘은 복수할 수 있을까요?`);
  }
  return '🎙️ ' + out.join(' ');
}
export function playerLine(s, st) {
  const sc = LANES.map((l) => [l, +s.p.scores?.[l] || 0]).sort((a, b) => b[1] - a[1]);
  const out = [`OVR ${s.ovrRank}위 · ${LANE_NAME[sc[0][0]]} ${sc[0][1]}점` + (sc[0][1] - sc[1][1] >= sk(4) ? `, 2순위보다 ${+(sc[0][1] - sc[1][1]).toFixed(1)}점 높은 뚜렷한 원포지션 강자입니다.` : sc[0][1] - sc[4][1] <= sk(3) ? '의 올라운더입니다.' : '가 주무기입니다.')];
  if (!s.g) return out[0] + ' 아직 내전 출전 기록이 없습니다.';
  const ml = LANES.map((l) => [l, s.lanes[l]]).sort((a, b) => b[1].g - a[1].g)[0];
  out.push(`실전 최다 출전은 ${LANE_NAME[ml[0]]}(${ml[1].g}판·${pct(ml[1].w, ml[1].g)}%)입니다.`);
  if (s.cur >= 3) out.push(`현재 ${s.cur}연승으로 흐름을 주도하고 있습니다.`);
  if (s.cur <= -3) out.push(`현재 ${-s.cur}연패, 반등이 필요한 시점입니다.`);
  const ch = Object.entries(s.champs).sort((a, b) => b[1].g - a[1].g)[0];
  if (ch) out.push(ch[1].g >= 3 ? `내전 모스트는 ${ch[0]}(${ch[1].g}판)입니다.` : `내전 챔피언은 ${s.champG}판 ${s.champKinds}종으로 아직 고정 픽이 없습니다.`);
  return out.join(' ');
}
