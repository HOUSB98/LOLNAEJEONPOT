// 내 페이지 = 스카우팅 리포트(2026-12-16 개편). 롤 내전 기록만으로 한 사람을 분석한다(분석 계산은 js/scout.js).
// 표지(등급·순위·OVR·MMR·인분) → 탭 [세부 등급 | 분석 리포트 | 라인 분석 | 전적 기록] → 01 세부 등급(지표마다 S~D) → 02 요약(총평·레이더·지난 내전 리뷰) → 03 강점 · 04 약점 → 05 처방·다음 목표 → 06 플레이 분석(리플레이) → 07 라인 분석 → 08 데이터 부록.
// 저장하는 값 없음: 통계(S.st, 시즌이면 szStats)를 그대로 읽어 규칙으로 문장을 만든다. DB 쓰기는 롤 계정 저장뿐.

import { gname, S, page, act, esc, ic, refresh, col, settings, modal, closeModal, mh, toast, champIcon, artUrl, tileUrl, cardChamp, fmtDay, countUp, calm, szStats, LANES, LANE_NAME, LANE_ICON, LANE_COLOR, pct } from './core.js';
import { SC_MAX, szCur, szName, szList, szShort, compute } from './stats.js';
import { derived, myGames, analyze, goals, laneReport, perf, statGrades, gradeOf, league, conf, expected, winGap, trendAgg, adj, champReport, SHRINK, vsOpp, SITS, CATS, LANE_KEYS, rate, r0, sgn, topPct, jo } from './scout.js';
import { loginPid } from './login.js';
import { pickChamp, baseChamp, sigChamp, skinList, skinBad, needAdmin, isAdmin, go } from './core.js';
import { item as itemInfo, itemImg as ddItem, rune, runeImg, itemsReady } from './ddata.js';
import { vsView } from './players.js';
import './gacha.js'; // '카드 꾸미기'(decoOpen) 창 — 선수 상세 화면을 없애며 이 표지로 옮김(2026-12-16)

const meKey = () => 'naejeon:me:' + S.key;
// 로그인했으면 내 페이지는 늘 로그인한 선수부터 보여 준다. '선수 바꾸기'로 고른 사람(VIEW)은 내 페이지에 있는 동안만 유지
let VIEW = '', MODE = '', ARG = ''; // MODE: '' 통산 · 'sz' 이번 시즌 · 'r20' 최근 20판 · ARG: 주소로 고른 선수(#/me/id, 선수 카드·랭킹 등에서 들어옴)
addEventListener('hashchange', () => { if (!/^#\/?me(\/|$)/.test(location.hash)) VIEW = ''; });
function myId() {
  if (ARG && S.st.P[ARG]) return ARG;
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
// 끝난 시즌 1~3위 배지(선수 상세 화면에서 옮김, 2026-12-16)
const MEDAL = ['', '🥇', '🥈', '🥉'];
const szBadges = (id) => szList().map((k) => szStats(k)).filter((x) => x.done).map((x) => { const r = x.st.P[id]?.srk; return r && r <= 3 ? `<span class="chip szb r${r}" title="${szName(x.k)} 시즌 순위 ${r}위">${MEDAL[r]} ${szShort(x.k)} ${r}위</span>` : ''; }).join('');
const chap = (no, en, ko, body, cls = '') => `<section class="rp-ch rv ${cls}"><header class="rp-chh"><span class="rp-no mono">${no}</span><span class="rp-en mono">${en}</span><h2>${ko}</h2><i class="rp-rule"></i></header>${body}</section>`;
const card = (cls, icon, title, body, more = '') => `<div class="rp-card rv ${cls}"><header>${ic(icon)}<h3>${title}</h3><span class="grow"></span>${more}</header>${body}</div>`;
const wins = (a) => a.filter((g) => g.win).length;
// 2026-12-16 표본 신뢰도: 승률의 90% 신뢰 구간(윌슨 구간). 판수가 적을수록 범위가 넓다 → '±n%p'와 막대 위 옅은 띠로 보여 줌
export function wilson(w, g, z = 1.645) {
  if (!g) return null;
  const p = w / g, d = 1 + (z * z) / g, c = (p + (z * z) / (2 * g)) / d, h = (z * Math.sqrt((p * (1 - p)) / g + (z * z) / (4 * g * g))) / d;
  return { lo: Math.max(0, c - h) * 100, hi: Math.min(1, c + h) * 100, pm: Math.round(h * 100) };
}
const wiTip = (w, g) => { const x = wilson(w, g); return x ? `실제 실력 승률은 90% 확률로 ${Math.round(x.lo)}~${Math.round(x.hi)}% 사이(${g}판 기준${g < 10 ? ' · 표본이 적어 참고용' : ''})` : ''; };
const tone = (r) => (r === null ? '' : r >= 58 ? 'good' : r <= 42 ? 'bad' : '');

// 네온 육각 레이더: 리그 평균(50) 기준선 + 내 백분위(빛나는 선·맥동 꼭짓점·회전하는 탐지 빛) + 비교 선수(파랑). 꼭짓점을 누르면 그 지표 설명 창
function radar(ax, cmp, cname, cat) {
  const R = 96, cx = 130, cy = 128, n = ax.length, pt = (i, v) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; };
  const f1 = (v) => v.toFixed(1), poly = (f) => ax.map((a, i) => pt(i, f(a, i)).map(f1).join(',')).join(' '), rv = (p) => Math.max(0.06, (p ?? 50) / 100);
  const rings = [0.25, 0.5, 0.75, 1].map((k) => `<polygon class="rd-ring${k === 0.5 ? ' mid' : ''}" points="${poly(() => k)}"/>`).join('');
  const spokes = ax.map((a, i) => { const [x, y] = pt(i, 1); return `<line class="rd-sp" x1="${cx}" y1="${cy}" x2="${f1(x)}" y2="${f1(y)}"/>`; }).join('');
  const key = (a) => (cat ? 'c_' + a.k : a.k);
  const labels = ax.map((a, i) => { const [x, y] = pt(i, 1.2), g = gradeOf(a.p); return `<text x="${f1(x)}" y="${f1(y + 4)}" text-anchor="middle" class="rd-lb">${a.label}<tspan class="rd-v g-${g || 'na'}" x="${f1(x)}" dy="14">${a.p === null ? '—' : `${g} ${a.p}`}</tspan></text>`; }).join('');
  const dots = ax.map((a, i) => { const [x, y] = pt(i, rv(a.p)), k = key(a), hit = GTK[k] !== undefined && a.p !== null;
    return `<g class="rd-pt g-${gradeOf(a.p) || 'na'}${hit ? ' hit' : ''}" style="--d:${(0.5 + i * 0.07).toFixed(2)}s"${hit ? ` data-a="meGr" data-k="${k}" role="button" aria-label="${esc(a.label)} 지표 설명 보기"` : ''}><circle class="rd-pulse" cx="${f1(x)}" cy="${f1(y)}" r="4"/><circle class="rd-dot${a.p === null ? ' na' : ''}" cx="${f1(x)}" cy="${f1(y)}" r="3.8"/>${hit ? `<circle class="rd-hit" cx="${f1(x)}" cy="${f1(y)}" r="14"/>` : ''}</g>`; }).join('');
  const sw = (() => { const [x1, y1] = [cx, cy - R], a2 = -Math.PI / 2 + 0.7, x2 = cx + Math.cos(a2) * R, y2 = cy + Math.sin(a2) * R; return `<path class="rd-sw" d="M${cx} ${cy}L${f1(x1)} ${f1(y1)}A${R} ${R} 0 0 1 ${f1(x2)} ${f1(y2)}Z" fill="url(#rdSwG)"/>`; })();
  const cp = cmp ? `<g class="rd-cmp" style="transform-origin:${cx}px ${cy}px"><polygon points="${poly((a, i) => rv(cmp[i]?.p))}"/></g>` : '';
  return `<div class="rp-radar"><svg viewBox="0 0 260 270" role="img" aria-label="능력치 레이더(리그 백분위)">
    <defs><filter id="rdNeon" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="3.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <linearGradient id="rdFill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--tc);stop-opacity:.42"/><stop offset="1" style="stop-color:var(--rp-c1);stop-opacity:.16"/></linearGradient>
      <linearGradient id="rdSwG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:var(--tc);stop-opacity:0"/><stop offset="1" style="stop-color:var(--tc);stop-opacity:.32"/></linearGradient></defs>
    ${rings}${spokes}<g class="rd-swg" style="transform-origin:${cx}px ${cy}px">${sw}</g><polygon class="rd-avg" points="${poly(() => 0.5)}"/>${cp}<g class="rd-me" style="transform-origin:${cx}px ${cy}px"><polygon class="rd-glow" points="${poly((a) => rv(a.p))}" filter="url(#rdNeon)"/><polygon points="${poly((a) => rv(a.p))}"/></g>${dots}${labels}</svg>
    <p class="rp-legend"><i class="lg-me"></i>나 ${cmp ? `<i class="lg-cmp"></i>${esc(cname)} ` : ''}<i class="lg-avg"></i>리그 평균(50) · 꼭짓점을 누르면 자세히</p></div>`;
}
// 그래프 손가락·마우스 따라가기: 감싼 칸(.rp-chw)의 data-pts = [[x, y, 글], …](SVG 좌표). 가장 가까운 점에 세로선·점·말풍선
const chTip = (W, H, pts) => ` data-w="${W}" data-h="${H}" data-pts="${esc(JSON.stringify(pts))}"`;
const chCur = (H) => `<g class="ch-cur" style="display:none"><line y1="0" y2="${H}"/><circle r="5.5"/></g>`;
let chOn = false;
function chartHover() {
  if (chOn) return; chOn = true;
  const mv = (e) => {
    const w = e.target.closest?.('.rp-chw'); if (!w) return;
    const P = w._p || (w._p = JSON.parse(w.dataset.pts || '[]')), W = +w.dataset.w, H = +w.dataset.h, svg = w.querySelector('svg'); if (!P.length || !svg) return;
    const r = svg.getBoundingClientRect(), vx = ((e.clientX - r.left) / r.width) * W;
    let b = P[0]; for (const p of P) if (Math.abs(p[0] - vx) < Math.abs(b[0] - vx)) b = p;
    const g = w.querySelector('.ch-cur'), tip = w.querySelector('.rp-chtip'); if (!g || !tip) return;
    g.style.display = ''; g.querySelector('line').setAttribute('x1', b[0]); g.querySelector('line').setAttribute('x2', b[0]); g.querySelector('circle').setAttribute('cx', b[0]); g.querySelector('circle').setAttribute('cy', b[1]);
    tip.hidden = false; tip.textContent = b[2]; const px = (b[0] / W) * r.width, py = (b[1] / H) * r.height;
    tip.style.left = `${Math.min(r.width - 8, Math.max(8, px))}px`; tip.style.top = `${py + (svg.getBoundingClientRect().top - w.getBoundingClientRect().top)}px`; tip.classList.toggle('lf', px > r.width * 0.6); tip.classList.toggle('rt', px < r.width * 0.4);
  };
  const out = (e) => { const w = e.target.closest?.('.rp-chw'); if (!w || (e.relatedTarget && w.contains(e.relatedTarget))) return; const g = w.querySelector('.ch-cur'), t = w.querySelector('.rp-chtip'); if (g) g.style.display = 'none'; if (t) t.hidden = true; };
  document.addEventListener('pointermove', mv, { passive: true }); document.addEventListener('pointerdown', mv, { passive: true }); document.addEventListener('pointerout', out, { passive: true });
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
  const gl = G.length ? `<div class="rp-goals">${G.map((g, i) => `<div class="rp-goal" style="--i:${i}"><span class="rp-gi">${ic(g.ic)}</span><div><b>${g.t}</b><small>${g.b}</small><span class="rp-gbar"><i style="--w:${Math.min(1, Math.max(0, g.p / 100))}"></i></span></div><em class="mono">${g.v}</em></div>`).join('')}</div>` : '<p class="rp-empty">경기가 쌓이면 다음 목표가 생겨요.</p>';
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
  const pts = [[X(0), Y(first), `시작 ${Math.round(first)}`], ...sl.map((g, i) => [+X(i + 1).toFixed(1), +Y(g.mmr).toFixed(1), `${fmtDay(g.day).slice(5)} · ${g.win ? '승' : '패'}${g.champ ? ' · ' + g.champ : ''} · ${sgn(g.dm, 1)} → ${Math.round(g.mmr)}`])], ex = X(v.length - 1), ey = Y(v[v.length - 1]);
  return `<div class="rp-mc rp-chw"${chTip(W, H, pts)}><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 ${sl.length}경기 MMR 추이">
      <defs><linearGradient id="rp-ar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--tc);stop-opacity:.42"/><stop offset=".55" style="stop-color:var(--rp-c1);stop-opacity:.1"/><stop offset="1" style="stop-color:var(--rp-c1);stop-opacity:0"/></linearGradient>
        <linearGradient id="mcLn" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:var(--rp-c1)"/><stop offset="1" style="stop-color:var(--tc)"/></linearGradient>
        <filter id="mcNeon" x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      ${grid}<line class="mc-base" x1="0" x2="${W}" y1="${Y(first).toFixed(1)}" y2="${Y(first).toFixed(1)}"/>
      <polygon class="mc-area" points="${X(0)},${H - padB} ${line} ${X(v.length - 1)},${H - padB}" fill="url(#rp-ar)"/>
      <polyline class="mc-glow" points="${line}" pathLength="1" filter="url(#mcNeon)"/><polyline class="mc-ln" points="${line}" pathLength="1"/>${dots}
      <circle class="mc-endp" cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="5"/><circle class="mc-end" cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="4.5"/>
      <g class="mc-pk" transform="translate(${X(pk).toFixed(1)},${Y(v[pk]).toFixed(1)})"><circle r="7"/><text y="-12" text-anchor="middle">최고 ${Math.round(v[pk])}</text></g>${chCur(H)}
    </svg><span class="rp-chtip mono" hidden></span></div>
    <div class="rp-mcf"><span>최근 <b class="mono">${sl.length}</b>판 <b class="mono ${diff >= 0 ? 'good' : 'bad'}">${sgn(Math.round(diff))}</b></span><span><i class="dw"></i>${w}승 <i class="dl"></i>${sl.length - w}패</span><span>통산 최고 <b class="mono">${Math.round(Math.max(s.mmrInit, ...s.hist.map((h) => h.mmr))).toLocaleString()}</b></span></div>`;
}
// 챔피언 리포트(12-16 7차): 챔피언마다 등급(리그 '선수×챔피언' 3판↑ 가운데 백분위)·승률·인분·KDA·예상 대비 승수·최근 5판·6대 지표(평소 = 100)·한 줄 평
const CH_GR = (x) => (x.g >= 3 ? x.g8 : null);
function chCard(x, me, i) {
  const gr = CH_GR(x), l = x.g - x.w, A = x.A;
  const cats = A && x.n >= 2 && me ? CATS.map(([k, nm]) => { const v = A.cat[k], b = me.cat[k]; if (v === null || v === undefined || !b) return ''; const r = v / b, w = Math.min(1, Math.max(0, (r - 0.5) / 1)); return `<span class="${r >= 1.08 ? 'up' : r <= 0.92 ? 'dn' : ''}"><small>${nm}</small><i style="--w:${w.toFixed(3)}"></i><b class="mono">${Math.round(r * 100)}</b></span>`; }).join('') : '';
  return `<article class="rp-card rv rp-chc g-${gr || 'na'}${x.g < 3 ? ' lo' : ''}" style="--i:${i};--img:url('${tileUrl(x.c)}')">
    <i class="rp-chbg" aria-hidden="true"></i>
    <header>${champIcon(x.c)}<div class="rp-chn"><b>${esc(x.c)}</b><small class="mono">${LANE_NAME[x.lane]} · ${x.g}판 ${x.w}승 ${l}패</small></div><span class="rp-chg" title="${gr ? `리그 '선수×챔피언' 중 상위 ${topPct(x.p)}%` : '3판부터 등급을 매겨요'}"><b class="mono">${gr || '—'}</b><small>${gr ? `상위 ${topPct(x.p)}%` : '3판부터'}</small></span></header>
    <div class="rp-chs">
      <div><small>승률</small><b class="mono ${tone(x.wr)}">${Math.round(x.wr)}<i>%</i></b><span class="rp-chwr" title="${wiTip(x.w, x.g)}">${(() => { const c = wilson(x.w, x.g); return c ? `<s style="left:${c.lo.toFixed(1)}%;width:${(c.hi - c.lo).toFixed(1)}%"></s>` : ''; })()}<i style="--w:${(x.wr / 100).toFixed(3)}"></i></span><em class="rp-pm mono" title="${wiTip(x.w, x.g)}">±${wilson(x.w, x.g)?.pm ?? 0}%p</em></div>
      <div><small>평균 인분</small><b class="mono ${A ? (A.inb >= 1.1 ? 'good' : A.inb <= 0.9 ? 'bad' : '') : ''}">${A ? A.inb.toFixed(2) : '—'}</b><span class="mut">${A ? `리플레이 ${x.n}판` : '리플레이 없음'}</span></div>
      <div><small>KDA</small><b class="mono">${A ? A.kda.toFixed(2) : '—'}</b><span class="mut">${A ? `${A.k.toFixed(1)}/${A.d.toFixed(1)}/${A.a.toFixed(1)}` : ''}</span></div>
      <div><small>예상 대비</small><b class="mono ${x.ex >= 1 ? 'good' : x.ex <= -1 ? 'bad' : ''}">${sgn(x.ex, 1)}<i>승</i></b><span class="mut">팀 전력 기준</span></div>
    </div>
    <div class="rp-chl"><small>최근</small>${x.last.map((g) => `<button class="${g.win ? 'w' : 'l'}" data-a="matchDetail" data-id="${g.id}" title="${g.win ? '승' : '패'}${g.inb !== null ? ` · ${g.inb.toFixed(2)}인분` : ''}">${g.win ? 'W' : 'L'}</button>`).join('')}</div>
    ${cats ? `<div class="rp-chk" title="평소의 나 = 100">${cats}</div>` : ''}
    <p class="rp-say">${esc(x.say)}</p>
  </article>`;
}
function champTab(st, id) {
  const R = champReport(st, id);
  if (!R.list.length) return '<p class="rp-empty">챔피언이 적힌 경기가 아직 없어요. 경기를 저장할 때 챔피언을 넣으면 챔피언별 리포트가 채워져요.</p>';
  const graded = R.list.filter((x) => CH_GR(x)), best = [...graded].sort((a, b) => b.p - a.p)[0], worst = [...graded].sort((a, b) => a.p - b.p)[0];
  const byGr = (a, b) => (CH_GR(b) ? 1 : 0) - (CH_GR(a) ? 1 : 0) || (CH_GR(a) ? b.p - a.p : 0) || b.g - a.g; // 2026-12-17 등급 높은 순(등급 없는 3판 미만은 뒤로)
  const main = R.list.filter((x) => x.g >= 2).slice(0, 8).sort(byGr), mainSet = new Set(main.map((x) => x.c)), rest = R.list.filter((x) => !mainSet.has(x.c));
  const lead = best ? `${jo(best.c, '이', '가')} 가장 믿을 만한 챔피언이에요(${best.g8}등급, ${best.g}판 승률 ${Math.round(best.wr)}%).${worst && worst !== best && worst.p < 40 ? ` ${jo(worst.c, '은', '는')} ${worst.g}판 승률 ${Math.round(worst.wr)}%로 아직 손에 덜 익었어요.` : ''}` : '아직 3판 이상 쓴 챔피언이 없어서 등급은 매기지 않았어요.';
  return `<div class="rp-card rv rp-chsum">${ic('champs')}<div><p class="rp-say">${esc(lead)}</p><p class="rp-meta mono">챔피언 ${R.kinds}종 · 등급 = 리그 전체 '선수×챔피언'(3판↑) 가운데 승률·인분 백분위(판수 보정) · 지표 막대 = 평소의 나 100</p></div></div>
    <div class="rp-chg-w">${(main.length ? main : R.list.slice(0, 4).sort(byGr)).map((x, i) => chCard(x, R.me, i)).join('')}</div>
    ${rest.length && main.length ? `<div class="rp-card rv"><header>${ic('champs')}<h3>그 밖의 챔피언 <small class="mono">${rest.length}</small></h3></header><div class="rp-chx">${rest.map((x) => `<span title="${esc(x.say)}">${champIcon(x.c)}<b>${esc(x.c)}</b><small class="mono">${x.g}판 ${x.w}승</small></span>`).join('')}</div></div>` : ''}`;
}
// 최근 경기(lol.ps 참고): 결과 띠 · 챔피언 · KDA · N인분·등수 · 맞라인 비율 · 분당 CS · 팀운 · 배지(MVP·ACE·캐리·이변승·멀티킬) · MMR
const LUCK = { 2: ['매우 좋음', 'good'], 1: ['좋음', 'good'], 0: ['보통', ''], '-1': ['나쁨', 'bad'], '-2': ['매우 나쁨', 'bad'] };
// 2026-12-16 전적 목록(op.gg식으로 보강): 위에 고른 경기들의 요약(승패·승률·평균 KDA·킬관여·많이 한 챔피언·라인 비중), 승·패·라인 거르기,
// 줄마다 아이템 7칸·킬관여·CS·두 팀 챔피언, 10판씩 더 보기. 줄을 누르면 경기 상세 창
const LOG = { n: 10, f: '' };
const itemImg = (it) => (it && S.ver ? `<img class="it" src="https://ddragon.leagueoflegends.com/cdn/${S.ver}/img/item/${it}.png" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : '<span class="it"></span>');
function logSum(L) {
  const n = L.length, w = wins(L), K = L.filter((g) => g.kda).map((g) => g.kda.map((v) => +v || 0)), P = L.filter((g) => g.pf).map((g) => g.pf);
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null), k = [0, 1, 2].map((j) => avg(K.map((x) => x[j])));
  const kr = K.length ? (k[0] + k[2]) / Math.max(0.1, k[1]) : null, kp = avg(P.map((r) => r.kp)), inb = avg(P.map((r) => r.inb)), wr = n ? Math.round((w / n) * 100) : 0;
  const ch = {}; for (const g of L) if (g.champ) { const c = (ch[g.champ] ||= { c: g.champ, g: 0, w: 0, k: [0, 0, 0], kn: 0 }); c.g++; if (g.win) c.w++; if (g.kda) { c.kn++; g.kda.forEach((v, j) => (c.k[j] += +v || 0)); } }
  const top = Object.values(ch).sort((a, b) => b.g - a.g || b.w - a.w).slice(0, 3);
  const ln = Object.fromEntries(LANES.map((l) => [l, L.filter((g) => g.lane === l).length])), wi = wilson(w, n);
  return `<div class="rp-lgs">
    <div class="rp-lgd" style="--p:${wr}"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.9" class="bg"/><circle cx="18" cy="18" r="15.9" class="fg" pathLength="100" stroke-dasharray="${wr} ${100 - wr}"/></svg><b class="mono">${wr}<i>%</i></b><small class="mono">${n}전 ${w}승 ${n - w}패</small>${wi ? `<em class="rp-pm mono" title="${wiTip(w, n)}">±${wi.pm}%p</em>` : ''}</div>
    <div class="rp-lgk">${kr !== null ? `<b class="mono">${k[0].toFixed(1)} / <i>${k[1].toFixed(1)}</i> / ${k[2].toFixed(1)}</b><span class="mono ${kr >= 3 ? 'good' : kr < 1.8 ? 'bad' : ''}">${kr.toFixed(2)}:1 KDA</span>` : '<span class="mut">KDA 기록 없음</span>'}${kp !== null ? `<small>킬관여 <b class="mono">${Math.round(kp * 100)}%</b>${inb !== null ? ` · 평균 <b class="mono">${inb.toFixed(2)}</b>인분` : ''} <span class="mut">(리플레이 ${P.length}판)</span></small>` : ''}</div>
    <div class="rp-lgc">${top.map((c) => { const r = c.kn ? (c.k[0] + c.k[2]) / Math.max(1, c.k[1]) : null; return `<span>${champIcon(c.c)}<span><b>${esc(c.c)}</b><small class="mono"><em class="${c.w / c.g >= 0.6 ? 'good' : c.w / c.g <= 0.4 ? 'bad' : ''}">${Math.round((c.w / c.g) * 100)}%</em> (${c.w}승 ${c.g - c.w}패)${r !== null ? ` · ${r.toFixed(1)} KDA` : ''}</small></span></span>`; }).join('') || '<span class="mut sm">챔피언 기록 없음</span>'}</div>
    <div class="rp-lgl" title="고른 경기에서 라인 비중">${LANES.map((l) => `<span style="--lc:${LANE_COLOR[l]};--h:${n ? (ln[l] / n).toFixed(3) : 0}"><i></i>${LANE_ICON[l]}<small class="mono">${ln[l]}</small></span>`).join('')}</div>
  </div>`;
}
function recentHTML(G, id) {
  if (!G.length) return '<p class="rp-empty">아직 출전한 경기가 없어요.</p>';
  const F = LOG.f, L = G.filter((g) => (F === 'w' ? g.win : F === 'l' ? !g.win : F ? g.lane === F : true)).reverse(), lanes = LANES.filter((l) => G.some((g) => g.lane === l));
  const chips = `<div class="rp-lgf" role="tablist">${[['', '전체'], ['w', '승리'], ['l', '패배']].map(([k, t]) => `<button class="${F === k ? 'on' : ''}" data-a="meLogF" data-f="${k}">${t}</button>`).join('')}${lanes.length > 1 ? lanes.map((l) => `<button class="${F === l ? 'on' : ''}" data-a="meLogF" data-f="${l}" style="--lc:${LANE_COLOR[l]}" aria-label="${LANE_NAME[l]}">${LANE_ICON[l]}</button>`).join('') : ''}</div>`;
  if (!L.length) return chips + '<p class="rp-empty">고른 조건의 경기가 없어요.</p>';
  const show = L.slice(0, LOG.n);
  const nm = (pid) => esc(S.st.P[pid]?.name || S.store.data.players?.[pid]?.name || '');
  const roster = (g) => `<span class="rp-mt">${['blue', 'red'].map((sd) => `<span class="${sd}">${g.m[sd].map((pid, j) => { const c = g.m.champs?.[sd]?.[j]; return `<i class="${pid === id ? 'me' : ''}" title="${nm(pid)}${c ? ' · ' + esc(c) : ''}">${c ? champIcon(c) : `<span class="rp-nc">${LANE_ICON[LANES[j]]}</span>`}<small>${nm(pid)}</small></i>`; }).join('')}</span>`).join('')}</span>`;
  return `${chips}${logSum(L)}<div class="rp-ms">${show.map((g, i) => {
    const r = g.pf, k = g.kda, kr = k ? ((+k[0] + +k[2]) / Math.max(1, +k[1])) : null;
    const bd = [r?.mvp ? '<em class="bd mvp">MVP</em>' : '', r?.ace ? '<em class="bd ace">ACE</em>' : '', r?.carry && !r?.mvp ? '<em class="bd up">캐리</em>' : '', g.win && g.myP < 0.45 ? '<em class="bd up">이변승</em>' : '', !g.win && g.myP > 0.55 ? '<em class="bd dn">아쉬운 패</em>' : '',
      r?.pk ? '<em class="bd mk">펜타킬</em>' : r?.qk ? '<em class="bd mk">쿼드라킬</em>' : r?.tk ? '<em class="bd mk">트리플킬</em>' : ''].join('');
    const lk = r ? LUCK[r.luck] : null;
    return `<button class="rp-m ${g.win ? 'w' : 'l'}${r?.mvp || r?.carry ? ' star' : ''}" data-a="matchDetail" data-id="${g.m.id}" style="--i:${i}">
      <span class="rp-res"><b>${g.win ? '승리' : '패배'}</b><small>${fmtDay(g.day).slice(5)}${r ? ` · ${Math.round(r.min)}분` : ''}</small><em class="mono ${g.dm >= 0 ? 'good' : 'bad'}">${sgn(g.dm, 1)}</em></span>
      <span class="rp-mc">${g.champ ? champIcon(g.champ) : `<span class="rp-nc">${LANE_ICON[g.lane]}</span>`}<small>${LANE_NAME[g.lane]}</small></span>
      <span class="rp-kda">${k ? `<b class="mono">${k[0]} / <i>${k[1]}</i> / ${k[2]}</b><small class="mono ${kr >= 4 ? 'good' : kr < 1.5 ? 'bad' : ''}">${kr >= 99 ? 'Perfect' : kr.toFixed(2)} KDA</small>` : '<small class="mut">KDA 없음</small>'}</span>
      <span class="rp-pf">${r ? `<b><span class="mono">${r.inb.toFixed(1)}</span> 인분 <small class="mono">${r.rank}위</small></b><small>맞라인 <span class="mono">${r.laneG === null ? '—' : `${Math.round(r.laneG * 100)}:${100 - Math.round(r.laneG * 100)}`}</span> · 분당 <span class="mono">${r.cspm.toFixed(1)}</span> CS</small><small>팀운 <span class="${lk[1]}">${lk[0]}</span></small>` : '<small class="mut">리플레이 없음</small>'}</span>
      <span class="rp-bds">${bd}</span>
      <span class="rp-mx">${(() => { const x = g.m.stats?.[id]; const its = x?.items || []; return its.length ? `<span class="rp-mi">${its.map(itemImg).join('')}</span>` : ''; })()}${r ? `<small class="mono">킬관여 ${Math.round(r.kp * 100)}% · CS ${Math.round(r.cspm * r.min)} (${r.cspm.toFixed(1)})</small>` : ''}</span>${roster(g)}</button>`;
  }).join('')}</div>${L.length > show.length ? `<button class="btn ghost block rp-more" data-a="meLogMore">${ic('down')}10판 더 보기 <small class="mono">${show.length} / ${L.length}</small></button>` : ''}`;
}
act('meLogF', (d) => { LOG.f = d.f || ''; LOG.n = 10; refresh(); });
act('meLogMore', () => { LOG.n += 10; refresh(); });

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
// 탭: 긴 리포트를 네 쪽으로 나눠 한 번에 하나만(그리기는 모두, 안 보이는 쪽은 hidden). 고른 탭은 내 페이지에 있는 동안 유지
let TAB = 'grade';
const TABS = [['grade', '01', '세부 등급', 'rank', '등급'], ['ana', '02–06', '분석 리포트', 'mega', '분석'], ['lane', '07', '라인 분석', 'players', '라인'], ['champ', '08', '챔피언', 'champs', '챔피언'], ['log', '09', '전적 기록', 'matches', '전적'], ['vs', '10', '선수 비교', 'scale', '비교']];
// 2026-12-17 선수 비교(선수 카드 화면에서 옮김): 이 페이지 선수(왼쪽) vs 고른 선수(오른쪽). 주소 #/me/A/vs/B로 바로 열림, VSB = 오른쪽
let VSB = '', VSH = '';
const tabBar = () => `<nav class="rp-tabs" role="tablist" aria-label="리포트 구역">${TABS.map(([k, no, nm, icn, sh]) => `<button role="tab" aria-selected="${TAB === k}" class="${TAB === k ? 'on' : ''}" data-a="meTab" data-t="${k}" aria-label="${nm}">${ic(icn)}<span class="mono">${no}</span><b>${nm}</b><em>${sh}</em></button>`).join('')}</nav>`;
act('meTab', (d) => {
  TAB = d.t; const rp = document.querySelector('.rp'); if (!rp) return refresh();
  rp.querySelectorAll('.rp-tabs button').forEach((b) => { const on = b.dataset.t === TAB; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  rp.querySelectorAll('.rp-pane').forEach((p) => (p.hidden = p.dataset.t !== TAB));
  const bar = rp.querySelector('.rp-tabs'), y = bar.getBoundingClientRect().top;
  if (y < 0) window.scrollTo({ top: window.scrollY + y - 8, behavior: calm() ? 'auto' : 'smooth' });
});
// 세부 등급표(맨 위): 결과 지표 · 플레이 지표 · 핵심 스탯 · 주 라인 핵심 지표를 하나씩 S~D로
// 줄마다: 등급 · 이름 · 표본 신뢰도(막대 3칸) · 리그 분포 속 내 위치(점) · 값 · 최근 10판 추세(▲▼) · 백분위
const CF_TXT = { hi: '신뢰 높음', mid: '신뢰 보통', lo: '표본이 적어 참고용' };
const cfHTML = (c) => (c ? `<i class="rp-cf ${c.lv}" title="표본 ${c.n}판 · ${CF_TXT[c.lv]}"><b></b><b></b><b></b></i>` : '');
function distHTML(arr, me, lower, cm) {
  if (!arr || arr.length < 3 || me === null || me === undefined) return '<span class="rp-dist na"></span>';
  const hasC = cm !== null && cm !== undefined, all = hasC ? [...arr, me, cm] : [...arr, me], mn = Math.min(...all), mx = Math.max(...all), sp = mx - mn || 1;
  const x = (v) => (mx === mn ? 50 : (lower ? (mx - v) / sp : (v - mn) / sp) * 100);
  const sorted = [...arr].sort((p, q) => p - q), med = sorted[Math.floor(sorted.length / 2)];
  return `<span class="rp-dist" aria-hidden="true">${arr.map((v) => `<i style="left:${x(v).toFixed(1)}%"></i>`).join('')}<em style="left:${x(med).toFixed(1)}%"></em>${hasC ? `<s style="left:${x(cm).toFixed(1)}%"></s>` : ''}<u style="left:${x(me).toFixed(1)}%"></u></span>`;
}
function trHTML(tr, worse, small = 0.04) {
  if (!tr) return '';
  if (Math.abs(tr.rel) < small) return `<em class="rp-tr eq" title="최근 10판과 그 전이 비슷해요">―</em>`;
  const up = tr.d > 0, good = worse ? !up : up;
  return `<em class="rp-tr ${good ? 'up' : 'dn'}" title="최근 10판(리플레이)이 그 전보다 ${up ? '높아요' : '낮아요'}">${up ? '▲' : '▼'}${esc(tr.txt)}</em>`;
}
// 등급 줄을 누르면 지표 설명 창(meGr): 줄마다 넘긴 자료를 GT에 모아 두고 번호로 꺼낸다(화면을 다시 그릴 때 비움)
const GT = []; let GTK = {}; // GTK: 지표 키 → GT 번호(레이더 꼭짓점을 누르면 같은 설명 창)
function gTile(t, i) {
  const tip = [t.title, t.sub, t.c ? `표본 ${t.c.n}판 · ${CF_TXT[t.c.lv]}` : ''].filter(Boolean).join(' · '), gi = GT.push(t) - 1; if (t.key) GTK[t.key] = gi;
  const cm = t.cmp ? `<i class="rp-vsg g-${t.cmp.g || 'na'}" title="${esc(t.cmp.name)} ${esc(String(t.cmp.val))}">${t.cmp.g || '—'}</i>` : '';
  return `<div class="rp-gr g-${t.g || 'na'}${t.c?.lv === 'lo' ? ' lo' : ''}" style="--i:${i}" role="button" tabindex="0" data-a="meGr" data-i="${gi}" aria-label="${esc(t.label)} 지표 설명 보기"${tip ? ` title="${esc(tip)} · 눌러서 자세히"` : ''}><b class="rp-gl">${t.g || '—'}</b><span class="rp-grn">${esc(t.label)}${cfHTML(t.c)}${cm}</span>${distHTML(t.dist, t.me, t.lower, t.cmp?.me)}<strong class="mono">${t.val}${trHTML(t.tr, t.worse, t.small)}</strong><small class="mono">${t.p === null || t.p === undefined ? '—' : t.p >= 50 ? `상위 ${topPct(t.p)}%` : `하위 ${t.p || 1}%`}</small></div>`;
}
function gGroup(title, en, tiles, note = '') {
  const ok = tiles.filter((t) => t.g);
  const cnt = ['S', 'A', 'B', 'C', 'D'].map((g) => [g, ok.filter((t) => t.g === g).length]).filter(([, n]) => n);
  const top = cnt.length && (cnt[0][0] === 'S' || cnt[0][0] === 'A') ? ` ag g-${cnt[0][0]}` : '';
  return `<div class="rp-card rv rp-gg${top}">${top ? '<i class="rp-aura" aria-hidden="true"></i>' : ''}<header><h3>${title} <small class="mono">${en}</small></h3><span class="grow"></span><span class="rp-gcnt">${cnt.map(([g, n]) => `<i class="g-${g}">${g}<b class="mono">${n}</b></i>`).join('')}</span></header>
    ${tiles.length ? `<div class="rp-grs">${tiles.map(gTile).join('')}</div>` : `<p class="rp-empty">${note || '데이터가 아직 부족해요.'}</p>`}</div>`;
}
// 실력 대비 결과: 기대 승수(경기 전 예상 승률의 합) vs 실제 승수. 회색 띠 = 운으로 설명되는 범위(±2 표준편차)
function expCard(E, s) {
  if (!E) return '';
  const W = 520, H = 150, pad = 8, n = E.ser.length, ym = Math.max(2, ...E.ser.map((p) => Math.max(Math.abs(p.d), p.band))) * 1.1;
  const X = (i) => pad + (i / Math.max(1, n - 1)) * (W - pad * 2), Y = (v) => H / 2 - (v / ym) * (H / 2 - pad);
  const up = E.ser.map((p, i) => `${X(i).toFixed(1)},${Y(p.band).toFixed(1)}`), dn = E.ser.map((p, i) => `${X(i).toFixed(1)},${Y(-p.band).toFixed(1)}`).reverse();
  const line = E.ser.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p.d).toFixed(1)}`).join(' '), last = E.ser[n - 1];
  const z = E.z, d = E.diff, dd = `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}`;
  const v = z >= 2 ? ['good', '팀 전력으로 예상한 것보다 확실히 더 이겼어요. 운만으로는 설명하기 어려운 차이라, 승리에 직접 기여하고 있다는 뜻이에요.']
    : z >= 1 ? ['good', '예상보다 조금 더 이기는 편이에요. 다만 운의 범위와 아직 겹쳐 있어서, 판이 더 쌓이면 또렷해져요.']
    : z > -1 ? ['', '예상과 거의 같아요. 지금 승률은 팀 전력만큼 나온 결과라 운이 좋거나 나빴다고 보기 어려워요.']
    : z > -2 ? ['bad', '예상보다 조금 덜 이기는 편이에요. 운의 범위 안이라 단정할 수는 없지만, 이길 판을 놓치고 있는지 살펴볼 만해요.']
    : ['bad', '팀 전력으로 예상한 것보다 확실히 덜 이겼어요. 운으로 보기엔 큰 차이라, 승패에 영향을 주는 습관을 점검해 볼 때예요.'];
  const wr = (E.act / E.n) * 100, me = 1.96 * Math.sqrt((wr / 100) * (1 - wr / 100) / E.n) * 100;
  return `<div class="rp-card rv rp-exp"><header>${ic('scale')}<h3>실력 대비 결과 <small class="mono">EXPECTED WINS</small></h3><span class="grow"></span>${cfHTML(conf(E.n))}</header>
    <div class="rp-exg"><div class="rp-exl">
      <div class="rp-exn"><span><small>실제</small><b class="mono">${E.act}<i>승</i></b></span><span><small>기대</small><b class="mono">${E.exp.toFixed(1)}<i>승</i></b></span><span class="${v[0]}"><small>차이</small><b class="mono">${dd}</b></span></div>
      <p class="rp-say sm">${v[1]}</p>
      <p class="rp-exm mono">운 범위 ±${(2 * E.sd).toFixed(1)}승 · 승률 ${r0(wr)}% (오차 ±${r0(me)}%p) · ${E.n}판${E.p !== null ? ` · 리그 ${E.p >= 50 ? `상위 ${topPct(E.p)}%` : `하위 ${E.p || 1}%`}` : ''}</p>
      <div class="rp-exd"><small>리그 분포 속 내 위치(10판당 예상보다 더 이긴 수)</small>${distHTML(E.dist, E.me, false)}</div>
    </div>
    <div class="rp-exc rp-chw ${d >= 0 ? 'pos' : 'neg'}"${chTip(W, H, E.ser.map((p, i) => [+X(i).toFixed(1), +Y(p.d).toFixed(1), `${i + 1}번째 판 · 실제 − 기대 ${p.d >= 0 ? '+' : '−'}${Math.abs(p.d).toFixed(1)}승 · 운 범위 ±${p.band.toFixed(1)}`]))}><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="실제 승수 − 기대 승수 누적 추이">
      <defs><linearGradient id="exAr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="ex-s0"/><stop offset="1" class="ex-s1"/></linearGradient></defs>
      <polygon class="ex-band" points="${up.concat(dn).join(' ')}"/><line class="ex-0" x1="${pad}" x2="${W - pad}" y1="${Y(0)}" y2="${Y(0)}"/>
      <path class="ex-ar" d="${line} L${X(n - 1).toFixed(1)} ${Y(0).toFixed(1)} L${X(0).toFixed(1)} ${Y(0).toFixed(1)}Z" fill="url(#exAr)"/>
      <path class="ex-glow ${d >= 0 ? 'pos' : 'neg'}" d="${line}" pathLength="1"/><path class="ex-ln ${d >= 0 ? 'pos' : 'neg'}" d="${line}" pathLength="1"/>
      <circle class="ex-pul" cx="${X(n - 1).toFixed(1)}" cy="${Y(last.d).toFixed(1)}" r="4"/><circle class="ex-dot" cx="${X(n - 1).toFixed(1)}" cy="${Y(last.d).toFixed(1)}" r="4"/>${chCur(H)}</svg><span class="rp-chtip mono" hidden></span>
      <p class="rp-foot">선 = (실제 승 − 기대 승) 누적 · 회색 띠 = 운으로 설명되는 범위 · 띠 위로 벗어나면 실력으로 더 이기는 중</p></div></div></div>`;
}
const AX_HOW = { wr: '랭크에 반영된 경기의 승률이에요.', form: '가장 최근 10판의 승률이에요(5판 이상일 때).', clutch: '경기 전 라인 점수로 본 우리 팀 예상 승률이 45% 아래였던 판의 승률이에요. 불리한 판을 뒤집는 힘이에요.', stable: '경기 전 예상 승률이 55%를 넘던 판의 승률이에요. 이길 판을 놓치지 않는 힘이에요.' };
const SG_HOW = { inb: '킬 관여·딜·골드·탱킹·시야·생존·CC·오브젝트 몫을 가중 합산한 값이에요. 한 팀 다섯 명의 합이 5인분이라 1.00이 평균 한 사람 몫이에요.', kda: '(킬 + 어시스트) ÷ 데스예요. 라인마다 기준이 달라 등급은 같은 라인 평균 대비 지수로 매겨요.', kp: '(킬 + 어시스트) ÷ 우리 팀 킬이에요. 등급은 같은 라인 평균 대비 지수로 매겨요.', dmgSh: '우리 팀 챔피언 피해량 가운데 내 몫이에요. 등급은 같은 라인 평균 대비 지수로 매겨요.', dpm: '분당 챔피언 피해량이에요. 등급은 같은 라인 평균 대비 지수로 매겨요.', mvpR: '이긴 팀에서 인분 1위(MVP)를 한 판의 비율이에요. 한 판에 MVP는 한 명이라 평균은 10판에 1번이에요.' };
const LANE_HOW = { laneG: '맞라인 상대와 나눈 골드 비율이에요(50:50 = 같음). 등급은 상대 라인 점수 차이만큼 보정한 값으로 매겨요.', laneC: '맞라인 상대와 나눈 CS 비율이에요(50:50 = 같음). 등급은 상대 라인 점수 차이만큼 보정한 값으로 매겨요.' };
function laneTile(x, ln, st, id) {
  return { ...x, grp: `${LANE_NAME[ln]} 핵심 지표`, key: x.k, label: x.name, val: x.v, sub: `평균 ${x.base}`, how: LANE_HOW[x.k] || `${LANE_NAME[ln]} 경기의 평균이에요. 이 라인을 2판 이상(리플레이) 뛴 선수끼리 비교해요.`, rawLower: x.lower, pf: x.fmt,
    vo: x.k === 'laneG' || x.k === 'laneC' ? { st, id, ln } : null };
}
// 핵심 스탯은 플레이·라인 지표와 겹치지 않는 6개만(분당 골드·CS = 성장, 분당 시야 = 시야, 분당 데스 = 생존, 맞라인 골드 = 라인전)
const SG_SHOW = ['inb', 'kda', 'kp', 'dmgSh', 'dpm', 'mvpR'];
function boardTiles(st, id, An, ln) {
  const M = An.M, n = M.n, L = league(st).ms, T = trendAgg(st, id), ok = (x) => x !== null && x !== undefined;
  const axv = (a) => (a.v === null ? '—' : a.k === 'pool' ? `${a.v}종` : a.k === 'ovr' ? a.v : `${r0(a.v)}%`), pc = (v) => `${r0(v)}%`;
  const res = An.ax.filter((a) => a.k !== 'ovr' && a.k !== 'pool').map((a) => ({ grp: '결과 지표', key: a.k, label: a.label, val: axv(a), p: a.p, g: gradeOf(a.p), sub: a.desc, c: conf(M.sn[a.k] ?? n), dist: L.map((m) => adj(m, a.k)).filter(ok), me: adj(M, a.k),
    how: AX_HOW[a.k], fmt: pc, raw: L.map((m) => m[a.k]).filter(ok), rv: a.v, pm: a.v, pa: adj(M, a.k), pf: pc, mu: SHRINK[a.k]?.[0], K: SHRINK[a.k]?.[1] }));
  const play = An.A && An.A.n >= 3 ? CATS.map(([k, label]) => { const c = An.cat[k], tr = T && T.r.cat[k] !== null && T.p.cat[k] !== null ? { d: T.r.cat[k] - T.p.cat[k], rel: (T.r.cat[k] - T.p.cat[k]) / 100, txt: r0(Math.abs(T.r.cat[k] - T.p.cat[k])) } : null, ck = 'c_' + k;
    return { grp: '플레이 지표', key: ck, label, val: c.v === null ? '—' : r0(c.v), p: c.p, g: gradeOf(c.p), title: CAT_DESC[k], c: conf(An.A.n), dist: L.map((m) => adj(m, ck)).filter(ok), me: adj(M, ck), tr, small: 0.03,
      how: CAT_DESC[k] + (k === 'lane' ? ' · 맞라인 상대 수준 보정 후' : ''), fmt: r0, raw: L.map((m) => m[ck]).filter(ok), rv: c.v, pm: c.v, pa: adj(M, ck), pf: r0, mu: 100, K: SHRINK[ck][1] }; }) : [];
  const sg = statGrades(st, id).filter((x) => SG_SHOW.includes(x.k)).map((x) => ({ ...x, grp: '핵심 스탯', key: x.k, how: SG_HOW[x.k], pf: x.mu === 100 ? (v) => `지수 ${r0(v)}` : x.fmt }));
  const R = laneReport(st, id, ln);
  const lane = R.items.map((x) => ({ ...laneTile(x, ln, st, id), key: 'L:' + x.k }));
  return { res, play, sg, lane };
}
// 두 사람 비교: 고른 선수의 같은 지표를 내 줄에 겹친다(등급 칩·분포 위 파란 점·설명 창 한 줄). CMP는 보고 있는 선수(CMPF)에 묶임
let CMP = '', CMPF = '';
function radArgs(st, id, An, cat) {
  const cid = cmpId(id, st), C = cid ? analyze(st, cid) : null;
  return [cat ? Object.values(An.cat) : An.ax, C ? (cat ? Object.values(C.cat) : C.ax) : null, cid ? st.P[cid].name : '', cat];
}
const cmpId = (id, st) => (CMP && CMPF === id && CMP !== id && st.P[CMP]?.g ? CMP : '');
function gradeBoard(st, id, An, s) {
  GT.length = 0; GTK = {};
  const ln = s.mainLane, B = boardTiles(st, id, An, ln), cid = cmpId(id, st);
  let vs = { up: 0, dn: 0, eq: 0 };
  if (cid) {
    const C = boardTiles(st, cid, analyze(st, cid), ln), nm = st.P[cid].name;
    for (const g of ['res', 'play', 'sg', 'lane']) {
      const m = Object.fromEntries(C[g].map((t) => [t.key, t]));
      for (const t of B[g]) { const o = m[t.key]; if (!o || o.p === null || o.p === undefined) continue; t.cmp = { name: nm, g: o.g, val: o.val, me: o.me, p: o.p };
        if (t.p !== null && t.p !== undefined) { const d = t.p - o.p; if (d >= 5) vs.up++; else if (d <= -5) vs.dn++; else vs.eq++; } }
    }
  }
  const { res, play, sg, lane } = B;
  // 2026-12-16 비교 기준 고르기: 고르는 창 말고도 한 번에 — 같은 라인 1위(OVR) · 랭킹 1위 · 나와 OVR이 가장 비슷한 선수
  const rk = derived(st).rank, me0 = st.P[id], pool = st.list.filter((p) => p.id !== id && p.g > 0);
  const qs = [['라인 1위', pool.filter((p) => p.mainLane === ln).sort((a, b) => b.ovr - a.ovr)[0]], ['랭킹 1위', pool.filter((p) => rk[p.id]).sort((a, b) => rk[a.id] - rk[b.id])[0]], ['비슷한 OVR', [...pool].sort((a, b) => Math.abs(a.ovr - me0.ovr) - Math.abs(b.ovr - me0.ovr))[0]]].filter(([, p]) => p);
  const quick = qs.length ? `<span class="rp-cmpq"><small>빠른 비교</small>${qs.map(([t, p]) => `<button class="${cid === p.id ? 'on' : ''}" data-a="meCmp" data-id="${p.id}" title="${esc(p.name)} · OVR ${p.ovr}${rk[p.id] ? ` · ${rk[p.id]}위` : ''}"><em>${t}</em>${esc(p.name)}</button>`).join('')}</span>` : '';
  const cbar = cid ? `<div class="rp-cmpbar on"><span class="rp-cmpv"><i class="rp-cmpdot"></i>vs <b>${esc(st.P[cid].name)}</b></span><span class="rp-cmps"><em class="good">앞섬 <b class="mono">${vs.up}</b></em><em>비슷 <b class="mono">${vs.eq}</b></em><em class="bad">뒤짐 <b class="mono">${vs.dn}</b></em></span><span class="grow"></span>${quick}<button class="btn ghost xs" data-a="meCmpPick">${ic('swap')}바꾸기</button><button class="btn ghost xs" data-a="meCmpOff">${ic('x')}끄기</button></div>`
    : `<div class="rp-cmpbar"><button class="btn ghost xs" data-a="meCmpPick">${ic('players')}다른 선수와 겹쳐 보기</button>${quick}<small>등급표·레이더에 같은 지표를 겹쳐서 비교해요(백분위 5 이상 차이 = 앞섬·뒤짐)</small></div>`;
  const key = `<p class="rp-gkey">등급 S 상위 15% · A 35% · B 60% · C 80% · D 그 아래 · 판수가 적으면 리그 평균 쪽으로 보정해서 매겨요 · 줄을 누르면 자세히 <span class="rp-gks">${cfHTML(conf(30))} 표본 30판↑ ${cfHTML(conf(12))} 12판↑ ${cfHTML(conf(1))} 참고용</span><span class="rp-gks"><span class="rp-dist demo"><i style="left:15%"></i><i style="left:40%"></i><i style="left:62%"></i><em style="left:40%"></em><u style="left:84%"></u></span> 점 = 리그 선수 · 금색 = 나 · 세로선 = 중간값 · 오른쪽일수록 좋음 · ▲▼ 최근 10판 추세</span></p>`;
  return `${expCard(expected(st, id), s)}${cbar}${key}<div class="rp-gbd">
    ${gGroup('결과 지표', 'RESULTS', res)}
    ${gGroup('플레이 지표', 'PLAY', play, '리플레이가 3판 이상 쌓이면 라인전·교전·성장·시야·생존·팀 기여 등급이 매겨져요.')}
    ${gGroup('핵심 스탯', 'CORE STATS', sg, '리플레이가 올라간 경기가 있어야 스탯 등급이 매겨져요.')}
    ${gGroup(`${LANE_NAME[ln]} 핵심 지표`, 'MAIN LANE', lane, `${LANE_NAME[ln]} 경기의 리플레이 기록이 아직 없어요.`)}
  </div>`;
}
// 승리 공식: 이긴 판과 진 판에서 가장 크게 달라지는 핵심 스탯
function winHTML(Wg) {
  if (!Wg || !Wg.items.length) return '<p class="rp-empty">리플레이가 있는 승·패가 각각 3판 이상이면 이길 때와 질 때의 차이를 보여 줘요.</p>';
  const mx = Math.max(...Wg.items.map((x) => Math.abs(x.rel)), 0.01), t = Wg.items[0];
  return `<p class="rp-say sm">이긴 ${Wg.nw}판과 진 ${Wg.nl}판을 비교하면 가장 크게 달라지는 건 ${esc(t.label)}${jo(t.label, '이에요', '예요').slice(t.label.length)}(이길 때 ${esc(t.w)} · 질 때 ${esc(t.l)}). 이 지표를 이길 때 수준으로 유지하는 게 가장 확실한 승리 공식이에요.</p>
    <div class="rp-wf"><div class="rp-wfh"><span></span><small>이길 때</small><small>질 때</small><span></span></div>${Wg.items.map((x, i) => `<div class="rp-wfr" style="--i:${i}"><span>${esc(x.label)}</span><b class="mono">${esc(x.w)}</b><b class="mono l">${esc(x.l)}</b><span class="rp-wfb"><i class="${x.rel >= 0 ? 'up' : 'dn'}" style="--w:${(Math.abs(x.rel) / mx / 2).toFixed(3)}"></i><em></em></span></div>`).join('')}</div>
    <p class="rp-foot">값 = 그 판들의 평균 · 막대 = 이길 때 쪽으로 얼마나 좋아지는지(분당 데스는 적을수록 좋음)</p>`;
}
// 인분 추이: 최근 20판(리플레이) 막대, 1인분 기준선, MVP·ACE 표시
function inbChart(rs) {
  const sl = rs.slice(-20); if (!sl.length) return '';
  const mx = Math.max(2, ...sl.map((r) => r.inb));
  return `<div class="rp-ib">${sl.map((r, i) => `<span class="${r.win ? 'w' : 'l'}" style="--h:${(r.inb / mx).toFixed(3)};--i:${i}" title="${fmtDay(dayOf(r)).slice(5)} · ${r.champ || LANE_NAME[r.lane]} · ${r.k}/${r.d}/${r.a} · ${r.inb.toFixed(2)}인분 ${r.rank}위${r.mvp ? ' · MVP' : r.ace ? ' · ACE' : ''}">${r.mvp ? '<em>MVP</em>' : r.ace ? '<em class="a">ACE</em>' : ''}<i></i></span>`).join('')}<b class="rp-ib1" style="bottom:${(100 / mx).toFixed(1)}%"><small>1인분</small></b></div>
    <p class="rp-foot"><i class="dw"></i>승리 <i class="dl"></i>패배 · 팀 다섯 명의 합이 5인분 · 최근 ${sl.length}판</p>`;
}
const dayOf = (r) => S.st.MI[r.m.id]?.day || '';
// ---------- 2026-12-16 퍼포먼스 분포·기복: 판마다 인분 히스토그램 + 표준편차로 안정형/기복형, 잘한 판·못한 판 평균, 1.2인분↑ 판 승률 ----------
const avgOf = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const sdOf = (a) => { const m = avgOf(a); return a.length > 1 ? Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) : 0; };
function distCard(st, id, rs) {
  if (rs.length < 5) return '<p class="rp-empty">리플레이 경기가 5판 이상이면 분포를 그려요.</p>';
  const v = rs.map((r) => r.inb), m = avgOf(v), sd = sdOf(v), B = 0.2, lo = 0, nb = 13; // 0~2.6인분, 마지막 칸은 그 이상
  const bins = Array.from({ length: nb }, (_, i) => ({ a: lo + i * B, w: 0, l: 0 }));
  for (const r of rs) { const i = Math.min(nb - 1, Math.max(0, Math.floor((r.inb - lo) / B))); bins[i][r.win ? 'w' : 'l']++; }
  const mx = Math.max(1, ...bins.map((b) => b.w + b.l)), sorted = [...v].sort((a, b) => a - b), q = Math.max(1, Math.floor(v.length / 4));
  const lowA = avgOf(sorted.slice(0, q)), hiA = avgOf(sorted.slice(-q)), big = rs.filter((r) => r.inb >= 1.2), small = rs.filter((r) => r.inb < 0.8);
  // 리그 기복(5판↑ 선수들의 표준편차) 속 내 위치
  const peers = Object.entries(perf(st).byPid).filter(([, a]) => a.length >= 5).map(([, a]) => sdOf(a.map((r) => r.inb))).sort((a, b) => a - b);
  const rank = peers.length ? Math.round((peers.filter((x) => x > sd).length / peers.length) * 100) : null; // 높을수록 안정적
  const type = rank === null ? '' : rank >= 67 ? ['안정형', 'good', '판마다 비슷한 몫을 해내요. 팀이 계산하기 쉬운 선수'] : rank <= 33 ? ['롤러코스터형', 'bad', '터지는 판과 조용한 판의 차이가 커요. 못한 판의 바닥을 올리는 게 승률에 가장 빨리 듭니다'] : ['보통', '', '리그 평균 정도의 기복'];
  const x = (val) => Math.min(100, Math.max(0, ((val - lo) / (B * nb)) * 100));
  return `<div class="rp-dst">
    <div class="rp-dsh">${bins.map((b, i) => `<span style="--h:${((b.w + b.l) / mx).toFixed(3)};--wv:${b.w + b.l ? (b.w / (b.w + b.l)).toFixed(3) : 0}" title="${b.a.toFixed(1)}${i === nb - 1 ? '↑' : '~' + (b.a + B).toFixed(1)}인분 · ${b.w + b.l}판 (${b.w}승 ${b.l}패)"><i></i></span>`).join('')}
      <em class="mn" style="left:${x(m).toFixed(1)}%" title="평균 ${m.toFixed(2)}인분"></em><em class="one" style="left:${x(1).toFixed(1)}%"></em></div>
    <div class="rp-dsx mono"><span>0</span><span>1.0</span><span>2.0</span><span>2.6↑</span></div>
    <div class="rp-dsk">
      <div><small>평균 ± 편차</small><b class="mono">${m.toFixed(2)} <i>± ${sd.toFixed(2)}</i></b></div>
      <div><small>기복</small><b class="${type ? type[1] : ''}">${type ? type[0] : '—'}</b>${rank !== null ? `<span class="mono">${rank >= 50 ? `리그 안정성 상위 ${Math.max(1, 100 - rank)}%` : `리그 안정성 하위 ${Math.max(1, rank)}%`}</span>` : ''}</div>
      <div><small>못한 판 / 잘한 판</small><b class="mono">${lowA.toFixed(2)} <i>/</i> ${hiA.toFixed(2)}</b><span>하위·상위 ${q}판 평균</span></div>
      <div><small>1.2인분↑ 승률</small><b class="mono ${big.length ? tone(pct(wins(big), big.length)) : ''}">${big.length ? pct(wins(big), big.length) + '%' : '—'}</b><span>${big.length}판 · 0.8↓ ${small.length ? pct(wins(small), small.length) + '%' : '—'}</span></div>
    </div>
    ${type ? `<p class="rp-say">${esc(type[2])}</p>` : ''}
    <p class="rp-foot"><i class="dw"></i>막대 속 파란 비율 = 그 구간 승률 · 금색 선 = 내 평균 · 점선 = 1인분</p>
  </div>`;
}
// ---------- 2026-12-16 플레이스타일 지문: 딜 구성(물리·마법·고정), 팀 안 비중(딜·골드·탱킹·시야·킬관여) vs 같은 라인 평균, 리그 스타일 지도 ----------
function visSh(r) { const t = r.m[r.side].reduce((a, pid) => a + (+r.m.stats?.[pid]?.vis || 0), 0); return t > 0 ? (+r.m.stats?.[r.id]?.vis || 0) / t : null; }
function styleOf(rows) {
  const v2 = rows.filter((r) => r.v2), sum = (k) => v2.reduce((a, r) => a + (r[k] || 0), 0), dt = sum('pd') + sum('md') + sum('td');
  const vs = rows.map(visSh).filter((x) => x !== null);
  return { n: rows.length, pd: dt ? sum('pd') / dt : null, md: dt ? sum('md') / dt : null, td: dt ? sum('td') / dt : null,
    dmg: avgOf(rows.map((r) => r.dmgSh)), gold: avgOf(rows.map((r) => r.goldSh)), tank: avgOf(rows.map((r) => r.tankSh)), kp: avgOf(rows.map((r) => r.kp)), vis: avgOf(vs) };
}
function styleCard(st, id, rs) {
  if (rs.length < 3) return '<p class="rp-empty">리플레이 경기가 3판 이상이면 스타일을 분석해요.</p>';
  const s = st.P[id], ln = s.mainLane, me = styleOf(rs), P = perf(st);
  const laneRows = P.rows.filter((r) => r.lane === ln && r.id !== id), L = styleOf(laneRows);
  const bars = [['dmg', '딜 비중'], ['gold', '골드 비중'], ['tank', '탱킹 비중'], ['vis', '시야 비중'], ['kp', '킬 관여']].map(([k, nm]) => {
    const a = me[k], b = L[k]; if (a === null || a === undefined) return '';
    const mx = Math.max(0.5, a, b || 0), d = b ? a / b : 1;
    return `<div class="rp-sb"><small>${nm}</small><span class="rp-sbb"><i style="--w:${(a / mx).toFixed(3)}"></i>${b ? `<em style="left:${((b / mx) * 100).toFixed(1)}%" title="${LANE_NAME[ln]} 평균 ${Math.round(b * 100)}%"></em>` : ''}</span><b class="mono">${Math.round(a * 100)}%</b><span class="mono ${d >= 1.1 ? 'good' : d <= 0.9 ? 'bad' : 'mut'}">${b ? (d >= 1 ? '+' : '') + Math.round((d - 1) * 100) + '%' : ''}</span></div>`;
  }).join('');
  // 스타일 이름: 라인 평균 대비
  const r = (k) => (me[k] && L[k] ? me[k] / L[k] : 1), tags = [];
  if (r('dmg') >= 1.12 && r('dmg') > r('gold') * 1.04) tags.push(['효율 캐리', '받은 골드보다 딜 비중이 더 커요']);
  else if (r('dmg') >= 1.12) tags.push(['딜 캐리', '팀 딜을 많이 책임져요']);
  if (r('tank') >= 1.15) tags.push(['앞라인', '맞아 주는 몫이 커요']);
  if (r('kp') >= 1.08) tags.push(['교전 중심', '킬 관여가 높아요']);
  if (r('vis') >= 1.15) tags.push(['시야 장악', '팀 시야를 많이 맡아요']);
  if (r('gold') >= 1.1 && r('dmg') < 1) tags.push(['골드 과식', '골드 비중에 비해 딜이 적어요']);
  if (!tags.length) tags.push(['균형형', '라인 평균과 비슷한 비중']);
  // 리그 스타일 지도: x = 딜 비중, y = 탱킹 비중 (3판↑ 선수, 점 = 선수 평균)
  const pts = Object.entries(P.byPid).filter(([, a]) => a.length >= 3).map(([pid, a]) => ({ pid, ...styleOf(a) }));
  const xs = pts.map((p) => p.dmg), ys = pts.map((p) => p.tank), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const X = (v) => 8 + ((v - x0) / (x1 - x0 || 1)) * 84, Y = (v) => 92 - ((v - y0) / (y1 - y0 || 1)) * 84;
  const dmgD = me.pd !== null ? [['물리', me.pd, '#ef8a5b'], ['마법', me.md, '#6fa8ff'], ['고정', me.td, '#efe2bf']] : null;
  let acc = 0;
  return `<div class="rp-sty">
    <div class="rp-stl">
      <div class="rp-stt">${tags.slice(0, 3).map(([t, d]) => `<span title="${esc(d)}"><b>${esc(t)}</b><small>${esc(d)}</small></span>`).join('')}</div>
      ${bars}
      <p class="rp-foot">막대 = 나(리플레이 ${me.n}판) · 금색 눈금 = ${LANE_NAME[ln]} 평균 · 오른쪽 % = 라인 평균 대비</p>
    </div>
    <div class="rp-str">
      ${dmgD ? `<div class="rp-dd"><svg viewBox="0 0 42 42" aria-hidden="true">${dmgD.map(([, v, c]) => { const el = `<circle cx="21" cy="21" r="15.9" fill="none" stroke="${c}" stroke-width="5" pathLength="100" stroke-dasharray="${(v * 100).toFixed(2)} ${(100 - v * 100).toFixed(2)}" stroke-dashoffset="${(-acc * 100).toFixed(2)}"/>`; acc += v; return el; }).join('')}</svg><div>${dmgD.map(([n, v, c]) => `<span><i style="background:${c}"></i>${n} <b class="mono">${Math.round(v * 100)}%</b></span>`).join('')}<small>챔피언에게 준 피해 구성</small></div></div>` : ''}
      ${pts.length >= 4 ? `<div class="rp-map" role="img" aria-label="리그 스타일 지도"><span class="q q1">브루저</span><span class="q q2">탱커</span><span class="q q3">유틸</span><span class="q q4">캐리</span>
        ${pts.map((p) => `<i class="${p.pid === id ? 'me' : ''}" style="left:${X(p.dmg).toFixed(1)}%;top:${Y(p.tank).toFixed(1)}%;--lc:${LANE_COLOR[st.P[p.pid]?.mainLane] || '#888'}" title="${esc(st.P[p.pid]?.name || '')} · 딜 ${Math.round(p.dmg * 100)}% · 탱킹 ${Math.round(p.tank * 100)}%"></i>`).join('')}
        <small class="ax x">딜 비중 →</small><small class="ax y">탱킹 비중 →</small></div><p class="rp-foot">점 = 리그 선수(색 = 주 라인) · 금색 = 나</p>` : ''}
    </div>
  </div>`;
}
// ---------- 2026-12-16 빌드 분석(챔피언 탭): 리플레이의 최종 아이템·룬으로 챔피언별 핵심 아이템·신발·핵심 룬의 사용률·승률, 같은 챔피언을 한 리그 다른 선수들과 비교 ----------
const BLD = { c: '' };
function buildCard(st, id) {
  const P = perf(st), mine = (P.byPid[id] || []).filter((r) => r.champ && r.m.stats?.[id]?.items);
  if (!mine.length) return '';
  const by = {}; for (const r of mine) (by[r.champ] ||= []).push(r);
  const champs = Object.keys(by).sort((a, b) => by[b].length - by[a].length);
  const c = by[BLD.c] ? BLD.c : champs[0], rows = by[c], others = P.rows.filter((r) => r.champ === c && r.id !== id && r.m.stats?.[r.id]?.items);
  const tally = (rs, pick) => { const t = {}; for (const r of rs) for (const k of new Set(pick(r))) { const o = (t[k] ||= { k, g: 0, w: 0 }); o.g++; if (r.win) o.w++; } return t; };
  const its = (r, kind) => (r.m.stats[r.id]?.items || []).filter((x) => x && itemInfo(x)?.kind === kind);
  const ready = itemsReady();
  const tbl = (kind, title, max) => {
    const T = tally(rows, (r) => its(r, kind)), O = tally(others, (r) => its(r, kind));
    const list = Object.values(T).sort((a, b) => b.g - a.g || b.w - a.w).slice(0, max);
    if (!list.length) return '';
    return `<div class="rp-bt"><h4>${title}</h4>${list.map((x) => { const o = O[x.k], wi = wilson(x.w, x.g);
      return `<div class="rp-bi"><span class="rp-bin">${ddItem(x.k, 'it')}<b>${esc(itemInfo(x.k)?.name || '')}</b></span>
        <span class="rp-bv"><small>사용</small><b class="mono">${pct(x.g, rows.length)}%</b><i style="--w:${(x.g / rows.length).toFixed(3)}"></i></span>
        <span class="rp-bv"><small>승률</small><b class="mono ${x.g >= 3 ? tone(pct(x.w, x.g)) : ''}">${pct(x.w, x.g)}%</b><em class="rp-pm mono" title="${wiTip(x.w, x.g)}">${x.g}판</em></span>
        <span class="rp-bv lg"><small>리그</small>${o ? `<b class="mono">${pct(o.g, others.length)}%</b><em class="mono">승 ${pct(o.w, o.g)}%</em>` : `<b class="mut">${others.length ? '안 씀' : '—'}</b>`}</span></div>`; }).join('')}</div>`;
  };
  const ks = rows.filter((r) => r.m.stats[id].ru?.[0]);
  const runeT = ks.length ? (() => { const T = tally(ks, (r) => [r.m.stats[id].ru[0] + '|' + (r.m.stats[id].ru[7] || 0)]), O = tally(others.filter((r) => r.m.stats[r.id].ru?.[0]), (r) => [r.m.stats[r.id].ru[0] + '|' + (r.m.stats[r.id].ru[7] || 0)]);
    return `<div class="rp-bt"><h4>핵심 룬 · 보조 빌드</h4>${Object.values(T).sort((a, b) => b.g - a.g).slice(0, 4).map((x) => { const [k, sub] = x.k.split('|'), o = O[x.k];
      return `<div class="rp-bi"><span class="rp-bin">${runeImg(k, 'ru')}${+sub ? runeImg(sub, 'ru sub') : ''}<b>${esc(rune(k)?.name || '')}${+sub ? ` <small>+ ${esc(rune(sub)?.name || '')}</small>` : ''}</b></span>
        <span class="rp-bv"><small>사용</small><b class="mono">${pct(x.g, ks.length)}%</b><i style="--w:${(x.g / ks.length).toFixed(3)}"></i></span>
        <span class="rp-bv"><small>승률</small><b class="mono ${x.g >= 3 ? tone(pct(x.w, x.g)) : ''}">${pct(x.w, x.g)}%</b><em class="rp-pm mono">${x.g}판</em></span>
        <span class="rp-bv lg"><small>리그</small>${o ? `<b class="mono">${o.g}판</b><em class="mono">승 ${pct(o.w, o.g)}%</em>` : '<b class="mut">—</b>'}</span></div>`; }).join('')}</div>`; })()
    : '<p class="rp-foot">룬은 2026-12-17 이후에 올린 리플레이부터 모여요(그 전에 올린 경기는 리플레이를 다시 올리면 채워져요).</p>';
  return `<div class="rp-card rv rp-bld"><header>${ic('bolt')}<h3>빌드 분석 <small class="mono">BUILD</small></h3><span class="grow"></span><small class="mut">리플레이 최종 아이템 기준</small></header>
    <div class="rp-bch">${champs.map((x) => `<button class="${x === c ? 'on' : ''}" data-a="meBld" data-c="${esc(x)}">${champIcon(x)}<span>${esc(x)}</span><small class="mono">${by[x].length}</small></button>`).join('')}</div>
    ${ready ? `<div class="rp-bg">${tbl('core', '핵심 아이템', 6)}<div>${tbl('boots', '신발', 3)}${runeT}</div></div>` : '<p class="rp-empty">아이템 정보를 불러오는 중…</p>'}
    <p class="rp-foot">${esc(c)} · 내 ${rows.length}판 · 리그 다른 선수 ${others.length}판 · '리그' = 같은 챔피언을 한 다른 선수들의 사용률·승률 · 판수가 적으면 참고용</p></div>`;
}
act('meBld', (d) => { BLD.c = d.c; refresh(); });

// ---------- 06 라인 분석 ----------
let LT = '';
function laneTabs(st, s, id) {
  const cur = LT && s.lanes[LT] ? LT : s.mainLane;
  const tabs = LANES.map((l) => { const o = s.lanes[l]; return `<button class="${l === cur ? 'on' : ''}" data-a="meLT" data-l="${l}" style="--lc:${LANE_COLOR[l]}" ${o.g ? '' : 'data-z="1"'}>${LANE_ICON[l]}<span>${LANE_NAME[l]}</span><small class="mono">${o.g}판</small></button>`; }).join('');
  const R = laneReport(st, id, cur), wr = R.g ? Math.round((R.w / R.g) * 100) : null, sc = +s.p.scores?.[cur] || 0, lr = st.laneRank?.[id]?.[cur];
  const head = `<div class="rp-lh" style="--lc:${LANE_COLOR[cur]}"><span class="rp-lhi">${LANE_ICON[cur]}</span><div><b>${LANE_NAME[cur]}</b><small>${R.g}판 ${R.w}승${wr !== null ? ` · 승률 <span class="${tone(wr)}">${wr}%</span>` : ''} · 라인 점수 ${sc}${lr ? ` (${lr}위)` : ''}</small></div>
    <div class="rp-lg g-${R.grade || 'na'}"><small class="mono">LANE</small><b>${R.grade || '—'}</b></div></div>`;
  if (!R.A) return `<div class="rp-ltabs" role="tablist" aria-label="라인 고르기">${tabs}</div>${head}<p class="rp-empty">${R.g ? `${LANE_NAME[cur]} 경기에 리플레이 기록이 아직 없어요. 리플레이를 올리면 라인 핵심 지표가 채워져요.` : `${LANE_NAME[cur]}에서 뛴 기록이 없어요.`}</p>`;
  const rows = R.items.map((x, i) => `<div class="rp-li ${x.good ? 'up' : x.bad ? 'dn' : ''}" style="--i:${i}" role="button" tabindex="0" data-a="meGr" data-i="${GT.push(laneTile(x, cur, st, id)) - 1}" aria-label="${esc(x.name)} 지표 설명 보기"><span class="rp-lin"><i class="rp-lgr g-${x.g || 'na'}">${x.g || '—'}</i>${x.name}</span><b class="mono">${x.v}</b><small class="mono">평균 ${x.base}</small>
    <span class="rp-lib"><i style="--w:${(x.p ?? 50) / 100}"></i><em></em></span><small class="rp-lip">${x.p === null ? '—' : x.p >= 50 ? `상위 ${topPct(x.p)}%` : `하위 ${x.p || 1}%`}</small></div>`).join('');
  const A = R.A;
  return `<div class="rp-ltabs" role="tablist" aria-label="라인 고르기">${tabs}</div>${head}
    <p class="rp-say sm">${esc(R.say)}</p>
    <div class="rp-lmini"><span>평균 <b class="mono">${A.inb.toFixed(2)}</b>인분</span><span>KDA <b class="mono">${A.kda.toFixed(2)}</b></span><span>MVP <b class="mono">${A.mvp}</b></span><span>리플레이 <b class="mono">${A.n}</b>판</span></div>
    <div class="rp-lis">${rows}</div><p class="rp-foot">평균 = 이 라인 리그 전체 평균 · 백분위 = 이 라인을 2판 이상(리플레이) 뛴 ${R.peers}명 중(판수 보정) · 줄을 누르면 자세히</p>
    <div class="rp-vo"><h4>${ic('scale')}맞라인 상대 수준별 <small class="mono">VS OPPONENT</small></h4>${voHTML(vsOpp(st, id, cur))}</div>`;
}
// 맞라인 상대 수준별 표: 강한 상대(상대 라인 점수가 기준 이상 높음) · 비슷 · 약한 상대
function voHTML(V) {
  if (!V.mine) return `<p class="rp-empty">${esc(V.say)}</p>`;
  const f = (v) => (v === null ? '—' : `${Math.round(v * 100)}:${100 - Math.round(v * 100)}`), th = String(+(+V.th).toFixed(2));
  const col = (x) => `<div class="rp-voc ${x.k}"><b>${x.label}</b><small class="mono">${x.k === 'hi' ? `상대 점수 +${th}↑` : x.k === 'lo' ? `상대 점수 −${th}↓` : `±${th} 안`}</small>
    <span><small>판수</small><strong class="mono">${x.g}</strong></span><span><small>승률</small><strong class="mono ${tone(x.wr)}">${x.wr === null ? '—' : `${r0(x.wr)}%`}</strong></span>
    <span><small>골드 비율</small><strong class="mono">${f(x.laneG)}</strong></span><span><small>CS 비율</small><strong class="mono">${f(x.laneC)}</strong></span><span><small>인분</small><strong class="mono">${x.inb === null ? '—' : x.inb.toFixed(2)}</strong></span></div>`;
  return `<p class="rp-say sm">${esc(V.say)}</p><div class="rp-vog">${V.groups.map(col).join('')}</div>
    <p class="rp-foot">라인 점수는 지금 점수 기준 · 골드·CS 비율·인분은 리플레이가 있는 판만${V.fit.G < 0 ? ` · 리그 전체에서 상대가 1점 강할 때마다 골드 비율이 평균 ${(Math.abs(V.fit.G) * 100).toFixed(1)}%p 줄어요(등급 보정에 사용)` : ''}</p>`;
}
// 지표 설명 창
function popHTML(t) {
  const ok = (x) => x !== null && x !== undefined && !Number.isNaN(x), raw = (t.raw || []).filter(ok), fmt = t.fmt || ((v) => v);
  const avg = raw.length ? raw.reduce((a, b) => a + b, 0) / raw.length : null, best = raw.length ? (t.rawLower ? Math.min(...raw) : Math.max(...raw)) : null;
  const rk = t.p === null || t.p === undefined ? '—' : t.p >= 50 ? `상위 ${topPct(t.p)}%` : `하위 ${t.p || 1}%`;
  const kv = [['내 값', t.val], ['리그 평균', avg === null ? '—' : fmt(avg)], ['리그 최고', best === null ? '—' : fmt(best)], ['리그 순위', rk]];
  const li = [];
  if (t.cmp) li.push(`<b>비교</b> ${esc(t.cmp.name)} ${esc(String(t.cmp.val))} · <span class="rp-vsg g-${t.cmp.g || 'na'}">${t.cmp.g || '—'}</span> · ${t.cmp.p >= 50 ? `상위 ${topPct(t.cmp.p)}%` : `하위 ${t.cmp.p || 1}%`}`);
  if (t.c) li.push(`<b>표본</b> ${t.c.n}판 · ${CF_TXT[t.c.lv]} ${cfHTML(t.c)}`);
  if (t.opp !== null && t.opp !== undefined && ok(t.rv)) li.push(`<b>상대 수준 보정</b> 실제 ${esc(fmt(t.rv))} → 보정 ${esc(fmt(t.opp))}${t.opp > t.rv + 0.005 ? ' · 강한 상대를 자주 만나 보정 후 더 높아요' : t.opp < t.rv - 0.005 ? ' · 약한 상대를 자주 만나 보정 후 낮아져요' : ''}`);
  if (t.K && ok(t.pa) && ok(t.pm) && t.c) { const w = t.c.n / (t.c.n + t.K); li.push(`<b>판수 보정</b> 내 값 비중 ${r0(w * 100)}%(가상 평균 ${t.K}판을 더해 계산) · 등급용 값 ${esc(String(t.pf(t.pm)))} → <em>${esc(String(t.pf(t.pa)))}</em>${w < 0.7 ? ' · 판이 쌓이면 실제 값에 가까워져요' : ''}`); }
  if (t.tr) { const up = t.tr.d > 0, good = t.worse ? !up : up; li.push(`<b>최근 10판</b> ${Math.abs(t.tr.rel) < (t.small || 0.04) ? '그 전과 비슷해요' : `그 전보다 <span class="${good ? 'good' : 'bad'}">${up ? '▲' : '▼'} ${esc(String(t.tr.txt))}</span> ${good ? '좋아졌어요' : '나빠졌어요'}`}`); }
  const vo = t.vo ? `<div class="rp-vo">${voHTML(vsOpp(t.vo.st, t.vo.id, t.vo.ln))}</div>` : '';
  return `<div class="rp rp-pop g-${t.g || 'na'}"><header class="rp-poph"><b class="rp-gl">${t.g || '—'}</b><div><small class="mono">${esc(t.grp || '')}</small><h3>${esc(t.label)}</h3></div><button class="btn ghost xs" data-a="close" aria-label="닫기">${ic('x')}</button></header>
    ${t.how ? `<p class="rp-pophow">${esc(t.how)}</p>` : ''}
    <div class="rp-popkv">${kv.map(([k, v]) => `<span><small>${k}</small><b class="mono">${esc(String(v))}</b></span>`).join('')}</div>
    <div class="rp-popd">${distHTML(t.dist, t.me, t.lower, t.cmp?.me)}<small>점 = 리그 선수(판수 보정값) · 금색 = 나${t.cmp ? ` · 파랑 = ${esc(t.cmp.name)}` : ''} · 세로선 = 중간값 · 오른쪽일수록 좋음</small></div>
    ${li.length ? `<ul class="rp-popl">${li.map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}${vo}</div>`;
}
act('meCmpPick', () => { const id = myId(); modal(`${mh('누구와 비교할까요?')}<p class="mut sm">고른 선수의 등급·분포 위치·레이더가 내 것 위에 겹쳐 보여요. 아무것도 저장되지 않아요.</p>${picker(CMPF === id ? CMP : '').replaceAll('data-a="meSet"', 'data-a="meCmp"')}`, 'me-sheet'); });
act('meCmp', (d) => { CMPF = myId(); CMP = d.id === CMPF ? '' : d.id; closeModal(); refresh(); });
act('meCmpOff', () => { CMP = ''; refresh(); });
act('meGr', (d) => { const t = GT[d.k ? GTK[d.k] ?? -1 : +d.i]; if (t) modal(popHTML(t), 'rp-pops'); });
document.addEventListener('keydown', (e) => { const el = (e.key === 'Enter' || e.key === ' ') && e.target.closest?.('[data-a="meGr"]'); if (el) { e.preventDefault(); el.click(); } });
act('meLT', (d) => { LT = d.l; const el = document.querySelector('.rp-lane-box'); if (!el) return refresh(); const id = myId(), st = curSt(); el.innerHTML = laneTabs(st, st.P[id] || S.st.P[id], id); el.querySelectorAll('.rv').forEach((e) => e.classList.add('in')); });
// 2026-12-16 기간 '최근 20판': 이 선수의 최근 20판이 시작된 때부터 리그 전체 경기로 다시 계산(MMR은 그 직전 값에서 이어서, 시즌 계산과 같은 방식).
// 비교 대상(리그 백분위)도 같은 기간이라 '요즘 폼'끼리 비교된다. 20판 이하면 통산과 같음
const R20 = 20, RC = new Map();
function recentInfo(id) {
  const G = S.st.matches.filter((m) => m.blue.includes(id) || m.red.includes(id));
  if (G.length <= R20) return null;
  const since = G[G.length - R20].at, key = since;
  if (RC.get('st') !== S.st) { RC.clear(); RC.set('st', S.st); }
  if (!RC.has(key)) {
    const ms = col('matches').filter((m) => !m.deleted && m.winner && m.at >= since), mmr0 = {};
    for (const p of S.st.list) { let v = p.mmrInit; for (const h of p.hist) { if (h.at >= since) break; v = h.mmr; } mmr0[p.id] = v; }
    RC.set(key, { since, n: ms.length, st: compute(col('players'), ms, settings(), { mmr0 }) });
  }
  return RC.get(key);
}
const curSt = () => (MODE === 'sz' && S.st.matches.length ? szStats(szCur()).st : MODE === 'r20' ? recentInfo(myId())?.st || S.st : S.st);
const modeName = () => (MODE === 'sz' ? szName(szCur()) : MODE === 'r20' ? `최근 ${R20}판` : '통산');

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
  render(pid, sub, other) {
    ARG = pid && S.st.P[pid] ? pid : '';
    if (sub === 'vs') { VSB = other || ''; if (VSH !== location.hash) { VSH = location.hash; TAB = 'vs'; } } else VSH = '';
    if (!S.st.list.length) return `<h1>${ic('user')}내 페이지</h1><div class="panel empty">등록된 선수가 없어요.</div>`;
    const id = myId();
    if (!id) return `<div class="me-hello"><h1>${ic('user')}내 페이지</h1><p>누구신가요? 이름을 한 번 고르면 이 기기에서 기억해요.<br><small>다른 사람의 페이지도 언제든 바꿔 볼 수 있어요. 아무것도 저장되지 않아요.</small></p>${picker('')}</div>`;
    const szk = szCur(), st = curSt(), base = S.st.P[id], s = st.P[id] || base;
    const d = derived(st), r = d.rank[id], An = analyze(st, id), G = An.M.G, A = An.A, sig = cardChamp(base);
    const l = s.g - s.w, last = G[G.length - 1];
    const streakTxt = s.cur >= 2 ? `${s.cur}연승` : s.cur <= -2 ? `${-s.cur}연패` : last ? (last.win ? '직전 승' : '직전 패') : '—';
    const btns = `${loginPid() && id !== loginPid() ? `<button class="btn ghost xs me-sw me-back" data-a="meSet" data-id="${loginPid()}" aria-label="내 페이지로">${ic('user')}<span>나로</span></button>` : ''}${loginPid() && id === loginPid() ? `<button class="btn ghost xs me-sw me-pin" data-a="myPinChange" aria-label="PIN 바꾸기">${ic('lock')}<span>PIN</span></button>` : ''}<button class="btn ghost xs me-sw" data-a="meSwitch" aria-label="선수 바꾸기">${ic('swap')}<span>선수 바꾸기</span></button>${!loginPid() || id === loginPid() ? `<button class="btn ghost xs me-sw me-deco" data-a="decoOpen" data-id="${id}" aria-label="카드 꾸미기" title="가챠에서 뽑은 챔피언·스킨으로 꾸미기 (본인 PIN)">${ic('star')}<span>꾸미기</span></button>` : ''}<button class="btn ghost xs me-sw me-adm" data-a="cardEdit" data-id="${id}" aria-label="카드 수정(관리자)" title="카드 수정 (관리자 PIN 필요)">${ic('edit')}</button>`;
    const modeTabs = S.st.matches.length ? `<div class="rp-mode" role="tablist" aria-label="분석 기간"><button class="${MODE ? '' : 'on'}" data-a="meMode" data-m="">통산</button><button class="${MODE === 'sz' ? 'on' : ''}" data-a="meMode" data-m="sz">${esc(szName(szk).split(' · ')[0])}</button><button class="${MODE === 'r20' ? 'on' : ''}" data-a="meMode" data-m="r20" title="${(() => { const ri = recentInfo(id); return ri ? `${new Date(ri.since).getMonth() + 1}/${new Date(ri.since).getDate()}부터(이 선수의 최근 ${R20}판) 리그 전체 ${ri.n}경기로 다시 계산 — 리그 비교도 같은 기간` : `아직 ${R20}판 이하라 통산과 같아요`; })()}">최근 ${R20}판</button></div>` : '';
    const hasPf = A && A.n >= 1, rs = perf(st).byPid[id] || [];
    const rv = An.review;
    return `<div class="rp" style="--tc:${LANE_COLOR[base.mainLane]}">
    <section class="rp-cover" style="--img:url('${artUrl(sig)}');--glow:${(0.35 + 0.65 * Math.min(1, Math.max(0, s.rg ? (s.wr - 38) / 26 : 0.3))).toFixed(2)}">
      <i class="rp-art" aria-hidden="true"></i><i class="rp-rays" aria-hidden="true"></i><i class="rp-veil" aria-hidden="true"></i><i class="rp-scan" aria-hidden="true"></i><span class="rp-dust" aria-hidden="true">${'<i></i>'.repeat(10)}</span>
      <span class="rp-motes" aria-hidden="true">${Array.from({ length: 16 }, (_, i) => `<i style="--x:${(i * 37 + 11) % 100}%;--t:${(7 + ((i * 5) % 7)).toFixed(1)}s;--dl:${((i * 1.7) % 9).toFixed(1)}s;--z:${(0.6 + ((i * 3) % 5) * 0.2).toFixed(1)}"></i>`).join('')}</span>
      <div class="rp-top"><span class="rp-tag mono"><i class="rp-live"></i>SCOUTING REPORT${r ? ` · NO.${String(r).padStart(2, '0')}` : ''}</span><span class="rp-conf mono">CONFIDENTIAL</span><span class="grow"></span>${modeTabs}<div class="rp-btns">${btns}</div></div>
      <div class="rp-id">
        <span class="rp-lane">${LANE_ICON[base.mainLane]}</span>
        <div class="me-nm"><small class="mono">${LANE_NAME[base.mainLane]} · 주라인${sig ? ` · 시그니처 ${esc(sig)}` : ''}</small><h1>${gname(base.id, base.name)}</h1>
          <p class="rp-arch"><span>${esc(An.arch)}</span>${szBadges(id)}</p>
          ${An.tags.length ? `<div class="rp-tags">${An.tags.slice(0, 7).map((t, i) => `<span style="--i:${i}">${esc(t)}</span>`).join('')}</div>` : ''}</div>
      </div>
      <div class="rp-stats">
        <div><small>랭킹</small>${r ? `<b class="mono"><span data-count="${r}">${r}</span><i>위</i></b><span class="mono">/ ${d.n}명 ${rankPill(id, d)}</span>` : '<b class="me-na">—</b><span>1판부터</span>'}</div>
        <div><small>OVR</small><b class="mono" data-count="${s.ovr}">${s.ovr}</b><span>라인 점수 + MMR</span></div>
        <div><small>MMR</small><b class="mono" data-count="${Math.round(s.mmr)}">${Math.round(s.mmr).toLocaleString()}</b><span>${last ? `지난 판 <b class="${last.dm >= 0 ? 'good' : 'bad'}">${sgn(last.dm, 1)}</b>` : '시작 값'}</span></div>
        <div><small>승률</small><b class="mono ${tone(s.rg ? s.wr : null)}">${s.rg ? `<span data-count="${s.wr}">${s.wr}</span><i>%</i>` : '—'}</b><span title="${wiTip(s.w, s.g)}">${s.g}판 ${s.w}승 ${l}패${s.g ? ` <em class="rp-pm mono">±${wilson(s.w, s.g).pm}</em>` : ''}</span></div>
        <div><small>평균 인분</small><b class="mono ${hasPf && A.inb >= 1.1 ? 'good' : hasPf && A.inb <= 0.9 ? 'bad' : ''}">${hasPf ? A.inb.toFixed(2) : '—'}</b><span>${hasPf ? `MVP ${A.mvp} · ACE ${A.ace}` : '리플레이 필요'}</span></div>
        <div><small>흐름</small><b class="mono ${s.cur >= 2 ? 'good' : s.cur <= -2 ? 'bad' : ''}">${streakTxt}</b><span>최다 ${s.maxStreak}연승</span></div>
      </div>
      ${acctHTML(base)}
    </section>
    ${MODE === 'sz' && !s.g ? `<div class="panel empty">${esc(szName(szk))}에는 아직 출전 기록이 없어요. '통산'으로 보면 전체 기록을 분석해요.</div>` : `
    ${tabBar()}
    <div class="rp-pane" data-t="grade"${TAB === 'grade' ? '' : ' hidden'}>
    ${chap('01', 'GRADE BREAKDOWN', '세부 등급', gradeBoard(st, id, An, s))}
    </div>
    <div class="rp-pane" data-t="ana"${TAB === 'ana' ? '' : ' hidden'}>
    ${chap('02', 'EXECUTIVE SUMMARY', '요약', `<div class="rp-sum">
      ${card('verdict', 'mega', '분석관 총평', `<p class="rp-say">${esc(An.sum)}</p>${An.lanes?.length ? `<div class="rp-vl">${An.lanes.map((x) => `<div class="rp-vli" style="--lc:${LANE_COLOR[x.l]}"><header><span class="rp-vlic">${LANE_ICON[x.l]}</span><b>${LANE_NAME[x.l]}</b><small class="mono">${x.g}판 ${x.w}승 · <span class="${tone(x.wr)}">${x.wr}%</span></small>${x.grade ? `<i class="rp-lgr g-${x.grade}" title="라인 등급">${x.grade}</i>` : ''}</header><p>${esc(x.text)}</p></div>`).join('')}</div>` : ''}<p class="rp-meta mono">${esc(modeName())} · ${An.M.n}판 · 리플레이 ${A ? A.n : 0}판 · 비교 대상 ${An.L.n}명</p>`)}
      ${card('radar', 'star', hasPf && A.n >= 3 ? '플레이 지표 레이더' : '능력치 레이더', radar(...radArgs(st, id, An, hasPf && A.n >= 3)), '<small class="mut">리그 백분위</small>')}
      ${rv ? card('review wide', 'cal', `지난 내전 리뷰 <small class="mono">${fmtDay(rv.day)}</small>`, `<p class="rp-say">${esc(rv.text)}</p><div class="rp-rvg">${rv.D.map((g) => `<button class="rp-rvm ${g.win ? 'w' : 'l'}" data-a="matchDetail" data-id="${g.m.id}" title="${g.win ? '승' : '패'}${g.champ ? ' · ' + esc(g.champ) : ''}${g.pf ? ` · ${g.pf.inb.toFixed(2)}인분` : ''}">${g.champ ? champIcon(g.champ) : LANE_ICON[g.lane]}<b>${g.win ? 'W' : 'L'}</b>${g.pf?.mvp ? '<em>MVP</em>' : g.pf?.ace ? '<em class="a">ACE</em>' : ''}</button>`).join('')}</div>`) : ''}
    </div>`)}
    <div class="rp-sw">
      ${chap('03', 'STRENGTHS', '강점', swHTML(An, 's'), 'pos')}
      ${chap('04', 'WEAKNESSES', '약점', swHTML(An, 'w'), 'neg')}
    </div>
    ${chap('05', 'ACTION PLAN', '개선 과제 · 다음 목표', fixHTML(An, goals(st, id, An)))}
    ${chap('06', 'PLAY ANALYSIS', '플레이 분석', hasPf ? `<div class="rp-data">
      ${card('inb wide', 'rank', 'N인분 추이', inbChart(rs))}
      ${card('wf wide', 'target', '승리 공식 · 이길 때 vs 질 때', winHTML(winGap(st, id)))}
      ${card('sty wide', 'players', '플레이스타일 지문 <small class="mono">STYLE</small>', styleCard(st, id, rs))}
      ${card('dst wide', 'scale', '퍼포먼스 분포 · 기복 <small class="mono">CONSISTENCY</small>', distCard(st, id, rs))}
    </div>` : '<p class="rp-empty">리플레이가 올라간 경기가 아직 없어요. 리플레이 탭에서 .rofl 파일을 올리면 N인분·라인전·시야 같은 플레이 지표가 채워져요.</p>')}
    </div>
    <div class="rp-pane" data-t="lane"${TAB === 'lane' ? '' : ' hidden'}>
    ${chap('07', 'LANE BREAKDOWN', '라인 분석', `<div class="rp-card rv rp-lane-box">${laneTabs(st, s, id)}</div>`)}
    </div>
    <div class="rp-pane" data-t="champ"${TAB === 'champ' ? '' : ' hidden'}>
    ${chap('08', 'CHAMPION REPORT', '챔피언 리포트', champTab(st, id) + buildCard(st, id))}
    </div>
    <div class="rp-pane" data-t="log"${TAB === 'log' ? '' : ' hidden'}>
    ${chap('09', 'DATA APPENDIX', '데이터 부록', `<div class="rp-data">
      ${card('mmr wide', 'rank', 'MMR 추이', mmrChart(s, G), G.length ? '<a class="lnk sm" href="#/matches">전체 기록</a>' : '')}
      ${card('recent wide', 'matches', '전적', recentHTML(G, id))}
    </div>`)}
    </div>
    <div class="rp-pane" data-t="vs"${TAB === 'vs' ? '' : ' hidden'}>
    ${chap('10', 'HEAD TO HEAD', '선수 비교', `<p class="rp-foot rp-vsn">통산 기록 기준 · 오른쪽 이름을 바꿔 다른 선수와 비교 · 가운데 버튼으로 좌우 바꾸기</p><div class="rp-vs">${vsView(id, VSB)}</div>`)}
    </div>`}
    <p class="hint rp-hint">이 리포트는 내전 기록만으로 자동 작성돼요(저장하지 않고 볼 때마다 다시 계산, 문장은 내전이 끝날 때마다 새로 골라요). N인분 = 팀 안 비중(킬 관여·딜·골드·탱킹·시야·CC·오브젝트·생존)의 가중합 × 5, 팀 합계 5인분. 리그 비교는 5판 이상 뛴 선수 기준 백분위, 라인 지표는 같은 라인끼리 비교해요. <a class="lnk" href="#/players">선수 카드 목록</a></p>
    </div>`;
  },
  after(entering) {
    const main = document.getElementById('main');
    const rp = main.querySelector('.rp'); if (!rp) return;
    rp.classList.toggle('now', !entering); rp.classList.toggle('still', calm()); // now: 다시 그릴 때는 등장 효과 없이 바로 · still: 가벼운 모드·동작 줄이기면 움직임 모두 끔
    if (entering) countUp(rp.querySelector('.rp-cover'));
    reveal(main, entering);
    spot(); chartHover();
  },
});

act('meMode', (d) => { MODE = d.m || ''; refresh(); });
act('meSet', (d) => { if (ARG) { closeModal(); return go(loginPid() && d.id === loginPid() ? '#/me' : '#/me/' + d.id); } if (loginPid()) VIEW = d.id === loginPid() ? '' : d.id; else try { localStorage.setItem(meKey(), d.id); } catch {} closeModal(); window.scrollTo(0, 0); refresh(); });
act('meSwitch', () => { const lp = loginPid(), nm = lp && esc(S.st.P[lp]?.name || ''); modal(`${mh('누구의 페이지를 볼까요?')}<p class="mut sm">${lp ? `다른 사람을 봐도 내 페이지를 다시 열면 <b>${nm}</b>님이 먼저 보여요.` : '고른 사람은 이 기기에서 기억해요.'}</p>${picker(myId())}${lp ? `<p class="me-out"><span class="mut sm">${nm}님으로 로그인 중</span><span class="row" style="margin:0"><button class="btn ghost xs" data-a="myPinChange">PIN 바꾸기</button><button class="btn ghost xs" data-a="logout">로그아웃</button></span></p>` : ''}`, 'me-sheet'); });

// 관리자 카드 수정(선수 상세 화면에서 옮김, 2026-12-16): 챔피언(전체 중) → 그 챔피언의 스킨을 골라 players/{id}.champ·skin 에 저장(모든 화면에 반영)
act('cardEdit', (d) => needAdmin(() => {
  const s = S.st.P[d.id]; if (!s) return;
  pickChamp({ title: `${s.name} · 카드 챔피언 고르기 (관리자)`, current: baseChamp(sigChamp(s)), note: '관리자는 보유 여부와 상관없이 정할 수 있어요. 선수가 나중에 가챠 보관함에서 다시 적용하면 그걸로 바뀌어요. 비우기 = 원래대로', onPick: (name) => {
    if (!name) return saveCard(d.id, '', 0, '');
    skinModal(s, name, 0);
  } });
}));
function skinModal(s, name, tries) {
  const c = S.champBy[name]; if (!c) return;
  const list = skinList(name);
  if (!list) { // 스킨 목록을 받는 중이면 잠시 기다렸다 다시 연다
    if (tries === 0) modal(`${mh(`${esc(s.name)} · ${esc(name)} 스킨 선택`)}<p class="mut">스킨 목록을 불러오는 중…</p>`, 'tall');
    if (tries < 20) return setTimeout(() => skinModal(s, name, tries + 1), 250);
    return modal(`${mh(`${esc(s.name)} · ${esc(name)} 스킨 선택`)}<p class="mut sm">스킨 목록을 불러오지 못했어요(인터넷 연결 확인). 기본 스킨으로는 지금 바로 정할 수 있어요.</p>
      <button class="btn pri" data-a="cardSkin" data-id="${s.id}" data-n="0" data-c="${esc(name)}" data-nm="기본">${esc(name)} 기본 스킨으로 정하기</button>`);
  }
  const url = (n) => `https://ddragon.leagueoflegends.com/cdn/img/champion/tiles/${c.id === 'Fiddlesticks' ? 'FiddleSticks' : c.id}_${n}.jpg`;
  const cur = s.p.champ === name ? +s.p.skin?.num || 0 : -1;
  modal(`${mh(`${esc(s.name)} · ${esc(name)} 스킨 선택`)}
    <p class="mut sm">고른 챔피언·스킨이 선수 카드·랭킹·홈 등 이 선수가 나오는 모든 화면에 보여요. <b>선수가 나중에 가챠 보관함에서 다른 챔피언·스킨을 적용하면 그걸로 바뀌어요.</b></p>
    <div class="skgrid">${[[0, '기본'], ...list].map(([n, nm]) => `<button class="skp ${n === cur ? 'on' : ''}" data-a="cardSkin" data-id="${s.id}" data-n="${n}" data-c="${esc(name)}" data-nm="${esc(nm)}"><img src="${url(n)}" alt=""><span>${esc(nm)}</span></button>`).join('')}</div>`, 'tall').querySelectorAll('.skp img').forEach((im) => {
    const b = im.closest('.skp'), drop = () => { b.remove(); skinBad(name, +b.dataset.n); }; // 일러스트가 없는 스킨은 빼고 기록
    if (+b.dataset.n) { im.onerror = drop; if (im.complete && !im.naturalWidth) drop(); }
  });
}
async function saveCard(id, champ, num, nm) {
  if (!isAdmin()) return toast('관리자만 바꿀 수 있어요');
  try { await S.store.patch('players', id, { champ, skin: { champ, num: +num || 0, name: +num ? nm : '', art: '' } }); closeModal(); toast(champ ? '선수 카드를 바꿨어요' : '선수 카드를 기본으로 되돌렸어요'); refresh(); }
  catch (e) { toast('저장 실패: ' + (e.code || e.message)); }
}
act('cardSkin', (d) => saveCard(d.id, d.c, d.n, d.nm));
