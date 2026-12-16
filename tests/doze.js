// 안 보는 탭 쉬기(2026-12-10, 읽기 줄이기)
//  · 탭을 3분 넘게 가려 두면(2026-12-16: 10분 → 3분) 실시간 구독을 끊음(store.doze) → 그사이 채팅·접속자 변화가 와도 이 탭 읽기 0
//  · 다시 보면 이어 받음(store.wake) → 그사이 온 채팅·바뀐 선수가 화면에 들어옴 · 설정(meta)은 쉬는 중에도 계속 받음
//  · 3분 안에 돌아오면 쉬지 않음 · 팀 경매 화면에서는 쉬지 않음
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const vis = (p, hidden) => p.evaluate((h) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
const reads = (be, col) => be.byCol['reads:' + col] || 0;
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A', { clock: true }), B = await client(b, be, 'WORK', 'B');
  await open(A, 'home', 1200); await open(B, 'home', 1200);
  const say = (t) => B.evaluate((t) => import('/js/social.js').then((m) => m.sysChat(t)), t);
  const dz = () => A.evaluate(() => import('/js/core.js').then(({ S }) => S.store.dozing()));
  const hasChat = (t) => A.evaluate((t) => import('/js/core.js').then(({ S }) => Object.values(S.store.data.chat || {}).some((m) => m.t === t)), t);

  // 1) 3분 안에 돌아오면 쉬지 않음
  await vis(A, true); await A.clock.runFor(2 * 60e3 + 30e3); await vis(A, false); await A.clock.runFor(6 * 60e3);
  ok(!(await dz()), '2분 30초 가렸다 돌아옴: 쉬지 않음');

  // 2) 3분 넘게 가리면 쉼 → 그사이 채팅·선수 변경이 와도 읽기 0
  const n0 = Object.values(be.listeners).filter((l) => l.ref.col === 'chat').length;
  await vis(A, true); await A.clock.runFor(3 * 60e3 + 2000);
  ok(await dz(), '3분 넘게 가림: 실시간 구독 쉼');
  const r0 = { chat: reads(be, 'chat'), players: reads(be, 'players'), presence: reads(be, 'presence') };
  await say('쉬는 중 채팅'); await B.waitForTimeout(400);
  const pid = Object.keys(be.db.players)[0];
  be.write('players', pid, { ...be.db.players[pid], memo: 'doze', upd: { __ts: Date.now() } }, true, 'Z');
  await A.waitForTimeout(600);
  ok(!(await hasChat('쉬는 중 채팅')), '쉬는 동안: 새 채팅을 받지 않음');
  ok(Object.values(be.listeners).filter((l) => l.ref.col === 'chat').length === n0 - 1, '쉬는 동안: 이 탭의 채팅 구독이 끊김(B는 그대로)');
  // meta(설정)는 계속 받음
  be.write('meta', 'settings', { ...(be.db.meta.settings || {}), dozeTest: 1 }, false, 'Z'); await A.waitForTimeout(500);
  ok(await A.evaluate(() => import('/js/core.js').then(({ S }) => S.store.data.meta?.settings?.dozeTest === 1)), '쉬는 동안에도 설정(meta)은 받음');

  // 3) 다시 보면 이어 받음
  await vis(A, false); await A.waitForTimeout(1200);
  ok(!(await dz()), '다시 봄: 쉬기 끝');
  ok(await hasChat('쉬는 중 채팅'), '다시 봄: 그사이 온 채팅이 들어옴');
  ok(await A.evaluate((id) => import('/js/core.js').then(({ S }) => S.store.data.players?.[id]?.memo === 'doze'), pid), '다시 봄: 그사이 바뀐 선수가 들어옴');
  await say('돌아온 뒤 채팅'); await A.waitForTimeout(600);
  ok(await hasChat('돌아온 뒤 채팅'), '다시 본 뒤 새 채팅은 실시간으로');
  console.log(`    (참고) 쉬는 동안·다시 볼 때 읽기: 채팅 ${reads(be, 'chat') - r0.chat} · 선수 ${reads(be, 'players') - r0.players} · 접속자 ${reads(be, 'presence') - r0.presence}`);

  // 4) 팀 경매 화면에서는 쉬지 않음
  await A.evaluate(() => (location.hash = '#/auction')); await A.waitForTimeout(800);
  await vis(A, true); await A.clock.runFor(11 * 60e3);
  ok(!(await dz()), '팀 경매 화면: 오래 가려도 쉬지 않음');
  await vis(A, false);
  ok(!A.errs.length, '페이지 오류 없음 ' + A.errs.join(' | ').slice(0, 200));
  await b.close();
})().catch((e) => { console.error(e); process.exitCode = 1; });
