// 코인(2026-12-10 시장 개편): 닫힘('준비 중') → 관리자 열기 → 옛 자산(은행·정기예금·상승권·사용 아이템)이 현금으로 · 꾸미기는 그대로 ·
// 출석 창 · 탭 5개(마켓·트레이딩·내 자산·투자 현황·부자 순위) · 시장가로 코인 사기(PIN · 수수료 · 내 코인 못 삼 · 한 시간에 한 번) ·
// 차트(캔들·라인·4시간 봉·십자선 시고저종·휠 확대) · 투자 현황 · 부자 순위 · G 보내기(수수료 5% · 하루 5,000) ·
// 라인 지원 돈 지원(시장가 · 가중치 · 거두기 · 추첨에 들어가면 쓰임) · 내 1·2·3지망 확률 · 소통 입력 없음 · 관리 > 코인 · 옛 주소 이동 · 휴대폰 가로 넘침 없음 · 오류 없음
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const reopen = async (p, h, ms) => { await p.goto('about:blank'); await open(p, h, ms); };
const nav = async (p, h, ms = 900) => { await p.evaluate((x) => { location.hash = '#/' + x; }, h); await p.waitForTimeout(ms); };
const login = (p, pid) => p.evaluate((id) => import('/js/core.js').then(({ S }) => localStorage.setItem('naejeon:login:' + S.key, JSON.stringify({ pid: id, exp: Date.now() + 864e5 }))), pid);
const setPin = (p, be, pid, pin) => p.evaluate(([id, pn]) => import('/js/gacha.js').then((g) => g.pinHash(id, pn)), [pid, pin]).then((h) => be.write('gacha', pid, { pinHash: h }, true, 'Z'));
const pin = async (p, v) => { const el = await p.waitForSelector('#mkpin-i', { timeout: 4000 }).catch(() => null); if (!el) return false; await el.fill(v); await p.click('#mkpin button'); await p.waitForTimeout(900); return true; };
const snap = async (p, n, sel) => { if (!process.env.SHOT) return; for (const [w, h, t] of [[1440, 900, 'pc'], [390, 844, 'm']]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(450); if (sel) { await p.evaluate((q) => document.querySelector(q)?.scrollIntoView({ block: 'start' }), sel); await p.waitForTimeout(250); } await p.screenshot({ path: `${process.env.SHOT}/${n}-${t}.png` }).catch(() => {}); } await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(300); };
const near = (a, b, e = 0.02) => Math.abs(+a - +b) <= e;
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const ids = Object.keys(be.db.players).filter((id) => !be.db.players[id].deleted), P = ids[0], Q = ids[1];
  // 개편 전 지갑: 현금 500 · 은행 1,000(2일 전) · 7일 정기예금 1,000(3.5일 지남) · 상승권 상 2장 · 칭호권 1 · 왕관 아이콘(꾸미기) · 우선 고정권 1
  const D = 864e5, dayNo = (t) => Math.floor((t + 9 * 3600e3) / D), t0 = Date.now();
  be.seed('wallet', [{ id: P, pid: P, adj: 500, att: {}, stk: {}, sth: {}, bank: { a: 1000, d: dayNo(t0) - 2, p: 0 }, fd: { f1: { a: 1000, r: 0.02, days: 7, at: t0 - 3.5 * D } }, inv: { lb2: 2, title: 1, 'ic:crown': 1, lane: 1 }, log: [], deleted: false }]);
  const A = await client(b, be, 'WORK', 'A'); A.on('dialog', (d) => d.accept());
  await A.setViewportSize({ width: 1440, height: 900 });
  await open(A, 'coin', 1500);
  ok(await A.evaluate(() => !!document.querySelector('#nav a[data-p=coin]') && !document.querySelector('#nav a[data-p=market]') && /코인 시장 준비 중/.test(document.querySelector('.cx-closed')?.innerText || '')), '닫힘: 메뉴에 코인(시장 없음) · 누르면 준비 중');
  await A.click('.cx-closed [data-a=cxPeek]'); await A.waitForSelector('#pin'); await A.fill('#pin', '9999'); await A.click('#pinf button'); await A.waitForTimeout(1500);
  ok(await A.evaluate(() => !document.querySelector('.cx-closed') && !!document.querySelector('.cx-adm [data-a=mkOpen][data-v="1"]')), '관리자 번호를 넣으면 열기 전에도 미리 보기');
  ok(await A.evaluate(() => [...document.querySelectorAll('.subnav a')].map((a) => a.textContent.trim()).join(',') === '마켓,트레이딩,내 자산,투자 현황,부자 순위'), '위쪽 탭 5개(마켓·트레이딩·내 자산·투자 현황·부자 순위)');
  await A.evaluate(async () => { (await import('/js/core.js')).S.admin = true; }); await nav(A, 'coin', 800);
  await A.click('.cx-adm [data-a=mkOpen]'); await A.waitForTimeout(1500);
  const mk = be.db.meta.settings.market || {};
  ok(mk.open === true && mk.openAt > 0 && Object.values(be.db.chat).some((m) => /코인 시장이 열렸어요/.test(m.t)), '열기: 설정에 open·openAt · 채팅 알림');
  await A.evaluate(async () => { (await import('/js/core.js')).S.admin = false; sessionStorage.clear(); });
  // 로그인 → 코인 화면을 열면 개편 시각(mkt/coin) · 옛 자산을 현금으로(총재산은 그대로)
  await login(A, P); await setPin(A, be, P, '2468');
  await reopen(A, 'cwallet', 4500);
  const cw = be.db.wallet[P], coin = be.db.mkt?.coin;
  const bankV = Math.floor(1000 * 1.002 * 1.002 * 100) / 100, fdV = 1010, itV = 2 * 800 + 4000;
  ok(coin?.at > 0 && coin.m0 >= 1, `개편 시각·그날 중앙값 저장(mkt/coin) → ${JSON.stringify(coin)}`);
  ok(near(cw.adj, 500 + bankV + fdV + itV) && !+cw.bank?.a && !Object.keys(cw.fd || {}).length && !cw.inv?.lb2 && !cw.inv?.title && cw.inv?.['ic:crown'] === 1 && cw.inv?.lane === 1 && cw.cv > 0, `옛 자산 → 현금(은행 ${bankV} · 예금 ${fdV} · 상승권 800×2 · 칭호권 4,000) · 꾸미기·고정권은 그대로 → ${JSON.stringify({ adj: cw.adj, inv: cw.inv })}`);
  ok(['cvbank', 'cvfd', 'cvit'].every((k) => (cw.log || []).some((l) => l.k === k && l.x === 1)), '기록: 은행·예금·아이템 → 현금(돈의 자리만 바뀐 것으로 표시)');
  ok(await A.evaluate(() => /은행 → 현금/.test(document.querySelector('.cx-log')?.innerText || '') && /총재산/.test(document.querySelector('.cx-tot')?.innerText || '')), '내 자산: 총재산 · 거래 기록에 옛 자산 옮김');
  // 출석 창(코인 화면을 열 때 이미 한 번 떴으면 2시간 동안 다시 안 뜸 → 확인 후 기록을 지우고 다시 접속)
  await reopen(A, 'home', 1500);
  ok(await A.evaluate(() => !document.querySelector('#modal.on .mk-attp')), '출석 창은 한 번 뜨면 2시간 안에는 다시 안 뜸');
  await A.evaluate((id) => localStorage.removeItem('naejeon:attpop:' + id), P);
  await reopen(A, 'home', 500); await A.waitForSelector('#modal.on .mk-attp', { timeout: 10000 }).catch(() => {});
  ok(await A.evaluate(() => /100 G/.test(document.querySelector('#modal.on .mk-attp')?.innerText || '') && !document.querySelector('#modal.on .mk-gift,#modal.on .mk-guide')), '접속하면 출석 바로가기 창(지급 공지·시장 안내 창은 없음)');
  const adj1 = +be.db.wallet[P].adj;
  await A.click('[data-a=attPopGo]').catch(() => {}); await A.waitForTimeout(1500);
  ok(near(be.db.wallet[P].adj, adj1 + 100) && be.db.wallet[P].log?.[0]?.k === 'att', '창에서 바로 출석 +100 G');
  // 마켓: 지수·표·등락 지도
  await nav(A, 'coin', 2500);
  ok(await A.evaluate(() => !!document.querySelector('.cx-hero .cx-ix b') && document.querySelectorAll('.cx-tbl tbody tr[data-a=cxGo]').length >= 10 && /코인/.test(document.querySelector('.cx-tbl tbody tr')?.innerText || '') && !!document.querySelector('.cx-hm a')), '마켓: 코인 지수 · 전체 코인 표(○○ 코인) · 등락 지도');
  ok(!!be.db.mkt?.stock?.px?.[Q] && Array.isArray(be.db.mkh?.stock?.hist?.[Q]), '첫 방문자가 이번 시간 값을 만듦(mkt/stock · mkh/stock)');
  await A.click('[data-a=cxSort][data-s=name]'); await A.waitForTimeout(300);
  ok(await A.evaluate(() => { const n = [...document.querySelectorAll('.cx-tbl tbody tr .cx-nm b')].map((x) => x.textContent); return n.length > 2 && n.every((x, i) => !i || n[i - 1].localeCompare(x, 'ko') <= 0); }), '표 머리를 누르면 정렬(이름순)');
  await snap(A, 'coin', '.cx-hero');
  // 차트 기록 60시간 · 거래량 넣기
  const H = be.db.mkh.stock.h, hist = Array.from({ length: 60 }, (_, i) => Math.round(1000 + 80 * Math.sin(i / 5) + i * 2));
  await be.write('mkh', 'stock', { hist: { ...be.db.mkh.stock.hist, [Q]: hist }, vol: { ...(be.db.mkh.stock.vol || {}), [Q]: { [H - 3]: 4, [H - 10]: 7 } } }, true, 'Z');
  await be.write('mkt', 'stock', { px: { ...be.db.mkt.stock.px, [Q]: hist[hist.length - 1] } }, true, 'Z');
  await nav(A, 'ctrade/' + Q, 2000);
  const ch = await A.evaluate(() => ({ c: document.querySelectorAll('.cx-svg .cd g').length, ma: !!document.querySelector('.cx-svg .ma.m5'), v: document.querySelectorAll('.cx-svg .v').length, hl: document.querySelectorAll('.cx-svg .hl').length, w: document.querySelector('.cx-svg')?.getAttribute('width') }));
  ok(ch.c === 24 && ch.ma && ch.v === 24 && ch.hl === 2, `차트: 1일 · 1시간 캔들 24개 · 이동평균 · 거래량 · 최고/최저 표시 → ${JSON.stringify(ch)}`);
  const box = await A.$('.cx-chart'); const bb = await box.boundingBox();
  await A.mouse.move(bb.x + bb.width * 0.4, bb.y + 80); await A.waitForTimeout(200);
  ok(await A.evaluate(() => document.querySelectorAll('.cx-svg .xh line').length === 2 && /시 [\d,]+/.test(document.querySelector('.cx-ohlc')?.innerText || '') && /고 [\d,]+/.test(document.querySelector('.cx-ohlc').innerText)), '십자선 + 시가·고가·저가·종가');
  await A.mouse.wheel(0, -300); await A.waitForTimeout(300);
  ok(await A.evaluate(() => /봉/.test(document.querySelector('.cx-zoom')?.textContent || '') && document.querySelectorAll('.cx-svg .cd g').length < 24), '휠로 확대');
  await A.click('[data-a=cxCh][data-k=reset]'); await A.click('[data-a=cxCh][data-k=type][data-v=line]'); await A.waitForTimeout(400);
  ok(await A.evaluate(() => !!document.querySelector('.cx-svg .ln') && !document.querySelector('.cx-svg .cd g')), '라인 차트로 바꾸기');
  await A.click('[data-a=cxCh][data-k=type][data-v=candle]'); await A.click('[data-a=cxCh][data-k=tf][data-v="4"]'); await A.waitForTimeout(400);
  ok(await A.evaluate(() => { const n = document.querySelectorAll('.cx-svg .cd g').length; return n >= 14 && n <= 16; }), '4시간 봉(60시간 → 15~16개)');
  await A.click('[data-a=cxCh][data-k=tf][data-v="1"]'); await A.waitForTimeout(300);
  await snap(A, 'trade', '.cx-th');
  // 사기: PIN · 수수료 · 기록
  const adj2 = +be.db.wallet[P].adj, pQ = be.db.mkt.stock.px[Q];
  await A.fill('#cx-q', '2'); await A.waitForTimeout(150);
  ok(await A.evaluate((p) => new RegExp(`총 내는 돈 ${Math.round(2 * p + Math.ceil(2 * p * 0.005)).toLocaleString()}`).test(document.querySelector('.cx-opv')?.innerText.replace(/\s+/g, ' ') || ''), pQ), '주문 미리 보기(금액 + 수수료 0.5%)');
  await A.click(`[data-a=cxTrade][data-t=buy][data-id="${Q}"]`); await pin(A, '2468'); await A.waitForTimeout(1500);
  const w2 = be.db.wallet[P];
  ok(+w2.stk?.[Q]?.q === 2 && near(w2.adj, adj2 - 2 * pQ - Math.ceil(2 * pQ * 0.005)) && w2.log[0].k === 'sbuy' && w2.log[0].id === Q && w2.log[0].q === 2 && /코인 2개/.test(w2.log[0].n), `시장가로 2개 매수(수수료 포함) · 기록(코인·개수) → ${JSON.stringify(w2.log[0])}`);
  ok(be.db.mkh.stock.tr?.[0]?.q === 2 && be.db.mkh.stock.tr[0].id === Q, '체결 기록(mkh/stock.tr)');
  await A.click('[data-a=cxSide][data-s=sell]'); await A.waitForTimeout(300);
  ok(await A.evaluate((q) => !!document.querySelector(`[data-a=cxTrade][data-t=sell][data-id="${q}"]`)?.disabled && /이번 시간에 거래했어요/.test(document.querySelector('.cx-ord')?.innerText || ''), Q), '같은 코인은 한 시간에 한 번(팔기 잠김)');
  await nav(A, 'ctrade/' + P, 900); await A.click('[data-a=cxSide][data-s=buy]'); await A.waitForTimeout(300);
  ok(await A.evaluate((p) => !!document.querySelector(`[data-a=cxTrade][data-t=buy][data-id="${p}"]`)?.disabled && /내 코인은 살 수 없어요/.test(document.querySelector('.cx-ord')?.innerText || ''), P), '내 코인은 매수 잠김');
  // 내 자산 · 투자 현황 · 부자 순위
  await nav(A, 'cwallet', 1200);
  ok(await A.evaluate(() => document.querySelectorAll('.cx-hold tbody tr').length === 1 && !!document.querySelector('.cx-comp i')), '내 자산: 보유 코인 1줄 · 자산 구성 막대');
  await nav(A, 'cflow', 1200);
  ok(await A.evaluate((q) => document.querySelectorAll('.cx-flr').length === 1 && !!document.querySelector(`.cx-flr.me .cx-hc[href="#/ctrade/${q}"]`), Q), '투자 현황(사람별): 누가 어느 코인을 몇 개');
  await A.click('[data-a=cxFlow][data-v=c]'); await A.waitForTimeout(300);
  ok(await A.evaluate(() => document.querySelectorAll('.cx-fcr').length === 1 && /2개/.test(document.querySelector('.cx-fcl')?.innerText || '')), '투자 현황(코인별): 보유자와 비율');
  await snap(A, 'flow', '.cx-fk');
  await nav(A, 'crich', 1500);
  const rk = await A.evaluate(() => ({ n: document.querySelectorAll('.cx-rkt tbody tr').length, pod: document.querySelectorAll('.cx-pd').length, me: !!document.querySelector('.cx-rkt tr.me'), k: /라인 지원 시장가/.test(document.querySelector('.cx-fk')?.innerText || '') }));
  ok(rk.n === ids.length && rk.pod === 3 && rk.me && rk.k, `부자 순위: 모든 선수 · 1~3위 시상대 · 내 줄 강조 · 시장가 → ${JSON.stringify(rk)}`);
  await snap(A, 'rich', '.cx-pod');
  // G 보내기: 1,000 G + 수수료 5% · 하루 5,000 한도
  await be.write('wallet', P, { adj: +be.db.wallet[P].adj + 20000 }, true, 'Z'); await A.waitForTimeout(500);
  const sA = +be.db.wallet[P].adj, sQ = +be.db.wallet[Q]?.adj || 0;
  await A.click('.cx-acct [data-a=mkSend]'); await A.waitForSelector('#mksend', { timeout: 3000 });
  await A.selectOption('#mksend [name=to]', Q); await A.click('#mksend [data-a=mkSendQ][data-v="1000"]'); await A.fill('#mksend [name=memo]', '어제 캐리 고마워'); await A.waitForTimeout(200);
  const spv = await A.evaluate(() => document.getElementById('mksend-pv')?.innerText.replace(/\s+/g, ' ') || '');
  ok(/받는 금액 1,000/.test(spv) && /수수료 5% 50/.test(spv) && /내가 내는 돈 1,050/.test(spv), `보내기 미리 보기 → ${spv}`);
  await A.click('#mksend button.pri'); await pin(A, '2468'); await A.waitForTimeout(2000);
  ok(near(be.db.wallet[P].adj, sA - 1050) && near(be.db.wallet[Q].adj, sQ + 1000) && be.db.mknt?.[Q]?.n?.[0]?.h === '#/cwallet', 'G 보내기: −1,050 · 받는 쪽 +1,000 · 알림(누르면 내 자산)');
  await A.click('.cx-acct [data-a=mkSend]'); await A.waitForSelector('#mksend', { timeout: 3000 });
  await A.selectOption('#mksend [name=to]', Q); await A.fill('#mksend [name=v]', '4500'); await A.evaluate(() => document.querySelector('#mksend [name=v]').removeAttribute('max')); await A.click('#mksend button.pri'); await A.waitForTimeout(1500);
  ok(near(be.db.wallet[P].adj, sA - 1050), '하루 5,000 G 한도: 넘으면 안 보내짐');
  await A.evaluate(() => import('/js/core.js').then((c) => c.closeModal())); await A.waitForTimeout(300);
  // 라인 지원 돈 지원: 탑 1지망 3명(2자리) · P만 아직 완료 안 함
  const lids = ids.slice(0, 10), [o1, o2] = lids.filter((x) => x !== P);
  const picks = Object.fromEntries(lids.map((id) => [id, ['any']])); picks[P] = ['top', 'mid', 'jungle']; picks[o1] = ['top']; picks[o2] = ['top'];
  await A.evaluate((id) => localStorage.setItem('naejeon:bdme:test', id), P); await reopen(A, 'today', 1500);
  await be.write('meta', 'board', { rid: 'rb1', status: 'open', ids: lids, at: Date.now(), upd: Date.now(), picks, done: Object.fromEntries(lids.filter((x) => x !== P).map((x) => [x, true])), owner: 'x', by: '익명' }, false, 'Z');
  await A.waitForTimeout(2000);
  await A.evaluate((id) => document.querySelector(`#modal [data-a=bdMe][data-id="${id}"]`)?.click(), P); await A.waitForTimeout(2500);
  const lm = await A.evaluate(() => ({ pre: [...document.querySelectorAll('#modal [data-a=bdBidSet]')].map((x) => +x.dataset.v), txt: document.querySelector('#modal .lp-money')?.innerText.replace(/\s+/g, ' ') || '', pct: [...document.querySelectorAll('#modal .lp-pc b')].map((x) => x.textContent), talk: !!document.querySelector('#modal [data-a=bdTalk], #modal .lp-talk'), shop: !!document.querySelector('#modal a[href="#/mshop"]') }));
  const kk = await A.evaluate(() => import('/js/market.js').then((m) => m.laneK()));
  const want = await A.evaluate((k) => import('/js/core.js').then((c) => c.LMON.PRE.map((w) => c.laneG(w, k))), kk);
  ok(JSON.stringify(lm.pre) === JSON.stringify(want) && /시장가 ×/.test(lm.txt), `돈 지원 칸: 기준 4개(×1.25·1.5·2·3)를 시장가로 → ${JSON.stringify({ pre: lm.pre, k: kk })}`);
  ok(Math.abs(kk - 1) < 0.5 && JSON.stringify(await A.evaluate(() => import('/js/core.js').then((c) => c.LMON.PRE.map((w) => c.laneG(w, 1))))) === '[600,1000,1800,3400]', '기준값: ×1.25 600 · ×1.5 1,000 · ×2 1,800 · ×3 3,400');
  ok(lm.pct.length === 3 && lm.pct.every((x) => /^×/.test(x) && !/%/.test(x)) && !/\d+%/.test(await A.evaluate(() => document.querySelector('#modal .lp-chance')?.innerText || '')) && !lm.talk && !lm.shop, `내 지망별 가중치만(확률 % 없음 — 다른 사람 지원을 짐작 못 하게) · 소통 입력 없음 · 상점 링크 없음 → ${JSON.stringify(lm.pct)}`);
  ok(lm.pct[0] === '×1', `돈 지원 전 1지망 가중치 ×1 → ${lm.pct[0]}`);
  await A.evaluate(() => document.querySelector('#modal [data-a=bdBidSet]:nth-of-type(3)')?.click()); await A.waitForTimeout(200);
  ok(await A.evaluate(() => /가중치 ×2/.test(document.querySelector('#modal .lp-mw')?.innerText || '')), '금액을 고르면 가중치 미리 보기(×2)');
  await snap(A, 'lane', '#modal .lp-money');
  const adj3 = +be.db.wallet[P].adj;
  await A.click('#modal [data-a=bdBid]'); const xp = await A.waitForSelector('#xpin-i', { timeout: 4000 }).catch(() => null);
  if (xp) { await xp.fill('2468'); await A.click('#xpin button'); }
  await A.waitForTimeout(2000);
  const bd = be.db.meta.board, wb = be.db.wallet[P];
  ok(+bd.bid?.[P] === want[2] && near(bd.bidw?.[P], 2, 0.011) && wb.lbh === 'rb1' && +wb.lbv === want[2] && near(wb.adj, adj3 - want[2]) && wb.log[0].k === 'lbet', `돈 지원: 판에 bid·bidw · 지갑에서 빠져 맡김 → ${JSON.stringify({ bid: bd.bid, bidw: bd.bidw, lbh: wb.lbh })}`);
  await A.evaluate((id) => document.querySelector(`#modal [data-a=bdMe][data-id="${id}"]`)?.click(), P); await A.waitForTimeout(800);
  ok(await A.evaluate(() => !document.querySelector('#modal .lp-lbl') && /지원 · 가중치/.test(document.querySelector('#modal .lp-lbrow.on')?.innerText || '') && !!document.querySelector('#modal .lp-lbrow.on [data-a=bdBetOff]')), '내 돈 지원 칸에만 금액 · 거두기 버튼 · 모두에게 보이는 금액 줄 없음');
  { const amt = want[2].toLocaleString(); await A.evaluate(() => document.querySelector('#modal [data-a=bdRoster]')?.click()); await A.waitForTimeout(300); await A.evaluate((id) => document.querySelector(`#modal [data-a=bdMe][data-id="${id}"]`)?.click(), o1); await A.waitForTimeout(700);
    const oth = await A.evaluate(([pid, a, o]) => ({ who: Object.keys(localStorage).some((k) => k.startsWith('naejeon:bdme:') && localStorage.getItem(k) === o), badge: !!document.querySelector(`#modal [data-a=bdMe][data-id="${pid}"] .lp-lb`), amt: (() => { const c = document.querySelector('#modal .lp')?.cloneNode(true); c?.querySelectorAll('.lp-money').forEach((x) => x.remove()); return (c?.textContent || '').includes(a + ' G'); })() }), [P, amt, o1]); // 금액 버튼(×2 1,800 G)이 있는 내 돈 지원 칸은 빼고
    ok(oth.who && !oth.badge && !oth.amt, `다른 사람 화면: 누가 얼마 냈는지 안 보임(🎲 표시·금액 없음) → ${JSON.stringify(oth)}`);
    await A.evaluate(() => document.querySelector('#modal [data-a=bdRoster]')?.click()); await A.waitForTimeout(300); await A.evaluate((id) => document.querySelector(`#modal [data-a=bdMe][data-id="${id}"]`)?.click(), P); await A.waitForTimeout(700); }
  const wB = await A.evaluate(() => document.querySelector('#modal .lp-pc b')?.textContent || '');
  ok(wB === '×2', `돈을 내면 내 가중치가 오름 ×1 → ${wB}`);
  // 다른 사람이 같은 라인으로 와도 내 화면 숫자는 그대로(누가 어디 지원했는지 알 수 없음)
  const o3 = lids.find((x) => x !== P && x !== o1 && x !== o2);
  const before = await A.evaluate(() => document.querySelector('#modal .lp-chance')?.innerText || '');
  await be.write('meta', 'board', { ...be.db.meta.board, picks: { ...be.db.meta.board.picks, [o3]: ['top'] } }, false, 'Z'); await A.waitForTimeout(1500);
  ok((await A.evaluate(() => document.querySelector('#modal .lp-chance')?.innerText || '')) === before, '다른 사람이 같은 라인을 골라도 라인 지원 창의 내 숫자는 그대로');
  await be.write('meta', 'board', { ...be.db.meta.board, picks: { ...be.db.meta.board.picks, [o3]: ['any'] } }, false, 'Z'); await A.waitForTimeout(800);
  await A.click('#modal [data-a=bdBetOff]'); await A.waitForTimeout(1500);
  ok(!be.db.meta.board.bid?.[P] && !be.db.wallet[P].lbh && near(be.db.wallet[P].adj, adj3) && be.db.wallet[P].log[0].k === 'lback', '거두기: 돌려받음');
  // 직접 금액(1,000 G 넣기) → 지원 → 선택 완료 → 추첨에 들어감 → 쓰임
  await A.fill('#lp-mv', '1000'); await A.waitForTimeout(150);
  await A.click('#modal [data-a=bdBid]'); const xp2 = await A.waitForSelector('#xpin-i', { timeout: 2500 }).catch(() => null);
  if (xp2) { await xp2.fill('2468'); await A.click('#xpin button'); }
  await A.waitForTimeout(1800);
  const wv = await A.evaluate(([k]) => import('/js/core.js').then((c) => Math.round(c.laneW(1000, k) * 100) / 100), [kk]);
  ok(+be.db.meta.board.bid?.[P] === 1000 && near(be.db.meta.board.bidw?.[P], wv, 0.001), `직접 넣은 금액도 가중치(낸 만큼 이어지는 값 ×${wv})`);
  await A.evaluate((id) => document.querySelector(`#modal [data-a=bdMe][data-id="${id}"]`)?.click(), P); await A.waitForTimeout(600);
  await A.click('#modal [data-a=bdDone]').catch(() => {}); await A.waitForTimeout(2500);
  const st = (be.db.meta.board.steps || []).find((x) => x.lane === 'top' && x.round === 1), ci = st ? st.cands.indexOf(P) : -1;
  ok(st && st.kind === 'roll' && near(st.wb?.[ci], wv, 0.001) && near(st.w?.[ci], st.wl[ci] * st.wb[ci], 1e-9), `몰린 추첨 단계에 1지망 보정(wl)·돈 지원(wb) 기록 → ${JSON.stringify(st && { wl: st.wl, wb: st.wb })}`);
  await A.waitForSelector('#modal .dr-rv, #modal .dr-race, #modal .dr-tl', { timeout: 8000 }).catch(() => {});
  ok(await A.evaluate(() => !!document.querySelector('#modal .dr-tl') && !!document.querySelector('#modal .dr-board') && !!document.querySelector('#modal .dr-stage')), '추첨 화면: 진행 줄 · 무대 · 확정 보드');
  await A.click('[data-a=bdSkip]').catch(() => {});
  for (let i = 0; i < 120 && be.db.meta.board.status !== 'done'; i++) await A.waitForTimeout(500);
  await A.waitForTimeout(2500);
  const wf = be.db.wallet[P];
  ok(be.db.meta.board.status === 'done' && !wf.lbh && !+wf.lbv && (wf.log || []).some((l) => l.k === 'lspent' && +l.g === 1000) && near(wf.adj, adj3 - 1000), '추첨에 들어갔으면 낸 돈은 쓰임(뽑히든 떨어지든)');
  ok(await A.evaluate(() => /돈 지원 결과/.test(document.querySelector('#modal .lf-bets')?.innerText || '')) && Object.values(be.db.chat).some((m) => /돈 지원/.test(m.t || '')), '최종 라인업 아래 돈 지원 결과 · 채팅 요약');
  await A.evaluate(() => document.querySelector('#modal.on') && import('/js/core.js').then((c) => c.closeModal())); await A.waitForTimeout(300);
  // 추첨이 없던 판에 낸 돈은 돌려받음: 새 판에서 내고 → 판이 닫힘 → 코인 화면을 열면 돌려받음
  await be.write('meta', 'board', { rid: 'rb2', status: 'open', ids: lids, at: Date.now(), upd: Date.now(), picks: {}, done: {}, owner: 'x', by: '익명' }, false, 'Z');
  await be.write('wallet', P, { lbh: 'rb2', lbv: 600, adj: +be.db.wallet[P].adj - 600 }, true, 'Z');
  const adj4 = +be.db.wallet[P].adj;
  await be.write('meta', 'board', { ...be.db.meta.board, status: 'closed' }, false, 'Z'); await A.waitForTimeout(500);
  await nav(A, 'cwallet', 2500);
  ok(!be.db.wallet[P].lbh && near(be.db.wallet[P].adj, adj4 + 600), '추첨 없이 닫힌 판에 낸 돈 → 돌려받음');
  // 관리 > 코인
  await A.evaluate(async () => { (await import('/js/core.js')).S.admin = true; localStorage.setItem('naejeon:admtab', 'market'); });
  await nav(A, 'admin', 2000);
  // 시장가 배율 k 는 개편 날의 0.5~3배 안에서만 · 개편 뒤 옛 화면에서 산 아이템은 낸 값만큼만 현금으로
  const kr = await A.evaluate(async () => { const { S } = await import('/js/core.js'), m = await import('/js/market.js'); const c = S.store.data.mkt.coin, o = c.m0; c.m0 = 1e9; const lo = m.laneK(); c.m0 = 0.001; const hi = m.laneK(); c.m0 = o; return [lo, hi, m.laneK()]; });
  ok(kr[0] === 0.5 && kr[1] === 3 && kr[2] > 0.5 && kr[2] < 3, `시장가 배율 범위 0.5~3 → ${kr.map((x) => +x.toFixed(2))}`);
  const lv = await A.evaluate(async () => { const m = await import('/js/market.js'); const cut = m.cutAt(); return [m.legacyOf({ inv: { title: 2 }, log: [{ k: 'buy', at: cut + 60e3, v: -3200, n: '칭호권' }, { k: 'buy', at: cut - 60e3, v: -4000, n: '칭호권' }] }, cut).it, m.legacyOf({ inv: { title: 1 }, log: [] }, cut).it]; });
  ok(lv[0] === 3200 + 4000 && lv[1] === 4000, `개편 뒤 할인가로 산 칭호권은 낸 값(3,200)만큼 · 그 전 것은 4,000 → ${lv}`);
  ok(await A.evaluate(() => /경제 현황판/.test(document.body.innerText) && document.querySelectorAll('.mk-etb tbody tr').length === 7 && /라인 지원 돈 지원 시장가/.test(document.body.innerText) && !document.querySelector('#mkic-file') && !document.querySelector('.mk-ovd')), '관리 > 코인: 경제 현황판 · 시장가 · (아이콘 만들기·가격 관리 없음)');
  await A.evaluate(async () => { (await import('/js/core.js')).S.admin = false; });
  // 옛 주소 → 코인 화면
  for (const [from, to] of [['market', 'cwallet'], ['mshop', 'coin'], ['mbank', 'cwallet']]) { await nav(A, from, 1200); ok(await A.evaluate((t) => location.hash === '#/' + t, to), `옛 주소 #/${from} → #/${to}`); }
  // 휴대폰
  await A.setViewportSize({ width: 390, height: 844 });
  for (const h of ['coin', 'ctrade/' + Q, 'cwallet', 'cflow', 'crich']) {
    await nav(A, h, 1200);
    const w = await A.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(w <= 1, `휴대폰 ${h}: 가로 넘침 없음 (${w})`);
  }
  ok(!A.errs.length, '오류 없음 ' + JSON.stringify(A.errs.slice(0, 4)));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
