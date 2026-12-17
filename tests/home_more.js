// 2026-11-30 홈·챔피언·휴대폰 다듬기: 공지를 누르면 그 화면으로 · 챔피언을 누르면 누가 몇 판·승률 작은 창(읽기·쓰기 0) · 챔피언 화면 시즌 고르기
// (2026-12-11 홈 개편: 공지는 아래 한 줄 + 전체 창, 챔피언 창은 구 아래 스킨 이름표에서)
// · 케미 화면 없음(주소는 홈으로) · 휴대폰 홈 로고는 작게(챔피언 얼굴 안 가림) · 휴대폰 자판이 열리면 창(관리자 PIN)이 자판 위로
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); await A.setViewportSize({ width: 1440, height: 900 });
  // 시험 환경은 라이엇 서버를 막아 둬서 챔피언 목록을 저장해 둔 것처럼 넣는다(시드 경기의 챔피언 이름 그대로 → 홈 구에 스킨이 생김)
  await A.addInitScript(() => { if (location.origin !== 'https://site.test') return; const CH = ['Ahri', 'Garen', 'Lux', 'Jinx', 'Yasuo', 'Lee Sin', 'Thresh', 'Ezreal', 'Zed', 'Leona']; localStorage.setItem('naejeon:champs4', JSON.stringify({ ver: '16.23.1', at: Date.now(), list: CH.map((n, i) => ({ id: n.replace(' ', ''), key: i + 1, name: n, tags: ['Mage'], img: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' })) })); });
  await open(A, 'home', 1500);
  // 공지(2026-12-11 홈 개편: 아래 한 줄로 돌고, '전체'를 누르면 모두): 누르면 이동하는 칸이 있고, 누르면 그 화면
  await A.click('#main [data-a=hmNtAll]'); await A.waitForTimeout(300);
  const nt = await A.evaluate(() => [...document.querySelectorAll('#modal.on .hm-ntm li.nt-go')].map((li) => li.dataset.h));
  ok(nt.length >= 3 && nt.every((h) => /^#\/(me|players|matches|champs|scores|today|rank|recap)/.test(h)), '홈 소식 전체: 내용에 맞는 화면 주소가 붙음: ' + nt.join(' '));
  const first = await A.evaluate(() => { const li = document.querySelector('#modal.on .hm-ntm li.nt-go'); const h = li.dataset.h; li.click(); return h; }); await A.waitForTimeout(700);
  ok(await A.evaluate(() => location.hash) === first && !(await A.$('#modal.on')), '소식을 누르면 창이 닫히고 그 화면으로 이동: ' + first);
  await open(A, 'home', 1200);
  const line = await A.evaluate(() => { const e = document.querySelector('#main .hm-nt-i.on'); return e && { h: e.dataset.h, n: document.querySelectorAll('#main .hm-nt-i.on').length }; });
  ok(line && line.n === 1, '홈 아래 소식 줄: 한 번에 하나만 보임');
  if (line?.h) { await A.click('#main .hm-nt-i.on'); await A.waitForTimeout(700); ok(await A.evaluate(() => location.hash) === line.h, '소식 줄을 눌러도 그 화면으로: ' + line.h); }
  // 챔피언 작은 창(홈 구 아래 스킨 이름표)
  await open(A, 'home', 1200);
  const r0 = be.reads;
  const pop = await A.evaluate(async () => { for (let k = 0; k < 40 && !document.querySelector('#main .hm-cap')?.dataset.n; k++) await new Promise((r) => setTimeout(r, 100)); const tc = document.querySelector('#main .hm-cap'); if (!tc?.dataset.n) return null; tc.click(); await new Promise((r) => setTimeout(r, 200)); const p = document.getElementById('chpop'); const { S } = await import('/js/core.js'); const n = tc.dataset.n; const want = S.st.list.filter((s) => s.champs?.[n]?.g).length; return p && { n, rows: p.querySelectorAll('.chp-l li').length, want, txt: p.innerText.replace(/\s+/g, ' ').slice(0, 120), wr: [...p.querySelectorAll('.chp-l li em')].every((e) => /\d+%/.test(e.textContent)) }; });
  ok(pop && pop.rows === pop.want && pop.wr, '홈 스킨 이름표를 누르면 작은 창: 그 챔피언을 한 사람 모두 · 판수 · 각자 승률: ' + JSON.stringify(pop));
  ok(be.reads === r0, '챔피언 창은 DB 읽기 0(이미 계산된 통계만)');
  await A.mouse.click(700, 120); await A.waitForTimeout(200);
  ok(!(await A.$('#chpop')), '창 밖을 누르면 닫힘');
  // 챔피언 화면: 시즌 고르기 + 표 이름 누르면 창(시즌 기록)
  await open(A, 'champs', 1500);
  const seg = await A.$$eval('.ch-sz button', (x) => x.map((e) => e.innerText.replace(/\s+/g, ' ')));
  ok(seg.length >= 2 && /통산/.test(seg[seg.length - 1]) && await A.$eval('.ch-sz button.on', (e) => /통산/.test(e.innerText)), '챔피언 화면에 시즌 고르기(처음은 통산): ' + seg.join(' | '));
  const tag0 = await A.$eval('.h2row .tag', (e) => e.innerText);
  await A.click('.ch-sz button[data-v=cur]'); await A.waitForTimeout(700);
  const tag1 = await A.$eval('.h2row .tag', (e) => e.innerText).catch(() => '');
  const want1 = await A.evaluate(async () => { const { szStats } = await import('/js/core.js'); const st = szStats().st, p = st.champs.filter((c) => c.g); return `${p.length}종 · ${p.reduce((a, c) => a + c.g, 0)}픽`; });
  ok(tag1.startsWith(want1) && tag1 !== tag0, `이번 시즌을 고르면 시즌 기록으로(${tag0} → ${tag1})`);
  await A.$eval('#chtb td.chp', (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await A.waitForTimeout(400); await A.click('#chtb td.chp'); await A.waitForTimeout(250);
  ok(/S\d/.test(await A.$eval('#modal .chp-h', (e) => e.innerText).catch(() => '')), '표의 챔피언 이름을 누르면 챔피언 정보 창(고른 시즌 표시)');
  // 2026-12-17 챔피언 정보 창: 누가 썼나 + 내전 기록 탭 · LOL.PS 추천 탭(추천 룬 2가지·스펠·듀오, 출처 표시)
  ok(!!(await A.$('#modal .chp-m .chp-l')) && !!(await A.$('#modal .ci-box .ci-tabs')), '창 안에 사용자 목록 + 챔피언 정보(탭 두 개)');
  ok(!(await A.$('#main .chtop .ins')), '챔피언 화면 위 초상화 칸(최고 승률·고전 중) 없음');
  await A.click('#modal [data-a=ciTab][data-t=ps]'); await A.waitForSelector('#modal .ps-src', { timeout: 5000 }).catch(() => {});
  await A.waitForTimeout(1500);
  const ps = await A.$eval('#modal .ci-body', (e) => e.innerText).catch(() => '');
  ok(/LOL\.PS 데이터/.test(ps) && (/추천 룬 2/.test(ps) || /데이터가 없어요/.test(ps)), 'LOL.PS 추천 탭: \'LOL.PS 데이터\' 표시 · 추천 룬 2가지(또는 표본 없음 안내)');
  await A.keyboard.press('Escape'); await A.waitForTimeout(300);
  // 케미 화면 없음
  await A.evaluate(() => (location.hash = '#/chem')); await A.waitForTimeout(800);
  ok(!(await A.$('#nav a[data-p=chem]')) && await A.evaluate(() => !document.querySelector('.psel') && /홈|NAEJEONPOT/.test(document.title)), '케미 화면·메뉴 없음(예전 주소는 홈으로)');
  // 휴대폰: 홈 로고 크기 · 자판이 열리면 창이 보이는 영역으로
  const M = await client(b, be, 'WORK', 'M', { ctx: await device(b, be, 'WORK', 'M', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }) });
  await open(M, 'home', 1500);
  const lg = await M.evaluate(() => ({ logo: !!document.querySelector('#main .hm-top img'), cap: document.querySelector('#main .hm-go').getBoundingClientRect().right, w: document.documentElement.scrollWidth - innerWidth }));
  ok(!lg.logo && lg.cap <= 390 && lg.w <= 1, '휴대폰 홈: 로고 그림 중복 없음(위 줄에 있음) · 지금 할 일 버튼 화면 안 · 가로 넘침 없음: ' + JSON.stringify(lg));
  const kb = await M.evaluate(async () => {
    const { needAdmin } = await import('/js/core.js'); needAdmin(() => {}); await new Promise((r) => setTimeout(r, 100));
    // 자판이 올라온 것처럼: 보이는 높이를 줄이고 resize 알림
    const vv = window.visualViewport; Object.defineProperty(vv, 'height', { configurable: true, get: () => 420 }); vv.dispatchEvent(new Event('resize'));
    const m = document.getElementById('modal'), r = document.getElementById('pin').getBoundingClientRect();
    return { kb: m.classList.contains('kb'), h: m.style.height, bottom: Math.round(r.bottom) };
  });
  ok(kb.kb && kb.h === '420px' && kb.bottom <= 420, '휴대폰 자판이 열리면 관리자 PIN 창이 자판 위 보이는 영역 안: ' + JSON.stringify(kb));
  const errs = [...A.errs, ...M.errs]; console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
})();
