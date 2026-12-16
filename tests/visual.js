// 화면 점검(2026-12-16): 주요 화면을 PC(1280)·휴대폰(390)으로 열어
//  1) 가로 넘침: 페이지가 옆으로 밀리거나, 화면 밖으로 삐져나간 칸(가로 스크롤 상자 안은 제외)이 있으면 ✗
//  2) 잘린 글자: 칸보다 긴 글이 '…' 없이 잘려 안 보이면 ✗
//  3) 화면 오류(pageerror)가 나면 ✗
// 화면 비교(직접 실행할 때만): node tests/visual.js --diff [기준=origin/main]
//   기준 버전과 지금 파일로 같은 화면을 찍어 픽셀을 비교하고, 바뀐 화면을 전/후/차이 그림으로 모은 보고서(HTML)를 만든다.
//   디자인을 크게 고친 뒤 의도하지 않은 곳이 바뀌었는지 눈으로 확인하는 용도. STRICT=1 이면 바뀐 화면이 있을 때 ✗(정리만 하고 화면은 그대로여야 할 때)
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path'); const os = require('os');
const { makeSeed, device, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const args = process.argv.slice(2); const DIFF = args.includes('--diff'); const BASE = args.find((a) => !a.startsWith('-')) || 'origin/main';
const STRICT = process.env.STRICT === '1'; const OUT = process.env.OUT || path.join(os.tmpdir(), 'naejeon-visual');
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
// [이름, 주소, 화면을 연 뒤 할 일(관리 탭 누르기 등)]
const tab = (t) => (p) => p.evaluate((t) => document.querySelector(`[data-a=admTab][data-t=${t}]`)?.click(), t);
const SCREENS = [
  ['home', 'home'], ['today', 'today'], ['matches', 'matches'], ['players', 'players'], ['player', 'players/p0'], ['vs', 'players/vs/p0/p1'], ['rank', 'rank'],
  ['champs', 'champs'], ['lrank', 'lrank'], ['scores', 'scores'], ['talk', 'talk'], ['vote', 'vote'], ['gacha', 'gacha'], ['me', 'me'],
  ['auction', 'auction'], ['recap', 'recap'], ['recruit', 'recruit'], ['maker', 'maker'], ['xmas', 'xmas'],
  ['admin-players', 'admin', tab('players')], ['admin-play', 'admin', tab('play')], ['admin-event', 'admin', tab('event')],
  ['admin-server', 'admin', tab('server')], ['admin-config', 'admin', tab('config')], ['admin-titles', 'admin', tab('titles')],
].filter((s) => !ONLY || ONLY.some((o) => s[0].startsWith(o)));
const DEVICES = [['pc', {}], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }]];
// 찍을 때마다 같은 그림이 나오게: 움직임 끄기, 깜빡이는 커서 숨김, 무작위 고정
const STILL = '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important;caret-color:transparent!important}';
const SEEDRAND = () => { let a = 20261216; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// 화면 안에서 넘침·잘림 찾기
const AUDIT = () => {
  const W = innerWidth, out = { page: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - W, over: [], clip: [], noname: [] };
  const name = (e) => (e.id ? '#' + e.id : e.tagName.toLowerCase()) + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  const scroller = (e) => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (/auto|scroll|hidden|clip/.test(s.overflowX)) return a; } return null; };
  const shown = (e, cs) => cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && !e.closest('[aria-hidden=true],.oos-skip');
  for (const e of document.querySelectorAll('#main *, #side *, #top *, .modal *, .ov *')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(e); if (!shown(e, cs) || cs.position === 'fixed' && r.right < 0) continue;
    if (r.right > W + 1 && r.left < W) { const sc = scroller(e); const sr = sc?.getBoundingClientRect(); if (!sc || sr.right > W + 1) out.over.push(`${name(e)} 오른쪽 끝 ${Math.round(r.right)}px`); }
    // 글이 '…' 없이 잘림: 글자를 직접 가진 칸, overflow 숨김, 내용이 칸보다 2px 넘게 넓음
    if (/hidden|clip/.test(cs.overflowX) && cs.textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 2 && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !/INPUT|SELECT|TEXTAREA|svg/i.test(e.tagName)) out.clip.push(`${name(e)} "${e.textContent.trim().slice(0, 20)}" ${e.scrollWidth}>${e.clientWidth}`);
  }
  // 이름 없는 단추·그림·입력칸(화면 읽기 도구가 읽을 말이 없음)
  const said = (e) => (e.getAttribute('aria-label') || e.getAttribute('title') || e.innerText || e.getAttribute('alt') || [...e.querySelectorAll('img[alt]')].map((i) => i.alt).join('') || '').trim();
  for (const e of document.querySelectorAll('button, a[href], [role=button], summary, img, input:not([type=hidden]), select, textarea')) {
    const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); if (!r.width || !r.height || !shown(e, cs)) continue;
    const bad = e.tagName === 'IMG' ? !e.hasAttribute('alt') : /INPUT|SELECT|TEXTAREA/.test(e.tagName) ? !(e.getAttribute('aria-label') || e.title || e.labels?.length || e.placeholder || e.getAttribute('aria-labelledby')) : !said(e);
    if (bad) out.noname.push(name(e) + (e.dataset.a ? `[${e.dataset.a}]` : ''));
  }
  out.noname = [...new Set(out.noname)].slice(0, 6);
  out.over = [...new Set(out.over)].slice(0, 6); out.clip = [...new Set(out.clip)].slice(0, 6); return out;
};

async function shoot(b, be, tree, dev, opts, dir) {
  const ctx = await device(b, be, tree, '점검' + dev, opts); const q = await client(b, be, tree, '점검' + dev, { ctx });
  await q.addInitScript(SEEDRAND); await q.addInitScript((css) => { addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); }); }, STILL);
  await q.addInitScript(() => { localStorage.setItem('naejeon:xmas', '0'); });
  const res = {};
  for (const [nm, hash, act] of SCREENS) {
    q.errs.length = 0;
    await open(q, hash, 900); if (act) { await act(q); await q.waitForTimeout(500); }
    await q.evaluate(() => Promise.all([document.fonts?.ready, ...[...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 1500); }))])).catch(() => {});
    await q.evaluate(() => scrollTo(0, 0)); await q.waitForTimeout(200);
    const a = await q.evaluate(AUDIT); a.errs = [...q.errs];
    if (dir) { const f = path.join(dir, `${nm}-${dev}.png`); await q.screenshot({ path: f, fullPage: true }); a.png = f; }
    res[nm] = a;
  }
  await ctx.close(); return res;
}

// 두 그림을 브라우저 캔버스로 비교 → 바뀐 픽셀 비율·차이 그림
async function compare(b, fa, fb, fd) {
  const pg = await (await b.newContext()).newPage();
  const r = await pg.evaluate(async ([A, B]) => {
    const load = (u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = u; });
    const [ia, ib] = await Promise.all([load(A), load(B)]); const w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
    const cv = (i) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#f0f'; x.fillRect(0, 0, w, h); x.drawImage(i, 0, 0); return x.getImageData(0, 0, w, h); };
    const da = cv(ia), db = cv(ib); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); const o = x.createImageData(w, h); let n = 0;
    for (let k = 0; k < da.data.length; k += 4) { const d = Math.max(Math.abs(da.data[k] - db.data[k]), Math.abs(da.data[k + 1] - db.data[k + 1]), Math.abs(da.data[k + 2] - db.data[k + 2]));
      const g = (db.data[k] + db.data[k + 1] + db.data[k + 2]) / 12; if (d > 24) { n++; o.data[k] = 255; o.data[k + 1] = 40; o.data[k + 2] = 60; } else { o.data[k] = o.data[k + 1] = o.data[k + 2] = g; } o.data[k + 3] = 255; }
    x.putImageData(o, 0, 0); return { ratio: n / (w * h), size: ia.width === ib.width && ia.height === ib.height ? '' : `${ia.width}×${ia.height} → ${ib.width}×${ib.height}`, png: c.toDataURL('image/png') };
  }, ['data:image/png;base64,' + fs.readFileSync(fa).toString('base64'), 'data:image/png;base64,' + fs.readFileSync(fb).toString('base64')]);
  fs.writeFileSync(fd, Buffer.from(r.png.split(',')[1], 'base64')); await pg.context().close(); return r;
}

(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const mk = () => { const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d); return be; };
  if (DIFF) fs.rmSync(OUT, { recursive: true, force: true });
  const rows = [];
  for (const [dev, opts] of DEVICES) {
    const dW = DIFF ? path.join(OUT, 'after') : null, dB = DIFF ? path.join(OUT, 'before') : null;
    if (DIFF) { fs.mkdirSync(dW, { recursive: true }); fs.mkdirSync(dB, { recursive: true }); fs.mkdirSync(path.join(OUT, 'diff'), { recursive: true }); }
    const W = await shoot(b, mk(), 'WORK', dev, opts, dW);
    for (const [nm] of SCREENS) {
      const a = W[nm]; const tag = `${dev === 'pc' ? 'PC' : '휴대폰'} ${nm}`;
      ok(a.page <= 1 && !a.over.length, `${tag}: 가로 넘침 없음${a.page > 1 ? ` (페이지 ${a.page}px 넘침)` : ''}${a.over.length ? ' — ' + a.over.join(', ') : ''}`);
      ok(!a.clip.length, `${tag}: 잘린 글자 없음${a.clip.length ? ' — ' + a.clip.join(', ') : ''}`);
      ok(!a.noname.length, `${tag}: 단추·입력칸 이름 있음${a.noname.length ? ' — ' + a.noname.join(', ') : ''}`);
      ok(!a.errs.length, `${tag}: 화면 오류 없음${a.errs.length ? ' — ' + a.errs.slice(0, 2).join(' / ') : ''}`);
    }
    if (DIFF) {
      const B = await shoot(b, mk(), BASE, dev, opts, dB);
      for (const [nm] of SCREENS) { const f = `${nm}-${dev}.png`; const r = await compare(b, B[nm].png, W[nm].png, path.join(OUT, 'diff', f)); rows.push({ f, nm, dev, ...r }); }
    }
  }
  if (DIFF) {
    const changed = rows.filter((r) => r.ratio > 0.001 || r.size).sort((x, y) => y.ratio - x.ratio);
    console.log(`\n  화면 비교(${BASE} → 지금): ${rows.length}개 중 바뀐 화면 ${changed.length}개`);
    changed.forEach((r) => console.log(`    · ${r.dev === 'pc' ? 'PC' : '휴대폰'} ${r.nm}: ${(r.ratio * 100).toFixed(2)}% 바뀜${r.size ? ` (크기 ${r.size})` : ''}`));
    const card = (r) => `<section><h2>${r.dev === 'pc' ? 'PC' : '휴대폰'} · ${r.nm} <small>${(r.ratio * 100).toFixed(2)}%${r.size ? ' · 크기 ' + r.size : ''}</small></h2><div class="g"><figure><figcaption>전(${BASE})</figcaption><img src="before/${r.f}"></figure><figure><figcaption>후(지금)</figcaption><img src="after/${r.f}"></figure><figure><figcaption>차이(빨강)</figcaption><img src="diff/${r.f}"></figure></div></section>`;
    fs.writeFileSync(path.join(OUT, 'index.html'), `<!doctype html><meta charset="utf-8"><title>화면 비교</title><style>body{font:14px sans-serif;background:#111;color:#ddd;margin:16px}h1{font-size:18px}h2{font-size:15px;margin:22px 0 8px}small{color:#e9c46a}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}figure{margin:0}img{width:100%;border:1px solid #333}figcaption{color:#999;margin-bottom:4px}</style><h1>화면 비교: ${BASE} → 지금 · 바뀐 화면 ${changed.length}/${rows.length}</h1>${changed.map(card).join('') || '<p>바뀐 화면이 없어요.</p>'}`);
    console.log(`  보고서: ${path.join(OUT, 'index.html')}`);
    if (STRICT) ok(!changed.length, `STRICT: 바뀐 화면 없음`);
  }
  await b.close();
})().catch((e) => { console.log('  ✗ 진행 중 오류: ' + e.message); process.exitCode = 1; });
