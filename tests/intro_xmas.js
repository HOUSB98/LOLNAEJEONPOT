// 크리스마스 로딩창(2026-12-15, index.html NP_INK·NP_SNOW): 기간(시험 시계 12/9)이면 먹물 연출 위에 눈(캔버스 2장)·글자 위 눈·'MERRY CHRISTMAS' 낙관,
// 다시 온 사람은 약 3.9초 뒤 닫힘(평소 3초), 화면을 누르면 바로 닫힘, 크리스마스 장식을 끄면(naejeon:xmas=0) 원래 흑백 연출 그대로
const { chromium } = require('playwright'); const { makeSeed, client, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); await A.setViewportSize({ width: 1280, height: 800 });
  await A.addInitScript(() => { sessionStorage.removeItem('naejeon:welcomed'); localStorage.removeItem('naejeon:lite'); });
  await A.goto('https://site.test/?k=test#/home');
  await A.waitForFunction(() => window.NP_BOOT && Date.now() - window.NP_BOOT > 2900, null, { polling: 50 });
  const r = await A.evaluate(() => { const sp = document.getElementById('splash'), st = sp?.querySelector('.ik-stamp img'), cap = sp?.querySelector('.ik-cap'), cv = sp?.querySelectorAll('.ik-snowf canvas');
    return sp && { on: sp.classList.contains('on') && !sp.classList.contains('out'), st: st && st.complete && st.naturalWidth > 0 && +getComputedStyle(st).opacity > 0.9, cap: cap && cap.complete && cap.naturalWidth === 1100 && +getComputedStyle(cap).opacity > 0.9, cv: cv?.length, run: sp.querySelector('.ik-snowf')?.dataset.on, w: cv?.[0]?.width }; });
  ok(r?.on, '약 2.9초: 아직 로딩창(크리스마스는 0.9초 더 보여 줌)');
  ok(r?.st && r?.cap, "글자 위 눈 그림·'MERRY CHRISTMAS' 낙관이 보임 " + JSON.stringify(r));
  ok(r?.cv === 2 && r?.run === '1' && r?.w > 0, '눈 캔버스 2장이 돌아감');
  const px = await A.evaluate(() => { const c = document.querySelector('#splash .ik-sb'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; });
  ok(px > 200, '눈송이가 실제로 그려짐: ' + px + 'px');
  await A.waitForFunction(() => !document.getElementById('splash') || document.getElementById('splash').classList.contains('out'), null, { timeout: 6000 }).catch(() => {});
  ok(await A.evaluate(() => Date.now() - window.NP_BOOT < 5200 && (!document.getElementById('splash') || document.getElementById('splash').classList.contains('out'))), '약 3.9초 뒤 닫힘');
  await A.waitForTimeout(1200);
  ok(await A.evaluate(() => !document.getElementById('splash')), '닫히면 로딩창(눈 캔버스 포함)이 사라짐');
  const B = await client(b, be, 'WORK', 'B'); await B.setViewportSize({ width: 1280, height: 800 });
  await B.addInitScript(() => { sessionStorage.removeItem('naejeon:welcomed'); localStorage.setItem('naejeon:xmas', '0'); });
  await B.goto('https://site.test/?k=test#/home'); await B.waitForFunction(() => document.querySelector('#splash .ik-logo'), null, { timeout: 8000 });
  ok(await B.evaluate(() => !document.querySelector('#splash .ik-stamp, #splash .ik-cap, #splash .ik-snowf, #splash .xm')), '크리스마스 장식을 끄면 원래 흑백 연출');
  await b.close();
})();
