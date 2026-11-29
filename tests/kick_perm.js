// 영구 강퇴: 접속자 우클릭 메뉴에 '영구 강퇴' · 강퇴된 기기는 안내 화면(풀어 줄 때까지) · 관리 > 설정 강퇴 목록에서 풀기
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const B = await client(b, be, 'WORK', 'B'); await open(B, 'home', 600);
  await B.evaluate(() => localStorage.setItem('naejeon:nick', '.')); await B.reload(); await B.waitForTimeout(1500);
  const bid = await B.evaluate(() => localStorage.getItem('naejeon:cid'));
  const A = await client(b, be, 'WORK', 'A'); A.on('dialog', (d) => d.accept()); await A.setViewportSize({ width: 1440, height: 900 });
  await open(A, 'home', 1000); await A.evaluate(async () => { const { S } = await import('/js/core.js'); S.admin = true; });
  await A.hover('#rail [data-fly=on]'); await A.waitForTimeout(300);
  if (!(await A.$(`#presence [data-cid="${bid}"]`))) { await A.click('#presence [data-a=presList]'); await A.waitForTimeout(300); }
  await A.click(`#presence [data-cid="${bid}"]`, { button: 'right' }); await A.waitForTimeout(200);
  ok(await A.evaluate(() => [...document.querySelectorAll('#ctx button')].map((e) => e.innerText.trim()).join() === '강퇴 (10분),영구 강퇴'), '우클릭 메뉴: 강퇴(10분) · 영구 강퇴');
  await A.click('#ctx [data-perm="1"]'); await A.waitForTimeout(900);
  const k = be.db.meta.kicks;
  const nk = be.db.presence[bid].nick;
  ok(k[bid] >= 4102444800000 && k['n_' + bid] === nk, '영구 강퇴 저장: 해제 시각 2100년 + 이름');
  ok(await B.evaluate(() => !!document.getElementById('kicked') && /풀어 줄 때까지/.test(document.getElementById('kicked').innerText)), '강퇴된 기기: 풀어 줄 때까지 접속 불가 안내');
  await open(A, 'admin', 900); await A.evaluate(() => document.querySelector('[data-a=admTab][data-t=config]')?.click()); await A.waitForTimeout(600);
  ok(await A.evaluate((nk) => { const p = document.querySelector('.panel.ban'); return !!p && p.innerText.includes(nk) && /영구/.test(p.innerText) && !!p.querySelector('[data-a=unkick]'); }, nk), '관리 > 설정: 강퇴 목록에 이름 (영구) + 풀기 버튼');
  await A.click('.panel.ban [data-a=unkick]'); await A.waitForTimeout(900);
  ok(be.db.meta.kicks[bid] === 0 && await A.evaluate(() => /강퇴된 사람이 없어요/.test(document.querySelector('.panel.ban').innerText)), '풀기: 해제 시각 0 · 목록 비움');
  ok(await B.evaluate(() => !document.getElementById('kicked')), '풀린 기기: 안내 화면 사라짐');
  const errs = [...A.errs, ...B.errs]; console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
})();
