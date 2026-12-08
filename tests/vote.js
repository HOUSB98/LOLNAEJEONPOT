// 투표(js/vote.js) + 안 읽은 게시판 글 알림·메뉴 점(js/talk.js, core.js navDots):
// 안 읽은 글이 있으면 접속할 때 알림 카드 + 왼쪽 메뉴 점, 게시판을 열면 사라지고 다시 들어와도 안 뜸.
// 로그인한 선수가 본인 PIN으로 투표를 만듦 → 다른 접속자에게 실시간 알림 카드(24시간 지난 투표는 안 뜸)·메뉴 점 → 카드에서 바로 이동,
// 투표하면 투표 문서에는 참여자만(무엇을 골랐는지 없음), 이름·시각 없는 투표 용지가 따로, 진행 중에는 결과 안 보임, 한 번만,
// 만든 사람이 PIN으로 마감(틀린 PIN 거절) → 결과 공개, 고치기·삭제(PIN), 관리자 모두 지우기, 휴대폰 배치
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const H = (t) => require('crypto').createHash('sha256').update('naejeon:' + t).digest('hex');
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  seed.meta.find((x) => x.id === 'settings').pinHash = H('4321');
  const live = seed.players.filter((p) => !p.deleted), [P1, P2, P3] = live;
  seed.gacha = [P1, P2, P3].map((p, i) => ({ id: p.id, pid: p.id, pinHash: H(`gacha:${p.id}:${1111 * (i + 1)}`), used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] }));
  const now = Date.now();
  seed.votes = [{ id: 'oldv', at: now - 25 * 3600e3, by: P3.id, title: '어제 만든 투표', desc: '', opts: [{ k: 'o0', t: '가' }, { k: 'o1', t: '나' }], multi: false, end: now + 864e5, closed: false, voters: {}, deleted: false }];
  const until = async (f, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (f()) return true; } catch {} await new Promise((r) => setTimeout(r, 150)); } return false; };
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const as = async (name, pl, i, o = {}) => {
    const p = await client(b, be, 'WORK', name, { unread: true, ...o });
    await p.addInitScript(([pid, h]) => { if (location.origin === 'https://site.test') localStorage.setItem('naejeon:login:test', JSON.stringify({ pid, h, exp: Date.now() + 30 * 60e3 })); }, [pl.id, H(`gacha:${pl.id}:${1111 * (i + 1)}`)]);
    p.on('dialog', (d) => d.accept());
    return p;
  };
  const A = await as('A', P1, 0), B = await as('B', P2, 1);
  const M = await as('M', P3, 2, { ctx: await device(b, be, 'WORK', 'M', { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true }) });

  // 1) 안 읽은 게시판 글: 접속 알림 카드 + 메뉴 점 → 게시판을 열면 사라짐 → 다시 들어와도 안 뜸
  await open(A, 'home', 1500);
  ok(await A.waitForSelector('#postfeed .pf.unread', { timeout: 8000 }).then(() => true).catch(() => false), '안 읽은 글이 있으면 접속할 때 알림 카드');
  ok(/읽지 않은 새 글/.test(await A.$eval('#postfeed .pf.unread', (e) => e.innerText)), '카드 문구: 읽지 않은 새 글');
  ok(await A.$eval('#nav a[data-p=talk]', (e) => e.classList.contains('has-new')), '왼쪽 메뉴 익명 게시판에 점');
  ok(!(await A.$('#nav a[data-p=vote]')) && !(await A.$('#vtpop')), '투표는 메뉴에서 빠지고(익명 게시판 위쪽 탭) · 만든 지 25시간 된 투표는 알림 카드 없음(24시간)');
  await A.click('#postfeed .pf.unread'); await A.waitForTimeout(800);
  ok(/#\/talk/.test(A.url()) && !(await A.$eval('#nav a[data-p=talk]', (e) => e.classList.contains('has-new'))), '카드를 누르면 게시판으로, 점 사라짐');
  ok(await A.evaluate(() => [...document.querySelectorAll('.subnav a')].map((a) => a.textContent.trim()).join() === '익명 게시판,투표' && document.querySelector('.subnav a[href="#/vote"]').classList.contains('has-new')), '게시판 위쪽 탭(익명 게시판·투표) · 안 읽은 투표는 투표 탭에 점');
  await open(A, 'home', 2500);
  ok(!(await A.$('#postfeed .pf.unread')), '다시 들어와도 글 알림 없음(이 기기에서 읽음)');
  ok(await A.$eval('#nav a[data-p=talk]', (e) => e.classList.contains('has-new')), '안 읽은 투표(3일 안)가 있으면 메뉴 익명 게시판 칸에 점');

  // 2) 24시간 지난 투표는 알림 카드 없음
  await open(B, 'home', 2500);
  ok(!(await B.$('#vtpop')), '만든 지 24시간 지난 투표는 접속 알림 카드 없음');

  // 3) 투표 만들기(본인 PIN)
  await open(A, 'vote', 800);
  await A.click('[data-a=vtOpen]'); await A.waitForSelector('#vtf');
  await A.fill('#vtt', '이번 주 내전 날짜'); await A.fill('#vtd', '편한 날 골라 주세요');
  await A.fill('#vto0', '금요일'); await A.fill('#vto1', '토요일');
  await A.click('[data-a=vtOAdd]'); await A.fill('#vto2', '일요일');
  await A.click('[data-a=vtDur][data-ms="21600000"]');
  await A.click('[data-a=vtMake]'); await A.waitForSelector('#vtpin');
  await A.fill('#vtpin', '9999'); await A.press('#vtpin', 'Enter'); await A.waitForTimeout(600); await A.waitForFunction(() => document.getElementById('vtpin')?.value === '', null, { timeout: 8000 });
  ok(!Object.values(be.db.votes).some((v) => v.title === '이번 주 내전 날짜'), '틀린 PIN이면 안 올라감');
  await A.fill('#vtpin', '1111'); await A.press('#vtpin', 'Enter'); await until(() => Object.values(be.db.votes).some((v) => v.title === '이번 주 내전 날짜')); await A.waitForTimeout(600);
  const V = Object.values(be.db.votes).find((v) => v.title === '이번 주 내전 날짜');
  ok(V && V.by === P1.id && V.opts.length === 3 && !V.multi && Math.abs(V.end - V.at - 6 * 3600e3) < 1000 && !V.deleted, '투표 저장(만든 사람·선택지 3개·6시간 마감)');
  ok(await A.$(`#vt-${V.id}.live`) && /0명 참여/.test(await A.$eval(`#vt-${V.id}`, (e) => e.innerText)), '진행 중 카드로 보임(0명 참여)');

  // 3-1) 진행 중인 투표 바로가기: PC 왼쪽 메뉴 위(내전 시작 줄 아래), 넘침 없음
  await B.waitForSelector('#vtside .vsc', { timeout: 8000 }).catch(() => {});
  const vs = await B.evaluate(() => { const e = document.querySelector('#vtside .vsc'), cta = document.querySelector('#side .side-cta'), nav = document.getElementById('nav'), t = e?.querySelector('.vsc-t'); return e && { after: cta.compareDocumentPosition(e) & 4, before: !!(e.compareDocumentPosition(nav) & 4), txt: e.innerText, href: e.getAttribute('href'), clip: t.scrollWidth > t.clientWidth ? getComputedStyle(t).textOverflow : 'fit', inside: e.getBoundingClientRect().right <= document.getElementById('side').getBoundingClientRect().right }; });
  ok(vs && vs.after && vs.before && /참여 전/.test(vs.txt) && /어제 만든 투표|이번 주 내전 날짜/.test(vs.txt) && vs.href === '#/vote' && (vs.clip === 'fit' || vs.clip === 'ellipsis') && vs.inside, '왼쪽 메뉴 위 투표 바로가기(진행 중 2개 → 투표 화면, 참여 전, 글자 넘침 없음): ' + JSON.stringify(vs && { href: vs.href, clip: vs.clip }));
  const kk = await B.$eval('#side .kk-side', (e) => getComputedStyle(e).backgroundImage.includes('rgb(27, 24, 9)') && !!e.querySelector('.kk-ic'));
  ok(kk, '왼쪽 위 내전 모집(카톡) 버튼: 짙은 바탕 + 노란 말풍선 칩');
  // 4) 다른 접속자: 실시간 알림 카드 + 메뉴 점 → 바로 이동
  ok(await B.waitForSelector('#vtpop', { timeout: 8000 }).then(() => true).catch(() => false), '접속 중인 다른 사람에게 새 투표 알림 카드');
  ok(/이번 주 내전 날짜/.test(await B.$eval('#vtpop', (e) => e.innerText)), '카드에 투표 제목');
  ok(await B.$eval('#nav a[data-p=talk]', (e) => e.classList.contains('has-new')), '왼쪽 메뉴 익명 게시판(투표 탭)에 점');
  await B.click('#vtpop [data-a=vtPopGo]'); await B.waitForTimeout(900);
  ok(B.url().endsWith('#/vote/' + V.id) && !(await B.$('#vtpop')) && await B.$(`#vt-${V.id}`), '카드를 누르면 그 투표로 이동(카드 닫힘)');
  ok(await B.evaluate(() => !document.querySelector('.subnav a[href="#/vote"]')?.classList.contains('has-new') && document.querySelector('.subnav a[href="#/vote"]')?.classList.contains('on') && document.querySelector('#nav a[data-p=talk]')?.classList.contains('on')), '투표 화면을 열면 투표 탭 점 사라짐 · 메뉴는 익명 게시판 칸이 켜짐');
  if (process.env.SHOT) await B.screenshot({ path: process.env.SHOT + "/vote-pc.png" }).catch(() => {});
  ok(await B.$eval('#vt-' + V.id + ' [data-a=vtCast]', (e) => e.disabled), '고르기 전에는 투표 버튼 잠김');

  // 5) 투표: 참여자만 남고 고른 것은 이름 없는 투표 용지로
  await B.click(`#vt-${V.id} [data-a=vtPick][data-k=o1]`); await B.click(`#vt-${V.id} [data-a=vtCast]`); await until(() => Object.values(be.db.ballots || {}).length === 1); await B.waitForTimeout(800);
  const v1 = be.db.votes[V.id], bal = Object.values(be.db.ballots || {});
  ok(v1.voters?.[P2.id] === 1 && Object.keys(v1.voters).length === 1, '투표 문서에는 참여자만(값 1, 시각 없음)');
  ok(!('res' in v1) && JSON.stringify({ ...v1, opts: 0, id: 0 }).indexOf('"o1"') < 0, '투표 문서에 선택 기록 없음');
  ok(bal.length === 1 && bal[0].vid === V.id && JSON.stringify(bal[0].o) === '["o1"]' && !JSON.stringify(bal[0]).includes(P2.id) && !('at' in bal[0]) && /^[0-9a-f]{24}$/.test(bal[0].id), '투표 용지: 투표 id·선택만(선수·시각 없음)');
  ok(/투표 완료/.test(await B.$eval(`#vt-${V.id}`, (e) => e.innerText)) && !(await B.$(`#vt-${V.id} [data-a=vtPick]`)) && await B.$(`#vt-${V.id} .vt-o.mine`), '투표 뒤: 완료 표시, 내 선택 표시, 다시 고를 수 없음');
  await A.waitForTimeout(600);
  const at = await A.$eval(`#vt-${V.id}`, (e) => e.innerText);
  ok(/1명 참여/.test(at) && at.includes(P2.name) && !(await A.$(`#vt-${V.id} .vt-o.r`)) && !/\d+표/.test(at), '다른 사람 화면: 참여자 이름만, 결과·표 수는 안 보임');

  // 6) 휴대폰: 알림 카드(아래 탭 위), 더보기 점, 투표, 가로 넘침 없음
  await open(M, 'home', 1500);
  ok(await M.waitForSelector('#vtpop', { timeout: 8000 }).then(() => true).catch(() => false), '휴대폰도 접속 알림 카드');
  const pb = await M.evaluate(() => { const r = document.getElementById('vtpop').getBoundingClientRect(), t = document.getElementById('tabbar').getBoundingClientRect(); return { b: r.bottom, t: t.top, l: r.left, r: r.right, w: innerWidth }; });
  ok(pb.b <= pb.t + 1 && pb.l >= 0 && pb.r <= pb.w, '휴대폰 알림 카드는 아래 탭 위, 화면 안: ' + JSON.stringify(pb));
  ok(await M.$eval('#tabbar [data-p=more]', (e) => e.classList.contains('has-new')), '휴대폰 더보기 탭에 점');
  await M.tap('#tabbar [data-p=more]'); await M.waitForTimeout(500);
  ok(await M.$eval('#modal .mm-it[href="#/talk"]', (e) => e.classList.contains('has-new')), '메뉴 창의 익명 게시판 칸에 점(투표)');
  ok(/투표 진행 중/.test(await M.$eval('#modal .vsc-m', (e) => e.innerText).catch(() => '')) && !(await M.$('#vtside .vsc:not([hidden])').then((e) => e && e.isVisible())), '휴대폰: 메뉴 창 맨 위에 투표 바로가기(위쪽 막대에는 없음)');
  await M.tap('#modal .mm-it[href="#/talk"]'); await M.waitForTimeout(900); await M.tap('.subnav a[href="#/vote"]'); await M.waitForTimeout(900);
  if (process.env.SHOT) await M.screenshot({ path: process.env.SHOT + "/vote-m.png" }).catch(() => {});
  await M.tap(`#vt-${V.id} [data-a=vtPick][data-k=o2]`); await M.tap(`#vt-${V.id} [data-a=vtCast]`); await until(() => Object.values(be.db.ballots || {}).length === 2); await M.waitForTimeout(800);
  ok(Object.keys(be.db.votes[V.id].voters).length === 2 && Object.values(be.db.ballots).length === 2, '휴대폰에서 투표(참여 2명, 투표 용지 2장)');
  ok(await M.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '휴대폰 투표 화면 가로 넘침 없음');
  await M.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/vote-m.png' : '/dev/null' }).catch(() => {});

  // 7) 만든 사람: 지금 마감(틀린 PIN 거절) → 결과 공개
  await A.click(`#vt-${V.id} [data-a=dd]`); await A.click(`#vt-${V.id} [data-a=vtClose]`); await A.waitForSelector('#vtpin');
  await A.fill('#vtpin', '2222'); await A.press('#vtpin', 'Enter'); await A.waitForTimeout(600); await A.waitForFunction(() => document.getElementById('vtpin')?.value === '', null, { timeout: 8000 });
  ok(!be.db.votes[V.id].closed, '다른 사람 PIN으로는 마감 안 됨');
  await A.fill('#vtpin', '1111'); await A.press('#vtpin', 'Enter');
  await A.waitForFunction((id) => document.querySelectorAll(`#vt-${id} .vt-o.r`).length === 3, V.id, { timeout: 15000 }).catch(() => {});
  const r = be.db.votes[V.id];
  ok(r.closed && r.res && r.res.o0 === 0 && r.res.o1 === 1 && r.res.o2 === 1 && r.resN === 2, '마감 → 결과 집계(금 0 · 토 1 · 일 1)');
  const rt = await A.$eval(`#vt-${V.id}`, (e) => e.innerText);
  ok(/1표/.test(rt) && /50%/.test(rt) && await A.$(`#vt-${V.id}.done`), '결과 막대·표 수 공개, 마감된 투표로');
  await B.waitForTimeout(800);
  ok(await B.$(`#vt-${V.id} .vt-o.r.mine`) && await B.$$eval(`#vt-${V.id} .vt-o.r.win`, (x) => x.length) === 2, '다른 화면에도 결과(내 선택·1위 표시)');

  // 8) 고치기·삭제(본인 PIN), 다른 사람은 고치기 메뉴 없음
  await A.click('[data-a=vtOpen]'); await A.fill('#vtt', '두 번째'); await A.fill('#vto0', 'A'); await A.fill('#vto1', 'B');
  await A.click('[data-a=vtMake]'); await A.waitForSelector('#vtpin'); await A.fill('#vtpin', '1111'); await A.press('#vtpin', 'Enter'); await until(() => Object.values(be.db.votes).some((v) => v.title === '두 번째')); await A.waitForTimeout(600);
  const V2 = Object.values(be.db.votes).find((v) => v.title === '두 번째');
  ok(!!V2, '두 번째 투표');
  await B.waitForTimeout(800);
  ok(!(await B.$(`#vt-${V2.id} [data-a=vtEdit]`)) && await B.$(`#vt-${V2.id} [data-a=vtAdminDel]`), '다른 사람에게는 고치기 없음(관리자 삭제만)');
  await A.click(`#vt-${V2.id} [data-a=dd]`); await A.click(`#vt-${V2.id} [data-a=vtEdit]`); await A.waitForSelector('#vte-t');
  await A.fill('#vte-t', '두 번째(수정)'); await A.fill('#vte-o', 'A\nB\nC'); await A.fill('#vtpin', '1111'); await A.press('#vtpin', 'Enter'); await until(() => be.db.votes[V2.id].title === '두 번째(수정)'); await A.waitForTimeout(500);
  ok(be.db.votes[V2.id].title === '두 번째(수정)' && be.db.votes[V2.id].opts.map((o) => o.t).join() === 'A,B,C' && be.db.votes[V2.id].opts[0].k === 'o0', '본인 PIN으로 고치기(제목·선택지, 기존 키 유지)');
  await A.click(`#vt-${V2.id} [data-a=dd]`); await A.click(`#vt-${V2.id} [data-a=vtDel]`); await A.waitForSelector('#vtpin');
  await A.fill('#vtpin', '1111'); await A.press('#vtpin', 'Enter'); await until(() => be.db.votes[V2.id].deleted); await A.waitForTimeout(600);
  ok(be.db.votes[V2.id].deleted === true && be.db.votes[V2.id].deletedBy === 'author' && !(await A.$(`#vt-${V2.id}`)), '본인 PIN으로 삭제(문서는 남기고 deleted 표시)');

  // 9) 관리자: 투표 모두 지우기
  ok(!(await A.$('[data-a=vtAdminAll]')), '관리자가 아니면 모두 지우기 버튼 없음');
  await A.click(`#vt-oldv [data-a=dd]`); await A.click(`#vt-oldv [data-a=vtAdminDel]`); await A.waitForSelector('#pin');
  await A.fill('#pin', '4321'); await A.press('#pin', 'Enter'); await until(() => be.db.votes.oldv.deleted); await A.waitForTimeout(500);
  ok(be.db.votes.oldv.deleted && be.db.votes.oldv.deletedBy === 'admin', '관리자 PIN으로 다른 사람 투표 삭제');
  await A.reload(); await A.waitForTimeout(2500);
  ok(!!(await A.$('[data-a=vtAdminAll]')), '관리자 모드에서는 모두 지우기 버튼');
  await A.click('[data-a=vtAdminAll]'); await until(() => Object.values(be.db.votes).every((v) => v.deleted)); await A.waitForTimeout(800);
  ok(Object.values(be.db.votes).every((v) => v.deleted) && Object.keys(be.db.votes).length === 3, '관리자: 투표 모두 지우기(문서는 남김)');
  ok(/진행 중인 투표가 없어요/.test(await A.$eval('#main', (e) => e.innerText)), '모두 지운 뒤 빈 화면 안내');
  ok(!(await A.$('#vtside')), '진행 중인 투표가 없으면 왼쪽 바로가기도 사라짐');

  for (const p of [A, B, M]) ok(!p.errs.length, `${p.name} 오류 없음` + (p.errs.length ? ': ' + p.errs.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.log('  ✗ 중간에 멈춤: ' + e.message); process.exitCode = 1; process.exit(1); });
