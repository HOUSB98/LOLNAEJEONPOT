// 홈(2026-12-14 '소환의 제단'): 첫 화면(.hm-hero)이 창을 꽉 채움 — 구 + 양옆 계기판(넓은 PC) + 지금 할 일 + 소식 한 줄, 아래로 내리면 오늘의 내전 · 지난 경기 · 시즌 순위 · 연승 중 카드
// ① 여러 화면 크기에서: 첫 화면이 창 높이에 딱 맞음 · 가로 넘침 없음 · 구역끼리 겹치지 않음 · 카드는 첫 화면 아래 · 글자가 잘리지 않음(말줄임표만 허용)
// ② 상태: 예정 없음 → 모집 중(카드·버튼) → 누가 참가하면 그 칸만 톡 + '이름 참가!' · 버튼 바뀌면 한 번 툭 · 새 경기 저장되면 이긴 팀 색 빛 + 지난 경기 카드 뒤집힘
// ③ 구(스킨 한 장이 꽉): 마우스로 끌면 돌고, 누르면 다음 스킨(구 안·배경·이름표) · 첫 진입 연출은 한 번만 · 움직임 줄이기/가벼운 모드에서도 같은 배치
const { chromium, devices } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const SHOT = process.env.SHOT;
// 배치 측정(브라우저 안에서): 주요 구역 사각형 · 겹침 · 잘린 글자
const measure = () => {
  const R = (q) => { const e = document.querySelector('#main ' + q); if (!e || !e.checkVisibility()) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const box = { top: R('.hm-top'), sl: R('.hm-side.l'), sph: R('.hm-sph'), cap: R('.hm-cap'), sr: R('.hm-side.r'), act: R('.hm-act'), nt: R('.hm-nt'), cue: R('.hm-cue') };
  const deck = ['.hm-day', '.hm-last', '.hm-top5', '.hm-hotc'].map(R), hero = R('.hm-hero');
  const tight = !!document.querySelector('#main .hm-orb.tight');
  const over = [], keys = Object.keys(box).filter((k) => box[k]);
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = box[keys[i]], b = box[keys[j]], pair = keys[i] + '/' + keys[j];
    if (tight && pair === 'sph/cap') continue; // 낮은 화면: 이름표를 구 아래쪽에 일부러 겹침
    const ix = Math.min(a.r, b.r) - Math.max(a.l, b.l), iy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    if (ix > 1 && iy > 1) over.push(pair + ` ${Math.round(ix)}×${Math.round(iy)}`);
  }
  // 둥근 구는 사각형보다 작다: 구 사각형과 카드가 겹치면 원과의 거리로 다시 본다
  const realOver = over.filter((o) => { const [p] = o.split(' '); if (!/^(sl|sr)\/sph$|^sph\/(sl|sr|act|nt|cue)$/.test(p)) return true; const k = p.split('/').find((x) => x !== 'sph'), s = box.sph, c = box[k], cx = (s.l + s.r) / 2, cy = (s.t + s.b) / 2, rad = s.w * 0.47, nx = Math.max(c.l, Math.min(cx, c.r)), ny = Math.max(c.t, Math.min(cy, c.b)); return Math.hypot(nx - cx, ny - cy) < rad; });
  const tb = document.getElementById('tabbar'), tbh = tb && getComputedStyle(tb).display !== 'none' ? tb.getBoundingClientRect().height : 0;
  const out = keys.filter((k) => { const b = box[k]; return b.l < -1 || b.r > innerWidth + 1 || b.b > innerHeight - tbh + 1; });
  // 아래 카드: 모두 있고 첫 화면 아래에서 시작 · 서로 겹치지 않음
  if (deck.some((d) => !d)) out.push('카드 없음');
  else { if (deck.some((d) => d.t < hero.b - 1)) out.push('카드가 첫 화면 안'); for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const a = deck[i], b = deck[j]; if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1) over.push('카드' + i + '/' + j); } }
  const cut = [];
  document.querySelectorAll('#main .hm *').forEach((e) => {
    if (!e.checkVisibility() || e.closest('.hm-face,.hm-bg,.hm-float,svg,canvas,.hm-ntv>:not(.on)')) return;
    const cs = getComputedStyle(e); if (cs.textOverflow === 'ellipsis') return;
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
    if (e.scrollWidth > e.clientWidth + 1 && cs.overflow !== 'visible' && e.clientWidth > 0) cut.push(e.className + ':' + e.textContent.trim().slice(0, 14));
  });
  const se = document.scrollingElement;
  return { box, over: realOver, out, cut, sh: se.scrollHeight, ih: innerHeight, hb: Math.round(hero.b + tbh), sw: se.scrollWidth - innerWidth, d: Math.round(box.sph?.w || 0), face: (() => { const f = document.querySelector('#main .hm-face'), r = f?.getBoundingClientRect(); return f ? Math.round(r.width) : 0; })(), tight };
};
// 시험 환경은 라이엇 서버(ddragon)를 막아 둔다 → 챔피언 목록은 저장해 둔 것처럼 넣고, 그림 요청은 작은 색 그림으로 답한다(실제 서버 요청 없음)
const CH = ['Ahri', 'Braum', 'Corki', 'Draven', 'Gragas', 'Garen', 'Lux', 'Jinx', 'Yasuo', 'Zed', 'Ezreal', 'LeeSin', 'Thresh', 'Leona', 'Lulu', 'Annie', 'Ashe', 'Akali', 'Vayne', 'Teemo', 'Nami', 'Sona', 'Riven', 'Fiora', 'Katarina', 'Kayn', 'Viego', 'Sett', 'Yone', 'Seraphine', 'Senna', 'Pyke', 'Rakan', 'Xayah', 'Zoe', 'Neeko', 'Sylas', 'Qiyana', 'Aphelios', 'Samira'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAGklEQVR4nGNgGAWjYBSMglEwCkbBKBgFgwYAAJEAAZ9ZtDsAAAAASUVORK5CYII=', 'base64');
const champs = async (P) => {
  await P.addInitScript((CH) => { if (location.origin !== 'https://site.test') return; localStorage.setItem('naejeon:champs4', JSON.stringify({ ver: '16.23.1', at: Date.now(), list: CH.map((id, i) => ({ id, key: i + 1, name: id + '한', tags: ['Mage'], img: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' })) })); }, CH);
  await P.route(/ddragon\.leagueoflegends\.com\/.*\.(png|jpg)/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
};
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const errs = [];
  // ① 화면 크기별 배치
  const sizes = [
    ['PC 1366×768', { viewport: { width: 1366, height: 768 } }],
    ['PC 1920×1080', { viewport: { width: 1920, height: 1080 } }],
    ['PC 1280×650', { viewport: { width: 1280, height: 650 } }],
    ['PC 1024×700', { viewport: { width: 1024, height: 700 } }],
    ['PC 1366 채팅 열림', { viewport: { width: 1366, height: 768 } }, true],
    ['iPhone 13', { ...devices['iPhone 13'] }],
    ['휴대폰 360×640', { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true }],
    ['휴대폰 320×568', { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true }],
    ['태블릿 820×1180', { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true }],
  ];
  for (const [name, opt, chat] of sizes) {
    const P = await client(b, be, 'WORK', 'L' + name.length, { ctx: await device(b, be, 'WORK', 'L', opt) });
    await champs(P); if (chat) await P.addInitScript(() => localStorage.setItem('naejeon:chatclosed', '0'));
    await open(P, 'home', 1600);
    const m = await P.evaluate(measure);
    ok(Math.abs(m.hb - m.ih) <= 22 && m.sh > m.ih && m.sw <= 1, `${name}: 첫 화면이 창 높이에 맞음(첫 화면 끝 ${m.hb} / 창 ${m.ih}) · 아래 카드는 내려서 · 가로 넘침 없음`);
    ok(!m.over.length && !m.out.length, `${name}: 구역 겹침 없음·화면 안(구 지름 ${m.d}px${m.tight ? ', 이름표 겹침 모드' : ''})` + (m.over.length || m.out.length ? ' ' + JSON.stringify({ over: m.over, out: m.out }) : ''));
    ok(!m.cut.length, `${name}: 잘린 글자 없음` + (m.cut.length ? ' ' + m.cut.join(' | ') : ''));
    ok(m.d >= (m.ih < 600 ? 140 : 170) && Math.abs(m.face - m.d * 0.909) <= 2, `${name}: 구가 충분히 크고 스킨 그림이 구 안을 꽉 채움(구 ${m.d}px · 그림 ${m.face}px)`);
    if (SHOT) await P.screenshot({ path: `${SHOT}/home_${name.replace(/\W+/g, '_')}.png` });
    errs.push(...P.errs); await P.context().close();
  }
  // ② 상태 변화 + 실시간 연출(PC, 움직임 켬)
  const ids = seed.players.map((p) => p.id);
  const A = await client(b, be, 'WORK', 'A'); await A.addInitScript(() => localStorage.setItem('naejeon:lite', '0')); await champs(A);
  await A.setViewportSize({ width: 1440, height: 900 }); await open(A, 'home', 1500);
  const intro1 = await A.evaluate(() => document.querySelector('#main .hm').classList.contains('intro'));
  ok(!!(await A.$('#main .hm-day.stx')) && /팀 구성하기/.test(await A.$eval('#main .hm-go', (e) => e.innerText)), '예정 없음: 오늘의 내전 "예정 없음", 지금 할 일 "팀 구성하기"');
  await A.evaluate(async (ids) => { const { S } = await import('/js/core.js'); const t = Date.now(), list = {}; ids.slice(0, 4).forEach((id, i) => (list[id] = { n: S.st.P[id].name, pid: id, by: 'x', at: t - 9000 + i })); await S.store.tx('meta', 'recruit', () => ({ when: t + 3 * 3600e3, at: t, by: 'x', list })); }, ids.slice(1));
  await A.waitForTimeout(900);
  const s1 = await A.evaluate(() => ({ st: document.querySelector('#main .hm-day').className, big: document.querySelector('#main .hm-day .hm-big').innerText.replace(/\s/g, ''), go: document.querySelector('#main .hm-go').innerText.replace(/\s+/g, ' '), h: document.querySelector('#main .hm-go').getAttribute('href'), nudge: document.querySelector('#main .hm-go').classList.contains('nudge') }));
  ok(/st0/.test(s1.st) && s1.big === '4/10' && /내전 참가하기/.test(s1.go) && /4\/10명/.test(s1.go) && s1.h === '#/recruit', '모집이 열리면 카드 4/10 · 버튼 "내전 참가하기 · 4/10명" → 모집 화면: ' + JSON.stringify(s1));
  ok(s1.nudge, '버튼 내용이 바뀌면 한 번 툭(nudge)');
  const orb0 = await A.evaluate(() => (window.__orb = document.querySelector('#main .hm-orb')) && true);
  await A.evaluate(async (id) => { const { S } = await import('/js/core.js'); await S.store.tx('meta', 'recruit', (r) => ({ ...r, list: { ...r.list, [id]: { n: S.st.P[id].name, pid: id, by: 'c', at: Date.now() } } })); }, ids[7]);
  await A.waitForTimeout(500);
  const s2 = await A.evaluate((nm) => ({ pop: [...document.querySelectorAll('#main .hm-dots i')].map((e, k) => (e.classList.contains('pop') ? k : -1)).filter((k) => k >= 0), fl: [...document.querySelectorAll('#main .hm-float')].map((e) => e.textContent), same: window.__orb === document.querySelector('#main .hm-orb'), nm }), seed.players[7].name);
  ok(orb0 && s2.pop.join() === '4' && s2.fl.includes(s2.nm + ' 참가!') && s2.same, '누가 참가하면 5번째 칸만 톡 + "이름 참가!", 구는 그대로 계속 돎: ' + JSON.stringify(s2));
  await A.waitForTimeout(2800);
  ok(await A.evaluate(() => !document.querySelector('#main .hm-float')), '떠오른 글자는 잠시 뒤 사라짐');
  // 새 경기 저장 → 이긴 팀 색 빛 + 지난 경기 카드 뒤집힘
  const m0 = Object.values(be.db.matches).filter((m) => !m.deleted).sort((a, b) => b.at - a.at)[0];
  be.write('matches', 'hmnew', { ...m0, id: 'hmnew', at: Date.now(), winner: 'red', upd: { __ts: Date.now() } }, false, 'Z');
  await A.waitForTimeout(400);
  const s3 = await A.evaluate(() => ({ sw: document.querySelector('#main .hm-sweep').className, fresh: document.querySelector('#main .hm-last').classList.contains('fresh'), win: document.querySelector('#main .hm-win').innerText.replace(/\s+/g, ' ') }));
  ok(/red/.test(s3.sw) && /go/.test(s3.sw) && s3.fresh && /RED/.test(s3.win), '새 경기가 저장되면 이긴 팀(레드) 색 빛이 구를 훑고 지난 경기 카드가 새로 뒤집힘: ' + JSON.stringify(s3));
  // ③ 구: 끌기 · 누르기
  const st = () => A.evaluate(async () => (await import('/js/home.js')).orbState());
  const sb = await A.$eval('#main .hm-sph', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width }; });
  const r0 = (await st()).rotY;
  await A.mouse.move(sb.x - sb.w * 0.08, sb.y + sb.w * 0.33); await A.mouse.down(); await A.mouse.move(sb.x + sb.w * 0.3, sb.y + sb.w * 0.33, { steps: 10 }); await A.mouse.up();
  ok((await st()).rotY > r0 + 0.5, '마우스로 오른쪽으로 끌면 구가 그쪽으로 돎(초상화 사이 빈 곳에서 시작해도)');
  // 누르면 다음 스킨: 구 안 그림 · 이름표가 바뀜
  await A.waitForTimeout(1500);
  const f0 = await st();
  await A.mouse.click(sb.x, sb.y); await A.waitForTimeout(1600);
  const f1 = await st(), cap = await A.$eval('#main .hm-cap b', (e) => e.textContent), want = await A.evaluate(async () => (await import('/js/home.js')).orbFeat()?.cap);
  ok(f1.feat === (f0.feat + 1) % f1.n && f1.img && f1.img !== f0.img && cap === want, `구를 누르면 다음 스킨으로(구 안 그림 · 이름표 "${cap}")`);
  const face = await A.evaluate(() => { const on = document.querySelector('#main .hm-face i.on'), f = document.querySelector('#main .hm-face'); return { n: document.querySelectorAll('#main .hm-face i.on').length, bg: getComputedStyle(on).backgroundSize, round: getComputedStyle(f).borderRadius, clip: getComputedStyle(f).overflow }; });
  ok(face.n === 1 && face.bg === 'cover' && face.round === '50%' && face.clip === 'hidden', '스킨 그림 한 장이 둥근 구 안을 꽉 채움(cover · 원형): ' + JSON.stringify(face));
  const p0 = await A.$eval('#main .hm-face i.on', (e) => e.style.transform); await A.waitForTimeout(800);
  ok(p0 !== await A.$eval('#main .hm-face i.on', (e) => e.style.transform), '가만히 둬도 그림이 구 표면처럼 천천히 흐름(돎, 2026-12-17부터 transform으로)');
  // 소식 줄: 5초마다 다음 소식
  const n0 = await A.$eval('#main .hm-nt-i.on', (e) => e.dataset.i);
  await A.mouse.move(5, 5); await A.waitForTimeout(5600);
  ok(await A.$eval('#main .hm-nt-i.on', (e) => e.dataset.i) !== n0, '소식 줄은 몇 초마다 다음 소식으로 넘어감');
  // 첫 진입 연출: 처음 한 번만
  await A.evaluate(() => (location.hash = '#/rank')); await A.waitForTimeout(600);
  await A.evaluate(() => (location.hash = '#/home')); await A.waitForTimeout(400);
  ok(intro1 && !(await A.evaluate(() => document.querySelector('#main .hm').classList.contains('intro'))), '첫 진입 연출은 이 창에서 처음 한 번만(다시 와도 바로 보임)');
  if (SHOT) await A.screenshot({ path: SHOT + '/home_live.png' });
  errs.push(...A.errs);
  // 움직임 줄이기: 같은 배치, 구는 멈춘 채 그려져 있음
  const R = await client(b, be, 'WORK', 'R', { ctx: await device(b, be, 'WORK', 'R', { viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' }) });
  await champs(R); await open(R, 'home', 1500);
  const rm = await R.evaluate(measure);
  await R.waitForTimeout(500);
  const placed = await R.evaluate(() => !!document.querySelector('#main .hm-face i.on')?.style.getPropertyValue('--img'));
  ok(Math.abs(rm.hb - rm.ih) <= 22 && !rm.over.length && placed, '움직임 줄이기: 첫 화면 맞음·겹침 없음, 구 안에 스킨 그림이 멈춘 채 보임');
  errs.push(...R.errs);
  console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
})();
