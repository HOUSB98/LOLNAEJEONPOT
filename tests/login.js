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
  const gate = (p) => p.waitForSelector('#np-login .lg-names', { timeout: 15000 });
  const inside = (p) => p.waitForFunction(() => !document.getElementById('np-login') && document.querySelector('#presence .prh') && document.getElementById('main').innerText.length > 50, null, { timeout: 15000 });

  // 1) 페이지 주소로 바로 들어와도 로그인 창만
  const A = await client(b, be, 'WORK', 'A', { ctx: await dev('A') });
  await A.goto('https://site.test/?k=test#/rank'); await gate(A); await A.waitForTimeout(500);
  const v = await A.evaluate(() => ({ nav: document.querySelectorAll('#nav a').length, main: document.getElementById('main').innerText.replace('불러오는 중…', '').trim().length, names: [...document.querySelectorAll('.lg-names button')].map((x) => x.textContent) }));
  ok(!v.nav && !v.main, '주소(#/rank)로 들어와도 메뉴·본문 없이 로그인 창만: ' + JSON.stringify({ nav: v.nav, main: v.main }));
  ok(v.names.length === live.length - 1 && !v.names.includes(GONE.name), `등록된 선수만(지운 선수 제외) ${v.names.length}명`);
  const lob = await A.evaluate(() => ({ cols: [...document.querySelectorAll('.lg-col .lg-ch')].map((x) => x.textContent.replace(/\d+$/, '')), av: document.querySelectorAll('.lg-names .lg-av').length, n: document.querySelectorAll('.lg-names [data-lg]').length }));
  ok(lob.cols.join() === '탑,정글,미드,원딜,서폿' && lob.av === lob.n, '로비형: 주 라인별 다섯 칸 + 선수마다 동그라미 초상 ' + JSON.stringify(lob));
  // 2) PIN 없는 선수: 이름 누르면 새 PIN 정하기(두 번), 다르면 거절
  await A.click(`.lg-names button[data-lg="${P1.id}"]`); await A.waitForSelector('#lg-p2');
  await A.fill('#lg-p', '1357'); await A.fill('#lg-p2', '1358'); await A.click('#lg-f .btn'); await A.waitForTimeout(400);
  ok(!!(await A.$('#np-login')), '두 번 넣은 PIN이 다르면 거절');
  await A.fill('#lg-p2', '1357'); await A.click('#lg-f .btn'); await inside(A);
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
  await A.click(`.lg-names button[data-lg="${P1.id}"]`); await A.waitForSelector('#lg-p'); await A.fill('#lg-p', '1357'); await A.click('#lg-f .btn');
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
  await M.click(`.lg-names button[data-lg="${P2.id}"]`); await M.waitForSelector('#lg-p');
  ok(!(await M.$('#lg-p2')), 'PIN 있는 선수는 PIN 한 칸만');
  await M.fill('#lg-p', '1111'); await M.click('#lg-f .btn'); await M.waitForTimeout(500);
  ok(!!(await M.$('#np-login #lg-p')), '틀린 PIN 거절');
  await M.fill('#lg-p', '2468'); await M.click('#lg-f .btn'); await inside(M);
  ok(await M.evaluate(() => /^#\/?$/.test(location.hash)), '맞는 PIN → 홈');
  await M.click('#tabbar [data-p=more]'); await M.waitForTimeout(400); ok(!!(await M.$('.mm-foot [data-a=logout]')), '휴대폰 더보기 창에 로그아웃'); await M.keyboard.press('Escape'); await M.waitForTimeout(300);
  await M.goto('https://site.test/?k=test#/auction/room1/tok'); await M.waitForTimeout(800); await M.evaluate(() => localStorage.removeItem('naejeon:login:test')); await M.reload(); await gate(M);
  await M.click(`.lg-names button[data-lg="${P2.id}"]`); await M.waitForSelector('#lg-p'); await M.fill('#lg-p', '2468'); await M.click('#lg-f .btn');
  await M.waitForFunction(() => !document.getElementById('np-login')); await M.waitForTimeout(500);
  ok(await M.evaluate(() => location.hash === '#/auction/room1/tok'), '경매 방 링크로 들어오면 로그인 뒤 그 경매 화면으로');
  await M.evaluate(() => localStorage.removeItem('naejeon:login:test')); await M.goto('https://site.test/?k=test#/recruit/join'); await M.reload(); await gate(M);
  await M.click(`.lg-names button[data-lg="${P2.id}"]`); await M.waitForSelector('#lg-p'); await M.fill('#lg-p', '2468'); await M.click('#lg-f .btn');
  await M.waitForFunction(() => !document.getElementById('np-login')); await M.waitForTimeout(500);
  ok(await M.evaluate(() => location.hash.startsWith('#/recruit')), '내전 모집 링크로 들어오면 로그인 뒤 모집 화면으로: ' + await M.evaluate(() => location.hash));
  ok(!M.errs.length, 'M 오류 없음 ' + M.errs.join(' | '));
  // 8) 서버가 느릴 때(아침 휴대폰 등): 지난번 선수 버튼이 맨 위, 이 기기에 저장된 PIN 정보로 몇 초 안에 들어감(서버 답 20초 지연)
  const W = await client(b, be, 'WORK', 'W', { ctx: await dev('W', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }) });
  await W.addInitScript(() => { if (localStorage.getItem('__slow')) window.__fsSlowGet = 20000; });
  await W.goto('https://site.test/?k=test#/home'); await gate(W);
  await W.click(`.lg-names button[data-lg="${P2.id}"]`); await W.waitForSelector('#lg-p'); await W.fill('#lg-p', '2468'); await W.click('#lg-f .btn'); await inside(W);
  await W.evaluate(() => { localStorage.removeItem('naejeon:login:test'); localStorage.setItem('__slow', '1'); }); await W.reload(); await gate(W);
  ok((await W.innerText('.lg-last').catch(() => '')).includes(P2.name), '지난번 선수 버튼이 맨 위(' + P2.name + ')');
  let t0 = Date.now(); await W.click('.lg-last'); await W.waitForSelector('#lg-p', { timeout: 10000 }); const tPick = Date.now() - t0;
  await W.fill('#lg-p', '2468'); t0 = Date.now(); await W.click('#lg-f .btn'); await W.waitForFunction(() => !document.getElementById('np-login'), null, { timeout: 10000 }); const tIn = Date.now() - t0;
  ok(tPick < 4000 && tIn < 1500, `서버가 20초 늦어도 이름 → PIN 칸 ${tPick}ms, 들어가기 ${tIn}ms`);
  await W.evaluate(() => localStorage.removeItem('__slow'));
  ok(!W.errs.length, 'W 오류 없음 ' + W.errs.join(' | '));
  const Z = await client(b, be, 'WORK', 'Z', { ctx: await dev('Z') });
  await Z.goto('https://site.test/?k=test#/admin'); await gate(Z);
  await Z.click('.lg-adm summary'); await Z.fill('#lg-ap', '9999'); await Z.click('#lg-af .btn'); await Z.waitForTimeout(400);
  ok(!!(await Z.$('#np-login')), '틀린 관리자 PIN 거절');
  await Z.fill('#lg-ap', '4321'); await Z.click('#lg-af .btn'); await inside(Z);
  ok(await Z.evaluate(() => sessionStorage.getItem('naejeon:admin:test') !== null), '관리자 PIN으로 입장(관리자 상태)');
  await b.close();
  if (!process.exitCode) console.log('  모두 통과');
})();
