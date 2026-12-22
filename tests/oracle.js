// ORACLE 예측 엔진(js/oracle.js, 2026-12-18): 기록으로 배우기 · 운으로 생긴 기록은 꺼 둠 · 분석 터미널 연출 순서(색감 효과 뒤) · 창 떠 있으면 대기 · 가벼운 모드 · 두 기기 같은 결과 · 프레임
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  // 같은 점수 선수 12명(q0~q11). q0이 있는 팀이 85% 이기는 경기 80판 → '선수 실력' 보정이 켜지고 q0 팀 승률이 라인 점수보다 높아야 함
  const Q = Array.from({ length: 12 }, (_, i) => 'q' + i);
  seed.players = Q.map((id, i) => ({ id, name: '선수' + 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌ'[i], scores: { top: 20, jg: 20, mid: 20, adc: 20, sup: 20 }, mainLane: ['top', 'jg', 'mid', 'adc', 'sup'][i % 5] }));
  let r = 7; const rnd = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
  const t0 = Date.now() - 90 * 864e5;
  seed.matches = Array.from({ length: 80 }, (_, k) => {
    const ids = [...Q].sort(() => rnd() - 0.5).slice(0, 10); if (!ids.includes('q0')) ids[k % 10] = 'q0';
    const blue = ids.slice(0, 5), red = ids.slice(5), x0 = blue.includes('q0') ? 'blue' : 'red', win = rnd() < 0.85 ? x0 : x0 === 'blue' ? 'red' : 'blue';
    const st = {}; ids.forEach((id, i) => { st[id] = { gold: 9000 + (id === 'q0' ? 4000 : 0) + i * 50, dmg: 15000 + (id === 'q0' ? 12000 : 0), vis: 20 + (id === 'q3' ? 40 : 0), v: 2, items: [] }; });
    const kda = Object.fromEntries(ids.map((id) => [id, [3, id === 'q5' ? 9 : 3, 5]]));
    return { id: 'om' + k, at: t0 + k * 3600e3, blue, red, winner: win, champs: { blue: ['', '', '', '', ''], red: ['', '', '', '', ''] }, bans: { blue: [], red: [] }, kda, stats: st, dur: (22 + (k % 15)) * 60e3, snap: { bs: 100, rs: 100, pBlue: 0.5 }, upd: { __ts: t0 + k * 3600e3 } };
  });
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); await A.addInitScript(() => localStorage.setItem('naejeon:lite', '0'));
  await open(A, 'today', 1500);
  // 1) 엔진
  const m1 = await A.evaluate(async () => { const { S } = await import('/js/core.js'); const { oracleModel, oracleRead } = await import('/js/oracle.js'); const { evalLineup } = await import('/js/stats.js');
    const M = oracleModel(S.st), B = ['q0', 'q1', 'q2', 'q3', 'q4'], R = ['q5', 'q6', 'q7', 'q8', 'q9'];
    const r1 = oracleRead(S.st, { blue: B, red: R, ai: '' }, evalLineup(B, R, S.st)), r2 = oracleRead(S.st, { blue: R, red: B, ai: '' }, evalLineup(R, B, S.st));
    return { n: M.n, c: M.c, hit: M.hit, hn: M.hn, bh: M.base.hit, p1: r1.pB, p2: r2.pB, why: r1.why, plan: r1.blue.list.map((x) => x.k + ' ' + x.t), red: r1.red.list.map((x) => x.k + ' ' + x.t), same: oracleModel(S.st) === M }; });
  ok(m1.n === 80 && m1.same, `경기 ${m1.n}판 학습 · 같은 통계면 다시 계산 안 함`);
  ok(m1.c.p > 0, `q0 팀이 85% 이기는 기록 → '선수 실력' 보정 켜짐 (${JSON.stringify(m1.c)})`);
  ok(m1.p1 > 0.6 && m1.p2 < 0.4, `점수는 같아도 q0 팀 예상 승률이 높음: 블루 ${Math.round(m1.p1 * 100)}% · 진영 바꾸면 블루 ${Math.round(m1.p2 * 100)}%`);
  ok(m1.hit > m1.bh, `앞 경기만 보고 맞히기: 엔진 ${m1.hit}/${m1.hn} > 라인 점수만 ${m1.bh}`);
  ok(m1.why.some((w) => w.t === '선수 실력' && w.v > 5), '승률 근거에 선수 실력 +%p ' + JSON.stringify(m1.why));
  ok(m1.plan.some((t) => /^후반 골드 1순위는 탑 선수ㄱ/.test(t)), '블루: 탑인데 피해 비중이 탑 평균보다 뚜렷하게 큰 선수ㄱ(q0)이 골드 1순위 ' + m1.plan.join(' / '));
  ok(m1.plan.some((t) => /^중반 시야 기록이 상대보다 좋아요/.test(t)), '블루: 시야 높은 선수ㄹ(q3) 덕에 시야 우위');
  ok(m1.red.some((t) => /^위험 탑 선수ㅂ/.test(t)), '레드: 데스 많은 선수ㅂ(q5) 위험 ' + m1.red.join(' / '));
  // 1-2) 라인별 기준(2026-12-22): 딜을 아무리 잘 넣어도 서폿에게 골드를 몰아주라고 하지 않는다. 다섯 자리를 모두 돌려 보며 확인
  const lane = await A.evaluate(async () => { const { S } = await import('/js/core.js'); const { oracleRead, oracleModel } = await import('/js/oracle.js'); const { evalLineup } = await import('/js/stats.js'); const { champType, ROLE, RPS, carries } = await import('/js/roles.js');
    const R = ['q5', 'q6', 'q7', 'q8', 'q9'], read = (B, champs) => oracleRead(S.st, { blue: B, red: R, ai: '', champs }, evalLineup(B, R, S.st)).blue;
    const sup = read(['q1', 'q2', 'q3', 'q4', 'q0']), txt = (x) => x.list.map((l) => l.t).join(' ');
    let bad = 0, n = 0; const P = Array.from({ length: 12 }, (_, i) => 'q' + i);
    for (let k = 0; k < 300; k++) { const a = [...P].sort((x, y) => ((x.charCodeAt(1) * 31 + k * 17 + x.length * 7) % 13) - ((y.charCodeAt(1) * 31 + k * 17 + y.length * 7) % 13)), x = oracleRead(S.st, { blue: a.slice(0, 5), red: a.slice(5, 10), ai: '' }, evalLineup(a.slice(0, 5), a.slice(5, 10), S.st)); for (const t of [x.blue, x.red]) { n++; if (t.carry.l === 'sup' || /순위는 서폿/.test(txt(t))) bad++; } }
    const E = ['', '', '', '', ''], ap = read(['q1', 'q2', 'q3', 'q4', 'q0'], { blue: ['모데카이저', '릴리아', '아리', '직스', '룰루'], red: E });
    return { supCarry: sup.carry, supTxt: txt(sup), supTy: sup.lanes[4].ty, supLane: sup.lanes.length, bad, n, none: carries(oracleModel(S.st).role, ['z1', 'z2', 'z3', 'z4', 'z5'], [0, 0, 0, 0, 0], 5).map((x) => x.l),
      ty: ['레오나', '룰루', '럭스', '쓰레쉬'].map((c) => champType('sup', c)), gold: ROLE.sup.gold, champs: Object.keys(RPS.c).length, ap: ap.list.find((l) => l.k === '위험')?.t, apTy: ap.lanes[4].ty.name }; });
  ok(lane.supCarry.l !== 'sup' && /원딜|미드/.test(lane.supTxt) && lane.supTy.k === 'poke' && /원딜에게 양보/.test(lane.supTy.t), `딜 1등 선수ㄱ을 서폿에 두면: 골드 1순위는 ${lane.supCarry.l}, 서폿 유형은 '${lane.supTy.name}'`);
  ok(lane.bad === 0 && lane.gold === 5, `라인업 ${lane.n}팀: 서폿이 골드 순위에 오른 적 ${lane.bad}번`);
  ok(lane.none.join() === 'adc,mid,top', `기록이 없는 선수들: 역할 기준 순서대로 ${lane.none.join(' → ')} (정글·서폿 제외)`);
  ok(lane.ty.join() === 'eng,util,poke,eng' && lane.apTy === '보호형', `서폿 챔피언 유형: 레오나·룰루·럭스·쓰레쉬 → ${lane.ty.join('·')}`);
  ok(/마법 쪽으로 몰려요/.test(lane.ap || ''), '챔피언 다섯이 모두 마법 피해 → 구성 경고: ' + lane.ap);
  // 기록이 운뿐이면(무작위 결과) 보정은 꺼진 채
  const m2 = await A.evaluate(async () => { const { S } = await import('/js/core.js'); const { oracleModel } = await import('/js/oracle.js');
    let r = 3; const rnd = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
    const ms = S.st.matches.map((m) => ({ ...m, winner: rnd() < 0.5 ? 'blue' : 'red' })); return oracleModel({ ...S.st, matches: ms }).c; });
  ok(!m2.p && !m2.l && !m2.d, `결과가 무작위인 기록 → 선수·라인·듀오 보정 꺼짐 (${JSON.stringify(m2)})`);

  // 2) 연출 순서: 10명 + AI 기준 → 색감 효과(mt-in) 끝난 뒤 터미널(run) → 결과(done)
  await A.evaluate(() => { window.__ev = []; const t0 = performance.now(), log = (k) => window.__ev.push([k, Math.round(performance.now() - t0)]);
    new MutationObserver(() => { const a = document.querySelector('.arena'), o = document.querySelector('.orc'); const s = (a?.classList.contains('mt-in') ? 'mt ' : '') + (o?.classList.contains('run') ? 'run ' : '') + (o?.classList.contains('done') ? 'done' : ''); if (s !== window.__last) { window.__last = s; log(s); } }).observe(document.getElementById('main'), { subtree: true, attributes: true, attributeFilter: ['class'], childList: true }); });
  const setT = (p, bl, rd, ai = 'min') => p.evaluate(async ([bl, rd, ai]) => { const { refresh } = await import('/js/core.js'); const { setDraftTeams } = await import('/js/today.js'); setDraftTeams(bl, rd, ai); refresh(); }, [bl, rd, ai]);
  await setT(A, ['q0', 'q1', 'q2', 'q3', 'q4'], ['q5', 'q6', 'q7', 'q8', 'q9']);
  await A.waitForTimeout(800);
  ok(/idle/.test(await A.$eval('.orc', (e) => e.className)), '색감 효과 중에는 분석 대기(idle)');
  await A.waitForTimeout(12500);
  const ev = await A.evaluate(() => window.__ev);
  const mtEnd = (() => { let s = -1; for (const [k, t] of ev) { if (k.includes('mt')) s = 0; else if (s === 0) return t; } return null; })(), runAt = ev.find(([k]) => k.includes('run'))?.[1], doneAt = ev.find(([k]) => k.includes('done'))?.[1];
  ok(mtEnd !== null && runAt >= mtEnd && runAt - mtEnd < 1200 && doneAt > runAt, `색감 효과 끝(${mtEnd}ms) → 터미널 시작(${runAt}ms) → 결과(${doneAt}ms) ${JSON.stringify(ev)}`);
  const res = await A.evaluate(() => { const o = document.querySelector('.orc'); return { log: o.querySelectorAll('.orc-log li').length, t: o.querySelectorAll('.orc-t').length, vis: getComputedStyle(o.querySelector('.orc-res')).opacity }; });
  const bs = await A.evaluate(() => { const o = document.querySelector('.orc'), d = o.querySelector('.orb'); return { cards: o.querySelectorAll('.orn-r').length, rows: d.querySelectorAll('.orb-r').length, link: d.querySelector('a[href*="lol.ps"]')?.textContent, txt: d.textContent }; });
  ok(bs.cards === 10 && bs.rows === 5 && bs.link === 'LOL.PS' && /Data Dragon/.test(bs.txt) && /이 사이트가 정한 기준/.test(bs.txt), `라인 카드 ${bs.cards}장 · 기준표 ${bs.rows}줄 · 출처(LOL.PS·Data Dragon·내전 기록·사이트 기준) 표시`);
  ok(res.log === 6 && res.t === 2 && +res.vis === 1, `결과: 로그 6줄 · 블루·레드 플랜 · 보임 ${JSON.stringify(res)}`);
  // 같은 라인업으로 다시 그려도 연출은 다시 안 함
  await A.evaluate(async () => { (await import('/js/core.js')).refresh(); }); await A.waitForTimeout(400);
  ok(/done/.test(await A.$eval('.orc', (e) => e.className)), '같은 라인업 다시 그리기: 결과 그대로');
  // 진영 교체(같은 열 명): 터미널을 다시 돌리지 않고 짧은 교체 전환(swp) → 승률·플랜이 진영을 따라 뒤집힘
  { const g = () => A.evaluate(() => { const o = document.querySelector('.orc'); return { c: o.className, bar: !!o.querySelector('.orc-bar'), why: o.querySelector('.orc-why')?.innerText || '', tb: o.querySelector('.orc-t.blue ul').innerText, tr: o.querySelector('.orc-t.red ul').innerText }; });
    const s0 = await g(); await A.click('[data-a=tSwap]'); await A.waitForTimeout(150); const s1 = await g(); await A.waitForTimeout(2000); const s2 = await g();
    ok(/swp/.test(s1.c) && /done/.test(s1.c) && !/run|idle/.test(s1.c) && !/swp/.test(s2.c) && /done/.test(s2.c), `진영 교체: 연출 다시 안 하고 교체 전환만 (${s1.c} → ${s2.c})`);
    ok(!s0.bar && s1.tb === s0.tr && s1.tr === s0.tb, `진영 교체: 플랜이 진영을 따라 바뀜 · 예상 승률 막대 없음(위 원형 그래프에만) · 보정 ${s0.why.replace(/\s+/g, ' ')} → ${s1.why.replace(/\s+/g, ' ')}`);
    await A.click('[data-a=tSwap]'); await A.waitForTimeout(1900); }
  // 색: 위 칸 색감 효과(--mtc)를 따라감
  { const c = await A.evaluate(() => { const a = document.querySelector('.arena'), o = document.querySelector('.orc'); return { mt: getComputedStyle(a).getPropertyValue('--mtc').trim(), oa: getComputedStyle(o).getPropertyValue('--oa').trim(), k: [...a.classList].find((x) => /^mt-(even|close|lead|chal)$/.test(x)) }; });
    ok(c.mt && c.oa === c.mt, `분석 칸 색 = 위 칸 색감(${c.k} ${c.mt})`); }

  // 3) 창(라인 지원·AI 투표)이 떠 있으면 대기 → 닫히면 시작
  await A.evaluate(async () => { const { modal } = await import('/js/core.js'); modal('<div class="lp">시험</div>', 'lp-sheet'); });
  await setT(A, ['q0', 'q1', 'q2', 'q3', 'q5'], ['q4', 'q6', 'q7', 'q8', 'q9'], 'tj'); await A.waitForTimeout(4000);
  ok(/idle/.test(await A.$eval('.orc', (e) => e.className)), '창이 떠 있는 동안: 분석 대기');
  await A.evaluate(async () => (await import('/js/core.js')).closeModal()); await A.waitForTimeout(3600);
  ok(/run|done/.test(await A.$eval('.orc', (e) => e.className)), '창이 닫히고 색감 효과 뒤 분석 시작');
  await A.waitForTimeout(4500);

  // 4) 프레임(연출 중)
  await setT(A, ['q0', 'q1', 'q2', 'q3', 'q4'], ['q5', 'q6', 'q7', 'q8', 'q9'], 'tm');
  await A.waitForFunction(() => document.querySelector('.orc.run'), null, { timeout: 8000 });
  const fps = await A.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(Math.round((n * 1000) / (performance.now() - t0))); }; requestAnimationFrame(f); }));
  ok(fps >= 30, `분석 연출 중 ${fps}fps`);

  // 5) 가벼운 모드: 연출 없이 결과 · 두 기기 같은 결과
  const C = await client(b, be, 'WORK', 'C'); await open(C, 'today', 1500); await C.waitForTimeout(500);
  const x = await C.evaluate(() => ({ c: document.querySelector('.orc')?.className, bar: document.querySelector('.orc-why')?.innerText, plan: document.querySelector('.orc-ts')?.innerText }));
  await A.waitForTimeout(5000);
  const y = await A.evaluate(() => ({ bar: document.querySelector('.orc-why')?.innerText, plan: document.querySelector('.orc-ts')?.innerText }));
  ok(/done/.test(x.c) && !/run|idle/.test(x.c), '가벼운 모드: 바로 결과');
  ok(x.bar === y.bar && x.plan === y.plan, `두 기기 같은 보정·플랜 (${(x.bar || '').replace(/\s+/g, ' ')})`);
  const errs = [...A.errs, ...C.errs]; ok(!errs.length, '페이지 오류 없음 ' + errs.join(' | '));
  await b.close();
})();
