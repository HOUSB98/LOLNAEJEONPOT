// 가챠: 내전을 뛰면 받는 뽑기권으로 챔피언·스킨을 뽑아 내 선수 카드를 꾸민다.
//  · 뽑기권은 저장하지 않고 경기 기록에서 계산한다(오픈 이후 출전 판수 기준). 쓴 개수만 gacha/{선수id}.used 에 쌓는다.
//  · 챔피언 뽑기권: 3판마다 1장 + 희생 보너스(주라인이 아닌 라인으로 3판마다 1장) · 스킨 뽑기권: 5판마다 1장 · 오픈 기념 각 1장
//  · 이미 가진 것이 나오면 조각을 주고, 조각으로 뽑기권을 바꿀 수 있다.
//  · 본인 확인은 선수별 PIN(해시만 저장). 친구끼리 쓰는 잠금 수준이라 개발자 도구로는 우회할 수 있다.
// 선수 카드 적용: players/{id}.champ + skin{champ,num,name,tier}
// 데이터: gacha/{선수id} = { starter(처음 고른 기본 챔피언 id), daily{day,champ,skin}(오늘 쓴 출석권), pinHash, used{champ,skin}, bought{champ,skin}, xm{champ,skin}(크리스마스 가챠권), adj{champ,skin}(지급 기준이 줄어 생긴 빚을 없앤 장수), shards, champs{챔피언id:개수}, skins{스킨id:{n,c,num,name,tier}}, log[] }
//         (구독하지 않는 컬렉션이라 접속자 화면에 퍼지지 않는다. 가챠 화면에서만 한 번씩 읽는다)
import { xnow, glWhy, setLite } from './core.js';
import { loginId, S, page, act, go, esc, refresh, toast, sha, needAdmin, ic, burst, settings, modal, closeModal, mh, pickChamp, sigChamp, canPickChamp, DEFAULT_CHAMP, tileUrl, presetCard, fmtDT, PIN_NOTE } from './core.js';
import { notify } from './hook.js';
import { sysChat } from './social.js';
import { calmDown } from './glkit.js';
import { gcWarm, gcDrop, gcGL, gcOk, GC_HOLD } from './gcgl.js';
// 이 등급 이상 스킨을 뽑으면 사이트 채팅과 디스코드에 알린다
const BRAG = ['legendary', 'ultimate', 'mythic', 'transcendent'];

const START = Date.parse('2026-11-17T12:00:00+09:00'); // 가챠 오픈: 이 시각 이후 경기만 뽑기권으로 친다
// 확률·지급 기준 기본값. 관리 화면 "가챠 설정"에서 바꾸면 meta/settings.gacha 에 저장되고 그 값이 우선한다
export const GACHA_DEF = {
  chMiss: 60, champDup: 1, // 챔피언 뽑기 꽝(%), 챔피언 중복 조각
  every: { champ: 3, skin: 5 }, sac: 3, welcome: { champ: 1, skin: 1 }, shop: { champ: 5, skin: 15 },
  daily: { champ: 1, skin: 1 }, // 출석 뽑기권: 매일(한국 시간 자정) 새로 생기고, 그날 안 쓰면 사라진다(쌓이지 않음)
  p: { common: 19, epic: 7.5, legendary: 2.8, ultimate: 0.5, mythic: 0.15, transcendent: 0.05 }, // 스킨 등급 확률(%), 꽝 = 100 - 합계
  shard: { common: 2, epic: 4, legendary: 8, ultimate: 15, mythic: 25, transcendent: 40 }, // 스킨 중복 조각
};
export const gcfg = () => { const g = settings().gacha || {}, D = GACHA_DEF; return { ...D, ...g, every: { ...D.every, ...g.every }, welcome: { ...D.welcome, ...g.welcome }, daily: { ...D.daily, ...g.daily }, shop: { ...D.shop, ...g.shop }, p: { ...D.p, ...g.p }, shard: { ...D.shard, ...g.shard } }; };
// 스킨 등급(가격 기준): 이름·색·가격 표시는 고정, 확률과 조각은 설정에서 온다
const TIER_META = [
  { k: 'miss', name: '꽝', c: '#7d8799', price: '' },
  { k: 'common', name: '일반', c: '#a9c2db', price: '520~975 RP' },
  { k: 'epic', name: '에픽', c: '#a78bff', price: '1350 RP' },
  { k: 'legendary', name: '전설', c: '#ffb347', price: '1820 RP' },
  { k: 'ultimate', name: '궁극', c: '#ff5d8f', price: '3250 RP' },
  { k: 'mythic', name: '신화', c: '#ff4fd8', price: '신화 정수' },
  { k: 'transcendent', name: '초월', c: '#7ff3ff', price: '한정·최고가' },
];
export function tiers() {
  const g = gcfg(), list = TIER_META.map((t) => ({ ...t, p: t.k === 'miss' ? 0 : Math.max(0, +g.p[t.k] || 0), shard: t.k === 'miss' ? 0 : Math.max(0, +g.shard[t.k] || 0) }));
  list[0].p = Math.max(0, 100 - list.slice(1).reduce((a, t) => a + t.p, 0));
  return list;
}
const TIER = Object.fromEntries(TIER_META.map((t) => [t.k, t])); // 이름·색 찾기용
const RARITY = { kNoRarity: 'common', kRare: 'common', kEpic: 'epic', kLegendary: 'legendary', kUltimate: 'ultimate', kMythic: 'mythic', kTranscendent: 'transcendent', kExalted: 'transcendent' };
const CHAMP_COLOR = '#4fd0e0';

const G = { pid: '', h: '', doc: null, docFor: null, loading: false, seq: 0, at: 0, cat: null, catBusy: false, catTried: '', catNote: '', tab: 'champ', busy: false };
const meKey = () => 'naejeon:gme:' + S.key;
try { const m = JSON.parse(localStorage.getItem(meKey()) || 'null'); if (m) { G.pid = m.pid; G.h = m.h; } } catch {}
const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
export const pinHash = (pid, pin) => sha(`gacha:${pid}:${pin}`);
// 크리스마스 이벤트(js/xevent.js)와 같은 본인 PIN·같은 '이 기기에서 연 선수'를 쓴다
export const gmeGet = () => ({ pid: G.pid, h: G.h });
export function gmeSet(pid, h) { if (G.pid !== pid || G.h !== h) { G.doc = null; G.docFor = null; } G.pid = pid; G.h = h; saveMe(); }
// 본인 확인: 이 기기에서 그 선수로 이미 열었으면(같은 PIN 해시) 묻지 않고, 아니면 PIN을 묻는다. PIN이 없으면 false(먼저 만들라고 안내)
export async function confirmPin(pid, why) {
  const doc = await S.store.get('gacha', pid).catch(() => null);
  if (!doc?.pinHash) { toast('본인 PIN이 아직 없어요. 크리스마스 이벤트 \'내 아이템\' 탭이나 가챠 화면에서 PIN을 먼저 정해 주세요'); return false; }
  if (G.pid === pid && G.h && G.h === doc.pinHash) return true;
  const nm = esc(S.st.P[pid]?.name || S.store.data.players?.[pid]?.name || '?');
  return new Promise((res) => {
    const el = modal(`${mh('본인 확인')}<p class="mut">${esc(why)}<br><b>${nm}</b>님의 PIN(가챠와 같은 PIN)을 넣어 주세요.</p>${PIN_NOTE}<form class="row" id="xpin"><input class="inp grow" id="xpin-i" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="본인 PIN" aria-label="본인 PIN"><button class="btn pri">확인</button></form>`);
    el.querySelector('#xpin-i').focus();
    let done = false; const fin = (v) => { if (!done) { done = true; res(v); } };
    new MutationObserver((_, ob) => { if (!document.getElementById('xpin')) { ob.disconnect(); fin(false); } }).observe(document.getElementById('modal'), { childList: true });
    el.querySelector('#xpin').addEventListener('submit', async (e) => {
      e.preventDefault();
      const h = await pinHash(pid, el.querySelector('#xpin-i').value.trim());
      if (h !== doc.pinHash) return toast('PIN이 맞지 않아요');
      gmeSet(pid, h); fin(true); closeModal();
    });
  });
}
// 크리스마스 이벤트 보관함 xev/{선수}.inv{아이템: 개수} 꺼내기·돌려주기(라인 지원 창의 우선 고정권도 같이 씀). 모자라면 false
export async function xevTake(pid, k, n = 1) {
  let ok = false;
  await S.store.tx('xev', pid, (d) => { const inv = { ...(d?.inv || {}) }; if ((+inv[k] || 0) < n) return null; inv[k] = (+inv[k] || 0) - n; const used = { ...(d.used || {}) }; used[k] = (+used[k] || 0) + n; ok = true; return { ...d, inv, used, log: [{ at: xnow(), k, u: n }, ...(d.log || [])].slice(0, 40) }; });
  return ok;
}
export async function xevGive(pid, k, n = 1, note = '') {
  await S.store.tx('xev', pid, (d) => { const cur = d || { pid, spent: 0, recv: 0, bonus: 0, inv: {}, used: {}, log: [], deleted: false }, inv = { ...(cur.inv || {}) }; inv[k] = (+inv[k] || 0) + n; const used = { ...(cur.used || {}) }; if (note === 'refund') used[k] = Math.max(0, (+used[k] || 0) - n); return { ...cur, inv, used, log: [{ at: xnow(), k, g: n, ...(note ? { why: note } : {}) }, ...(cur.log || [])].slice(0, 40) }; });
}
// 뽑기권 빚 없애기(2026-12-22): 번 장수는 저장하지 않고 경기 기록 × 지금의 지급 기준으로 다시 계산하므로, 지급 기준을 줄이면(또는 경기를 지우면) 이미 쓴 장수가 번 장수보다 많아진다.
// 화면에는 0장으로 보이지만 속으로는 빚이라, 그 뒤에 받은 크리스마스 가챠권·조각 교환·경기 뽑기권이 빚을 메우느라 하나도 늘지 않았다.
// → 모자란 만큼을 gacha/{선수}.adj{champ,skin}에 적어 0장부터 다시 시작하게 한다. 가챠 화면을 열 때와 뽑기권을 더하기 직전에 확인한다
const lackOf = (t) => ({ champ: Math.max(0, t.used.champ - t.earned.champ), skin: Math.max(0, t.used.skin - t.earned.skin) });
const inDebt = (pid, doc) => { if (!doc) return false; const l = lackOf(tickets(pid, doc)); return l.champ > 0 || l.skin > 0; };
function settled(pid, doc) {
  if (!inDebt(pid, doc)) return doc;
  const l = lackOf(tickets(pid, doc)), a = doc.adj || {};
  return { ...doc, adj: { champ: (+a.champ || 0) + l.champ, skin: (+a.skin || 0) + l.skin } };
}
// 경기 기록을 덜 받은 상태에서 계산하면 멀쩡한 사람도 빚으로 보여 공짜 뽑기권이 생긴다 → 서버의 경기 수와 이 기기의 경기 수가 같을 때만
async function sureData() {
  try { return !!S.st && !S.dirty && ['players', 'matches', 'meta'].every((c) => S.store.got(c)) && (await S.store.countAll('matches')) === Object.keys(S.store.data.matches || {}).length; } catch { return false; }
}
// 이벤트 아이템 '챔피언·스킨 가챠권 n장': gacha/{선수}.xm{champ,skin} 에 더한다(뽑기권 계산에 포함). k = champ·skin(뽑기권) 또는 shards(조각 꾸러미)
// 빚이 있는데 기록을 확인하지 못했으면 오류를 내 아이템을 돌려주게 한다(빚에 묻혀 사라지지 않게)
export async function gachaAdd(pid, k, n) {
  const sure = k === 'shards' || await sureData();
  await S.store.tx('gacha', pid, (doc) => {
    let cur = doc || blankDoc(pid);
    if (k === 'shards') return { ...cur, shards: (+cur.shards || 0) + n };
    if (inDebt(pid, cur)) { if (!sure) throw new Error('경기 기록을 아직 다 받지 못했어요. 새로 고친 뒤 다시 써 주세요'); cur = settled(pid, cur); }
    const xm = { champ: 0, skin: 0, ...(cur.xm || {}) }; xm[k] = (+xm[k] || 0) + n; return { ...cur, xm };
  });
  delete TK_CACHE[pid]; if (G.pid === pid) { G.docFor = null; if (S.page === 'gacha') loadDoc(); }
}
const champById = () => Object.fromEntries(S.champs.map((c) => [c.id, c]));
// 쓸 수 있는 챔피언 = 처음 한 번 고른 기본 챔피언(starter) + 뽑기로 얻은 챔피언. 스킨은 그 챔피언을 가지고 있어야 쓸 수 있다
// 기본 챔피언 id: 직접 고른 것, 없으면 처음부터 가진 것(혜나 등 presetCard)
const starterId = (d, pid = G.pid) => d?.starter || presetCard(S.st.P[pid])?.id || '';
const owns = (d, id, pid = G.pid) => !!d && (starterId(d, pid) === id || !!d.champs?.[id]);
const tileOf = (id, num = 0) => `https://ddragon.leagueoflegends.com/cdn/img/champion/tiles/${id === 'Fiddlesticks' ? 'FiddleSticks' : id}_${num}.jpg`;
const artOf = (id, num = 0) => `https://ddragon.leagueoflegends.com/cdn/img/champion/centered/${id === 'Fiddlesticks' ? 'FiddleSticks' : id}_${num}.jpg`;
const blankDoc = (pid) => ({ pid, pinHash: '', used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] });

// ---------- 뽑기권 계산 (경기 기록 기준) ----------
// 오늘 날짜(한국 시간). 출석 뽑기권은 날짜가 바뀌면 새로 생긴다
const kstDay = () => new Date(xnow() + 9 * 3600e3).toISOString().slice(0, 10);
// left = 출석권 + 보유권(경기·오픈 기념·조각 교환). 뽑을 때는 출석권부터 쓴다
function tickets(pid, doc) {
  const st = S.st, s = st.P[pid]; let g = 0, off = 0;
  if (s) st.matches.forEach((m) => { if (m.at < START) return; const side = m.blue.includes(pid) ? 'blue' : m.red.includes(pid) ? 'red' : ''; if (!side) return; g++; if (['top', 'jg', 'mid', 'adc', 'sup'][m[side].indexOf(pid)] !== s.mainLane) off++; });
  const b = doc?.bought || {}, u = doc?.used || {}, c = gcfg(), E = { champ: Math.max(1, +c.every.champ), skin: Math.max(1, +c.every.skin) }, SAC = Math.max(1, +c.sac);
  const earned = { champ: (+c.welcome.champ || 0) + Math.floor(g / E.champ) + Math.floor(off / SAC) + (+b.champ || 0) + (+doc?.xm?.champ || 0) + (+doc?.adj?.champ || 0), skin: (+c.welcome.skin || 0) + Math.floor(g / E.skin) + (+b.skin || 0) + (+doc?.xm?.skin || 0) + (+doc?.adj?.skin || 0) };
  const today = kstDay(), dd = doc?.daily?.day === today ? doc.daily : {};
  const daily = { champ: Math.max(0, (+c.daily.champ || 0) - (+dd.champ || 0)), skin: Math.max(0, (+c.daily.skin || 0) - (+dd.skin || 0)) };
  const stock = { champ: Math.max(0, earned.champ - (+u.champ || 0)), skin: Math.max(0, earned.skin - (+u.skin || 0)) }; // 경기 기록이 지워져도 음수로 보이지 않게
  return { g, off, sac: SAC, earned, used: { champ: +u.champ || 0, skin: +u.skin || 0 }, today, daily, stock, left: { champ: stock.champ + daily.champ, skin: stock.skin + daily.skin }, next: { champ: E.champ - (g % E.champ), skin: E.skin - (g % E.skin), sac: SAC - (off % SAC) } };
}

// 내 페이지용: 뽑기권 수(가챠 문서는 선수마다 한 번 읽고 2분 동안 다시 쓴다. 뽑기·적용 뒤에는 가챠 화면이 새로 읽는다)
const TK_CACHE = {};
export function ticketInfo(pid, onLoad) {
  const c = TK_CACHE[pid];
  if (c && !c.busy && Date.now() - c.at < 120e3) return tickets(pid, c.doc);
  if (!c?.busy) {
    TK_CACHE[pid] = { busy: true, at: 0, doc: c?.doc ?? null };
    S.store.get('gacha', pid).catch(() => null).then((doc) => { TK_CACHE[pid] = { at: Date.now(), doc }; onLoad?.(); });
  }
  return c?.at ? tickets(pid, c.doc) : null;
}

// ---------- 스킨 목록 (가격 등급 포함) ----------
// 커뮤니티 데이터(CommunityDragon)의 스킨 등급을 받아 [스킨id, 챔피언id, 번호, 이름, 등급]으로 줄여 기기에 저장한다(패치마다 갱신).
// 받지 못하면 라이엇 기본 데이터로 목록만 만들고 모두 '일반'으로 계산한다(표에 안내).
async function skinCatalog() {
  if (G.cat || G.catBusy || !S.ver || !S.champs.length || G.catTried === S.ver) return G.cat;
  G.catTried = S.ver; // 실패해도 같은 패치에서는 다시 시도하지 않는다(화면을 다시 그릴 때마다 받지 않게)
  try { const c = JSON.parse(localStorage.getItem('naejeon:skincat')); if (c?.ver === S.ver && c.list?.length && !c.note) { G.cat = c.list; G.catNote = c.note || ''; return G.cat; } } catch {}
  G.catBusy = true;
  const byKey = Object.fromEntries(S.champs.filter((c) => c.key).map((c) => [c.key, c])); let list = [], note = '';
  try {
    const d = await (await fetch('https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/ko_kr/v1/skins.json')).json();
    for (const v of Object.values(d)) {
      if (v.isBase || !v.id) continue;
      const c = byKey[Math.floor(v.id / 1000)]; if (!c) continue;
      list.push([v.id, c.id, v.id % 1000, v.name, RARITY[v.rarity] || 'common']);
    }
  } catch (e) { console.warn('[gacha] 스킨 등급 정보를 받지 못했습니다', e); }
  if (!list.length) {
    try {
      const d = (await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${S.ver}/data/ko_KR/championFull.json`)).json()).data;
      for (const c of Object.values(d)) for (const k of c.skins) if (k.num > 0) list.push([+k.id, c.id, k.num, k.name, 'common']);
      note = '스킨 가격 정보를 받지 못해 모든 스킨을 일반 등급으로 계산 중이에요';
    } catch (e) { console.warn('[gacha] 스킨 목록을 받지 못했습니다', e); }
  }
  G.catBusy = false;
  if (list.length) { G.cat = list; G.catNote = note; if (!note) try { localStorage.setItem('naejeon:skincat', JSON.stringify({ ver: S.ver, list })); } catch {} }
  if (S.page === 'gacha') refresh();
  return G.cat;
}
// 등급별 확률: p = 관리 화면에서 정한 값(그대로 표시), eff = 실제로 그 등급 스킨이 나올 확률.
// 스킨이 하나도 없는 등급이 뽑히면 바로 아래(더 싼) 등급 중 스킨이 있는 등급으로 준다(없으면 꽝).
function skinOdds() {
  const cnt = {}; (G.cat || []).forEach((x) => (cnt[x[4]] = (cnt[x[4]] || 0) + 1));
  const rows = tiers().map((t) => ({ ...t, n: t.k === 'miss' ? 0 : cnt[t.k] || 0, eff: t.p, to: '' }));
  for (let i = rows.length - 1; i > 0; i--) {
    if (rows[i].n) continue;
    let j = i - 1; while (j > 0 && !rows[j].n) j--;
    rows[j].eff += rows[i].eff; rows[i].eff = 0; rows[i].to = rows[j].name;
  }
  return rows;
}

// ---------- 문서 읽기 / 본인 확인 ----------
// 가챠 문서는 구독하지 않고 필요할 때 읽는다. 2026-12-21: 예전엔 기기마다 한 번만 읽어서, 다른 기기(휴대폰)에서 크리스마스 아이템(가챠권·조각)을 쓰면
// 먼저 열어 둔 기기의 가챠 화면에는 새로 고칠 때까지 옛 뽑기권 수가 보였다(0장이면 뽑기 버튼도 꺼짐) → 화면에 들어올 때마다 · 창으로 돌아올 때 다시 읽는다.
// seq: 늦게 도착한 옛 답이 새 답을 덮지 않게(뽑기 직후 다시 읽기와 겹칠 때 등)
async function loadDoc() {
  if (!G.pid) return;
  const pid = G.pid, seq = ++G.seq;
  G.loading = true; delete CNT[pid];
  let d, err;
  try {
    d = (await S.store.get('gacha', pid)) || null;
    if (d?.pinHash && d.pinHash === G.h && inDebt(pid, d) && await sureData()) { // 본인이 연 화면에서만 빚을 정리
      try { await S.store.tx('gacha', pid, (x) => (inDebt(pid, x) ? settled(pid, x) : null)); d = (await S.store.get('gacha', pid)) || d; } catch (e) { console.warn('[가챠] 뽑기권 빚 정리 실패', e); }
    }
  } catch (e) { err = e; }
  if (seq !== G.seq) return; // 그 사이 더 새로 읽기 시작함
  G.loading = false; G.at = Date.now();
  if (pid !== G.pid) return;
  if (err) toast('가챠 정보를 불러오지 못했어요: ' + (err.code || err.message));
  else { G.doc = d; TK_CACHE[pid] = { at: Date.now(), doc: d }; }
  G.docFor = pid;
  if (S.page === 'gacha') refresh();
}
// 창으로 돌아오면(다른 기기에서 아이템을 쓰고 온 경우) 가챠 화면이면 다시 읽음. 뽑는 중에는 건드리지 않고, 4초 안에 읽었으면 넘김
const back = () => { if (S.page === 'gacha' && G.pid && !G.busy && !document.hidden && Date.now() - (G.at || 0) > 4000) loadDoc(); };
addEventListener('focus', back); document.addEventListener('visibilitychange', back);
const unlocked = () => G.pid && G.doc && G.doc.pinHash && G.doc.pinHash === G.h;
function saveMe() { try { localStorage.setItem(meKey(), JSON.stringify({ pid: G.pid, h: G.h })); } catch {} }

// ---------- 화면 ----------
const fmtPct = (v) => (v >= 1 ? v.toFixed(1) : v >= 0.01 ? v.toFixed(2) : v.toFixed(3)).replace(/\.?0+$/, '') + '%';
function oddsHTML() {
  const nc = S.champs.length, rows = skinOdds(), c = gcfg(), CH_MISS = Math.min(100, Math.max(0, +c.chMiss));
  const wide = matchMedia('(min-width: 861px)').matches;
  return `<details class="panel gc-odds" ${wide ? 'open' : ''}><summary class="ph"><b>${ic('scale')}뽑기 확률 공개</b><small class="mut">모든 뽑기는 아래 확률로 무작위 결정됩니다</small><span class="grow"></span><i class="gc-odds-x">펼치기</i></summary>
    <div class="gc-odds-g">
      <div><h4>챔피언 뽑기</h4><table class="tbl gc-tbl"><thead><tr><th class="l">결과</th><th>확률</th><th>대상</th><th>개당</th></tr></thead><tbody>
        <tr class="miss"><td class="l"><i style="--c:${TIER.miss.c}"></i>꽝</td><td class="mono gc-pc" style="--c:${TIER.miss.c};--w:${Math.sqrt(CH_MISS / 100) * 100}%"><u></u>${CH_MISS}%</td><td>-</td><td>-</td></tr>
        <tr><td class="l"><i style="--c:${CHAMP_COLOR}"></i>챔피언 (전원 동일)</td><td class="mono gc-pc" style="--c:${CHAMP_COLOR};--w:${Math.sqrt((100 - CH_MISS) / 100) * 100}%"><u></u>${100 - CH_MISS}%</td><td class="mono">${nc || '…'}종</td><td class="mono">${nc ? fmtPct((100 - CH_MISS) / nc) : '-'}</td></tr>
      </tbody></table><p class="hint">중복이면 조각 ${c.champDup}개</p></div>
      <div><h4>스킨 뽑기 <small class="mut">(가격이 비쌀수록 낮음)</small></h4><table class="tbl gc-tbl"><thead><tr><th class="l">등급</th><th>확률</th><th>스킨 수</th><th>개당</th><th>중복 조각</th></tr></thead><tbody>
        ${rows.map((r) => `<tr class="${r.k}"><td class="l"><i style="--c:${r.c}"></i>${r.name}${r.price ? ` <small class="mut">${r.price}</small>` : ''}</td><td class="mono gc-pc" style="--c:${r.c};--w:${Math.sqrt(Math.max(0, r.p) / 100) * 100}%"><u></u>${fmtPct(r.p)}</td><td class="mono">${r.k === 'miss' ? '-' : G.cat ? r.n : '…'}</td><td class="mono">${r.k === 'miss' || !r.n ? '-' : fmtPct(r.eff / r.n)}</td><td class="mono">${r.shard || '-'}</td></tr>`).join('')}
      </tbody></table>${G.cat && rows.some((r) => r.to && r.p) ? `<p class="hint">스킨이 없는 등급: ${rows.filter((r) => r.to && r.p).map((r) => `${r.name} → ${r.to}`).join(', ')} (그 등급이 뽑히면 아래 등급 스킨이 나와요)</p>` : ''}${G.catNote ? `<p class="hint bad">${esc(G.catNote)}</p>` : G.cat ? '' : '<p class="hint">스킨 목록을 불러오는 중…</p>'}</div>
    </div>
    <p class="hint">뽑기권: 오픈(11/17) 이후 내전 ${c.every.champ}판마다 챔피언 뽑기권 1장, ${c.every.skin}판마다 스킨 뽑기권 1장 · <b>희생 보너스</b> 주라인이 아닌 라인으로 ${c.sac}판마다 챔피언 뽑기권 1장 · 오픈 기념 챔피언 ${c.welcome.champ}장·스킨 ${c.welcome.skin}장 · <b>출석</b> 매일 챔피언 ${c.daily.champ}장·스킨 ${c.daily.skin}장(그날 안 쓰면 사라짐, 먼저 쓰임) · <b>조각</b> 챔피언 뽑기권 ${c.shop.champ}개 / 스킨 뽑기권 ${c.shop.skin}개로 교환</p></details>`;
}
function lockHTML() {
  const list = [...S.st.list].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const has = G.doc?.pinHash, sel = G.pid, wait = sel && G.docFor !== sel;
  const step = sel ? 2 : 1; // 1 선수 고르기 → 2 PIN → 3 뽑기(열고 나면 이 화면은 사라짐)
  const st = (n) => (n < step ? 'done' : n === step ? 'now' : '');
  return `<div class="panel gc-lock gc-lock2">
    <div class="gc-hero" aria-hidden="true"><i class="gc-cap c1"></i><i class="gc-cap c2"></i><i class="gc-cap c3"></i><span class="gc-hero-ic">${ic('lock')}</span></div>
    <div class="gc-lock-in"><b>내 선수로 들어가기</b>
    <p class="mut sm">뽑기권은 본인만 쓸 수 있도록 선수마다 PIN으로 잠가요. 처음이면 PIN을 새로 정하고, 이 기기에서는 다시 묻지 않아요.</p>${PIN_NOTE}
    <ol class="gc-steps2"><li class="${st(1)}"><i>1</i><span>선수 고르기</span></li><li class="${st(2)}"><i>2</i><span>${sel && !wait && !has ? 'PIN 새로 정하기' : 'PIN 입력'}</span></li><li class="${st(3)}"><i>3</i><span>기본 챔피언 · 뽑기</span></li></ol>
    <form id="gcf" class="gc-lock-f"><select class="inp" id="gcp" data-c="gcPick" aria-label="가챠를 열 선수"><option value="">선수 선택</option>${list.map((s) => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
      <input class="inp" id="gcpin" type="password" inputmode="numeric" maxlength="8" placeholder="${sel ? (wait ? '확인 중…' : has ? 'PIN 입력' : '새 PIN 정하기 (4~8자리)') : 'PIN'}" autocomplete="off" ${sel ? '' : 'disabled'}>
      ${sel && !wait && !has ? '<input class="inp" id="gcpin2" type="password" inputmode="numeric" maxlength="8" placeholder="PIN 한 번 더" autocomplete="off">' : ''}
      <button class="btn pri" ${sel && !wait ? '' : 'disabled'}>${sel && !wait && !has ? 'PIN 정하고 시작' : '열기'}</button></form>
    ${sel && has ? '<p class="hint">PIN을 잊었다면 관리자에게 초기화를 부탁하세요. <button class="lnk" data-a="gcReset">관리자: PIN 초기화</button> · <button class="lnk" data-a="gcStReset">관리자: 기본 챔피언 초기화</button></p>' : ''}</div></div>`;
}
function itemTile(src, name, sub, color, on, attrs) {
  return `<button class="gc-it ${on ? 'on' : ''}" style="--c:${color}" ${attrs}><span class="gc-it-art" style="--img:url('${src}')"></span><b>${esc(name)}</b>${sub ? `<small>${sub}</small>` : ''}${on ? '<em>적용 중</em>' : ''}</button>`;
}
// 보관함(챔피언·스킨 탭): 누르면 내 선수 카드에 적용. 가챠 페이지와 선수 카드의 "카드 꾸미기" 창에서 같이 쓴다
function colHTML() {
  const d = G.doc, by = champById(), p = S.st.P[G.pid]?.p || {}, art = p.skin?.art || '', curNum = art ? -1 : p.skin?.champ === p.champ ? +p.skin?.num || 0 : 0; // 특별 그림을 쓰는 중이면 챔피언·스킨 칸은 '적용 중' 아님
  const sid0 = starterId(d), pre = presetCard(S.st.P[G.pid]);
  const champs = Object.entries({ ...(sid0 ? { [sid0]: 0 } : {}), ...(d.champs || {}) }).map(([id, n]) => ({ id, n, c: by[id], st: id === sid0 })).filter((x) => x.c).sort((a, b) => b.st - a.st || a.c.name.localeCompare(b.c.name, 'ko'));
  const skins = [...(pre && +pre.num ? [['preset', { c: pre.id, num: pre.num, name: pre.name, tier: 'preset', n: 1 }]] : []), ...Object.entries(d.skins || {})].map(([sid, x]) => ({ sid, ...x, ok: owns(d, x.c) })).sort((a, b) => b.ok - a.ok || TIER_META.findIndex((q) => q.k === b.tier) - TIER_META.findIndex((q) => q.k === a.tier) || a.name.localeCompare(b.name, 'ko'));
  return `<div class="ph"><b>${ic('star')}내 보관함</b><span class="grow"></span><div class="seg"><button class="${G.tab === 'champ' ? 'on' : ''}" data-a="gcTab" data-t="champ">챔피언 ${champs.length}</button><button class="${G.tab === 'skin' ? 'on' : ''}" data-a="gcTab" data-t="skin">스킨 ${skins.length}</button></div></div>
      <p class="hint">누르면 내 선수 카드에 적용돼요(랭킹·홈 등 모든 화면, 모두에게 보여요). 챔피언은 기본 스킨으로, 스킨은 그 스킨으로 바뀌어요. 스킨은 그 챔피언을 가지고 있어야 쓸 수 있어요.${G.tab === 'skin' && skins.some((x) => !x.ok) ? ' <b>잠긴 스킨은 그 챔피언을 뽑으면 바로 쓸 수 있어요.</b>' : ''}</p>
      <div class="gc-grid">${G.tab === 'champ'
        ? champs.map((x) => itemTile(tileOf(x.id), x.c.name, [x.st ? '기본 챔피언' : '', x.n > 1 ? `×${x.n}` : ''].filter(Boolean).join(' · '), CHAMP_COLOR, p.champ === x.c.name && curNum === 0, `data-a="gcEquip" data-t="champ" data-id="${x.id}"`)).join('') || '<p class="mut sm gc-empty">아직 뽑은 챔피언이 없어요.</p>'
        : skins.map((x) => { const ok = x.ok; return itemTile(tileOf(x.c, x.num), x.name, `${x.tier === 'preset' ? '처음부터 보유' : TIER[x.tier]?.name || ''}${x.n > 1 ? ` · ×${x.n}` : ''}${ok ? '' : ` · ${by[x.c]?.name || ''} 챔피언 필요`}`, TIER[x.tier]?.c || '#aaa', ok && p.champ === by[x.c]?.name && curNum === +x.num, ok ? `data-a="gcEquip" data-t="skin" data-id="${x.sid}"` : 'disabled'); }).join('') || '<p class="mut sm gc-empty">아직 뽑은 스킨이 없어요.</p>'}</div>`;
}
const mainRow = (s) => {
  const main = sigChamp(s), st = champById()[starterId(G.doc)];
  return `<div class="panel gc-main ${st ? '' : 'need'}"><span class="gc-main-art ${st ? '' : 'empty'}" style="--img:url('${main ? tileUrl(main) : ''}')">${st ? '' : '<i>?</i>'}</span><div class="gc-main-tx"><small>MY CHAMPION</small><b>${st ? esc(main || DEFAULT_CHAMP) : '아직 없음'}</b>${st ? '' : `<small class="mut">지금 선수 카드에는 임시로 ${DEFAULT_CHAMP} 그림이 보여요</small>`}${st
    ? `<span class="mut sm">기본 챔피언: <b>${esc(st.name)}</b> · 아래 보관함에서 기본 챔피언과 뽑은 챔피언·스킨 중 골라 카드에 적용해요.</span></div>`
    : `<span class="mut sm"><b class="gc-red">뽑기 전에 먼저 전체 챔피언 중 기본 챔피언 1개를 골라 주세요.</b> (기본 스킨, 한 번 정하면 바꿀 수 없어요) 그 뒤로는 뽑기로 얻은 챔피언·스킨을 더해서 쓸 수 있어요.</span></div><button class="btn gold" data-a="gcMain">${ic('star')}기본 챔피언 고르기</button>`}</div>`;
};
const dailyTag = (t, k) => (+gcfg().daily[k] ? (t.daily[k] ? ` <i class="gc-daily" title="오늘 자정(한국 시간)에 사라져요. 쌓이지 않아요">출석 ${t.daily[k]} · 오늘만</i>` : ' <i class="gc-daily off" title="내일 자정(한국 시간)에 새로 생겨요">오늘 출석권 사용</i>') : '');
function mineHTML() {
  const d = G.doc, s = S.st.P[G.pid], t = tickets(G.pid, d);
  const ready = S.champs.length > 0, c = gcfg(), SHOP = c.shop, starterOk = !!starterId(d);
  return `<div class="gc-who"><span>${ic('user')}<b>${esc(s?.name || '?')}</b> 님의 가챠</span><span class="grow"></span>${G.pid === loginId() ? '' : `<button class="btn ghost xs" data-a="gcLock">${ic('lock')}잠그기</button>`}</div>
    ${canPickChamp(s) ? mainRow(s) : ''}
    <div class="gc-tix">
      <div class="gc-tk ch"><small>CHAMPION TICKET</small><b class="mono">${t.left.champ}</b><span>챔피언 뽑기권${dailyTag(t, 'champ')}</span><em>다음까지 ${t.next.champ}판 · 희생 보너스 ${t.sac - t.next.sac}/${t.sac}</em></div>
      <div class="gc-tk sk"><small>SKIN TICKET</small><b class="mono">${t.left.skin}</b><span>스킨 뽑기권${dailyTag(t, 'skin')}</span><em>다음까지 ${t.next.skin}판</em></div>
      <div class="gc-tk sh"><small>SHARDS</small><b class="mono">${+d.shards || 0}</b><span>조각</span><em><button class="lnk" data-a="gcBuy" data-k="champ" ${(+d.shards || 0) >= SHOP.champ ? '' : 'disabled'}>챔피언권 교환(${SHOP.champ})</button> · <button class="lnk" data-a="gcBuy" data-k="skin" ${(+d.shards || 0) >= SHOP.skin ? '' : 'disabled'}>스킨권 교환(${SHOP.skin})</button></em></div>
    </div>
    ${starterOk ? '' : '<p class="hint gc-first">뽑기는 기본 챔피언을 고른 뒤에 할 수 있어요.</p>'}
    <div class="gc-mach ${starterOk ? 'stick' : ''}">
      <button class="gc-go ch" data-a="gcDraw" data-k="champ" ${t.left.champ > 0 && ready && !G.busy && starterOk ? '' : 'disabled'}><i class="gc-orb"></i><span><b>챔피언 뽑기</b><small>뽑기권 1장 · 꽝 ${c.chMiss}%</small></span></button>
      <button class="gc-go sk" data-a="gcDraw" data-k="skin" ${t.left.skin > 0 && G.cat && !G.busy && starterOk ? '' : 'disabled'}><i class="gc-orb"></i><span><b>스킨 뽑기</b><small>${G.cat ? `뽑기권 1장 · 꽝 ${fmtPct(skinOdds()[0].p)}` : '스킨 목록 불러오는 중…'}</small></span></button>
    </div>
    ${['lite', 'rm'].includes(glWhy()) ? `<p class="hint gc-fx">${glWhy() === 'lite' ? '가벼운 모드' : '기기의 움직임 줄이기 설정'} 때문에 간단한 연출로 나와요. <button class="btn xs" data-a="gcFx">화려한 연출 켜기</button></p>` : ''}
    <div class="panel gc-col">${colHTML()}</div>
    ${d.log?.length ? `<div class="panel"><div class="ph"><b>${ic('scroll')}최근 뽑기</b></div><div class="gc-log">${d.log.slice(0, 12).map((l) => `<span class="gc-lg ${l.t}" style="--c:${l.t === 'champ' ? CHAMP_COLOR : TIER[l.t]?.c || '#888'}"><i></i>${l.k === 'champ' ? '챔피언' : '스킨'} · <b>${l.t === 'miss' ? '꽝' : esc(l.n)}</b>${l.d ? ` <small>중복 +${l.d}조각</small>` : ''}${l.at ? ` <small class="gc-lt">${fmtDT(l.at)}</small>` : ''}</span>`).join('')}</div></div>` : ''}`;
}
page('gacha', {
  css: ['gacha'], // 화면 전용 스타일(css/p-gacha.css)
  render() {
    if (!G.cat && !G.catBusy) setTimeout(skinCatalog, 0);
    if (G.pid && G.docFor !== G.pid && !G.loading) setTimeout(loadDoc, 0); // 이 선수 문서를 아직 한 번도 안 읽었을 때
    return `<div class="h2row"><h1>${ic('gacha')}가챠</h1><span class="tag gold">챔피언·스킨 수집</span></div>
      <p class="hint">내전을 뛰면 뽑기권이 쌓여요. 챔피언·스킨을 뽑아 모으고, 내 PIN으로 열면 선수 카드에 보일 기본 챔피언도 여기서 고를 수 있어요.</p>
      ${unlocked() ? mineHTML() : lockHTML()}
      ${oddsHTML()}`;
  },
  after(entering) { if (entering && gcOk()) setTimeout(() => { if (S.page === 'gacha') gcWarm(); }, 600); if (entering && G.pid && G.docFor === G.pid && !G.busy) loadDoc(); }, // 들어올 때마다 새로 읽음(다른 기기에서 쓴 크리스마스 가챠권·조각 등)
});

addEventListener('hashchange', () => { if (!/^#\/gacha/.test(location.hash)) gcDrop(); }); // 다른 화면에서는 그래픽 메모리를 비워 둔다

// ---------- 동작 ----------
act('gcPick', async (d, el) => { G.pid = el.value; G.doc = null; G.docFor = null; G.h = ''; refresh(); });
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'gcf' && e.target.id !== 'gcdf') return;
  const inDeco = e.target.id === 'gcdf';
  e.preventDefault();
  const pin = (e.target.querySelector('input[type=password]')?.value || '').trim(), pin2 = e.target.querySelector('#gcpin2');
  if (!G.pid) return toast('선수를 먼저 골라 주세요');
  if (!/^\d{4,8}$/.test(pin)) return toast('PIN은 숫자 4~8자리로 해 주세요');
  if (pin2 && pin2.value.trim() !== pin) return toast('두 번 입력한 PIN이 달라요. 다시 확인해 주세요');
  const h = await pinHash(G.pid, pin);
  let res = null;
  try {
    res = await S.store.tx('gacha', G.pid, (doc) => {
      const cur = doc || blankDoc(G.pid);
      if (cur.pinHash) return cur.pinHash === h ? null : null; // 이미 있으면 바꾸지 않고 아래에서 비교만
      return { ...cur, pinHash: h, at: xnow() };
    });
  } catch (err) { return toast('실패: ' + (err.code || err.message)); }
  await loadDoc();
  if (G.doc?.pinHash !== h) return toast(res ? 'PIN 저장에 실패했어요' : 'PIN이 맞지 않아요');
  G.h = h; saveMe(); toast(res ? 'PIN을 정했어요. 이 기기에서는 다시 묻지 않아요' : '열었어요');
  if (inDeco) renderDeco(); else refresh();
});
act('gcLock', () => { G.h = ''; saveMe(); refresh(); });
act('gcStReset', () => needAdmin(async () => {
  if (!G.pid || !confirm(`${S.st.P[G.pid]?.name} 선수의 기본 챔피언을 초기화할까요? (다시 한 번 고를 수 있게 됨)`)) return;
  await S.store.patch('gacha', G.pid, { starter: '' }); await loadDoc(); toast('기본 챔피언을 초기화했어요'); refresh();
}));
act('gcReset', () => needAdmin(async () => {
  if (!G.pid || !confirm(`${S.st.P[G.pid]?.name} 선수의 가챠 PIN을 초기화할까요? (뽑기권·보관함은 그대로)`)) return;
  await S.store.patch('gacha', G.pid, { pinHash: '' }); await loadDoc(); toast('PIN을 초기화했어요. 새 PIN을 정해 주세요');
}));
// 관리 화면 가챠 현황 표에서 선수별 PIN 초기화(가챠·크리스마스 이벤트 공통 PIN). 뽑기권·보관함·이벤트 아이템은 그대로
act('gcResetId', (d) => needAdmin(async () => {
  const r = ADM.rows?.find((x) => x.s.id === d.id); if (!r || !confirm(`${r.s.name} 선수의 본인 PIN을 초기화할까요?\n가챠·크리스마스 이벤트에서 쓰는 PIN이 지워지고, 다음에 들어갈 때 새로 정해요(뽑기권·보관함·아이템은 그대로).`)) return;
  await S.store.patch('gacha', d.id, { pinHash: '' }); r.pin = false; if (G.pid === d.id) { G.h = ''; await loadDoc(); } toast(`${r.s.name} PIN을 초기화했어요`); refresh();
}));
act('gcTab', (d) => { G.tab = d.t; if (document.querySelector('#modal.on .deco-in')) renderDeco(); else refresh(); });

// 조각 → 뽑기권
act('gcBuy', async (d) => {
  if (!unlocked()) return; const k = d.k, cost = Math.max(1, +gcfg().shop[k]);
  if (!confirm(`조각 ${cost}개로 ${k === 'champ' ? '챔피언' : '스킨'} 뽑기권 1장을 받을까요?`)) return;
  try {
    const sure = await sureData();
    await S.store.tx('gacha', G.pid, (d0) => {
      if (!d0 || d0.pinHash !== G.h || (+d0.shards || 0) < cost) return null;
      if (inDebt(G.pid, d0) && !sure) throw new Error('경기 기록을 아직 다 받지 못했어요. 새로 고친 뒤 다시 해 주세요');
      const doc = settled(G.pid, d0);
      return { ...doc, shards: doc.shards - cost, bought: { ...(doc.bought || {}), [k]: (+doc.bought?.[k] || 0) + 1 } };
    });
  } catch (e) { return toast('실패: ' + (e.code || e.message)); }
  await loadDoc(); toast('뽑기권으로 바꿨어요');
});

// 뽑기: 결과를 먼저 정한 뒤(무작위) 거래로 뽑기권을 쓰고 보관함에 넣는다. 그다음 등급에 맞는 연출을 재생한다
act('gcFx', () => { setLite(false); refresh(); gcWarm(); toast('화려한 연출을 켰어요'); });
act('gcDraw', async (d) => {
  if (!unlocked() || G.busy) return;
  const k = d.k, t = tickets(G.pid, G.doc);
  if (!starterId(G.doc)) return toast('먼저 기본 챔피언을 골라 주세요');
  if (t.left[k] <= 0) return toast('뽑기권이 없어요');
  let res;
  if (k === 'champ') {
    if (!S.champs.length) return toast('챔피언 목록을 불러오는 중이에요');
    if (rand() * 100 < +gcfg().chMiss) res = { t: 'miss' };
    else { const c = S.champs[Math.floor(rand() * S.champs.length)]; res = { t: 'champ', id: c.id, n: c.name }; }
  } else {
    if (!G.cat) return toast('스킨 목록을 불러오는 중이에요');
    const rows = skinOdds(); let r = rand() * 100, tier = 'miss';
    for (const row of rows) { if (r < row.eff) { tier = row.k; break; } r -= row.eff; }
    if (tier === 'miss') res = { t: 'miss' };
    else { const pool = G.cat.filter((x) => x[4] === tier), x = pool[Math.floor(rand() * pool.length)]; res = { t: tier, sid: String(x[0]), c: x[1], num: x[2], n: x[3] }; }
  }
  const drawAt = xnow();
  G.busy = true; refresh();
  const warm = gcWarm(); // 저장하는 동안 연출도 같이 준비
  let dup = 0, ok = false;
  try {
    ok = await S.store.tx('gacha', G.pid, (doc) => {
      if (!doc || doc.pinHash !== G.h) return null;
      const tk = tickets(G.pid, doc); if (tk.left[k] <= 0) return null;
      const dd = doc.daily?.day === tk.today ? doc.daily : { day: tk.today, champ: 0, skin: 0 };
      const useDaily = tk.daily[k] > 0;
      const next = { ...doc, used: { ...(doc.used || {}), [k]: (+doc.used?.[k] || 0) + (useDaily ? 0 : 1) }, daily: useDaily ? { ...dd, [k]: (+dd[k] || 0) + 1 } : doc.daily || dd, champs: { ...(doc.champs || {}) }, skins: { ...(doc.skins || {}) }, shards: +doc.shards || 0 };
      dup = 0;
      if (res.t === 'champ') { if (next.champs[res.id] || starterId(next) === res.id) dup = +gcfg().champDup || 0; next.champs[res.id] = (next.champs[res.id] || 0) + 1; }
      else if (res.t !== 'miss') { const had = next.skins[res.sid]; if (had) dup = +gcfg().shard[res.t] || 0; next.skins[res.sid] = { n: (had?.n || 0) + 1, c: res.c, num: res.num, name: res.n, tier: res.t }; }
      next.shards += dup;
      next.log = [{ at: drawAt, k, t: res.t, n: res.n || '', d: dup, ...(res.c ? { c: res.c, num: res.num } : {}) }, ...(doc.log || [])].slice(0, 30);
      return next;
    });
  } catch (e) { G.busy = false; refresh(); return toast('뽑기 실패: ' + (e.code || e.message)); }
  if (!ok) { G.busy = false; await loadDoc(); return toast('뽑기권이 없거나 잠겨 있어요'); }
  const wt = setTimeout(() => toast('캡슐을 준비하고 있어요…'), 700); await Promise.race([warm.then((v) => v || gcWarm()), new Promise((r) => setTimeout(r, 4000))]); clearTimeout(wt); // 준비가 덜 됐으면 기다림(처음 한 번은 1~3초 걸리는 PC가 있어 0.5초로는 예전 연출이 나왔음)
  if (gcOk()) await calmDown(300); // 뽑기 버튼·장수를 다시 그리는 일이 끝난 뒤에 시작
  await play(k, res, dup);
  G.busy = false; await loadDoc();
  if (BRAG.includes(res.t)) { // 자랑: 채팅 공지 + 디스코드(연동 서버가 가챠 기록을 직접 확인하고 보낸다)
    const who = S.st.P[G.pid]?.name || '누군가', tn = TIER[res.t]?.name || '';
    sysChat(`🎉 ${who}님이 가챠에서 [${tn}] ${res.n} 스킨을 뽑았어요!`);
    notify('gacha', `${G.pid}-${drawAt}`);
  }
});

// ---------- 연출 ----------
// 1단계(모두 같음, 2초): 캡슐이 떠올라 흔들리며 빛을 모은다 → 결과를 미리 알 수 없다
// WebGL(2026-12-22, js/gcgl.js): 쓸 수 있는 기기는 캡슐·터짐·빛줄기·불티를 캔버스로, 카드(그림·글자·버튼)는 HTML 그대로. 전설부터는 터지기 전 0.45초 암전.
//   스킨 그림을 다 받은 뒤에(길어도 3초) 카드가 드러난다. 쓸 수 없거나 도중에 끊기면 아래 CSS 연출
// 2단계(등급별): 꽝은 연기와 함께 담담하게, 등급이 높을수록 빛줄기·충격파·흔들림·폭죽이 커진다
const LEVEL = { miss: 0, champ: 2, common: 1, epic: 3, legendary: 4, ultimate: 5, mythic: 6, transcendent: 6 };
// 당첨 카드의 "카드에 적용" 버튼(챔피언, 또는 가진 챔피언의 스킨). 챔피언이 없는 스킨은 안내만
function eqBtn(res) {
  if (!canPickChamp(S.st.P[G.pid])) return '';
  if (res.t === 'champ') return `<button class="btn gold xs gx-eq" data-a="gcEquip" data-t="champ" data-id="${res.id}" data-new="1">카드에 적용</button>`;
  if (res.t === 'miss') return '';
  return owns(G.doc, res.c) ? `<button class="btn gold xs gx-eq" data-a="gcEquip" data-t="skin" data-id="${res.sid}" data-new="1">카드에 적용</button>`
    : `<span class="gx-need">${esc(champById()[res.c]?.name || '')} 챔피언을 뽑으면 쓸 수 있어요</span>`;
}
export function play(k, res, dup) { // export: 시험용
  return new Promise((done) => {
    const lv = LEVEL[res.t] ?? 1, tier = res.t === 'champ' ? { name: '챔피언', c: CHAMP_COLOR } : TIER[res.t];
    const img = res.t === 'champ' ? artOf(res.id) : res.t !== 'miss' ? artOf(res.c, res.num) : '';
    const pre = new Image(), got = img ? new Promise((r) => { pre.onload = () => { (pre.decode?.() || Promise.resolve()).then(r, r); }; pre.onerror = r; pre.src = img; }) : Promise.resolve(); // 연출 중에 미리 받아 그림으로 풀어 둔다
    const el = document.createElement('div');
    el.id = 'gx'; el.className = `gx ${k}`; el.style.setProperty('--c', tier.c);
    el.innerHTML = `<div class="gx-bg"></div><div class="gx-rays"></div><div class="gx-ring"></div><div class="gx-ring r2"></div>
      <div class="gx-cap"><i class="gx-cap-t"></i><i class="gx-cap-b"></i><i class="gx-core"></i></div>
      <div class="gx-card">${res.t === 'miss'
        ? '<div class="gx-miss"><b>꽝</b><span>다음 기회에…</span></div>'
        : `<div class="gx-art" style="--img:url('${img}')"></div><div class="gx-info"><small style="color:${tier.c}">${tier.name}${lv >= 4 ? ' ★'.repeat(lv - 3) : ''}${tier.price ? ` · ${tier.price}` : ''}</small><b>${esc(res.n)}</b>${eqBtn(res)}${dup ? `<em>중복! 조각 +${dup}</em>` : '<em>새로 획득!</em>'}</div>`}</div>
      <div class="gx-banner">${lv >= 6 ? 'MYTHIC' : lv === 5 ? 'ULTIMATE' : lv === 4 ? 'LEGENDARY' : ''}</div>
      <button class="gx-x btn ghost" hidden>확인</button>`;
    document.body.appendChild(el);
    const timers = []; // gl이 있으면 연출 시계로(끊겨도 순서가 어긋나지 않게), 없으면 타이머
    const gl = gcGL(el, { t: res.t, k, lv, onLost: (rest) => { el.classList.remove('gl'); document.body.classList.remove('gx-cover'); rest.forEach(([ms, f]) => timers.push(setTimeout(f, ms))); } }), hold = gl && lv >= 4 ? GC_HOLD * 1000 : 0, open = 2000 + hold; if (gl) el.classList.add('gl');
    requestAnimationFrame(() => el.classList.add('in'));
    const later = (ms, f) => (gl?.on ? gl.at(ms, f) : timers.push(setTimeout(f, ms)));
    const cx = () => innerWidth / 2, cy = () => innerHeight / 2;
    if (gl) {
      later(320, () => document.body.classList.add('gx-cover')); // 다 어두워진 뒤: 뒤 화면·눈·장식은 그리지 않음
      later(2000, () => gl.burst(hold / 1000));
      later(open + (lv ? 380 : 420), () => el.classList.add('show')); // 빛이 카드 모양을 다 덮은 뒤에 진짜 카드를 밑에 둔다
    }
    later(open, () => {
      el.classList.add('open', `lv${lv}`, res.t);
      if (lv === 0) return;
      if (gl?.on) { if (lv >= 4) document.body.classList.add('gx-shake'); later(700, () => document.body.classList.remove('gx-shake')); return; } // 불티는 캔버스가 그림
      burst(cx(), cy(), [0, 40, 50, 90, 140, 200, 260][lv]);
      if (lv >= 4) document.body.classList.add('gx-shake');
      if (lv >= 5) { later(500, () => burst(cx() - 160, cy() - 80, 120)); later(800, () => burst(cx() + 160, cy() - 60, 120)); }
      if (lv >= 6) for (let i = 0; i < 6; i++) later(1100 + i * 280, () => burst(innerWidth * (0.15 + Math.random() * 0.7), innerHeight * (0.15 + Math.random() * 0.4), 110));
      later(700, () => document.body.classList.remove('gx-shake'));
    });
    const close = () => { timers.forEach(clearTimeout); document.body.classList.remove('gx-shake', 'gx-cover'); el.classList.add('out'); setTimeout(() => { gl?.stop(); el.remove(); done(); }, 300); }; // 보관함을 다시 그리는 일은 다 닫힌 뒤에
    const ready = () => { const b = el.querySelector('.gx-x'); b.hidden = false; b.onclick = close; el.onclick = (e) => { if (e.target === el || e.target.classList.contains('gx-bg')) close(); }; };
    if (gl && lv) later(open + 640, () => Promise.race([got, new Promise((r) => setTimeout(r, 3000))]).then(() => { gl.melt(); el.classList.add('melt'); later([0, 700, 750, 850, 950, 1050, 1150][lv], ready); }));
    else later(2000 + [gl ? 900 : 500, 700, 800, 1000, 1400, 1800, 2200][lv], ready);
  });
}

// ---------- 선수 카드: 보유 챔피언·스킨 수 배지 (선수마다 한 번만 읽고, 뽑기·적용 뒤 다시 읽음) ----------
const CNT = {};
const countOf = (d, pid) => { const pre = presetCard(S.st.P[pid]), st = starterId(d, pid); return { ch: new Set([...(st ? [st] : []), ...Object.keys(d?.champs || {})]).size, sk: Object.keys(d?.skins || {}).length + (pre && +pre.num ? 1 : 0) }; };
export function gcBadge(pid) {
  const c = CNT[pid];
  if (!c) { CNT[pid] = { busy: true }; S.store.get('gacha', pid).then((d) => { CNT[pid] = countOf(d, pid); if (S.page === 'players') refresh(); }).catch(() => { CNT[pid] = countOf(null, pid); }); return ''; }
  if (c.busy) return '';
  return `<span class="pc-gc" title="가챠로 모은 챔피언·스킨(기본 챔피언 포함)">${ic('gacha')}보유 챔피언 <b>${c.ch}</b> · 스킨 <b>${c.sk}</b></span>`;
}

// ---------- 기본 챔피언 고르기(가챠 페이지, 본인 PIN으로 연 뒤) ----------
// 전체 챔피언 중 하나를 골라 players/{id}.champ 에 저장한다(기본 일러스트, 스킨은 고르지 않음). 선수 관련 모든 화면에 쓰인다.
act('gcMain', () => {
  if (!unlocked() || starterId(G.doc)) return; const pid = G.pid, s = S.st.P[pid]; if (!canPickChamp(s)) return;
  const by = champById(), used = Object.fromEntries(Object.keys(G.doc?.champs || {}).filter((id) => by[id]).map((id) => [by[id].name, '이미 뽑은 챔피언']));
  pickChamp({ title: `${s.name} · 기본 챔피언 고르기 (한 번만 고를 수 있어요)`, used, noClear: true, note: '고른 챔피언은 기본 스킨으로 내 선수 카드에 쓰여요. 한 번 정하면 바꿀 수 없으니 신중히 골라 주세요.', onPick: async (name) => {
    const c = S.champBy[name]; if (!c || c.base) return;
    if (!confirm(`기본 챔피언을 ${name}(으)로 정할까요? 한 번 정하면 바꿀 수 없어요.`)) return;
    try {
      const ok = await S.store.tx('gacha', pid, (doc) => (doc && doc.pinHash === G.h && !doc.starter ? { ...doc, starter: c.id } : null));
      await loadDoc();
      if (G.doc?.starter !== c.id) return toast(ok === false ? '이미 기본 챔피언을 정했어요' : '저장하지 못했어요');
      await S.store.patch('players', pid, { champ: name, skin: { champ: name, num: 0, name: '', art: '' } });
      toast(`기본 챔피언을 ${name}(으)로 정했어요`);
    } catch (e) { toast('저장 실패: ' + (e.code || e.message)); }
    refresh();
  } });
});

// 보관함에서 적용: players/{id}.champ + skin{champ,num,name}
act('gcEquip', async (d, el) => {
  if (!unlocked()) return; const pid = G.pid; if (!canPickChamp(S.st.P[pid])) return toast('이 선수는 카드 챔피언이 고정이에요');
  if (d.new) await loadDoc();
  const by = champById(); let champ, num = 0, name = '', tier = '';
  if (d.t === 'champ') { const c = by[d.id]; if (!c || !owns(G.doc, d.id)) return; champ = c.name; }
  else if (d.id === 'preset') { const pre = presetCard(S.st.P[pid]); if (!pre) return; champ = pre.champ; num = +pre.num; name = pre.name; }
  else { const x = G.doc.skins?.[d.id], c = x && by[x.c]; if (!c) return; if (!owns(G.doc, x.c)) return toast(`${c.name} 챔피언이 있어야 이 스킨을 쓸 수 있어요`); champ = c.name; num = +x.num; name = x.name; tier = x.tier || ''; }
  try { await S.store.patch('players', pid, { champ, skin: { champ, num, name, tier, art: '' } }); delete CNT[pid]; toast(`내 선수 카드에 ${name || champ}을(를) 적용했어요`); }
  catch (e) { return toast('실패: ' + (e.code || e.message)); }
  if (el?.classList.contains('gx-eq')) { el.disabled = true; el.textContent = '적용됨 ✓'; }
  refresh(); if (document.querySelector('#modal.on .deco-in')) setTimeout(renderDeco, 60); // 통계가 다시 계산된 뒤 창을 새로 그린다
});

// ---------- 선수 카드의 "카드 꾸미기" 창: 본인 PIN 확인 → 기본 챔피언 고르기 + 보관함 ----------
export async function openDeco(pid) {
  const s = S.st.P[pid]; if (!canPickChamp(s)) return;
  if (G.pid !== pid) {
    let me = null; try { me = JSON.parse(localStorage.getItem(meKey()) || 'null'); } catch {}
    G.pid = pid; G.h = me?.pid === pid ? me.h : ''; G.doc = null; G.docFor = null;
  }
  modal(`<div class="deco-in">${mh(`${ic('star')}${esc(s.name)} 카드 꾸미기`)}<p class="mut">불러오는 중…</p></div>`, 'tall deco');
  if (G.docFor !== pid) await loadDoc();
  renderDeco();
}
function renderDeco() {
  const box = document.querySelector('#modal.on .deco-in'); if (!box) return;
  const s = S.st.P[G.pid], head = mh(`${ic('star')}${esc(s?.name || '')} 카드 꾸미기`);
  if (!G.doc?.pinHash) box.innerHTML = `${head}<p>본인만 꾸밀 수 있도록 가챠 페이지에서 먼저 PIN을 정해 주세요. 정한 뒤에는 여기서 바로 꾸밀 수 있어요.</p><button class="btn pri" data-a="decoGo">${ic('gacha')}가챠로 가기</button>`;
  else if (!unlocked()) box.innerHTML = `${head}<p class="mut sm">본인 확인을 위해 가챠 PIN을 입력해 주세요. 이 기기에서는 다시 묻지 않아요.</p>
    <form id="gcdf" class="gc-lock-f"><input class="inp" type="password" inputmode="numeric" maxlength="8" placeholder="PIN 입력" autocomplete="off"><button class="btn pri">확인</button></form>`;
  else box.innerHTML = `${head}${mainRow(s)}<div class="gc-col">${colHTML()}</div><p class="hint">더 뽑으려면 <button class="lnk" data-a="decoGo">가챠 페이지</button>로 가세요.</p>`;
  box.querySelector('input[type=password]')?.focus();
}
act('decoOpen', (d) => openDeco(d.id));
act('decoGo', () => { closeModal(); go('#/gacha'); });

// ---------- 관리 화면: 선수별 가챠 현황 (버튼을 누를 때만 선수 수만큼 읽는다) ----------
const ADM = { rows: null, busy: false };
act('gcAdm', async () => {
  if (ADM.busy) return; ADM.busy = true; refresh();
  const list = [...S.st.list].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const docs = await Promise.all(list.map((s) => S.store.get('gacha', s.id).catch(() => null)));
  const by = champById();
  ADM.rows = list.map((s, i) => { const d = docs[i], t = tickets(s.id, d), n = countOf(d, s.id), st = by[starterId(d, s.id)]; return { s, pin: !!d?.pinHash, st: st?.name || '', pre: !d?.starter && !!st, t, n, shards: +d?.shards || 0 }; });
  ADM.busy = false; refresh();
});
function admStatusHTML() {
  return `<div class="gcs"><div class="row"><h4>선수별 가챠 현황</h4><span class="grow"></span><button type="button" class="btn ghost xs" data-a="gcAdm" ${ADM.busy ? 'disabled' : ''}>${ADM.busy ? '불러오는 중…' : ADM.rows ? '새로고침' : '불러오기'}</button></div>
    ${ADM.rows ? `<div class="tblwrap"><table class="tbl gc-tbl"><thead><tr><th class="l">선수</th><th>PIN</th><th class="l">기본 챔피언</th><th>챔피언권</th><th>스킨권</th><th>조각</th><th>보유 챔피언</th><th>보유 스킨</th></tr></thead><tbody>
      ${ADM.rows.map((r) => `<tr><td class="l">${esc(r.s.name)}</td><td>${r.pin ? `✓ <button type="button" class="lnk" data-a="gcResetId" data-id="${esc(r.s.id)}" title="본인 PIN 초기화(가챠·크리스마스·문파 금고 공통)">초기화</button>` : '<span class="mut">-</span>'}</td><td class="l">${r.st ? esc(r.st) + (r.pre ? ' <small class="mut">(처음부터)</small>' : '') : '<b class="gc-red">아직 안 고름</b>'}</td><td class="mono">${r.t.left.champ}</td><td class="mono">${r.t.left.skin}</td><td class="mono">${r.shards}</td><td class="mono">${r.n.ch}</td><td class="mono">${r.n.sk}</td></tr>`).join('')}
    </tbody></table></div><p class="gcf-d">PIN '초기화'는 가챠·크리스마스 이벤트에서 함께 쓰는 본인 PIN을 지워요(잊었을 때). 뽑기권에는 오늘 출석권이 포함돼요. 기본 챔피언을 안 고른 선수는 뽑기를 할 수 없어요.</p>` : '<p class="gcf-d">누가 기본 챔피언을 골랐는지, 남은 뽑기권·조각·보유 수를 봅니다(누를 때만 불러와요).</p>'}</div>`;
}

// ---------- 관리 화면: 가챠 설정(확률·지급 기준) ----------
// 한 줄 입력: 이름(왼쪽) · 칸 + 단위(오른쪽) · 설명(아래 작게)
const ROW = (t, inp, unit, d = '') => `<label class="gcf-r"><span>${t}</span><span class="gcf-v">${inp}<em>${unit}</em></span>${d ? `<small>${d}</small>` : ''}</label>`;
const NUM = (n, v, step = 'any', w = '') => `<input class="inp mono gcf-n" name="${n}" type="number" min="0" step="${step}" value="${v}" ${w}>`;
export function gachaAdminHTML() {
  const c = gcfg(), T = tiers(), sum = T.slice(1).reduce((a, t) => a + t.p, 0);
  return `<div class="panel gcf"><div class="ph"><b>${ic('gacha')}가챠 설정</b><small class="mut">확률·지급 기준 (저장하면 바로 모두에게 적용)</small></div>
    ${admStatusHTML()}
    <form id="gcff">
      <div class="gcf-g">
        <div class="gcf-col"><section class="gcf-c"><h4>챔피언 뽑기</h4>
          ${ROW('꽝 확률', NUM('chMiss', c.chMiss), '%', `나머지 ${Math.max(0, 100 - c.chMiss)}%를 모든 챔피언이 똑같이 나눔`)}
          ${ROW('중복 조각', NUM('champDup', c.champDup, 1), '개', '이미 가진 챔피언이 또 나오면 받는 조각 · 0이면 안 줌')}</section>
        <section class="gcf-c"><h4>조각 교환</h4>
          ${ROW('챔피언 뽑기권 1장', NUM('shop.champ', c.shop.champ, 1), '조각')}
          ${ROW('스킨 뽑기권 1장', NUM('shop.skin', c.shop.skin, 1), '조각', '모은 조각을 이만큼 내면 가챠 페이지에서 뽑기권으로 바꿔요')}</section></div>
        <section class="gcf-c"><h4>스킨 뽑기 <small class="mut">꽝 = 100 − 등급 합계</small></h4>
          <table class="tbl gc-tbl"><thead><tr><th class="l">등급</th><th>확률 %</th><th>중복 조각</th></tr></thead><tbody>
            <tr><td class="l"><i style="--c:${TIER.miss.c}"></i>꽝</td><td class="mono" id="gcf-miss">${(100 - sum).toFixed(2).replace(/\.?0+$/, '')}</td><td>-</td></tr>
            ${T.slice(1).map((t) => `<tr><td class="l"><i style="--c:${t.c}"></i>${t.name} <small class="mut">${t.price}</small></td><td>${NUM('p.' + t.k, t.p, 'any', `aria-label="${t.name} 확률 %"`)}</td><td>${NUM('shard.' + t.k, t.shard, 1, `aria-label="${t.name} 중복 조각"`)}</td></tr>`).join('')}
          </tbody></table><p class="gcf-d">확률 %: 스킨 뽑기 한 번에 그 등급이 나올 확률(등급 안에서는 모든 스킨이 같은 확률, 합계 100 이하). 중복 조각: 이미 가진 스킨이 또 나오면 받는 조각.</p></section>
        <section class="gcf-c"><h4>뽑기권 지급</h4>
          <h5>내전 판수마다 <small>오픈(11/17) 이후 · 승패 무관</small></h5>
          ${ROW('챔피언 뽑기권', NUM('every.champ', c.every.champ, 1), '판마다')}
          ${ROW('스킨 뽑기권', NUM('every.skin', c.every.skin, 1), '판마다')}
          ${ROW('희생 보너스', NUM('sac', c.sac, 1), '판마다', '주라인이 아닌 라인으로 이만큼 뛰면 챔피언 뽑기권 1장 더')}
          <h5>오픈 기념 <small>모든 선수에게 처음부터</small></h5>
          ${ROW('챔피언 뽑기권', NUM('welcome.champ', c.welcome.champ, 1), '장')}
          ${ROW('스킨 뽑기권', NUM('welcome.skin', c.welcome.skin, 1), '장')}
          <h5>매일 출석 <small>자정에 새로 · 안 쓰면 사라짐 · 0이면 안 줌</small></h5>
          ${ROW('챔피언 뽑기권', NUM('daily.champ', c.daily.champ, 1), '장')}
          ${ROW('스킨 뽑기권', NUM('daily.skin', c.daily.skin, 1), '장')}</section>
      </div>
      <div class="ad-save"><button class="btn pri">가챠 설정 저장</button><button type="button" class="btn ghost" data-a="gcCfgReset">기본값으로</button><small class="mut">관리자 PIN 필요 · 지급 판수를 바꾸면 이미 쌓인 뽑기권 수도 다시 계산돼요(줄여서 모자라게 된 사람은 0장부터 다시)</small></div>
    </form></div>`;
}
document.addEventListener('input', (e) => { // 스킨 등급 확률을 바꾸면 꽝 확률을 바로 보여 준다
  const f = e.target.closest?.('#gcff'); if (!f) return;
  const sum = [...f.querySelectorAll('input[name^="p."]')].reduce((a, i) => a + (+i.value || 0), 0), el = document.getElementById('gcf-miss');
  if (el) { el.textContent = (100 - sum).toFixed(2).replace(/\.?0+$/, ''); el.classList.toggle('bad', sum > 100); }
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'gcff') return;
  e.preventDefault();
  const f = new FormData(e.target), g = { every: {}, welcome: {}, daily: {}, shop: {}, p: {}, shard: {} };
  for (const [k, v] of f.entries()) { const n = Math.max(0, +v || 0), [a, b] = k.split('.'); if (b) g[a][b] = n; else g[a] = n; }
  const sum = Object.values(g.p).reduce((a, x) => a + x, 0);
  if (sum > 100) return toast(`스킨 등급 확률 합계가 ${sum}%예요. 100% 이하로 맞춰 주세요`);
  if (g.chMiss > 100) return toast('챔피언 꽝 확률은 100% 이하로 해 주세요');
  for (const k of ['champ', 'skin']) if (g.every[k] < 1 || g.shop[k] < 1) return toast('지급 판수와 교환 조각은 1 이상이어야 해요');
  if (g.sac < 1) return toast('희생 보너스 판수는 1 이상이어야 해요');
  needAdmin(async () => { await S.store.patch('meta', 'settings', { gacha: g }); toast('가챠 설정을 저장했어요'); refresh(); });
});
act('gcCfgReset', () => needAdmin(async () => { if (!confirm('가챠 설정을 기본값으로 되돌릴까요?')) return; await S.store.patch('meta', 'settings', { gacha: JSON.parse(JSON.stringify(GACHA_DEF)) }); toast('기본값으로 되돌렸어요'); refresh(); }));
