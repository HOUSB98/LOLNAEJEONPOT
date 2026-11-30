// 영역전 무림 지도(2026-11-30): 삼국지 지도처럼 정파(서쪽)·마교(동쪽)가 함께 쓰는 큰 지도 한 장. 지역 24곳, 지역마다 성.
// 저장하는 것은 없다. 정마대전(경기 기록) 순서대로 처음부터 다시 따져 지금 주인을 정한다(요새만 meta/guild fx.forts에 { r: 지역, at: 세운 때 }).
// 규칙: 처음엔 정파 본산 땅 3곳(서쪽)·마교 3곳(동쪽), 나머지 18곳은 중립.
//  · 정마대전에서 이기면 우리 땅과 맞닿은 중립 땅 하나를 차지(본산에서 가까운 곳부터)
//  · 맞닿은 중립 땅이 없으면 상대의 맞닿은 땅 하나를 빼앗는다. 본산(소림·천마신교)과 요새를 세운 땅은 빼앗기지 않는다
//  · 그래도 없으면 남은 중립 땅 중 가장 가까운 곳, 그것도 없으면 지도는 그대로(기록만)
// 지역 모양: 정해진 점(성 자리)들로 나눈 보로노이 칸을 해안선 안쪽만 보이게 그린다(지도는 언제나 같은 모양)
import { GK, guildMeta } from './core.js';

export const MW = 1000, MH = 640;
// [id, 이름, 한자, x, y, 처음 주인('j'|'m'|'')]. 본산 = r0(소림)·r3(천마신교)
export const REGIONS = [
  ['r0', '소림', '少林', 150, 330, 'j'], ['r1', '무당', '武當', 235, 205, 'j'], ['r2', '화산', '華山', 225, 465, 'j'],
  ['r3', '천마신교', '天魔', 852, 322, 'm'], ['r4', '혈교', '血敎', 772, 200, 'm'], ['r5', '마령곡', '魔靈', 782, 468, 'm'],
  ['r6', '개방', '丐幇', 335, 115, ''], ['r7', '곤륜', '崑崙', 92, 160, ''], ['r8', '점창', '點蒼', 100, 515, ''], ['r9', '아미', '峨嵋', 335, 565, ''],
  ['r10', '남궁세가', '南宮', 345, 330, ''], ['r11', '낙양', '洛陽', 455, 215, ''], ['r12', '개봉', '開封', 505, 345, ''], ['r13', '장강', '長江', 455, 470, ''],
  ['r14', '팽가', '彭家', 575, 110, ''], ['r15', '당가', '唐家', 585, 565, ''], ['r16', '제갈세가', '諸葛', 625, 245, ''], ['r17', '무한', '武漢', 655, 405, ''],
  ['r18', '북해빙궁', '北海', 735, 85, ''], ['r19', '남만', '南蠻', 715, 585, ''], ['r20', '태산', '泰山', 905, 150, ''], ['r21', '해남', '海南', 905, 520, ''],
  ['r22', '모용세가', '慕容', 440, 70, ''], ['r23', '형산', '衡山', 560, 470, ''],
];
export const CAPS = { j: 'r0', m: 'r3' };
const RI = Object.fromEntries(REGIONS.map((r, i) => [r[0], i]));

// ---------- 지도 모양(한 번만 계산) ----------
let GEO = null;
function clip(poly, a, b, c) { // a·x + b·y <= c 쪽만 남김(서덜랜드-호지먼)
  const out = [], f = (p) => a * p[0] + b * p[1] - c;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], fp = f(p), fq = f(q);
    if (fp <= 0) out.push(p);
    if ((fp <= 0) !== (fq <= 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}
export function geo() {
  if (GEO) return GEO;
  const box = [[6, 6], [MW - 6, 6], [MW - 6, MH - 6], [6, MH - 6]];
  const cells = REGIONS.map((r, i) => { let poly = box; const [x, y] = [r[3], r[4]]; REGIONS.forEach((o, j) => { if (j === i) return; const dx = o[3] - x, dy = o[4] - y; poly = clip(poly, dx, dy, (dx * (x + o[3])) / 2 + (dy * (y + o[4])) / 2); }); return poly; });
  const near = (p, q) => Math.abs(p[0] - q[0]) < 0.6 && Math.abs(p[1] - q[1]) < 0.6;
  const adj = REGIONS.map(() => new Set()), edges = [];
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
    const sh = cells[i].filter((p) => cells[j].some((q) => near(p, q)));
    if (sh.length >= 2) { adj[i].add(j); adj[j].add(i); edges.push([i, j, sh[0], sh[sh.length - 1]]); }
  }
  // 해안선: 가운데를 감싸는 둥근 사각형 + 정해진 굴곡(바다·섬 느낌)
  const coast = []; const N = 120;
  for (let k = 0; k < N; k++) {
    const t = (k / N) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 0.42; // 초타원(e 작을수록 네모)
    const w = 1 + 0.035 * Math.sin(t * 5 + 1.3) + 0.025 * Math.sin(t * 11 + 0.4) + 0.015 * Math.sin(t * 23);
    coast.push([500 + 478 * w * Math.sign(c) * Math.abs(c) ** e, 322 + 306 * w * Math.sign(s) * Math.abs(s) ** e]);
  }
  return (GEO = { cells, adj, edges, coast });
}
const dist = (i, j) => Math.hypot(REGIONS[i][3] - REGIONS[j][3], REGIONS[i][4] - REGIONS[j][4]);
const hh = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

// 요새: fx[g].forts = [{ r, at }] (예전 형식인 글자 항목은 무시)
export const fortsOf = (g) => (guildMeta()?.fx?.[g]?.forts || []).filter((f) => f && typeof f === 'object' && RI[f.r] !== undefined);

// ---------- 정마대전 순서대로 다시 따지기 ----------
// wars = [{ m, wg }] 오래된 것부터. 결과: owner[지역 번호] = 'j'|'m'|'', ev = [{ n, at, g, r, from, kind: 'take'|'seize'|'hold', m }]
export function simulate(wars) {
  const G = geo(), owner = REGIONS.map((r) => r[5]), ev = [], capI = { j: RI[CAPS.j], m: RI[CAPS.m] };
  const forts = Object.fromEntries(GK.map((g) => [g, fortsOf(g)]));
  wars.forEach((w, n) => {
    const W = w.wg, L = W === 'j' ? 'm' : 'j', at = w.m.at, mine = owner.map((o, i) => (o === W ? i : -1)).filter((i) => i >= 0);
    const touching = (pred) => { const s = new Set(); for (const i of mine) for (const j of G.adj[i]) if (pred(j)) s.add(j); return [...s]; };
    const best = (list) => list.sort((a, b) => dist(a, capI[W]) + 40 * hh(w.m.id + a) - (dist(b, capI[W]) + 40 * hh(w.m.id + b)))[0];
    const safe = (j) => j !== capI[L] && !forts[L].some((f) => RI[f.r] === j && +f.at <= at);
    let r = best(touching((j) => owner[j] === '')), kind = 'take';
    if (r === undefined) { r = best(touching((j) => owner[j] === L && safe(j))); kind = 'seize'; }
    if (r === undefined) { r = best(owner.map((o, i) => (o === '' ? i : -1)).filter((i) => i >= 0)); kind = 'take'; }
    if (r === undefined) { ev.push({ n: n + 1, at, g: W, r: -1, from: '', kind: 'hold', m: w.m }); return; }
    ev.push({ n: n + 1, at, g: W, r, from: owner[r], kind, m: w.m }); owner[r] = W;
  });
  return { owner, ev, count: { j: owner.filter((o) => o === 'j').length, m: owner.filter((o) => o === 'm').length, n: owner.filter((o) => !o).length } };
}

// ---------- 그리기(SVG) ----------
const pts = (poly) => poly.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
const castle = (x, y, cls, big) => { const s = big ? 1.5 : 1; return `<g class="gm-castle ${cls}" transform="translate(${x} ${y}) scale(${s})"><path d="M-11 6v-11h4v3h3v-3h8v3h3v-3h4v11z"/><path class="gm-gate" d="M-2.5 6v-5a2.5 2.5 0 0 1 5 0v5z"/>${big ? '<path class="gm-flag" d="M0-5v-12l9 3-9 3"/>' : ''}</g>`; };
// 산(먹선 봉우리)·강: 정해진 자리
const MOUNTS = [[120, 245], [180, 400], [290, 170], [395, 410], [520, 160], [610, 330], [690, 160], [820, 400], [880, 245], [380, 500], [640, 520], [260, 560], [760, 545], [470, 120]];
const RIVERS = ['M60 300 C160 260 260 250 360 270 S560 300 640 280 S820 240 950 250', 'M80 450 C200 420 300 430 400 430 S560 440 650 470 S820 520 940 470'];
export function mapSVG(sim, { fortsBy = {}, last = -1 } = {}) {
  const G = geo(), own = sim.owner;
  const cls = (i) => (own[i] === 'j' ? 'o-j' : own[i] === 'm' ? 'o-m' : 'o-n');
  const border = G.edges.filter(([i, j]) => own[i] !== own[j]).map(([i, j, p, q]) => `<line class="gm-bd ${own[i] && own[j] ? 'front' : ''}" x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}"/>`).join('');
  const fortSet = new Set(GK.flatMap((g) => (fortsBy[g] || []).filter((r) => own[RI[r]] === g).map((r) => RI[r])));
  return `<svg class="gm-map" viewBox="0 0 ${MW} ${MH}" role="img" aria-label="무림 영역 지도: 정파 ${sim.count.j}곳, 마교 ${sim.count.m}곳, 중립 ${sim.count.n}곳">
    <defs><clipPath id="gm-land"><polygon points="${pts(G.coast)}"/></clipPath>
      <pattern id="gm-wave" width="44" height="20" patternUnits="userSpaceOnUse"><path d="M0 14q11-9 22 0t22 0" class="gm-wv"/></pattern>
      <linearGradient id="gm-wash" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6dc" stop-opacity=".22"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#2a1a08" stop-opacity=".35"/></linearGradient>
      <radialGradient id="gm-vig" cx="50%" cy="50%" r="70%"><stop offset="60%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".55"/></radialGradient></defs>
    <rect class="gm-sea" width="${MW}" height="${MH}"/><rect width="${MW}" height="${MH}" fill="url(#gm-wave)" opacity=".5"/>
    <polygon class="gm-coast-sh" points="${pts(G.coast)}" transform="translate(5 7)"/>
    <g clip-path="url(#gm-land)">
      ${G.cells.map((c, i) => `<polygon class="gm-r ${cls(i)}${i === last ? ' last' : ''}" points="${pts(c)}"><title>${REGIONS[i][1]}(${REGIONS[i][2]}) · ${own[i] === 'j' ? '정파' : own[i] === 'm' ? '마교' : '중립'}${fortSet.has(i) ? ' · 요새' : ''}${Object.values(CAPS).includes(REGIONS[i][0]) ? ' · 본산' : ''}</title></polygon>`).join('')}
      ${RIVERS.map((d) => `<path class="gm-river" d="${d}"/>`).join('')}
      ${MOUNTS.map(([x, y]) => `<path class="gm-mt" d="M${x - 14} ${y + 6}l9-13 5 6 6-10 9 17"/>`).join('')}
      ${border}
      <rect width="${MW}" height="${MH}" fill="url(#gm-wash)" pointer-events="none"/>
    </g>
    <polygon class="gm-coast" points="${pts(G.coast)}"/>
    ${REGIONS.map((r, i) => { const cap = Object.values(CAPS).includes(r[0]); return `<g class="gm-site ${cls(i)}${i === last ? ' last' : ''}">${castle(r[3], r[4] - 4, cls(i), cap)}${fortSet.has(i) ? `<path class="gm-wall" transform="translate(${r[3]} ${r[4] + 8})" d="M-16 0h32M-16 0v-5h4v3h4v-3h4v3h4v-3h4v3h4v-3h4v5"/>` : ''}<text class="gm-nm" x="${r[3]}" y="${r[4] + 22}">${r[1]}</text>${cap ? `<text class="gm-hj" x="${r[3]}" y="${r[4] - 30}">${r[2]}</text>` : ''}</g>`; }).join('')}
    <rect width="${MW}" height="${MH}" fill="url(#gm-vig)" pointer-events="none"/>
    <g class="gm-rose" transform="translate(${MW - 58} ${MH - 58})"><circle r="22"/><path d="M0-20l4 16-4 4-4-4zM0 20l4-16-4-4-4 4z"/><text y="-26">北</text></g>
  </svg>`;
}
export const regionName = (i) => (i >= 0 ? REGIONS[i][1] : '');
export const regionId = (i) => REGIONS[i]?.[0];
export const regionIdx = (id) => RI[id];
