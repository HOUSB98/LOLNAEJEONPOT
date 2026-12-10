// 사이버 무림 라인 추첨·디자인 묶음(2026-12-07): 보이는 모양만 바뀌고 동작은 그대로인지
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); await A.setViewportSize({ width: 1440, height: 900 });
  // 익명 가면: 같은 글은 늘 같은 가면, 이름은 그대로 '익명'
  await open(A, 'talk', 1000);
  const masks = () => A.$$eval('.tk-post .tk-av.mask', (x) => x.map((e) => e.textContent).join(''));
  const m1 = await masks(); await open(A, 'home', 500); await open(A, 'talk', 800); const m2 = await masks();
  ok(m1.length > 0 && m1 === m2 && (await A.$$eval('.tk-post header b', (x) => x.every((e) => e.textContent === '익명'))), `게시판 동물 가면(글 id로 고정, 이름은 익명): ${[...m1].slice(0, 6).join('')}`);
  // 팀 구성: 빈칸 문장, PC는 버튼 그대로(⋯ 숨김)
  await open(A, 'today', 1000);
  ok((await A.$$('.slot.emp .sl-ghost')).length === 10, '팀 구성 빈칸 10곳에 흐린 라인 문장');
  ok(!(await A.isVisible('[data-a=tMenu]')) && (await A.isVisible('.td-acts [data-a=tSwap]')), 'PC: 진영 교체 버튼 그대로, ⋯ 없음');
  // 라인 지원 열기: 주라인 문장
  await A.click('[data-a=tBoard]'); await A.waitForTimeout(500);
  const pg = await A.evaluate(() => { const secs = [...document.querySelectorAll('#modal.on .lp-pick5 .lp-pg')]; const P = window.__S || null; return { n: secs.length, heads: secs.map((x) => x.querySelector('.lp-gh').innerText.replace(/\s+/g, ' ')), cnt: secs.reduce((a, x) => a + x.querySelectorAll('[data-a=bdSel]').length, 0), all: document.querySelectorAll('#modal.on [data-a=bdSel]').length, row: secs.length > 1 && Math.abs(secs[0].getBoundingClientRect().top - secs[1].getBoundingClientRect().top) < 2 }; });
  ok(pg.n >= 3 && pg.cnt === pg.all && pg.heads.every((h) => /(탑|정글|미드|원딜|서폿|주라인 없음)\s*\d+\/\d+/.test(h)) && pg.row, `참가자 고르기: 주라인별 칸(PC 한 줄) · 모두 어느 칸엔가 · 칸마다 고른 수/전체 → ${pg.heads.join(' | ')}`);
  const lane = await A.evaluate(async () => { const { S } = await import('/js/core.js'); return [...document.querySelectorAll('#modal.on .lp-pg')].every((sec) => { const h = sec.querySelector('.lp-gh').innerText; return [...sec.querySelectorAll('[data-a=bdSel]')].every((b) => { const m = S.st.P[b.dataset.id]?.mainLane || ''; return h.includes({ top: '탑', jg: '정글', mid: '미드', adc: '원딜', sup: '서폿' }[m] || '주라인 없음'); }); }); });
  ok(lane, '각 칸의 사람은 그 주라인');
  await A.click('#modal.on [data-a=bdOpen]'); await A.waitForTimeout(1200);
  const ids = be.db.meta.board.ids;
  await A.click(`#modal.on [data-a=bdMe][data-id="${ids[0]}"]`); await A.waitForTimeout(300);
  await A.click('#modal.on [data-a=bdPick][data-o="top"]');
  ok(await until(async () => (await A.$$('#modal.on .lp-card .lp-big')).length === 6 && !!(await A.$('#modal.on .lp-card.mine[data-o=top]'))), '라인 카드 큰 문장 6개 · 고른 카드 표시');
  // 추첨 창: 문장 그림·배경, 건너뛰면 최종 라인업
  const L = ['top', 'top', 'top', 'top', 'mid', 'mid', 'mid', 'jg', 'adc', 'sup'];
  await A.evaluate(async ({ ids, L }) => { const c = await import('/js/core.js'); await c.S.store.tx('meta', 'board', (r) => { const picks = { ...r.picks }, done = { ...(r.done || {}) }; ids.forEach((id, i) => { if (i) { picks[id] = [L[i], 'any']; done[id] = 1; } }); return { ...r, picks, done }; }); }, { ids, L });
  await A.waitForTimeout(500); await A.click('#modal.on [data-a=bdDone]');
  await A.waitForSelector('#modal.on .lp.drawing .dr-tl', { timeout: 8000 });
  ok(await until(async () => !!(await A.$('#modal.on .dr-sh .lp-ico')), 9000), '추첨 무대 머리 표시');
  const look = await A.evaluate(() => { const s = document.querySelector('#modal.on .sheet.lp-sheet'), ico = document.querySelector('.lp.drawing .dr-sh .lp-ico'); return { bg: getComputedStyle(s).backgroundImage, emb: getComputedStyle(ico).backgroundImage }; });
  ok(/img\/draw\/bg-pc\.webp/.test(look.bg) && /img\/draw\/(top|jg|mid|adc|sup)\.webp/.test(look.emb), '추첨 창: 배경 그림·라인 문장 그림 → ' + look.emb.slice(-30));
  ok(await A.$$eval('#modal.on .dr-board .dr-slot', (x) => x.length === 10), '확정 보드 10칸(5라인 × 2)');
  const sl = await until(async () => A.evaluate(() => !!document.querySelector('#modal.on .sl-mac .sl-strip .sl-c')), 15000) && await A.evaluate(() => { const ar = [...document.querySelectorAll('#modal.on .sl-leg span')], cs = [...document.querySelectorAll('#modal.on .sl-strip .sl-c')], n = ar.length; const hs = cs.slice(0, n).map((c) => c.getBoundingClientRect().height), ws = ar.map((a) => parseFloat(a.style.getPropertyValue('--w'))); return { n, hs, ws, pct: ar.every((a) => /\d+%/.test(a.innerText)) }; });
  ok(sl && sl.n >= 2 && sl.pct && sl.hs.every((h, i) => Math.abs(h / sl.hs[0] - sl.ws[i] / sl.ws[0]) < 0.08 || h <= 36), `슬롯머신: 릴 칸 높이·영역 띠 넓이 = 확률(그림 기계) → ${JSON.stringify(sl && { hs: sl.hs.map(Math.round), ws: sl.ws })}`);
  const y1 = await A.evaluate(() => document.querySelector('#modal.on .sl-strip')?.style.transform || ''); await A.waitForTimeout(400); const y2 = await A.evaluate(() => document.querySelector('#modal.on .sl-strip')?.style.transform || '');
  ok(y1 && y2 && y1 !== y2, `릴이 돎(${y1.slice(0, 40)} → ${y2.slice(0, 40)})`);
  ok(await until(async () => A.evaluate(() => { const m = document.querySelector('#modal.on .sl-mac.win'); if (!m) return false; const h = m.querySelector('.sl-c.hit'), ln = m.querySelector('.sl-line').getBoundingClientRect(), r = h?.getBoundingClientRect(); return !!h && r.top <= ln.top + 1 && r.bottom >= ln.bottom - 1 && m.querySelector('.sl-ban b').textContent === h.querySelector('b').textContent.replace(/나$/, ''); }), 15000), '멈춘 칸이 결승선 위 · 확정 배너 이름 = 그 칸');
  ok(await until(async () => A.evaluate(() => !!document.querySelector('#modal.on .dr-slot.on'))), '확정 보드 칸 채움');
  await A.click('#modal.on [data-a=bdSkip]');
  ok(await until(async () => !!(await A.$('#modal.on .lf'))), '건너뛰기 → 최종 라인업 그대로');
  // 휴대폰: ⋯ 메뉴 안에 AI·진영 교체·비우기
  const M = await client(b, be, 'WORK', 'M'); await M.setViewportSize({ width: 390, height: 844 });
  await open(M, 'today', 1000);
  if (await M.$('#modal.on')) { await M.keyboard.press('Escape'); await M.waitForTimeout(400); }
  ok((await M.isVisible('[data-a=tMenu]')) && !(await M.isVisible('.td-acts [data-a=tSwap]')), '휴대폰: ⋯만 보이고 진영 교체는 숨김');
  await M.click('[data-a=tMenu]'); await M.waitForTimeout(200);
  ok((await M.isVisible('.td-acts [data-a=tSwap]')) && (await M.isVisible('.td-acts [data-a=tClear]')) && (await M.isVisible('.td-acts [data-a=tAi]')), '⋯ 누르면 AI 추천·진영 교체·비우기');
  await M.mouse.click(20, 600); await M.waitForTimeout(200);
  ok(!(await M.isVisible('.td-acts [data-a=tSwap]')), '바깥을 누르면 닫힘');
  await b.close();
})();
