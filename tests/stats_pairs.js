// 통계 계산 최적화 확인: 듀오·상대 칭호(의형제·흡성대법·숙적있음)를 선수별 묶음으로 빠르게 찾게 바꾼 뒤에도,
// 예전 방식(기록 전체를 훑기)과 결과가 똑같은지. 시험 데이터 + 경기를 늘린 변형으로 칭호가 실제로 걸리게 한다.
const { chromium } = require('playwright'); const { makeSeed } = require('./harness'); const path = require('path'); const { pathToFileURL } = require('url');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b); await b.close();
  const { compute } = await import(pathToFileURL(path.join(__dirname, '..', 'js', 'stats.js')).href);
  // 예전 방식 그대로(기준)
  const naive = (s, map, self, min, okf) => Object.entries(map).some(([k, v]) => {
    if (v.g < min) return false;
    if (self) { if (!k.startsWith(s.id + '>')) return false; } else if (!k.split('|').includes(s.id)) return false;
    return okf((v.w / v.g) * 100);
  });
  const REF = { 의형제: (s, c) => naive(s, c.together, false, 10, (w) => w >= 75), 흡성대법: (s, c) => naive(s, c.versus, true, 10, (w) => w >= 75), 숙적있음: (s, c) => naive(s, c.versus, true, 10, (w) => w <= 25) };
  const cfg = (seed.meta.find((m) => m.id === 'settings') || {});
  const sets = [['시험 데이터', seed.matches], ...[2, 4].map((k) => [`경기 ×${k}`, Array.from({ length: k }, (_, j) => seed.matches.map((m) => ({ ...m, id: m.id + '_' + j, at: m.at + j * 864e5 * 60 }))).flat()])];
  for (const [nm, ms] of sets) {
    const st = compute(seed.players, ms, cfg); let diff = 0, hits = 0;
    for (const s of st.list) for (const [t, f] of Object.entries(REF)) { const want = f(s, st), got = s.titles.some((x) => x.n === t); if (want) hits++; if (want !== got) diff++; }
    ok(diff === 0 && hits > 0, `${nm}: 예전 방식과 같음 (칭호 ${hits}건 걸림, 다른 곳 ${diff})`);
  }
  // 같은 선수 목록으로 다시 계산해도 이전 결과의 묶음을 잘못 재사용하지 않음(계산마다 새 기록)
  const a = compute(seed.players, seed.matches, cfg), c2 = compute(seed.players, seed.matches.slice(0, 40), cfg);
  const t = (st) => st.list.map((s) => s.titles.filter((x) => REF[x.n]).map((x) => x.n).join('+')).join('|');
  const want2 = c2.list.map((s) => Object.keys(REF).filter((k) => REF[k](s, c2)).join('+')).join('|');
  ok(t(c2) === want2, '경기 수가 바뀐 다시 계산도 정확(묶음 재사용 없음)');
  // 라인 실전 보정(팀 짜기·AI 추천·예상 승률): 보정 승률 (승+2)/(판+4) − 50% ×6, 20판까지 판수 비율, ±1.5점
  const S2 = await import(pathToFileURL(path.join(__dirname, '..', 'js', 'stats.js')).href);
  const la = (g, w) => S2.laneAdj({ lanes: { top: { g, w } } }, 'top');
  ok(la(0, 0) === 0 && la(20, 14) === 1 && la(10, 10) === 1.1 && la(40, 40) === 1.5 && la(40, 0) === -1.5 && la(4, 2) === 0, `라인 실전 보정 값: 기록 없음 0 · 20판 70% +1 · 10판 전승 +1.1(판수 비율) · 최대 ±1.5 · 반반 0`);
  const sp = a.list.find((x) => S2.laneAdj(x, 'top')), base = +sp.p.scores?.top || 0;
  ok(S2.laneScore(a, sp.id, 'top') === Math.max(0, Math.round((base + S2.laneAdj(sp, 'top')) * 10) / 10) && S2.laneScore({ ...a, cfg: { ...a.cfg, laneAdj: false } }, sp.id, 'top') === base, '라인 점수 = 관리자 점수 + 실전 보정(설정에서 끄면 관리자 점수 그대로)');
  const ids = a.list.slice(0, 10).map((x) => x.id), ev = S2.evalLineup(ids.slice(0, 5), ids.slice(5), a), evOff = S2.evalLineup(ids.slice(0, 5), ids.slice(5), { ...a, cfg: { ...a.cfg, laneAdj: false } });
  const sum = (arr, st) => arr.reduce((t2, id, i) => t2 + S2.laneScore(st, id, S2.LANES[i]), 0);
  ok(Math.abs(ev.bs - sum(ids.slice(0, 5), a)) < 1e-9 && Math.abs(evOff.bs - ids.slice(0, 5).reduce((t2, id, i) => t2 + (+a.P[id].p.scores?.[S2.LANES[i]] || 0), 0)) < 1e-9, '예상 승률·팀 점수 합에 실전 보정 반영(끄면 예전과 같음)');
  // 챔피언 장인: 한 챔피언 10판 이상 · 승률 60% 이상 → 칭호 맨 앞 '○○ 장인'(가장 좋은 하나)
  const big = compute(seed.players, seed.matches, cfg);
  const exp = (x) => Object.entries(x.champs).filter(([, v]) => v.g >= 10 && v.w / v.g >= 0.6).sort((p, q) => q[1].w / q[1].g - p[1].w / p[1].g || q[1].g - p[1].g);
  const bad = big.list.filter((x) => { const e = exp(x); return e.length ? !(x.titles[0]?.master === e[0][0] && x.titles[0].n === e[0][0] + ' 장인') : x.titles.some((y) => y.master); });
  ok(!bad.length, `챔피언 장인 배지: 조건 맞는 ${big.list.filter((x) => exp(x).length).length}명은 칭호 맨 앞, 아닌 사람은 없음`);
})();
