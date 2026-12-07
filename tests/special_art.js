// 특별 카드 그림(core.js SPECIAL_ART, 가챠 보관함 스킨 탭): 정해진 선수(혜나)만 보이고, 누르면 카드 그림이 바뀌며(목록·상세·랭킹 공통),
// 다른 챔피언을 적용하면 해제. 다른 선수 보관함에는 안 보임
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const H = (t) => require('crypto').createHash('sha256').update('naejeon:' + t).digest('hex');
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const live = seed.players.filter((p) => !p.deleted), P = live[0], Q = live[1];
  P.name = '혜나'; P.champ = '가렌'; P.skin = { champ: '가렌', num: 0, name: '', tier: '' };
  const gdoc = (id) => ({ id, pid: id, pinHash: H(`gacha:${id}:2468`), starter: 'Garen', used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, shards: 0, champs: { Yuumi: 1 }, skins: {}, log: [] });
  seed.gacha = [gdoc(P.id), gdoc(Q.id)];
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A');
  await A.addInitScript(() => { if (!localStorage.getItem('naejeon:ck')) localStorage.setItem('naejeon:ck', '1'); }); // 협업 테마 켬(날짜와 상관없이)
  await A.addInitScript(() => localStorage.setItem('naejeon:champs4', JSON.stringify({ ver: '14.1.1', at: Date.now(), list: [{ id: 'Garen', key: 86, name: '가렌', tags: [], img: '' }, { id: 'Yuumi', key: 350, name: '유미', tags: [], img: '' }] })));
  const deco = async (id) => {
    await A.goto(`https://site.test/?k=test#/players/${id}`); await A.waitForSelector('[data-a=decoOpen]', { timeout: 15000 });
    await A.click('[data-a=decoOpen]'); await A.waitForSelector('#gcdf input, #modal.on .gc-col', { timeout: 8000 });
    if (await A.$('#gcdf input')) { await A.fill('#gcdf input', '2468'); await A.click('#gcdf .btn'); await A.waitForSelector('#modal.on .gc-col', { timeout: 8000 }); } // 이 기기에서 한 번 열면 다시 안 물음
    await A.click('#modal.on [data-a=gcTab][data-t=skin]'); await A.waitForTimeout(300);
  };
  const cardImg = () => A.evaluate((id) => { const c = document.querySelector(`a.pcard[href="#/players/${id}"]`); return c ? c.getAttribute('style') : ''; }, P.id);
  // 다른 선수: 우사기 칸 없음
  await deco(Q.id);
  ok(!(await A.$('#modal.on [data-id="sp:usagi"]')), '다른 선수 보관함에는 우사기 없음');
  // 혜나: 우사기 칸 → 적용
  await deco(P.id);
  ok(!!(await A.$('#modal.on [data-id="sp:usagi"]')), '혜나 보관함 스킨 탭에 우사기');
  await A.click('#modal.on [data-id="sp:usagi"]');
  await A.waitForTimeout(800);
  const saved = be.db.players[P.id].skin;
  ok(saved.art === 'usagi' && saved.champ === '가렌', '저장: skin.art=usagi (바탕 챔피언 유지): ' + JSON.stringify(saved));
  ok(!!(await A.$('#modal.on .gc-it.on[data-id="sp:usagi"]')), '보관함에 "적용 중" 표시');
  await A.keyboard.press('Escape'); await A.waitForTimeout(300);
  await open(A, 'players', 1200);
  ok(/card-usagi-t\.webp/.test(await cardImg()), '선수 카드 목록: 우사기 그림');
  // 해제: 챔피언 탭에서 유미 적용
  await deco(P.id);
  await A.click('#modal.on [data-a=gcTab][data-t=champ]'); await A.waitForTimeout(300);
  await A.click('#modal.on [data-a=gcEquip][data-t=champ][data-id=Yuumi]'); await A.waitForTimeout(800);
  ok(!be.db.players[P.id].skin.art && be.db.players[P.id].champ === '유미', '다른 챔피언 적용 → 우사기 해제');
  await A.keyboard.press('Escape'); await A.waitForTimeout(300);
  await open(A, 'players', 1200);
  ok(!/card-usagi/.test(await cardImg()), '선수 카드 목록: 원래 챔피언 그림으로');
  // 협업 테마 켬: html.ck · css/ck.css · 파비콘 img/ck
  const look = await A.evaluate(() => ({ ck: document.documentElement.classList.contains('ck'), css: !!document.querySelector('link[href^="css/ck.css"]'), ico: document.querySelector('link[rel~=icon]').getAttribute('href') }));
  ok(look.ck && look.css && /^img\/ck\//.test(look.ico), '테마 켬: html.ck · ck.css · 파비콘 ' + JSON.stringify(look));
  // 테마 기간이 끝나면(끔): 우사기 칸 없음, 이미 적용한 카드도 원래 챔피언 그림, 테마 파일 안 받음
  await deco(P.id); await A.click('#modal.on [data-id="sp:usagi"]'); await A.waitForTimeout(800);
  ok(be.db.players[P.id].skin.art === 'usagi', '다시 우사기 적용');
  await A.evaluate(() => localStorage.setItem('naejeon:ck', '0'));
  await open(A, 'players', 0); await A.reload(); await A.waitForSelector('a.pcard', { timeout: 15000 }); await A.waitForTimeout(800); // 같은 주소라 새로 읽어 들임
  const off = await A.evaluate(() => ({ ck: document.documentElement.classList.contains('ck'), css: !!document.querySelector('link[href^="css/ck.css"]'), ico: document.querySelector('link[rel~=icon]').getAttribute('href') }));
  ok(!off.ck && !off.css && off.ico === 'img/favicon-32.png', '테마 끔: 클래스·파일·파비콘 원래대로 ' + JSON.stringify(off));
  ok(!/card-usagi/.test(await cardImg()), '테마 끔: 우사기 적용 카드도 원래 챔피언 그림');
  await deco(P.id);
  ok(!(await A.$('#modal.on [data-id="sp:usagi"]')), '테마 끔: 보관함에 우사기 칸 없음');
  ok(!A.errs.length, '페이지 오류 없음 ' + A.errs.join(' | '));
  await b.close();
})();
