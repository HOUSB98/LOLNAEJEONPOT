// 영역전 무림 지도(2026-11-30): 삼국지 지도처럼 정파(서쪽)·마교(동쪽)가 함께 쓰는 큰 지도 한 장. 지역 24곳, 지역마다 성.
// 저장하는 것은 없다. 정마대전(경기 기록) 순서대로 처음부터 다시 따져 지금 주인을 정한다(요새만 meta/guild fx.forts에 { r: 지역, at: 세운 때 }).
// 규칙: 처음엔 정파 본산 땅 3곳(서쪽)·마교 3곳(동쪽), 나머지 18곳은 중립.
//  · 정마대전에서 이기면 우리 땅과 맞닿은 중립 땅 하나를 차지(본산에서 가까운 곳부터)
//  · 맞닿은 중립 땅이 없으면 상대의 맞닿은 땅 하나를 빼앗는다. 본산(화산·천마신교)과 요새를 세운 땅은 빼앗기지 않는다
//  · 그래도 없으면 남은 중립 땅 중 가장 가까운 곳, 그것도 없으면 지도는 그대로(기록만)
// 지역 모양: 정해진 점(성 자리)들로 나눈 보로노이 칸을 해안선 안쪽만 보이게 그린다(지도는 언제나 같은 모양)
import { GK, guildMeta } from './core.js';

export const MW = 1536, MH = 1024; // 지도 그림(img/gmap.webp)과 같은 크기 좌표
// [id, 이름, 한자, x, y, 처음 주인('j'|'m'|'')]. 본산 = r2(화산, 2026-11-30부터 · 전: r0 소림)·r3(천마신교·동쪽 보라 성). 자리는 그림 속 성·사원·지형에 맞춤
export const REGIONS = [
  ['r0', '소림', '少林', 280, 250, 'j'], ['r1', '무당', '武當', 130, 390, 'j'], ['r2', '화산', '華山', 240, 560, 'j'],
  ['r3', '천마신교', '天魔', 1210, 300, 'm'], ['r4', '혈교', '血敎', 1370, 220, 'm'], ['r5', '마령곡', '魔靈', 1300, 470, 'm'],
  ['r6', '개방', '丐幇', 470, 170, ''], ['r7', '곤륜', '崑崙', 110, 170, ''], ['r8', '점창', '點蒼', 110, 660, ''], ['r9', '아미', '峨嵋', 420, 680, ''],
  ['r10', '남궁세가', '南宮', 400, 520, ''], ['r11', '낙양', '洛陽', 745, 365, ''], ['r12', '개봉', '開封', 1116, 525, ''], ['r13', '장강', '長江', 640, 640, ''],
  ['r14', '팽가', '彭家', 940, 175, ''], ['r15', '당가', '唐家', 560, 840, ''], ['r16', '제갈세가', '諸葛', 1030, 370, ''], ['r17', '무한', '武漢', 880, 560, ''],
  ['r18', '북해빙궁', '北海', 1110, 130, ''], ['r19', '남만', '南蠻', 1190, 720, ''], ['r20', '태산', '泰山', 1440, 380, ''], ['r21', '해남', '海南', 1390, 640, ''],
  ['r22', '모용세가', '慕容', 650, 180, ''], ['r23', '형산', '衡山', 990, 740, ''],
];
// 땅(구름·하늘 빼고)의 대략 테두리: 영역 색은 이 안에만 칠한다
const LAND = [[30, 300], [60, 200], [130, 130], [260, 90], [420, 110], [560, 120], [700, 110], [860, 110], [1000, 60], [1130, 40], [1260, 90], [1380, 140], [1470, 200], [1500, 320], [1480, 420], [1500, 520], [1480, 640], [1440, 720], [1380, 800], [1300, 860], [1200, 880], [1100, 930], [980, 960], [880, 980], [760, 960], [640, 930], [520, 900], [400, 860], [300, 820], [200, 800], [100, 760], [30, 700], [10, 600], [30, 480], [20, 380]];
export const CAPS = { j: 'r2', m: 'r3' }; // 정파 본산: 화산(2026-11-30, 전: 소림)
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
  const coast = LAND;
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

// ---------- 그리기(SVG): 지도 그림 위에 영역 색(반투명·번진 붓 느낌)·문파 경계·깃발·이름 ----------
const pts = (poly) => poly.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
// 성: 정파·마교 땅은 문파 성 그림(img/castle-j·m.webp, 본산은 크게), 중립 땅은 작은 깃발
const flag = (x, y, cls, big) => `<g class="gm-flag ${cls}" transform="translate(${x} ${y})${big ? ' scale(1.45)' : ''}"><path class="gm-pole" d="M0 0v-34"/><path class="gm-cloth" d="M0-34h20l-6 7 6 7H0z"/><circle class="gm-base" r="4"/></g>`;
export function mapSVG(sim, { fortsBy = {}, last = -1, small = false } = {}) {
  const G = geo(), own = sim.owner;
  const cls = (i) => (own[i] === 'j' ? 'o-j' : own[i] === 'm' ? 'o-m' : 'o-n');
  const caps = Object.values(CAPS);
  const front = G.edges.filter(([i, j]) => own[i] && own[j] && own[i] !== own[j]).map(([, , p, q]) => `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('');
  const rim = G.edges.filter(([i, j]) => own[i] !== own[j] && (!own[i] || !own[j])).map(([, , p, q]) => `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('');
  const inner = G.edges.filter(([i, j]) => own[i] === own[j]).map(([, , p, q]) => `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('');
  const fortSet = new Set(GK.flatMap((g) => (fortsBy[g] || []).filter((r) => own[RI[r]] === g).map((r) => RI[r])));
  return `<svg class="gm-map" viewBox="0 0 ${MW} ${MH}" role="img" aria-label="무림 영역 지도: 정파 ${sim.count.j}곳, 마교 ${sim.count.m}곳, 중립 ${sim.count.n}곳">
    <defs><clipPath id="gm-land"><polygon points="${pts(G.coast)}"/></clipPath><filter id="gm-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="16"/></filter>
      <radialGradient id="gm-vig" cx="50%" cy="50%" r="72%"><stop offset="62%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".5"/></radialGradient></defs>
    <image href="img/${small ? 'gmap-m' : 'gmap'}.webp" width="${MW}" height="${MH}" preserveAspectRatio="xMidYMid slice"/>
    <g clip-path="url(#gm-land)"><g class="gm-tint" filter="url(#gm-soft)">${G.cells.map((c, i) => (own[i] ? `<polygon class="gm-r ${cls(i)}" points="${pts(c)}"/>` : '')).join('')}</g>
      <path class="gm-in" d="${inner}"/><path class="gm-rim" d="${rim}"/><path class="gm-front" d="${front}"/><path class="gm-front2" d="${front}"/>
      ${last >= 0 ? `<polygon class="gm-last" points="${pts(G.cells[last])}"/>` : ''}
      ${G.cells.map((c, i) => `<polygon class="gm-hit" points="${pts(c)}"><title>${REGIONS[i][1]}(${REGIONS[i][2]}) · ${own[i] === 'j' ? '정파' : own[i] === 'm' ? '마교' : '중립'}${fortSet.has(i) ? ' · 요새' : ''}${caps.includes(REGIONS[i][0]) ? ' · 본산' : ''}</title></polygon>`).join('')}</g>
    <rect width="${MW}" height="${MH}" fill="url(#gm-vig)" pointer-events="none"/>
    ${REGIONS.map((r, i) => { const cap = caps.includes(r[0]), x = r[3], y = r[4]; return `<g class="gm-site ${cls(i)}${i === last ? ' last' : ''}${cap ? ' cap' : ''}" pointer-events="none">${own[i] ? (() => { const w = cap ? 150 : 84; return `<image class="gm-cs" href="img/castle-${own[i]}.webp" x="${x - w / 2}" y="${y - w * 0.86}" width="${w}" height="${w}"/>`; })() : flag(x, y, cls(i), false)}${fortSet.has(i) ? `<path class="gm-wall" transform="translate(${x} ${y + 10})" d="M-20 0h40M-20 0v-7h5v4h5v-4h5v4h5v-4h5v4h5v-4h5v7"/>` : ''}<g class="gm-lb" transform="translate(${x} ${y + (fortSet.has(i) ? 34 : 24)})"><rect x="${-(r[1].length * 9 + 12)}" y="-13" width="${r[1].length * 18 + 24}" height="26" rx="13"/><text y="6">${r[1]}</text></g>${cap ? `<text class="gm-hj" x="${x}" y="${y - 58}">${r[2]}</text>` : ''}</g>`; }).join('')}
  </svg>`;
}
export const regionName = (i) => (i >= 0 ? REGIONS[i][1] : '');
export const regionId = (i) => REGIONS[i]?.[0];
export const regionIdx = (id) => RI[id];
