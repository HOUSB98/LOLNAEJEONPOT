// 2026-11-30 홈·챔피언·휴대폰 다듬기: 공지를 누르면 그 화면으로 · 챔피언을 누르면 누가 몇 판·승률 작은 창(읽기·쓰기 0) · 챔피언 화면 시즌 고르기
// · 케미 화면 없음(주소는 홈으로) · 휴대폰 홈 로고는 작게(챔피언 얼굴 안 가림) · 휴대폰 자판이 열리면 창(관리자 PIN)이 자판 위로
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); await A.setViewportSize({ width: 1440, height: 900 });
  await open(A, 'home', 1500);
  // 공지: 누르면 이동하는 칸이 있고, 누르면 그 화면
  const nt = await A.evaluate(() => [...document.querySelectorAll('.notice li.nt-go')].map((li) => li.dataset.h));
  ok(nt.length >= 3 && nt.every((h) => /^#\/(players|matches|champs|scores|today|rank)/.test(h)), '홈 공지: 내용에 맞는 화면 주소가 붙음: ' + nt.join(' '));
  const first = await A.evaluate(() => { const li = document.querySelector('.notice li.nt-go'); const h = li.dataset.h; li.click(); return h; }); await A.waitForTimeout(700);
  ok(await A.evaluate(() => location.hash) === first, '공지를 누르면 그 화면으로 이동: ' + first);
  // 챔피언 작은 창(홈 티어)
  await open(A, 'home', 1200);
  const r0 = be.reads;
  const pop = await A.evaluate(async () => { const tc = document.querySelector('.tiers .tc[data-a=chPop]'); if (!tc) return null; tc.click(); await new Promise((r) => setTimeout(r, 200)); const p = document.getElementById('chpop'); const { S } = await import('/js/core.js'); const n = tc.dataset.n; const want = S.st.list.filter((s) => s.champs?.[n]?.g).length; return p && { n, rows: p.querySelectorAll('.chp-l li').length, want, txt: p.innerText.replace(/\s+/g, ' ').slice(0, 120), wr: [...p.querySelectorAll('.chp-l li em')].every((e) => /\d+%/.test(e.textContent)) }; });
  ok(pop && pop.rows === pop.want && pop.rows > 0 && pop.wr, '홈 챔피언 티어를 누르면 작은 창: 그 챔피언을 한 사람 모두 · 판수 · 각자 승률: ' + JSON.stringify(pop));
  ok(be.reads === r0, '챔피언 창은 DB 읽기 0(이미 계산된 통계만)');
  await A.mouse.click(700, 120); await A.waitForTimeout(200);
  ok(!(await A.$('#chpop')), '창 밖을 누르면 닫힘');
  // 챔피언 화면: 시즌 고르기 + 표 이름 누르면 창(시즌 기록)
  await open(A, 'champs', 1500);
  const seg = await A.$$eval('.ch-sz button', (x) => x.map((e) => e.innerText.replace(/\s+/g, ' ')));
  ok(seg.length >= 2 && /통산/.test(seg[seg.length - 1]) && await A.$eval('.ch-sz button.on', (e) => /통산/.test(e.innerText)), '챔피언 화면에 시즌 고르기(처음은 통산): ' + seg.join(' | '));
  const tag0 = await A.$eval('.h2row .tag', (e) => e.innerText);
  await A.click('.ch-sz button[data-v=cur]'); await A.waitForTimeout(700);
  const tag1 = await A.$eval('.h2row .tag', (e) => e.innerText).catch(() => '');
  const want1 = await A.evaluate(async () => { const { szStats } = await import('/js/core.js'); const st = szStats().st, p = st.champs.filter((c) => c.g); return `${p.length}종 · ${p.reduce((a, c) => a + c.g, 0)}픽`; });
  ok(tag1.startsWith(want1) && tag1 !== tag0, `이번 시즌을 고르면 시즌 기록으로(${tag0} → ${tag1})`);
  await A.$eval('#chtb td.chp', (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await A.waitForTimeout(400); await A.click('#chtb td.chp'); await A.waitForTimeout(250);
  ok(/S\d/.test(await A.$eval('#chpop .chp-h', (e) => e.innerText)), '표의 챔피언 이름을 눌러도 창(고른 시즌 표시)');
  // 케미 화면 없음
  await A.evaluate(() => (location.hash = '#/chem')); await A.waitForTimeout(800);
  ok(!(await A.$('#nav a[data-p=chem]')) && await A.evaluate(() => !document.querySelector('.psel') && /홈|NAEJEONPOT/.test(document.title)), '케미 화면·메뉴 없음(예전 주소는 홈으로)');
  // 휴대폰: 홈 로고 크기 · 자판이 열리면 창이 보이는 영역으로
  const M = await client(b, be, 'WORK', 'M', { ctx: await device(b, be, 'WORK', 'M', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }) });
  await open(M, 'home', 1500);
  const lg = await M.$eval('.hero-lg', (e) => e.getBoundingClientRect().width);
  ok(lg <= 152, `휴대폰 홈 로고는 작게(${Math.round(lg)}px, 챔피언 얼굴을 가리지 않게)`);
  const kb = await M.evaluate(async () => {
    const { needAdmin } = await import('/js/core.js'); needAdmin(() => {}); await new Promise((r) => setTimeout(r, 100));
    // 자판이 올라온 것처럼: 보이는 높이를 줄이고 resize 알림
    const vv = window.visualViewport; Object.defineProperty(vv, 'height', { configurable: true, get: () => 420 }); vv.dispatchEvent(new Event('resize'));
    const m = document.getElementById('modal'), r = document.getElementById('pin').getBoundingClientRect();
    return { kb: m.classList.contains('kb'), h: m.style.height, bottom: Math.round(r.bottom) };
  });
  ok(kb.kb && kb.h === '420px' && kb.bottom <= 420, '휴대폰 자판이 열리면 관리자 PIN 창이 자판 위 보이는 영역 안: ' + JSON.stringify(kb));
  const errs = [...A.errs, ...M.errs]; console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
})();
