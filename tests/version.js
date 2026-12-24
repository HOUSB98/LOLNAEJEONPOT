// 들어오자마자 새 버전 확인(2026-12-24, index.html NP_VC): 저장된 옛 화면으로 열리면 스스로 한 번만 다시 열어 새 버전으로 · 무한 새로고침 없음 ·
// 이미 만지기 시작했으면 띠로만 알림 · 서버가 더 옛것이거나 확인에 실패하면 그대로
const { chromium } = require('playwright'); const { makeSeed, client, Backend } = require('./harness'); const fs = require('fs'), path = require('path');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b), be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const now = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), NEW = now.match(/var V = '([^']+)'/)[1], as = (v) => now.replace(`var V = '${NEW}'`, `var V = '${v}'`), OLD = '20200101a';
  // cache: 기기에 저장된 화면의 버전 · server: 서버의 버전 · stuck: 다시 받아도 저장된 것이 안 바뀌는 경우
  const go = async (n, { cache, server = NEW, stuck, touch, fail }) => {
    const P = await client(b, be, 'WORK', n); let nav = 0, cur = cache;
    await P.ctx.route((u) => u.origin === 'https://site.test' && u.pathname === '/', async (r) => {
      const q = r.request(), send = (v) => r.fulfill({ body: as(v), contentType: 'text/html' });
      if (q.isNavigationRequest()) { nav++; return send(cur); }
      if (fail) return r.abort(); if (touch) await new Promise((x) => setTimeout(x, 1500));
      if (!q.url().includes('vc=') && !stuck) cur = server; return send(server); });
    await P.goto('https://site.test/?k=test#/rank'); if (touch) { await P.waitForTimeout(500); await P.mouse.click(5, 5); } await P.waitForTimeout(4500);
    const s = await P.evaluate(() => ({ v: window.NP_V, bar: !!document.getElementById('verbar'), hash: location.hash, up: !!window.NP_OK })); return { ...s, nav, errs: P.errs }; };
  const [a, s, t, o, f, x] = await Promise.all([go('A', { cache: OLD }), go('S', { cache: OLD, stuck: true }), go('T', { cache: OLD, touch: true }), go('O', { cache: NEW, server: OLD }), go('F', { cache: OLD, fail: true }), go('X', { cache: NEW })]);
  ok(a.v === NEW && a.nav === 2 && !a.bar && a.hash === '#/rank' && a.up, `저장된 옛 화면으로 열림 → 스스로 한 번 다시 열어 새 버전, 보던 화면 그대로 ${JSON.stringify(a)}`);
  ok(s.nav === 2 && s.bar && s.up, `다시 열어도 옛 화면이면 되풀이하지 않고 띠로 알림 (연 횟수 ${s.nav})`);
  ok(t.nav === 1 && t.bar && t.v === OLD, '이미 만지기 시작했으면 다시 열지 않고 띠로 알림');
  ok(o.nav === 1 && o.v === NEW && !o.bar, '서버 일부가 아직 옛 버전이어도 옛것으로 돌아가지 않음');
  ok(f.nav === 1 && f.up && !f.bar, '확인에 실패해도 사이트는 그대로 열림'); ok(x.nav === 1 && !x.bar, '이미 최신이면 아무 일 없음');
  const e = [a, s, t, o, x].flatMap((z) => z.errs); ok(!e.length, '페이지 오류 없음 ' + e.join(' | ')); await b.close();
})();
