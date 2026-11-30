// 가볍게(2026-11-30): ① 손을 안 대면(시험에선 1.5초, 실제 20초) 계속 도는 장식만 멈추고 만지면 이어서 돎, 한 번 반짝 효과·경매·팀 구성 화면은 그대로
// ② 썰매 비행 중 매 프레임 배치 계산(getBoundingClientRect) 없음 ③ 챔피언 티어표·문파 화면 아래 칸은 가까워질 때 그림(content-visibility), 뒤로 가기 위치 복원
// ④ 쓰지 않는 옛 meta 문서(live·serverClock·reveal)는 구독하지 않음 ⑤ 접속 신호 15분·표시 17분
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const loops = () => document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).reduce((o, a) => ((o[a.playState] = (o[a.playState] || 0) + 1), o), {});
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b); const now = Date.now();
  seed.meta.push({ id: 'live', by: 'x', at: now }, { id: 'serverClock', at: now }, { id: 'reveal', at: now, blue: [], red: [] });
  seed.presence.push({ id: 'p16', nick: '십육분전', at: now - 16 * 60e3 }, { id: 'p18', nick: '십팔분전', at: now - 18 * 60e3 });
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A');
  await A.addInitScript(() => { localStorage.setItem('naejeon:lite', '0'); localStorage.setItem('naejeon:xmas', '1'); window.NP_REST_MS = 1500; });
  await A.setViewportSize({ width: 1440, height: 900 });
  // ① 손을 안 대면 장식 멈춤
  await open(A, 'home', 300);
  const run0 = await A.evaluate(loops);
  ok((run0.running || 0) > 5 && !(await A.evaluate(() => document.body.classList.contains('rest'))), `처음엔 장식이 돎(반복 ${run0.running || 0}개)`);
  await A.waitForTimeout(2200);
  const r1 = await A.evaluate(() => ({ rest: document.body.classList.contains('rest'), ...(() => { const o = {}; document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).forEach((a) => (o[a.playState] = (o[a.playState] || 0) + 1)); return o; })() }));
  ok(r1.rest && (r1.running || 0) <= 1 && r1.paused >= run0.running, `가만히 두면 반복 장식이 멈춤(멈춤 ${r1.paused}·도는 것 ${r1.running || 0} — 타이핑 중 새로 생긴 커서는 5초 안에 멈춤)`);
  // 멈춘 동안 새로 생긴 한 번 반짝 효과는 그대로 돈다
  const once = await A.evaluate(async () => { const el = document.createElement('i'); document.body.appendChild(el); const a = el.animate([{ opacity: 0 }, { opacity: 1 }], 600); await new Promise((r) => setTimeout(r, 100)); const s = a.playState; el.remove(); return s; });
  ok(once === 'running', '멈춘 동안에도 한 번 반짝 같은 짧은 효과는 그대로 돎');
  await A.mouse.move(300, 300); await A.mouse.move(320, 310); await A.waitForTimeout(150);
  const r2 = await A.evaluate(() => ({ rest: document.body.classList.contains('rest'), run: document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity && a.playState === 'running').length }));
  ok(!r2.rest && r2.run >= (run0.running || 0) - 2, `마우스를 움직이면 바로 이어서 돎(${r2.run}개)`);
  // 다시 멈춘 뒤 화면을 다시 그려도(새 장식이 생겨도) 5초 안에 멈춤
  await A.waitForTimeout(2000);
  await A.evaluate(async () => { const { refresh } = await import('/js/core.js'); refresh(); });
  await A.waitForTimeout(5600);
  ok(await A.evaluate(() => document.body.classList.contains('rest') && document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity && a.playState === 'running' && a.effect.target?.isConnected).length === 0), '멈춘 동안 다시 그려져 새로 생긴 장식도 곧 멈춤');
  await A.keyboard.press('Shift'); await A.waitForTimeout(100);
  ok(!(await A.evaluate(() => document.body.classList.contains('rest'))), '키보드를 눌러도 깨어남');
  // 경매·팀 구성 화면은 지켜보는 화면이라 멈추지 않음
  for (const p of ['auction', 'today']) {
    await A.evaluate((p) => (location.hash = '#/' + p), p); await A.waitForTimeout(2600);
    ok(!(await A.evaluate(() => document.body.classList.contains('rest'))), `${p === 'auction' ? '경매' : '팀 구성'} 화면은 가만히 있어도 멈추지 않음`);
  }
  // ② 썰매 비행: 매 프레임 배치 계산 없이 위치를 계산
  await A.evaluate(() => (location.hash = '#/rank')); await A.mouse.move(10, 10); await A.waitForTimeout(400);
  const fly = await A.evaluate(async () => {
    let n = 0; const o = Element.prototype.getBoundingClientRect; Element.prototype.getBoundingClientRect = function () { if (this.closest?.('#xflyby')) n++; return o.call(this); };
    (await import('/js/xmas.js')).flyBy(); // 보통은 90초마다
    const el = document.getElementById('xflyby'); await new Promise((r) => setTimeout(r, 1500));
    let moved = false; const c = el?.querySelector('canvas'); if (c) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 16) if (d[i]) { moved = true; break; } }
    Element.prototype.getBoundingClientRect = o; return { seen: !!el, n, moved };
  });
  ok(fly.seen && fly.n === 0 && fly.moved, `지나가는 썰매: 매 프레임 getBoundingClientRect 없이 금빛 가루를 뿌림(나타남 ${fly.seen}, 호출 ${fly.n}, 가루 ${fly.moved})`);
  ok(A.errs.length === 0, '오류 없음 ' + A.errs.join(' | '));
  // ④ 옛 meta 문서 구독 안 함
  const meta = await A.evaluate(async () => Object.keys((await import('/js/core.js')).S.store.data.meta).sort());
  ok(!meta.includes('live') && !meta.includes('serverClock') && !meta.includes('reveal') && ['settings', 'luck', 'scorelog', 'kicks'].every((k) => meta.includes(k)), '옛 meta 문서(live·serverClock·reveal)는 안 받고 나머지는 그대로: ' + meta.join(','));
  const w0 = be.byCol['reads:meta'] || 0;
  await be.write('meta', 'live', { by: 'y', at: Date.now() }, false, 'Z'); await A.waitForTimeout(400);
  ok((be.byCol['reads:meta'] || 0) === w0, '옛 문서가 바뀌어도 읽기 0');
  await be.write('meta', 'luck', { miss: { a: 1 } }, false, 'Z'); await A.waitForTimeout(400);
  ok((be.byCol['reads:meta'] || 0) > w0 && (await A.evaluate(async () => (await import('/js/core.js')).S.store.data.meta.luck.miss.a)) === 1, '쓰는 문서는 그대로 실시간 반영');
  // ⑤ 접속 표시 17분
  const names = await A.evaluate(() => [...document.querySelectorAll('#presence [data-nick]')].map((e) => e.dataset.nick).join(','));
  const pre = await A.evaluate(async () => Object.keys((await import('/js/core.js')).S.store.data.presence));
  ok(pre.includes('p16') && pre.includes('p18'), '처음 읽을 때 20분 안의 접속 기록을 받음');
  ok(await A.evaluate(async () => { const s = await import('/js/social.js'); return typeof s.renderPresence === 'function'; }), '접속자 목록 그리기 정상');
  await A.evaluate(() => { const b = document.querySelector('#presence [data-a=presList]'); b && b.click(); }); await A.waitForTimeout(300);
  const names2 = await A.evaluate(() => [...document.querySelectorAll('[data-nick]')].map((e) => e.dataset.nick));
  ok(names2.includes('십육분전') && !names2.includes('십팔분전'), `16분 전 신호는 접속 중, 18분 전은 나감(${names.length ? '' : ''}${names2.filter((n) => /분전/.test(n)).join(',') || '없음'})`);
  await A.context().close();
  // ③ 휴대폰: 챔피언 티어표·뒤로 가기 위치 복원
  const M = await client(b, be, 'WORK', 'M', { ctx: await device(b, be, 'WORK', 'M', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }) });
  await open(M, 'champs', 600);
  ok(await M.evaluate(() => getComputedStyle(document.querySelector('#main>.tiers')).contentVisibility === 'auto'), '챔피언 티어표: 화면에 가까워질 때 그림(content-visibility)');
  await M.evaluate(() => document.querySelector('#chtb').closest('.tw').scrollIntoView({ block: 'start', behavior: 'instant' })); await M.waitForTimeout(500);
  const before = await M.evaluate(() => ({ y: Math.round(scrollY), top: Math.round(document.querySelector('#chtb tr').getBoundingClientRect().top) }));
  await M.evaluate(() => (location.hash = '#/players')); await M.waitForTimeout(700);
  await M.goBack(); await M.waitForTimeout(1200);
  const after = await M.evaluate(() => ({ y: Math.round(scrollY), top: Math.round(document.querySelector('#chtb tr').getBoundingClientRect().top), cv: getComputedStyle(document.querySelector('#main>.tiers')).contentVisibility }));
  ok(Math.abs(after.y - before.y) <= 2 && Math.abs(after.top - before.top) <= 2, `뒤로 가기: 보던 위치 그대로(${before.y}→${after.y}, 표 첫 줄 ${before.top}→${after.top})`);
  ok(after.cv === 'auto', '돌아온 뒤 다시 나중에 그리기로(1초 안)');
  await M.evaluate(() => (location.hash = '#/rank')); await M.waitForTimeout(500);
  ok(M.errs.length === 0, '휴대폰 오류 없음 ' + M.errs.join(' | '));
  await b.close();
})();
