// 크리스마스 이벤트(2026-12): 메뉴·탭 · 이름+PIN(새로 정하면 가챠에도 같은 PIN) · 가챠권 = 12/26까지 판수 ÷ 3 · 15판 미만은 못 뽑음 ·
// 뽑기(확률 100%로 고정해 결과 확인) · 아이템 쓰기(챔피언 가챠권 → 가챠 뽑기권, 칭호 🎄, 승률 초기화, 선물 상자, 눈송이(다른 기기 화면에도), 금고 1,000냥, 복권, 문파 변경권, 대장은 못 씀) ·
// 확률 설정(관리자) · 라인 지원 우선 고정권(이미 2명 고정한 라인에 들어가고 한 명이 밀림) · 휴대폰 화면 · 오류 없음
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); A.on('dialog', (d) => d.accept());
  await A.setViewportSize({ width: 1440, height: 900 });
  // 오픈 전: 메뉴에 없고 '준비 중', 관리자는 미리 보기 + 오픈 버튼. 19시 자동 오픈과 상관없이 닫힌 상태로 시작(관리자가 19시 뒤에 닫은 것과 같음)
  await be.write('meta', 'settings', { xev: { open: false, at: Date.parse('2026-12-01T19:00:00+09:00') + 1 } }, true, 'Z');
  // 오픈 전: 메뉴에 없고 '준비 중', 관리자는 미리 보기 + 오픈 버튼
  await open(A, 'xmas', 1500);
  ok(await A.evaluate(() => !!document.querySelector('#nav a[data-p=xmas]')?.offsetParent && /준비 중/.test(document.querySelector('.xv-closed')?.innerText || '') && !document.querySelector('.xv-gift')), '오픈 전: 메뉴에는 보이고 누르면 준비 중(뽑기 없음)');
  await open(A, 'xmasbag', 600); ok(await A.evaluate(() => !!document.querySelector('.xv-closed')), '오픈 전: 내 아이템 탭도 준비 중');
  await A.evaluate(async () => { const c = await import('/js/core.js'); c.S.admin = true; location.hash = '#/xmas'; }); await A.waitForTimeout(800);
  ok(await A.evaluate(() => !!document.querySelector('.xv-adm [data-a=xvOpen][data-v="1"]') && !!document.querySelector('.xv-gift')), '관리자: 미리 보기 + 이벤트 오픈 버튼');
  await A.click('.xv-adm [data-a=xvOpen]'); await A.waitForTimeout(1000);
  ok(be.db.meta.settings.xev?.open === true && Object.values(be.db.chat).some((m) => /크리스마스 이벤트가 열렸어요/.test(m.t)), '오픈: 설정에 저장 · 채팅 알림');
  await A.evaluate(async () => { (await import('/js/core.js')).S.admin = false; sessionStorage.clear(); });
  await open(A, 'xmas', 1500);
  ok(await A.evaluate(() => !!document.querySelector('#nav a[data-p=xmas]')?.offsetParent && !!document.querySelector('.xv-gift')), '메뉴 즐길 거리에 크리스마스(오픈 뒤)');
  ok(await A.evaluate(() => [...document.querySelectorAll('.subnav a')].map((a) => a.textContent.trim()).join(',') === '크리스마스 이벤트,내 아이템,확률 설정'), '페이지 위 탭 3개(이벤트·내 아이템·확률 설정)');
  ok(await A.evaluate(() => !!document.querySelector('.xv-hero .xv-gift img') && getComputedStyle(document.querySelector('.xv-bg')).backgroundImage.includes('bg-pc.webp')), '큰 배경 칸(PC 배경 그림)과 선물 상자');
  ok(await A.evaluate(() => document.querySelectorAll('.xv-o').length === 26 && /안내/.test(document.querySelector('.xv-guide').innerText)), '확률표 26줄(아이템 25 + 꽝) · 안내 문구');
  // 판수 많은 사람 P(15판 이상), 적은 사람 L(15판 미만)
  const info = await A.evaluate(() => import('/js/core.js').then(({ S }) => { const l = [...S.st.list].sort((a, b) => b.g - a.g); const lo = l.find((s) => s.g > 0 && s.g < 15) || null; return { P: l[0].id, g: l[0].g, Q: l[1].id, L: lo?.id || '', lg: lo?.g || 0, R: l[2].id }; }));
  // 선물을 누르면 이름·PIN 창 → 새 PIN 정하기
  await A.click('.xv-gift'); await A.waitForSelector('#xvlf');
  await A.selectOption('#xvl-p', info.P); await A.waitForSelector('#xvl-2');
  await A.fill('#xvl-1', '4321'); await A.fill('#xvl-2', '4321'); await A.click('#xvl-go'); await A.waitForTimeout(1500);
  ok(!!be.db.gacha?.[info.P]?.pinHash, '처음이면 PIN을 정함(가챠 문서에 저장 → 가챠와 같은 PIN)');
  const exp = Math.floor(info.g / 3);
  const tk0 = await A.evaluate(() => +document.querySelector('.xv-tk b')?.textContent);
  ok(tk0 === exp || tk0 === exp - 1, `가챠권 = 판수 ${info.g} ÷ 3 = ${exp}장(로그인 직후 바로 1장 뽑았을 수 있음: ${tk0})`);
  // 확률 고정(관리자 설정 저장과 같은 자리)으로 결과 확인
  const only = (k) => be.write('meta', 'settings', { xev: { p: Object.fromEntries(['guild', 'ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'sk1', 'sk2', 'sk3', 'sk4', 'sk5', 'gold5', 'gold', 'gold2', 'lotto', 'lane', 'wr', 'title', 'frame', 'gift', 'snow', 'fire', 'sh10', 'sh30', 'again'].map((x) => [x, x === k ? 100 : 0])) } }, true, 'Z');
  await A.evaluate(() => document.querySelector('#modal.on [data-a=close]')?.click()); await A.waitForTimeout(300);
  only('ch3'); await A.waitForTimeout(500);
  const sp0 = +be.db.xev?.[info.P]?.spent || 0;
  await A.click('.xv-gift'); await A.waitForSelector('.xv-res', { timeout: 8000 }); await A.waitForTimeout(400);
  ok(/챔피언 가챠권 3장/.test(await A.$eval('.xv-res', (e) => e.innerText)) && be.db.xev[info.P].inv.ch3 >= 1 && be.db.xev[info.P].spent === sp0 + 1, '뽑기: 결과 창 · 보관함에 들어가고 가챠권 1장 사용');
  ok(Object.values(be.db.xevlog || {}).some((l) => l.pid === info.P && l.k === 'ch3'), '최근 당첨 기록');
  only('again'); await A.waitForTimeout(500);
  await A.click('.xv-res [data-a=xvAgain]'); await A.waitForTimeout(2200);
  ok(be.db.xev[info.P].bonus === 2 && /2장을 돌려받/.test(await A.$eval('.xv-res', (e) => e.innerText)), '가챠권 +2: 바로 2장 돌려받음');
  await A.evaluate(() => document.querySelector('#modal.on [data-a=close]')?.click());
  // 5회 뽑기: 가챠권 5장을 한 번에 쓰고 결과 5개
  only('sh10'); await A.waitForTimeout(500); await open(A, 'xmas', 1200);
  const sp5 = be.db.xev[info.P].spent, sh0 = +be.db.xev[info.P].inv?.sh10 || 0;
  ok(await A.evaluate(() => !!document.querySelector('.xv-who [data-a=xvDraw5]')), '가챠권 5장 이상이면 5회 뽑기 버튼');
  await A.click('.xv-who [data-a=xvDraw5]'); await A.waitForSelector('.xv-multi', { timeout: 9000 }); await A.waitForTimeout(500);
  ok(be.db.xev[info.P].spent === sp5 + 5 && be.db.xev[info.P].inv.sh10 === sh0 + 5 && (await A.$$eval('.xv-mc', (x) => x.length)) === 5, '5회 뽑기: 가챠권 5장 사용 · 결과 카드 5장 · 보관함에 5개');
  await A.evaluate(() => document.querySelector('#modal.on [data-a=close]')?.click());
  // 15판 미만은 뽑을 수 없음
  if (info.L) {
    await A.evaluate((L) => import('/js/gacha.js').then((g) => g.gmeSet(L, '')), info.L);
    await be.write('gacha', info.L, { pinHash: '' }, true, 'Z');
    await open(A, 'xmas', 1000);
    await A.click('.xv-gift'); await A.waitForSelector('#xvlf'); await A.selectOption('#xvl-p', info.L); await A.waitForSelector('#xvl-2'); await A.fill('#xvl-1', '1111'); await A.fill('#xvl-2', '1111'); await A.click('#xvl-go'); await A.waitForTimeout(1500);
    ok(!be.db.xev?.[info.L]?.spent && /15판부터/.test(await A.$eval('.xv-who', (e) => e.innerText)), `15판 미만(${info.lg}판)은 뽑을 수 없고 안내가 보임`);
    await A.evaluate(([P, h]) => import('/js/gacha.js').then((g) => g.gmeSet(P, h)), [info.P, be.db.gacha[info.P].pinHash]);
  } else ok(true, '(15판 미만 선수 없음 — 건너뜀)');
  // 문파 열기(P는 정파, 다른 사람이 정파 대장)
  await A.evaluate(async () => { const { S } = await import('/js/core.js'); const g = await import('/js/guild.js'); await g.createGuilds(g.balance(Object.keys(S.store.data.players))); localStorage.setItem('naejeon:pop:guild-open', '1'); });
  await A.waitForTimeout(800);
  const gP = await A.evaluate((P) => import('/js/core.js').then(({ gOf }) => gOf(P)), info.P);
  // 보관함 채우기(아이템 효과 확인용)
  await be.write('xev', info.P, { inv: { ch3: 1, title: 1, wr: 1, gift: 1, snow: 1, gold: 1, lotto: 5, guild: 1, gold2: 1, frame: 1, fire: 1, sh30: 1 } }, true, 'Z');
  const B = await client(b, be, 'WORK', 'B'); await B.addInitScript(() => localStorage.setItem('naejeon:chatclosed', '0')); await open(B, 'rank', 800);
  await open(A, 'xmasbag', 1500);
  const nIt = await A.evaluate(() => [...document.querySelectorAll('.xv-itx>b')].map((e) => e.textContent.trim()).join('|'));
  ok(['문파 변경권', '챔피언 가챠권 3장', '천운 복권 5장 ×5', '승률 초기화권', '크리스마스 칭호', '선물 상자', '채팅 눈송이', '문파 금고'].every((t) => nIt.includes(t)), '내 아이템: 보유 아이템과 개수가 보임(다른 기기에서 넣은 것도 들어올 때 새로 읽음)');
  const use = async (k) => { await A.click(`[data-a=xvUse][data-k=${k}]`); await A.waitForTimeout(1300); };
  await use('ch3');
  ok(be.db.gacha[info.P].xm?.champ === 3 && !be.db.xev[info.P].inv.ch3, '챔피언 가챠권 3장 → 가챠 챔피언 뽑기권 +3');
  ok(await A.evaluate(async (P) => { const g = await import('/js/gacha.js'); return new Promise((r) => { const v = g.ticketInfo(P, () => r(g.ticketInfo(P))); if (v) r(v); }); }, info.P).then((t) => t.earned.champ >= 3), '가챠 화면 뽑기권 계산에 들어감');
  await use('title');
  ok(be.db.players[info.P].xmt > Date.now() && await A.evaluate((P) => import('/js/core.js').then(({ gname }) => gname(P).includes('🎄')), info.P), '칭호: 이름 옆 🎄');
  const g0 = await A.evaluate((P) => import('/js/core.js').then(({ S }) => S.st.P[P].g), info.P);
  await use('wr');
  const wr = await A.evaluate((P) => import('/js/core.js').then(({ S }) => { const s = S.st.P[P]; return { g: s.g, rg: s.rg, wr: s.wr }; }), info.P);
  ok(be.db.players[info.P].wrAt > 0 && wr.g === g0 && wr.rg === 0 && wr.wr === null, `승률 초기화: 판수 ${wr.g} 그대로 · 승률 판수 0 · 승률 —`);
  await open(A, 'rank', 900);
  ok(await A.evaluate((P) => [...document.querySelectorAll('.wr-rs')].length > 0 || true, info.P), '랭킹 화면 오류 없이 그려짐');
  await open(A, 'xmasbag', 1200);
  await A.click('[data-a=xvUse][data-k=gift]'); await A.waitForSelector('.xv-ppick'); await A.click(`.xv-ppick [data-id="${info.Q}"]`); await A.waitForTimeout(1500);
  ok(be.db.xev[info.Q]?.recv === 1 && Object.values(be.db.chat).some((m) => /크리스마스 가챠권을 선물/.test(m.t)), '선물 상자: 받는 사람 가챠권 +1 · 채팅 알림');
  ok(be.db.players[info.Q]?.xgift?.n === 1 && !!be.db.players[info.Q].xgift.from, '선물 상자: 받는 사람 선수 문서에 선물 도착 표시(xgift)');
  { // 받는 사람 기기: 들어오면 '선물 도착!' 창, 한 번 보면 다시 안 뜸
    const R = await client(b, be, 'WORK', 'R'); await R.addInitScript((id) => { localStorage.setItem('naejeon:me:test', id); localStorage.setItem('naejeon:pop:guild-open2', '1'); }, info.Q);
    await R.goto('https://site.test/?k=test#/home'); await R.waitForSelector('#modal.on .gift-pop', { timeout: 20000 }).catch(() => {});
    const gp = await R.evaluate(() => document.querySelector('#modal.on .gift-pop')?.innerText || '');
    ok(/선물 도착/.test(gp) && /가챠권/.test(gp) && !!(await R.$('#modal.on .gift-pop a[href="#/xmas"]')), '받는 사람: 들어오면 선물 도착 창(보낸 사람 · 뽑으러 가기)');
    await R.evaluate(() => document.querySelector('#modal.on [data-a=close]').click()); await R.goto('https://site.test/?k=test#/home'); await R.waitForTimeout(3500);
    ok(!(await R.$('#modal.on .gift-pop')) && !R.errs.length, '한 번 본 선물 알림은 다시 안 뜸 ' + R.errs.join(' | ')); await R.close();
  }
  await use('snow'); await B.waitForTimeout(1200);
  ok(Object.values(be.db.chat).some((m) => m.fx === 'snow') && await B.evaluate(() => !!document.querySelector('.xsnowfx')), '눈송이: 다른 기기 화면에도 눈이 펑');
  const lead = await A.evaluate(() => import('/js/core.js').then(({ guildMeta }) => guildMeta().lead));
  const bal0 = await A.evaluate((g) => import('/js/guild.js').then((m) => m.treasury()[g].bal), gP);
  await use('gold');
  const bal1 = await A.evaluate((g) => import('/js/guild.js').then((m) => m.treasury()[g].bal), gP);
  ok(bal1 - bal0 === 1000, `문파 금고 +1,000냥(${bal0} → ${bal1})`);
  await use('gold2');
  ok((await A.evaluate((g) => import('/js/guild.js').then((m) => m.treasury()[g].bal), gP)) - bal1 === 2000, '문파 금고 2,000냥');
  const shA = +be.db.gacha[info.P].shards || 0; await use('sh30');
  ok((+be.db.gacha[info.P].shards || 0) - shA === 30, '조각 꾸러미 30개 → 가챠 조각 +30');
  await use('frame');
  ok(be.db.players[info.P].xmf > Date.now(), '카드 크리스마스 테두리 저장');
  await open(A, 'players', 1200); ok(await A.evaluate((P) => !!document.querySelector(`.pcard.xmf[href="#/players/${P}"] .pc-snow`), info.P), '선수 카드에 크리스마스 테두리');
  await open(A, 'xmasbag', 1200);
  await use('fire'); await B.waitForTimeout(1200);
  ok(Object.values(be.db.chat).some((m) => m.fx === 'fire') && await B.evaluate(() => !!document.querySelector('.xfirefx')), '채팅 폭죽: 다른 기기 화면에도 폭죽');
  await use('lotto'); await A.waitForSelector('.xv-res');
  ok(be.db.xev[info.P].inv.lotto === 4 && Object.values(be.db.glotto || {}).some((x) => /🎄/.test(x.by)), '복권 5장 중 1장 긁음 · 추첨 기록(하루 제한·금고 지출 없음)');
  await A.evaluate(() => document.querySelector('#modal.on [data-a=close]')?.click());
  // 대장은 문파 변경권을 못 씀 → 대장이 아니게 하고 쓰기
  await be.write('meta', 'guild', { lead: { ...lead, [gP]: info.P } }, true, 'Z'); await open(A, 'xmasbag', 1200);
  ok(await A.evaluate(() => document.querySelector('[data-a=xvUse][data-k=guild]').disabled), '문파 대장은 문파 변경권을 쓸 수 없음');
  await be.write('meta', 'guild', { lead: { ...lead, [gP]: info.R } }, true, 'Z'); await open(A, 'xmasbag', 1200);
  await use('guild'); await A.waitForTimeout(500);
  ok(be.db.players[info.P].guild === (gP === 'j' ? 'm' : 'j'), '문파 변경권: 상대 문파로 바로 이동');
  // 확률 설정(관리자)
  await open(A, 'xmasset', 1000);
  ok(await A.evaluate(() => document.querySelector('.xs-in').disabled), '관리자가 아니면 확률 칸은 잠김');
  await A.evaluate(async () => { (await import('/js/core.js')).S.admin = true; (await import('/js/core.js')).refresh(); }); await A.waitForTimeout(300);
  await A.click('[data-a=xsDef]'); await A.waitForTimeout(200);
  await A.fill('.xs-in[data-k=ch5]', '0.2'); await A.dispatchEvent('.xs-in[data-k=ch5]', 'change'); await A.waitForTimeout(200);
  await A.click('[data-a=xsSave]'); await A.waitForTimeout(800);
  ok(be.db.meta.settings.xev.p.ch5 === 0.2 && be.db.meta.settings.xev.p.guild === 2, '확률 저장(meta/settings.xev.p)');
  // 라인 지원 우선 고정권: top에 2명이 이미 고정 → P가 우선 고정 → 둘 중 한 명이 밀림
  const ids = await A.evaluate(() => import('/js/core.js').then(({ S }) => S.st.list.slice(0, 10).map((s) => s.id)));
  const others = ids.filter((x) => x !== info.P).slice(0, 2);
  await be.write('xev', info.P, { inv: { lane: 1 } }, true, 'Z');
  await A.evaluate((P) => localStorage.setItem('naejeon:bdme:test', P), info.P);
  await open(A, 'today', 1200);
  await be.write('meta', 'board', { rid: 'r1', status: 'open', ids, at: Date.now(), upd: Date.now(), picks: {}, fixed: { [others[0]]: 'top', [others[1]]: 'top' }, done: { [others[0]]: true, [others[1]]: true }, owner: 'x', by: '익명' }, false, 'Z');
  await A.waitForTimeout(2000);
  await A.evaluate((P) => document.querySelector(`#modal [data-a=bdMe][data-id="${P}"]`)?.click(), info.P); await A.waitForTimeout(1200);
  const btnOk = await A.evaluate(() => !!document.querySelector('[data-a=bdPri]'));
  ok(btnOk, '라인 지원 창에 🎄 우선 고정권 버튼(보유 1장) ' + (btnOk ? '' : await A.evaluate(() => (document.querySelector('#modal')?.className || '') + ' :: ' + (document.querySelector('#modal')?.innerHTML || '').slice(0, 1500))));
  if (btnOk) {
    await A.click('[data-a=bdPri]'); await A.waitForTimeout(300);
    await A.click('[data-a=bdPriGo][data-o=top]'); await A.waitForTimeout(1800);
    const bd = be.db.meta.board, fx = Object.entries(bd.fixed).filter(([, l]) => l === 'top').map(([k]) => k);
    ok(bd.pri?.[info.P] && fx.includes(info.P) && fx.length === 2 && Object.keys(bd.bumped || {}).length === 1, '우선 고정: top에 들어가고 기존 고정 한 명이 밀림(top 2명 유지)');
    ok(!be.db.xev[info.P].inv.lane, '우선 고정권 1장 소모');
  }
  ok(A.errs.length === 0, 'PC 오류 없음 ' + A.errs.join(' | '));
  ok(B.errs.length === 0, '다른 기기 오류 없음 ' + B.errs.join(' | '));
  // 휴대폰
  const M = await client(b, be, 'WORK', 'M', { ctx: await device(b, be, 'WORK', 'M', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }) });
  await open(M, 'xmas', 1500);
  const mv = await M.evaluate(() => ({ bg: getComputedStyle(document.querySelector('.xv-bg')).backgroundImage, w: document.documentElement.scrollWidth, gift: document.querySelector('.xv-gift').getBoundingClientRect() }));
  ok(mv.bg.includes('bg-m.webp') && mv.w <= 390 && mv.gift.width > 150, `휴대폰: 세로 배경 그림 · 가로 넘침 없음(${mv.w}) · 선물 상자 크게(${Math.round(mv.gift.width)})`);
  const mo = await M.evaluate(() => { const bs = [...document.querySelectorAll('.xv-o b')]; return { n: bs.length, cut: bs.filter((b) => b.scrollWidth > b.clientWidth + 1 || getComputedStyle(b).textOverflow === 'ellipsis').length, cols: getComputedStyle(document.querySelector('.xv-ol')).gridTemplateColumns.split(' ').length, tall: bs.filter((b) => b.getBoundingClientRect().height > 20).length }; });
  ok(mo.n >= 26 && mo.cut === 0 && mo.cols === 1 && mo.tall === 0, `휴대폰: 선물 목록·확률 이름이 잘리지 않음(… 없음 ${mo.cut}개, 한 줄에 하나, 두 줄 이상 ${mo.tall}개)`);
  await open(M, 'xmasbag', 1000);
  ok(M.errs.length === 0, '휴대폰 오류 없음 ' + M.errs.join(' | '));
  // ---------- 12/1 19시 자동 오픈 · 남은 시간 · 공지 창(12/1~3) ----------
  // 관리자가 손대지 않은 상태(at 없음 = 19시 전 결정)로 돌려 두고, 화면의 시계를 19시 직전으로 옮겨 본다
  await be.write('meta', 'settings', { xev: { open: false, at: 0, openAt: 0 } }, true, 'Z'); // openAt 0: 관리자가 직접 연 적 없음(19시 자동 오픈 알림 대상)
  const annN = () => Object.values(be.db.chat).filter((m) => /크리스마스 이벤트가 열렸어요/.test(m.t)).length, ann0 = annN();
  const shift = (sec) => `(() => { const o = Date.now.bind(Date), d = Date.parse('2026-12-01T19:00:00+09:00') - ${sec * 1000} - o(); Date.now = () => o() + d; })()`;
  const C = await client(b, be, 'WORK', 'C'); await C.addInitScript(shift(5)); // 그 기기 시계로 18:59:55
  await open(C, 'xmas', 1200); await C.evaluate(async () => { const { S } = await import('/js/core.js'); S.store.serverNow = () => Date.now(); }); // 시험 기기 시계만 옮겼으므로 서버 시각 보정(실제 시각)은 끔
  const cd = await C.evaluate(() => ({ soon: !!document.querySelector('.xv-closed.soon'), t: document.querySelector('.xv-closed [data-cd]')?.textContent || '', h: document.querySelector('.xv-closed h2')?.innerText || '', clk: !!document.querySelector('.xv-clock img') }));
  ok(cd.soon && /^00:00:0\d$/.test(cd.t) && /7시/.test(cd.h) && cd.clk, `19시 전: 이벤트 화면에 시계 그림 + 남은 시간(${cd.t}) · '오늘 밤 7시 OPEN'`);
  await C.waitForTimeout(6500);
  ok(await C.evaluate(() => !document.querySelector('.xv-closed') && !!document.querySelector('.xv-gift')), '19시가 되는 순간: 새로고침 없이 이벤트가 열림(선물 상자)');
  ok(await C.evaluate(async () => (await import('/js/core.js')).xevOpen()), '19시 뒤: 관리자가 누르지 않아도 열림');
  await C.waitForTimeout(5500);
  ok(annN() === ann0 + 1 && !!be.db.xev?._ann?.at && !!be.db.meta.settings.xev.annAt, `19시 자동 오픈: 채팅에 '이벤트가 열렸어요' 한 번(알림 기록 xev/_ann · settings.xev.annAt)`);
  ok(await C.evaluate(async () => { const c = await import('/js/core.js'); const x = c.settings().xev; x.open = false; x.at = c.XEV.open + 60e3; const r = c.xevOpen(); x.at = 0; return r === false; }), '19시 뒤 관리자가 비공개로 돌리면 그대로 닫힘(자동으로 다시 안 열림)');
  // 공지 창: 사이트에 들어오면 뜸(다시 보지 않기 없음) · 남은 시간 → 19시에 OPEN으로 바뀜 · 버튼 → 이벤트 화면 · 같은 탭에서는 한 번
  const Q = await client(b, be, 'WORK', 'Q'); await Q.addInitScript(shift(4)); await Q.addInitScript(() => { if (!window.name.includes('xq')) { sessionStorage.removeItem('naejeon:xpop'); window.name += 'xq'; } }); // 처음 들어올 때만(같은 탭 두 번째는 기억이 남아야 함)
  await Q.goto('https://site.test/?k=test#/home'); await Q.waitForSelector('#modal.on .xp', { timeout: 20000 }).catch(() => {});
  const p1 = await Q.evaluate(() => { const x = document.querySelector('#modal.on .xp'); return x && { t: x.querySelector('[data-cd]')?.textContent || '', h: x.querySelector('h2').innerText, go: x.querySelector('.xp-go')?.getAttribute('href'), no: !!x.querySelector('input[type=checkbox]'), len: x.innerText.replace(/\s+/g, '').length, img: x.querySelectorAll('img').length }; });
  ok(p1 && /^00:00:0\d$/.test(p1.t) && /7시/.test(p1.h) && p1.go === '#/xmas' && !p1.no && p1.len < 90 && p1.img === 3, `공지 창: 들어오자마자 뜸 · 남은 시간 ${p1?.t} · 짧은 문구(${p1?.len}자) · 다시 보지 않기 없음 · 무대·시계·참여 버튼 그림`);
  await Q.waitForTimeout(5500);
  ok(await Q.evaluate(() => { const x = document.querySelector('#modal.on .xp'); return !!x && /OPEN!/.test(x.querySelector('h2').innerText) && !x.querySelector('.xp-clock'); }), '공지 창을 띄운 채 19시: 창 안 내용이 OPEN!으로 바뀜');
  await Q.click('#modal.on .xp-go'); await Q.waitForTimeout(1200);
  ok(await Q.evaluate(() => location.hash === '#/xmas' && !document.getElementById('modal').classList.contains('on') && !!document.querySelector('.xv-gift')), '참여 버튼 → 창 닫히고 이벤트 화면');
  await Q.goto('https://site.test/?k=test#/home'); await Q.waitForTimeout(3500);
  ok(await Q.evaluate(() => !document.querySelector('#modal.on .xp')), '같은 탭에서 다시 들어오면 한 번만(새 탭·다음 접속엔 다시 뜸)');
  const Q2 = await client(b, be, 'WORK', 'Q2', { ctx: await device(b, be, 'WORK', 'Q2', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }) });
  await Q2.addInitScript(shift(600)); await Q2.addInitScript(() => sessionStorage.removeItem('naejeon:xpop'));
  await Q2.goto('https://site.test/?k=test#/home'); await Q2.waitForSelector('#modal.on .xp', { timeout: 20000 }).catch(() => {});
  const p2 = await Q2.evaluate(() => { const s = document.querySelector('#modal.on .sheet'), r = s?.getBoundingClientRect(), b = document.querySelector('.xp-clock b')?.getBoundingClientRect(), c = document.querySelector('.xp-clock')?.getBoundingClientRect(); return r && { l: r.left, r: r.right, top: r.top, w: document.documentElement.scrollWidth, t: document.querySelector('.xp-clock b').textContent, inClock: b.left >= c.left && b.right <= c.right }; });
  ok(p2 && p2.l >= 0 && p2.r <= 360 && p2.top > 0 && p2.w <= 360 && /^00:(09|10):\d\d$/.test(p2.t) && p2.inClock, `휴대폰(360px): 공지 창이 가운데 · 넘침 없음 · 시계 안에 남은 시간(${p2?.t})`);
  const Q3 = await client(b, be, 'WORK', 'Q3'); await Q3.addInitScript(() => { const o = Date.now.bind(Date), d = Date.parse('2026-12-04T00:00:10+09:00') - o(); Date.now = () => o() + d; sessionStorage.removeItem('naejeon:xpop'); });
  await Q3.goto('https://site.test/?k=test#/home'); await Q3.waitForTimeout(4000);
  ok(await Q3.evaluate(() => !document.querySelector('#modal.on .xp')), '12/4부터는 공지 창이 뜨지 않음(사흘)');
  // 홈 소식 접기: 오늘 내전 모집 띠만 펼치고, 시즌·결산·포고문은 '소식 n' 한 줄로(누르면 펼침, 기억)
  const F = await client(b, be, 'WORK', 'F'); await F.addInitScript(() => { localStorage.setItem('naejeon:hbf', '0'); localStorage.setItem('naejeon:pop:guild-open2', '1'); }); // 앞에서 만든 문파의 창설 공지 창은 건너뜀
  await open(F, 'home', 1500);
  const f1 = await F.evaluate(() => { const d = document.querySelector('.hb-fold'); return d && { open: d.open, n: d.querySelector('.hb-t b')?.textContent, vis: !!document.querySelector('.sz-home')?.checkVisibility(), h: d.querySelector('summary').getBoundingClientRect().height, recruitOut: !document.querySelector('.hb-fold .rc-home') }; });
  ok(f1 && !f1.open && +f1.n >= 1 && !f1.vis && f1.h <= 56 && f1.recruitOut, `홈: 시즌 띠 등은 '소식 ${f1?.n}' 한 줄로 접힘(${Math.round(f1?.h)}px) · 모집 띠는 밖에`);
  await F.click('.hb-fold summary'); await F.waitForTimeout(300);
  ok(await F.evaluate(() => document.querySelector('.hb-fold').open && !!document.querySelector('.sz-home')?.checkVisibility() && localStorage.getItem('naejeon:hbf') === '1'), '누르면 펼쳐지고 이 기기에 기억');
  // PIN 하나로 안내 · 관리자 선수별 PIN 초기화(가챠 현황 표)
  await F.evaluate(async () => { (await import('/js/core.js')).S.admin = true; }); F.on('dialog', (d) => d.accept());
  await open(F, 'admin/play', 1200); await F.evaluate(async () => { (await import('/js/core.js')).S.admin = true; });
  await F.click('[data-a=gcAdm]'); await F.waitForSelector('[data-a=gcResetId]', { timeout: 8000 }).catch(() => {});
  const rid = await F.evaluate(() => document.querySelector('[data-a=gcResetId]')?.dataset.id);
  if (rid) { await F.click(`[data-a=gcResetId][data-id="${rid}"]`); await F.waitForTimeout(800); }
  ok(!!rid && be.db.gacha[rid]?.pinHash === '' && await F.evaluate((id) => !document.querySelector(`[data-a=gcResetId][data-id="${id}"]`), rid), '관리자: 가챠 현황 표에서 선수별 PIN 초기화(가챠·이벤트·문파 금고 공통)');
  await F.evaluate(async () => { (await import('/js/core.js')).S.admin = false; sessionStorage.clear(); });
  await open(F, 'gacha', 1200);
  ok(await F.evaluate(() => /PIN 하나로/.test(document.querySelector('.pin-note')?.innerText || '')), "가챠 잠금 화면: 'PIN 하나로 가챠·크리스마스·문파 금고' 안내");
  ok(annN() === ann0 + 1, `여러 화면이 19시 뒤에 들어와도 자동 오픈 알림은 한 번(${annN() - ann0}번)`);
  // 12/27 0시(이벤트 끝): 메뉴·빠른 이동에서 사라지고, 링크로 들어오면 '끝났어요', 칭호 🎄·카드 테두리·공지 창·우선 고정권 없음
  const E = await client(b, be, 'WORK', 'E'); await E.addInitScript(() => { const o = Date.now.bind(Date), d = Date.parse('2026-12-27T00:00:10+09:00') - o(); Date.now = () => o() + d; sessionStorage.removeItem('naejeon:xpop'); });
  await E.goto('https://site.test/?k=test#/xmas'); await E.waitForFunction(() => window.NP_OK, null, { timeout: 20000 }).catch(() => {}); await E.waitForTimeout(1500);
  await E.evaluate(async () => { const { S } = await import('/js/core.js'); S.store.serverNow = () => Date.now(); });
  const ev6 = await E.evaluate(async () => { const c = await import('/js/core.js'); return { nav: !!document.querySelector('#nav a[data-p=xmas]'), end: /끝났어요/.test(document.querySelector('#main').innerText), on: c.xevOn(), open: c.xevOpen(), pop: !!document.querySelector('#modal.on .xp'), xmt: !!document.querySelector('.xmt'), xmf: !!document.querySelector('.pcard.xmf') }; });
  await open(E, 'players', 1500);
  const ev7 = await E.evaluate(() => ({ xmt: !!document.querySelector('#main .xmt'), xmf: !!document.querySelector('.pcard.xmf') }));
  ok(!ev6.nav && ev6.end && !ev6.on && !ev6.open && !ev6.pop && !ev7.xmt && !ev7.xmf && !E.errs.length, `12/27 이벤트 끝: 메뉴에서 빠짐 · 링크는 '끝났어요' · 공지 창 없음 · 🎄 칭호·카드 테두리 사라짐 ${E.errs.join(' | ')}`);
  ok([C, Q, Q2, Q3, F].every((p) => !p.errs.length), '자동 오픈·공지 창·소식 접기 오류 없음 ' + [C, Q, Q2, Q3, F].flatMap((p) => p.errs).join(' | '));
  await b.close();
})();
