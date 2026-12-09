// 문파 퀘스트(2026-11-30): 매주(월요일 새벽 6시) 퀘스트 5개가 자동으로 바뀐다. 정파·마교가 같은 5개를 받고 각자 깬다.
// 저장하는 것은 없다. 어떤 퀘스트가 나올지·목표치는 주(週) 이름으로 정해지는 난수라 모두의 화면에서 같고, 진행도·달성·보상은 경기 기록에서 매번 계산한다.
// · 고르는 법: 문파 창설 주부터 한 주씩, 고른 퀘스트 목록(11개)에서 지난주에 나온 5개를 빼고 5개를 뽑는다(그래서 매주 다른 퀘스트)
// · 목표치는 기준의 95~115%(조금 더 어려운 쪽으로 흔들림), 보상도 목표에 비례. 다섯 개 모두 깨면 보너스
// · 보상은 그 주가 속한 분기의 문파 금고 수입(guild.js ledger)으로 들어간다. 이번 주에 깬 것은 깬 순간부터 금고에 보인다
// · 세는 경기: 창설 뒤, 그 경기 당시 소속(players.glog)인 문파원이 뛴 판(문파 기록과 같은 기준: 소속 3명이 된 뒤부터)
import { xnow } from './core.js';
import { S, esc, GUILDS, GK, guildMeta, gAt, pureWar, gActiveFrom } from './core.js';
import { dayKey } from './stats.js';

// 주 이름 = 그 주 월요일 날짜(새벽 6시 기준). 시작 = 월요일 06:00
export const wkKey = (t) => { const d = new Date(dayKey(t) + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dayKey(d.getTime() + 6 * 3600e3); };
export const wkStart = (wk) => new Date(wk + 'T06:00:00').getTime();
const wkNext = (wk) => wkKey(wkStart(wk) + 7 * 864e5 + 3600e3);
const qKey = (t) => { const d = dayKey(t); return `${d.slice(0, 4)}Q${Math.ceil(+d.slice(5, 7) / 3)}`; };

// 퀘스트 목록(관리자가 고른 11개). base = 기준 목표, reward = 기준 보상(냥). 목표가 흔들리면 보상도 같은 비율로
// get(a) = 이번 주 누적값, ok(a, T) = 달성 여부(최소 판수 조건이 있는 것은 따로)
const r100 = (v) => Math.round(v / 100) * 100;
export const QUESTS = [
  { id: 'wr', e: '🏆', n: (T) => `주간 승률 ${T}% 이상`, sub: '문파원 30판 이상 출전', base: 60, reward: 600, kind: 'pct', get: (a) => (a.g ? (a.w / a.g) * 100 : 0), ok: (a, T) => a.g >= 30 && (a.w / a.g) * 100 >= T, cur: (a) => (a.g ? `${((a.w / a.g) * 100).toFixed(1)}% · ${a.g}판` : '0판') },
  { id: 'solo', e: '⚔️', n: (T) => `문파원 한 명이 이번 주 ${T}승`, sub: '가장 많이 이긴 문파원 기준', base: 15, reward: 600, kind: 'n', get: (a) => a.solo, cur: (a) => `최다 ${a.solo}승` },
  { id: 'war', e: '🔥', n: (T) => `정마대전 ${T}승`, sub: '블루·레드가 각각 한 문파로만 구성된 경기', base: 3, reward: 1000, kind: 'n', get: (a) => a.war },
  { id: 'dmg', e: '💥', n: (T) => `딜 7만 이상 경기 ${T}회`, sub: '리플레이(.rofl)를 올린 판만', rp: true, base: 3, reward: 2000, kind: 'n', get: (a) => a.dmg70 },
  { id: 'k10', e: '🗡️', n: (T) => `10킬 이상 경기 ${T}회`, sub: '한 판 10킬 이상 · 리플레이 올린 판만', rp: true, base: 25, reward: 600, kind: 'n', get: (a) => a.k10 },
  { id: 'd0w', e: '🛡️', n: (T) => `노데스 승리 ${T}회`, sub: '0데스로 이긴 판 · 리플레이 올린 판만', rp: true, base: 6, reward: 1000, kind: 'n', get: (a) => a.d0w },
  { id: 'kda5', e: '🎯', n: (T) => `KDA 5 이상 경기 ${T}회`, sub: '(킬+어시) ÷ 데스(0이면 1) ≥ 5 · 리플레이 올린 판만', rp: true, base: 30, reward: 600, kind: 'n', get: (a) => a.kda5 },
  { id: 'gkda', e: '📈', n: (T) => `문파 KDA ${T.toFixed(1)} 이상`, sub: '리플레이 올린 판 30판 이상', rp: true, base: 3.2, reward: 1000, kind: 'kda', get: (a) => (a.kg ? (a.k + a.as) / Math.max(1, a.d) : 0), ok: (a, T) => a.kg >= 30 && (a.k + a.as) / Math.max(1, a.d) >= T, cur: (a) => (a.kg ? `${((a.k + a.as) / Math.max(1, a.d)).toFixed(2)} · ${a.kg}판` : '0판') },
  { id: 'vis', e: '👁️', n: (T) => `시야 점수 합 ${T.toLocaleString()}`, sub: '이번 주 문파원 시야 점수 합계 · 리플레이 올린 판만', rp: true, base: 6500, reward: 600, kind: 'vis', get: (a) => a.vis },
  { id: 'trio', e: '🤝', n: (T) => `3인 동반 승리 ${T}회`, sub: '문파원 3명 이상이 같은 팀으로 이긴 판', base: 12, reward: 600, kind: 'n', get: (a) => a.trio },
  { id: 'g', e: '📜', n: (T) => `문파 출전 ${T}판`, sub: '이번 주 문파원 출전 합계', base: 160, reward: 600, kind: 'n', get: (a) => a.g },
];
export const PER_WEEK = 5, ALL_BONUS = 1000; // 보상은 2026-11-30에 처음의 1/5로 낮춤(600~2,000냥, 모두 달성 1,000냥)
const QI = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

// 주 이름으로 정해지는 난수(모두의 화면에서 같음)
function rng(seed) { let h = 2166136261; for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const target = (q, f) => (q.kind === 'pct' ? Math.round(q.base * f) : q.kind === 'kda' ? Math.round(q.base * f * 10) / 10 : q.kind === 'vis' ? r100(q.base * f) : Math.max(1, Math.round(q.base * f)));
// 창설 주부터 이번 주까지 한 주씩: 지난주 5개를 빼고 5개. { 주: [{ id, T, reward }] }
let PLAN = { at: 0, v: {} };
export function questPlan(wk) {
  const at = +guildMeta()?.at || 0; if (!at) return [];
  if (PLAN.at !== at) PLAN = { at, v: {} };
  if (PLAN.v[wk]) return PLAN.v[wk];
  let w = wkKey(at), prev = [];
  for (let i = 0; i < 1000 && w <= wk; i++, w = wkNext(w)) {
    if (!PLAN.v[w]) {
      const rnd = rng('naejeon-quest:' + w), pool = QUESTS.filter((q) => !prev.includes(q.id)), pick = [];
      const src = pool.length >= PER_WEEK ? pool : QUESTS;
      const bag = [...src]; while (pick.length < PER_WEEK && bag.length) pick.push(bag.splice(Math.floor(rnd() * bag.length), 1)[0]);
      PLAN.v[w] = pick.map((q) => { const f = 0.95 + rnd() * 0.2, T = target(q, f); return { id: q.id, T, reward: r100((q.reward * T) / q.base) }; });
    }
    prev = PLAN.v[w].map((x) => x.id);
  }
  return PLAN.v[wk] || [];
}

// 주별·문파별 누적(경기 기록에서). S.st·문파 정보·소속이 바뀔 때만 다시 계산
let AGG = { st: null, gm: null, pv: null, v: null };
const blank = () => ({ g: 0, w: 0, norp: 0, solo: 0, war: 0, dmg70: 0, k10: 0, d0w: 0, kda5: 0, k: 0, d: 0, as: 0, kg: 0, vis: 0, trio: 0, mem: {} });
export function weekAgg() {
  const gm = guildMeta();
  if (AGG.st === S.st && AGG.gm === gm && AGG.pv === S.pv && AGG.v) return AGG.v;
  const t0 = +gm?.at || 0, W = {};
  if (t0) for (const m of S.st.matches) {
    if (m.at < t0) continue;
    const wk = wkKey(m.at), X = (W[wk] ||= { j: blank(), m: blank() });
    const ga = (id) => { const G = gAt(id, m.at); return G && m.at >= gActiveFrom(G) ? G : ''; };
    const gs = { blue: m.blue.map(ga), red: m.red.map(ga) };
    for (const side of ['blue', 'red']) {
      const win = m.winner === side, cnt = { j: 0, m: 0 };
      gs[side].forEach((G, i) => {
        if (!G) return; const a = X[G], id = m[side][i]; cnt[G]++;
        a.g++; if (win) a.w++;
        const me = (a.mem[id] ||= { w: 0 }); if (win) { me.w++; if (me.w > a.solo) a.solo = me.w; }
        const k = m.kda?.[id];
        if (Array.isArray(k)) { const [K, D, A] = k.map((v) => +v || 0); a.kg++; a.k += K; a.d += D; a.as += A; if (K >= 10) a.k10++; if (win && D === 0) a.d0w++; if ((K + A) / Math.max(1, D) >= 5) a.kda5++; }
        const x = m.stats?.[id]; if (x) { if (+x.dmg >= 70000) a.dmg70++; a.vis += +x.vis || 0; }
      });
      if (win) for (const G of GK) if (cnt[G] >= 3) X[G].trio++;
    }
    const pw = pureWar(m.blue, m.red, (id) => gs.blue[m.blue.indexOf(id)] || gs.red[m.red.indexOf(id)] || '');
    if (pw) X[pw[m.winner]].war++;
    if (!m.stats || !Object.keys(m.stats).length) for (const G of GK) if ([...gs.blue, ...gs.red].includes(G)) X[G].norp++; // 리플레이 없는 판(퀘스트 진행도에 안 셈)
  }
  AGG = { st: S.st, gm, pv: S.pv, v: W };
  return W;
}
// 한 문파의 그 주 퀘스트 상태
export function questState(g, wk = wkKey(xnow())) {
  const a = weekAgg()[wk]?.[g] || blank();
  const list = questPlan(wk).map((p) => { const q = QI[p.id], v = q.get(a), done = q.ok ? q.ok(a, p.T) : v >= p.T; return { ...p, q, v, done, pct: Math.min(100, (v / p.T) * 100) }; });
  const n = list.filter((x) => x.done).length, all = list.length === PER_WEEK && n === PER_WEEK;
  return { wk, list, n, all, earned: list.reduce((s, x) => s + (x.done ? x.reward : 0), 0) + (all ? ALL_BONUS : 0) };
}
// 금고 수입: { 분기: { j, m } } + 이번 주 몫. 창설 주부터 이번 주까지
let INC = { st: null, gm: null, pv: null, wk: '', v: null };
export function questIncome() {
  const gm = guildMeta(), now = wkKey(xnow());
  if (INC.st === S.st && INC.gm === gm && INC.pv === S.pv && INC.wk === now && INC.v) return INC.v;
  const out = { q: {}, week: { j: 0, m: 0 } }, at = +gm?.at || 0;
  if (at) for (let w = wkKey(at), i = 0; w <= now && i < 1000; w = wkNext(w), i++) {
    const q = qKey(wkStart(w)), Q = (out.q[q] ||= { j: 0, m: 0 });
    for (const g of GK) { const e = questState(g, w).earned; Q[g] += e; if (w === now) out.week[g] = e; }
  }
  INC = { st: S.st, gm, pv: S.pv, wk: now, v: out };
  return out;
}

// 문파 게시판 맨 위에 고정되는 '이번 주 문파 퀘스트'
const left = (wk) => { const ms = wkStart(wkNext(wk)) - xnow(), h = Math.max(0, Math.floor(ms / 3600e3)); return h >= 24 ? `${Math.floor(h / 24)}일 ${h % 24}시간` : `${h}시간`; };
const fmtT = (x) => (x.q.kind === 'kda' ? x.T.toFixed(1) : x.q.kind === 'pct' ? x.T + '%' : x.T.toLocaleString());
const fmtV = (x) => (x.q.cur ? x.q.cur(weekAgg()[x.wk]?.[x.g] || blank()) : Math.round(x.v).toLocaleString());
export function questPanel(g) {
  if (!guildMeta()?.at) return '';
  const wk = wkKey(xnow()), st = questState(g, wk), last = questState(g, wkKey(wkStart(wk) - 3600e3)), prevOn = wkStart(wk) - 3600e3 >= +guildMeta().at;
  return `<div class="gq" data-k="gq"><div class="gq-h"><b>📜 이번 주 문파 퀘스트</b><span class="gq-n mono">${st.n}/${PER_WEEK}</span><small>월요일 새벽 6시에 새 퀘스트 · ${left(wk)} 남음</small></div>
    <ol class="gq-l">${st.list.map((x) => { const y = { ...x, wk, g }; return `<li class="${x.done ? 'done' : ''}"><span class="gq-e">${x.q.e}</span><div class="gq-t"><b>${esc(x.q.n(x.T))}</b><small>${esc(x.q.sub)}</small><i class="gq-bar"><u style="width:${x.pct.toFixed(1)}%"></u></i><span class="gq-v mono">${esc(fmtV(y))} / ${fmtT(x)}</span></div><em class="gq-r mono">${x.done ? '✓ ' : ''}+${x.reward.toLocaleString()}냥</em></li>`; }).join('')}</ol>
    ${(() => { const n = weekAgg()[wk]?.[g]?.norp || 0; return n && st.list.some((x) => x.q.rp) ? `<p class="gq-rp">🎞️ 이번 주 리플레이를 안 올린 경기 <b>${n}판</b> — 경기 기록에서 '리플레이' 버튼으로 .rofl 파일을 넣으면 퀘스트 진행도에 들어가요.</p>` : ''; })()}
    <p class="gq-f">${st.all ? `🎉 다섯 개 모두 달성! 보너스 <b>+${ALL_BONUS.toLocaleString()}냥</b>` : `다섯 개 모두 깨면 보너스 <b>+${ALL_BONUS.toLocaleString()}냥</b>`} · 보상은 깬 순간 문파 금고로${prevOn ? ` · 지난주 ${last.n}/${PER_WEEK} 달성 +${last.earned.toLocaleString()}냥` : ''}</p></div>`;
}

// 상점 '첩보'(24시간): 우리 문파 게시판 위에 상대 문파(t)의 이번 주 퀘스트 진행도를 작게 보여 준다
export function spyPanel(t, exp) {
  if (!guildMeta()?.at) return '';
  const wk = wkKey(xnow()), st = questState(t, wk), h = Math.max(0, Math.ceil((+exp - xnow()) / 3600e3));
  return `<div class="gq gq-spy" data-k="spy"><div class="gq-h"><b>🔮 첩보 · ${t === 'j' ? '정파' : '마교'} 이번 주 퀘스트</b><span class="gq-n mono">${st.n}/${PER_WEEK}</span><small>${h}시간 뒤 첩자 철수</small></div>
    <ol class="gq-l">${st.list.map((x) => `<li class="${x.done ? 'done' : ''}"><span class="gq-e">${x.q.e}</span><div class="gq-t"><b>${esc(x.q.n(x.T))}</b><i class="gq-bar"><u style="width:${x.pct.toFixed(1)}%"></u></i><span class="gq-v mono">${Math.round(x.pct)}%</span></div><em class="gq-r mono">${x.done ? '✓' : ''}</em></li>`).join('')}</ol></div>`;
}
