// 휴대폰에서 손가락으로 밀기: 홈 스킨 구(돌리기·누르면 다음 스킨), 채팅창 오른쪽으로 밀어 닫기.
// 채팅창: 조금만 밀면 제자리, 세로로 밀면 스크롤(닫지 않음), PC 마우스 끌기는 그대로(닫지 않음)
const { chromium, devices } = require('playwright'); const { makeSeed, client, open, Backend, device } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const ctx = await device(b, be, 'WORK', 'M', { ...devices['iPhone 13'] });
  const M = await client(b, be, 'WORK', 'M', { ctx }); await M.addInitScript(() => localStorage.setItem('naejeon:lite', '0'));
  await M.addInitScript(() => { if (location.origin !== 'https://site.test') return; const CH = ['Ahri', 'Garen', 'Lux', 'Jinx', 'Yasuo', 'Lee Sin', 'Thresh', 'Ezreal', 'Zed', 'Leona']; localStorage.setItem('naejeon:champs4', JSON.stringify({ ver: '16.23.1', at: Date.now(), list: CH.map((n, i) => ({ id: n.replace(' ', ''), key: i + 1, name: n, tags: ['Mage'], img: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' })) })); }); // 홈 스킨 구가 생기게(시험 환경은 라이엇 서버를 막아 둠)
  const cdp = await ctx.newCDPSession(M);
  // 실제 손가락처럼 여러 번 나눠 움직이는 터치
  // 터치 이벤트마다 '일어난 시각'(timestamp)을 붙인다: 시험 환경에서 이벤트 전달이 느려도 손가락 빠르기는 ms 간격 그대로(사이트는 e.timeStamp로 잰다)
  const drag = async (x0, y0, x1, y1, steps = 10, ms = 16) => {
    const t0 = Date.now() / 1000, ts = (i) => t0 + (i * ms) / 1000;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }], timestamp: ts(0) });
    for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps }], timestamp: ts(i) }); await M.waitForTimeout(ms); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: ts(steps + 1) }); await M.waitForTimeout(700);
  };
  const center = async (sel) => { const L = M.locator(sel).first(); await L.scrollIntoViewIfNeeded(); await M.waitForTimeout(400); const bb = await L.boundingBox(); return { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2, w: bb.width }; };

  // (케미 듀오 순위 밀기는 2026-11-30 케미 화면을 없애면서 뺐다)
  let c;

  // 홈: 스킨 구(2026-12-11 홈 개편, 예전 명예의 전당 캐러셀 대신) — 손가락으로 밀면 돌고, 초상화 사이 빈 곳에서 시작해도 됨, 세로로 밀어도 화면이 스크롤되지 않음
  await open(M, 'home', 1500);
  const st = () => M.evaluate(async () => (await import('/js/home.js')).orbState());
  c = await center('#main .hm-sph');
  const r0 = (await st()).rotY;
  await drag(c.x + c.w * 0.3, c.y + c.w * 0.05, c.x - c.w * 0.3, c.y + c.w * 0.05);
  const r1 = (await st()).rotY;
  ok(r1 < r0 - 0.5, `구를 왼쪽으로 밀면 그쪽으로 돎: ${r0.toFixed(2)}→${r1.toFixed(2)}`);
  await drag(c.x - c.w * 0.3, c.y, c.x + c.w * 0.3, c.y);
  ok((await st()).rotY > r1 + 0.5, '오른쪽으로 밀면 반대로 돎');
  const sy0 = await M.evaluate(() => scrollY);
  await drag(c.x, c.y + c.w * 0.3, c.x, c.y - c.w * 0.3);
  ok(await M.evaluate((y) => Math.abs(scrollY - y) < 2, sy0), '구 위에서 세로로 밀어도 화면은 스크롤되지 않음(구만 돎)');
  // 구를 톡 누르면 다음 스킨(이름표·배경도)
  const f0 = (await st()).feat;
  await M.touchscreen.tap(c.x, c.y); await M.waitForTimeout(600);
  const f1 = (await st()).feat;
  ok(f1 === (f0 + 1) % (await st()).n, `구를 누르면 다음 스킨으로: ${f0}→${f1}`);
  // 채팅창: 오른쪽으로 밀어 닫기
  const closed = () => M.evaluate(() => document.body.classList.contains('chat-closed'));
  await M.tap('#chatfab'); await M.waitForTimeout(1200);
  ok(!(await closed()), '채팅창 열림');
  const W = await M.evaluate(() => innerWidth), H = await M.evaluate(() => innerHeight);
  await drag(W * 0.3, H * 0.45, W * 0.4, H * 0.45, 6, 40);
  ok(!(await closed()) && await M.$eval('#chat', (e) => !e.style.transform), '조금만 밀면 제자리(열린 채)');
  await drag(W * 0.5, H * 0.45, W * 0.45, H * 0.45 - 200);
  ok(!(await closed()), '세로로 밀면 닫히지 않음(대화 스크롤)');
  const ib = await M.locator('#chatinp').boundingBox();
  await drag(ib.x + 10, ib.y + ib.height / 2, ib.x + W * 0.7, ib.y + ib.height / 2);
  ok(!(await closed()), '입력칸에서 시작한 밀기는 닫지 않음');
  await drag(W * 0.2, H * 0.45, W * 0.85, H * 0.45);
  ok(await closed(), '오른쪽으로 밀면 채팅창 닫힘');
  ok(await M.$eval('#chat', (e) => !e.style.transform && !e.style.transition), '닫힌 뒤 인라인 스타일 정리');
  ok(await M.$eval('#chatfab', (e) => getComputedStyle(e).display !== 'none'), '채팅 버튼 다시 보임');
  await M.tap('#chatfab'); await M.waitForTimeout(1200);
  ok(!(await closed()) && await M.$eval('#chat', (e) => getComputedStyle(e).visibility === 'visible'), '버튼으로 다시 열면 정상');
  // 66px(화면 17%)만 빠르게: 시험 환경의 터치 주입은 한 번에 수십 ms씩 걸려 '빠른 튕김'이 안 되므로, 페이지 안에서 터치 포인터 이벤트를 8ms 간격으로 직접 보낸다
  await M.evaluate(async ([x0, y]) => {
    const el = document.getElementById('chat'), ev = (type, x) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 77, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y }));
    ev('pointerdown', x0); for (let i = 1; i <= 3; i++) { await new Promise((r) => setTimeout(r, 8)); ev('pointermove', x0 + 22 * i); } ev('pointerup', x0 + 66);
  }, [W * 0.15, H * 0.5]); await M.waitForTimeout(700);
  ok(await closed(), '빠르게 튕기면 짧게 밀어도 닫힘');
  console.log('오류:', M.errs.join(' | ') || '없음'); ok(!M.errs.length, '페이지 오류 없음');

  const P = await client(b, be, 'WORK', 'P'); await P.setViewportSize({ width: 1440, height: 900 }); await open(P, 'home', 1500);
  // PC 채팅창: 마우스로 끌어도 닫히지 않음
  await P.evaluate(() => { if (document.body.classList.contains('chat-closed')) document.getElementById('chatfab').click(); }); await P.waitForTimeout(1200);
  const cb = await P.locator('#chatlog').boundingBox();
  await P.mouse.move(cb.x + 30, cb.y + 100); await P.mouse.down(); await P.mouse.move(cb.x + 300, cb.y + 100, { steps: 8 }); await P.mouse.up(); await P.waitForTimeout(500);
  ok(!(await P.evaluate(() => document.body.classList.contains('chat-closed'))), 'PC 채팅창은 마우스로 끌어도 닫히지 않음');
  console.log('오류:', P.errs.join(' | ') || '없음'); ok(!P.errs.length, 'PC 페이지 오류 없음');
  await b.close();
})();
