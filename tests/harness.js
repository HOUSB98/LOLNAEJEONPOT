// 여러 기기 동시 접속 시험 도구: tree('WORK' 또는 git 커밋)의 사이트를 Firebase 모드(?k=test)로 띄우고 가짜 Firestore(backend)에 붙인다.
const { chromium } = require('playwright'); const { execSync } = require('child_process'); const fs = require('fs'), path = require('path');
const { Backend } = require('./backend');
// 시험 시계 고정(2026-12-09): 크리스마스 이벤트·시즌·연말 결산처럼 날짜에 따라 화면이 달라지는 기능이 많아서, 시험은 늘 같은 날(기본 2026-12-09 16:00 한국)에서 돈다.
// Node(가짜 Firestore 서버 시각·시험 코드)와 브라우저 페이지에 같은 차이(SHIFT)를 더한다 — 시간은 그대로 흐르고 시작점만 옮긴다. TEST_NOW=ISO 시각으로 바꾸거나 REAL_TIME=1 이면 실제 시계
const PIN_AT = process.env.REAL_TIME ? 0 : Date.parse(process.env.TEST_NOW || '2026-12-09T16:00:00+09:00');
const SHIFT = PIN_AT ? PIN_AT - Date.now() : 0;
function shiftDate(g, s) { // g = 전역 객체(global·window). new Date() · Date.now() · Date() 모두 옮긴다(인자를 준 new Date(x)는 그대로)
  if (!s || g.Date.__shift) return;
  const R = g.Date;
  function D(...a) { if (!new.target) return new R(R.now() + s).toString(); return a.length ? new R(...a) : new R(R.now() + s); }
  D.prototype = R.prototype; D.now = () => R.now() + s; D.parse = R.parse; D.UTC = R.UTC; D.__shift = s;
  g.Date = D;
}
shiftDate(global, SHIFT);
const REPO = process.env.REPO || path.join(__dirname, '..'); // 기본: 이 저장소(REPO=다른 폴더 로 옛 버전과 비교 가능)
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
const PNG = fs.readFileSync(path.join(REPO, 'og.png'));
const gitCache = {};
const file = (tree, f) => { if (tree === 'WORK') { const p = path.join(REPO, f); return fs.existsSync(p) ? fs.readFileSync(p) : null; } const k = tree + ':' + f; if (!(k in gitCache)) { try { gitCache[k] = execSync(`git -C ${REPO} show ${tree}:${f}`, { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { gitCache[k] = null; } } return gitCache[k]; };
async function makeSeed(browser) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  await ctx.route('https://site.test/**', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
  if (SHIFT) await ctx.addInitScript(shiftDate.toString() + `;shiftDate(window, ${SHIFT});`);
  const p = await ctx.newPage(); await p.goto('https://site.test/'); await p.evaluate(require('./seed.js'));
  const out = await p.evaluate(() => Object.fromEntries(['players', 'matches', 'chat', 'posts'].map((c) => [c, Object.values(JSON.parse(localStorage.getItem('naejeon:local:' + c) || '{}'))])));
  await ctx.close();
  const now = Date.now();
  out.matches.forEach((m) => (m.upd = { __ts: m.at }));
  out.meta = [{ id: 'settings', leagueName: '시험 리그' }, { id: 'luck', miss: {} }, { id: 'scorelog', items: [] }, { id: 'kicks' }];
  out.presence = Array.from({ length: 30 }, (_, i) => ({ id: 'dev' + i, nick: '예전기기' + i, at: now - (i < 3 ? i * 60e3 : 20 * 60e3 + i * 40 * 60e3) }));
  const ids = out.players.map((p) => p.id);
  out.auctions = Array.from({ length: 12 }, (_, i) => ({ id: 'au' + i, name: '경매 ' + i, createdAt: now - i * 864e5, status: 'lobby', host: 'h' + i, deleted: i % 5 === 4,
    cfg: { points: 1000, unit: 10, sec: 15, ext: 5, size: 5, hide: false, mode: 'live' },
    teams: [0, 1].map((t) => ({ name: '팀' + t, captain: ids[t], token: 'tk' + t, points: 1000, members: [] })), pool: ids.slice(2, 10), unsold: [], round: 1, cur: null, log: [], chat: [] }));
  return out;
}
async function device(browser, be, tree, name, opts = {}) {
  const { maint, login, ...cOpts } = opts; // maint: 점검 화면 시험(maint.js)만 점검 모드를 켠다. 다른 시험은 평소 화면으로
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 860 }, ...cOpts }); // opts: 휴대폰 흉내(isMobile·hasTouch·viewport) 등
  await ctx.route(/workers\.dev|ddragon|fonts\.|jsdelivr|communitydragon|kakaocdn|kakao\.com/, (r) => r.fulfill({ status: 404, body: '' })); // 진짜 연동 서버로는 절대 보내지 않는다
  await be.attach(ctx, () => name);
  await ctx.route('https://site.test/**', (r) => { const u = new URL(r.request().url()); let f = decodeURIComponent(u.pathname).replace(/^\//, '') || 'index.html'; let b = file(tree, f); if (!b) return r.fulfill({ status: 404, body: '' }); if (f === 'js/config.js') b = maint ? String(b).replace(/export const MAINT = false/, 'export const MAINT = true') : String(b).replace(/export const MAINT = true/, 'export const MAINT = false'); r.fulfill({ status: 200, body: b, headers: { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' } }); });
  if (!login) await ctx.addInitScript(() => { if (location.origin === 'https://site.test') localStorage.setItem('naejeon:loginskip', '1'); }); // 로그인 창(js/login.js)은 login.js 시험만. 다른 시험은 예전처럼 바로 들어간다(가짜 사이트 주소에서만 통함)
  ctx.devName = name; return ctx;
}
async function client(browser, be, tree, name, opts = {}) {
  const ctx = opts.ctx || await device(browser, be, tree, name);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message.slice(0, 160)));
  p.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) p.errs.push('console: ' + m.text().slice(0, 160)); });
  // 가짜 시계(시험 시계 고정과 같은 시작점). Playwright는 같은 Node 안에서 돌아 옮겨 둔 Date.now(SHIFT)로 설치 시각을 기록하고,
  // 페이지를 열 때 '실제 시각 − 기록 시각'만큼 더 흘려 버린다 → 시작 시각이 −SHIFT만큼 어긋남(예: 05:58:30을 줬는데 06:25에 시작). 그만큼 미리 빼 준다.
  if (opts.clock) { const t = opts.clock === true ? Date.now() : +new Date(opts.clock.time ?? Date.now()); await p.clock.install({ ...(opts.clock === true ? {} : opts.clock), time: t + SHIFT }); }
  else if (SHIFT) await p.addInitScript(shiftDate.toString() + `;shiftDate(window, ${SHIFT});`);
  await p.addInitScript((n) => { if (location.origin !== 'https://site.test') return; localStorage.setItem('naejeon:nick', n); localStorage.setItem('naejeon:lite', '1'); sessionStorage.setItem('naejeon:welcomed', '1'); localStorage.setItem('naejeon:welcomed', '1'); localStorage.setItem('naejeon:chatclosed', '1'); sessionStorage.setItem('naejeon:xpop', '1'); if (localStorage.getItem('naejeon:hbf') === null) localStorage.setItem('naejeon:hbf', '1'); }, name); // 크리스마스 공지 창(12/1~3)은 안 띄우고, 홈 '소식'은 펼친 채로(각각 xmas_event.js에서 따로 시험)
  // 접속할 때 뜨는 '안 읽은 게시판 글' 카드(js/talk.js)가 다른 시험의 화면 위쪽 버튼을 가리지 않게 기본은 읽은 것으로(vote.js 시험만 unread:true)
  if (!opts.unread) await p.addInitScript(() => { if (location.origin === 'https://site.test') localStorage.setItem('naejeon:talkread:test:', String(Date.now() + 864e7)); });
  p.ctx = ctx; p.name = name;
  return p;
}
// 화면 열기: 가짜 Firestore 의 첫 전달이 가끔 늦어 화면이 안 열릴 때가 있어, 15초 안에 안 열리면 한 번 새로 연다(새로 열었으면 기록에 남김)
const ready = (p, ms) => p.waitForFunction(() => window.NP_OK && document.querySelector('#presence .prh') && (document.getElementById('main').innerText || '').length > 50, null, { timeout: ms });
const open = async (p, hash = 'home', wait = 800) => {
  await p.goto('https://site.test/?k=test#/' + hash);
  if (!(await ready(p, 15000).then(() => true).catch(() => false))) { console.log(`   (${p.name || ''} 화면이 15초 안에 안 열려 새로 엶)`); await p.goto('https://site.test/?k=test#/' + hash); await ready(p, 30000); }
  if (wait) await p.waitForTimeout(wait);
};
module.exports = { makeSeed, device, client, open, Backend, REPO };
