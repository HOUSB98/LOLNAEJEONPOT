// 라인별 역할 기준(2026-12-22, ORACLE 분석 칸이 쓴다). 고칠 땐 ROLE 표만 고치면 된다.
// 원칙 ① 같은 라인끼리만 비교한다(서폿은 서폿 평균과). 여러 라인을 가는 선수도 '이번에 가는 라인' 기록만 본다
//      ② 지표마다 '꾸준함'(같은 선수에게서 판마다 비슷하게 나오는 정도, 급내상관)을 기록에서 재서, 꾸준하지 않은 지표는 개인 특징으로 쓰지 않고
//         판수가 적으면 그만큼 평균 쪽으로 당긴다(적은 판으로 단정하지 않게). 킬 관여·정글 오브젝트 비중은 꾸준함이 0에 가까워 뺐다(2026-12-22, 100판)
//      ③ 골드를 몰아줄 사람은 원딜 → 미드 → 탑 순서가 기본, 정글은 기록이 뚜렷할 때만, 서폿은 어떤 경우에도 아니다
// 출처: 역할 정의·문장 = 이 사이트의 기준(일반적인 포지션 역할 정리) · 라인별 통계 = LOL.PS(js/roleps.js) · 선수 지표 = 우리 내전 기록
import { LANES } from './core.js';
import { RPS } from './roleps.js';

// 지표: f(그 선수 기록 x, 팀 합 T, 분 m, [킬,데스,어시], 팀 데스) → 값. v2 = 새 리플레이 기록에만 있는 값
const v = (x) => +x || 0;
export const MET = {
  cs: { t: '분당 CS', f: (x, T, m) => v(x.cs) / m, d: 1 },
  gold: { t: '골드 비중', f: (x, T) => v(x.gold) / T.gold, p: 1 },
  dmg: { t: '피해 비중', f: (x, T) => v(x.dmg) / T.dmg, p: 1 },
  tank: { t: '받아낸 피해 비중', f: (x, T) => (v(x.taken) + v(x.mit)) / (T.taken + T.mit), p: 1, v2: 1 },
  tur: { t: '분당 포탑 피해', f: (x, T, m) => v(x.tur) / m, d: 0, v2: 1 },
  cc: { t: '분당 군중 제어', f: (x, T, m) => v(x.cc) / m, d: 1, u: '초', v2: 1 },
  vis: { t: '분당 시야 점수', f: (x, T, m) => v(x.vis) / m, d: 1 },
  cw: { t: '분당 제어 와드', f: (x, T, m) => v(x.cw) / m, d: 2, v2: 1 },
  util: { t: '분당 아군 회복·보호막', f: (x, T, m) => (v(x.healT) + v(x.shT)) / m, d: 0, v2: 1 },
  dth: { t: '데스 비중', f: (x, T, m, k, td) => v(k?.[1]) / td, p: 1 },
};
export const fmt = (k, x) => (MET[k].p ? Math.round(x * 100) + '%' : x.toFixed(MET[k].d) + (MET[k].u || ''));

// gold: 골드 우선순위 · job: 맡는 일 · w: 보는 지표 · ah/ev/be: 라인 점수가 앞설 때/비슷할 때/밀릴 때 · die: 데스가 몰릴 때 · ty: 유형 [이름, 지표(-는 낮을수록), 할 일]
export const ROLE = {
  top: {
    gold: 3, job: '사이드 라인 압박과 앞라인. 혼자 오래 버티는 자리라 라인 상태 관리가 먼저', w: ['cs', 'tur', 'tank'],
    ah: '라인을 길게 밀어 상대 탑을 묶고, 포탑 압박으로 상대 정글을 위로 불러내요', ev: '무리한 솔로 킬보다 라인 상태를 지키고, 상대 탑보다 먼저 합류할 준비를 해요', be: '라인을 포탑 쪽에 붙여 경험치를 지켜요. 킬을 내주지 않는 것이 1순위예요',
    die: '옆 라인을 밀 때는 상대 정글이 보일 때만 깊이 들어가요',
    ty: { side: ['사이드 압박형', ['tur', 'cs'], '중반부터 옆 라인을 밀어 상대를 갈라 놓고, 본대는 그동안 불리한 싸움을 피해요'], front: ['앞라인형', ['tank', 'cc'], '한타에서 먼저 맞아 주며 딜러가 때릴 공간을 만들어요'], dmg: ['딜링형', ['dmg', 'gold'], '옆에서 들어가 상대 딜러를 위협해요. 앞라인은 다른 사람이 맡아야 해요'], base: ['균형형', [], '사이드를 관리하다가 오브젝트 전에 먼저 합류해요'] },
  },
  jg: {
    gold: 4, job: '오브젝트와 초반 개입. 이기는 라인을 더 크게 만들고 상대 정글 동선을 읽는 자리', w: ['cs', 'dmg', 'vis'],
    ah: '상대 정글 캠프를 먼저 빼앗고 첫 오브젝트부터 주도해요', ev: '캠프를 비우지 않으면서, 이길 수 있는 라인에만 짧게 개입해요', be: '정글 맞싸움을 피하고 역갱으로 버텨요. 상대 정글이 보이면 반대편 이득을 챙겨요',
    die: '강타 싸움 전에 먼저 죽으면 오브젝트를 통째로 내줘요. 시야 없는 곳에 먼저 들어가지 않아요',
    ty: { carry: ['캐리형', ['dmg', 'gold'], '성장 시간을 벌어 주면 딜러 몫을 해요. 초반 무리한 갱보다 캠프를 챙겨요'], farm: ['성장형', ['cs'], '캠프 속도가 장점이라, 남는 시간으로 오브젝트 자리를 먼저 잡아요'], eng: ['교전 개시형', ['cc', 'tank'], '앞에서 싸움을 열어요. 아군이 따라올 수 있는 거리에서만 들어가요'], vis: ['시야 운영형', ['vis', 'cw'], '상대 정글 입구 시야로 동선을 먼저 읽고 라인에 알려 줘요'], base: ['균형형', [], '오브젝트가 나오기 전에 가까운 라인부터 밀어 두고 자리를 잡아요'] },
  },
  mid: {
    gold: 2, job: '주도권과 합류, 두 번째 딜러. 양쪽 강가로 가장 먼저 갈 수 있는 자리', w: ['cs', 'dmg', 'vis'],
    ah: '라인을 먼저 밀고 정글과 함께 강가와 옆 라인에 먼저 도착해요', ev: '라인을 비우는 시간을 줄이고, 상대 미드가 사라지면 바로 알려요', be: '멀리서 라인을 정리해요. 로밍을 따라가기보다 포탑과 경험치를 지켜요',
    die: '딜러가 먼저 죽으면 한타 화력이 비어요. 강가 시야 없이 라인을 넘어가지 않아요',
    ty: { dmg: ['딜 캐리형', ['dmg', 'gold'], '한타에서 스킬이 다 들어갈 때까지 살아 있는 것이 승리 조건이에요'], farm: ['성장형', ['cs'], '코어 아이템까지 라인을 비우지 않고, 완성되면 정글과 강가를 장악해요'], vis: ['운영형', ['vis', 'cw'], '강가 시야와 먼저 움직이는 합류로 옆 라인 숫자 싸움을 만들어요'], base: ['균형형', [], '라인을 민 다음에만 움직여 CS 손해 없이 합류해요'] },
  },
  adc: {
    gold: 1, job: '꾸준한 원거리 딜. 아이템이 나올수록 강해져 골드 1순위, 대신 지켜 줄 사람이 필요한 자리', w: ['cs', 'dmg', 'dth'],
    ah: 'CS 차이를 벌려 첫 포탑을 노려요. 이득을 본 뒤엔 혼자 남아 밀지 않아요', ev: '딜 교환보다 CS를 놓치지 않는 것이 먼저예요. 서폿 위치에 맞춰 앞뒤를 정해요', be: '위험한 CS는 포기하고 포탑 가까이에서 받아요. 코어 아이템까지 시간을 벌어요',
    die: '후반엔 원딜 데스 한 번이 경기를 끝낼 수 있어요. 앞라인 뒤에서 가장 가까운 상대부터 때려요',
    ty: { dmg: ['화력형', ['dmg', 'gold'], '한타 내내 때릴 수 있게 앞라인 뒤에서 가까운 상대부터 처리해요'], farm: ['성장형', ['cs'], 'CS 차이로 아이템이 먼저 나와요. 코어가 나온 직후 오브젝트 싸움을 열어요'], safe: ['생존형', ['-dth'], '오래 살아남는 것이 장점이라, 긴 한타와 오브젝트 대치가 유리해요'], base: ['균형형', [], '중반부터 미드 쪽에서 안전하게 골드를 챙기고 팀과 붙어 다녀요'] },
  },
  sup: {
    gold: 5, job: '시야와 싸움 열기, 아군 보호. 골드를 가장 적게 쓰고도 경기를 움직이는 자리', w: ['vis', 'cw', 'util'],
    ah: '라인 주도권으로 강가와 상대 정글 입구에 먼저 시야를 잡아요', ev: '원딜과 같은 타이밍에 앞뒤로 움직이고, 귀환할 때마다 제어 와드를 챙겨요', be: '먼저 싸움을 열기보다 원딜을 지키고, 부시 시야로 갱을 막아요',
    die: '시야를 잡다가 혼자 잘리면 오브젝트 싸움이 시작부터 4대5예요. 정글이나 미드와 함께 들어가요',
    ty: { vis: ['시야 장악형', ['vis', 'cw'], '오브젝트 1분 전 상대 쪽 길목을 밝혀 싸울 자리를 먼저 정해요'], util: ['보호형', ['util'], '스킬을 아꼈다가 핵심 딜러가 물리는 순간에 써요'], eng: ['교전 개시형', ['cc', 'tank'], '딜러가 닿을 거리인지 보고 싸움을 열어요. 먼저 들어가면 물러설 곳이 없어요'], poke: ['견제형', ['dmg'], '라인 견제와 킬 압박이 강점이에요. CS와 킬 골드는 원딜에게 양보해요'], base: ['균형형', [], '시야를 잡을 때와 원딜 곁을 지킬 때를 나눠, 핵심 딜러를 혼자 두지 않아요'] },
  },
};

// ---------- 챔피언 → 유형 ----------
const nk = (s) => String(s || '').replace(/\s/g, ''); let NK = null;
export const champOf = (n) => { if (!n) return null; NK ||= Object.fromEntries(Object.entries(RPS.c).map(([k, x]) => [nk(k), x])); return NK[nk(n)] || null; };
const ENG = new Set(['쓰레쉬', '라칸', '파이크', '블리츠크랭크'].map(nk)); // 분류표로는 서포터지만 먼저 싸움을 여는 챔피언
export function champType(lane, n) {
  const c = champOf(n); if (!c) return ''; const a = c[0][0], T = c[0].includes('T');
  if (lane === 'sup') return ENG.has(nk(n)) || T || a === 'F' || a === 'A' ? 'eng' : a === 'S' ? 'util' : 'poke';
  if (lane === 'top') return a === 'T' ? 'front' : a === 'F' ? 'side' : 'dmg';
  if (lane === 'jg') return a === 'T' ? 'eng' : a === 'F' ? '' : 'carry';
  if (lane === 'mid') return 'MAR'.includes(a) ? 'dmg' : '';
  return a === 'R' ? 'dmg' : '';
}

// ---------- 기록 배우기: 라인 × 지표마다 평균·흔들림·꾸준함(급내상관), 선수별 평균 ----------
export function roleModel(ms) {
  const R = {}, pool = {};
  for (const l of LANES) { R[l] = {}; for (const k in MET) R[l][k] = { by: {}, n: 0, s: 0, q: 0 }; }
  for (const m of ms) for (const side of ['blue', 'red']) m[side].forEach((id, i) => { const c = m.champs?.[side]?.[i]; if (!c) return; const o = ((pool[LANES[i] + id] ||= {})[c] ||= { g: 0, w: 0 }); o.g++; if (m.winner === side) o.w++; });
  for (const m of ms) {
    if (!(m.dur > 0) || !m.stats) continue; const min = m.dur / 60e3;
    for (const side of ['blue', 'red']) {
      const X = m[side].map((id) => m.stats[id]); if (!X.every(Boolean)) continue;
      const T = {}; for (const f of ['gold', 'dmg', 'taken', 'mit']) T[f] = X.reduce((a, x) => a + v(x[f]), 0) || 1;
      const td = m[side].reduce((a, id) => a + v(m.kda?.[id]?.[1]), 0) || 1, v2 = X.some((x) => x.mit !== undefined);
      m[side].forEach((id, i) => { for (const k in MET) { if (MET[k].v2 && !v2) continue; const y = MET[k].f(X[i], T, min, m.kda?.[id], td); if (!Number.isFinite(y)) continue; const o = R[LANES[i]][k], b = (o.by[id] ||= { n: 0, s: 0, q: 0 }); for (const z of [o, b]) { z.n++; z.s += y; z.q += y * y; } } });
    }
  }
  for (const l of LANES) for (const k in MET) {
    const o = R[l][k]; o.mu = o.n ? o.s / o.n : 0; o.sd = o.n > 1 ? Math.sqrt(Math.max(0, o.q / o.n - o.mu ** 2)) : 0;
    const g = Object.values(o.by).filter((b) => b.n >= 2), N = g.reduce((a, b) => a + b.n, 0), G = g.length; o.icc = 0.15; // 판이 적을 때의 짐작값
    if (G >= 4 && N - G >= 12) { const mu = g.reduce((a, b) => a + b.s, 0) / N, sw = g.reduce((a, b) => a + b.q - b.s ** 2 / b.n, 0) / (N - G), sb = g.reduce((a, b) => a + b.n * (b.s / b.n - mu) ** 2, 0) / (G - 1), n0 = (N - g.reduce((a, b) => a + b.n ** 2, 0) / N) / (G - 1); o.icc = sb > 0 ? Math.min(0.95, Math.max(0, (sb - sw) / (sb + (n0 - 1) * sw))) : 0; }
  }
  // 그 라인 평균에서 얼마나 떨어졌나(선수 사이 차이를 1로 본 값). 꾸준하지 않은 지표·기록 없음이면 0. 판이 적을수록 0에 가까움
  const z = (l, k, id) => { const o = R[l][k], b = o.by[id]; if (!b || o.icc < 0.08 || !(o.sd > 1e-9)) return 0; const r = (b.n * o.icc) / (1 + (b.n - 1) * o.icc); return Math.max(-2.5, Math.min(2.5, (r * (b.s / b.n - o.mu)) / (o.sd * Math.sqrt(o.icc)))); };
  const games = (l, id) => R[l].gold.by[id]?.n || 0, avg = (l, k, id) => { const b = R[l][k].by[id]; return b ? b.s / b.n : null; };
  const main = (l, id) => { const a = Object.entries(pool[l + id] || {}).sort((x, y) => y[1].g - x[1].g || y[1].w - x[1].w)[0]; return a && a[1].g >= 2 ? { n: a[0], ...a[1] } : null; };
  return { R, z, games, avg, main };
}

// 선수 한 명의 유형: 이번 챔피언 → 이 라인 기록(3판부터, 뚜렷할 때) → 자주 한 챔피언 → 균형형
export function typeOf(M, l, id, champ) {
  const T = ROLE[l].ty, mk = (k, src, met) => ({ k, name: T[k][0], t: T[k][2], src, met });
  const c = champ && champType(l, champ); if (c && T[c]) return mk(c, 'champ');
  if (M.games(l, id) >= 3) {
    const best = Object.entries(T).filter(([k]) => k !== 'base').map(([k, [, ms]]) => { const zs = ms.map((q) => (q[0] === '-' ? [q.slice(1), -M.z(l, q.slice(1), id)] : [q, M.z(l, q, id)])).sort((a, b) => b[1] - a[1]); return { k, s: zs[0][1] * 0.7 + (zs.reduce((a, x) => a + x[1], 0) / zs.length) * 0.3, met: zs[0][0] }; }).sort((a, b) => b.s - a.s)[0];
    if (best.s >= 0.4) return mk(best.k, 'rec', best.met);
  }
  const m = M.main(l, id), a = m && champType(l, m.n); if (a && T[a]) return mk(a, 'main');
  return mk('base', '');
}

// 골드를 받을 순서(위에서부터). 서폿은 후보에 없다. 정글은 이 라인 3판 이상 + 피해 비중이 뚜렷하게 높을 때만.
// 탑이 1순위가 되려면 피해 비중이 탑 평균보다 뚜렷하게 높아야 한다(원딜이 밀린다는 이유만으로는 안 됨 → 미드가 먼저)
const GB = { adc: 1, mid: 0.7, top: 0.35, jg: 0.1 };
export function carries(M, ids, edge, unit) {
  const a = LANES.map((l, i) => ({ l, i, id: ids[i] })).filter((x) => GB[x.l] !== undefined && (x.l !== 'jg' || (M.games('jg', x.id) >= 3 && M.z('jg', 'dmg', x.id) >= 0.6)))
    .map((x) => ({ ...x, s: GB[x.l] + 0.35 * M.z(x.l, 'dmg', x.id) + 0.15 * M.z(x.l, 'cs', x.id) - 0.15 * M.z(x.l, 'dth', x.id) + 0.5 * Math.max(-1, Math.min(1, edge[x.i] / unit)) })).sort((x, y) => y.s - x.s);
  if (a[0].l === 'top' && !(M.games('top', a[0].id) >= 3 && M.z('top', 'dmg', a[0].id) >= 0.6)) { const j = a.findIndex((x) => x.l !== 'top'); a.unshift(a.splice(j, 1)[0]); }
  return a;
}
export { RPS };
