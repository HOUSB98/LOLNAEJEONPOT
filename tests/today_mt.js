// 팀 구성하기(2026-12-14): 점수 차 단계 연출(균형·접전·우세·도전, 문턱은 관리 화면 설정) · 시리즈 점수판(VS 자리) · 분석 창
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  for (let i = 0; i < 10; i++) seed.players.push({ id: 'q' + i, name: '고정' + i, scores: { top: 10, jg: 10, mid: 10, adc: 10, sup: 10 }, mainLane: 'top' });
  seed.players.push({ id: 'z1', name: '강자', scores: { top: 15, jg: 15, mid: 15, adc: 15, sup: 15 }, mainLane: 'top' });
  seed.players.push({ id: 'z2', name: '초강자', scores: { top: 45, jg: 45, mid: 45, adc: 45, sup: 45 }, mainLane: 'top' });
  seed.players.push({ id: 'z3', name: '중간', scores: { top: 25, jg: 25, mid: 25, adc: 25, sup: 25 }, mainLane: 'top' });
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); await A.addInitScript(() => localStorage.setItem('naejeon:lite', '0'));
  await open(A, 'today', 1200);
  const set = (bl, rd) => A.evaluate(async ([bl, rd]) => { const { refresh } = await import('/js/core.js'); const { setDraftTeams } = await import('/js/today.js'); setDraftTeams(bl, rd, 'min'); refresh(); }, [bl, rd]).then(() => A.waitForTimeout(2300)); // 'min': AI 추천 기준을 고른 라인업(고르기 전엔 효과 없음, ai_vote.js) · 색·분위기 칸은 글자가 부딪히는 순간(약 1.25초(WebGL))에 바뀜
  const st = () => A.evaluate(() => { const a = document.querySelector('.arena'); return { mt: document.getElementById('main').dataset.mt || '', ac: a.classList.contains('mt-' + (document.getElementById('main').dataset.mt || 'x')), fx: a.querySelector(':scope>.mtfx')?.dataset.k || '', bl: getComputedStyle(document.getElementById('main')).getPropertyValue('--blue').trim(), tag: document.querySelector('.mt-tag em')?.textContent || '', inn: a.classList.contains('mt-in'), ser: document.querySelector('.sb-vs.ser')?.innerText.replace(/\s/g, '') || '', ana: document.querySelectorAll('.orc .orc-t').length, empty: !!document.querySelector('.orc.wait') }; });
  const R = ['q5', 'q6', 'q7', 'q8', 'q9'];
  await set(['q0', 'q1', 'q2', 'q3'], R);
  let s = await st(); ok(!s.mt && !s.tag && s.empty, '9명: 연출 없음 · 분석 칸은 열 명 대기 안내');
  await set(['q0', 'q1', 'q2', 'q3', 'q4'], R);
  s = await st(); ok(s.mt === 'even' && s.ac && s.fx === 'even' && s.tag === '均衡' && s.inn && s.ana === 2, `점수 같음: 균형(均衡) · 분위기 칸 · 성립 연출 · 분석 칸 블루·레드 플랜 (${JSON.stringify(s)})`);
  await set(['z1', 'q1', 'q2', 'q3', 'q4'], R);
  s = await st(); ok(s.mt === 'close' && s.fx === 'close' && s.tag === '接戰', '5점 차: 접전(接戰, 50점 만점에서 7.5점 이하)');
  await set(['z3', 'q1', 'q2', 'q3', 'q4'], R);
  s = await st(); ok(s.mt === 'lead' && s.fx === 'lead' && s.tag === '優勢' && s.ac, '15점 차: 우세(優勢, 접전과 도전 사이 · 연노랑·연주황)');
  await A.waitForTimeout(1500);
  { const c = await A.evaluate(() => { const m = document.getElementById('main'), cs = getComputedStyle(m); return [cs.getPropertyValue('--blue').trim(), cs.getPropertyValue('--red').trim(), document.querySelectorAll('.arena>.mtfx .mt-sun').length]; });
    ok(/ffd96b|255, 217, 107/i.test(c[0]) && /ffab6e|255, 171, 110/i.test(c[1]) && c[2] > 0, '우세 색(연노랑·연주황)·햇살 입자 ' + JSON.stringify(c)); }
  // 관리 화면 설정(meta/settings.mtClose·mtChal)으로 문턱 바꾸기: 접전 20점 이하로 → 15점 차가 접전
  be.write('meta', 'settings', { ...(be.db.meta.settings || {}), mtClose: 20, mtChal: 40, mtSm: 50 }); await A.waitForFunction(() => document.getElementById('main').dataset.mt === 'close', null, { timeout: 6000 }).catch(() => {}); await A.waitForTimeout(300);
  s = await st(); ok(s.mt === 'close', '설정에서 접전 문턱 20점 → 15점 차도 접전');
  be.write('meta', 'settings', { ...(be.db.meta.settings || {}), mtClose: 0, mtChal: 0 }); await A.waitForFunction(() => document.getElementById('main').dataset.mt === 'lead', null, { timeout: 6000 }).catch(() => {}); await A.waitForTimeout(300);
  s = await st(); ok(s.mt === 'lead', '설정을 비우면 기본값(7.5·25)');
  await set(['z2', 'q1', 'q2', 'q3', 'q4'], R);
  s = await st(); ok(s.mt === 'chal' && s.fx === 'chal' && s.tag === '挑戰', '35점 차: 도전(挑戰, 25점 이상)');
  // 시리즈 점수판: 저장하면 같은 열 명으로 이어지는 시리즈 → VS 자리에 1:0, 진영을 바꿔도 팀을 따라감
  ok(!s.ser, '저장 전: VS 그대로');
  const save = async (w) => { await A.click(`[data-a=tWinSave][data-w=${w}]`); await A.waitForSelector('#tsv-ok', { timeout: 8000 }); await A.click('#tsv-ok'); await A.waitForTimeout(900); };
  await save('blue'); s = await st(); ok(s.ser === '1:0', `블루 승리 저장 → 1:0 (${s.ser})`);
  await save('red'); s = await st(); ok(s.ser === '1:1', `레드 승리 저장 → 1:1 (${s.ser})`);
  await save('blue'); await A.click('[data-a=tSwap]'); await A.waitForTimeout(400); s = await st(); ok(s.ser === '1:2', `진영 교체하면 점수도 따라감 → 1:2 (${s.ser})`);
  // 같은 열 명이면 확인 창에 '새 시리즈로 시작' 칸(아래 결과 칸을 없앤 뒤 여기로 옮김) → 체크하고 저장하면 새 시리즈 1:0
  { await A.click('[data-a=tWinSave][data-w=red]'); await A.waitForSelector('#tsv-ok', { timeout: 8000 });
    const t = await A.evaluate(() => document.querySelector('#modal.on .tsv-ser')?.innerText || '');
    ok(/새 시리즈로 시작/.test(t) && /4번째 판/.test(t), '확인 창: 새 시리즈 선택 칸(아니면 4번째 판) ' + t);
    await A.click('#modal.on .tsv-ser input'); await A.waitForTimeout(300); await A.click('#tsv-ok'); await A.waitForTimeout(900);
    const last = Object.values(be.db.matches).sort((x, y) => y.at - x.at)[0];
    ok(last.seriesId === last.id, '체크하고 저장하면 새 시리즈로 저장'); }
  console.log('오류:', A.errs.join(' | ') || '없음'); ok(!A.errs.length, '페이지 오류 없음');
  await b.close();
})();
