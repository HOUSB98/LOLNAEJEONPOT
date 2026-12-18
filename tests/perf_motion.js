// 움직임·성능: ① 윈도 '애니메이션 효과'를 끈 PC(움직임 줄이기)에서 무한 반복 장식이 0.01ms로 덜덜 떨지 않고 멈춤
// ② 화면 밖 구역의 반복 장식은 멈추고(oos) · 홈 스킨 구는 화면을 떠나거나 창이 비활성이면 멈춤 ③ 자동 가벼운 모드: 꾸준히 버벅이면 켜지고, 부드러우면 안 켜짐
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const CHAMPS = () => { if (location.origin !== 'https://site.test') return; const CH = ['Ahri', 'Garen', 'Lux', 'Jinx', 'Yasuo', 'Lee Sin', 'Thresh', 'Ezreal', 'Zed', 'Leona']; localStorage.setItem('naejeon:champs4', JSON.stringify({ ver: '16.23.1', at: Date.now(), list: CH.map((n, i) => ({ id: n.replace(' ', ''), key: i + 1, name: n, tags: ['Mage'], img: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' })) })); };
const infinite = () => document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity && a.playState === 'running').length;
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const mk = async (name, opts = {}, init) => {
    const P = await client(b, be, 'WORK', name, { ctx: await device(b, be, 'WORK', name, opts) });
    await P.addInitScript(init || (() => localStorage.setItem('naejeon:lite', '0')));
    await P.addInitScript(CHAMPS); // 홈 스킨 구가 생기게 챔피언 목록(시험 환경은 라이엇 서버를 막아 둠)
    return P;
  };
  // ① 움직임 줄이기
  // 2026-12-18: 기기의 움직임 줄이기는 '가벼운 모드를 직접 끈(lite = 0)' 기기에선 무시 → 여기선 직접 고른 적 없는 기기로
  const R = await mk('R', { reducedMotion: 'reduce' }, () => localStorage.removeItem('naejeon:lite')); await open(R, 'home', 1200);
  ok(await R.evaluate(() => document.documentElement.classList.contains('rm') && NP_RM()), '움직임 줄이기 기기(가벼운 모드 직접 선택 없음): html.rm 켜짐');
  ok(await R.evaluate(infinite) === 0, '움직임 줄이기: 계속 도는 반복 애니메이션 0개(예전: 약 40개가 0.01ms로 반복)');
  const tf = await R.evaluate(() => new Promise((res) => { const el = document.querySelector('#main .hm-face i'), v = []; (function f() { v.push(getComputedStyle(el).transform + ' ' + el.style.backgroundPositionX); if (v.length < 8) setTimeout(f, 30 + Math.random() * 40); else res(v); })(); }));
  ok(new Set(tf).size === 1, '움직임 줄이기: 홈 스킨 구가 돌지 않고 한 자리에 고정: ' + tf[0]);
  await R.context().close();
  // ①-2 PC방: 윈도 애니메이션은 꺼져 있지만 사이트에서 가벼운 모드를 직접 끈 기기 → 효과를 그대로 보여 줌
  const R2 = await mk('R2', { reducedMotion: 'reduce' }); await open(R2, 'home', 1200);
  ok(await R2.evaluate(() => !document.documentElement.classList.contains('rm') && !NP_RM()) && await R2.evaluate(infinite) > 0, '움직임 줄이기 + 가벼운 모드 직접 끔: 사이트는 무시하고 효과 켜짐(반복 애니메이션 ' + await R2.evaluate(infinite) + '개)');
  await R2.evaluate(async () => (await import('/js/core.js')).setLite(true)); await R2.evaluate(async () => (await import('/js/core.js')).setLite(false));
  ok(await R2.evaluate(() => !document.documentElement.classList.contains('rm')), '가벼운 모드를 켰다 다시 끄면 그대로 효과 켜짐');
  await R2.context().close();
  // ② 화면 밖 장식 멈춤(2026-12-11 홈은 스크롤 없는 한 화면이라 긴 경기 기록 화면으로 확인)
  const A = await mk('A'); await open(A, 'matches', 1500);
  const st = await A.evaluate(() => { const list = [...new Set([...document.getElementById('main').children, ...document.querySelectorAll('#main .panel')])]; return list.map((e) => { const r = e.getBoundingClientRect(); return { far: r.top > innerHeight + 300 || r.bottom < -300, oos: e.classList.contains('oos') }; }); });
  ok(st.some((x) => x.far) && st.every((x) => x.far === x.oos), `화면 밖 구역에만 oos(${st.filter((x) => x.oos).length}/${st.length}개)`);
  const paused = await A.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.('.oos') && a.effect.getComputedTiming().iterations === Infinity).map((a) => a.playState));
  ok(paused.length === 0 || paused.every((p) => p === 'paused'), `화면 밖 반복 장식은 멈춤(${paused.length}개)`);
  // 홈 구: 첫 화면(제단)이 창에 꼭 맞고(카드는 아래로 스크롤 — 2026-12-14 소환의 제단) · 다른 화면으로 가면 구의 움직임 루프가 끝나고 · 돌아오면 다시 돎
  await open(A, 'home', 1200);
  const on = () => A.evaluate(async () => (await import('/js/home.js')).orbOn());
  ok(await on() && await A.evaluate(() => Math.abs(document.querySelector('#main .hm-hero').getBoundingClientRect().bottom - innerHeight) <= 22 && document.documentElement.scrollWidth <= innerWidth + 1), '홈: 구가 돌고, 첫 화면(제단)이 창에 꼭 맞음(가로 넘침 없음)');
  await A.evaluate(() => (location.hash = '#/rank')); await A.waitForTimeout(700);
  ok(!(await on()), '다른 화면으로 가면 구 루프가 스스로 멈춤(보이지 않는 홈이 계속 계산하지 않음)');
  await A.evaluate(() => (location.hash = '#/home')); await A.waitForTimeout(900);
  ok(await on(), '홈으로 돌아오면 다시 돎');
  const errs = [...A.errs]; await A.context().close();
  // ③ 자동 가벼운 모드(저장된 선택 없음, 코어 8개인 PC로 흉내)
  // 2026-12-17: 그래픽 카드 없이 그리는 환경(시험 브라우저 = SwiftShader)은 처음부터 가벼운 모드 → '그래픽 카드 있음'도 흉내
  const auto0 = () => { localStorage.removeItem('naejeon:lite'); Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }); Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 }); };
  const auto = () => { localStorage.removeItem('naejeon:lite'); Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }); Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 }); const g = WebGLRenderingContext.prototype.getParameter; WebGLRenderingContext.prototype.getParameter = function (k) { return k === 0x9246 ? 'ANGLE (NVIDIA GeForce)' : g.call(this, k); }; };
  const SW = await mk('SW', {}, auto0); await open(SW, 'home', 800);
  ok(await SW.evaluate(() => document.body.classList.contains('lite')), '그래픽 카드 없이 그리는 PC(소프트웨어 렌더링): 처음부터 가벼운 모드');
  await SW.context().close();
  const F = await mk('F', {}, auto); await open(F, 'home', 0);
  await F.waitForTimeout(9000);
  ok(!(await F.evaluate(() => document.body.classList.contains('lite'))), '부드러운 PC: 가벼운 모드가 저절로 켜지지 않음');
  errs.push(...F.errs); await F.context().close();
  const J = await mk('J', {}, auto); await open(J, 'home', 0);
  // 꾸준히 30fps 근처로 덜컥거리는 PC 흉내: 매 프레임 30~33ms 동안 일을 시킨다(예전 기준 40ms를 넘지 않는 끊김).
  // 실제 화면은 60Hz에 맞춰 20ms 일도 33ms 프레임이 되지만, 헤드리스 브라우저는 화면 주기에 안 맞춰 20ms면 약 45fps가 되므로 직접 30fps를 만든다
  await J.evaluate(() => { const spin = () => { const t = performance.now() + 30 + Math.random() * 3; while (performance.now() < t); requestAnimationFrame(spin); }; requestAnimationFrame(spin); });
  // 4초 뒤 재기 시작, 120프레임씩 두 번. 시험 기계가 바쁘면 프레임이 더 느려 한 번에 수 초 이상 걸리므로 켜질 때까지 최대 40초 기다린다
  await J.waitForFunction(() => document.body.classList.contains('lite'), null, { timeout: 40000, polling: 500 }).catch(() => {});
  ok(await J.evaluate(() => document.body.classList.contains('lite')), '꾸준히 30~40fps로 끊기는 PC: 가벼운 모드가 저절로 켜짐(예전 기준으로는 못 잡던 경우)');
  ok(!(await J.evaluate(() => localStorage.getItem('naejeon:lite'))), '자동으로 켠 것은 저장하지 않음(나중에 다시 판단)');
  errs.push(...J.errs);
  // 홈 구 쉬기: 창이 비활성(body.idle)이면 구가 멈췄다가, 돌아오면 이어서 돎 · 안 보이는 쪽 배경 그림은 확대 애니메이션을 멈춰 둠
  const O = await client(b, be, 'WORK', 'O'); await O.addInitScript(() => localStorage.setItem('naejeon:lite', '0')); await O.addInitScript(CHAMPS);
  await O.setViewportSize({ width: 1440, height: 900 }); await open(O, 'home', 2500);
  const rot = () => O.evaluate(async () => (await import('/js/home.js')).orbState().rotY);
  let r0 = await rot(); await O.waitForTimeout(600); const moving = (await rot()) !== r0;
  await O.evaluate(() => document.body.classList.add('idle')); await O.waitForTimeout(100); r0 = await rot(); await O.waitForTimeout(600); const still = (await rot()) === r0;
  await O.evaluate(() => document.body.classList.remove('idle')); r0 = await rot(); await O.waitForTimeout(600); const again = (await rot()) !== r0;
  ok(moving && still && again, `홈 구: 평소엔 돌고 · 창이 비활성이면 멈춤 · 돌아오면 이어서 돎(${[moving, still, again]})`);
  const hid = await O.evaluate(() => [...document.querySelectorAll('#main .hm-bg i:not(.on)')].map((e) => e.getAnimations().map((a) => a.playState).join()));
  ok(hid.length > 0 && hid.every((x) => !x || x === 'paused'), '안 보이는 쪽 배경 그림은 확대 애니메이션을 멈춰 둠: ' + JSON.stringify(hid));
  errs.push(...O.errs);
  console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
})();
