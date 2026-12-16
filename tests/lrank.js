// 라인 등수(js/lrank.js, 2026-12-15): 관리자가 시작 → 로그인한 선수가 라인마다 원하는 등수까지(10명 제한 없음, 2026-12-15) → 다시 제출(같은 용지 덮어씀)
// → 진행 중엔 참여자 이름만, 결과 탭은 열람 PIN·관리자만, 마감 뒤 종합 등수(평균 점수)·전체 용지(익명, 이름 없음)
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const H = (t) => require('crypto').createHash('sha256').update('naejeon:' + t).digest('hex');
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  seed.meta.find((x) => x.id === 'settings').pinHash = H('4321');
  const live = seed.players.filter((p) => !p.deleted), [P1, P2, P3, P4] = live;
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const errs = [];
  const as = async (name, pl, o = {}) => {
    const p = await client(b, be, 'WORK', name, o); p.on('pageerror', (e) => errs.push(e.message));
    if (pl) await p.addInitScript((pid) => { if (location.origin === 'https://site.test') localStorage.setItem('naejeon:login:test', JSON.stringify({ pid, h: 'x', exp: Date.now() + 30 * 60e3 })); }, pl.id);
    p.answers = []; p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? p.answers.shift() ?? d.defaultValue() : undefined));
    return p;
  };
  const pin = async (p, v) => { await p.waitForSelector('#modal.on #pin', { timeout: 4000 }); await p.fill('#pin', v); await p.press('#pin', 'Enter'); await p.waitForTimeout(700); };
  const A = await as('A', P1), B = await as('B', P2);
  await open(A, 'lrank', 1500);
  ok(await A.evaluate(() => [...document.querySelectorAll('a[href="#/lrank"]')].some((a) => !a.closest('.subnav') && /라인 등수/.test(a.textContent)) && !document.querySelector('.subnav a[href="#/lrank"]')), "왼쪽 메뉴에 따로 '라인 등수'(랭킹 위쪽 탭 아님)");
  ok(await A.$('[data-a=lrStart]').then(Boolean), '진행 중이 아니면 시작 버튼');
  // 관리자 시작 + 열람 PIN
  A.answers.push('12/15 테스트');
  await A.click('[data-a=lrStart]'); await pin(A, '4321'); await A.waitForTimeout(800);
  const m = be.db.meta.lrank;
  ok(m?.cur && m.rounds?.[0]?.title === '12/15 테스트', '회차 시작: ' + JSON.stringify(m?.rounds));
  A.answers.push('7777', '7777'); await A.click('[data-a=lrPinSet]'); await A.waitForTimeout(800);
  ok(be.db.meta.settings.lrPinHash === H('lrank:7777'), '결과 열람 PIN 저장(해시)');
  // A: 탑 3명, 미드 2명 제출
  const pick = async (p, lane, ids) => { await p.click(`[data-a=lrLane][data-v=${lane}]`); for (const id of ids) await p.click(`.lr-chip[data-id="${id}"]`); };
  await pick(A, 'top', [P3.id, P1.id, P2.id]); await pick(A, 'mid', [P2.id, P3.id]);
  await A.waitForTimeout(300); const sl = await A.$$eval('.lr-slot.on > span', (e) => e.map((x) => x.textContent));
  ok(sl.join() === [P2.name, P3.name].join(), '고른 순서대로 칸이 채워짐: ' + sl.join());
  // 끌어서 놓기(마우스): 칩 → 칸, 칸 ↔ 칸, 칸 → 선수 목록(빼기)
  const drag = async (p, from, to) => { await p.waitForTimeout(150); const f = await p.$(from), t = await p.$(to); const a = await f.boundingBox(), c = await t.boundingBox();
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down(); await p.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 3 });
    await p.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(250); };
  const names = () => A.$$eval('.lr-slot.on > span', (e) => e.map((x) => x.textContent).join());
  await A.click('[data-a=lrLane][data-v=jg]'); await A.waitForTimeout(250);
  await drag(A, `.lr-chip[data-id="${P1.id}"]`, '.lr-slot[data-slot="0"]'); await drag(A, `.lr-chip[data-id="${P2.id}"]`, '.lr-slot[data-slot="0"]');
  ok((await names()) === [P2.name, P1.name].join(), '칩을 끌어 1등 칸에 놓으면 그 자리에 끼워 넣음: ' + (await names()));
  await drag(A, '.lr-slot[data-slot="1"]', '.lr-slot[data-slot="0"]');
  ok((await names()) === [P1.name, P2.name].join(), '칸을 끌어 순서 바꿈: ' + (await names()));
  await drag(A, '.lr-slot[data-slot="0"]', '.lr-pool');
  ok((await names()) === P2.name, '칸을 선수 목록 쪽에 놓으면 빠짐: ' + (await names()));
  ok(await A.evaluate(() => !document.querySelector('.lr-ghost') && !document.body.classList.contains('lr-dragging')), '놓은 뒤 끌기 표시 정리');
  await A.click('[data-a=lrLane][data-v=mid]');
  { const n = await A.evaluate(async () => { const { S } = await import('/js/core.js'); return [document.querySelectorAll('.lr-slot').length, S.st.list.length, document.querySelectorAll('.lr-chip.full').length]; });
    ok(n[0] === n[1] && n[0] > 10 && n[2] === 0, `10명 제한 없음: 칸 수 = 선수 수(${n[0]}/${n[1]}), 막힌 칩 없음`); }
  await A.click('[data-a=lrMove][data-i="1"][data-d="-1"]');
  await A.click('[data-a=lrSubmit]'); await A.waitForTimeout(1200);
  const docs = () => Object.values(be.db.lrb || {}).filter((x) => x.r === m.cur);
  ok(docs().length === 1 && docs()[0].mid[0] === P3.id && docs()[0].top.join() === [P3.id, P1.id, P2.id].join(), '용지 저장(▲로 순서 바꿈 반영)');
  ok(!('at' in docs()[0]) && !JSON.stringify(docs()[0]).includes('"' + P1.id + '":') && !docs()[0].by, '용지에 이름·시각 없음');
  ok(be.db.meta.lrank.voters[m.cur][P1.id], '참여자 명단에 A');
  // 다시 제출: 같은 용지 덮어씀
  await A.click('[data-a=lrLane][data-v=sup]'); for (let i = 0; i < 8; i++) await A.click(`.lr-chip:not(.on) >> nth=0`);
  await A.click('[data-a=lrLane][data-v=top]'); await A.click(`.lr-chip[data-id="${P2.id}"]`); await A.click('[data-a=lrSubmit]'); await A.waitForTimeout(1200);
  ok(docs().length === 1 && docs()[0].top.length === 2, '다시 제출하면 같은 용지가 바뀜(1장 그대로)');
  // B: 다른 기기, 진행 중 화면
  await open(B, 'lrank', 1500);
  ok(await B.evaluate((n) => document.querySelector('.lr-who')?.textContent.includes(n), P1.name), '진행 중: 참여자 이름(실명) 보임');
  await pick(B, 'top', [P1.id]); await B.click('[data-a=lrSubmit]'); await B.waitForTimeout(1200);
  ok(docs().length === 2, 'B 용지 따로 1장');
  await B.click('[data-a=lrTab][data-v=sum]'); await B.waitForTimeout(300);
  ok(await B.$('#lrpin').then(Boolean) && !(await B.$('.lr-card')), '결과 탭: 열람 PIN 없으면 잠김');
  await B.fill('#lrpin', '1111'); await B.click('[data-a=lrUnlock]'); await B.waitForTimeout(500);
  ok(await B.$('#lrpin').then(Boolean), '틀린 PIN이면 그대로 잠김');
  await B.fill('#lrpin', '7777'); await B.press('#lrpin', 'Enter'); await B.waitForTimeout(700);
  ok(await B.evaluate(() => /마감 뒤에 볼 수 있어요/.test(document.querySelector('#main').textContent) && location.hash === '#/lrank'), '맞는 PIN(Enter) → 열림, 진행 중이라 마감 뒤에 보임');
  // 마감 → 결과
  await A.click('[data-a=lrTab][data-v=do]'); await A.click('[data-a=lrClose]'); await A.waitForTimeout(1500);
  ok(!be.db.meta.lrank.cur && be.db.meta.lrank.rounds[0].closedAt > 0, '관리자 마감');
  await B.waitForTimeout(1500);
  const cards = await B.$$eval('.lr-card', (c) => c.map((x) => x.querySelector('.ph b').textContent.trim() + ':' + [...x.querySelectorAll('.nm')].map((n) => n.textContent).join(',')));
  ok(cards.length === 6, '종합 등수: 합산 + 5라인 카드 ' + cards.length);
  const top = cards.find((c) => /탑/.test(c));
  const nameA1 = await B.evaluate((id) => import('/js/core.js').then(({ S }) => S.st.P[id].name), docs()[0].top[0]);
  ok(top && top.split(':')[1].split(',').slice(0, 2).join() === [nameA1, P1.name].join(), `탑: 안 넣은 용지는 제외 → A만 1등 준 ${nameA1}(평균 N점)이 1등+2등 받은 ${P1.name}(평균 N−0.5점)보다 위: ` + top);
  { const r = await B.evaluate(async () => { const { tally } = await import('/js/lrank.js'); const E = (o) => ({ top: [], jg: [], mid: [], adc: [], sup: [], ...o });
      const t = tally([E({ top: ['a', 'b'] }), E({ top: ['b'] }), E({ top: ['b', 'c'] }), E({ top: ['b'] })], 10);
      return { order: t.lane.top.map((x) => x.pid).join(), sc: t.lane.top.map((x) => x.sc).join(), few: t.lane.top.filter((x) => x.few).map((x) => x.pid).join(), tot: t.total.filter((x) => x.few).map((x) => x.pid).join() }; });
    ok(r.order === 'a,b,c' && r.sc === '10,9.75,9' && r.few === 'a,c' && r.tot === 'a,c', '안 넣은 용지는 제외(넣어 준 용지 수로 평균), 절반 미만에만 들어가면 반영 적음 ' + JSON.stringify(r)); }
  ok(await B.evaluate(() => document.querySelectorAll('.lr-card .lr-few').length > 0), '종합 등수 카드에 반영 적음 표시');
  await B.waitForTimeout(600);
  { const r = await B.evaluate(() => [[...document.querySelectorAll('.lr-who .lr-short')].map((e) => e.textContent), !document.querySelector('.lr-short-k') && !document.querySelector('.lr-who [title]')]);
    ok(r[0].includes(P1.name) && r[0].includes(P2.name) && r[1], '결과 열람 가능: 모든 라인 합쳐 20명 이하(B 1명·A 13명) 모두 빨간색, 설명·몇 명 표시 없음 ' + JSON.stringify(r)); }

  await B.click('[data-a=lrTab][data-v=all]'); await B.waitForTimeout(800);
  const papers = await B.$$eval('.lr-paper', (p) => p.map((x) => x.textContent));
  ok(papers.length === 2 && papers.every((t) => /용지 \d/.test(t) && /익명/.test(t)), '전체 용지 2장(익명 번호)');
  ok(!papers.some((t) => t.includes('제출')), '용지에 낸 사람 표시 없음');
  // 로그인 안 한 C(열람 PIN 없음)는 잠김, 관리자는 바로
  const C = await as('C', P3); await open(C, 'lrank', 1200); await C.click('[data-a=lrTab][data-v=all]'); await C.waitForTimeout(300);
  ok(await C.$('#lrpin').then(Boolean), '다른 기기는 결과 탭 잠김');
  await C.click('[data-a=lrAdm]'); await pin(C, '4321');
  ok(await C.$$eval('.lr-paper', (p) => p.length) === 2, '관리자 PIN으로도 열림');
  // 경계: 21명 매긴 P3는 빨간색 아님, 딱 20명 매긴 P4는 빨간색(용지를 넣은 뒤 새 기기에서 확인)
  { const RID = be.db.meta.lrank.rounds[0].id, BID = await C.evaluate(async ([rid, p3, p4]) => { const { S, sha } = await import('/js/core.js'); const bid = async (p) => (await sha('lrank:' + rid + ':' + p)).slice(0, 24);
      return { ids: S.st.list.map((x) => x.id), b3: await bid(p3), b4: await bid(p4) }; }, [RID, P3.id, P4.id]);
    const E = { top: [], jg: [], mid: [], adc: [], sup: [] };
    be.write('lrb', BID.b3, { r: RID, ...E, top: BID.ids.slice(0, 11), mid: BID.ids.slice(0, 10), deleted: false }, false, '시험');
    be.write('lrb', BID.b4, { r: RID, ...E, top: BID.ids.slice(0, 10), jg: BID.ids.slice(0, 10), deleted: false }, false, '시험');
    be.write('meta', 'lrank', { voters: { ...be.db.meta.lrank.voters, [RID]: { ...be.db.meta.lrank.voters[RID], [P3.id]: Date.now(), [P4.id]: Date.now() } } }, true, '시험');
    const D = await as('D', P4); await open(D, 'lrank', 1200); await D.click('[data-a=lrTab][data-v=all]'); await D.waitForTimeout(300); await D.click('[data-a=lrAdm]'); await pin(D, '4321'); await D.waitForTimeout(1500);
    const red = await D.evaluate(() => [...document.querySelectorAll('.lr-who .lr-short')].map((e) => e.textContent));
    ok(red.includes(P1.name) && red.includes(P2.name) && !red.includes(P3.name) && red.includes(P4.name), `20명 이하만 빨간색: 1명·13명·20명(${P4.name}) 빨강, 21명(${P3.name}) 아님 ` + JSON.stringify(red)); }
  // 휴대폰 배치
  const M = await as('M', P3, { ctx: await device(b, be, 'WORK', 'M', { viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true }) });
  be.write('meta', 'lrank', { ...be.db.meta.lrank, cur: 'r2', rounds: [...be.db.meta.lrank.rounds, { id: 'r2', at: Date.now(), title: '두 번째', closedAt: 0 }] });
  await open(M, 'lrank', 1500);
  const ov = await M.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(ov <= 0 && (await M.$$('.lr-chip')).length === live.length, '휴대폰 360px: 가로 넘침 없음, 선수 칩 전원 ' + ov);
  // 휴대폰: 꾹 눌러 끌기(칩 → 1등 칸), 그냥 밀면 스크롤
  { const cdp = await M.context().newCDPSession(M); const t = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
    const box = async (s) => { const r = await (await M.$(s)).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    await M.evaluate(() => scrollTo({ top: document.querySelector('.lr-slots').getBoundingClientRect().top + scrollY - 200, behavior: 'instant' })); await M.waitForTimeout(300);
    const a = await box(`.lr-chip[data-id="${P2.id}"]`), c = await box('.lr-slot[data-slot="0"]');
    await t('touchStart', a); await M.waitForTimeout(400); for (let i = 1; i <= 10; i++) { await t('touchMove', { x: a.x + (c.x - a.x) * i / 10, y: a.y + (c.y - a.y) * i / 10 }); await M.waitForTimeout(16); } await t('touchEnd'); await M.waitForTimeout(400);
    ok(await M.$eval('.lr-slot[data-slot="0"] > span', (e) => e.textContent) === P2.name, '휴대폰: 꾹 눌러 끌어 1등 칸에 넣기');
    const y0 = await M.evaluate(() => scrollY), b2 = await box(`.lr-chip[data-id="${P1.id}"]`);
    await t('touchStart', b2); for (let i = 1; i <= 8; i++) { await t('touchMove', { x: b2.x, y: b2.y - i * 20 }); await M.waitForTimeout(16); } await t('touchEnd'); await M.waitForTimeout(500);
    ok((await M.evaluate(() => scrollY)) !== y0 && (await M.$$('.lr-slot.on')).length === 1, '휴대폰: 칩 위에서 그냥 밀면 스크롤(추가 안 됨)'); }
  ok(!errs.length, '오류 없음 ' + errs.join(' | '));
  await b.close();
})();
