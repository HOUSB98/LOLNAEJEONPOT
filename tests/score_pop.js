// 점수 변동 안내 창(2026-12-15): 들어왔을 때 최근 3일 안에 라인 점수가 바뀌었으면 짧은 안내 창. 확인 버튼 없이 X·바깥·Esc로 닫힘,
// 같은 변경은 이 기기에서 한 번만, 3일 지난 변경은 안 뜸, 점수 변동 화면으로 바로 들어오면 안 뜸
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const pop = (P) => P.evaluate(() => !!document.querySelector('#modal.on .scpop'));
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b); const now = Date.now(), p = seed.players;
  seed.meta.find((m) => m.id === 'scorelog').items = [{ at: now - 4 * 864e5, pid: p[0].id, name: p[0].name, lane: 'top', from: 10, to: 12 }];
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); await A.setViewportSize({ width: 1280, height: 860 });
  await open(A, 'home', 2000);
  ok(!(await pop(A)), '4일 지난 변경만 있으면 안내 창 없음');
  be.write('meta', 'scorelog', { items: [...be.db.meta.scorelog.items, { at: now - 864e5, pid: p[1].id, name: p[1].name, lane: 'mid', from: 15, to: 18 }, { at: now - 3600e3, pid: p[2].id, name: p[2].name, lane: 'sup', from: 15, to: 13 }] });
  const B = await client(b, be, 'WORK', 'B'); await B.setViewportSize({ width: 1280, height: 860 });
  await open(B, 'home', 2000);
  const t = await B.evaluate(() => { const m = document.querySelector('#modal.on .scpop'); return m && { txt: m.closest('#modal').textContent, li: m.querySelectorAll('li').length, conf: [...m.querySelectorAll('button')].length, go: m.querySelector('a[href="#/scores"]') && 1 }; });
  ok(t && t.li === 2 && /점수 변동 안내/.test(t.txt) && /18 → 15|15 → 18/.test(t.txt) && /▲/.test(t.txt) && /▼/.test(t.txt), '최근 3일 변경 2건이 짧게 보임: ' + t?.txt?.slice(0, 120));
  ok(t?.go && t.conf === 0, "확인 버튼 없음, '점수 변동 보기' 링크만");
  await B.keyboard.press('Escape'); await B.waitForTimeout(300);
  ok(!(await pop(B)), 'Esc로 바로 닫힘');
  await B.reload(); await open(B, 'home', 2000);
  ok(!(await pop(B)), '같은 변경은 다시 안 뜸');
  be.write('meta', 'scorelog', { items: [...be.db.meta.scorelog.items, { at: Date.now(), pid: p[3].id, name: p[3].name, lane: 'jg', from: 12, to: 14 }] });
  await B.reload(); await open(B, 'home', 2000);
  ok(await pop(B), '새 변경이 생기면 다시 뜸');
  await B.click('#modal', { position: { x: 5, y: 5 } }); await B.waitForTimeout(300);
  ok(!(await pop(B)), '바깥을 누르면 닫힘');
  const C = await client(b, be, 'WORK', 'C'); await C.setViewportSize({ width: 1280, height: 860 });
  await open(C, 'home', 2000);
  await C.click('#modal.on .mh [data-a=close]'); await C.waitForTimeout(300);
  ok(!(await pop(C)), 'X로 닫힘');
  const D = await client(b, be, 'WORK', 'D'); await D.setViewportSize({ width: 1280, height: 860 });
  await open(D, 'home', 2000); await D.click('#modal.on .scpop a'); await D.waitForTimeout(800);
  ok(await D.evaluate(() => location.hash === '#/scores' && !document.querySelector('#modal.on')), "'점수 변동 보기'를 누르면 창이 닫히고 점수 변동 화면");
  const E = await client(b, be, 'WORK', 'E'); await open(E, 'scores', 2000);
  ok(!(await pop(E)), '점수 변동 화면으로 바로 들어오면 안 뜸');
  await b.close();
})();
