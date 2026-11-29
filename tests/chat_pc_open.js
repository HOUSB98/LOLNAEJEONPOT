const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }; const { makeSeed, client, open, Backend } = require('./harness');
(async () => { const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'PC'); await A.setViewportSize({ width: 1440, height: 900 }); await A.addInitScript(() => localStorage.setItem('naejeon:chatclosed', '0')); await open(A); await A.waitForTimeout(800);
  const x = await A.evaluate(async () => { const { S } = await import('/js/core.js'); return { open: !document.body.classList.contains('chat-closed'), n: Object.keys(S.store.data.chat).length, shown: document.querySelectorAll('#chatlog .cm,#chatlog .csys').length }; });
  ok(x.open && x.n === 20 && x.shown === 20, '넓은 PC·채팅창 열림: 처음부터 채팅 20개 ' + JSON.stringify(x) + ' · 읽기 ' + be.byCol['reads:chat']);
  // 처음부터 맨 아래: 그린 뒤 높이가 늘어나도(글꼴·그림이 늦게 받아짐) 맨 아래 유지, 위로 올려 읽는 중이면 그대로
  const gap = () => A.evaluate(() => { const l = document.getElementById('chatlog'); return Math.round(l.scrollHeight - l.scrollTop - l.clientHeight); });
  await A.evaluate(() => { const c = document.querySelector('#chatlog .cm:last-child') || document.querySelector('#chatlog').lastElementChild; c.style.paddingBottom = '160px'; }); await A.waitForTimeout(300);
  const g1 = await gap();
  await A.evaluate(() => { const l = document.getElementById('chatlog'); l.scrollTop = 0; l.dispatchEvent(new Event('scroll')); }); await A.waitForTimeout(100);
  await A.evaluate(() => { document.querySelector('#chatlog').firstElementChild.style.paddingTop = '120px'; }); await A.waitForTimeout(300);
  const t2 = await A.evaluate(() => document.getElementById('chatlog').scrollTop);
  ok(g1 < 2 && t2 === 0, `채팅: 늦게 높이가 늘어도 맨 아래 유지(남은 ${g1}px) · 위로 올려 읽는 중이면 그대로(${t2})`);
  ok(!A.errs.length, '페이지 오류: ' + (A.errs.join('|') || '없음'));
  await b.close(); })();
