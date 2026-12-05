// 팀 구성 정마대전 연출: 블루·레드가 각각 한 문파 다섯 명이면 문파 색·이름·메달·꽃잎/마기·성립 연출, 깨지면 바로 원래대로.
// 화면 전체를 다시 그리지 않고(경기장 칸 그대로) 연출 칸만 붙였다 뗌, 가벼운 모드에선 계속 도는 꽃잎·마기만 끔
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  seed.players.forEach((p, i) => (p.guild = i % 2 ? 'm' : 'j')); seed.meta.push({ id: 'guild', at: Date.now() - 3 * 864e5 });
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); await A.addInitScript(() => { localStorage.setItem('naejeon:lite', '0'); localStorage.setItem('naejeon:gwmute', '1'); });
  await open(A, 'today', 1200);
  const ids = await A.evaluate(async () => { const { S } = await import('/js/core.js'); const ps = Object.values(S.store.data.players).filter((x) => !x.deleted && S.st.P[x.id]); return { j: ps.filter((x) => x.guild === 'j').slice(0, 5).map((x) => x.id), m: ps.filter((x) => x.guild === 'm').slice(0, 5).map((x) => x.id) }; });
  const set = (blue, red) => A.evaluate(async ([bl, rd]) => { const { setDraftTeams } = await import('/js/today.js'); setDraftTeams(bl, rd); }, [blue, red]);
  const st = () => A.evaluate(() => { const a = document.querySelector('#main .arena'); return { cls: a.className, fx: document.querySelectorAll('#main .arena>.gwfx').length, petals: document.querySelectorAll('.gw-j i').length, embers: document.querySelectorAll('.gw-m i').length, nm: [...document.querySelectorAll('.sb small')].map((e) => e.textContent).join('|'), med: document.querySelectorAll('.sb .sb-med').length, win: [...document.querySelectorAll('.wbtn')].map((e) => e.textContent).join('|'), vs: document.querySelector('.sb-vs')?.textContent, snd: !!document.querySelector('.syn .gw-snd'), blue: getComputedStyle(document.querySelector('.slot.blue')).borderLeftColor, mark: a.__mark || 0 }; });
  await set([ids.j[0], ...ids.m.slice(1)], [ids.m[0], ...ids.j.slice(1)]); await A.waitForTimeout(500); // 섞인 팀
  let s = await st(); ok(!/gw/.test(s.cls) && !s.fx && s.nm === 'BLUE TEAM|RED TEAM' && !s.med && s.win === 'BLUE블루 승리|RED레드 승리' && s.vs === 'VS' && !s.snd, '문파가 섞이면 평소 그대로(블루·레드)');
  const plain = s.blue;
  await A.evaluate(() => { document.querySelector('#main .arena').__mark = 7; }); // 경기장 칸이 그대로인지(통째로 다시 그리지 않음) 표시
  await set(ids.j, ids.m); await A.waitForFunction(() => /245, 154, 194/.test(getComputedStyle(document.querySelector('.slot.blue')).borderLeftColor), null, { timeout: 3000 }).catch(() => {}); await A.waitForTimeout(100); // 칸 색은 0.2초 동안 부드럽게 바뀜(느린 PC에서도 끝날 때까지 기다림)
  s = await st();
  ok(/\bgw\b/.test(s.cls) && /gw-bj/.test(s.cls) && s.fx === 1 && s.petals === 14 && s.embers === 12, '정마대전: 경기장에 문파 표시·꽃잎 14·마기 12');
  ok(s.nm === '正派정파|魔敎마교' && s.med === 2 && s.win === '正派정파 승리|魔敎마교 승리' && s.vs === '正VS魔' && s.snd, '팀 이름·메달·VS 패·결과 버튼이 문파로, 효과음 버튼');
  ok(s.blue !== plain && /245, 154, 194/.test(s.blue), `블루 쪽 칸 테두리가 정파 색으로(${plain} → ${s.blue})`);
  ok(s.mark === 7, '경기장 칸은 그대로 두고 연출 칸만 붙임(화면 전체 다시 그리지 않음)');
  ok(/gw-in/.test(s.cls) || (await A.evaluate(() => new Promise((r) => setTimeout(() => r(document.querySelector('#main .arena').classList.contains('gw-in')), 400)))), '성립 순간 연출 시작');
  ok(await A.evaluate(() => { const r = document.querySelector('.ladv'); return !r || /245, 154, 194|160, 101, 228/.test(getComputedStyle(r, '::after').backgroundImage); }), '라인 우세 막대도 문파 색');
  await A.waitForTimeout(2800);
  ok(!(await A.evaluate(() => document.querySelector('#main .arena').classList.contains('gw-in'))), '연출은 약 2.6초 뒤 끝남(꽃잎·마기는 계속)');
  ok(await A.evaluate(() => document.querySelector('.gw-j i').getAnimations().length > 0 && document.querySelector('.gw-m i').getAnimations().length > 0), '꽃잎·마기 계속 움직임');
  await set(ids.m, ids.j); await A.waitForTimeout(300); // 진영 바뀜: 블루 = 마교
  s = await st(); ok(/gw-bm/.test(s.cls) && s.nm === '魔敎마교|正派정파' && /160, 101, 228/.test(s.blue) && s.fx === 1, '블루가 마교면 블루 쪽이 마교 색·이름');
  await A.$eval('.syn .gw-snd', (e) => e.scrollIntoView({ block: 'center' })); await A.click('.syn .gw-snd'); await A.waitForTimeout(300); // 화면 맨 아래면 오른쪽 아래 채팅 버튼에 가려질 수 있어 가운데로
  ok(await A.evaluate(() => document.querySelector('.syn .gw-snd').getAttribute('aria-pressed') === 'true' && localStorage.getItem('naejeon:gwmute') === '0'), '효과음 버튼: 켜기(누르면 소리 미리 듣기)');
  await A.evaluate(() => document.body.classList.add('lite'));
  ok(await A.evaluate(() => getComputedStyle(document.querySelector('.gw-half')).display === 'none' && !!document.querySelector('.sb-med')), '가벼운 모드: 꽃잎·마기 끄고 색·메달은 그대로');
  await A.evaluate(() => document.body.classList.remove('lite'));
  await set([ids.j[0], ...ids.j.slice(1, 4), ids.m[4]], [ids.m[0], ...ids.m.slice(1, 4), ids.j[4]]); await A.waitForTimeout(700);
  s = await st(); ok(!/gw/.test(s.cls) && !s.fx && s.nm === 'BLUE TEAM|RED TEAM' && s.blue === plain && s.mark === 7, '한 명만 바뀌어도 바로 원래 블루·레드로(연출 칸 떼어 냄)');
  console.log('오류:', A.errs.join(' | ') || '없음'); ok(!A.errs.length, '페이지 오류 없음');
  await b.close();
})();
