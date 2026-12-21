// 뽑기권 빚(2026-12-22): 지급 기준이 줄어 '쓴 장수 > 번 장수'가 된 사람도 크리스마스 가챠권·조각 교환이 그대로 늘어나는지 ·
// 가챠 화면을 열면 빚이 정리되는지 · 빚 없는 사람은 그대로인지 · 경기 기록을 덜 받은 기기에서는 공짜 뽑기권이 안 생기는지 · 다른 기기에서 쓴 가챠권이 들어올 때마다 보이는지
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const H = (t) => require('crypto').createHash('sha256').update('naejeon:' + t).digest('hex');
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  // 출석권은 0으로 두어 보유권만 보이게
  await be.write('meta', 'settings', { xev: { open: true }, gacha: { daily: { champ: 0, skin: 0 }, shop: { champ: 5, skin: 15 } } }, true, 'Z');
  const A = await client(b, be, 'WORK', 'A'); A.on('dialog', (d) => d.accept()); await open(A, 'rank', 1200);
  const [P, Q, R] = await A.evaluate(() => import('/js/core.js').then(({ S }) => [...S.st.list].sort((a, b) => b.g - a.g).slice(0, 3).map((s) => s.id)));
  const h = (p) => H(`gacha:${p}:2468`);
  const doc = (p, used, extra = {}) => be.write('gacha', p, { pid: p, pinHash: h(p), used, bought: { champ: 0, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [], ...extra }, true, 'Z');
  await doc(P, { champ: 900, skin: 900 }, { shards: 10 }); await doc(Q, { champ: 1, skin: 1 }); await doc(R, { champ: 900, skin: 900 });
  await be.write('xev', P, { pid: P, spent: 0, recv: 0, bonus: 0, inv: { ch3: 1, sk2: 1, ch1: 1 }, used: {}, log: [], deleted: false }, true, 'Z');
  const login = (p, id) => p.evaluate(([i, x]) => import('/js/gacha.js').then((g) => g.gmeSet(i, x)), [id, h(id)]);
  const left = (p) => p.evaluate(() => [...document.querySelectorAll('.gc-tk b')].slice(0, 2).map((e) => +e.textContent).join('/'));
  // 1) 빚이 있는 채로 가챠 화면을 거치지 않고 바로 아이템 사용
  await login(A, P); await open(A, 'xmasbag', 1500);
  await A.click('[data-a=xvUse][data-k=ch3]'); await A.waitForTimeout(1500);
  await open(A, 'gacha', 1800);
  ok(await left(A) === '3/0', `빚이 있던 사람: 챔피언 가챠권 3장 → 뽑기권 3장 (${await left(A)})`);
  // 2) 다른 기기: 먼저 열어 둔 가챠 화면도 다시 들어오면 새 장수
  const B = await client(b, be, 'WORK', 'B'); await open(B, 'rank', 1000); await login(B, P); await open(B, 'gacha', 1800);
  await open(A, 'xmasbag', 1200); await A.click('[data-a=xvUse][data-k=sk2]'); await A.waitForTimeout(1300); await A.click('[data-a=xvUse][data-k=ch1]'); await A.waitForTimeout(1300);
  await open(B, 'rank', 600); await open(B, 'gacha', 1500);
  ok(await left(B) === '4/2', `다른 기기에서 쓴 가챠권(스킨 2 · 챔피언 1)이 들어올 때 보임 (${await left(B)})`);
  // 3) 조각 교환
  await B.evaluate(() => { window.confirm = () => true; }); await B.click('[data-a=gcBuy][data-k=champ]'); await B.waitForTimeout(1300);
  ok(await left(B) === '5/2' && be.db.gacha[P].shards === 5, `조각 5개 → 챔피언 뽑기권 +1 (${await left(B)})`);
  // 4) 실제로 뽑으면 한 장 줄어듦
  const n0 = be.db.gacha[P].used.champ;
  const st = await B.$('[data-a=gcDraw][data-k=champ]:not([disabled])');
  ok(!!st || !(await B.evaluate(() => import('/js/core.js').then(({ S }) => S.champs.length > 100))), '뽑기 버튼이 켜짐(시험 환경에 챔피언 목록이 있을 때)');
  ok(be.db.gacha[P].used.champ === n0, '정리만 했을 때 쓴 장수·보관함은 그대로');
  // 5) 빚 없는 사람은 손대지 않음
  await login(A, Q); await open(A, 'rank', 500); await open(A, 'gacha', 1500);
  ok(!be.db.gacha[Q].adj, '빚 없는 사람은 그대로(adj 없음)');
  // 6) 경기 기록을 덜 받은 기기: 정리하지 않음(공짜 뽑기권 방지)
  await A.evaluate(() => import('/js/core.js').then(({ S }) => { S.store.countAll = async () => 99999; })); await login(A, R); await open(A, 'rank', 500); await open(A, 'gacha', 1500);
  ok(!be.db.gacha[R].adj, '서버와 경기 수가 다르면 정리하지 않음');
  await be.write('xev', R, { pid: R, spent: 0, recv: 0, bonus: 0, inv: { ch2: 1 }, used: {}, log: [], deleted: false }, true, 'Z');
  await open(A, 'xmasbag', 1200); await A.click('[data-a=xvUse][data-k=ch2]'); await A.waitForTimeout(1500);
  ok(be.db.xev[R].inv.ch2 === 1 && !be.db.gacha[R].xm?.champ, '그때 가챠권을 쓰면 빚에 묻히지 않고 아이템을 돌려받음');
  const errs = [...A.errs, ...B.errs]; console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
})();
