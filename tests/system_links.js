// 기능끼리 이어지는 부분(2026-12-09, 2026-12-10 코인 개편 반영): 경기 기록 ↔ 코인 지갑 돈·코인 값 / 선수 삭제 ↔ 코인 / 크리스마스 아이템 ↔ G
//  · 경기 삭제·수정·복구 → 코인 지갑의 경기 수입이 바뀌는 사람 경고(확인 창 문구) · 실제 수입 변화 · 쓴 뒤 지우면 쓸 수 있는 돈 마이너스 + 이유 안내
//  · 경기 삭제해도 이미 반영된 코인 값(ap)은 그대로(다시 반영·되돌리기 없음)
//  · 선수를 지우면 그 코인은 그때 값에서 멈추고(주가 갱신에서 빠짐) 가진 사람은 그 값으로 돌려받음(수수료 없음·실현 손익·기록) · 사고팔기 막힘 · 순위·종목에서 빠짐
//  · 크리스마스 아이템 → G: 이벤트 끝나기 전엔 안 바뀜 · 끝난 뒤 희귀할수록 비싸게 · 한 번만 · 중간에 끊긴 것 마무리
const { chromium } = require('playwright'); const { makeSeed, client, open } = require('./harness'); const { Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const reopen = async (p, h, ms) => { await p.goto('about:blank'); await open(p, h, ms); };
const login = (p, pid) => p.evaluate((id) => import('/js/core.js').then(({ S }) => localStorage.setItem('naejeon:login:' + S.key, JSON.stringify({ pid: id, exp: Date.now() + 864e5 }))), pid);
const mk = (p, fn, arg) => p.evaluate(([f, a]) => import('/js/market.js').then((m) => new Function('m', 'a', `return (${f})(m, a)`)(m, a)), [fn.toString(), arg]);
const core = (p, fn, arg) => p.evaluate(([f, a]) => import('/js/core.js').then((m) => new Function('m', 'a', `return (${f})(m, a)`)(m, a)), [fn.toString(), arg]);
const clickAct = (p, a, id) => p.evaluate(([a, id]) => { const b = document.createElement('button'); b.dataset.a = a; b.dataset.id = id; b.style.cssText = 'position:fixed;left:0;top:0'; document.body.appendChild(b); b.click(); b.remove(); }, [a, id]);
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const now = Date.now(), openAt = now - 3600e3;
  be.db.meta.settings = { ...(be.db.meta.settings || {}), market: { open: true, openAt, popAt: openAt } };
  const ids = Object.keys(be.db.players).filter((id) => !be.db.players[id].deleted);
  const [P, Q, R] = ids;
  const m0 = Object.values(be.db.matches).find((m) => m.blue && m.red && m.winner);
  const blue = [P, ...ids.slice(3, 7)], red = [Q, R, ...ids.slice(7, 10)];
  be.db.matches.sl1 = { ...m0, id: 'sl1', at: now - 600e3, blue, red, winner: 'blue', seriesId: 'sl1', upd: { __ts: now - 600e3 }, deleted: false };
  const A = await client(b, be, 'WORK', 'A');
  const dialogs = []; A.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
  await A.setViewportSize({ width: 1440, height: 900 });
  await open(A, 'home', 800);
  await login(A, P);
  await A.evaluate((pid) => { localStorage.setItem('naejeon:gift:g1', '1'); localStorage.setItem('naejeon:mkguide', '99'); localStorage.setItem('naejeon:attpop:' + pid, String(Date.now())); localStorage.setItem('naejeon:mkpinhelp', '1'); }, P);
  const h = await A.evaluate((id) => import('/js/gacha.js').then((g) => g.pinHash(id, '2468')), P);
  be.write('gacha', P, { pid: P, pinHash: h, shards: 12, used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, champs: {}, skins: {}, log: [] }, false, 'Z');
  await reopen(A, 'cwallet', 2200);

  // ---------- 1. 경기 ↔ 시장 돈 ----------
  const inc0 = await mk(A, (m, a) => m.income(a), P);
  ok(inc0.w === 1 && inc0.v === 50, `수입: 연 뒤 경기 1승 = 50 G → ${JSON.stringify(inc0)}`);
  const imp = await core(A, (c, id) => { const m = c.S.store.data.matches[id]; return { del: c.mkImpact(m, null), flip: c.mkImpact(m, { ...m, winner: 'red' }), res: c.mkImpact({ ...m, deleted: true }, m), old: c.mkImpact(m, { ...m, at: 1 }), txt: c.mkImpactTxt(c.mkImpact(m, null)) }; }, 'sl1');
  const dP = (l, id) => l.find((x) => x.id === id)?.d;
  ok(imp.del.length === 10 && dP(imp.del, P) === -50 && dP(imp.del, Q) === -15, `삭제 영향: 10명 · 이긴 사람 −50 · 진 사람 −15 → ${JSON.stringify(imp.del.slice(0, 2))}`);
  ok(dP(imp.flip, P) === -35 && dP(imp.flip, Q) === 35, `승패 뒤집기 영향: 이긴 → 진 −35 · 진 → 이긴 +35`);
  ok(dP(imp.res, P) === 50 && imp.res.length === 10, '복구 영향: 다시 +50');
  ok(dP(imp.old, P) === -50, '시각을 시장 열기 전으로 바꾸면 수입에서 빠짐');
  ok(/코인 지갑의 경기 수입이 바뀌어요\(10명\)/.test(imp.txt) && /마이너스/.test(imp.txt) && /코인 값·배당은 그대로예요/.test(imp.txt), '경고 문구: 바뀌는 사람 수·금액·마이너스 가능·코인 값은 그대로');
  const closedImp = await core(A, (c, id) => { const s = c.S.store.data.meta.settings, o = s.market; s.market = { ...o, open: false }; const r = c.mkImpact(c.S.store.data.matches[id], null); s.market = o; return r.length; }, 'sl1');
  ok(closedImp === 0, '시장이 닫혀 있으면 경고 없음');
  // 돈을 써 둔 뒤(조정 −1,020) 경기를 지우면 쓸 수 있는 돈이 마이너스
  be.write('wallet', P, { pid: P, adj: -1020, att: {}, inv: {}, bank: { a: 0, d: 0 }, stk: {}, sth: {}, done: {}, rcv: {}, esc: {}, log: [], deleted: false }, false, 'Z');
  await A.waitForTimeout(500);
  const av0 = await mk(A, (m, a) => m.money(a).avail, P);
  ok(Math.round(av0) === 30, `지우기 전 쓸 수 있는 돈 30(수입 50 + 지급 1,000 − 쓴 1,020) → ${av0}`);
  // 관리자로 경기 삭제 → 확인 창에 시장 경고
  await A.evaluate(async () => { const { S } = await import('/js/core.js'); S.admin = true; sessionStorage.setItem('naejeon:admin:' + S.key, '1'); });
  dialogs.length = 0;
  await clickAct(A, 'delMatch', 'sl1'); await A.waitForTimeout(900);
  ok(dialogs.some((t) => /경기를 삭제할까요/.test(t) && /코인 지갑의 경기 수입이 바뀌어요\(10명\)/.test(t) && /−?-50 G/.test(t)), `경기 삭제 확인 창에 시장 경고 → ${JSON.stringify(dialogs[0]?.slice(0, 120))}`);
  ok(be.db.matches.sl1.deleted === true, '삭제됨(deleted:true)');
  const inc1 = await mk(A, (m, a) => m.income(a), P), av1 = await mk(A, (m, a) => m.money(a).avail, P);
  ok(inc1.v === 0 && Math.round(av1) === -20, `지운 뒤 수입 0 · 쓸 수 있는 돈 마이너스(${av1})`);
  await A.evaluate(async () => { const { S } = await import('/js/core.js'); S.admin = false; }); await reopen(A, 'cwallet', 2000);
  const neg = await A.evaluate(() => ({ why: document.querySelector('.cx-negwhy')?.innerText || '' }));
  ok(/마이너스/.test(neg.why) && /기록이 지워지거나 승패가 바뀌면/.test(neg.why), `마이너스 이유 안내(지갑 칸·위 막대) → ${JSON.stringify(neg).slice(0, 160)}`);
  // 복구 → 확인 창 경고 → 수입 되돌아옴
  await A.evaluate(async () => { const { S } = await import('/js/core.js'); S.admin = true; await import('/js/admin.js'); });
  dialogs.length = 0; await clickAct(A, 'mRestore', 'sl1'); await A.waitForTimeout(900);
  ok(dialogs.some((t) => /복구할까요/.test(t) && /\+50 G/.test(t)) && be.db.matches.sl1.deleted === false, '복구 확인 창에 시장 경고(+50) · 복구됨');
  ok((await mk(A, (m, a) => m.income(a).v, P)) === 50, '복구 뒤 수입 다시 50');
  // 수정: 승패를 바꿔 저장하려 하면 확인 창에 바뀌는 수입 · 그대로면 경고 없음
  await A.evaluate(() => { location.hash = '#/today/edit/sl1'; }); await A.waitForTimeout(1500);
  await A.click('[data-a=tSave]'); await A.waitForTimeout(500);
  const same = await A.evaluate(() => ({ on: !!document.querySelector('#modal.on .tsv'), mk: !!document.querySelector('#modal.on .tsv-mk') }));
  await A.click('#modal.on [data-a=close]').catch(() => {}); await A.waitForTimeout(300);
  await A.click('.wbtn.red'); await A.waitForTimeout(300); await A.click('[data-a=tSave]'); await A.waitForTimeout(500);
  const flip = await A.evaluate(() => document.querySelector('#modal.on .tsv-mk')?.innerText || '');
  ok(same.on && !same.mk && /10명/.test(flip) && /-35 G/.test(flip) && /\+35 G/.test(flip), `수정 확인 창: 그대로면 경고 없음 · 승패 바꾸면 −35/+35 → ${flip.replace(/\s+/g, ' ').slice(0, 80)}`);
  await A.click('#modal.on [data-a=close]').catch(() => {}); await A.waitForTimeout(300);
  ok(be.db.matches.sl1.winner === 'blue', '취소하면 그대로');
  await A.evaluate(async () => { const { S } = await import('/js/core.js'); S.admin = false; });

  // ---------- 2. 선수 삭제 ↔ 코인 ----------
  const H = Math.floor(Date.now() / 3600e3);
  const px = Object.fromEntries(ids.map((id) => [id, 1000])); px[Q] = 1234;
  be.write('mkt', 'stock', { h: H - 3, px, dps: {}, dl: {}, ap: { sl1: H - 3 }, sx: [], at: Date.now() }, false, 'Z');
  const w0 = be.db.wallet[P];
  be.write('wallet', P, { ...w0, adj: 5000, stk: { [Q]: { q: 3, c: 3000, d: 0, e: 0 }, [R]: { q: 1, c: 900, d: 0, e: 0 } }, sr: { p: 0, c: 0 } }, false, 'Z');
  be.write('players', Q, { ...be.db.players[Q], deleted: true, upd: { __ts: Date.now() } }, false, 'Z');
  await A.waitForTimeout(600);
  await reopen(A, 'ctrade', 3000);
  const sd = be.db.mkt.stock;
  ok(sd.h === H && sd.px[Q] === 1234, `주가 갱신: 지운 선수 코인은 그때 값 그대로(1,234) · 다른 종목은 진행 → h ${sd.h}/${H}`);
  ok(ids.filter((id) => id !== Q).every((id) => sd.px[id] > 0), '다른 종목은 계속 값이 있음(갱신됨)');
  ok(sd.ap.sl1 === H - 3, `경기 결과는 주가에 한 번만(지웠다 살려도 ap 그대로 → 다시 반영 안 함) → ap ${sd.ap.sl1}`);
  await A.waitForTimeout(1500);
  const w1 = be.db.wallet[P], lg = (w1.log || []).find((l) => l.k === 'sdel');
  ok(!w1.stk?.[Q] && w1.stk?.[R]?.q === 1, '지운 선수 코인만 지갑에서 빠짐(다른 종목은 그대로)');
  ok(lg && lg.v === 3702 && /3개 × 1,234 G/.test(lg.n), `기록: 코인 정리 +3,702 G(3개 × 1,234) → ${JSON.stringify(lg)}`);
  ok(Math.abs(w1.adj - (5000 + 3702)) < 0.01, `돈: 수수료 없이 그때 값 그대로 → adj ${w1.adj}`);
  ok(w1.sr?.p === 702 && w1.sr?.c === 3000, `실현 손익 +702(산 돈 3,000) → ${JSON.stringify(w1.sr)}`);
  await reopen(A, 'coin', 2500);
  ok(await A.evaluate((q) => document.querySelectorAll('.cx-tbl tbody tr[data-a=cxGo]').length > 0 && ![...document.querySelectorAll('.cx-tbl tbody tr[data-a=cxGo], .cx-hm a')].some((e) => e.dataset?.id === q), Q), '마켓 코인 표·등락 지도에서 빠짐');
  const st = be.db.wallet[P].log.filter((l) => l.k === 'sdel').length;
  await reopen(A, 'cwallet', 2500);
  ok(be.db.wallet[P].log.filter((l) => l.k === 'sdel').length === st, '다시 열어도 두 번 정산하지 않음');
  ok(await A.evaluate(() => /코인 정리\(선수 삭제\)/.test(document.querySelector('.cx-log')?.innerText || '')), '지갑 기록에 "코인 정리(선수 삭제)"');
  ok(await core(A, (c, q) => !c.S.st.list.some((s) => s.id === q), Q), '순위·통계 목록에서도 빠짐');

  // ---------- 3. 크리스마스 아이템 → G ----------
  be.write('xev', P, { pid: P, spent: 0, recv: 0, bonus: 0, inv: { ch5: 1, sh30: 1, title: 2, ch1: 0, zzz: 4 }, used: {}, log: [], deleted: false }, false, 'Z');
  const before = await mk(A, (m, a) => m.xmasConv(a, true), P);
  ok(before === 0 && be.db.xev[P].inv.ch5 === 1 && !be.db.xev[P].cv, '이벤트 끝나기 전에는 안 바뀜');
  await A.evaluate(async () => { const { S, XEV } = await import('/js/core.js'); S.store.serverNow = () => XEV.end + 3600e3; });
  const adj2 = be.db.wallet[P].adj;
  const got = await mk(A, (m, a) => m.xmasConv(a, true), P);
  const xv = be.db.xev[P];
  ok(got === 1500 + 600 + 400, `끝난 뒤: 챔피언 가챠권 5장(0.5%) 1,500 + 조각 30개 600 + 칭호 2개 × 200 = 2,500 → ${got}`);
  ok(xv.inv.ch5 === 0 && xv.inv.sh30 === 0 && xv.inv.title === 0 && xv.inv.zzz === 4 && xv.cv?.paid === true && xv.cv.n === 4, `보관함 비움(모르는 아이템은 그대로) · 기록 cv → ${JSON.stringify(xv.cv)}`);
  ok(Math.abs(be.db.wallet[P].adj - adj2 - 2500) < 0.01 && be.db.wallet[P].log[0].k === 'xconv', '지갑 +2,500 · 기록 "크리스마스 아이템 환전"');
  ok((await mk(A, (m, a) => m.xmasConv(a, true), P)) === 0 && Math.abs(be.db.wallet[P].adj - adj2 - 2500) < 0.01, '한 번만(다시 해도 0)');
  // 돈 넣기 전에 끊김(cv는 있는데 paid 아님) → 마무리
  be.write('xev', P, { ...be.db.xev[P], cv: { ...be.db.xev[P].cv, id: 'cvX', g: 300, n: 1, paid: false } }, false, 'Z');
  const adj3 = be.db.wallet[P].adj;
  ok((await mk(A, (m, a) => m.xmasConv(a, true), P)) === 300 && be.db.xev[P].cv.paid === true && Math.abs(be.db.wallet[P].adj - adj3 - 300) < 0.01, '끊긴 환전 마무리(+300) · paid 표시');
  const prices = await core(A, (c) => [c.xevG(7), c.xevG(5), c.xevG(2.5), c.xevG(1), c.xevG(0.5), c.xevG(0.2), c.xevG(4, 10), c.xevG(1.5, 30)]);
  ok(prices.join() === '100,200,400,800,1500,1500,200,600', `희귀할수록 비싸게(7% 100 … 0.5% 1,500 · 조각 꾸러미는 판 값 이상) → ${prices}`);

  const errs = await A.evaluate(() => (window.__errs || []).length).catch(() => 0);
  ok(!errs, '페이지 오류 없음');
  await b.close();
})().catch((e) => { console.error(e); process.exitCode = 1; });
