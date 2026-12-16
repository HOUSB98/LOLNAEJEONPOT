// 두 선수 비교(2026-12-16, #/players/vs/A/B): 맞대결·같은 팀 전적·함께한 경기 수를 시험 쪽에서 경기 기록으로 따로 세어 화면과 비교,
// 들어가는 길(선수 목록 '비교'·선수 상세 '다른 선수와 비교'), 선수 바꾸기(같은 사람을 고르면 자리 바꿈)·좌우 바꾸기, B를 안 고르면 가장 많이 상대한 선수,
// 탭 제목 'A vs B', 경기 줄을 누르면 경기 상세 창, 휴대폰 가로 넘침 없음, 읽기·쓰기 0(저장 없이 계산)
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const P = await client(b, be, 'WORK', 'A');
  const live = new Set(seed.players.filter((p) => !p.deleted).map((p) => p.id));
  const ms = seed.matches.filter((m) => !m.deleted && m.winner && [...m.blue, ...m.red].every((id) => id));
  const count = (a, c) => { let og = 0, ow = 0, tg = 0, tw = 0, meet = 0;
    for (const m of ms) { const sa = m.blue.includes(a) ? 'blue' : m.red.includes(a) ? 'red' : '', sc = m.blue.includes(c) ? 'blue' : m.red.includes(c) ? 'red' : ''; if (!sa || !sc) continue; meet++;
      if (sa === sc) { tg++; if (m.winner === sa) tw++; } else { og++; if (m.winner === sa) ow++; } }
    return { og, ow, tg, tw, meet }; };
  const a = [...live][0], c = [...live].slice(1).find((x) => { const k = count(a, x); return k.og > 0 && k.ow * 2 !== k.og; }), want = count(a, c); // 승수가 서로 다른 짝(좌우 바꾸기 확인용)

  await open(P, 'players', 1200);
  ok(!!(await P.$('.seg a[href="#/players/vs"]')), "선수 목록 위쪽에 '비교' 버튼");
  await P.click('.seg a[href="#/players/vs"]'); await P.waitForSelector('.vs-head', { timeout: 5000 }).catch(() => {});
  ok(await P.$$eval('.vs-card', (e) => e.length === 2), '비교 화면: 두 선수 카드');

  const r0 = be.reads, w0 = be.writes;
  await open(P, `players/vs/${a}/${c}`, 1200);
  const v = await P.evaluate(() => ({ score: [...document.querySelectorAll('.vs-score b')].map((e) => +e.textContent), n: document.querySelector('.vs-score span')?.textContent || '',
    tog: document.querySelector('.vs-rec .vs-kv b')?.textContent || '', meet: document.querySelector('.vs-games .ph small')?.textContent || '', title: document.title,
    rows: document.querySelectorAll('.vs-cmp .vs-row').length, lanes: document.querySelectorAll('.vs-lanes .vs-row').length, games: document.querySelectorAll('.vs-games .vs-g').length }));
  ok(want.og > 0 && v.score[0] === want.ow && v.score[1] === want.og - want.ow && v.n === `${want.og}판`, `맞대결 ${want.ow} : ${want.og - want.ow} (${want.og}판) = 화면 ${v.score.join(':')} ${v.n}`);
  ok(v.tog.startsWith(`${want.tg}판 ${want.tw}승 ${want.tg - want.tw}패`), `같은 팀일 때 ${want.tg}판 ${want.tw}승 = 화면 '${v.tog.trim()}'`);
  ok(v.meet === `${want.meet}판` && v.games === Math.min(8, want.meet), `함께한 경기 ${want.meet}판 · 최근 ${v.games}줄`);
  ok(v.rows === 8 && v.lanes === 5, `지표 8줄 · 라인 5줄 (${v.rows}·${v.lanes})`);
  ok(/ vs /.test(v.title), `탭 제목 'A vs B' (${v.title})`);
  // 더 높은 쪽 금색: OVR 줄
  const ovr = await P.evaluate(() => { const r = document.querySelector('.vs-cmp .vs-row'); return { a: +r.querySelector('.vs-v.a').textContent, b: +r.querySelector('.vs-v.b').textContent, wa: r.querySelector('.vs-v.a').classList.contains('win'), wb: r.querySelector('.vs-v.b').classList.contains('win') }; });
  ok(ovr.a === ovr.b ? !ovr.wa && !ovr.wb : (ovr.a > ovr.b) === ovr.wa && (ovr.b > ovr.a) === ovr.wb, `더 높은 쪽만 금색 (OVR ${ovr.a}·${ovr.b})`);

  // 좌우 바꾸기 → 맞대결 숫자도 뒤집힘
  await P.click('[data-a=vsSwap]'); await P.waitForTimeout(700);
  const sw = await P.evaluate(() => ({ h: location.hash, score: [...document.querySelectorAll('.vs-score b')].map((e) => +e.textContent) }));
  ok(sw.h === `#/players/vs/${c}/${a}` && sw.score[0] === want.og - want.ow && sw.score[1] === want.ow, `좌우 바꾸기: 주소·점수 뒤집힘 (${sw.score.join(':')})`);
  // 오른쪽 선수 바꾸기 · 같은 사람을 고르면 자리 바꿈
  const third = [...live].find((x) => x !== a && x !== c);
  await P.selectOption('.vs-sel[data-k=b]', third); await P.waitForTimeout(700);
  ok((await P.evaluate(() => location.hash)) === `#/players/vs/${c}/${third}`, '오른쪽 선수 바꾸기');
  await P.selectOption('.vs-sel[data-k=a]', third); await P.waitForTimeout(700);
  ok((await P.evaluate(() => location.hash)) === `#/players/vs/${third}/${c}`, '왼쪽에 오른쪽과 같은 사람을 고르면 서로 자리 바꿈');
  // B 없이: 가장 많이 상대한 선수
  await open(P, `players/vs/${a}`, 1000);
  const most = [...live].filter((x) => x !== a).map((x) => [x, count(a, x).og]).sort((x, y) => y[1] - x[1])[0];
  const shownB = await P.$eval('.vs-sel[data-k=b]', (e) => e.value);
  ok(shownB === most[0] || count(a, shownB).og === most[1], `오른쪽을 안 고르면 가장 많이 상대한 선수 (${most[1]}판)`);
  // 경기 줄 → 경기 상세 창
  await P.click('.vs-games .vs-g'); await P.waitForSelector('#modal.on', { timeout: 4000 }).catch(() => {});
  ok(!!(await P.$('#modal.on')), '함께한 경기를 누르면 경기 상세 창');
  await P.keyboard.press('Escape'); await P.waitForTimeout(400);
  // 선수 상세에서 들어가기
  await open(P, `players/${a}`, 1200);
  const btn = await P.$(`a[href="#/players/vs/${a}"]`);
  ok(!!btn, "선수 상세 위쪽에 '다른 선수와 비교' 버튼");
  ok(be.writes === w0, `비교 화면은 쓰기 0 (읽기 차이 ${be.reads - r0}: 화면 이동 중 다른 구독 포함)`);
  ok(!P.errs.length, '오류 없음 ' + P.errs.join(' | '));

  // 휴대폰
  const M = await client(b, be, 'WORK', 'M', { ctx: await device(b, be, 'WORK', 'M', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }) });
  await open(M, `players/vs/${a}/${c}`, 1500);
  const mo = await M.evaluate(() => { const W = innerWidth; const bad = [...document.querySelectorAll('#main .vs-head *, #main .vs-grid *, #main .vs-games *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > W + 1; }).map((e) => e.className).slice(0, 3); return { page: document.documentElement.scrollWidth - W, bad }; });
  ok(mo.page <= 0 && !mo.bad.length, `휴대폰 360px: 가로 넘침 없음 ${mo.bad.join(',')}`);
  ok(!M.errs.length, '휴대폰 오류 없음 ' + M.errs.join(' | '));
  await b.close();
})().catch((e) => { console.log('  ✗ 진행 중 오류: ' + e.message); process.exitCode = 1; });
