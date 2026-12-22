// 로그인 창(js/login.js): 어느 주소로 들어와도 이름 + 본인 PIN을 넣어야 들어옴, PIN 없는 선수는 새로 정함(가챠와 같은 gacha/{선수}.pinHash),
// 들어오면 홈, 내 페이지는 로그인한 선수부터(바꿔 볼 수 있고 다시 열면 본인), 가챠도 열린 상태, 다시 열면 바로 들어감, 떠난 뒤 30분 지나면 다시 물음,
// 지운 선수는 목록에 없음, 틀린 PIN 거절, 관리자 PIN 입장, 로그아웃, 휴대폰 가로 넘침 없음
const { chromium } = require('playwright'); const { makeSeed, client, device, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const H = (t) => require('crypto').createHash('sha256').update('naejeon:' + t).digest('hex');
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  seed.meta.find((x) => x.id === 'settings').pinHash = H('4321');
  const live = seed.players.filter((p) => !p.deleted).sort((a, c) => a.name.localeCompare(c.name, 'ko'));
  const P1 = live[0], P2 = live[1], GONE = live[live.length - 1];
  seed.players.find((p) => p.id === GONE.id).deleted = true;
  seed.gacha = [{ id: P2.id, pid: P2.id, pinHash: H(`gacha:${P2.id}:2468`), used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] }];
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const dev = (n, o = {}) => device(b, be, 'WORK', n, { login: true, ...o });
  const pickName = (p, id) => p.click(`.lg-names [data-lg="${id}"]`); // 2026-12-18: 이름은 칸 안의 버튼 한 번 누르기
  const gate = (p) => p.waitForSelector('#np-login .lg-names', { timeout: 15000 });
  const inside = (p) => p.waitForFunction(() => !document.getElementById('np-login') && document.querySelector('#presence .prh') && document.getElementById('main').innerText.length > 50, null, { timeout: 15000 });

  // 1) 페이지 주소로 바로 들어와도 로그인 창만
  const A = await client(b, be, 'WORK', 'A', { ctx: await dev('A') });
  await A.goto('https://site.test/?k=test#/rank'); await gate(A); await A.waitForTimeout(500);
  const v = await A.evaluate(() => ({ nav: document.querySelectorAll('#nav a').length, main: document.getElementById('main').innerText.replace('불러오는 중…', '').trim().length, names: [...document.querySelectorAll('.lg-names button')].map((x) => x.textContent) }));
  ok(!v.nav && !v.main, '주소(#/rank)로 들어와도 메뉴·본문 없이 로그인 창만: ' + JSON.stringify({ nav: v.nav, main: v.main }));
  ok(v.names.length === live.length - 1 && !v.names.includes(GONE.name), `등록된 선수만(지운 선수 제외) ${v.names.length}명`);
  const lob = await A.evaluate(() => ({ h: document.querySelector('#np-login h1')?.textContent, logo: !!document.querySelector('#np-login img'), sky: !!document.querySelector('#np-login .lg-sky .lg-world'), vis: [...document.querySelectorAll('.lg-names [data-lg]')].filter((b) => b.offsetParent).length, off: document.querySelector('.lg-pin').classList.contains('off') && document.getElementById('lg-go').disabled, boot: !!window.NP_BOOT }));
  ok(lob.h === '로그인 하시겠어요?' && !lob.logo && lob.sky && lob.vis === v.names.length && lob.off && !lob.boot, "2026-12-18: 로고 없이 '로그인 하시겠어요?' · 노을 하늘 · 이름 버튼이 모두 보임(한 번 누르기) · 고르기 전 PIN 줄 흐림 · 먹물 첫 연출 없음 " + JSON.stringify(lob));
  // 2) PIN 없는 선수: 이름 누르면 새 PIN 정하기(두 번), 다르면 거절
  await pickName(A, P1.id); await A.waitForSelector('#lg-p2');
  await A.fill('#lg-p', '1357'); await A.fill('#lg-p2', '1358'); await A.click('#lg-go'); await A.waitForTimeout(400);
  ok(!!(await A.$('#np-login')), '두 번 넣은 PIN이 다르면 거절');
  await A.fill('#lg-p2', '1357'); await A.click('#lg-go'); await inside(A);
  ok(await A.evaluate(() => /^#\/?$/.test(location.hash) && !!document.querySelector('#main .hm')), '들어오면 홈(처음 연 주소와 상관없이)');
  await A.waitForTimeout(800); ok(await A.evaluate((n) => localStorage.getItem('naejeon:nick') === n, P1.name) && Object.values(be.db.presence || {}).some((x) => x.nick === P1.name), '접속자 이름 = 로그인한 선수 이름(원래 닉네임 A 대신)');
  ok(be.db.gacha?.[P1.id]?.pinHash === H(`gacha:${P1.id}:1357`), '새 PIN은 가챠와 같은 본인 PIN으로 저장');
  // 3) 내 페이지 = 로그인한 선수, 바꿔 볼 수 있고 다시 열면 본인
  await A.goto('https://site.test/?k=test#/me'); await inside(A); await A.waitForSelector('.me-nm h1');
  ok((await A.innerText('.me-nm h1')).includes(P1.name), '내 페이지에 로그인한 선수(' + P1.name + ')');
  await A.click('[data-a=meSwitch]'); await A.click(`.me-pick [data-id="${P2.id}"]`); await A.waitForTimeout(400);
  ok((await A.innerText('.me-nm h1')).includes(P2.name) && !!(await A.$('.me-back')), '다른 선수로 바꿔 보기 + "나로" 버튼');
  await A.evaluate(() => (location.hash = '#/rank')); await A.waitForTimeout(400); await A.evaluate(() => (location.hash = '#/me')); await A.waitForSelector('.me-nm h1'); await A.waitForTimeout(300);
  ok((await A.innerText('.me-nm h1')).includes(P1.name), '내 페이지를 다시 열면 로그인한 선수가 먼저');
  // 4) 가챠도 그 선수로 열린 상태
  await A.evaluate(() => (location.hash = '#/gacha')); await A.waitForFunction(() => document.getElementById('main').innerText.length > 50); await A.waitForTimeout(1500);
  ok(!(await A.$('.gc-lock')), '가챠는 PIN을 다시 묻지 않음(로그인한 선수로 열림)');
  ok(!(await A.$('[data-a=gcLock]')), '로그인한 본인 가챠에는 잠그기 버튼 없음');
  // 5) 다시 열면 바로 들어감 / 떠난 뒤 30분 지나면 다시 물음
  await A.goto('https://site.test/?k=test#/players'); await inside(A);
  ok(await A.evaluate(() => location.hash === '#/players'), '로그인 유지 중엔 주소 그대로 바로 들어감');
  await A.evaluate(() => { const k = 'naejeon:login:test', s = JSON.parse(localStorage.getItem(k)); s.exp = Date.now() - 1000; localStorage.setItem(k, JSON.stringify(s)); document.dispatchEvent(new Event('visibilitychange')); });
  await A.waitForSelector('#np-login', { timeout: 5000 });
  ok(true, '열어 둔 화면도 30분 넘게 떠났다 돌아오면 다시 로그인 창');
  await pickName(A, P1.id); await A.waitForSelector('#lg-p'); await A.fill('#lg-p', '1357'); await A.click('#lg-go');
  await A.waitForFunction(() => !document.getElementById('np-login')); await A.waitForTimeout(300);
  ok(await A.evaluate(() => location.hash === '#/players' && document.getElementById('main').innerText.length > 50), '다시 로그인하면 보던 화면 그대로');
  const e1 = await A.evaluate(() => JSON.parse(localStorage.getItem('naejeon:login:test')).exp);
  ok(e1 > Date.now() + 29 * 60e3, '유지 시간은 30분(보고 있는 동안 1분마다 연장)');
  // 5-1) 내 페이지에서 PIN 바꾸기: 지금 PIN이 틀리면 거절, 맞으면 바뀌고(가챠 PIN도 같이) 로그인 유지, 다음엔 새 PIN으로
  await A.evaluate(() => (location.hash = '#/me')); await A.waitForSelector('.me-pin');
  await A.click('.me-pin'); await A.waitForSelector('#pcf');
  await A.fill('#pc-o', '0000'); await A.fill('#pc-n', '9753'); await A.fill('#pc-n2', '9753'); await A.click('#pcf .btn'); await A.waitForTimeout(500);
  ok(!!(await A.$('#pcf')) && be.db.gacha[P1.id].pinHash === H(`gacha:${P1.id}:1357`), 'PIN 바꾸기: 지금 PIN이 틀리면 거절');
  await A.fill('#pc-o', '1357'); await A.fill('#pc-n2', '9754'); await A.click('#pcf .btn'); await A.waitForTimeout(300);
  ok(!!(await A.$('#pcf')), '새 PIN 두 번이 다르면 거절');
  await A.fill('#pc-n2', '9753'); await A.click('#pcf .btn'); await A.waitForFunction(() => !document.getElementById('pcf'));
  ok(be.db.gacha[P1.id].pinHash === H(`gacha:${P1.id}:9753`), '맞으면 새 PIN으로 저장(가챠와 같은 PIN)');
  await A.reload(); await inside(A);
  ok(!(await A.$('#np-login')), 'PIN을 바꿔도 이 기기는 로그인 유지');
  await A.evaluate(() => (location.hash = '#/gacha')); await A.waitForTimeout(1500);
  ok(!(await A.$('.gc-lock')), '가챠도 새 PIN으로 열린 상태');
  // 6) 로그아웃
  await A.evaluate(() => (window.confirm = () => true)); await A.click('.sidefoot [data-a=logout]'); await gate(A);
  ok(await A.evaluate(() => !localStorage.getItem('naejeon:login:test')), '로그아웃 → 로그인 창');
  ok(!A.errs.length, 'A 오류 없음 ' + A.errs.join(' | '));

  // 7) PIN 있는 선수: 틀리면 거절, 맞으면 들어감 / 관리자 PIN 입장 / 휴대폰
  const M = await client(b, be, 'WORK', 'M', { ctx: await dev('M', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }) });
  await M.goto('https://site.test/?k=test#/auction'); await gate(M);
  ok(await M.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '휴대폰 로그인 창 가로 넘침 없음');
  await pickName(M, P2.id); await M.waitForSelector('#lg-p');
  await M.waitForTimeout(400); ok(!(await M.isVisible('#lg-p2')), 'PIN 있는 선수는 PIN 한 칸만');
  await M.fill('#lg-p', '1111'); await M.click('#lg-go'); await M.waitForTimeout(500);
  ok(!!(await M.$('#np-login #lg-p')), '틀린 PIN 거절');
  await M.fill('#lg-p', '2468'); await M.click('#lg-go'); await inside(M);
  ok(await M.evaluate(() => /^#\/?$/.test(location.hash)), '맞는 PIN → 홈');
  await M.click('#tabbar [data-p=more]'); await M.waitForTimeout(400); ok(!!(await M.$('.mm-foot [data-a=logout]')), '휴대폰 더보기 창에 로그아웃'); await M.keyboard.press('Escape'); await M.waitForTimeout(300);
  await M.goto('https://site.test/?k=test#/auction/room1/tok'); await M.waitForTimeout(800); await M.evaluate(() => localStorage.removeItem('naejeon:login:test')); await M.reload(); await gate(M);
  await pickName(M, P2.id); await M.waitForSelector('#lg-p'); await M.fill('#lg-p', '2468'); await M.click('#lg-go');
  await M.waitForFunction(() => !document.getElementById('np-login')); await M.waitForTimeout(500);
  ok(await M.evaluate(() => location.hash === '#/auction/room1/tok'), '경매 방 링크로 들어오면 로그인 뒤 그 경매 화면으로');
  await M.evaluate(() => localStorage.removeItem('naejeon:login:test')); await M.goto('https://site.test/?k=test#/recruit/join'); await M.reload(); await gate(M);
  await pickName(M, P2.id); await M.waitForSelector('#lg-p'); await M.fill('#lg-p', '2468'); await M.click('#lg-go');
  await M.waitForFunction(() => !document.getElementById('np-login')); await M.waitForTimeout(500);
  ok(await M.evaluate(() => location.hash.startsWith('#/recruit')), '내전 모집 링크로 들어오면 로그인 뒤 모집 화면으로: ' + await M.evaluate(() => location.hash));
  ok(!M.errs.length, 'M 오류 없음 ' + M.errs.join(' | '));
  // 8) 서버가 느릴 때(아침 휴대폰 등): 지난번 선수 버튼이 맨 위, 이 기기에 저장된 PIN 정보로 몇 초 안에 들어감(서버 답 20초 지연)
  const W = await client(b, be, 'WORK', 'W', { ctx: await dev('W', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }) });
  await W.addInitScript(() => { if (localStorage.getItem('__slow')) window.__fsSlowGet = 20000; });
  await W.goto('https://site.test/?k=test#/home'); await gate(W);
  await pickName(W, P2.id); await W.waitForSelector('#lg-p'); await W.fill('#lg-p', '2468'); await W.click('#lg-go'); await inside(W);
  await W.evaluate(() => { localStorage.removeItem('naejeon:login:test'); localStorage.setItem('__slow', '1'); }); await W.reload(); await gate(W);
  ok((await W.innerText('.lg-names .on').catch(() => '')).includes(P2.name), '지난번 선수가 미리 골라져 있음(' + P2.name + ') → PIN만 넣으면 됨');
  let t0 = Date.now(); await W.fill('#lg-p', '2468'); await W.click('#lg-go'); await W.waitForFunction(() => !document.getElementById('np-login'), null, { timeout: 10000 }); const tIn = Date.now() - t0;
  ok(tIn < 5500, `서버가 20초 늦어도 로그인 창이 뜬 뒤 ${tIn}ms 안에 들어감(이 기기에 저장된 PIN 정보)`);
  await W.evaluate(() => localStorage.removeItem('__slow'));
  ok(!W.errs.length, 'W 오류 없음 ' + W.errs.join(' | '));
  const Z = await client(b, be, 'WORK', 'Z', { ctx: await dev('Z') });
  await Z.goto('https://site.test/?k=test#/admin'); await gate(Z);
  await Z.click('#lg-adm'); await Z.fill('#lg-p', '9999'); await Z.click('#lg-go'); await Z.waitForTimeout(400);
  ok(!!(await Z.$('#np-login')) && /관리자 PIN이 맞지 않아요/.test(await Z.innerText('.lg-msg')), '틀린 관리자 PIN 거절(칸 안에 안내)');
  await Z.fill('#lg-p', '4321'); await Z.click('#lg-go'); await inside(Z);
  ok(await Z.evaluate(() => sessionStorage.getItem('naejeon:admin:test') !== null), '관리자 PIN으로 입장(관리자 상태)');
  // 9) 연출(가벼운 모드 끔): 노을 첫 화면 → PIN이 맞으면 칸이 가라앉고 카메라가 위로(밤하늘) → 약 3초 뒤 홈 · 이름 검색
  const b2 = await chromium.launch({ args: ['--disable-3d-apis'] }); // 여기는 WebGL을 못 쓰는 기기의 CSS 하늘(WebGL 하늘은 login_gl.js)
  const N = await client(b2, be, 'WORK', 'N', { ctx: await device(b2, be, 'WORK', 'N', { login: true }) }); await N.addInitScript(() => { localStorage.setItem('naejeon:lite', '0'); sessionStorage.removeItem('naejeon:welcomed'); }); // 처음 여는 것처럼(첫 화면 보이게)
  await N.goto('https://site.test/?k=test#/home'); await N.waitForTimeout(150);
  ok(await N.evaluate(() => document.getElementById('splash')?.classList.contains('dusk') || !!document.querySelector('#np-login.from-dusk')), '로그인 전 기기: 첫 화면이 먹물 대신 노을');
  await gate(N); await N.click(`.lg-names [data-lg="${P2.id}"]`); await N.waitForTimeout(200);
  ok(await N.evaluate((id) => document.querySelector('.lg-names .on')?.dataset.lg === id && !document.querySelector('.lg-pin').classList.contains('off') && document.activeElement?.id === 'lg-p', P2.id), '이름 한 번 누르기 → 골라지고 PIN 칸으로');
  await N.fill('#lg-p', '2468'); await N.click('#lg-go'); await N.waitForTimeout(400);
  const g1 = await N.evaluate(() => ({ go: document.getElementById('np-login')?.classList.contains('go'), y: getComputedStyle(document.querySelector('.lg-world')).transform }));
  await N.waitForTimeout(400); const ent = await N.evaluate(() => { const e = document.querySelector('#np-login .lg-enter'); return e && e.textContent === '입장합니다' && +getComputedStyle(e).opacity > 0.5; });
  ok(ent, "맞는 PIN → '입장합니다' 문구가 먼저 나옴");
  await N.waitForTimeout(1600); const y2 = await N.evaluate(() => getComputedStyle(document.querySelector('.lg-world')).transform);
  ok(g1.go && g1.y !== y2, '맞는 PIN → 카메라가 위로 올라가는 중(하늘이 내려감) ' + g1.y.slice(-12) + ' → ' + y2.slice(-12));
  await N.waitForFunction(() => !document.getElementById('np-login'), null, { timeout: 7000 });
  ok(await N.evaluate(() => !!document.querySelector('#main .hm')), '밤하늘이 걷히고 홈');
  ok(!N.errs.length, 'N 오류 없음 ' + N.errs.join(' | '));
  await b2.close(); await b.close();
  if (!process.exitCode) console.log('  모두 통과');
})();
