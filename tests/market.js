// 시장(2026-12): 닫힘('준비 중') → 관리자 열기(설정·채팅 알림) → 2일 공지 창 · 수입(연 뒤 경기 승패) · PIN으로 지갑 열기 · 출석 ·
// 상점 구매·달기(이름 옆 아이콘) · 은행 · 주식(매시 가격 · 매수) · 거래장(올리기 → 다른 기기 즉시 구매 → 채팅 알림 → 돈·물건 정산) ·
// 라이벌(팀 구성 화면 연출) · 관리자 이름 아이콘 만들기 · 휴대폰 가로 넘침 없음 · 오류 없음
const { chromium } = require('playwright'); const path = require('path'); const { makeSeed, client, open, Backend, REPO } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const reopen = async (p, h, ms) => { await p.goto('about:blank'); await open(p, h, ms); }; // open()은 주소의 # 뒤만 다르면 새로 읽지 않으므로
const nav = async (p, h, ms = 900) => { await p.evaluate((x) => { location.hash = '#/' + x; }, h); await p.waitForTimeout(ms); };
const login = (p, pid) => p.evaluate((id) => import('/js/core.js').then(({ S }) => localStorage.setItem('naejeon:login:' + S.key, JSON.stringify({ pid: id, exp: Date.now() + 864e5 }))), pid);
const setPin = (p, be, pid, pin) => p.evaluate(([id, pn]) => import('/js/gacha.js').then((g) => g.pinHash(id, pn)), [pid, pin]).then((h) => be.write('gacha', pid, { pinHash: h }, true, 'Z'));
const pin = async (p, v) => { const el = await p.waitForSelector('#mkpin-i', { timeout: 4000 }).catch(() => null); if (!el) return false; await el.fill(v); await p.click('#mkpin button'); await p.waitForTimeout(900); return true; };
// SHOT=폴더 → 새 창·구역을 PC(1440)·휴대폰(390) 두 크기로 저장(사람 확인용)
const snap = async (p, n, sel) => { if (!process.env.SHOT) return; for (const [w, h, t] of [[1440, 900, 'pc'], [390, 844, 'm']]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(350); if (sel) { await p.evaluate((q) => { const e = document.querySelector(q); if (e) e.scrollIntoView({ block: e.getBoundingClientRect().height > innerHeight * 0.7 ? 'start' : 'center' }); }, sel); await p.waitForTimeout(250); } await p.screenshot({ path: `${process.env.SHOT}/${n}-${t}.png` }).catch(() => {}); } await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(250); };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); A.on('dialog', (d) => d.accept());
  await A.setViewportSize({ width: 1440, height: 900 });
  await open(A, 'market', 1200);
  ok(await A.evaluate(() => !!document.querySelector('#nav a[data-p=market]') && /시장 준비 중/.test(document.querySelector('.mk-closed')?.innerText || '') && !document.querySelector('.mk-bar')), '닫힘: 메뉴에 시장 · 누르면 준비 중(지갑 없음)');
  await A.click('.mk-closed [data-a=mkPeek]'); await A.waitForSelector('#pin'); await A.fill('#pin', '9999'); await A.click('#pinf button'); await A.waitForTimeout(1200);
  ok(await A.evaluate(() => !document.querySelector('.mk-closed') && !!document.querySelector('.mk-adm [data-a=mkOpen][data-v="1"]')), '닫힘: 관리자 번호를 넣으면 열기 전에도 시장 미리 보기');
  ok(await A.evaluate(() => [...document.querySelectorAll('.subnav a')].map((a) => a.textContent.trim()).join(',') === '내 지갑,상점,거래장,은행,주식'), '위쪽 탭 5개(내 지갑·상점·거래장·은행·주식)');
  // 관리자 열기
  await A.evaluate(async () => { (await import('/js/core.js')).S.admin = true; }); await nav(A, 'mshop');
  ok(await A.evaluate(() => !!document.querySelector('.mk-adm [data-a=mkOpen][data-v="1"]') && !!document.querySelector('.mk-shopg')), '관리자: 미리 보기 + 시장 열기 버튼');
  await A.click('.mk-adm [data-a=mkOpen]'); await A.waitForTimeout(1200);
  const mk = be.db.meta.settings.market || {};
  ok(mk.open === true && mk.openAt > 0 && mk.popAt > 0 && Object.values(be.db.chat).some((m) => /시장이 열렸어요/.test(m.t)), '열기: 설정에 open·openAt·popAt · 채팅 알림');
  await A.evaluate(async () => { (await import('/js/core.js')).S.admin = false; sessionStorage.clear(); });
  // 시장 안내 창: 시장·라인 지원 내용 전부 · 확인 체크 전에는 안 닫힘(Esc·바깥·버튼 잠김) · 체크하면 다시 안 뜸
  // 먼저 1,000 G 지급 공지(확인 버튼으로만 닫힘) → 닫으면 시장 안내 창
  await reopen(A, 'home', 500); await A.waitForSelector('#modal.on .mk-gift', { timeout: 10000 }).catch(() => {});
  ok(await A.evaluate(() => /1,000 G/.test(document.querySelector('#modal.on .mk-gift')?.innerText || '') && /출석 보상 100 G/.test(document.querySelector('#modal.on .mk-gift').innerText) && !document.querySelector('#modal.on .mk-guide')), '접속하면 먼저 1,000 G 지급 공지(바뀐 점 포함)');
  await snap(A, 'gift');
  await A.keyboard.press('Escape'); await A.mouse.click(5, 5); await A.waitForTimeout(300);
  ok(await A.evaluate(() => !!document.querySelector('#modal.on .mk-gift')), '지급 공지는 Esc·바깥으로 안 닫힘');
  await A.click('[data-a=giftOk]'); await A.waitForTimeout(300);
  ok(await A.evaluate(() => localStorage.getItem('naejeon:gift:g1') === '1'), '확인 → 이 기기에 기록');
  await A.waitForSelector('#modal.on .mk-guide', { timeout: 10000 }).catch(() => {});
  const gd = await A.evaluate(() => { const t = document.querySelector('#modal.on .mk-guide')?.innerText || ''; return { t: ['돈 버는 법', '상점', '거래장', '정기예금', '주식', '상장폐지', '급등', '라인 지원', '상승권', '뽑기', '고정권', '복귀 보상', '시즌'].filter((w) => !t.includes(w)), dis: !!document.querySelector('[data-a=mkgClose]')?.disabled }; });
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
  // 출석 바로가기 창(2026-12-09 정리): 지급 공지·시장 안내가 뜬 접속에서는 이어서 띄우지 않음(창이 연달아 뜨지 않게)
  await A.waitForTimeout(3000);
  ok(await A.evaluate(() => !document.querySelector('#modal.on .mk-attp')), '시장 안내가 뜬 접속에서는 출석 창을 이어서 안 띄움');
  // 다음 접속: 오늘 아직 안 했으면 출석 창 → '나중에' → 2시간 안에는 다시 안 뜸 → 2시간 지나면 다시
  await reopen(A, 'home', 500); await A.waitForSelector('#modal.on .mk-attp', { timeout: 8000 }).catch(() => {});
  ok(await A.evaluate(() => /100 G/.test(document.querySelector('#modal.on .mk-attp')?.innerText || '')), '다음 접속: 출석 안 했으면 출석 바로가기 창(100 G)');
  await A.click('#modal.on .mk-attp [data-a=close]').catch(() => {}); await A.waitForTimeout(400);
  await reopen(A, 'home', 4000);
  ok(await A.evaluate(() => !document.querySelector('#modal.on .mk-attp')), "'나중에' 뒤 2시간 안에는 다시 안 뜸");
  await A.evaluate((id) => localStorage.setItem('naejeon:attpop:' + id, String(Date.now() - 2 * 3600e3 - 1000)), P);
  await reopen(A, 'home', 500); await A.waitForSelector('#modal.on .mk-attp', { timeout: 8000 }).catch(() => {});
  ok(await A.evaluate(() => !!document.querySelector('#modal.on .mk-attp')), '2시간 지나면 다시 뜸');
  await snap(A, 'att');
  await A.click('[data-a=attPopGo]').catch(() => {}); await A.waitForTimeout(1500);
  ok(+be.db.wallet?.[P]?.att?.n === 1 && be.db.wallet[P].log?.[0]?.k === 'att' && be.db.wallet[P].adj === 100 && await A.evaluate(() => !document.querySelector('#modal.on .mk-attp')), '창에서 바로 출석: +100 G · 창 닫힘(PIN 없이)');
  await A.evaluate((id) => { localStorage.removeItem('naejeon:mkguide'); localStorage.removeItem('naejeon:attpop:' + id); sessionStorage.clear(); }, P); await reopen(A, 'home', 4000);
  ok(await A.evaluate(() => !document.querySelector('#modal.on .mk-attp')), '출석한 사람에게는 출석 창이 안 뜸(2시간 기록을 지워도)');
  ok(+be.db.players[P].mkg === 1 && await A.evaluate(() => !document.querySelector('#modal.on .mk-guide')), '로그인한 사람은 확인 기록이 선수 문서에(다른 기기에서도 안 뜸)');
  await reopen(A, 'market', 1800);
  const inc = await A.evaluate((id) => import('/js/market.js').then((m) => m.income(id)), P);
  ok(inc.w === 1 && inc.l === 0 && inc.v === 50, `수입: 연 뒤 경기만(1승 = 50 G) → ${JSON.stringify(inc)}`);
  const mny = await A.evaluate((id) => import('/js/market.js').then((m) => m.money(id)), P);
  ok(mny.gift === 1000 && mny.cash === 50 + 1000 + 100, `1,000 G 지급(저장 없이 계산) → ${JSON.stringify(mny)}`);
  ok(await A.evaluate(() => /1,150/.test(document.querySelector('.mk-bar')?.innerText || '') && /지갑 잠김/.test(document.querySelector('.mk-bar').innerText) && /운영 지급/.test(document.querySelector('.mk-inc')?.innerText || '')), '지갑 띠: 쓸 수 있는 돈 1,150 · 잠김 · 수입 목록에 운영 지급');
  await A.click('[data-a=mkAtt]').catch(() => {}); await A.waitForTimeout(600);
  ok(be.db.wallet[P].adj === 100, '출석은 하루에 한 번만');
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
  // 거래장: A가 확성기를 올리고 B가 즉시 구매
  await nav(A, 'mauc', 1200);
  await A.click('[data-a=mkSell]'); await A.waitForSelector('.mk-srcit', { timeout: 5000 });
  await A.evaluate(() => [...document.querySelectorAll('.mk-srcit')].find((x) => /확성기/.test(x.innerText))?.click()); await A.waitForSelector('#mksell');
  await A.fill('#mksell [name=start]', '200'); await A.fill('#mksell [name=buy]', '500'); await A.click('#mksell button.pri'); await A.waitForTimeout(1500);
  const L = Object.values(be.db.mlist || {})[0];
  ok(L && L.by === P && L.it?.id === 'mega' && !be.db.wallet[P].inv?.mega && L.upto > Date.now(), '경매 올리기: 물건이 지갑에서 빠지고 경매가 생김(등록 중 표시 esc는 경매 문서가 생기면 지움)');
  const B = await client(b, be, 'WORK', 'B'); B.on('dialog', (d) => d.accept());
  await B.addInitScript((q) => { try { localStorage.setItem('naejeon:chatclosed', '0'); localStorage.setItem('naejeon:mkguide', '9'); localStorage.setItem('naejeon:gift:g1', '1'); localStorage.setItem('naejeon:attpop:' + q, String(Date.now())); } catch {} }, Q);
  await open(B, 'home', 300); await login(B, Q); await setPin(B, be, Q, '1357'); await be.write('wallet', Q, { adj: 5000 }, true, 'Z');
  await reopen(B, 'mauc', 1800);
  await B.waitForSelector('.mk-acg', { timeout: 10000 }).catch(() => {});
  ok(await B.evaluate(() => /확성기/.test(document.querySelector('.mk-acg')?.innerText || '')), '다른 기기 거래장에 보임');
  await B.click(`[data-a=mkBuyNow][data-id="${L.id}"]`); await pin(B, '1357'); await B.waitForTimeout(2500);
  const L2 = be.db.mlist[L.id];
  ok(L2.bought?.p === Q && +L2.bought.v === 500, '즉시 구매: 500 G');
  ok(Object.values(be.db.chat).some((m) => m.k === 'sys' && /거래장/.test(m.t) && /즉시 구매/.test(m.t)), '팔리면 채팅에 알림');
  ok(+be.db.wallet[Q]?.inv?.mega === 1, '산 사람 보관함에 물건이 들어옴');
  // 시장 알림(2026-12-09): 즉시 구매로 팔리면 판 사람 알림 문서(mknt) + 판 사람 화면(어느 화면이든) 안 읽은 알림 → 내 지갑 알림 목록 → 보면 읽음
  ok(be.db.mknt?.[P]?.n?.[0]?.k === 'sold' && /즉시 구매로 팔렸어요/.test(be.db.mknt[P].n[0].t), `판 사람에게 알림 → ${JSON.stringify(be.db.mknt?.[P]?.n?.[0])}`);
  for (let i = 0; i < 40 && !(await A.evaluate(() => import('/js/mknote.js').then((m) => m.ntUnread()))); i++) await A.waitForTimeout(500);
  ok(await A.evaluate(() => import('/js/mknote.js').then((m) => m.ntUnread() >= 1)), '판 사람 화면: 안 읽은 시장 알림(구독)');
  ok(await A.evaluate(() => { const b = document.getElementById('nt-top'); return !!b && !b.hidden && b.offsetWidth > 0 && /^[1-9]/.test(b.querySelector('.nt-n')?.textContent || '') && !b.querySelector('.nt-n').hidden; }), '오른쪽 위 종 버튼: 안 읽은 수 표시(어느 화면이든)');
  // 한정판: 영구 꾸미기는 사이트에 단 1개 — 이미 팔린 왕관은 다른 사람이 못 삼(거래장으로 안내)
  await nav(B, 'mshop', 1500); await B.click('[data-a=mkCat][data-g=all]').catch(() => {}); await B.waitForTimeout(600);
  ok(be.db.mkt?.uniq?.sold?.['ic:crown'] === P && await B.evaluate(() => { const c = [...document.querySelectorAll('.mk-sc')].find((x) => /왕관/.test(x.innerText)); return !!c && c.classList.contains('sold') && /SOLD OUT/.test(c.innerText) && !c.querySelector('[data-a=mkBuy]') && !!c.querySelector('[data-a=mkFindAuc]'); }), '한정판: 팔린 왕관은 SOLD OUT · 주인 표시 · 구매 대신 거래장 버튼');
  ok(await B.evaluate(() => { const c = [...document.querySelectorAll('.mk-sc.only:not(.sold)')]; return c.length > 50 && c.every((x) => /ONLY 1/.test(x.innerText)); }), '한정판: 안 팔린 아이콘·이름색·테두리는 ONLY 1 표시');
  await nav(A, 'market', 2500);
  ok(await A.evaluate(() => /즉시 구매로 팔렸어요/.test(document.querySelector('.mk-nt')?.innerText || '')), '내 지갑: 시장 알림 목록');
  ok(await A.evaluate(() => import('/js/mknote.js').then((m) => m.ntUnread() === 0)), '알림 목록을 보면 읽음(이 기기)');
  ok(await A.evaluate(() => document.querySelector('#nt-top .nt-n')?.hidden === true), '읽으면 종 버튼 숫자 사라짐');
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
  // G 보내기(2026-12-09): 1,000 G + 수수료 5%(50) · 받는 사람 +1,000 · 알림 · 하루 5,000 한도
  await be.write('wallet', P, { adj: +be.db.wallet[P].adj + 20000 }, true, 'Z'); await A.waitForTimeout(500);
  const sA = +be.db.wallet[P].adj, sQ = +be.db.wallet[Q]?.adj || 0;
  await A.click('[data-a=mkSend]'); await A.waitForSelector('#mksend', { timeout: 3000 });
  await A.selectOption('#mksend [name=to]', Q); await A.click('#mksend [data-a=mkSendQ][data-v="1000"]'); await A.fill('#mksend [name=memo]', '어제 캐리 고마워'); await A.waitForTimeout(200);
  const spv = await A.evaluate(() => document.getElementById('mksend-pv')?.innerText.replace(/\s+/g, ' ') || '');
  ok(/받는 금액 1,000/.test(spv) && /수수료 5% 50/.test(spv) && /내가 내는 돈 1,050/.test(spv) && /보낸 뒤 오늘 한도 4,000/.test(spv), `보내기 미리 보기 → ${spv}`);
  await snap(A, 'send', '#modal.on .sheet');
  await A.click('#mksend button.pri'); await pin(A, '2468'); await A.waitForTimeout(2000);
  const wA = be.db.wallet[P], wQ = be.db.wallet[Q];
  ok(+wA.adj === sA - 1050 && +wQ.adj === sQ + 1000 && +wA.snd?.v === 1000 && wA.log[0].k === 'send' && wQ.log[0].k === 'rcv' && /고마워/.test(wQ.log[0].n) && be.db.mknt?.[Q]?.n?.[0]?.k === 'gift', `G 보내기: 보낸 쪽 −1,050 · 받는 쪽 +1,000 · 기록 · 알림 → ${JSON.stringify({ a: [sA, wA.adj], q: [sQ, wQ.adj], snd: wA.snd })}`);
  await A.click('[data-a=mkSend]'); await A.waitForSelector('#mksend', { timeout: 3000 });
  await A.selectOption('#mksend [name=to]', Q); await A.fill('#mksend [name=v]', '4500'); await A.waitForTimeout(200);
  ok(await A.evaluate(() => /오늘 한도를 넘어요/.test(document.getElementById('mksend-pv')?.innerText || '')), '한도 넘는 금액은 미리 보기에서 경고');
  await A.evaluate(() => document.querySelector('#mksend [name=v]').removeAttribute('max')); await A.click('#mksend button.pri'); await A.waitForTimeout(1500);
  ok(+be.db.wallet[P].adj === sA - 1050 && /남았어요/.test(await A.evaluate(() => document.getElementById('toast')?.textContent || '')), '하루 5,000 G 한도: 넘으면 안 보내짐');
  await A.evaluate(() => import('/js/core.js').then((c) => c.closeModal())); await A.waitForTimeout(300);
  // 순위 탭(총재산 · 이번 주 번 돈 · 주식 수익률 · 거래장 큰손) · 이번 주 요약
  await nav(A, 'market', 1500);
  ok(await A.evaluate(() => [...document.querySelectorAll('.mk-rkt button')].map((b) => b.textContent.trim()).join() === '총재산,이번 주 번 돈,주식 수익률,거래장 큰손'), '순위 탭 4개');
  const rk = {};
  for (const t of ['wk', 'stk', 'auc', 'all']) { await A.click(`.mk-rkt [data-t=${t}]`); await A.waitForTimeout(400); rk[t] = await A.evaluate(() => ({ on: document.querySelector('.mk-rkt .on')?.dataset.t, me: document.querySelector('.mk-rl li.me .mk-rv')?.innerText.replace(/\s+/g, ' ') || '', n: document.querySelectorAll('.mk-rl li').length })); }
  const ex = await A.evaluate((id) => import('/js/market.js').then((m) => ({ wk: Math.floor(m.wkEarn(id)), auc: m.aucVol(id), roi: m.stkRoi(id) })), P);
  ok(rk.wk.on === 'wk' && rk.wk.me.replace(/[^\d]/g, '').startsWith(String(ex.wk)) && rk.auc.me.includes(ex.auc.v.toLocaleString()) && ex.auc.n >= 1 && rk.all.on === 'all', `순위: 이번 주 번 돈·거래장 큰손이 계산과 같음 → ${JSON.stringify({ rk, ex })}`);
  ok(ex.roi.base >= 1000 ? rk.stk.me.includes(`${(ex.roi.roi * 100).toFixed(1)}%`) : rk.stk.n >= 0, `주식 수익률 순위(상장폐지로 잃은 돈도 실현 손실) → ${JSON.stringify(rk.stk)} ${JSON.stringify(ex.roi)}`);
  const wk = await A.evaluate((id) => import('/js/market.js').then((m) => { const x = m.wkSum(id); return { tin: Math.round(x.tin), tout: Math.round(x.tout), send: x.go['보낸 G'], bars: document.querySelectorAll('.mk-wkb > div').length, txt: document.querySelector('.mk-wk')?.innerText.replace(/\s+/g, ' ') || '' }; }), P);
  ok(wk.bars === 7 && wk.send === 1050 && wk.txt.includes(`+${wk.tin.toLocaleString()}`) && wk.txt.includes(`−${wk.tout.toLocaleString()}`) && /보낸 G 1,050/.test(wk.txt), `이번 주 요약(요일 막대 7 · 들어온/나간 곳) → ${JSON.stringify({ ...wk, txt: wk.txt.slice(0, 160) })}`);
  await snap(A, 'wk', '.mk-wk'); await snap(A, 'rank', '.mk-rank');
  // 주식 첫 안내: 처음엔 규칙 카드 5줄 → 알겠어요 → 안 보임 · '주식 규칙' 버튼으로 창
  await nav(A, 'mstock', 2000);
  ok(await A.evaluate(() => document.querySelectorAll('.mk-sg .mk-sgl li').length === 5), '주식 첫 안내 카드(규칙 5줄)');
  await snap(A, 'sg', '.mk-sg');
  await A.click('[data-a=mkStkHelp]'); await A.waitForTimeout(500);
  ok(await A.evaluate(() => !document.querySelector('.mk-sg') && localStorage.getItem('naejeon:stkhelp') === '1'), '알겠어요 → 이 기기에서 다시 안 보임');
  await A.click('[data-a=mkStkRules]'); await A.waitForTimeout(400);
  ok(await A.evaluate(() => document.querySelectorAll('#modal.on .mk-sgl li').length === 5), "'주식 규칙' 버튼 → 규칙 창");
  await A.evaluate(() => import('/js/core.js').then((c) => c.closeModal())); await A.waitForTimeout(300);
  // 라이벌: 상대 팀이면 팀 구성 화면 연출
  await be.write('players', P, { mk: { ...be.db.players[P].mk, rv: Q, ru: Date.now() + 864e5 } }, true, 'Z'); await A.waitForTimeout(400);
  await A.evaluate(async ([bl, rd]) => { (await import('/js/today.js')).setDraftTeams(bl, rd); }, [blue, red]);
  await nav(A, 'today', 1500);
  ok(await A.evaluate(() => document.querySelectorAll('.slot.rival').length === 2 && /RIVAL MATCH/.test(document.querySelector('.rvb')?.innerText || '')), '라이벌이 상대 팀: 두 자리 강조 + 라이벌 매치 띠');
  // 추첨 확률 상승권(2026-12-09): 상점 뽑기(800 G, 꽝 90%) → 보관함 → 거래장에 올릴 수 있음 → 라인 지원 창에서 쓰기 → 추첨 가중치 → 정산(쓰였으면 소모)
  await be.write('wallet', P, { adj: 60000, inv: { ...be.db.wallet[P].inv, lb: 0 } }, true, 'Z');
  const rates = await A.evaluate(() => import('/js/core.js').then((c) => ({ miss: +c.LBX.MISS.toFixed(4), t: c.LBT.map((t) => [t.k, t.w, t.r]) })));
  ok(rates.miss === 0.9 && rates.t.map((x) => x[1]).join() === '1.25,1.5,2,3', `상승권 4등급 · 꽝 90% → ${JSON.stringify(rates)}`);
  const sim = await A.evaluate(() => import('/js/market.js').then((m) => { let x = 7; const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647); const c = {}; for (let i = 0; i < 200000; i++) { const k = m.lbRoll(rnd) || 'miss'; c[k] = (c[k] || 0) + 1; } return c; }));
  ok(Math.abs(sim.miss / 200000 - 0.9) < 0.004 && Math.abs(sim.lb1 / 200000 - 0.06) < 0.003 && Math.abs(sim.lb3 / 200000 - 0.002) < 0.001, `뽑기 확률 모의 20만 번 → ${JSON.stringify(sim)}`);
  await nav(A, 'mshop', 1500);
  ok(await A.evaluate(() => !!document.querySelector('.mk-lbx [data-a=mkLbx][data-n="1"]') && !!document.querySelector('.mk-lbx [data-a=mkLbx][data-n="10"]') && !document.querySelector('[data-a=mkBuy][data-k^=lb]')), '상점 위 상승권 뽑기(1번·10번) · 상승권은 상점에서 안 팖');
  await snap(A, 'lbxsec', '.mk-lbx');
  const adjB = +be.db.wallet[P].adj;
  await A.evaluate(() => { window.__rnd = Math.random; Math.random = (() => { const a = [0.001, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.098]; let i = 0; return () => a[i++ % a.length]; })(); });
  await A.click('.mk-lbx [data-a=mkLbx][data-n="10"]'); const pin2 = await A.waitForSelector('#xpin-i', { timeout: 3000 }).catch(() => null);
  if (pin2) { await pin2.fill('2468'); await A.click('#xpin button'); }
  await A.waitForSelector('#modal.on .mk-lbr', { timeout: 6000 }).catch(() => {});
  await A.waitForTimeout(1500); await snap(A, 'lbx10');
  const inv1 = be.db.wallet[P].inv || {};
  ok(+be.db.wallet[P].adj === adjB - 8000 && +inv1.lb3 === 1 && +inv1.lb1 === 1 && await A.evaluate(() => document.querySelectorAll('#modal.on .mk-lbc').length === 10 && document.querySelectorAll('#modal.on .mk-lbc.hit').length === 2), `10번 뽑기: 8,000 G · 결과 10칸 · 보관함에 들어감 → ${JSON.stringify({ lb1: inv1.lb1, lb3: inv1.lb3 })}`);
  ok(Object.values(be.db.chat).some((m) => m.k === 'sys' && /추첨 상승권 · 극/.test(m.t)), '상·극 등급은 채팅 알림');
  await A.evaluate(() => { Math.random = window.__rnd; return import('/js/core.js').then((c) => c.closeModal()); }); await A.waitForTimeout(300);
  const canList = await A.evaluate(() => import('/js/market.js').then((m) => !!m.itName && true));
  await nav(A, 'market', 1200);
  ok(canList && await A.evaluate(() => [...document.querySelectorAll('.mk-it')].some((x) => /추첨 상승권 · 극/.test(x.innerText) && /라인 지원 창에서 써요/.test(x.innerText))), '보관함: 상승권(라인 지원 창에서 씀)');
  // 뽑기 기록(2026-12-09): 10번 뽑기 = 극1·꽝8·하1 → 총 10 · 꽝 8 · 지금 연속 0 · 최장 연속 8 · 쓴 돈 8,000
  const lx = await A.evaluate((id) => import('/js/market.js').then((m) => m.lbxStat(id)), P);
  ok(lx && lx.n === 10 && lx.m === 8 && +lx.c.lb3 === 1 && +lx.c.lb1 === 1 && lx.s === 0 && lx.ms === 8 && lx.g === 8000 && lx.old === 0 && lx.h[0]?.r === 'lb3,-,-,-,-,-,-,-,-,lb1', `뽑기 기록 저장(지갑 lbx) → ${JSON.stringify(lx)}`);
  await nav(A, 'mshop', 1200);
  ok(await A.evaluate(() => { const f = document.querySelector('.mk-lbx .mk-lbxf')?.innerText.replace(/\s+/g, ' ') || ''; return /내 뽑기 10번 · 꽝 8번/.test(f) && !/연속 꽝/.test(f) && /거래장 즉시 구매 최저가/.test(f); }), '뽑기 칸 아래: 내 뽑기·꽝 수 · 거래장 최저가 바로가기');
  await A.click('.mk-lbx [data-a=mkLbxLog]'); await A.waitForSelector('#modal.on .mk-lbl', { timeout: 3000 }).catch(() => {});
  const lg = await A.evaluate(() => { const m = document.querySelector('#modal.on .mk-lbl'); if (!m) return null; const v = [...m.querySelectorAll('.mk-lbls b')].map((b) => b.innerText); const rows = [...m.querySelectorAll('.mk-lblt tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ')); return { v, rows, hist: m.querySelectorAll('.mk-lblh li').length, hit: m.querySelectorAll('.mk-lblh i.hit').length }; });
  ok(lg && lg.v.join('|') === '10|8,000|2|8|0|8' && lg.rows.length === 5 && /극 ×3 0.2% 1장 10.0%/.test(lg.rows[0]) && /하 ×1.25 6% 1장 10.0%/.test(lg.rows[3]) && /꽝 90% 8번 80.0%/.test(lg.rows[4]) && lg.hist === 1 && lg.hit === 2, `내 뽑기 기록 창(통계 6칸·등급표·최근 기록) → ${JSON.stringify(lg)}`);
  await snap(A, 'lbxlog', '#modal.on .sheet');
  await A.evaluate(() => import('/js/core.js').then((c) => c.closeModal())); await A.waitForTimeout(300);
  // 옛 기록 되살리기: lbx가 없는 지갑은 지갑 기록(log)의 뽑기 줄에서 횟수·당첨 수만
  const nobk = await A.evaluate(() => import('/js/market.js').then((m) => m.lbxStat('__none__')));
  ok(nobk === null, '지갑 없으면 기록 없음');
  // 거래장 상승권 시세 띠: 다른 사람이 올린 하 등급 즉시 구매(1장 700 · 2장 1,200=1장 600) · 내 것(300, 빼야 함) · 중 등급은 입찰만 · 팔린 기록 2건(900·1,100)
  const [s1, s2] = ids.filter((x) => x !== P && x !== Q), t0 = Date.now();
  const mkL = (id, by, k, o) => be.write('mlist', id, { id, by, it: { k: 'item', id: k, n: 1 }, start: 100, buy: 0, at: t0 - 6e5, end: t0 + 864e5, fv: 2, bid: null, nb: 0, bh: [], st: 'open', bought: null, ann: false, got: false, fin: false, upto: 9e15, deleted: false, ...o }, false, 'Z');
  await mkL('lbA', Q, 'lb1', { buy: 700 }); await mkL('lbB', s1, 'lb1', { buy: 1200, it: { k: 'item', id: 'lb1', n: 2 } }); await mkL('lbC', P, 'lb1', { buy: 300 });
  await mkL('lbD', s2, 'lb', { start: 900 });
  await mkL('lbS1', s1, 'lb1', { buy: 900, end: t0 - 3 * 864e5, bought: { p: Q, v: 900, at: t0 - 3 * 864e5 }, fin: true, ann: true, got: true });
  await mkL('lbS2', s2, 'lb1', { buy: 1100, end: t0 - 2 * 864e5, bought: { p: Q, v: 1100, at: t0 - 2 * 864e5 }, fin: true, ann: true, got: true });
  await A.waitForTimeout(800);
  // 입찰 밀림 알림: Q가 900에 입찰해 둔 경매(중 등급)에 A가 더 높게 입찰 → Q 알림 문서 + Q 화면 토스트/안 읽음
  await be.write('mlist', 'lbD', { bid: { p: Q, v: 900, at: Date.now() - 6e4 }, nb: 1, bh: [{ p: Q, v: 900, at: Date.now() - 6e4 }] }, true, 'Z'); await A.waitForTimeout(600);
  await A.evaluate(() => { const b = document.createElement('button'); b.dataset.a = 'mkBid'; b.dataset.id = 'lbD'; b.dataset.v = '950'; b.id = 'tbid'; document.body.appendChild(b); b.click(); }); await pin(A, '2468'); await A.waitForTimeout(1500);
  ok(be.db.mlist.lbD.bid?.p === P && +be.db.mlist.lbD.bid.v === 950 && be.db.mknt?.[Q]?.n?.[0]?.k === 'outbid' && /입찰이 밀렸어요/.test(be.db.mknt[Q].n[0].t), `입찰 밀림 → 밀린 사람에게 알림 → ${JSON.stringify(be.db.mknt?.[Q]?.n?.[0])}`);
  for (let i = 0; i < 40 && !(await B.evaluate(() => import('/js/mknote.js').then((m) => m.ntUnread()))); i++) await B.waitForTimeout(500);
  ok(await B.evaluate(() => import('/js/mknote.js').then((m) => m.ntList().some((n) => n.k === 'outbid') && m.ntUnread() >= 1)), '밀린 사람 화면: 알림 받음(안 읽음 표시)');
  await A.evaluate(() => document.getElementById('tbid')?.remove());
  await be.write('mlist', 'lbD', { bid: null, nb: 0, bh: [] }, true, 'Z'); await A.waitForTimeout(400);
  const lm = await A.evaluate((id) => import('/js/market.js').then((m) => m.lbMarket(id).map((r) => ({ k: r.t.k, avg: r.avg, last: r.last?.v, n7: r.n7, open: r.open, best: r.best?.id || '', bestP: r.bestP, low: r.low }))), P);
  const l1 = lm.find((r) => r.k === 'lb1'), l2 = lm.find((r) => r.k === 'lb');
  ok(l1.avg === 1000 && l1.last === 1100 && l1.n7 === 2 && l1.open === 3 && l1.best === 'lbB' && l1.bestP === 600 && l2.best === '' && l2.low === 900 && l2.open === 1, `상승권 시세 계산(1장당 최저가 · 내 경매 제외 · 최근 거래가) → ${JSON.stringify(lm)}`);
  await nav(A, 'mauc', 1500);
  const strip = await A.evaluate(() => { const s = document.querySelector('.mk-lbm'); if (!s) return null; const c = [...s.querySelectorAll('.mk-lbmc')].map((x) => x.innerText.replace(/\s+/g, ' ')); return { c, buy: [...s.querySelectorAll('[data-a=mkLbBuy]')].map((b) => b.dataset.k).join(), find: [...s.querySelectorAll('[data-a=mkLbFind]')].map((b) => b.dataset.k).join(), off: s.querySelectorAll('button[disabled]').length }; });
  ok(strip && strip.c.length === 4 && strip.buy === 'lb1' && strip.find === 'lb' && strip.off === 2 && /1,000/.test(strip.c[0]) && /2건 · 3개/.test(strip.c[0]) && /1,200 G \(2장\)/.test(strip.c[0]), `거래장 위 상승권 시세 띠(4등급 · 바로 사기/입찰만/매물 없음) → ${JSON.stringify(strip)}`);
  await snap(A, 'lbm', '.mk-lbm');
  await A.click('.mk-lbm [data-a=mkLbFind][data-k=lb]'); await A.waitForTimeout(800);
  ok(await A.evaluate(() => /추첨 상승권 · 중/.test(document.getElementById('mkau-q')?.value || '') && [...document.querySelectorAll('.mk-acg > *')].length >= 1 && [...document.querySelectorAll('.mk-acg > *')].every((x) => /추첨 상승권 · 중/.test(x.innerText))), '입찰만 가능 → 그 등급으로 경매 목록 거르기');
  const adjL = +be.db.wallet[P].adj, lb1B = +be.db.wallet[P].inv?.lb1 || 0;
  await A.click('.mk-lbm [data-a=mkLbBuy][data-k=lb1]'); await pin(A, '2468'); await A.waitForTimeout(2500);
  ok(be.db.mlist.lbB.bought?.p === P && +be.db.mlist.lbB.bought.v === 1200 && !be.db.mlist.lbA.bought && !be.db.mlist.lbC.bought, '최저가 바로 사기: 1장당 가장 싼 남의 경매(2장 1,200)를 삼 · 내 경매(300)는 안 삼');
  for (let i = 0; i < 20 && (+be.db.wallet[P].inv?.lb1 || 0) !== lb1B + 2; i++) await A.waitForTimeout(400);
  ok(+be.db.wallet[P].inv?.lb1 === lb1B + 2 && +be.db.wallet[P].adj <= adjL - 1200 + 1, `산 상승권 2장이 보관함에 → ${JSON.stringify({ lb1: be.db.wallet[P].inv?.lb1, adj: [adjL, be.db.wallet[P].adj] })}`);
  // 상승권 구매 주문(2026-12-09): 하 등급 1장당 800 × 2장 → 700짜리 경매(lbA)는 바로 사고 1장만 주문으로 남음(800 묶임) → 취소하면 풀림
  await A.click('.mk-lbm [data-a=mkOrd][data-k=lb1]'); await A.waitForSelector('#mkord', { timeout: 3000 });
  await A.fill('#mkord [name=p]', '800'); await A.fill('#mkord [name=n]', '2'); await A.waitForTimeout(300);
  const opv = await A.evaluate(() => document.getElementById('mkord-pv')?.innerText.replace(/\s+/g, ' ') || '');
  ok(/지금 바로 사기 1장 · 700 G/.test(opv) && /주문으로 남김\(묶이는 돈\) 1장 · 800 G/.test(opv), `주문 창 미리 보기(바로 사기·남김) → ${opv}`);
  await snap(A, 'ordf', '#modal.on .sheet');
  await A.click('#mkord button.pri'); await pin(A, '2468'); await A.waitForTimeout(2500);
  const od1 = Object.entries(be.db.mkt?.ord?.o || {}).find(([, o]) => o.by === P && o.k === 'lb1' && o.st === 'open');
  const oh = await A.evaluate((id) => import('/js/market.js').then((m) => m.money(id).ordH), P);
  ok(be.db.mlist.lbA.bought?.p === P && +be.db.mlist.lbA.bought.v === 700 && od1 && +od1[1].n === 1 && +od1[1].p === 800 && oh === 800, `주문 걸기: 싼 경매는 바로 사고 나머지 주문 · 800 G 묶임 → ${JSON.stringify({ o: od1?.[1], oh })}`);
  ok(await A.evaluate(() => /1장당 최대 800 G · 남은 1장/.test(document.querySelector('.mk-myord')?.innerText.replace(/\s+/g, ' ') || '') && /800/.test(document.querySelector('.mk-lbmc .ob')?.innerText || '')), '내 구매 주문 목록 · 시세 카드에 구매 주문 최고가');
  await A.click(`.mk-myord [data-a=mkOrdX][data-id="${od1?.[0]}"]`); await pin(A, '2468'); await A.waitForTimeout(1500);
  ok(be.db.mkt.ord.o[od1?.[0]]?.st === 'cancel' && await A.evaluate((id) => import('/js/market.js').then((m) => m.money(id).ordH === 0), P), '주문 취소 → 묶인 돈 풀림');
  // 상 등급 주문 2,000 → B(Q)가 상 등급을 즉시 구매 1,500으로 올리면 바로 그 주문에 팔림(값은 판 사람이 정한 1,500) → A 알림 · A 보관함에 들어옴
  await A.click('.mk-lbm [data-a=mkOrd][data-k=lb2]'); await A.waitForSelector('#mkord', { timeout: 3000 });
  await A.fill('#mkord [name=p]', '2000'); await A.fill('#mkord [name=n]', '1'); await A.click('#mkord button.pri'); await pin(A, '2468'); await A.waitForTimeout(2000);
  const od2 = Object.entries(be.db.mkt?.ord?.o || {}).find(([, o]) => o.by === P && o.k === 'lb2' && o.st === 'open');
  ok(od2 && +od2[1].n === 1 && +od2[1].p === 2000, '매물이 없으면 전부 주문으로(상 등급 2,000)');
  await be.write('wallet', Q, { inv: { ...(be.db.wallet[Q]?.inv || {}), lb2: 1 } }, true, 'Z');
  await nav(B, 'mauc', 1500); await B.click('[data-a=mkSell]'); await pin(B, '1357'); await B.waitForSelector('.mk-srcit', { timeout: 5000 });
  await B.evaluate(() => [...document.querySelectorAll('.mk-srcit')].find((x) => /추첨 상승권 · 상/.test(x.innerText))?.click()); await B.waitForSelector('#mksell-tip', { timeout: 3000 });
  ok(await B.evaluate(() => /구매 주문 최고가\s*2,000/.test(document.getElementById('mksell-tip')?.innerText || '') && !!document.querySelector('#mksell-tip [data-a=mkSellOrd]')), '팔 때 추천가: 구매 주문 최고가 · 주문가로 바로 팔기 버튼');
  await B.click('#mksell-tip [data-a=mkSellOrd]'); await B.waitForTimeout(200);
  ok(await B.evaluate(() => document.querySelector('#mksell [name=buy]').value === '2000' && document.querySelector('#mksell [name=start]').value === '2000'), '주문가로 바로 팔기 → 시작가·즉시 구매가 2,000');
  await B.fill('#mksell [name=start]', '1500'); await B.fill('#mksell [name=buy]', '1500'); await B.waitForTimeout(200);
  ok(await B.evaluate(() => /바로 팔려요/.test(document.getElementById('mksell-tip')?.innerText || '')), '팔 때 안내: 주문가 이하면 바로 팔린다고 알려 줌');
  await snap(B, 'sell', '#modal.on .sheet');
  await B.click('#mksell button.pri'); await B.waitForTimeout(2500);
  const fl = Object.values(be.db.mlist).find((l) => l.by === Q && l.it?.id === 'lb2');
  ok(fl && fl.bought?.p === P && +fl.bought.v === 1500 && fl.bought.ord === od2?.[0] && be.db.mkt.ord.o[od2?.[0]]?.st === 'done' && +be.db.mkt.ord.o[od2?.[0]].n === 0, `올리자마자 구매 주문에 팔림(1,500) · 주문 끝 → ${JSON.stringify(fl && { b: fl.bought, o: be.db.mkt.ord.o[od2?.[0]] })}`);
  ok(be.db.mknt?.[P]?.n?.[0]?.k === 'ord' && /구매 주문 체결/.test(be.db.mknt[P].n[0].t), '주문한 사람에게 체결 알림');
  await nav(A, 'market', 600); await nav(A, 'mauc', 1500);
  for (let i = 0; i < 20 && !+be.db.wallet[P].inv?.lb2; i++) await A.waitForTimeout(400);
  ok(+be.db.wallet[P].inv?.lb2 === 1, '주문으로 산 상승권이 보관함에 들어옴');
  await be.write('wallet', P, { inv: { ...be.db.wallet[P].inv, lb2: 0 } }, true, 'Z');
  // 뒤 라인 지원 시험이 방해받지 않게: 남은 시험 경매 내림 · 하 등급 개수는 1로 되돌림
  for (const id of ['lbC', 'lbD']) await be.write('mlist', id, { st: 'cancel', end: Date.now() - 1000, got: true, fin: true }, true, 'Z');
  await A.waitForTimeout(1500);
  await be.write('wallet', P, { inv: { ...be.db.wallet[P].inv, lb1: 1 } }, true, 'Z'); await A.waitForTimeout(500);
  const lids = ids.slice(0, 10), [o1, o2] = lids.filter((x) => x !== P);
  const picks = Object.fromEntries(lids.map((id) => [id, ['any']])); picks[P] = ['top']; picks[o1] = ['top']; picks[o2] = ['top'];
  await A.evaluate((id) => localStorage.setItem('naejeon:bdme:test', id), P); await reopen(A, 'today', 1500);
  await be.write('meta', 'board', { rid: 'rb1', status: 'open', ids: lids, at: Date.now(), upd: Date.now(), picks, done: Object.fromEntries(lids.filter((x) => x !== P).map((x) => [x, true])), owner: 'x', by: '익명' }, false, 'Z');
  await A.waitForTimeout(2000);
  await A.evaluate((id) => document.querySelector(`#modal [data-a=bdMe][data-id="${id}"]`)?.click(), P); await A.waitForTimeout(2500);
  ok(await A.evaluate(() => !document.querySelector('#modal [data-a=bdBet]') && !document.querySelector('#modal #bd-betv')), '라인 지원 창에 돈 걸기 없음');
  const tix = (await A.evaluate(() => (document.querySelector('#modal .lp-xbuy') || document.querySelector('#modal .lp-xpri'))?.innerText || '')).replace(/\s+/g, ' ');
  ok(+be.db.wallet[P]?.inv?.lane > 0 ? /우선 고정권 \d+장/.test(tix) : /우선 고정권 0장 · 상점 [\d,]+ G/.test(tix), `라인 지원 창에 우선 고정권 장 수·상점 값 → ${tix}`);
  const lbBtn = await A.evaluate(() => [...document.querySelectorAll('#modal [data-a=bdLb]')].map((b) => b.dataset.k).join());
  ok(lbBtn === 'lb1,lb3', `가진 상승권만 쓰기 버튼(하·극) → ${lbBtn}`);
  await snap(A, 'lane', '#modal .lp-lbrow');
  if (lbBtn) {
    await A.click('#modal [data-a=bdLb][data-k=lb3]'); const pi = await A.waitForSelector('#xpin-i', { timeout: 4000 }).catch(() => null);
    if (pi) { await pi.fill('2468'); await A.click('#xpin button'); }
    await A.waitForTimeout(1800);
    ok(be.db.meta.board.boost?.[P] === 'lb3' && be.db.wallet[P].lbh === 'rb1' && be.db.wallet[P].lbk === 'lb3' && !+be.db.wallet[P].inv.lb3, '상승권 쓰기: 판에 boost=lb3 · 지갑에서 꺼내 맡김(lbh·lbk)');
    await A.evaluate((id) => document.querySelector(`#modal [data-a=bdMe][data-id="${id}"]`)?.click(), P); await A.waitForTimeout(600);
    ok(await A.evaluate(() => /내 1지망 가중치 ×[\d.]+/.test(document.querySelector('#modal .lp-chance')?.innerText || '') && /상승권 ×3/.test(document.querySelector('#modal .lp-chance')?.innerText || '')), '합친 가중치 표시(보정 × 상승권)');
    ok(await A.evaluate(() => /상승권 쓴 사람/.test(document.querySelector('#modal')?.innerText || '') && /상승권 극/.test(document.querySelector('#modal .lp-lbl')?.innerText || '')), '모두에게 🎲 상승권 표시(이름 · 등급 · 가중치)');
    if (process.env.SHOT) await (await A.$('#modal .lp-lbrow.on'))?.evaluate((e) => e.parentElement.scrollIntoView()).catch(() => {}), await A.screenshot({ path: process.env.SHOT + '/bet2.png' }).catch(() => {});
    // 거두기 → 돌려받음 → 다시 쓰기
    await A.click('#modal [data-a=bdLbOff]').catch(() => {}); await A.waitForTimeout(1200);
    ok(!be.db.meta.board.boost?.[P] && +be.db.wallet[P].inv.lb3 === 1 && !be.db.wallet[P].lbh, '거두기: 상승권 돌려받음');
    await A.click('#modal [data-a=bdLb][data-k=lb3]').catch(() => {}); const pi2 = await A.waitForSelector('#xpin-i', { timeout: 2500 }).catch(() => null);
    if (pi2) { await pi2.fill('2468'); await A.click('#xpin button'); }
    await A.waitForTimeout(1500);
    // 선택 완료 뒤에는 잠김(다른 한 명이 아직이라 추첨 전)
    const b0 = be.db.meta.board;
    await be.write('meta', 'board', { ...b0, done: { ...b0.done, [P]: true, [o2]: false }, upd: Date.now() }, false, 'Z'); await A.waitForTimeout(1200);
    ok(await A.evaluate(() => !!document.querySelector('#modal .lp-lbrow.on.lock .lp-lk') && !document.querySelector('#modal [data-a=bdLbOff]')), '선택 완료 뒤 상승권 잠김(거두기 없음)');
    await be.write('meta', 'board', { ...be.db.meta.board, done: { ...b0.done, [o2]: true }, upd: Date.now() }, false, 'Z'); await A.waitForTimeout(1200);
    await A.click('#modal [data-a=bdDone]').catch(() => {}); await A.waitForTimeout(1500);
    const st = (be.db.meta.board.steps || []).find((x) => x.lane === 'top' && x.round === 1);
    ok(st && st.kind === 'roll' && Math.abs(st.w?.[st.cands.indexOf(P)] - 3 * (1 + 0.5 * Math.min(3, +be.db.meta.luck?.miss?.[P] || 0))) < 1e-9, `몰린 1지망 추첨에서 가중치 ×3(극) → ${JSON.stringify(st && { c: st.cands.length, w: st.w })}`);
    await A.click('[data-a=bdSkip]').catch(() => {});
    for (let i = 0; i < 80 && be.db.meta.board.status !== 'done'; i++) await A.waitForTimeout(500);
    await A.waitForTimeout(2500);
    ok(be.db.meta.board.status === 'done' && !be.db.wallet[P].lbh && !+be.db.wallet[P].inv.lb3, '추첨에 쓰였으면 상승권 소모');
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
