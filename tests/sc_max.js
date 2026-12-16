// 라인 점수 최대를 관리 화면에서 바꾸기(2026-12-15): meta/settings.scMax 저장 → 모든 접속자 화면에 바로 반영
// (점수 입력칸 최대·막대 길이·'○점 만점'), 최대보다 높게 넣으면 최대로, 이미 높은 점수는 그대로 두고 경고만.
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const tab = (W) => W.evaluate(() => document.querySelector('[data-a=admTab][data-t=players],[data-a=admTab][data-tab=players]')?.click());
  const W = await client(b, be, 'WORK', 'A'); const errs = []; W.on('pageerror', (e) => errs.push(e.message));
  const V = await client(b, be, 'WORK', 'V'); V.on('pageerror', (e) => errs.push(e.message));
  await open(W, 'admin', 1000); await tab(W); await W.waitForTimeout(400);
  await open(V, 'players/vs/p0/p1', 1500);
  ok(await W.$eval('#scmax', (e) => e.value === '50'), '입력칸: 지금 최대 50(기본)');
  ok(await V.evaluate(() => /50점 만점/.test(document.body.textContent)), "다른 접속자: '50점 만점'");
  W.on('dialog', (d) => d.accept());
  await W.fill('#scmax', '20'); await W.click('[data-a=scMaxSet]');
  await W.waitForSelector('#pin', { timeout: 3000 }).then(async () => { await W.fill('#pin', '1234'); await W.press('#pin', 'Enter'); }).catch(() => {});
  await W.waitForTimeout(1200);
  ok(be.db.meta.settings?.scMax === 20, 'PIN 확인 뒤 settings.scMax = 20 저장');
  ok(await W.evaluate(() => document.querySelector('#sc-p0-top')?.max === '20' && document.querySelector('#scmax').value === '20'), '관리 표 입력칸 최대 20');
  await V.waitForTimeout(500);
  ok(await V.evaluate(() => /20점 만점/.test(document.body.textContent)), "다른 접속자 화면에 바로 '20점 만점'");
  const over = Object.values(be.db.players).filter((p) => !p.deleted && Object.values(p.scores || {}).some((v) => v > 20)).length;
  ok(!over || (await W.evaluate(() => /최대보다 높은 점수를 가진 선수/.test(document.querySelector('.scmax').textContent))), `20점보다 높은 선수 ${over}명이면 경고`);
  await W.fill('#sc-p0-jg', '25'); await W.press('#sc-p0-jg', 'Tab'); await W.waitForTimeout(800);
  ok(be.db.players.p0.scores.jg === 20, '최대보다 높게 넣으면 20으로');
  await W.fill('#scmax', '40'); await W.click('[data-a=scMaxSet]'); await W.waitForTimeout(1200);
  ok(be.db.meta.settings.scMax === 40 && (await W.$eval('#sc-p0-top', (e) => e.max)) === '40', '40으로 다시 올림');
  await W.fill('#scmax', '0'); await W.click('[data-a=scMaxSet]'); await W.waitForTimeout(600);
  ok(be.db.meta.settings.scMax === 40, '0 같은 잘못된 값은 저장 안 함');
  ok(!errs.length, '오류 없음 ' + errs.join(' | '));
  await b.close();
})();
