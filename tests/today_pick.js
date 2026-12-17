// 오늘의 내전: 팀 구성 개선(오늘 판수·점수 근거·승률 경고·챔피언 추천·저장 확인·휴대폰 분석 창 접기) · 챔피언·밴·선수 고르는 창을 연 동안 다른 사람이 라인업을 바꿔도, 고른 값이 사라지지 않고 입력된다
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'), B = await client(b, be, 'WORK', 'B');
  await open(A, 'today', 1200); await open(B, 'today', 1200);
  const draft = () => A.evaluate(async () => (await import('/js/core.js')).S.store.data.meta.todayDraft || {});
  // B가 바꾸게 한다(다른 칸)
  const bEdit = (side, i, id) => B.evaluate(async ([s, k, v]) => { const { S, refresh } = await import('/js/core.js'); location.hash = '#/today'; await new Promise((r) => setTimeout(r, 100));
    document.querySelector(`[data-a=tSlot][data-s=${s}][data-i="${k}"]`).click(); await new Promise((r) => setTimeout(r, 200));
    document.querySelector(`#modal.on [data-a=pp][data-id=${v}]`).click(); }, [side, i, id]).then(() => B.waitForTimeout(1200));
  // 시험 환경은 챔피언 목록(외부)을 못 받으므로 '이름 직접 입력 + Enter'로 고른다. 목록이 있으면 첫 칸을 누른다
  let seq = 0;
  const pickFirst = async () => { await A.waitForSelector('#modal.on #cpq');
    if (await A.$('#modal.on .cp:not([disabled])')) { const n = await A.$eval('#modal.on .cp:not([disabled])', (e) => e.dataset.n); await A.click(`#modal.on .cp[data-n="${n}"]`); return n; }
    const n = ['아리', '가렌', '럭스', '징크스'][seq++]; await A.fill('#modal.on #cpq', n); await A.press('#modal.on #cpq', 'Enter'); return n; };

  // 1) 챔피언
  await A.click('[data-a=tChamp][data-s=blue][data-i="0"]'); await A.waitForTimeout(300);
  await bEdit('red', 4, 'p4'); // 창이 열린 동안 B가 레드 서폿을 바꿈 → A 화면에 반영됨
  const c1 = await pickFirst(); await A.waitForTimeout(1500);
  let d = await draft();
  ok(d.champs?.blue?.[0] === c1, `챔피언 창을 연 동안 다른 사람이 바꿔도 고른 챔피언 입력: ${d.champs?.blue?.[0]} (기대 ${c1})`);
  ok(d.red?.[4] === 'p4', '다른 사람의 변경도 유지: ' + d.red?.[4]);
  ok(await A.$eval('[data-a=tChamp][data-s=blue][data-i="0"]', (e) => !e.querySelector('.plus')), 'A 화면에도 챔피언 표시');
  ok(await A.$('#modal.on') === null, '창이 닫힘');
  // 2) 결과 저장(2026-12-16): 아래 '경기 결과 기록' 칸 없이 위쪽 팀 칸의 승리 버튼만 · 밴·KDA 입력 없음 · 10명 전엔 눌리지 않음 · 경기 수정 화면은 아래 칸 그대로
  { const r = await A.evaluate(() => ({ bottom: !!document.querySelector('#main .winrow, #main [data-a=tSave], #main [data-a=tMore], #main [data-a=tBan]'),
      blue: !!document.querySelector('.sb.blue [data-a=tWinSave][data-w=blue]'), red: !!document.querySelector('.sb.red [data-a=tWinSave][data-w=red]'),
      dis: [...document.querySelectorAll('[data-a=tWinSave]')].map((b) => b.disabled) }));
    ok(!r.bottom && r.blue && r.red, '결과 저장: 아래 결과 칸·밴·KDA 없음, 블루·레드 팀 칸 안에 승리 버튼 ' + JSON.stringify(r));
    const full = await A.evaluate(async () => { const { S } = await import('/js/core.js'); const d = S.store.data.meta.todayDraft || {}; return [...(d.blue || []), ...(d.red || [])].filter(Boolean).length === 10; });
    ok(r.dis.every((x) => x === !full), `10명 ${full ? '모두 배치 → 눌림' : '전 → 눌리지 않음'}`);
    const mid = Object.keys(be.db.matches)[0]; await A.evaluate((id) => (location.hash = '#/today/edit/' + id), mid); await A.waitForTimeout(700);
    const e = await A.evaluate(() => ({ win: !!document.querySelector('#main .winrow [data-a=tWin]'), save: !!document.querySelector('#main [data-a=tSave]'), more: !!document.querySelector('#main [data-a=tMore]'), top: !!document.querySelector('[data-a=tWinSave]') }));
    ok(e.win && e.save && e.more && !e.top, '경기 수정 화면: 아래 결과 칸(승리·밴/KDA·저장) 그대로, 위 승리 버튼 없음 ' + JSON.stringify(e));
    await A.evaluate(() => (location.hash = '#/today')); await A.waitForTimeout(700); }
  // 3) 선수
  await A.click('[data-a=tSlot][data-s=blue][data-i="2"]'); await A.waitForTimeout(300);
  await bEdit('red', 2, 'p2');
  await A.click('#modal.on [data-a=pp][data-id=p9]'); await A.waitForTimeout(1500); d = await draft();
  ok(d.blue?.[2] === 'p9' && d.red?.[2] === 'p2', `선수 창도 같은 상황에서 입력: 블루미드 ${d.blue?.[2]}, 레드미드 ${d.red?.[2]}`);
  // 4) 평소(혼자 입력)도 그대로
  await A.click('[data-a=tChamp][data-s=red][data-i="0"]'); await A.waitForTimeout(300);
  const c3 = await pickFirst(); await A.waitForTimeout(1200); d = await draft();
  ok(d.champs?.red?.[0] === c3, '혼자 고를 때도 입력: ' + d.champs?.red?.[0]);
  // 진영 교체·비우기(2026-11-30): '…' 메뉴 없이 라인 주사위 바로 오른쪽 작은 버튼 두 개 · 진영 교체 동작 · 비우기는 확인 후
  await A.evaluate(() => (location.hash = '#/today')); await A.waitForTimeout(500);
  const hb = await A.evaluate(() => { const k = [...document.querySelectorAll('.td-acts > *')], dice = document.querySelector('.td-acts [data-a=tDice]'), sub = document.querySelector('.td-acts .td-sub'); const r = (e) => e.getBoundingClientRect();
    return { dd: !!document.querySelector('.td-acts .dd'), order: sub && k.indexOf(sub) === k.indexOf(dice) + 1, btns: [...(sub?.querySelectorAll('button') || [])].map((e) => e.dataset.a), h: sub && Math.round(r(sub.querySelector('button')).height), dh: Math.round(r(dice).height), same: sub && Math.abs(r(sub).top + r(sub).height / 2 - (r(dice).top + r(dice).height / 2)) < 3 }; });
  ok(!hb.dd && hb.order && hb.btns.join() === 'tSwap,tClear' && hb.h < hb.dh && hb.same, `라인 주사위 오른쪽에 진영 교체·비우기(금색 버튼보다 작게, 같은 줄): ${JSON.stringify(hb)}`);
  const sw0 = await draft(); await A.click('.td-acts [data-a=tSwap]'); await A.waitForTimeout(900); const sw1 = await draft();
  ok(JSON.stringify(sw1.blue) === JSON.stringify(sw0.red) && JSON.stringify(sw1.red) === JSON.stringify(sw0.blue), '진영 교체: 블루·레드가 서로 바뀜');
  A.once('dialog', (dg) => dg.dismiss()); await A.click('.td-acts [data-a=tClear]'); await A.waitForTimeout(600);
  ok(JSON.stringify((await draft()).blue) === JSON.stringify(sw1.blue), '비우기: 확인 창에서 취소하면 그대로');
  // ---------- 팀 구성하기 개선(2026-12-01) ----------
  await A.evaluate(async () => { const t = await import('/js/today.js'), c = await import('/js/core.js'); const ids = c.S.st.list.slice().sort((x, y) => (y.p.scores?.top || 0) - (x.p.scores?.top || 0)).map((x) => x.id); t.setDraftTeams(ids.slice(0, 5), ids.slice(5, 10)); location.hash = '#/today'; c.refresh(); });
  await A.waitForTimeout(1000);
  // 오늘 판수(내전 날짜): 계산값과 칸 표시가 같음
  const tg = await A.evaluate(async () => { const s2 = await import('/js/stats.js'), c = await import('/js/core.js'); const d = c.S.store.data.meta.todayDraft || {}; const ids = [...(d.blue || []), ...(d.red || [])]; const want = ids.filter((id) => s2.todayG(c.S.st.P[id]) > 0).length; return { want, got: document.querySelectorAll('.arena .sl-tg').length }; });
  ok(tg.got === tg.want, `오늘 판수 표시: 오늘 뛴 사람 ${tg.want}명 = 칸 표시 ${tg.got}개`);
  // 점수 근거
  await A.evaluate(() => document.querySelector('.arena [data-a=tWhy][data-s=blue][data-i="0"]').click()); await A.waitForSelector('#modal.on .why');
  const why = await A.evaluate(async () => { const s2 = await import('/js/stats.js'), c = await import('/js/core.js'); const id = (c.S.store.data.meta.todayDraft || {}).blue[0]; const t = document.querySelector('#modal.on .why .tot b').textContent; return { t: +t, want: s2.laneScore(c.S.st, id, 'top') }; });
  ok(Math.abs(why.t - why.want) < 0.051 && !(await A.$('.arena .sl-adj')), `점수 근거 창: 팀 점수에 쓰는 라인 점수 ${why.t} (계산값 ${why.want}), 칸에 보정 숫자 없음`);
  await A.evaluate(() => document.querySelector('#modal.on [data-a=close]').click()); await A.waitForTimeout(300);
  // 기운 승률 경고: 예상 승률 70% 이상이면 원에 경고(warn)
  const wr = await A.evaluate(() => { const r = document.querySelector('.wring'); const v = +(r.getAttribute('aria-label').match(/(\d+)%/) || [])[1]; return { v, warn: r.classList.contains('warn') }; });
  ok(wr.warn === (wr.v >= 70), `예상 승률 ${wr.v}% → 경고 표시 ${wr.warn ? '켜짐' : '꺼짐'}(70% 이상일 때만)`);
  // 챔피언 추천: 그 선수가 이 라인에서 2판 이상 한 챔피언·장인 챔피언이 맨 위에
  await A.evaluate(() => document.querySelector('.arena [data-a=tChamp][data-s=blue][data-i="0"]').click()); await A.waitForSelector('#modal.on #cpq');
  const rec = await A.evaluate(() => [...document.querySelectorAll('#modal.on .cp-rec .cp-r')].map((x) => x.dataset.n));
  ok(rec.length >= 1 && rec.length <= 6, `챔피언 고르기 창 맨 위 추천 ${rec.length}개(${rec.join(', ')})`);
  await A.evaluate(() => document.querySelector('#modal.on .cp-rec .cp-r').click()); await A.waitForTimeout(500);
  ok((await draft()).champs?.blue?.[0] === rec[0], '추천을 누르면 그 챔피언으로 입력');
  // 선수 고르기 창에도 오늘 판수
  await A.evaluate(() => document.querySelector('.arena [data-a=tSlot][data-s=blue][data-i="1"]').click()); await A.waitForSelector('#modal.on .pplist');
  const ppT = await A.evaluate(async () => { const s2 = await import('/js/stats.js'), c = await import('/js/core.js'); const n = c.S.st.list.filter((x) => s2.todayG(x) > 0).length; return { n, shown: document.querySelectorAll('#modal.on .pp-tg').length }; });
  ok(ppT.shown <= ppT.n && (ppT.n === 0 || ppT.shown > 0), `선수 고르기 창에 오늘 판수(${ppT.shown}명 표시)`);
  await A.evaluate(() => document.querySelector('#modal.on [data-a=close]').click()); await A.waitForTimeout(300);
  // 저장 확인 창: 취소하면 저장 안 됨 · 확인하면 저장
  const n0 = Object.keys(be.db.matches).length;
  await A.evaluate(() => document.querySelector('[data-a=tWinSave][data-w=red]').click()); await A.waitForSelector('#modal.on .tsv');
  const tsv = await A.evaluate(() => ({ h: document.querySelector('#modal.on .tsv-h').innerText, n: document.querySelectorAll('#modal.on .tsv-t li').length, win: document.querySelector('#modal.on .tsv-t ol.red.win') !== null }));
  ok(/레드 승리/.test(tsv.h) && tsv.n === 10 && tsv.win, '저장 확인 창: 레드 승리 · 양 팀 10명 명단');
  await A.evaluate(() => document.querySelector('#modal.on .tsv-b [data-a=close]').click()); await A.waitForTimeout(600);
  ok(Object.keys(be.db.matches).length === n0, '취소하면 저장 안 됨');
  await A.evaluate(() => document.querySelector('[data-a=tWinSave][data-w=red]').click()); await A.waitForSelector('#tsv-ok'); await A.click('#tsv-ok'); await A.waitForTimeout(1500);
  ok(Object.keys(be.db.matches).length === n0 + 1 && !(await A.$('#modal.on .tsv')), '확인을 누르면 저장되고 창이 닫힘');
  // 같은 경기 두 번 저장 방지: 열 명의 챔피언까지 같은 경기가 12시간 안에 있으면 확인 창에 경고 · 챔피언 하나라도 다르면 묻지 않음
  {
    const pids = Object.values(be.db.players).filter((p) => !p.deleted).slice(0, 10).map((p) => p.id);
    const cn = [...new Set(Object.values(be.db.matches).flatMap((m) => [...(m.champs?.blue || []), ...(m.champs?.red || [])]).filter(Boolean))].slice(0, 10);
    const blue = pids.slice(0, 5), red = pids.slice(5), champs = { blue: cn.slice(0, 5), red: cn.slice(5) };
    be.write('matches', 'dupx', { id: 'dupx', at: Date.now() - 3600e3, blue: [...red], red: [...blue], winner: 'red', champs: { blue: champs.red, red: champs.blue }, bans: { blue: [], red: [] }, kda: {}, upd: { __ts: Date.now() } }, false, 'Z'); // 진영만 바뀐 같은 경기
    const E = await client(b, be, 'WORK', 'E');
    be.write('meta', 'todayDraft', { ...(be.db.meta.todayDraft || {}), blue, red, champs, bans: { blue: ['', '', '', '', ''], red: ['', '', '', '', ''] }, kda: {}, winner: '', updatedAt: Date.now() + 1e10 }, false, 'Z'); // 함께 쓰는 입력 중 라인업(meta/todayDraft)
    await open(E, 'today', 1500);
    const n1 = Object.keys(be.db.matches).length;
    await E.evaluate(() => document.querySelector('[data-a=tWinSave][data-w=blue]').click()); await E.waitForSelector('#modal.on .tsv', { timeout: 8000 }).catch(() => {});
    const w = await E.evaluate(() => ({ dup: document.querySelector('#modal.on .tsv-dup')?.innerText || '', btn: document.getElementById('tsv-ok')?.innerText || '' }));
    ok(cn.length === 10 && /같은 팀·같은 챔피언 경기가 이미 있어요/.test(w.dup) && /레드 승리/.test(w.dup) && w.btn === '그래도 저장', `같은 팀·같은 챔피언(진영만 바뀜): 확인 창에 경고 · '그래도 저장' 버튼 (${w.dup.slice(0, 40)})`);
    await E.evaluate(() => document.querySelector('#modal.on .tsv-b [data-a=close]').click()); await E.waitForTimeout(400);
    be.write('matches', 'dupx', { ...be.db.matches.dupx, champs: { blue: [cn[9], ...champs.red.slice(1, 4), cn[5]], red: champs.blue }, upd: { __ts: Date.now() } }, false, 'Z'); // 챔피언 두 명이 다름
    await E.waitForTimeout(800);
    await E.evaluate(() => document.querySelector('[data-a=tWinSave][data-w=blue]').click()); await E.waitForSelector('#modal.on .tsv', { timeout: 8000 }).catch(() => {});
    const w2 = await E.evaluate(() => ({ dup: !!document.querySelector('#modal.on .tsv-dup'), btn: document.getElementById('tsv-ok')?.innerText || '' }));
    ok(!w2.dup && w2.btn === '저장', '같은 팀이라도 챔피언이 다르면(같은 팀으로 여러 판) 묻지 않음');
    await E.click('#tsv-ok'); await E.waitForTimeout(1200);
    ok(Object.keys(be.db.matches).length === n1 + 1 && !E.errs.length, '저장은 평소대로 · 오류 없음 ' + E.errs.join(' | '));
    // (2026-12-16) 챔피언을 안 적어도: 같은 팀·같은 승리 팀 경기가 20분 안에 있으면 경고(다른 기기에서 같은 판을 먼저 저장)
    const noCh = { blue: ['', '', '', '', ''], red: ['', '', '', '', ''] };
    const draft = (winner) => be.write('meta', 'todayDraft', { ...(be.db.meta.todayDraft || {}), blue, red, champs: noCh, bans: noCh, kda: {}, winner, updatedAt: Date.now() + 2e10 }, false, 'Z');
    draft(''); await E.waitForTimeout(900);
    await E.evaluate(() => document.querySelector('[data-a=tWinSave][data-w=blue]').click()); await E.waitForSelector('#modal.on .tsv', { timeout: 8000 }).catch(() => {});
    const w3 = await E.evaluate(() => ({ dup: document.querySelector('#modal.on .tsv-dup')?.innerText || '', btn: document.getElementById('tsv-ok')?.innerText || '' }));
    ok(/같은 팀·같은 결과 경기가 방금 저장됐어요/.test(w3.dup) && /블루 승리/.test(w3.dup) && w3.btn === '그래도 저장', `챔피언 없이도 20분 안 같은 팀·같은 승리 팀이면 경고 (${w3.dup.slice(0, 40)})`);
    await E.evaluate(() => document.querySelector('#modal.on .tsv-b [data-a=close]').click()); await E.waitForTimeout(400);
    // 결과(이긴 팀)가 다르면 다른 판 → 묻지 않음. 창을 띄운 뒤 다른 기기가 같은 판(레드 승리)을 먼저 저장하면 '저장'을 누를 때 다시 묻고 저장 안 함
    await E.evaluate(() => document.querySelector('[data-a=tWinSave][data-w=red]').click()); await E.waitForSelector('#modal.on .tsv', { timeout: 8000 }).catch(() => {});
    ok(!(await E.$('#modal.on .tsv-dup')) && (await E.$eval('#tsv-ok', (e) => e.innerText)) === '저장', '이긴 팀이 다르면(다른 판) 묻지 않음');
    const n2 = Object.keys(be.db.matches).length;
    be.write('matches', 'other', { id: 'other', at: Date.now() - 30e3, blue: [...blue], red: [...red], winner: 'red', champs: noCh, bans: noCh, kda: {}, upd: { __ts: Date.now() } }, false, 'Z'); await E.waitForTimeout(900);
    await E.click('#tsv-ok'); await E.waitForTimeout(900);
    const w4 = await E.evaluate(() => ({ dup: document.querySelector('#modal.on .tsv-dup')?.innerText || '', btn: document.getElementById('tsv-ok')?.innerText || '' }));
    ok(Object.keys(be.db.matches).length === n2 + 1 && /레드 승리/.test(w4.dup) && w4.btn === '그래도 저장', `확인 창을 띄운 사이 다른 기기가 먼저 저장: 저장하지 않고 경고 창을 다시 띄움 (${w4.dup.slice(0, 30)})`);
    await E.click('#tsv-ok'); await E.waitForTimeout(1200);
    ok(Object.keys(be.db.matches).length === n2 + 2 && !(await E.$('#modal.on .tsv')) && !E.errs.length, "'그래도 저장'을 누르면 저장 · 오류 없음 " + E.errs.join(' | '));
  }
  // 2026-12-17 팀 분석 두 칸(블루·레드): 컨셉·컬러·방향 · 진영을 바꾸면 칸 내용도 진영을 따라 바뀜 (휴대폰, 가로 넘침 없음)
  const M = await client(b, be, 'WORK', 'M', { ctx: await require('./harness').device(b, be, 'WORK', 'M', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }) });
  await open(M, 'today', 1500);
  await M.evaluate(async () => { const { refresh, S } = await import('/js/core.js'); const { setDraftTeams } = await import('/js/today.js'); const ids = Object.keys(S.st.P); setDraftTeams(ids.slice(0, 5), ids.slice(5, 10)); refresh(); }); await M.waitForTimeout(600);
  const tq = () => M.evaluate(() => { const c = (s) => document.querySelector('.ana .tq.' + s); const t = (s) => c(s)?.innerText.replace(/\s+/g, ' ') || ''; const r = (s) => c(s)?.getBoundingClientRect(); return { b: t('blue'), r: t('red'), side: !!(r('blue') && r('red') && Math.abs(r('blue').top - r('red').top) < 2 && r('blue').right <= r('red').left), w: document.documentElement.scrollWidth }; });
  const q1 = await tq();
  ok(q1.side && q1.w <= 360 && !!(await M.$('.tq.blue .tq-con b')) && !!(await M.$('.tq.red .tq-dir')) && (await M.$$('.tq-col span')).length >= 2, `팀 분석: 블루·레드 나란히 두 칸 · 컨셉·컬러·방향 · 넘침 없음 (${q1.b.slice(0, 50)})`);
  const strip = (x) => x.replace(/^(BLUE|RED) TEAM /, '');
  await M.evaluate(async () => { const { refresh } = await import('/js/core.js'); const { setDraftTeams } = await import('/js/today.js'); const { S } = await import('/js/core.js'); const ids = Object.keys(S.st.P); setDraftTeams(ids.slice(5, 10), ids.slice(0, 5)); refresh(); }); await M.waitForTimeout(600);
  const q2 = await tq();
  ok(strip(q2.b) === strip(q1.r) && strip(q2.r) === strip(q1.b), `진영 교체: 두 칸 내용이 진영을 따라 바뀜 (${strip(q2.b).slice(0, 30)})`);
  ok(!M.errs.length, '휴대폰 오류 없음 ' + M.errs.join(' | '));
  console.log('오류:', [...A.errs, ...B.errs].join(' | ') || '없음'); ok(!A.errs.length && !B.errs.length, '페이지 오류 없음');
  await b.close();
})();
