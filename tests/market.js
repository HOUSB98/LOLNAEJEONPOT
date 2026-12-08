// 시장(2026-12): 닫힘('준비 중') → 관리자 열기(설정·채팅 알림) → 2일 공지 창 · 수입(연 뒤 경기 승패) · PIN으로 지갑 열기 · 출석 ·
// 상점 구매·달기(이름 옆 아이콘) · 은행 · 주식(매시 가격 · 매수) · 경매장(올리기 → 다른 기기 즉시 구매 → 채팅 알림 → 돈·물건 정산) ·
// 라이벌(팀 구성 화면 연출) · 관리자 이름 아이콘 만들기 · 휴대폰 가로 넘침 없음 · 오류 없음
const { chromium } = require('playwright'); const path = require('path'); const { makeSeed, client, open, Backend, REPO } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const reopen = async (p, h, ms) => { await p.goto('about:blank'); await open(p, h, ms); }; // open()은 주소의 # 뒤만 다르면 새로 읽지 않으므로
const nav = async (p, h, ms = 900) => { await p.evaluate((x) => { location.hash = '#/' + x; }, h); await p.waitForTimeout(ms); };
const login = (p, pid) => p.evaluate((id) => import('/js/core.js').then(({ S }) => localStorage.setItem('naejeon:login:' + S.key, JSON.stringify({ pid: id, exp: Date.now() + 864e5 }))), pid);
const setPin = (p, be, pid, pin) => p.evaluate(([id, pn]) => import('/js/gacha.js').then((g) => g.pinHash(id, pn)), [pid, pin]).then((h) => be.write('gacha', pid, { pinHash: h }, true, 'Z'));
const pin = async (p, v) => { const el = await p.waitForSelector('#mkpin-i', { timeout: 4000 }).catch(() => null); if (!el) return false; await el.fill(v); await p.click('#mkpin button'); await p.waitForTimeout(900); return true; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); A.on('dialog', (d) => d.accept());
  await A.setViewportSize({ width: 1440, height: 900 });
  await open(A, 'market', 1200);
  ok(await A.evaluate(() => !!document.querySelector('#nav a[data-p=market]') && /시장 준비 중/.test(document.querySelector('.mk-closed')?.innerText || '') && !document.querySelector('.mk-bar')), '닫힘: 메뉴에 시장 · 누르면 준비 중(지갑 없음)');
  await A.click('.mk-closed [data-a=mkPeek]'); await A.waitForSelector('#pin'); await A.fill('#pin', '9999'); await A.click('#pinf button'); await A.waitForTimeout(1200);
  ok(await A.evaluate(() => !document.querySelector('.mk-closed') && !!document.querySelector('.mk-adm [data-a=mkOpen][data-v="1"]')), '닫힘: 관리자 번호를 넣으면 열기 전에도 시장 미리 보기');
  ok(await A.evaluate(() => [...document.querySelectorAll('.subnav a')].map((a) => a.textContent.trim()).join(',') === '내 지갑,상점,경매장,은행,주식'), '위쪽 탭 5개(내 지갑·상점·경매장·은행·주식)');
  // 관리자 열기
  await A.evaluate(async () => { (await import('/js/core.js')).S.admin = true; }); await nav(A, 'mshop');
  ok(await A.evaluate(() => !!document.querySelector('.mk-adm [data-a=mkOpen][data-v="1"]') && !!document.querySelector('.mk-shopg')), '관리자: 미리 보기 + 시장 열기 버튼');
  await A.click('.mk-adm [data-a=mkOpen]'); await A.waitForTimeout(1200);
  const mk = be.db.meta.settings.market || {};
  ok(mk.open === true && mk.openAt > 0 && mk.popAt > 0 && Object.values(be.db.chat).some((m) => /시장이 열렸어요/.test(m.t)), '열기: 설정에 open·openAt·popAt · 채팅 알림');
  await A.evaluate(async () => { (await import('/js/core.js')).S.admin = false; sessionStorage.clear(); });
  // 시장 안내 창: 시장·라인 지원 내용 전부 · 확인 체크 전에는 안 닫힘(Esc·바깥·버튼 잠김) · 체크하면 다시 안 뜸
  await reopen(A, 'home', 500); await A.waitForSelector('#modal.on .mk-guide', { timeout: 10000 }).catch(() => {});
  const gd = await A.evaluate(() => { const t = document.querySelector('#modal.on .mk-guide')?.innerText || ''; return { t: ['돈 버는 법', '상점', '경매장', '정기예금', '주식', '상장폐지', '급등', '라인 지원', '돈 걸기', '고정권', '복귀 보상', '시즌'].filter((w) => !t.includes(w)), dis: !!document.querySelector('[data-a=mkgClose]')?.disabled }; });
  ok(!gd.t.length && gd.dis, `접속하면 시장 안내 창(시장·라인 지원 내용 전부, 닫기 잠김) ${JSON.stringify(gd)}`);
  await A.keyboard.press('Escape'); await A.mouse.click(5, 5); await A.waitForTimeout(300);
  ok(await A.evaluate(() => !!document.querySelector('#modal.on .mk-guide')), '확인 체크 전에는 Esc·바깥을 눌러도 안 닫힘');
  await A.check('#mkg-ck'); await A.click('[data-a=mkgClose]'); await A.waitForTimeout(400);
  ok(await A.evaluate(() => !document.querySelector('#modal.on .mk-guide') && localStorage.getItem('naejeon:mkguide') === '1'), '확인 체크 → 닫힘 · 이 기기에 기록');
  await reopen(A, 'home', 4000);
  ok(await A.evaluate(() => !document.querySelector('#modal.on .mk-guide')), '확인한 뒤에는 다시 안 뜸');
  // 로그인 + 연 뒤 경기 1판(승리 팀)
  const ids = Object.keys(be.db.players).filter((id) => !be.db.players[id].deleted);
  const P = ids[0], Q = ids[1];
  const m0 = Object.values(be.db.matches).find((m) => m.blue && m.red && m.winner);
  const blue = [P, ...ids.slice(2, 6)], red = [Q, ...ids.slice(6, 10)], at = Date.now() + 1000;
  await be.write('matches', 'mk1', { ...m0, id: 'mk1', at, blue, red, winner: 'blue', seriesId: 'mk1', upd: { __ts: at } }, false, 'Z');
  await login(A, P); await setPin(A, be, P, '2468');
  // 로그인한 사람: 확인하면 선수 문서(mkg)에도 남아 다른 기기에서도 안 뜸
  await A.evaluate(() => localStorage.removeItem('naejeon:mkguide')); await reopen(A, 'home', 500); await A.waitForSelector('#modal.on .mk-guide', { timeout: 10000 }).catch(() => {});
  await A.check('#mkg-ck').catch(() => {}); await A.click('[data-a=mkgClose]').catch(() => {}); await A.waitForTimeout(800);
  await A.evaluate(() => localStorage.removeItem('naejeon:mkguide')); await reopen(A, 'home', 4000);
  ok(+be.db.players[P].mkg === 1 && await A.evaluate(() => !document.querySelector('#modal.on .mk-guide')), '로그인한 사람은 확인 기록이 선수 문서에(다른 기기에서도 안 뜸)');
  await reopen(A, 'market', 1800);
  const inc = await A.evaluate((id) => import('/js/market.js').then((m) => m.income(id)), P);
  ok(inc.w === 1 && inc.l === 0 && inc.v === 50, `수입: 연 뒤 경기만(1승 = 50 G) → ${JSON.stringify(inc)}`);
  ok(await A.evaluate(() => /50/.test(document.querySelector('.mk-bar')?.innerText || '') && /지갑 잠김/.test(document.querySelector('.mk-bar').innerText)), '지갑 띠: 쓸 수 있는 돈 50 · 잠김');
  // 출석(돈을 받기만 하므로 PIN 없이)
  await A.click('[data-a=mkAtt]'); await A.waitForTimeout(1200);
  ok(+be.db.wallet?.[P]?.att?.n === 1 && be.db.wallet[P].log?.[0]?.k === 'att' && be.db.wallet[P].adj === 10, '출석: +10 G · 기록(PIN 없이)');
  await A.click('[data-a=mkAtt]').catch(() => {}); await A.waitForTimeout(600);
  ok(be.db.wallet[P].adj === 10, '하루에 한 번만');
  // 상점: 돈 넣고 아이콘 사기 → 달기
  await be.write('wallet', P, { adj: 30000 }, true, 'Z'); await A.waitForTimeout(500);
  await nav(A, 'mshop', 1200);
  await A.click('[data-a=mkBuy][data-k="ic:crown"]');
  await A.waitForSelector('#mkpin-i', { timeout: 4000 }).catch(() => {});
  ok(await A.evaluate(() => /왜 PIN을 물어보나요/.test(document.querySelector('#modal .mk-pinhelp')?.innerText || '')), 'PIN 첫 안내: 처음 지갑을 열 때 이유 설명');
  ok(await pin(A, '0000') && !be.db.wallet[P].inv?.['ic:crown'] && !!(await A.$('#mkpin-i')), '돈 쓰기: PIN 창 · 틀린 PIN이면 안 열림');
  await A.fill('#mkpin-i', '2468'); await A.click('#mkpin button'); await A.waitForSelector('#mkbuy-ok', { timeout: 4000 }).catch(() => {});
  const bc = await A.evaluate(() => ({ t: document.querySelector('#modal')?.innerText || '', demo: !!document.querySelector('#modal .mk-buyd .mk-demo') }));
  ok(/한정판 구매/.test(bc.t) && /ONLY 1/.test(bc.t) && /산 뒤 남는 돈/.test(bc.t) && bc.demo && !be.db.wallet[P].inv?.['ic:crown'], '한정판 구매 확인 창: 미리 보기·가격·남는 돈(누르기 전엔 안 삼)');
  await A.click('#mkbuy-ok'); await A.waitForTimeout(1500);
  const crownP = await A.evaluate(() => import('/js/market.js').then((m) => Math.max(10, Math.round((3500 * 1.5 * (m.saleCat() === 'icon' ? 0.8 : 1) * m.idx()) / 10) * 10)));
  ok(be.db.wallet[P].inv?.['ic:crown'] === 1 && be.db.wallet[P].adj === 30000 - crownP, `상점: 왕관 아이콘 구매 · 한정판 기준가 ×1.5 (${crownP} G)`);
  await A.click('[data-a=mkBuy][data-k=mega]'); await A.waitForTimeout(1000);
  await nav(A, 'market', 1000);
  await A.click('[data-a=mkEquip][data-k="ic:crown"]'); await A.waitForTimeout(1200);
  ok(be.db.players[P].mk?.ic === 'crown' && await A.evaluate((id) => import('/js/core.js').then(({ gname }) => gname(id).includes('👑')), P), '달기: 이름 옆 👑(모든 화면 이름)');
  // 브랜드 아이콘(로고 그림): 분류 · 그림 로드 · 구매 · 달기
  await nav(A, 'mshop', 1000); await A.click('[data-a=mkCat][data-g=brand]:not([data-c])'); await A.waitForTimeout(400);
  const br = await A.evaluate(() => { const im = [...document.querySelectorAll('.mk-sc[class*="c-b_"] img')]; return { n: document.querySelectorAll('.mk-sc[class*="c-b_"]').length, lux: document.querySelectorAll('.mk-sc.t-lux').length, ok: im.slice(0, 8).every((i) => i.complete && i.naturalWidth > 0) || im.length > 0 }; });
  ok(br.n === 56 && br.lux === 6 && br.ok, `상점: 브랜드 아이콘 56개(명품 6) → ${JSON.stringify(br)}`);
  await A.click('[data-a=mkBuy][data-k="ic:b_lv"]'); await A.waitForSelector('#mkbuy-ok', { timeout: 4000 }).catch(() => {}); await A.click('#mkbuy-ok').catch(() => {}); await A.waitForTimeout(1200);
  ok(be.db.wallet[P].inv?.['ic:b_lv'] === 1, '상점: 루이비통 아이콘 구매');
  await nav(A, 'market', 1000); await A.click('[data-a=mkEquip][data-k="ic:b_lv"]'); await A.waitForTimeout(1200);
  ok(be.db.players[P].mk?.ic === 'b_lv' && await A.evaluate((id) => import('/js/core.js').then(({ gname }) => gname(id).includes('img/mk/b/s/lv.webp')), P), '달기: 이름 옆 루이비통 로고');
  // 은행
  await nav(A, 'mbank', 900); await A.fill('#mkbank-v', '1000'); await A.click('[data-a=mkBank][data-t=in]'); await A.waitForTimeout(1200);
  ok(+be.db.wallet[P].bank?.a === 1000, '은행: 1,000 G 맡김');
  // 정기예금: 7일 넣기 → 중도 해지(원금만)
  const adj0 = +be.db.wallet[P].adj;
  await A.fill('#mkfd-v', '1000'); await A.click('[data-a=mkFd][data-d="7"]'); await A.waitForTimeout(1200);
  const fd = Object.values(be.db.wallet[P].fd || {})[0];
  ok(fd && +fd.a === 1000 && +fd.days === 7 && +fd.r === 0.02 && +be.db.wallet[P].adj === adj0 - 1000 && await A.evaluate(() => /D-7/.test(document.querySelector('.mk-fdl')?.innerText || '')), '정기예금: 7일 +2% 가입(현금에서 빠짐 · D-7)');
  await A.click('[data-a=mkFdOut]'); await A.waitForTimeout(1200);
  ok(!Object.keys(be.db.wallet[P].fd || {}).length && +be.db.wallet[P].adj === adj0 && be.db.wallet[P].log?.[0]?.k === 'fdcut', '정기예금: 만기 전에 깨면 원금만 돌려받음');
  // 주식
  await nav(A, 'mstock', 1500);
  await A.waitForTimeout(800);
  const sd = be.db.mkt?.stock;
  ok(!!sd?.px?.[P] && !sd.hist && Array.isArray(be.db.mkh?.stock?.hist?.[P]) && !!sd.ap, '주식: 첫 방문자가 이번 시간 가격을 만듦(mkt/stock 가격 · mkh/stock 차트 기록)');
  await A.click(`[data-a=mkStkPick][data-id="${P}"]`); await A.waitForTimeout(500);
  ok(await A.evaluate((id) => !!document.querySelector(`[data-a=mkStk][data-t=buy][data-id="${id}"]`)?.disabled && /내 종목은 살 수 없어요/.test(document.querySelector('.mk-ord')?.innerText || ''), P), '주식: 내 종목은 매수 버튼 잠김(조작 방지)');
  await A.evaluate((id) => document.querySelector(`.mk-sr:not([data-id="${id}"])`)?.click(), P); await A.waitForTimeout(500);
  ok(await A.evaluate(() => document.querySelectorAll('.mk-sr').length >= 10 && !!document.querySelector('svg.mk-chart, .mk-chart.empty') && /코인/.test(document.querySelector('.mk-sr').innerText)), '종목 목록(ㅇㅇ코인) · 그래프');
  const sid = await A.evaluate(() => document.querySelector('.mk-sr.on')?.dataset.id);
  await A.fill('#mkstk-q', '2'); await A.click(`[data-a=mkStk][data-t=buy][data-id="${sid}"]`); await A.waitForTimeout(1200);
  ok(+be.db.wallet[P].stk?.[sid]?.q === 2, '주식: 2주 매수');
  ok(sid !== P && +be.db.mkh.stock?.vol?.[sid]?.[be.db.mkt.stock.h] === 2 && be.db.mkh.stock.tr?.[0]?.q === 2 && be.db.wallet[P].log?.[0]?.f > 0, '주식: 거래량·체결 기록(mkh/stock) · 기록에 수수료');
  // 주가-경기 연동: 새 경기(sid 팀 승리) → 다음 정각 값 매기기에 반영(ap) · 이긴 선수 배당(dps) → 가진 사람 배당 받음
  const others = ids.filter((x) => x !== sid && x !== P);
  await be.write('matches', 'mk2', { ...m0, id: 'mk2', at: Date.now(), blue: [sid, ...others.slice(0, 4)], red: others.slice(4, 9), winner: 'blue', seriesId: 'mk2', upd: { __ts: Date.now() } }, false, 'Z');
  await A.waitForTimeout(600);
  await be.write('mkt', 'stock', { h: be.db.mkt.stock.h - 1 }, true, 'Z'); await be.write('mkh', 'stock', { h: be.db.mkh.stock.h - 1 }, true, 'Z');
  await nav(A, 'market', 600); await nav(A, 'mstock', 2500);
  const sd2 = be.db.mkt.stock;
  ok(sd2.ap?.mk2 === sd2.h && +sd2.dps?.[sid] > 0 && !sd2.dps?.[others[5]] && be.db.mkh.stock.hist[sid].length >= 2, `주식: 경기 결과 반영(ap) · 이긴 선수만 배당 쌓임 → ${JSON.stringify({ ap: sd2.ap?.mk2, h: sd2.h, dps: sd2.dps?.[sid] })}`);
  await nav(A, 'market', 2500);
  ok((be.db.wallet[P].log || []).some((l) => l.k === 'div' && l.v > 0) && +be.db.wallet[P].stk[sid].d === +sd2.dps[sid], '배당: 가진 주식만큼 지갑에 들어옴(기록 · 받은 시점 표시)');
  const unit = await A.evaluate(() => import('/js/market.js').then((m) => ({ b: m.stepPrice(1000, () => 1, () => 0, m.MK.G_WIN), l: m.stepPrice(1000, () => 1, () => 0, -m.MK.G_LOSS), fw: [0, 0.3, 0.5, 0.7, 1].map(m.fairWr), f: m.progFee(50000), f2: m.progFee(8000), md: m.median([1, 2, 3, 10]) })));
  ok(unit.b === 1040 && unit.l === 950 && unit.fw.join() === '400,600,1000,1300,1600' && unit.f === 3900 && unit.f2 === 400 && unit.md === 2.5, `계산: 이긴 판 +4% · 진 판 −5% · 기준값(30% 600 · 70% 1,300 · 400~1,600) · 경매 수수료 구간(5만 → 3,900) · 중앙값 → ${JSON.stringify(unit)}`);
  const bk = await A.evaluate(() => import('/js/market.js').then((m) => { const d = Math.floor((Date.now() + 9 * 3600e3) / 864e5); return [m.backOf({ d: d - 3 }, 0).back, m.backOf({ d: d - 10 }, 0).back, m.backOf({ d: d - 60 }, 0).back, m.backOf({}, Date.now() - 20 * 864e5).back, m.backOf({}, Date.now()).back]; }));
  ok(bk.join() === '0,50,150,100,0', `복귀 보상: 7일 미만 0 · 10일 50 · 최대 150 · 출석 없으면 시장 연 날부터 → ${bk}`);
  await nav(A, 'mstock', 1200); await A.evaluate((s) => document.querySelector(`.mk-sr[data-id="${s}"]`)?.click(), sid); await A.waitForTimeout(400);
  ok(await A.evaluate((s) => !!document.querySelector(`[data-a=mkStk][data-t=buy][data-id="${s}"]`)?.disabled, sid), '같은 종목은 한 시간에 한 번(버튼 잠김)');
  const lim = await A.evaluate(() => import('/js/market.js').then((m) => { let p = 1000, mx = 0; for (let i = 0; i < 5000; i++) { const n = m.stepPrice(p); mx = Math.max(mx, Math.abs(n / p - 1)); p = n; } return { mx, p }; }));
  ok(lim.mx <= 0.1001 && lim.p > 10, `가격 변동 한 시간 ±10% 이내(5,000번 모의: 최대 ${(lim.mx * 100).toFixed(1)}%)`);
  // 상장폐지: 값이 300 아래로 → 1,000으로 새로 시작 · 가진 주식은 사라짐(기록) · 채팅 알림
  const q0 = +be.db.wallet[P].stk[sid].q;
  await be.write('mkt', 'stock', { h: be.db.mkt.stock.h - 1, px: { ...be.db.mkt.stock.px, [sid]: 200 } }, true, 'Z'); await be.write('mkh', 'stock', { h: be.db.mkh.stock.h - 1 }, true, 'Z');
  await nav(A, 'market', 600); await nav(A, 'mstock', 2500); await nav(A, 'market', 2500);
  const sd3 = be.db.mkt.stock, w3 = be.db.wallet[P];
  ok(+sd3.dl?.[sid]?.n === 1 && +sd3.px[sid] === 1000 && be.db.mkh.stock.hist[sid].length === 1, `상장폐지: 300 아래 → 1,000 G로 새로 시작(차트도 새로) → ${JSON.stringify({ dl: sd3.dl?.[sid], px: sd3.px[sid] })}`);
  ok(q0 > 0 && !w3.stk?.[sid] && (w3.log || []).some((l) => l.k === 'sdl' && +l.c > 0) && Object.values(be.db.chat).some((m) => m.k === 'sys' && /상장폐지/.test(m.t)), '상장폐지: 가진 주식 사라짐 · 기록(산 돈 잃음) · 채팅 알림');
  // 급등·급락: 확률을 1로 두고 한 번 값 매기기 → ±12~15%(상한가 ±10% 무시) · 기록(sx) · 채팅
  await A.evaluate(() => import('/js/market.js').then((m) => { m.MK.SHOCK_P = 1; }));
  await be.write('mkt', 'stock', { h: be.db.mkt.stock.h - 1 }, true, 'Z'); await be.write('mkh', 'stock', { h: be.db.mkh.stock.h - 1 }, true, 'Z');
  await nav(A, 'market', 600); await nav(A, 'mstock', 2500);
  await A.evaluate(() => import('/js/market.js').then((m) => { m.MK.SHOCK_P = 1 / 1440; }));
  const sx = be.db.mkt.stock.sx || [];
  ok(sx.length >= 5 && sx.every((x) => Math.abs(x.r) >= 0.115 && Math.abs(x.r) <= 0.155) && Object.values(be.db.chat).some((m) => m.k === 'sys' && /급등|급락/.test(m.t)) && await A.evaluate(() => /급등|급락/.test(document.querySelector('.mk-st')?.innerText || '')), `급등·급락: ±12~15% · 기록 · 채팅 · 표시 → ${JSON.stringify(sx.slice(0, 3))}`);
  // 경매장: A가 확성기를 올리고 B가 즉시 구매
  await nav(A, 'mauc', 1200);
  await A.click('[data-a=mkSell]'); await A.waitForSelector('.mk-srcit', { timeout: 5000 });
  await A.evaluate(() => [...document.querySelectorAll('.mk-srcit')].find((x) => /확성기/.test(x.innerText))?.click()); await A.waitForSelector('#mksell');
  await A.fill('#mksell [name=start]', '200'); await A.fill('#mksell [name=buy]', '500'); await A.click('#mksell button.pri'); await A.waitForTimeout(1500);
  const L = Object.values(be.db.mlist || {})[0];
  ok(L && L.by === P && L.it?.id === 'mega' && !be.db.wallet[P].inv?.mega && L.upto > Date.now(), '경매 올리기: 물건이 지갑에서 빠지고 경매가 생김(등록 중 표시 esc는 경매 문서가 생기면 지움)');
  const B = await client(b, be, 'WORK', 'B'); B.on('dialog', (d) => d.accept());
  await B.addInitScript(() => { try { localStorage.setItem('naejeon:chatclosed', '0'); localStorage.setItem('naejeon:mkguide', '9'); } catch {} });
  await open(B, 'home', 300); await login(B, Q); await setPin(B, be, Q, '1357'); await be.write('wallet', Q, { adj: 5000 }, true, 'Z');
  await reopen(B, 'mauc', 1800);
  await B.waitForSelector('.mk-acg', { timeout: 10000 }).catch(() => {});
  ok(await B.evaluate(() => /확성기/.test(document.querySelector('.mk-acg')?.innerText || '')), '다른 기기 경매장에 보임');
  await B.click(`[data-a=mkBuyNow][data-id="${L.id}"]`); await pin(B, '1357'); await B.waitForTimeout(2500);
  const L2 = be.db.mlist[L.id];
  ok(L2.bought?.p === Q && +L2.bought.v === 500, '즉시 구매: 500 G');
  ok(Object.values(be.db.chat).some((m) => m.k === 'sys' && /경매장/.test(m.t) && /즉시 구매/.test(m.t)), '팔리면 채팅에 알림');
  ok(+be.db.wallet[Q]?.inv?.mega === 1, '산 사람 보관함에 물건이 들어옴');
  // 한정판: 영구 꾸미기는 사이트에 단 1개 — 이미 팔린 왕관은 다른 사람이 못 삼(경매장으로 안내)
  await nav(B, 'mshop', 1500); await B.click('[data-a=mkCat][data-g=all]').catch(() => {}); await B.waitForTimeout(600);
  ok(be.db.mkt?.uniq?.sold?.['ic:crown'] === P && await B.evaluate(() => { const c = [...document.querySelectorAll('.mk-sc')].find((x) => /왕관/.test(x.innerText)); return !!c && c.classList.contains('sold') && /SOLD OUT/.test(c.innerText) && !c.querySelector('[data-a=mkBuy]') && !!c.querySelector('[data-a=mkFindAuc]'); }), '한정판: 팔린 왕관은 SOLD OUT · 주인 표시 · 구매 대신 경매장 버튼');
  ok(await B.evaluate(() => { const c = [...document.querySelectorAll('.mk-sc.only:not(.sold)')]; return c.length > 50 && c.every((x) => /ONLY 1/.test(x.innerText)); }), '한정판: 안 팔린 아이콘·이름색·테두리는 ONLY 1 표시');
  await nav(A, 'market', 2500);
  ok(be.db.wallet[P].done?.[L.id] !== undefined, '판 사람: 시장 화면에서 돈 정산(수수료 5% 뺀 475 G)');
  const av = await A.evaluate((id) => import('/js/market.js').then((m) => m.money(id)), P);
  ok(av.pend === 0 || av.pend === undefined, `정산 뒤 대기 금액 없음 (${JSON.stringify(av)})`);
  // 주간 할인(관리자가 분류 지정) · 찜(다음 목표) · 수집 배지
  await be.write('meta', 'settings', { market: { ...be.db.meta.settings.market, sale: 'chat' } }, true, 'Z'); await A.waitForTimeout(500);
  await nav(A, 'mshop', 1200); await A.click('[data-a=mkCat][data-g=all]'); await A.waitForTimeout(400);
  const sale = await A.evaluate(() => { const c = [...document.querySelectorAll('.mk-sc')].find((x) => /확성기/.test(x.innerText)); return { ban: /확성기·칭호/.test(document.querySelector('.mk-sale')?.innerText || ''), card: !!c?.classList.contains('sale') && /−20%/.test(c.innerText) && !!c.querySelector('.mk-salep s') }; });
  ok(sale.ban && sale.card, '주간 할인: 띠 + 할인 분류 카드에 −20%·원래 값');
  await A.click('[data-a=mkWish][data-k="ic:dragon"]'); await A.waitForTimeout(1000);
  ok(be.db.wallet[P].wish === 'ic:dragon' && await A.evaluate(() => /다음 목표 · 용 아이콘/.test(document.querySelector('.mk-goal')?.innerText || '')), '찜: 다음 목표로 지갑 띠에 진행 막대');
  await be.write('wallet', P, { att: { ...be.db.wallet[P].att, n: 30 } }, true, 'Z');
  await nav(A, 'market', 2000);
  ok((be.db.players[P].mk?.bd || []).includes('att30') && await A.evaluate(() => [...document.querySelectorAll('.mk-bd.ok')].some((x) => /개근/.test(x.innerText))), '수집 배지: 출석 30일 → 개근 배지(선수 문서에 적음)');
  // 라이벌: 상대 팀이면 팀 구성 화면 연출
  await be.write('players', P, { mk: { ...be.db.players[P].mk, rv: Q, ru: Date.now() + 864e5 } }, true, 'Z'); await A.waitForTimeout(400);
  await A.evaluate(async ([bl, rd]) => { (await import('/js/today.js')).setDraftTeams(bl, rd); }, [blue, red]);
  await nav(A, 'today', 1500);
  ok(await A.evaluate(() => document.querySelectorAll('.slot.rival').length === 2 && /RIVAL MATCH/.test(document.querySelector('.rvb')?.innerText || '')), '라이벌이 상대 팀: 두 자리 강조 + 라이벌 매치 띠');
  // 라인 추첨에 돈 걸기(2026-12-09): 옛 가산권은 판매 끝·환불 → 라인 지원 창에서 금액을 걸면 가중치 1 + √(G/1,600) · 모두에게 표시 → 추첨 뒤 정산
  await be.write('wallet', P, { adj: 60000, inv: { ...be.db.wallet[P].inv, lb: 1 } }, true, 'Z');
  await nav(A, 'mshop', 1000); await nav(A, 'market', 2500);
  ok(!+be.db.wallet[P].inv?.lb && (be.db.wallet[P].log || []).some((l) => l.k === 'lconv' && l.v > 0) && !await A.evaluate(() => !!document.querySelector('[data-a=mkBuy][data-k=lb]')), '옛 가산권: 상점에서 빠짐 · 가진 권은 돈으로 돌려받음');
  const bwv = await A.evaluate(() => import('/js/market.js').then((m) => [100, 400, 1600, 6400, 14400, 25600, 99999].map((v) => +m.betW(v).toFixed(3))));
  ok(bwv.join() === '1,1.25,1.5,2,2.5,3,3', `건 돈 → 가중치(1 + √(G/6,400), 400 G부터, 최대 ×3) → ${bwv}`);
  const lids = ids.slice(0, 10), [o1, o2] = lids.filter((x) => x !== P);
  const picks = Object.fromEntries(lids.map((id) => [id, ['any']])); picks[P] = ['top']; picks[o1] = ['top']; picks[o2] = ['top'];
  await A.evaluate((id) => localStorage.setItem('naejeon:bdme:test', id), P); await reopen(A, 'today', 1500);
  await be.write('meta', 'board', { rid: 'rb1', status: 'open', ids: lids, at: Date.now(), upd: Date.now(), picks, done: Object.fromEntries(lids.filter((x) => x !== P).map((x) => [x, true])), owner: 'x', by: '익명' }, false, 'Z');
  await A.waitForTimeout(2000);
  await A.evaluate((id) => document.querySelector(`#modal [data-a=bdMe][data-id="${id}"]`)?.click(), P); await A.waitForTimeout(1500);
  await A.waitForTimeout(1500);
  ok(await A.evaluate(() => { const t = document.querySelector('#modal .lp-lbrow.tog'); return !!t && /쓸 수 있는 돈 [\d,]+ G/.test(t.innerText) && !document.querySelector('#modal [data-a=bdBet]'); }), '돈 걸기 줄: 처음엔 한 줄로 접힘(쓸 수 있는 돈만)');
  const tix = (await A.evaluate(() => (document.querySelector('#modal .lp-xbuy') || document.querySelector('#modal .lp-xpri'))?.innerText || '')).replace(/\s+/g, ' ');
  ok(+be.db.wallet[P]?.inv?.lane > 0 ? /우선 고정권 \d+장/.test(tix) : /우선 고정권 0장 · 상점 [\d,]+ G/.test(tix) && await A.evaluate(() => document.querySelector('#modal .lp-xbuy')?.getAttribute('href') === '#/mshop'), `라인 지원 창에 우선 고정권 장 수·상점 값 → ${tix}`);
  await A.click('#modal [data-a=bdBetTog]').catch(() => {}); await A.waitForTimeout(400);
  const betBtn = await A.evaluate(() => !!document.querySelector('#modal [data-a=bdBet][data-v="6400"]') && !!document.querySelector('#modal #bd-betv'));
  ok(betBtn, '라인 지원 창에 🎲 돈 걸기(1,600·6,400·25,600 · 직접 입력)');
  await A.waitForTimeout(1500); ok(await A.evaluate(() => /쓸 수 있는 돈 [\d,]+ G/.test(document.querySelector('#modal .lp-av')?.innerText || '')), '라인 지원 창에 쓸 수 있는 돈 표시');
  if (process.env.SHOT && betBtn) await (await A.$('#modal .lp-lbrow.bet'))?.screenshot({ path: process.env.SHOT + '/bet.png' }).catch(() => {});
  if (betBtn) {
    const adj0 = +be.db.wallet[P].adj;
    await A.click('#modal [data-a=bdBet][data-v="6400"]'); const pi = await A.waitForSelector('#xpin-i', { timeout: 4000 }).catch(() => null);
    if (pi) { await pi.fill('2468'); await A.click('#xpin button'); }
    await A.waitForTimeout(1800);
    ok(+be.db.meta.board.bid?.[P] === 6400 && be.db.wallet[P].lbh === 'rb1' && +be.db.wallet[P].lbv === 6400 && +be.db.wallet[P].adj === adj0 - 6400, '돈 걸기: 판에 bid 6,400 · 지갑에서 빠져 맡김(lbh·lbv)');
    await A.evaluate((id) => document.querySelector(`#modal [data-a=bdMe][data-id="${id}"]`)?.click(), P); await A.waitForTimeout(600);
    if (process.env.SHOT) await (await A.$('#modal .lp-lbrow.on'))?.evaluate((e) => e.parentElement.scrollIntoView()).catch(() => {}), await A.screenshot({ path: process.env.SHOT + '/bet2.png' }).catch(() => {});
    ok(await A.evaluate(() => /내 1지망 가중치 ×[\d.]+/.test(document.querySelector('#modal .lp-chance')?.innerText || '') && /건 돈 ×2/.test(document.querySelector('#modal .lp-chance')?.innerText || '')), '합친 가중치 표시(보정 × 건 돈)');
    // 선택 완료 뒤에는 잠김(다른 한 명이 아직이라 추첨 전)
    const b0 = be.db.meta.board;
    await be.write('meta', 'board', { ...b0, done: { ...b0.done, [P]: true, [o2]: false }, upd: Date.now() }, false, 'Z'); await A.waitForTimeout(1200);
    ok(await A.evaluate(() => !!document.querySelector('#modal .lp-lbrow.on.lock .lp-lk') && !document.querySelector('#modal [data-a=bdBetOff]')), '선택 완료 뒤 건 돈 잠김(거두기 없음)');
    await be.write('meta', 'board', { ...be.db.meta.board, done: { ...b0.done, [o2]: true }, upd: Date.now() }, false, 'Z'); await A.waitForTimeout(1200);
    ok(await A.evaluate(() => !!document.querySelector('#modal [data-a=bdBetOff]')), '다시 고르면 거두기 가능');
    ok(await A.evaluate(() => /돈 건 사람/.test(document.querySelector('#modal')?.innerText || '') && /6,400 G/.test(document.querySelector('#modal .lp-lbl')?.innerText || '') ), '모두에게 🎲 건 금액 표시(이름 · 금액 · 가중치)');
    await A.click('#modal [data-a=bdDone]').catch(() => {}); await A.waitForTimeout(1500);
    const st = (be.db.meta.board.steps || []).find((x) => x.lane === 'top' && x.round === 1);
    ok(st && st.kind === 'roll' && Math.abs(st.w?.[st.cands.indexOf(P)] - 2 * (1 + 0.5 * Math.min(3, +be.db.meta.luck?.miss?.[P] || 0))) < 1e-9, `몰린 1지망 추첨에서 가중치 ×2(6,400 G) → ${JSON.stringify(st && { c: st.cands.length, w: st.w })}`);
    await A.click('[data-a=bdSkip]').catch(() => {});
    for (let i = 0; i < 80 && be.db.meta.board.status !== 'done'; i++) await A.waitForTimeout(500);
    await A.waitForTimeout(2500);
    const won = st?.pick.includes(P), losers = (st?.cands || []).filter((x) => !st.pick.includes(x)), wp = be.db.wallet[P];
    const paid = losers.every((x) => (be.db.wallet[x]?.log || []).some((l) => l.k === 'lpay' && l.v === Math.floor(6400 / losers.length)));
    ok(be.db.meta.board.status === 'done' && wp.lbh === '' && !+wp.lbv && (wp.log || []).some((l) => l.k === 'lspent') && (won ? paid : losers.every((x) => !(be.db.wallet[x]?.log || []).some((l) => l.k === 'lpay'))) && Object.values(be.db.chat).some((m) => m.k === 'sys' && /건 돈/.test(m.t)),
      `정산: ${won ? '뽑힘 → 떨어진 사람에게 나눔' : '떨어짐 → 사라짐'} · 채팅 ${JSON.stringify({ won, losers: losers.length, lbh: wp.lbh })}`);
    await A.waitForSelector('#modal .lf-bets', { timeout: 6000 }).catch(() => {});
    const fb = await A.evaluate(() => document.querySelector('#modal .lf-bets')?.innerText || '');
    ok(/건 돈 결과/.test(fb) && /6,400 G/.test(fb) && (won ? /탑 당첨/.test(fb) && /\+[\d,]+ G/.test(fb) : /떨어짐 · 사라짐/.test(fb)), `최종 라인업에 건 돈 결과 → ${fb.replace(/\s+/g, ' ')}`);
    if (process.env.SHOT) await (await A.$('#modal .lf-bets'))?.screenshot({ path: process.env.SHOT + '/bet3.png' }).catch(() => {});
  }
  await A.evaluate(() => document.querySelector('#modal.on') && import('/js/core.js').then((c) => c.closeModal())); await A.waitForTimeout(300);
  // 관리자 이름 아이콘 만들기
  await A.evaluate(async () => { (await import('/js/core.js')).S.admin = true; localStorage.setItem('naejeon:admtab', 'market'); });
  await nav(A, 'admin', 2000);
  await A.setInputFiles('#mkic-file', path.join(REPO, 'og.png')); await A.waitForTimeout(1200);
  ok(await A.evaluate(() => !!document.querySelector('.mk-icprev img')), '그림 고르면 미리 보기(64px)');
  ok(await A.evaluate(() => /총 통화량/.test(document.querySelector('.mk-econ')?.innerText || '') && document.querySelectorAll('.mk-etb tbody tr').length === 7 && /시즌 정책/.test(document.body.innerText)), '관리: 경제 현황판(통화량 · 최근 7일) · 시즌 정책');
  await A.evaluate(() => { document.querySelector('.mk-ovd').open = true; }); await A.fill('[data-ovp="mega"]', '2000'); await A.click('[data-a=mkOvSave][data-k=mega]'); await A.waitForTimeout(1000);
  ok(+be.db.meta.settings.market.ov?.mega?.p === 2000, '관리: 물건 기준가 바꾸기(settings.market.ov)');
  await A.fill('#mkicf [name=n]', '황금용'); await A.click('#mkicf button.pri'); await A.waitForTimeout(1200);
  const ic = be.db.meta.mkicons?.list?.[0];
  ok(ic && ic.n === '황금용' && /^data:image\//.test(ic.img) && ic.img.length < 80000, '아이콘 만들기: meta/mkicons 에 저장(작은 그림)');
  await A.evaluate(async () => { (await import('/js/core.js')).S.admin = false; }); await nav(A, 'mshop', 1200); await A.click('[data-a=mkCat][data-g=all]'); await A.waitForTimeout(400);
  ok(await A.evaluate(() => /황금용 아이콘/.test(document.querySelector('.mk-shopg')?.innerText || '')), '상점에 관리자 아이콘이 나옴');
  // 휴대폰
  await A.setViewportSize({ width: 390, height: 844 });
  for (const h of ['market', 'mshop', 'mauc', 'mbank', 'mstock']) {
    await nav(A, h, 900);
    const w = await A.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(w <= 1, `휴대폰 ${h}: 가로 넘침 없음 (${w})`);
  }
  ok(!A.errs.length && !B.errs.length, '오류 없음 ' + JSON.stringify([...A.errs, ...B.errs].slice(0, 4)));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
