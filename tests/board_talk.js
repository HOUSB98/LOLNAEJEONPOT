// 소통(1~4: 과묵·조용·수다·샷콜러): 관리 화면 선수 관리에서 정한 기준 소통 점수만 쓴다(2026-12-10 라인 지원 창의 '오늘 소통' 입력은 없앰).
// 오늘의 내전 라인업 칸에 마이크 + 막대(PC·휴대폰), 점수판에 팀 합. 옛 판에 남은 오늘 값(tk)은 무시. 팀 짜기에는 안 씀
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A');
  const M = await client(b, be, 'WORK', 'M', { ctx: await device(b, be, 'WORK', 'M', { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true }) });
  await open(A, 'admin', 1000); await open(M, 'today', 1000);
  // 1) 관리 화면: 선수 관리 표의 소통 칸(잠겨 있으면 못 바꿈) → 관리자 모드에서 저장
  await A.evaluate(() => { const t = document.querySelector('[data-a=admTab][data-t=players],[data-a=admTab][data-tab=players]'); t?.click(); }); await A.waitForTimeout(500);
  const sel = await A.$$eval('select[data-c=plTalk]', (x) => x.map((e) => [e.disabled, [...e.options].map((o) => o.textContent).join(',')]));
  ok(sel.length > 10 && sel[0][1] === '—,과묵,조용,수다,샷콜러', '선수 관리 표에 소통 칸(—·과묵·조용·수다·샷콜러, 보통 없음)');
  ok(sel[0][0] === false && await A.$eval('select[data-c=plMain]', (e) => e.disabled), '관리자 모드가 아니어도 소통 칸은 열려 있음(주라인 등은 잠김)');
  const pids = await A.$$eval('select[data-c=plTalk]', (x) => x.map((e) => e.dataset.id));
  // 첫 번째 선수: 관리자 PIN 없이 표에서 샷콜러(4)
  await A.selectOption(`select[data-c=plTalk][data-id="${pids[0]}"]`, '4'); await A.waitForTimeout(700);
  ok(be.db.players[pids[0]].talk === 4 && !(await A.$('#pin')), '관리자가 아니어도 표 칸에서 저장(샷콜러 = 4, PIN 안 물음)');
  await A.click('[data-a=admUnlock]'); await A.waitForSelector('#pin'); await A.fill('#pin', '1234'); await A.press('#pin', 'Enter'); await A.waitForTimeout(800);
  // 두 번째 선수: 상세 창에서 과묵(1)
  await A.click(`[data-a=plEdit][data-id="${pids[1]}"]`); await A.waitForSelector('#plf select[name=talk]');
  await A.selectOption('#plf select[name=talk]', '1'); await A.click('#plf .btn.pri'); await A.waitForTimeout(800);
  ok(be.db.players[pids[1]].talk === 1 && be.db.players[pids[1]].scores, '관리자 상세 창에서도 저장(과묵 = 1, 다른 정보 그대로)');
  await A.selectOption(`select[data-c=plTalk][data-id="${pids[2]}"]`, '3'); await A.waitForTimeout(500);
  await A.selectOption(`select[data-c=plTalk][data-id="${pids[2]}"]`, '0'); await A.waitForTimeout(700);
  ok(be.db.players[pids[2]].talk === 0, "'—'로 고정값 지우기");
  // 2) 라인 지원: 고정값이 기본으로
  await open(A, 'today', 800);
  await A.click('[data-a=tBoard]'); await A.waitForTimeout(500);
  await A.click('#modal.on [data-a=bdNone]'); await A.waitForTimeout(200);
  const all = await A.$$eval('#modal.on [data-a=bdSel]', (x) => x.map((e) => e.dataset.id));
  const want = [pids[0], pids[1], ...all.filter((id) => id !== pids[0] && id !== pids[1]).slice(0, 8)];
  for (const id of want) await A.click(`#modal.on [data-a=bdSel][data-id="${id}"]`);
  await A.click('#modal.on [data-a=bdOpen]'); await A.waitForTimeout(1200);
  const D = () => be.db.meta.board, ids = D().ids;
  ok(ids.length === 10 && ids.includes(pids[0]) && ids.includes(pids[1]), `라인 지원 열림(${ids.length}명, 고정값 있는 두 사람 포함)`);
  await A.click(`#modal.on [data-a=bdMe][data-id="${pids[0]}"]`); await A.waitForTimeout(400);
  ok(!(await A.$('#modal.on [data-a=bdTalk]')) && !(await A.$('#modal.on .lp-talk')), "라인 지원 창에 '오늘 소통' 입력 없음");
  const free = ids.find((id) => id !== pids[0] && id !== pids[1]);
  await M.waitForSelector('#modal.on .lp');
  await M.tap(`#modal.on [data-a=bdMe][data-id="${free}"]`); await M.waitForTimeout(400);
  ok(!(await M.$('#modal.on [data-a=bdTalk]')), '휴대폰에도 소통 입력 없음');
  // 옛 판에 남은 오늘 값(tk)은 무시
  await A.evaluate(async (id) => { const { S } = await import('/js/core.js'); await S.store.tx('meta', 'board', (r) => ({ ...r, tk: { [id]: 3 } })); }, free);
  // 3) 라인업 칸 표시
  await A.click('#modal.on [data-a=bdHide]').catch(() => {}); await M.tap('#modal.on [data-a=bdHide]').catch(() => {}); await A.waitForTimeout(500);
  const blue = [pids[0], free, ...ids.filter((id) => id !== pids[0] && id !== free && id !== pids[1]).slice(0, 3)], red = [pids[1], ...ids.filter((id) => !blue.includes(id) && id !== pids[1]).slice(0, 4)];
  for (const P of [A, M]) await P.evaluate(async ([bl, rd]) => { const t = await import('/js/today.js'); t.setDraftTeams(bl, rd); (await import('/js/core.js')).refresh(); }, [blue, red]);
  await A.waitForTimeout(700);
  const ic = await A.$$eval('.arena .slot .sl-talk', (x) => x.map((e) => e.className + '|' + e.title + '|' + e.querySelectorAll('u.on').length));
  ok(ic.length === 2 && ic.some((t) => /tkl4/.test(t) && /샷콜러/.test(t) && /\|4$/.test(t)) && ic.some((t) => /tkl1/.test(t) && /과묵/.test(t) && /\|1$/.test(t)), '라인업 칸: 관리 화면 기준값만(샷콜러·과묵 · 옛 오늘 값 무시), 막대 수 = 단계: ' + ic.join(' / '));
  const sums = await A.$$eval('.scorebar .sb-tk', (x) => x.map((e) => e.innerText.replace(/\s+/g, ' ')));
  ok(sums.length === 2 && /소통\s*4\s*· 1명/.test(sums[0]) && /소통\s*1\s*· 1명/.test(sums[1]), '점수판에 팀 합 소통(블루 샷콜러 4·1명, 레드 과묵 1·1명): ' + sums.join(' / '));
  ok(await M.$$eval('.scorebar .sb-tk', (x) => x.length === 2 && x.every((e) => e.getBoundingClientRect().width > 30)), '휴대폰 점수판에도 팀 합 소통');
  ok(await M.$eval('.arena .slot .sl-talk', (e) => e.getBoundingClientRect().width > 10).catch(() => false) && await M.$eval('.arena .slot.blue .sl-top b', (e) => e.getBoundingClientRect().width > 20), '휴대폰 라인업에도 보이고 이름도 가려지지 않음');
  const errs = [...A.errs, ...M.errs];
  console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
})();
