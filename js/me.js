// 내 페이지 = 스카우팅 리포트(2026-12-16 개편). 롤 내전 기록만으로 한 사람을 분석한다(분석 계산은 js/scout.js).
// 표지(등급·순위·OVR·MMR·인분) → 01 요약(총평·지난 내전 리뷰·결과 지표) → 02 강점 · 03 약점 → 04 처방·다음 목표 → 05 플레이 분석(리플레이) → 06 라인 분석 → 07 데이터 부록.
// 저장하는 값 없음: 통계(S.st, 시즌이면 szStats)를 그대로 읽어 규칙으로 문장을 만든다. DB 쓰기는 롤 계정 저장뿐.

import { gname, S, page, act, esc, ic, refresh, modal, closeModal, mh, toast, champIcon, artUrl, tileUrl, cardChamp, fmtDay, countUp, calm, szStats, LANES, LANE_NAME, LANE_ICON, LANE_COLOR, pct } from './core.js';
import { SC_MAX, szCur, szName } from './stats.js';
import { derived, myGames, analyze, goals, laneReport, perf, SITS, CATS, LANE_KEYS, rate, r0, sgn, topPct } from './scout.js';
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
const wins = (a) => a.filter((g) => g.win).length;
const tone = (r) => (r === null ? '' : r >= 58 ? 'good' : r <= 42 ? 'bad' : '');

// 육각 레이더: 리그 평균(50) 기준선 + 내 백분위
function radar(ax) {
  const R = 96, cx = 130, cy = 128, n = ax.length, pt = (i, v) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; };
  const poly = (f) => ax.map((a, i) => pt(i, f(a)).map((x) => x.toFixed(1)).join(',')).join(' ');
  const rings = [0.25, 0.5, 0.75, 1].map((k) => `<polygon class="rd-ring${k === 0.5 ? ' mid' : ''}" points="${poly(() => k)}"/>`).join('');
  const spokes = ax.map((a, i) => { const [x, y] = pt(i, 1); return `<line class="rd-sp" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join('');
  const labels = ax.map((a, i) => { const [x, y] = pt(i, 1.2); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" class="rd-lb">${a.label}<tspan class="rd-v" x="${x.toFixed(1)}" dy="14">${a.p === null ? '—' : a.p}</tspan></text>`; }).join('');
  const me = poly((a) => Math.max(0.06, (a.p ?? 50) / 100));
  const dots = ax.map((a, i) => { const [x, y] = pt(i, Math.max(0.06, (a.p ?? 50) / 100)); return `<circle class="rd-dot${a.p === null ? ' na' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.6" style="--d:${0.5 + i * 0.07}s"/>`; }).join('');
  return `<div class="rp-radar"><svg viewBox="0 0 260 270" role="img" aria-label="능력치 레이더(리그 백분위)">${rings}${spokes}<polygon class="rd-avg" points="${poly(() => 0.5)}"/><g class="rd-me" style="transform-origin:${cx}px ${cy}px"><polygon points="${me}"/></g>${dots}${labels}</svg>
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
// 최근 경기(lol.ps 참고): 결과 띠 · 챔피언 · KDA · N인분·등수 · 맞라인 비율 · 분당 CS · 팀운 · 배지(MVP·ACE·캐리·이변승·멀티킬) · MMR
const LUCK = { 2: ['매우 좋음', 'good'], 1: ['좋음', 'good'], 0: ['보통', ''], '-1': ['나쁨', 'bad'], '-2': ['매우 나쁨', 'bad'] };
function recentHTML(G) {
  if (!G.length) return '<p class="rp-empty">아직 출전한 경기가 없어요.</p>';
  return `<div class="rp-ms">${G.slice(-10).reverse().map((g, i) => {
    const r = g.pf, k = g.kda, kr = k ? ((+k[0] + +k[2]) / Math.max(1, +k[1])) : null;
    const bd = [r?.mvp ? '<em class="bd mvp">MVP</em>' : '', r?.ace ? '<em class="bd ace">ACE</em>' : '', r?.carry && !r?.mvp ? '<em class="bd up">캐리</em>' : '', g.win && g.myP < 0.45 ? '<em class="bd up">이변승</em>' : '', !g.win && g.myP > 0.55 ? '<em class="bd dn">아쉬운 패</em>' : '',
      r?.pk ? '<em class="bd mk">펜타킬</em>' : r?.qk ? '<em class="bd mk">쿼드라킬</em>' : r?.tk ? '<em class="bd mk">트리플킬</em>' : ''].join('');
    const lk = r ? LUCK[r.luck] : null;
    return `<button class="rp-m ${g.win ? 'w' : 'l'}${r?.mvp || r?.carry ? ' star' : ''}" data-a="matchDetail" data-id="${g.m.id}" style="--i:${i}">
      <span class="rp-res"><b>${g.win ? '승리' : '패배'}</b><small>${fmtDay(g.day).slice(5)}${r ? ` · ${Math.round(r.min)}분` : ''}</small><em class="mono ${g.dm >= 0 ? 'good' : 'bad'}">${sgn(g.dm, 1)}</em></span>
      <span class="rp-mc">${g.champ ? champIcon(g.champ) : `<span class="rp-nc">${LANE_ICON[g.lane]}</span>`}<small>${LANE_NAME[g.lane]}</small></span>
      <span class="rp-kda">${k ? `<b class="mono">${k[0]} / <i>${k[1]}</i> / ${k[2]}</b><small class="mono ${kr >= 4 ? 'good' : kr < 1.5 ? 'bad' : ''}">${kr >= 99 ? 'Perfect' : kr.toFixed(2)} KDA</small>` : '<small class="mut">KDA 없음</small>'}</span>
      <span class="rp-pf">${r ? `<b><span class="mono">${r.inb.toFixed(1)}</span> 인분 <small class="mono">${r.rank}위</small></b><small>맞라인 <span class="mono">${r.laneG === null ? '—' : `${Math.round(r.laneG * 100)}:${100 - Math.round(r.laneG * 100)}`}</span> · 분당 <span class="mono">${r.cspm.toFixed(1)}</span> CS</small><small>팀운 <span class="${lk[1]}">${lk[0]}</span></small>` : '<small class="mut">리플레이 없음</small>'}</span>
      <span class="rp-bds">${bd}</span></button>`;
  }).join('')}</div>`;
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

// ---------- 05 플레이 분석(리플레이) ----------
const CAT_DESC = { lane: '맞라인 대비 골드·CS 비율(100 = 같음)', fight: '킬 관여·분당 딜·딜 비중·KDA(라인 평균 = 100)', grow: '분당 골드·CS(라인 평균 = 100)', vision: '분당 시야·와드 설치·제거(라인 평균 = 100)', live: '데스·죽어 있던 시간이 적을수록 높음(라인 평균 = 100)', team: '탱킹 비중·CC·팀 힐/보호막·오브젝트(라인 평균 = 100)' };
function catHTML(An) {
  return `<div class="rp-cats">${CATS.map(([k, label], i) => { const c = An.cat[k]; return `<div class="rp-cat ${c.p === null ? 'na' : c.p >= 75 ? 'hi' : c.p <= 25 ? 'lo' : ''}" style="--i:${i}" title="${CAT_DESC[k]}">
    <span class="rp-catl">${label}</span><span class="rp-catb"><i style="--w:${(c.p ?? 0) / 100}"></i><em></em></span>
    <b class="mono">${c.v === null ? '—' : r0(c.v)}</b><small>${c.p === null ? '—' : c.p >= 50 ? `상위 ${topPct(c.p)}%` : `하위 ${c.p || 1}%`}</small></div>`; }).join('')}</div>
    <p class="rp-foot">숫자 = 라인 보정 지수(같은 라인 리그 평균 = 100, 라인전은 맞라인과 같음 = 100) · 막대 = 리그 안 백분위</p>`;
}
function statGrid(st, A) {
  const P = perf(st), all = P.rows, avg = (k) => { const v = all.map((r) => r[k]).filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const cell = (label, val, sub, cls = '') => `<div class="rp-st ${cls}"><small>${label}</small><b class="mono">${val}</b><span>${sub}</span></div>`;
  const ix = (k) => A.idx[k] === null || A.idx[k] === undefined ? '' : `라인 평균 대비 <b class="${A.idx[k] >= 110 ? 'good' : A.idx[k] <= 90 ? 'bad' : ''}">${r0(A.idx[k])}</b>`;
  return `<div class="rp-sts">
    ${cell('평균 인분', A.inb.toFixed(2), `판별 평균 ${A.rank.toFixed(1)}위`, A.inb >= 1.1 ? 'pos' : A.inb <= 0.9 ? 'neg' : '')}
    ${cell('KDA', A.kda.toFixed(2), `${A.k.toFixed(1)} / ${A.d.toFixed(1)} / ${A.a.toFixed(1)}`)}
    ${cell('킬 관여', `${r0(A.v.kp * 100)}%`, ix('kp'))}
    ${cell('팀 내 딜 비중', `${r0(A.v.dmgSh * 100)}%`, ix('dmgSh'))}
    ${cell('분당 딜', r0(A.v.dpm).toLocaleString(), ix('dpm'))}
    ${cell('분당 골드', r0(A.v.gpm).toLocaleString(), ix('gpm'))}
    ${cell('분당 CS', A.v.cspm.toFixed(1), ix('cspm'))}
    ${cell('분당 시야', A.v.vpm.toFixed(2), ix('vpm'))}
    ${cell('MVP · ACE', `${A.mvp} · ${A.ace}`, `캐리 ${A.carry}회 · 리플레이 ${A.n}판`)}
    ${cell('맞라인 골드', A.v.laneG === null ? '—' : `${r0(A.v.laneG * 100)}:${100 - r0(A.v.laneG * 100)}`, `리그 전체 평균 50:50`)}
  </div><p class="rp-foot">리그 전체 평균: 분당 딜 ${r0(avg('dpm') || 0).toLocaleString()} · 분당 CS ${(avg('cspm') || 0).toFixed(1)} · KDA ${(avg('kda') || 0).toFixed(2)} (라인마다 기준이 달라 '라인 평균 대비'로 비교해요)</p>`;
}
// 인분 추이: 최근 20판(리플레이) 막대, 1인분 기준선, MVP·ACE 표시
function inbChart(rs) {
  const sl = rs.slice(-20); if (!sl.length) return '';
  const mx = Math.max(2, ...sl.map((r) => r.inb));
  return `<div class="rp-ib">${sl.map((r, i) => `<span class="${r.win ? 'w' : 'l'}" style="--h:${(r.inb / mx).toFixed(3)};--i:${i}" title="${fmtDay(dayOf(r)).slice(5)} · ${r.champ || LANE_NAME[r.lane]} · ${r.k}/${r.d}/${r.a} · ${r.inb.toFixed(2)}인분 ${r.rank}위${r.mvp ? ' · MVP' : r.ace ? ' · ACE' : ''}">${r.mvp ? '<em>MVP</em>' : r.ace ? '<em class="a">ACE</em>' : ''}<i></i></span>`).join('')}<b class="rp-ib1" style="bottom:${(100 / mx).toFixed(1)}%"><small>1인분</small></b></div>
    <p class="rp-foot"><i class="dw"></i>승리 <i class="dl"></i>패배 · 팀 다섯 명의 합이 5인분 · 최근 ${sl.length}판</p>`;
}
const dayOf = (r) => S.st.MI[r.m.id]?.day || '';
function mixHTML(A) {
  const mx = A.dmgMix, mk = A.multi;
  const mix = mx ? `<div class="rp-mix"><span style="--w:${mx.p}" class="p"></span><span style="--w:${mx.m}" class="m"></span><span style="--w:${mx.t}" class="t"></span></div><p class="rp-mixl"><span><i class="p"></i>물리 ${r0(mx.p * 100)}%</span><span><i class="m"></i>마법 ${r0(mx.m * 100)}%</span><span><i class="t"></i>고정 ${r0(mx.t * 100)}%</span></p>` : '<p class="rp-empty">확장 지표가 있는 리플레이가 필요해요.</p>';
  const rec = `<div class="rp-rec">${[['더블킬', mk.dk], ['트리플킬', mk.tk], ['쿼드라킬', mk.qk], ['펜타킬', mk.pk], ['최다 연속 킬', A.spree]].map(([n, v]) => `<span class="${v ? '' : 'z'}"><b class="mono">${v}</b><small>${n}</small></span>`).join('')}</div>`;
  return `${mix}${rec}<p class="rp-foot">딜 구성은 챔피언에게 준 피해 기준 · 기록은 리플레이 ${A.n}판 합계</p>`;
}
// ---------- 06 라인 분석 ----------
let LT = '';
function laneTabs(st, s, id) {
  const cur = LT && s.lanes[LT] ? LT : s.mainLane;
  const tabs = LANES.map((l) => { const o = s.lanes[l]; return `<button class="${l === cur ? 'on' : ''}" data-a="meLT" data-l="${l}" style="--lc:${LANE_COLOR[l]}" ${o.g ? '' : 'data-z="1"'}>${LANE_ICON[l]}<span>${LANE_NAME[l]}</span><small class="mono">${o.g}판</small></button>`; }).join('');
  const R = laneReport(st, id, cur), wr = R.g ? Math.round((R.w / R.g) * 100) : null, sc = +s.p.scores?.[cur] || 0, lr = st.laneRank?.[id]?.[cur];
  const head = `<div class="rp-lh" style="--lc:${LANE_COLOR[cur]}"><span class="rp-lhi">${LANE_ICON[cur]}</span><div><b>${LANE_NAME[cur]}</b><small>${R.g}판 ${R.w}승${wr !== null ? ` · 승률 <span class="${tone(wr)}">${wr}%</span>` : ''} · 라인 점수 ${sc}${lr ? ` (${lr}위)` : ''}</small></div>
    <div class="rp-lg g-${R.grade || 'na'}"><small class="mono">LANE</small><b>${R.grade || '—'}</b></div></div>`;
  if (!R.A) return `<div class="rp-ltabs" role="tablist" aria-label="라인 고르기">${tabs}</div>${head}<p class="rp-empty">${R.g ? `${LANE_NAME[cur]} 경기에 리플레이 기록이 아직 없어요. 리플레이를 올리면 라인 핵심 지표가 채워져요.` : `${LANE_NAME[cur]}에서 뛴 기록이 없어요.`}</p>`;
  const rows = R.items.map((x, i) => `<div class="rp-li ${x.good ? 'up' : x.bad ? 'dn' : ''}" style="--i:${i}"><span class="rp-lin">${x.name}</span><b class="mono">${x.v}</b><small class="mono">평균 ${x.base}</small>
    <span class="rp-lib"><i style="--w:${(x.p ?? 50) / 100}"></i><em></em></span><small class="rp-lip">${x.p === null ? '—' : x.p >= 50 ? `상위 ${topPct(x.p)}%` : `하위 ${x.p || 1}%`}</small></div>`).join('');
  const A = R.A;
  return `<div class="rp-ltabs" role="tablist" aria-label="라인 고르기">${tabs}</div>${head}
    <p class="rp-say sm">${esc(R.say)}</p>
    <div class="rp-lmini"><span>평균 <b class="mono">${A.inb.toFixed(2)}</b>인분</span><span>KDA <b class="mono">${A.kda.toFixed(2)}</b></span><span>MVP <b class="mono">${A.mvp}</b></span><span>리플레이 <b class="mono">${A.n}</b>판</span></div>
    <div class="rp-lis">${rows}</div><p class="rp-foot">평균 = 이 라인 리그 전체 평균 · 백분위 = 이 라인을 2판 이상(리플레이) 뛴 ${R.peers}명 중</p>`;
}
act('meLT', (d) => { LT = d.l; const el = document.querySelector('.rp-lane-box'); if (!el) return refresh(); const id = myId(), st = curSt(); el.innerHTML = laneTabs(st, st.P[id] || S.st.P[id], id); el.querySelectorAll('.rv').forEach((e) => e.classList.add('in')); });
const curSt = () => (MODE === 'sz' && S.st.matches.length ? szStats(szCur()).st : S.st);

// ---------- 화면 ----------
// 살아 있는 효과: 표지(그림 천천히 확대·훑는 빛·먼지·등급 도장·한 줄 평), 최근 경기 흐르는 띠, 구역은 화면에 들어올 때 차례로 등장(막대가 자라고 선이 그려지고 숫자가 올라감),
// 카드 위 마우스 빛. 가벼운 모드·동작 줄이기에선 모두 멈추고 처음부터 다 보인 상태.
let rvIO = null;
function reveal(main, entering) {
  const els = main.querySelectorAll('.rp .rv');
  if (!entering || calm() || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  rvIO?.disconnect();
  rvIO = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { rvIO.unobserve(e.target); e.target.classList.add('in'); countUp(e.target); } }), { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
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
    const szk = szCur(), st = curSt(), base = S.st.P[id], s = st.P[id] || base;
    const d = derived(st), r = d.rank[id], An = analyze(st, id), G = An.M.G, A = An.A, sig = cardChamp(base);
    const l = s.g - s.w, last = G[G.length - 1];
    const streakTxt = s.cur >= 2 ? `${s.cur}연승` : s.cur <= -2 ? `${-s.cur}연패` : last ? (last.win ? '직전 승' : '직전 패') : '—';
    const gp = An.comp === null ? null : Math.round(An.comp);
    const btns = `${loginPid() && id !== loginPid() ? `<button class="btn ghost xs me-sw me-back" data-a="meSet" data-id="${loginPid()}" aria-label="내 페이지로">${ic('user')}<span>나로</span></button>` : ''}${loginPid() && id === loginPid() ? `<button class="btn ghost xs me-sw me-pin" data-a="myPinChange" aria-label="PIN 바꾸기">${ic('lock')}<span>PIN</span></button>` : ''}<button class="btn ghost xs me-sw" data-a="meSwitch" aria-label="선수 바꾸기">${ic('swap')}<span>선수 바꾸기</span></button>`;
    const modeTabs = S.st.matches.length ? `<div class="rp-mode" role="tablist" aria-label="분석 기간"><button class="${MODE ? '' : 'on'}" data-a="meMode" data-m="">통산</button><button class="${MODE ? 'on' : ''}" data-a="meMode" data-m="sz">${esc(szName(szk).split(' · ')[0])}</button></div>` : '';
    const hasPf = A && A.n >= 1, rs = perf(st).byPid[id] || [];
    const rv = An.review;
    return `<div class="rp" style="--tc:${LANE_COLOR[base.mainLane]}">
    <section class="rp-cover" style="--img:url('${artUrl(sig)}')">
      <i class="rp-art" aria-hidden="true"></i><i class="rp-veil" aria-hidden="true"></i><i class="rp-scan" aria-hidden="true"></i><span class="rp-dust" aria-hidden="true">${'<i></i>'.repeat(10)}</span>
      <div class="rp-top"><span class="rp-tag mono"><i class="rp-live"></i>SCOUTING REPORT${r ? ` · NO.${String(r).padStart(2, '0')}` : ''}</span><span class="rp-conf mono">CONFIDENTIAL</span><span class="grow"></span>${modeTabs}<div class="rp-btns">${btns}</div></div>
      <div class="rp-id">
        <span class="rp-lane">${LANE_ICON[base.mainLane]}</span>
        <div class="me-nm"><small class="mono">${LANE_NAME[base.mainLane]} · 주라인${sig ? ` · 시그니처 ${esc(sig)}` : ''}</small><h1>${gname(base.id, base.name)}</h1>
          <p class="rp-arch"><span>${esc(An.arch)}</span></p>
          ${An.tags.length ? `<div class="rp-tags">${An.tags.slice(0, 7).map((t, i) => `<span style="--i:${i}">${esc(t)}</span>`).join('')}</div>` : ''}</div>
        <div class="rp-grade ${An.grade ? 'g-' + An.grade : 'g-na'}" title="${gp === null ? '5판 이상 + 지표 3개 이상부터 등급' : `결과·플레이 지표 백분위 평균 ${gp} (S 85↑ · A 65↑ · B 40↑ · C 20↑)`}"><i class="rp-ring"></i><small class="mono">GRADE</small><b>${An.grade || '?'}</b><span class="mono">${gp === null ? '평가 대기' : `상위 ${topPct(gp)}%`}</span></div>
      </div>
      <div class="rp-stats">
        <div><small>랭킹</small>${r ? `<b class="mono"><span data-count="${r}">${r}</span><i>위</i></b><span class="mono">/ ${d.n}명 ${rankPill(id, d)}</span>` : '<b class="me-na">—</b><span>1판부터</span>'}</div>
        <div><small>OVR</small><b class="mono" data-count="${s.ovr}">${s.ovr}</b><span>라인 점수 + MMR</span></div>
        <div><small>MMR</small><b class="mono" data-count="${Math.round(s.mmr)}">${Math.round(s.mmr).toLocaleString()}</b><span>${last ? `지난 판 <b class="${last.dm >= 0 ? 'good' : 'bad'}">${sgn(last.dm, 1)}</b>` : '시작 값'}</span></div>
        <div><small>승률</small><b class="mono ${tone(s.rg ? s.wr : null)}">${s.rg ? `<span data-count="${s.wr}">${s.wr}</span><i>%</i>` : '—'}</b><span>${s.g}판 ${s.w}승 ${l}패</span></div>
        <div><small>평균 인분</small><b class="mono ${hasPf && A.inb >= 1.1 ? 'good' : hasPf && A.inb <= 0.9 ? 'bad' : ''}">${hasPf ? A.inb.toFixed(2) : '—'}</b><span>${hasPf ? `MVP ${A.mvp} · ACE ${A.ace}` : '리플레이 필요'}</span></div>
        <div><small>흐름</small><b class="mono ${s.cur >= 2 ? 'good' : s.cur <= -2 ? 'bad' : ''}">${streakTxt}</b><span>최다 ${s.maxStreak}연승</span></div>
      </div>
      ${acctHTML(base)}
    </section>
    ${tickerHTML(G)}
    ${MODE === 'sz' && !s.g ? `<div class="panel empty">${esc(szName(szk))}에는 아직 출전 기록이 없어요. '통산'으로 보면 전체 기록을 분석해요.</div>` : `
    ${chap('01', 'EXECUTIVE SUMMARY', '요약', `<div class="rp-sum">
      ${card('verdict', 'mega', '분석관 총평', `<p class="rp-say">${esc(An.sum)}</p><p class="rp-meta mono">${MODE === 'sz' ? esc(szName(szk)) : '통산'} · ${An.M.n}판 · 리플레이 ${A ? A.n : 0}판 · 비교 대상 ${An.L.n}명</p>${abilityCards(An.ax)}`)}
      ${card('radar', 'star', hasPf && A.n >= 3 ? '플레이 지표 레이더' : '능력치 레이더', radar(hasPf && A.n >= 3 ? Object.values(An.cat) : An.ax), '<small class="mut">리그 백분위</small>')}
      ${rv ? card('review wide', 'cal', `지난 내전 리뷰 <small class="mono">${fmtDay(rv.day)}</small>`, `<p class="rp-say">${esc(rv.text)}</p><div class="rp-rvg">${rv.D.map((g) => `<button class="rp-rvm ${g.win ? 'w' : 'l'}" data-a="matchDetail" data-id="${g.m.id}" title="${g.win ? '승' : '패'}${g.champ ? ' · ' + esc(g.champ) : ''}${g.pf ? ` · ${g.pf.inb.toFixed(2)}인분` : ''}">${g.champ ? champIcon(g.champ) : LANE_ICON[g.lane]}<b>${g.win ? 'W' : 'L'}</b>${g.pf?.mvp ? '<em>MVP</em>' : g.pf?.ace ? '<em class="a">ACE</em>' : ''}</button>`).join('')}</div>`) : ''}
    </div>`)}
    <div class="rp-sw">
      ${chap('02', 'STRENGTHS', '강점', swHTML(An, 's'), 'pos')}
      ${chap('03', 'WEAKNESSES', '약점', swHTML(An, 'w'), 'neg')}
    </div>
    ${chap('04', 'ACTION PLAN', '개선 과제 · 다음 목표', fixHTML(An, goals(st, id, An)))}
    ${chap('05', 'PLAY ANALYSIS', '플레이 분석', hasPf ? `<div class="rp-data">
      ${card('cats', 'scale', '6대 플레이 지표', catHTML(An))}
      ${card('kst', 'bolt', '핵심 스탯', statGrid(st, A))}
      ${card('inb', 'rank', 'N인분 추이', inbChart(rs))}
      ${card('mix', 'flame', '딜 구성 · 하이라이트', mixHTML(A))}
    </div>` : '<p class="rp-empty">리플레이가 올라간 경기가 아직 없어요. 리플레이 탭에서 .rofl 파일을 올리면 N인분·라인전·시야 같은 플레이 지표가 채워져요.</p>')}
    ${chap('06', 'LANE BREAKDOWN', '라인 분석', `<div class="rp-card rv rp-lane-box">${laneTabs(st, s, id)}</div>`)}
    ${chap('07', 'DATA APPENDIX', '데이터 부록', `<div class="rp-data">
      ${card('r20', 'bolt', '최근 20전', r20HTML(An, G))}
      ${card('mmr', 'rank', 'MMR 추이', mmrChart(s, G), G.length ? '<a class="lnk sm" href="#/matches">전체 기록</a>' : '')}
      ${card('recent wide', 'matches', '최근 경기', recentHTML(G))}
      ${card('sit', 'scale', '상황별 승률', sitHTML(An))}
      ${card('lanes', 'players', '라인별 점수 · 승률', laneHTML(st, s))}
      ${card('champs', 'champs', '챔피언 풀', champHTML(s))}
      ${card('chem', 'chem', '케미', chemHTML(An.chem, st.P))}
      ${card('heat wide', 'cal', '출전 달력', heatHTML(s))}
    </div>`)}`}
    <p class="hint rp-hint">이 리포트는 내전 기록만으로 자동 작성돼요(저장하지 않고 볼 때마다 다시 계산, 문장은 내전이 끝날 때마다 새로 골라요). N인분 = 팀 안 비중(킬 관여·딜·골드·탱킹·시야·CC·오브젝트·생존)의 가중합 × 5, 팀 합계 5인분. 리그 비교는 5판 이상 뛴 선수 기준 백분위, 라인 지표는 같은 라인끼리 비교해요. <a class="lnk" href="#/players/${id}">선수 카드 보기</a></p>
    </div>`;
  },
  after(entering) {
    const main = document.getElementById('main');
    const rp = main.querySelector('.rp'); if (!rp) return;
    rp.classList.toggle('now', !entering); rp.classList.toggle('still', calm()); // now: 다시 그릴 때는 등장 효과 없이 바로 · still: 가벼운 모드·동작 줄이기면 움직임 모두 끔
    if (entering) countUp(rp.querySelector('.rp-cover'));
    reveal(main, entering);
    spot();
  },
});

act('meMode', (d) => { MODE = d.m || ''; refresh(); });
act('meSet', (d) => { if (loginPid()) VIEW = d.id === loginPid() ? '' : d.id; else try { localStorage.setItem(meKey(), d.id); } catch {} closeModal(); window.scrollTo(0, 0); refresh(); });
act('meSwitch', () => { const lp = loginPid(), nm = lp && esc(S.st.P[lp]?.name || ''); modal(`${mh('누구의 페이지를 볼까요?')}<p class="mut sm">${lp ? `다른 사람을 봐도 내 페이지를 다시 열면 <b>${nm}</b>님이 먼저 보여요.` : '고른 사람은 이 기기에서 기억해요.'}</p>${picker(myId())}${lp ? `<p class="me-out"><span class="mut sm">${nm}님으로 로그인 중</span><span class="row" style="margin:0"><button class="btn ghost xs" data-a="myPinChange">PIN 바꾸기</button><button class="btn ghost xs" data-a="logout">로그아웃</button></span></p>` : ''}`, 'me-sheet'); });
