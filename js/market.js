// 시장(#/market 내 지갑 · #/mshop 상점 · #/mauc 경매장 · #/mbank 은행 · #/mstock 주식). 관리자가 열기 전에는 '준비 중'(관리자는 미리 보기)
// ── 돈(골드, G) ──────────────────────────────────────────────────────────────────────────────────────────
//  · 보유 현금 = 경기 수입(시장을 처음 연 시각 openAt 이후 경기: 승 WIN · 패 LOSS, 저장 안 함 — 경기 기록에서 계산)
//               + 지갑 증감 wallet/{선수}.adj(출석·구매·은행·주식·관리자 조정, 거래로 바뀜)
//               + 경매장 정산 대기(끝난 경매 중 아직 지갑에 반영하지 않은 판매 대금 + / 낙찰 대금 −)
//  · 쓸 수 있는 돈 = 보유 현금 − 지금 최고가로 입찰 중인 금액(다른 사람이 더 높게 부르면 바로 풀림)
//  · 돈을 쓰는 일(구매·입찰·등록·은행·주식·아이템 사용)은 본인 PIN(가챠와 같은 PIN)으로 지갑을 연 뒤에만. 10분 동안 아무것도 안 하면 다시 잠김
//  · 친구끼리 쓰는 잠금 수준(브라우저가 직접 저장)이라 개발자 도구로는 우회할 수 있다. 관리 > 시장에서 잔액을 고칠 수 있다
// ── 데이터 ─────────────────────────────────────────────────────────────────────────────────────────────
//  wallet/{선수} = { pid, adj, att{d(마지막 출석 날 번호), s(연속), n(누적)}, inv{아이템키:개수}, bank{a(원금+이자), d(정산한 날 번호)},
//                   stk{선수:{q(주), c(산 금액 합)}}, sth{선수: 마지막으로 사고판 시(時) 번호}, done{경매id:날}(정산 반영), rcv{경매id:날}(물건 받음),
//                   esc{경매id:{it,at}}(등록하려고 꺼낸 물건 — 경매 문서가 생기면 지움, 안 생기면 3분 뒤 되돌림), log[최근 40] }
//  mlist/{경매id} = { at, by(판매자), it{k:item|champ|skin|shard, id, n, name, c, num, tier, e, img}, start, buy(0 = 즉시 구매 없음), end,
//                    bid{p,v,at}|null, nb(입찰 수), bh[최근 10], st('open'|'cancel'), bought{p,v,at}|null, ann(채팅 알림 했음), got(물건 전달함),
//                    fin(양쪽 정산·전달 끝), upto(끝난 뒤 7일까지만 구독: 진행 중은 아주 큰 수), deleted:false }
//  가챠 물건(챔피언·스킨·조각)은 gacha/{선수}에서 꺼내고 넣는다(mkEsc·mkRcv 표시로 두 번 넣지 않음)
//  mkt/stock = { h(마지막으로 값을 정한 시 번호), px{선수:값}, hist{선수:[최근 168시간]}, at } — 그 시각 이후 처음 시장을 연 사람이 한 시간씩 정한다(Math.random, 미리 알 수 없음)
//  meta/mkicons = { list[{id, n, img(64px PNG data URL), p, off, at}] } — 관리자가 올린 이름 아이콘(사이트 어디서나 이름 옆에 보여서 meta에 둔다)
//  players/{선수}.mk = { ic(이름 아이콘), nc(이름 색), fr(카드 테두리), t·tu(칭호·끝), rv·ru(라이벌·끝) } — 모두에게 보이는 꾸미기
//  meta/settings.market = { open, at, openAt(처음 연 시각 = 수입 계산 시작), by }
import { loginId, S, page, act, esc, refresh, toast, ic, modal, closeModal, mh, settings, needAdmin, isAdmin, uid, fmtDT, xnow, loadChamps, pickPlayer, gname, burst } from './core.js';
import { pinHash } from './gacha.js';
import { sysChat } from './social.js';

// ---------- 규칙(숫자) ----------
export const MK = {
  WIN: 50, LOSS: 15, ATT: 10, STREAK: 7, STREAK_BONUS: 25, // 승 50 · 패 15 · 출석 10(7일 연속마다 +25) — 2026-12-08 절반으로
  REF: 1500, IDX_MIN: 0.9, IDX_MAX: 1.8, // 시세 지수 = 0.9 + 0.1 × (평균 총재산 ÷ 1,500), 0.9~1.8
  FEE: 0.05, LIST_MAX: 5, DURS: [12, 24, 48], SNIPE: 2 * 60e3, MIN_START: 10, // 경매: 판매 수수료 5% · 동시에 5개 · 마감 2분 안 입찰은 2분 연장
  BANK_R: 0.002, BANK_CAP: 20000, // 은행: 하루 0.2%(복리), 이자는 2만 G까지만
  BASE: 1000, LIM: 0.1, BUY_FEE: 0.005, SELL_FEE: 0.007, STK_CAP: 10000, HIST: 168, // 주식: 시작 1,000 · 한 시간 ±10% 상한·하한(보통 ±1% 안팎) · 수수료 0.5%/0.7% · 산 금액 합 1만 G까지
  UNLOCK: 10 * 60e3,
};
const H_MS = 3600e3, D_MS = 864e5;
const dayNo = (t = xnow()) => Math.floor((t + 9 * H_MS) / D_MS); // 한국 날짜 번호
const hrNo = (t = xnow()) => Math.floor(t / H_MS);
const G = (v) => `<b class="mono">${Math.floor(+v || 0).toLocaleString()}</b><small class="gu">G</small>`;
const gtxt = (v) => `${Math.floor(+v || 0).toLocaleString()} G`;
const nameOf = (pid) => S.st?.P[pid]?.name || S.store.data.players?.[pid]?.name || '?';
const cfg = () => settings().market || {};
export const mkOpen = () => !!cfg().open;
const live = () => mkOpen() && !!+cfg().openAt;
const me = () => loginId();
const W = () => S.store.data.wallet || {};
const wal = (pid) => W()[pid] || null;
const blankW = (pid) => ({ pid, adj: 0, att: {}, inv: {}, bank: { a: 0, d: 0 }, stk: {}, sth: {}, done: {}, rcv: {}, esc: {}, log: [], deleted: false });
const LST = () => Object.values(S.store.data.mlist || {}).filter((l) => l && !l.deleted && l.it);
const logPush = (w, e) => [{ at: Date.now(), ...e }, ...(w.log || [])].slice(0, 40);
const prune = (m, keep = 60) => { const d = dayNo(), o = {}; for (const [k, v] of Object.entries(m || {})) if (d - (+v || 0) <= keep) o[k] = v; return o; };

// ---------- 상점 물건 ----------
const ICONS = [['crown', '👑', '왕관'], ['fire', '🔥', '불꽃'], ['sword', '⚔️', '쌍검'], ['dragon', '🐉', '용'], ['gem', '💎', '보석'], ['moon', '🌙', '초승달'], ['star', '⭐', '별'], ['clover', '🍀', '행운']];
const COLORS = [['gold', '금빛'], ['ice', '서리'], ['blood', '핏빛'], ['jade', '비취'], ['aurora', '오로라']];
const FRAMES = [['ink', '묵향', '먹으로 그린 듯한 검은 테두리와 붓 자국'], ['gold', '황금', '두꺼운 금박 테두리와 은은한 광택'], ['jade', '청룡', '비취빛 테두리와 흐르는 빛'], ['blaze', '적염', '붉은 불꽃이 일렁이는 테두리'], ['frost', '빙결', '서리가 내려앉은 하늘빛 테두리']];
export const SHOP = [
  ...ICONS.map(([k, e, n]) => ({ k: 'ic:' + k, cat: 'icon', n: `${n} 아이콘`, e, p: 3500, d: `이름 옆에 ${e} 가 붙어요(영구 · 언제든 바꿔 달기)` })),
  ...COLORS.map(([k, n]) => ({ k: 'nc:' + k, cat: 'color', n: `이름 색 · ${n}`, e: '🖋️', p: 4500, d: `사이트 곳곳의 내 이름이 ${n} 색으로 보여요(영구 · 바꿔 달기)` })),
  ...FRAMES.map(([k, n, d]) => ({ k: 'fr:' + k, cat: 'frame', n: `카드 테두리 · ${n}`, e: '🖼️', p: 5000, d: `내 선수 카드에 ${d}(영구 · 바꿔 달기)` })),
  { k: 'lane', cat: 'battle', n: '라인 우선 고정권', e: '📌', p: 8000, d: "라인 지원 창의 '📌 우선 고정권'으로 써요. 그 라인에 이미 2명이 고정했어도 추첨 없이 들어가요(1장 소모 · 되돌릴 수 없음)" },
  { k: 'rival', cat: 'battle', n: '라이벌권', e: '⚔️', p: 4000, d: '라이벌 한 명을 14일 동안 지정해요. 상대 팀으로 만나면 팀 구성 화면에 라이벌 매치 연출이 나와요' },
  { k: 'wr', cat: 'battle', n: '승률 초기화권', e: '♻️', p: 6000, d: '내 승률만 0판부터 다시 계산해요(경기 기록·판수·MMR·라인 점수는 그대로)' },
  { k: 'title', cat: 'chat', n: '칭호권', e: '🏷️', p: 4000, d: '원하는 칭호(8자까지)를 30일 동안 선수 카드와 채팅 이름 옆에 달아요' },
  { k: 'mega', cat: 'chat', n: '확성기', e: '📣', p: 1200, d: '채팅에 금빛 확성기 메시지를 한 번 띄워요(60자까지)' },
];
// 상점 분류(앞으로 물건이 늘면 여기에 칸만 추가): [큰 분류, 이름, [[작은 분류(cat), 이름]]]
const TREE = [['name', '이름 꾸미기', [['icon', '기본 아이콘'], ['special', '특별 아이콘'], ['color', '이름 색']]], ['card', '카드 꾸미기', [['frame', '카드 테두리']]], ['battle', '내전 아이템', [['battle', '라인·라이벌·기록']]], ['chat', '채팅·칭호', [['chat', '확성기·칭호']]]];
const CAT_N = Object.fromEntries(TREE.flatMap(([, , subs]) => subs));
const GRP_OF = Object.fromEntries(TREE.flatMap(([g, , subs]) => subs.map(([c]) => [c, g])));
const tierOf = (x) => (x.lux ? 'lux' : x.p >= 7000 ? 'epic' : x.p >= 4500 ? 'rare' : 'com');
const TIER_LB = { lux: 'LUXURY', epic: '영웅', rare: '희귀', com: '일반' };
const customIcons = () => (S.store.data.meta?.mkicons?.list || []).filter((x) => x && x.id && x.img);
const allShop = () => [...SHOP.slice(0, ICONS.length), ...customIcons().map((x) => ({ k: 'ic:c_' + x.id, cat: 'special', n: `${x.n} 아이콘`, img: x.img, p: +x.p || 4000, d: '관리자가 만든 특별 아이콘 · 이름 옆에 붙어요(영구 · 바꿔 달기)', off: !!x.off, custom: true })), ...SHOP.slice(ICONS.length)];
const shopBy = (k) => allShop().find((x) => x.k === k);
const perm = (k) => /^(ic|nc|fr):/.test(k);
const slotOf = (k) => k.slice(0, 2); // ic · nc · fr
const artItem = (x, cls = '') => `<span class="mk-art ${cls}">${x?.img ? `<img src="${esc(x.img)}" alt="" width="40" height="40">` : `<i>${x?.e || '📦'}</i>`}</span>`;

// ---------- 시세 지수(모두의 총재산 평균) ----------
export function idx() {
  const ids = (S.st?.list || []).map((s) => s.id); if (!ids.length) return 1;
  const avg = ids.reduce((a, id) => a + wealth(id).total, 0) / ids.length;
  return Math.min(MK.IDX_MAX, Math.max(MK.IDX_MIN, 0.9 + 0.1 * Math.max(0, avg) / MK.REF));
}
const priceOf = (x, k = idx()) => Math.max(10, Math.round((x.p * k) / 10) * 10);

// ---------- 돈 계산 ----------
let INC = { st: null, at: 0, m: {} };
export function income(pid) {
  const at = +cfg().openAt || 0;
  if (INC.st !== S.st || INC.at !== at) {
    INC = { st: S.st, at, m: {} };
    if (at) for (const m of S.st.matches) {
      if (m.at < at || !m.winner) continue;
      for (const side of ['blue', 'red']) for (const id of m[side]) { const r = (INC.m[id] ||= { w: 0, l: 0 }); m.winner === side ? r.w++ : r.l++; }
    }
  }
  const r = INC.m[pid] || { w: 0, l: 0 };
  return { ...r, v: r.w * MK.WIN + r.l * MK.LOSS };
}
// 경매 상태: open(진행 중) · sold(팔림, p = 산 사람, v = 값) · back(유찰·취소, 물건은 판매자에게)
export function lstate(l, now = xnow()) {
  if (l.bought) return { k: 'sold', p: l.bought.p, v: +l.bought.v, now: true };
  if (l.st === 'cancel') return { k: 'back' };
  if (now >= +l.end) return l.bid ? { k: 'sold', p: l.bid.p, v: +l.bid.v } : { k: 'back' };
  return { k: 'open' };
}
const fee = (v) => Math.floor(v * MK.FEE);
export function money(pid) {
  const w = wal(pid) || {}, done = w.done || {}, now = xnow();
  let pend = 0, hold = 0;
  for (const l of LST()) {
    const s = lstate(l, now);
    if (s.k === 'open') { if (l.bid?.p === pid) hold += +l.bid.v; continue; }
    if (s.k === 'sold' && !done[l.id]) { if (l.by === pid) pend += s.v - fee(s.v); if (s.p === pid) pend -= s.v; }
  }
  const inc = income(pid).v, cash = inc + (+w.adj || 0) + pend;
  return { inc, adj: +w.adj || 0, pend, hold, cash, avail: cash - hold };
}
export function bankVal(b, d = dayNo()) {
  let a = +b?.a || 0; if (a <= 0) return 0;
  const n = Math.min(3650, Math.max(0, d - (+b.d || d)));
  for (let i = 0; i < n; i++) a += Math.min(a, MK.BANK_CAP) * MK.BANK_R;
  return Math.floor(a * 100) / 100;
}
const stockDoc = () => S.store.data.mkt?.stock || null;
const px = (id) => +stockDoc()?.px?.[id] || MK.BASE;
export function wealth(pid) {
  const w = wal(pid) || {}, m = money(pid), bank = bankVal(w.bank);
  const stock = Object.entries(w.stk || {}).reduce((a, [id, s]) => a + (+s.q || 0) * px(id), 0);
  return { ...m, bank, stock, total: m.cash + bank + stock };
}

// ---------- 지갑 잠금(PIN) ----------
const U = { until: 0, pid: '' };
const unlocked = () => U.pid === me() && U.until > Date.now();
async function unlock() {
  const pid = me(); if (!pid) { toast('로그인한 선수만 쓸 수 있어요'); return false; }
  if (unlocked()) { U.until = Date.now() + MK.UNLOCK; return true; }
  const g = await S.store.get('gacha', pid).catch(() => null);
  if (!g?.pinHash) { toast('본인 PIN이 아직 없어요. 다시 로그인해 PIN을 정해 주세요'); return false; }
  return new Promise((res) => {
    const el = modal(`${mh('지갑 열기')}<p class="mut"><b>${esc(nameOf(pid))}</b>님의 PIN(로그인·가챠와 같은 PIN)을 넣으면 10분 동안 지갑을 쓸 수 있어요.</p><form class="row" id="mkpin"><input class="inp grow" id="mkpin-i" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="본인 PIN" aria-label="본인 PIN"><button class="btn pri">열기</button></form>`, 'mk-sheet');
    el.querySelector('#mkpin-i').focus();
    let done = false; const fin = (v) => { if (!done) { done = true; res(v); } };
    new MutationObserver((_, ob) => { if (!document.getElementById('mkpin')) { ob.disconnect(); fin(false); } }).observe(document.getElementById('modal'), { childList: true });
    el.querySelector('#mkpin').addEventListener('submit', async (e) => {
      e.preventDefault();
      const h = await pinHash(pid, el.querySelector('#mkpin-i').value.trim());
      if (h !== g.pinHash) return toast('PIN이 맞지 않아요');
      U.pid = pid; U.until = Date.now() + MK.UNLOCK; fin(true); closeModal(); refresh();
    });
  });
}
// 돈을 쓰는 버튼: 시장이 열렸는지 · 로그인 · PIN 확인 뒤 fn
const B = { busy: false };
async function spend(fn) {
  if (!live()) return toast('시장이 열린 뒤에 할 수 있어요');
  if (!me()) return toast('로그인한 선수만 쓸 수 있어요');
  if (B.busy) return;
  if (!(await unlock())) return;
  B.busy = true;
  try { await fn(me()); } catch (e) { toast(e?.message || '실패했어요'); } finally { B.busy = false; refresh(); }
}
act('mkLock', () => { U.until = 0; refresh(); toast('지갑을 잠갔어요'); });
act('mkUnlock', async () => { if (await unlock()) toast('지갑을 열었어요 (10분)'); });
// 지갑 거래: 지금 쓸 수 있는 돈(지갑 밖 수입·정산·입찰은 지금 화면 값, adj는 거래 안의 최신 값)으로 확인한다
async function wtx(pid, fn) {
  const m = money(pid); let out = null;
  await S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; const base = m.avail - m.adj; out = fn(w, (need) => base + (+w.adj || 0) >= need); return out; });
  return out;
}

// ---------- 출석 ----------
act('mkAtt', async () => {
  if (!live()) return toast('시장이 열린 뒤에 할 수 있어요');
  const pid = me(); if (!pid) return toast('로그인한 선수만 출석할 수 있어요');
  let got = 0, s = 0;
  try {
    await S.store.tx('wallet', pid, (w0) => {
      const w = { ...blankW(pid), ...(w0 || {}) }, d = dayNo(), a = w.att || {};
      if (+a.d === d) return null;
      s = +a.d === d - 1 ? (+a.s || 0) + 1 : 1; got = MK.ATT + (s % MK.STREAK === 0 ? MK.STREAK_BONUS : 0);
      return { ...w, adj: (+w.adj || 0) + got, att: { d, s, n: (+a.n || 0) + 1 }, log: logPush(w, { k: 'att', v: got, s }) };
    });
  } catch (e) { return toast('실패: ' + (e.code || e.message)); }
  if (!got) return toast('오늘은 이미 출석했어요');
  toast(`출석 +${got} G · ${s}일 연속${s % MK.STREAK === 0 ? ' (연속 보너스!)' : ''}`);
  const b = document.querySelector('[data-a=mkAtt]')?.getBoundingClientRect(); if (b) burst(b.left + b.width / 2, b.top, 40, ['#f6e3a8', '#d9a441', '#fff']);
});
const attDone = (pid) => +wal(pid)?.att?.d === dayNo();

// ---------- 상점 ----------
const owned = (pid, k) => (+wal(pid)?.inv?.[k] || 0) > 0;
const mkOf = (pid) => S.store.data.players?.[pid]?.mk || {};
const equipped = (pid, k) => perm(k) && mkOf(pid)[slotOf(k)] === k.slice(3);
act('mkBuy', (d) => spend(async (pid) => {
  const x = shopBy(d.k); if (!x || x.off) throw new Error('지금은 팔지 않는 물건이에요');
  if (perm(x.k) && (owned(pid, x.k) || equipped(pid, x.k))) throw new Error('이미 가지고 있어요');
  const p = priceOf(x);
  if (money(pid).avail < p) throw new Error(`돈이 모자라요 (${gtxt(p)} 필요)`);
  if (!confirm(`'${x.n}'을(를) ${gtxt(p)}에 살까요?\n(지금 시세 지수 ${idx().toFixed(2)})`)) return;
  const ok = await wtx(pid, (w, can) => { if (!can(p)) throw new Error('돈이 모자라요'); if (perm(x.k) && (+w.inv?.[x.k] || 0) > 0) throw new Error('이미 가지고 있어요'); const inv = { ...w.inv, [x.k]: (+w.inv?.[x.k] || 0) + 1 }; return { ...w, adj: (+w.adj || 0) - p, inv, log: logPush(w, { k: 'buy', v: -p, n: x.n }) }; });
  if (ok) { toast(`'${x.n}' 구매 완료!${perm(x.k) ? ' 내 지갑 > 보관함에서 달아 보세요' : ' 내 지갑 > 보관함에서 써요'}`); burst(innerWidth / 2, innerHeight / 3, 50, ['#f6e3a8', '#d9a441', '#fff']); }
}));
// 꾸미기 달기·떼기(영구 아이템): players/{선수}.mk 에 적는다(모두에게 보임)
act('mkEquip', (d) => spend(async (pid) => {
  const k = d.k, slot = slotOf(k), cur = mkOf(pid);
  if (d.off) { await S.store.patch('players', pid, { mk: { ...cur, [slot]: '' } }); return toast('뗐어요'); }
  if (!owned(pid, k)) throw new Error('가지고 있지 않아요');
  await S.store.patch('players', pid, { mk: { ...cur, [slot]: k.slice(3) } });
  toast(`'${shopBy(k)?.n || k}'을(를) 달았어요`);
}));
// 사용 아이템
const take = (pid, k) => wtx(pid, (w) => { if ((+w.inv?.[k] || 0) < 1) throw new Error('아이템이 없어요'); return { ...w, inv: { ...w.inv, [k]: +w.inv[k] - 1 }, log: logPush(w, { k: 'use', n: shopBy(k)?.n || k }) }; });
const giveBack = (pid, k) => S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; return { ...w, inv: { ...w.inv, [k]: (+w.inv?.[k] || 0) + 1 }, log: logPush(w, { k: 'refund', n: shopBy(k)?.n || k }) }; }).catch(() => {});
act('mkUse', (d) => spend(async (pid) => {
  const k = d.k, cur = mkOf(pid); if (!owned(pid, k)) throw new Error('아이템이 없어요');
  const run = async (fn) => { await take(pid, k); try { await fn(); } catch (e) { await giveBack(pid, k); throw new Error('실패해서 아이템을 돌려드렸어요: ' + (e.code || e.message)); } };
  if (k === 'title') {
    const t = (prompt('칭호를 적어 주세요 (8자까지, 30일 동안 표시)', '') || '').replace(/[<>&"'`\n\r]/g, '').trim().slice(0, 8);
    if (!t) return;
    await run(() => S.store.patch('players', pid, { mk: { ...cur, t, tu: Date.now() + 30 * D_MS } }));
    sysChat(`🏷️ ${nameOf(pid)}님이 칭호 「${t}」을(를) 달았어요`);
    toast(`칭호 「${t}」을(를) 달았어요 (30일)`);
  } else if (k === 'rival') {
    const to = await new Promise((r) => pickPlayer({ title: '라이벌 고르기 (14일)', exclude: [pid], onPick: (id) => r(id) }));
    if (!to) return;
    if (!confirm(`${nameOf(to)}님을 14일 동안 라이벌로 지정할까요?`)) return;
    await run(() => S.store.patch('players', pid, { mk: { ...cur, rv: to, ru: Date.now() + 14 * D_MS } }));
    sysChat(`⚔️ ${nameOf(pid)}님이 ${nameOf(to)}님을 라이벌로 지목했어요!`);
    toast(`${nameOf(to)}님을 라이벌로 지정했어요`);
  } else if (k === 'wr') {
    const s = S.st.P[pid];
    if (!confirm(`승률을 초기화할까요?\n지금 승률 ${s?.wr ?? '—'}% (${s?.rg || 0}판) → 쓴 뒤의 경기만 승률로 계산해요.\n되돌릴 수 없어요.`)) return;
    await run(() => S.store.patch('players', pid, { wrAt: Date.now() }));
    toast('승률을 초기화했어요. 다음 경기부터 새로 쌓여요');
  } else if (k === 'mega') {
    const t = (prompt('확성기로 외칠 말 (60자까지)', '') || '').replace(/[\n\r]/g, ' ').trim().slice(0, 60);
    if (!t) return;
    await run(async () => sysChat(`📣 ${nameOf(pid)} · ${t}`, { mega: 1 }));
    toast('확성기로 외쳤어요');
  }
}));

// ---------- 은행 ----------
// bank.p = 넣은 원금(맡길 때 +, 찾을 때 −, 0 밑으로는 안 감) → 받은 이자 = a − p
const BK = { t: 'in' };
act('mkBankT', (d) => { BK.t = d.t === 'out' ? 'out' : 'in'; refresh(); });
act('mkBank', (d) => spend(async (pid) => {
  const inp = document.getElementById('mkbank-v'), v = Math.floor(+inp?.value || 0);
  if (v <= 0) throw new Error('금액을 넣어 주세요');
  const dep = (d.t || BK.t) === 'in', today = dayNo();
  if (dep && money(pid).avail < v) throw new Error('쓸 수 있는 돈이 모자라요');
  await wtx(pid, (w, can) => {
    const a = bankVal(w.bank, today), p0 = w.bank?.p ?? a;
    if (dep) { if (!can(v)) throw new Error('쓸 수 있는 돈이 모자라요'); return { ...w, adj: (+w.adj || 0) - v, bank: { a: a + v, d: today, p: p0 + v }, log: logPush(w, { k: 'bank', v: -v }) }; }
    if (v > Math.floor(a)) throw new Error('은행에 그만큼 없어요');
    return { ...w, adj: (+w.adj || 0) + v, bank: { a: Math.round((a - v) * 100) / 100, d: today, p: Math.max(0, p0 - v) }, log: logPush(w, { k: 'bankout', v }) };
  });
  if (inp) inp.value = '';
  toast(dep ? `${gtxt(v)} 맡겼어요` : `${gtxt(v)} 찾았어요`);
  const card = document.querySelector('.mk-bcard'); if (card) { card.classList.remove('pulse'); void card.offsetWidth; card.classList.add('pulse'); const r = card.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, dep ? 60 : 30, ['#f6e3a8', '#d9a441', '#fff']); }
}));
const bkMax = (pid) => (BK.t === 'in' ? Math.max(0, Math.floor(money(pid).avail)) : Math.floor(bankVal(wal(pid)?.bank)));
act('mkBankQ', (d) => {
  const pid = me(), inp = document.getElementById('mkbank-v'); if (!pid || !inp) return;
  const mx = bkMax(pid), cur = Math.floor(+inp.value || 0);
  inp.value = d.v === 'all' ? mx : d.v === 'half' ? Math.floor(mx / 2) : Math.min(mx, cur + (+d.v || 0));
  bkPrev();
});
act('mkBankAll', (d) => { BK.t = d.t === 'out' ? 'out' : 'in'; const pid = me(), inp = document.getElementById('mkbank-v'); if (pid && inp) { inp.value = bkMax(pid); bkPrev(); } });
// 입력하는 동안 결과 미리 보기(다시 그리지 않고 글자만)
function bkPrev() {
  const pid = me(), el = document.querySelector('.mk-bkpv'), inp = document.getElementById('mkbank-v'); if (!pid || !el || !inp) return;
  const v = Math.max(0, Math.floor(+inp.value || 0)), a = bankVal(wal(pid)?.bank), cash = money(pid).avail;
  const na = BK.t === 'in' ? a + v : Math.max(0, a - v), nc = BK.t === 'in' ? cash - v : cash + v, over = BK.t === 'in' ? v > cash : v > Math.floor(a);
  el.innerHTML = `<span><small>처리 후 은행</small><b class="mono">${Math.floor(na).toLocaleString()}</b></span><i>${ic('swap')}</i><span><small>처리 후 현금</small><b class="mono ${nc < 0 ? 'dn' : ''}">${Math.floor(nc).toLocaleString()}</b></span><span><small>내일 이자</small><b class="mono up">+${(Math.min(na, MK.BANK_CAP) * MK.BANK_R).toFixed(1)}</b></span>`;
  el.classList.toggle('bad', over);
}
document.addEventListener('input', (e) => { if (e.target.id === 'mkbank-v') bkPrev(); });

// ---------- 주식(사람마다 한 종목 '○○코인', 한 시간마다 값이 바뀜) ----------
const stockIds = () => (S.st?.list || []).map((s) => s.id);
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
// 한 시간 등락(2026-12-08 작게): 평균 1,000 쪽으로 끌리는 힘 + 작은 흔들림(보통 ±1% 안팎) + 가끔(2%) 조금 크게(±3~6%), ±10%에서 멈춤(상한가·하한가)
export function stepPrice(p, R = Math.random, N = gauss) {
  let r = -0.02 * Math.log(p / MK.BASE) + 0.009 * N() - 0.0003;
  if (R() < 0.02) r += (R() < 0.5 ? -1 : 1) * (0.03 + R() * 0.03);
  r = Math.max(-MK.LIM, Math.min(MK.LIM, r));
  return Math.max(10, Math.min(Math.floor(p * (1 + MK.LIM)), Math.max(Math.ceil(p * (1 - MK.LIM)), Math.round(p * (1 + r))))); // 반올림해도 상·하한을 넘지 않게
}
const TICK = { busy: false, at: 0 };
async function stockTick() {
  if (!live() || TICK.busy || !S.store.loaded('mkt')) return;
  const H = hrNo(), d = stockDoc(), ids = stockIds();
  if (d && +d.h >= H && ids.every((id) => d.px?.[id])) return;
  if (Date.now() - TICK.at < 5000) return;
  TICK.busy = true; TICK.at = Date.now();
  try {
    await S.store.tx('mkt', 'stock', (r) => {
      if (r && +r.h >= H && ids.every((id) => r.px?.[id])) return null;
      const P = { ...(r?.px || {}) }, hist = {};
      for (const [k, a] of Object.entries(r?.hist || {})) hist[k] = [...a];
      const steps = r ? Math.min(MK.HIST, Math.max(0, H - +r.h)) : 0;
      for (let i = 0; i < steps; i++) for (const id of Object.keys(P)) { P[id] = stepPrice(+P[id]); (hist[id] ||= []).push(P[id]); }
      for (const id of ids) if (!P[id]) { P[id] = MK.BASE; hist[id] = [MK.BASE]; }
      for (const k of Object.keys(hist)) if (hist[k].length > MK.HIST) hist[k] = hist[k].slice(-MK.HIST);
      return { ...(r || {}), h: H, px: P, hist, at: Date.now() }; // 거래량(vol)·체결(tr)은 그대로
    });
  } catch (e) { console.warn('[market] 주가 갱신 실패', e); } finally { TICK.busy = false; }
}
const histOf = (id) => stockDoc()?.hist?.[id] || [px(id)];
const chg = (a, n) => { if (a.length < 2) return 0; const b = a[Math.max(0, a.length - 1 - n)]; return b ? (a[a.length - 1] - b) / b : 0; };
const pctTxt = (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`;
const limTag = (a) => { const c = chg(a, 1); return c >= MK.LIM - 0.0005 ? '<em class="mk-lim up">상한가</em>' : c <= -MK.LIM + 0.0005 ? '<em class="mk-lim dn">하한가</em>' : ''; };
const coinName = (id) => `${nameOf(id)}코인`;
const invested = (w) => Object.values(w?.stk || {}).reduce((a, s) => a + (+s.c || 0), 0);
act('mkStk', (d) => spend(async (pid) => {
  await stockTick();
  const id = d.id, buy = d.t === 'buy', q = Math.floor(+document.getElementById('mkstk-q')?.value || 0), H = hrNo(), sd = stockDoc();
  if (!sd || +sd.h !== H) throw new Error('주가를 새로 받는 중이에요. 잠시 뒤 다시 눌러 주세요');
  if (q <= 0) throw new Error('수량을 넣어 주세요');
  const p = +sd.px[id]; if (!p) throw new Error('없는 종목이에요');
  const amt = q * p, f = Math.ceil(amt * (buy ? MK.BUY_FEE : MK.SELL_FEE));
  if (!confirm(`${coinName(id)} ${q}주를 ${buy ? '살까요' : '팔까요'}?\n1주 ${gtxt(p)} × ${q} = ${gtxt(amt)} · 수수료 ${gtxt(f)}\n${buy ? '내는 돈' : '받는 돈'} ${gtxt(buy ? amt + f : amt - f)}`)) return;
  await wtx(pid, (w, can) => {
    if (+w.sth?.[id] === H) throw new Error('같은 종목은 한 시간에 한 번만 사고팔 수 있어요');
    const s = w.stk?.[id] || { q: 0, c: 0 }, stk = { ...w.stk }, sth = { ...w.sth, [id]: H };
    if (buy) {
      if (!can(amt + f)) throw new Error('쓸 수 있는 돈이 모자라요');
      if (invested(w) + amt > MK.STK_CAP) throw new Error(`주식은 산 금액 합 ${gtxt(MK.STK_CAP)}까지만 가질 수 있어요`);
      stk[id] = { q: +s.q + q, c: +s.c + amt };
      return { ...w, adj: (+w.adj || 0) - amt - f, stk, sth, log: logPush(w, { k: 'sbuy', v: -(amt + f), n: `${coinName(id)} ${q}주` }) };
    }
    if (q > +s.q) throw new Error('가진 주식보다 많이 팔 수 없어요');
    const left = +s.q - q; if (left) stk[id] = { q: left, c: Math.round(+s.c * left / +s.q) }; else delete stk[id];
    return { ...w, adj: (+w.adj || 0) + amt - f, stk, sth, log: logPush(w, { k: 'ssell', v: amt - f, n: `${coinName(id)} ${q}주` }) };
  });
  // 거래량(시간별)·체결 내역(최근 30건): 모두가 보는 주식 문서에. 실패해도 거래는 그대로
  S.store.tx('mkt', 'stock', (r) => { if (!r) return null; const vol = { ...(r.vol || {}) }, v = { ...(vol[id] || {}) }; v[H] = (+v[H] || 0) + q; for (const k of Object.keys(v)) if (+k < H - MK.HIST) delete v[k]; vol[id] = v; return { ...r, vol, tr: [{ id, t: buy ? 'b' : 's', q, p, at: Date.now(), by: pid }, ...(r.tr || [])].slice(0, 30) }; }).catch(() => {});
  toast(buy ? `${coinName(id)} ${q}주를 샀어요` : `${coinName(id)} ${q}주를 팔았어요`);
}));

// ---------- 경매장 ----------
// 물건: item(상점 물건, wallet.inv) · champ(챔피언) · skin(스킨) · shard(가챠 조각) — 가챠 물건은 gacha/{선수}
const champs = () => Object.fromEntries((S.champs || []).map((c) => [c.id, c]));
const tile = (id, num = 0) => `https://ddragon.leagueoflegends.com/cdn/img/champion/tiles/${id === 'Fiddlesticks' ? 'FiddleSticks' : id}_${num}.jpg`;
const TIER_N = { common: '일반', epic: '에픽', legendary: '전설', ultimate: '궁극', mythic: '신화', transcendent: '초월' };
export const itName = (it) => it.k === 'item' ? (shopBy(it.id)?.n || it.name || it.id) + (it.n > 1 ? ` ×${it.n}` : '') : it.k === 'champ' ? `${champs()[it.id]?.name || it.name || it.id} (챔피언)` : it.k === 'skin' ? (it.name || '스킨') : `가챠 조각 ×${it.n}`;
const itArt = (it, cls = '') => it.k === 'item' ? artItem(shopBy(it.id) || { e: it.e, img: it.img }, cls) : it.k === 'shard' ? `<span class="mk-art ${cls}"><i>💠</i><b>${it.n}</b></span>` : `<span class="mk-art img ${cls}"><img src="${tile(it.k === 'skin' ? it.c : it.id, it.k === 'skin' ? +it.num : 0)}" alt="" loading="lazy" decoding="async" width="56" height="56"></span>`;
const itKey = (it) => it.k === 'item' ? 'i:' + it.id : it.k === 'champ' ? 'c:' + it.id : it.k === 'skin' ? 's:' + it.id : 'sh';
const itKind = (it) => it.k === 'item' ? (perm(it.id) ? 'deco' : 'use') : it.k;
const KIND_N = { all: '전체', deco: '꾸미기', use: '사용 아이템', champ: '챔피언', skin: '스킨', shard: '조각' };
const minBid = (l) => (l.bid ? +l.bid.v + Math.max(10, Math.ceil(+l.bid.v * 0.05)) : +l.start);
const leftTxt = (ms) => { if (ms <= 0) return '마감'; const m = Math.ceil(ms / 60e3); return m < 60 ? `${m}분` : m < 1440 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${Math.floor(m / 1440)}일 ${Math.floor((m % 1440) / 60)}시간`; };
// 가챠 문서에서 꺼내기·넣기
function gTake(d, it) {
  const n = { ...d, champs: { ...(d.champs || {}) }, skins: { ...(d.skins || {}) }, shards: +d.shards || 0 };
  if (it.k === 'champ') { if ((+n.champs[it.id] || 0) < 1) return null; n.champs[it.id] -= 1; if (!n.champs[it.id]) delete n.champs[it.id]; }
  else if (it.k === 'skin') { const x = n.skins[it.id]; if (!x || (+x.n || 0) < 1) return null; if (x.n > 1) n.skins[it.id] = { ...x, n: x.n - 1 }; else delete n.skins[it.id]; }
  else if (it.k === 'shard') { if (n.shards < it.n) return null; n.shards -= it.n; }
  return n;
}
function gGive(d, it) {
  const n = { ...d, champs: { ...(d.champs || {}) }, skins: { ...(d.skins || {}) }, shards: +d.shards || 0 };
  if (it.k === 'champ') n.champs[it.id] = (+n.champs[it.id] || 0) + 1;
  else if (it.k === 'skin') { const x = n.skins[it.id]; n.skins[it.id] = x ? { ...x, n: (+x.n || 0) + 1 } : { n: 1, c: it.c, num: +it.num, name: it.name, tier: it.tier || '' }; }
  else if (it.k === 'shard') n.shards += it.n;
  return n;
}
// 물건 꺼내기(등록) · 넣기(낙찰·되돌림). 표시(esc·rcv)로 두 번 하지 않는다
async function escrow(pid, lid, it) {
  if (it.k === 'item') return wtx(pid, (w) => { if ((+w.inv?.[it.id] || 0) < it.n) throw new Error('물건이 모자라요'); if (equipped(pid, it.id) && +w.inv[it.id] <= it.n) throw new Error('달고 있는 꾸미기는 먼저 떼어 주세요'); return { ...w, inv: { ...w.inv, [it.id]: +w.inv[it.id] - it.n }, esc: { ...w.esc, [lid]: { it, at: Date.now() } } }; });
  return S.store.tx('gacha', pid, (d) => { if (!d) throw new Error('가챠 보관함이 없어요'); const n = gTake(d, it); if (!n) throw new Error('물건이 모자라요'); return { ...n, mkEsc: { ...(d.mkEsc || {}), [lid]: { it, at: Date.now() } } }; });
}
async function receive(pid, lid, it) {
  if (it.k === 'item') return S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; if (w.rcv?.[lid]) return null; return { ...w, inv: { ...w.inv, [it.id]: (+w.inv?.[it.id] || 0) + it.n }, rcv: { ...prune(w.rcv), [lid]: dayNo() } }; });
  return S.store.tx('gacha', pid, (d0) => { const d = d0 || { pid, used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] }; if (d.mkRcv?.[lid]) return null; return { ...gGive(d, it), mkRcv: { ...prune(d.mkRcv), [lid]: dayNo() } }; });
}
// 내가 낼 수 있는 물건 목록(보관함 + 가챠)
async function sources(pid) {
  await loadChamps().catch(() => {});
  const w = wal(pid) || {}, out = [], C = champs(), p = S.store.data.players?.[pid] || {};
  for (const [k, n] of Object.entries(w.inv || {})) { const x = shopBy(k); if (!x || (+n || 0) < 1) continue; const lock = equipped(pid, k) && +n <= 1; out.push({ it: { k: 'item', id: k, n: 1, name: x.n }, max: perm(k) ? 1 : +n, why: lock ? '달고 있어요 (먼저 떼기)' : '' }); }
  const g = await S.store.get('gacha', pid).catch(() => null);
  if (g) {
    for (const [id, n] of Object.entries(g.champs || {})) { const c = C[id]; if (!c || (+n || 0) < 1) continue; const lock = +n <= 1 && p.champ === c.name; out.push({ it: { k: 'champ', id, n: 1, name: c.name }, max: 1, why: lock ? '선수 카드에 쓰는 중' : '' }); }
    for (const [sid, x] of Object.entries(g.skins || {})) { if (!x || (+x.n || 0) < 1) continue; const c = C[x.c]; const lock = +x.n <= 1 && p.skin?.champ === c?.name && +p.skin?.num === +x.num; out.push({ it: { k: 'skin', id: sid, c: x.c, num: +x.num, name: x.name || '스킨', tier: x.tier || '', n: 1 }, max: 1, why: lock ? '선수 카드에 쓰는 중' : '' }); }
    if ((+g.shards || 0) > 0) out.push({ it: { k: 'shard', n: 1 }, max: +g.shards, why: '' });
  }
  return out;
}
const myOpen = (pid) => LST().filter((l) => l.by === pid && lstate(l).k === 'open').length;
act('mkSell', () => spend(async (pid) => {
  if (myOpen(pid) >= MK.LIST_MAX) throw new Error(`동시에 ${MK.LIST_MAX}개까지만 올릴 수 있어요`);
  const list = await sources(pid);
  if (!list.length) throw new Error('올릴 물건이 없어요. 상점에서 사거나 가챠에서 뽑아 보세요');
  SELL.list = list; SELL.i = list.findIndex((x) => !x.why);
  modal(sellHTML(), 'mk-sheet mk-sellw');
}));
const SELL = { list: [], i: -1, q: '' };
function sellHTML() {
  const f = SELL.q.trim(), rows = SELL.list.map((x, i) => ({ x, i })).filter(({ x }) => !f || itName(x.it).includes(f));
  const cur = SELL.list[SELL.i];
  return `${mh('경매 올리기')}<input class="inp" id="mksell-q" placeholder="물건 찾기" value="${esc(SELL.q)}" autocomplete="off">
    <div class="mk-src">${rows.map(({ x, i }) => `<button class="mk-srcit ${i === SELL.i ? 'on' : ''}" data-a="mkSellPick" data-i="${i}" ${x.why ? `disabled title="${esc(x.why)}"` : ''}>${itArt(x.it, 'sm')}<span><b>${esc(itName({ ...x.it, n: 1 }))}</b><small>${x.why ? esc(x.why) : x.max > 1 ? `${x.max}개 보유` : KIND_N[itKind(x.it)]}</small></span></button>`).join('') || '<p class="mut sm">찾는 물건이 없어요</p>'}</div>
    ${cur ? `<form id="mksell" class="mk-sellf">
      ${cur.max > 1 ? `<label class="fld"><span>수량 <small class="mut">(최대 ${cur.max})</small></span><input class="inp" name="n" type="number" min="1" max="${cur.max}" value="1"></label>` : ''}
      <label class="fld"><span>시작가</span><input class="inp" name="start" type="number" min="${MK.MIN_START}" step="10" value="${recentPrice(itKey(cur.it)) || 1000}" required></label>
      <label class="fld"><span>즉시 구매가 <small class="mut">(비우면 없음)</small></span><input class="inp" name="buy" type="number" min="${MK.MIN_START}" step="10" placeholder="없음"></label>
      <label class="fld"><span>기간</span><select class="inp" name="dur">${MK.DURS.map((h) => `<option value="${h}" ${h === 24 ? 'selected' : ''}>${h}시간</option>`).join('')}</select></label>
      <p class="hint">팔리면 판매 수수료 ${MK.FEE * 100}%를 떼고 받아요. 입찰이 없으면 언제든 취소할 수 있고, 안 팔리면 물건이 그대로 돌아와요.${recentPrice(itKey(cur.it)) ? ` 최근 거래가 ${gtxt(recentPrice(itKey(cur.it)))}` : ''}</p>
      <button class="btn pri block">경매 올리기</button></form>` : '<p class="mut sm">올릴 물건을 골라 주세요</p>'}`;
}
const resell = () => { const el = document.querySelector('#modal.on .mk-sellw'); if (!el) return; const q = document.getElementById('mksell-q'), pos = q?.selectionStart; el.innerHTML = sellHTML(); const nq = document.getElementById('mksell-q'); if (q && document.activeElement !== nq && SELL.focus) { nq.focus(); try { nq.setSelectionRange(pos, pos); } catch {} } };
act('mkSellPick', (d) => { SELL.i = +d.i; SELL.focus = false; resell(); });
document.addEventListener('input', (e) => { if (e.target.id === 'mksell-q') { SELL.q = e.target.value; SELL.focus = true; resell(); } });
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'mksell') return;
  e.preventDefault();
  const f = new FormData(e.target), cur = SELL.list[SELL.i]; if (!cur) return;
  const n = Math.max(1, Math.min(cur.max, Math.floor(+f.get('n') || 1))), start = Math.floor(+f.get('start') || 0), buy = Math.floor(+f.get('buy') || 0), dur = MK.DURS.includes(+f.get('dur')) ? +f.get('dur') : 24;
  if (start < MK.MIN_START) return toast(`시작가는 ${MK.MIN_START} G 이상이어야 해요`);
  if (buy && buy < start) return toast('즉시 구매가는 시작가보다 커야 해요');
  spend(async (pid) => {
    if (myOpen(pid) >= MK.LIST_MAX) throw new Error(`동시에 ${MK.LIST_MAX}개까지만 올릴 수 있어요`);
    const it = { ...cur.it, n }, lid = uid(), now = xnow();
    await escrow(pid, lid, it);
    try { await S.store.put('mlist', lid, { at: now, by: pid, it, start, buy, end: now + dur * H_MS, bid: null, nb: 0, bh: [], st: 'open', bought: null, ann: false, got: false, fin: false, upto: 9e15, deleted: false }); }
    catch (er) { await receive(pid, 'x' + lid, it).catch(() => {}); throw new Error('올리지 못해 물건을 돌려드렸어요: ' + (er.code || er.message)); }
    closeModal(); toast(`'${itName(it)}' 경매를 올렸어요 (${dur}시간)`);
  });
});
act('mkBid', (d) => spend(async (pid) => {
  const l = S.store.data.mlist?.[d.id]; if (!l) throw new Error('없는 경매예요');
  if (l.by === pid) throw new Error('내 경매에는 입찰할 수 없어요');
  if (l.bid?.p === pid) throw new Error('이미 최고 입찰자예요');
  const min = minBid(l), v = Math.floor(+prompt(`입찰 금액 (최소 ${gtxt(min)}${+l.buy ? ` · 즉시 구매가 ${gtxt(l.buy)}` : ''})`, String(min)) || 0);
  if (!v) return;
  if (v < min) throw new Error(`최소 ${gtxt(min)} 이상 불러야 해요`);
  if (+l.buy && v >= +l.buy) return buyNow(pid, l.id);
  if (money(pid).avail < v) throw new Error('쓸 수 있는 돈이 모자라요');
  await S.store.tx('mlist', l.id, (x) => {
    const now = xnow(); if (!x || lstate(x, now).k !== 'open') throw new Error('이미 끝난 경매예요');
    if (x.bid?.p === pid) throw new Error('이미 최고 입찰자예요');
    if (v < minBid(x)) throw new Error(`그사이 더 높은 입찰이 있었어요 (최소 ${gtxt(minBid(x))})`);
    return { ...x, bid: { p: pid, v, at: now }, nb: (+x.nb || 0) + 1, bh: [{ p: pid, v, at: now }, ...(x.bh || [])].slice(0, 10), end: +x.end - now < MK.SNIPE ? now + MK.SNIPE : +x.end };
  });
  toast(`${gtxt(v)}에 입찰했어요. 더 높은 입찰이 나오면 돈은 바로 풀려요`);
}));
act('mkBuyNow', (d) => spend(async (pid) => { const l = S.store.data.mlist?.[d.id]; if (!l) throw new Error('없는 경매예요'); if (!confirm(`'${itName(l.it)}'을(를) ${gtxt(l.buy)}에 바로 살까요?`)) return; await buyNow(pid, l.id); }));
async function buyNow(pid, id) {
  const l = S.store.data.mlist?.[id]; if (!l || !+l.buy) throw new Error('즉시 구매가 없는 경매예요');
  if (l.by === pid) throw new Error('내 경매는 살 수 없어요');
  const holdHere = l.bid?.p === pid ? +l.bid.v : 0;
  if (money(pid).avail + holdHere < +l.buy) throw new Error('쓸 수 있는 돈이 모자라요');
  await S.store.tx('mlist', id, (x) => { const now = xnow(); if (!x || lstate(x, now).k !== 'open') throw new Error('이미 끝난 경매예요'); return { ...x, bought: { p: pid, v: +x.buy, at: now }, ann: true }; });
  announce({ ...l, bought: { p: pid, v: +l.buy } }, true);
  toast(`'${itName(l.it)}'을(를) 샀어요!`); burst(innerWidth / 2, innerHeight / 3, 60, ['#f6e3a8', '#d9a441', '#fff']);
  settle();
}
act('mkCancel', (d) => spend(async (pid) => {
  const l = S.store.data.mlist?.[d.id]; if (!l || l.by !== pid) throw new Error('내 경매가 아니에요');
  if (l.bid) throw new Error('입찰이 있으면 취소할 수 없어요');
  if (!confirm(`'${itName(l.it)}' 경매를 내릴까요? 물건은 보관함으로 돌아와요`)) return;
  await S.store.tx('mlist', l.id, (x) => { if (!x || lstate(x).k !== 'open' || x.bid) throw new Error('이미 입찰이 있거나 끝난 경매예요'); return { ...x, st: 'cancel', end: xnow() }; });
  toast('경매를 내렸어요'); settle();
}));
// 채팅 알림(팔렸을 때 한 번): 즉시 구매는 산 사람이, 마감 낙찰은 그 뒤 처음 본 사람이 ann 표시와 함께 올린다
function announce(l, now) { const s = lstate(l); if (s.k !== 'sold') return; sysChat(`🏷️ 경매장 · ${nameOf(l.by)}님의 '${itName(l.it)}' → ${nameOf(s.p)}님이 ${gtxt(s.v)}에 ${now ? '즉시 구매' : '낙찰'}했어요`); }
// 정산: 내 몫(돈 반영·물건 받기), 끝난 경매 알림·마무리(fin), 등록하다 멈춘 물건 되돌리기. 시장 화면을 볼 때 한 번씩
const ST = { busy: false, at: 0 };
export async function settle() {
  if (!live() || ST.busy || !S.store.loaded('mlist') || !S.store.loaded('wallet')) return;
  ST.busy = true; ST.at = Date.now();
  const pid = me(), now = xnow();
  try {
    for (const l of LST()) {
      if (l.fin) continue;
      const s = lstate(l, now); if (s.k === 'open') continue;
      // 알림
      if (s.k === 'sold' && !l.ann) { let ok = false; await S.store.tx('mlist', l.id, (x) => { if (!x || x.ann) return null; ok = true; return { ...x, ann: true }; }).catch(() => {}); if (ok) announce(l, false); }
      // 내 돈
      if (pid && s.k === 'sold' && (l.by === pid || s.p === pid) && !wal(pid)?.done?.[l.id]) {
        const delta = (l.by === pid ? s.v - fee(s.v) : 0) - (s.p === pid ? s.v : 0);
        await S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; if (w.done?.[l.id]) return null; const esc2 = { ...(w.esc || {}) }; delete esc2[l.id]; return { ...w, adj: (+w.adj || 0) + delta, done: { ...prune(w.done, 120), [l.id]: dayNo() }, esc: esc2, log: logPush(w, { k: l.by === pid ? 'asell' : 'abuy', v: delta, n: itName(l.it) }) }; }).catch((e) => console.warn(e));
      }
      // 내 물건(낙찰자 또는 되돌려 받는 판매자)
      const to = s.k === 'sold' ? s.p : l.by;
      if (pid && to === pid && !l.got) { try { await receive(pid, l.id, l.it); await S.store.patch('mlist', l.id, { got: true }); if (s.k === 'sold') toast(`경매로 산 '${itName(l.it)}'이(가) 보관함에 들어왔어요`); } catch (e) { console.warn(e); } }
    }
    // 마무리: 양쪽 정산·물건 전달이 끝난 경매는 fin(7일 뒤부터 구독에서 빠짐)
    for (const l of LST()) {
      if (l.fin) continue; const s = lstate(l, now); if (s.k === 'open') continue;
      const ok = s.k === 'sold' ? l.got && !!wal(l.by)?.done?.[l.id] && !!wal(s.p)?.done?.[l.id] : l.got;
      if (ok) await S.store.tx('mlist', l.id, (x) => (x && !x.fin ? { ...x, fin: true, upto: Date.now() } : null)).catch(() => {});
    }
    // 등록하다 멈춘 물건(경매 문서가 안 생김): 3분 지나면 되돌림. 경매 문서가 있으면 표시만 지움(3일 넘은 표시는 되돌리지 않고 지움)
    if (pid) {
      const w = wal(pid), ids = new Set(Object.keys(S.store.data.mlist || {}));
      const es0 = Object.entries(w?.esc || {}).filter(([lid, e]) => ids.has(lid) || Date.now() - +e.at > 180e3);
      if (es0.length) await S.store.tx('wallet', pid, (w0) => {
        if (!w0?.esc) return null; const es = { ...w0.esc }, inv = { ...(w0.inv || {}) }; let ch = false;
        for (const [lid, e] of es0) { if (!es[lid]) continue; if (!ids.has(lid) && Date.now() - +e.at < 3 * D_MS) inv[e.it.id] = (+inv[e.it.id] || 0) + e.it.n; delete es[lid]; ch = true; }
        return ch ? { ...w0, inv, esc: es } : null;
      }).catch(() => {});
      await gEscCheck(pid, ids);
    }
  } finally { ST.busy = false; }
}
// 가챠 물건 등록이 멈췄을 때: gacha.mkEsc 에 남아 있고 경매 문서가 없으면 3분 뒤 되돌림(가챠 문서는 30분에 한 번만 확인)
const GE = {};
async function gEscCheck(pid, ids) {
  if (GE[pid] && Date.now() - GE[pid] < 30 * 60e3) return;
  GE[pid] = Date.now();
  const d = await S.store.get('gacha', pid).catch(() => null); if (!d?.mkEsc) return;
  const stale = Object.entries(d.mkEsc).filter(([lid, e]) => ids.has(lid) || Date.now() - +e.at > 180e3);
  if (!stale.length) return;
  await S.store.tx('gacha', pid, (x) => { if (!x) return null; let n = { ...x }; const es = { ...(x.mkEsc || {}) }; let ch = false; for (const [lid, e] of stale) { if (!es[lid]) continue; if (!ids.has(lid) && Date.now() - +e.at < 3 * D_MS) n = gGive(n, e.it); delete es[lid]; ch = true; } return ch ? { ...n, mkEsc: es } : null; }).catch(() => {});
}
const recentPrice = (key) => { const xs = LST().filter((l) => itKey(l.it) === key && lstate(l).k === 'sold').map((l) => lstate(l).v / Math.max(1, l.it.n || 1)); return xs.length ? Math.round(xs.slice(-5).reduce((a, b) => a + b, 0) / Math.min(5, xs.length) / 10) * 10 : 0; };

// ---------- 화면 공통 ----------
const PAGES = ['market', 'mshop', 'mauc', 'mbank', 'mstock'];
const onMk = () => PAGES.includes(S.page);
function needData() { S.store.need('wallet'); S.store.need('mlist'); S.store.need('mkt'); }
let TMR = 0;
function arm() {
  if (TMR) return;
  TMR = setInterval(() => { if (!onMk()) { clearInterval(TMR); TMR = 0; return; } if (document.hidden) return; settle(); stockTick(); refresh(); }, 30e3);
}
const closedFor = () => !mkOpen() && !isAdmin();
const closedHTML = () => `<div class="panel empty mk-closed" data-k="c"><span class="mk-cl-ic">${ic('coin')}</span><small class="mk-k">NAEJEONPOT MARKET</small><h2>시장 준비 중</h2><p class="mut">상점 · 경매장 · 은행 · 주식이 곧 열려요.<br>내전에서 이기고 출석해서 모은 돈으로 꾸미기와 특별한 아이템을 살 수 있어요.</p><button class="btn ghost xs" data-a="mkOpen" data-v="1">${ic('shield')}관리자 열기</button></div>`;
const adminBar = () => mkOpen()
  ? (isAdmin() ? `<div class="mk-adm on" data-k="adm">${ic('shield')}<span><b>시장 공개 중</b> · ${cfg().openAt ? `${fmtDT(+cfg().openAt)}부터 수입 계산` : ''}</span><span class="grow"></span><button class="btn ghost xs" data-a="mkOpen" data-v="0">비공개로 돌리기</button></div>` : '')
  : `<div class="mk-adm" data-k="adm">${ic('shield')}<span><b>아직 비공개</b> · 관리자만 미리 보고 있어요(다른 사람에겐 '준비 중'). 열기 전에는 돈이 생기거나 쓰이지 않아요</span><span class="grow"></span><button class="btn gold xs" data-a="mkOpen" data-v="1">시장 열기</button></div>`;
act('mkOpen', (d) => needAdmin(async () => {
  const on = d.v === '1', c = cfg();
  if (!confirm(on ? `시장을 열까요?\n${c.openAt ? '처음 연 시각 이후의 경기 수입은 그대로 이어져요.' : '지금부터 경기 승패·출석으로 돈이 쌓이기 시작해요(모두 0 G에서 시작).'}\n2일 동안 접속하면 시장 안내 공지가 떠요.` : '시장을 다시 비공개로 돌릴까요?\n가진 돈·물건은 그대로고, 다시 열면 이어져요.')) return;
  const now = Date.now();
  await S.store.patch('meta', 'settings', { market: { ...c, open: on, at: now, ...(on && !c.openAt ? { openAt: now } : {}), ...(on ? { popAt: now } : {}) } });
  if (on) sysChat('🪙 시장이 열렸어요! 메뉴 즐길 거리 > 시장에서 출석 체크하고, 상점·경매장·은행·주식을 둘러보세요');
  toast(on ? '시장을 열었어요' : '비공개로 돌렸어요'); refresh();
}));
function walletBar() {
  const pid = me();
  if (!pid) return `<div class="mk-bar out" data-k="bar">${ic('lock')}<span>로그인한 선수만 지갑을 쓸 수 있어요(관리자 입장은 보기만)</span></div>`;
  const w = wealth(pid), un = unlocked();
  return `<div class="mk-bar" data-k="bar"><span class="mk-me">${gname(pid)}</span>
    <span class="mk-bv"><small>쓸 수 있는 돈</small>${G(w.avail)}</span>${w.hold ? `<span class="mk-bv sub"><small>입찰로 묶임</small>${G(w.hold)}</span>` : ''}
    <span class="mk-bv sub"><small>총재산</small>${G(w.total)}</span><span class="grow"></span>
    ${live() ? `<button class="btn ${attDone(pid) ? 'ghost' : 'gold'} xs" data-a="mkAtt" ${attDone(pid) ? 'disabled' : ''}>${ic('cal')}${attDone(pid) ? '출석 완료' : `출석 +${MK.ATT}`}</button>` : ''}
    <button class="btn xs ${un ? 'mk-un' : ''}" data-a="${un ? 'mkLock' : 'mkUnlock'}" title="${un ? '누르면 지갑을 잠가요' : '돈을 쓰려면 PIN으로 지갑을 열어요(10분)'}">${ic(un ? 'unlock' : 'lock')}${un ? '지갑 열림' : '지갑 잠김'}</button></div>`;
}
const shell = (body, tool = '') => { needData(); arm(); return closedFor() ? closedHTML() : adminBar() + walletBar() + tool + body; };
const after = (entering) => { if (closedFor()) return; settle(); stockTick(); if (entering) loadChamps().then(() => onMk() && refresh()).catch(() => {}); };
const loading = () => !S.store.loaded('wallet') || !S.store.loaded('mlist') || !S.store.loaded('mkt');
const LOG_N = { att: '출석', buy: '상점 구매', use: '아이템 사용', refund: '아이템 돌려받음', bank: '은행 맡김', bankout: '은행 찾음', sbuy: '주식 매수', ssell: '주식 매도', asell: '경매 판매', abuy: '경매 낙찰', adm: '관리자 조정' };

// ---------- 내 지갑 ----------
page('market', {
  keyed: true, title: '시장 · 내 지갑',
  after,
  render() {
    if (closedFor()) return shell('');
    const pid = me();
    if (!pid) return shell(rankHTML());
    if (loading()) return shell('<div class="panel empty" data-k="ld">지갑을 불러오는 중…</div>');
    const w = wealth(pid), inc = income(pid), wl = wal(pid) || {}, at = wl.att || {}, inv = Object.entries(wl.inv || {}).filter(([k, n]) => +n > 0 && shopBy(k)), mk = mkOf(pid);
    const permI = inv.filter(([k]) => perm(k)), useI = inv.filter(([k]) => !perm(k));
    return shell(`<div class="mk-grid" data-k="g">
      <section class="panel mk-sum" data-k="sum"><div class="ph"><b>${ic('coin')}내 자산</b><small class="mut">시세 지수 ${idx().toFixed(2)}</small></div>
        <div class="mk-kv">
          <div class="mk-big"><small>보유 현금</small>${G(w.cash)}</div>
          <div><small>쓸 수 있는 돈</small>${G(w.avail)}</div><div><small>은행</small>${G(w.bank)}</div><div><small>주식 평가</small>${G(w.stock)}</div><div class="tot"><small>총재산</small>${G(w.total)}</div>
        </div>
        <ul class="mk-inc"><li><span>승리 ${inc.w}판 × ${MK.WIN}</span>${G(inc.w * MK.WIN)}</li><li><span>패배 ${inc.l}판 × ${MK.LOSS}</span>${G(inc.l * MK.LOSS)}</li><li><span>출석 ${+at.n || 0}일 · ${+at.d >= dayNo() - 1 ? +at.s || 0 : 0}일 연속</span><small class="mut">7일 연속마다 +${MK.STREAK_BONUS}</small></li>${w.pend ? `<li><span>경매 정산 대기</span>${G(w.pend)}</li>` : ''}${w.hold ? `<li><span>입찰로 묶인 돈</span>${G(-w.hold)}</li>` : ''}</ul>
      </section>
      <section class="panel mk-deco" data-k="deco"><div class="ph"><b>${ic('star')}내 꾸미기</b><small class="mut">모두에게 보여요</small></div>
        <div class="mk-prev">${gname(pid)}${mk.t && +mk.tu > Date.now() ? `<em class="mk-ttl">${esc(mk.t)}</em>` : ''}</div>
        <ul class="mk-eq">${[['ic', '이름 아이콘'], ['nc', '이름 색'], ['fr', '카드 테두리']].map(([sl, n]) => { const k = mk[sl] ? `${sl}:${mk[sl]}` : '', x = k && shopBy(k); return `<li><small>${n}</small><span>${x ? esc(x.n) : '<span class="mut">없음</span>'}</span>${x ? `<button class="btn ghost xs" data-a="mkEquip" data-k="${k}" data-off="1">떼기</button>` : ''}</li>`; }).join('')}
          <li><small>칭호</small><span>${mk.t && +mk.tu > Date.now() ? `「${esc(mk.t)}」 <small class="mut">~${fmtDT(+mk.tu)}</small>` : '<span class="mut">없음</span>'}</span></li>
          <li><small>라이벌</small><span>${mk.rv && +mk.ru > Date.now() ? `${gname(mk.rv)} <small class="mut">~${fmtDT(+mk.ru)}</small>` : '<span class="mut">없음</span>'}</span></li></ul>
      </section>
      <section class="panel mk-inv" data-k="inv"><div class="ph"><b>${ic('gacha')}보관함</b><span class="tag">${inv.length}종</span><span class="grow"></span><a class="btn xs" href="#/mshop">상점 가기</a></div>
        ${inv.length ? `<div class="mk-items">${[...permI, ...useI].map(([k, n]) => { const x = shopBy(k), eq = equipped(pid, k); return `<div class="mk-it">${artItem(x)}<div><b>${esc(x.n)}${perm(k) ? '' : ` <em class="mono">×${n}</em>`}</b><p>${esc(x.d)}</p></div>${perm(k) ? (eq ? '<span class="tag ok">달고 있음</span>' : `<button class="btn gold xs" data-a="mkEquip" data-k="${k}">달기</button>`) : `<button class="btn gold xs" data-a="mkUse" data-k="${k}">쓰기</button>`}</div>`; }).join('')}</div>` : '<p class="mut sm">아직 산 물건이 없어요.</p>'}
      </section>
      <section class="panel mk-log" data-k="log"><div class="ph"><b>${ic('scroll')}최근 기록</b><small class="mut">최근 40개 · 경기 수입은 위 표에서</small></div>
        ${(wl.log || []).length ? `<ul class="mk-lg">${wl.log.map((l) => `<li><small>${fmtDT(l.at)}</small><span>${LOG_N[l.k] || l.k}${l.n ? ` · ${esc(l.n)}` : ''}${l.s ? ` · ${l.s}일 연속` : ''}${l.why ? ` · ${esc(l.why)}` : ''}</span>${l.v ? `<b class="mono ${l.v > 0 ? 'up' : 'dn'}">${l.v > 0 ? '+' : ''}${Math.round(l.v).toLocaleString()}</b>` : ''}</li>`).join('')}</ul>` : '<p class="mut sm">아직 기록이 없어요. 오늘 출석부터 해 보세요!</p>'}
      </section>
      ${rankHTML()}
    </div>`);
  },
});
function rankHTML() {
  if (loading()) return '';
  const rows = (S.st?.list || []).map((s) => ({ id: s.id, w: wealth(s.id) })).filter((r) => r.w.total > 0).sort((a, b) => b.w.total - a.w.total).slice(0, 10);
  return `<section class="panel mk-rank" data-k="rk"><div class="ph"><b>${ic('crown')}부자 순위</b><small class="mut">총재산 = 현금 + 은행 + 주식</small></div>
    ${rows.length ? `<ol class="mk-rl">${rows.map((r, i) => `<li class="${r.id === me() ? 'me' : ''}"><i class="mono">${i + 1}</i><span>${gname(r.id)}</span>${G(r.w.total)}</li>`).join('')}</ol>` : '<p class="mut sm">아직 아무도 돈이 없어요.</p>'}</section>`;
}

// ---------- 상점 ----------
const SH = { g: 'all', c: '', q: '', sort: 'rec', mine: false };
act('mkCat', (d) => { SH.g = d.g || 'all'; SH.c = d.c || ''; refresh(); });
act('mkShMine', () => { SH.mine = !SH.mine; refresh(); });
document.addEventListener('input', (e) => { if (e.target.id === 'mksh-q') { SH.q = e.target.value; refresh(); } });
document.addEventListener('change', (e) => { if (e.target.id === 'mksh-sort') { SH.sort = e.target.value; refresh(); } });
// 가진 사람 수(지갑 보관함 기준, 시장 화면에서 받은 지갑들)
const ownersOf = (k) => Object.values(W()).filter((w) => w && !w.deleted && (+w.inv?.[k] || 0) > 0).length;
const demoOf = (x, pid) => {
  const nm = esc(pid ? nameOf(pid) : '이름');
  if (x.cat === 'icon' || x.cat === 'brand' || x.cat === 'special') return `<span class="mk-demo">${nm}${x.img ? `<img class="mki${x.lux ? ' mkb' : ''}" src="${esc(x.img)}" alt="">` : `<i class="mki e">${x.e}</i>`}</span>`;
  if (x.cat === 'color') return `<span class="mk-demo"><span class="mkn nc-${x.k.slice(3)}">${nm}</span></span>`;
  if (x.cat === 'frame') return `<span class="mk-demo fr mkf-${x.k.slice(3)}"><i></i>${nm}</span>`;
  return '';
};
function shopCard(x, k, pid) {
  const p = priceOf(x, k), have = pid && perm(x.k) && (owned(pid, x.k) || equipped(pid, x.k)), n = !perm(x.k) && pid ? +wal(pid)?.inv?.[x.k] || 0 : 0, t = tierOf(x), own = ownersOf(x.k);
  const short = pid ? Math.max(0, p - money(pid).avail) : 0;
  return `<div class="mk-sc t-${t} c-${x.cat}${have ? ' have' : ''}"><em class="mk-tier">${TIER_LB[t]}</em>${artItem(x, 'lg')}<b>${esc(x.n)}</b><p>${esc(x.d)}</p>${demoOf(x, pid)}
    <div class="mk-scm">${own ? `<span>${ic('users')}${own}명 보유</span>` : '<span class="mut">아직 아무도 없어요</span>'}${n ? `<span class="mk-hv">내 보관함 ${n}개</span>` : ''}</div>
    <div class="mk-pr">${G(p)}${have ? '<span class="tag ok">보유 중</span>' : `<button class="btn gold xs" data-a="mkBuy" data-k="${x.k}" ${short ? `title="${short.toLocaleString()} G 모자라요"` : ''}>${short ? `${ic('lock')}구매` : '구매'}</button>`}</div></div>`;
}
page('mshop', {
  keyed: true, title: '시장 · 상점',
  after: (en) => { after(en); const q = document.getElementById('mksh-q'); if (q && !q.value && SH.q) q.value = SH.q; const so = document.getElementById('mksh-sort'); if (so) so.value = SH.sort; },
  render() {
    if (closedFor()) return shell('');
    if (loading()) return shell('<div class="panel empty" data-k="ld">상점을 불러오는 중…</div>');
    const k = idx(), pid = me(), all = allShop().filter((x) => !x.off), q = SH.q.trim().toLowerCase();
    const inCat = (x) => (SH.g === 'all' || GRP_OF[x.cat] === SH.g) && (!SH.c || x.cat === SH.c);
    let items = all.filter((x) => inCat(x) && (!q || (x.n + x.d).toLowerCase().includes(q)) && (!SH.mine || !(pid && perm(x.k) && (owned(pid, x.k) || equipped(pid, x.k)))));
    const so = { rec: (a, b) => (b.lux ? 1 : 0) - (a.lux ? 1 : 0), low: (a, b) => a.p - b.p, high: (a, b) => b.p - a.p, pop: (a, b) => ownersOf(b.k) - ownersOf(a.k) }[SH.sort];
    if (so) items = [...items].sort(so);
    const cnt = (g, c) => all.filter((x) => (g === 'all' || GRP_OF[x.cat] === g) && (!c || x.cat === c)).length;
    const lux = all.filter((x) => x.lux).sort((a, b) => b.p - a.p);
    const showLux = SH.g === 'all' && !SH.c && !q && lux.length > 0; // 명품관: 명품(lux) 물건이 생기면 보임
    return shell(`<div class="mk-shopw" data-k="sw">
      <aside class="panel mk-tree"><div class="ph"><b>${ic('mshop')}분류</b></div>
        <button class="mk-tg ${SH.g === 'all' ? 'on' : ''}" data-a="mkCat" data-g="all">전체<em>${cnt('all')}</em></button>
        ${TREE.map(([g, gn, subs]) => `<button class="mk-tg ${SH.g === g && !SH.c ? 'on' : SH.g === g ? 'open' : ''}" data-a="mkCat" data-g="${g}">${gn}<em>${cnt(g)}</em></button>${subs.length > 1 ? `<div class="mk-ts ${SH.g === g ? 'open' : ''}">${subs.map(([c, cn]) => `<button class="${SH.c === c ? 'on' : ''}" data-a="mkCat" data-g="${g}" data-c="${c}">${cn}<em>${cnt(g, c)}</em></button>`).join('')}</div>` : ''}`).join('')}
      </aside>
      <div class="mk-shopr">
        ${showLux ? `<section class="mk-lux"><div class="mk-luxh"><small>NAEJEONPOT</small><b>명품관</b><span>사이트 어디서나 이름 옆에 붙는 한정 브랜드 아이콘</span></div><div class="mk-luxl">${lux.map((x) => `<button class="mk-luxi" data-a="mkCat" data-g="name" data-c="brand"><img src="${esc(x.img)}" alt="" width="56" height="56"><b>${esc(x.n.replace(' 아이콘', ''))}</b>${G(priceOf(x, k))}</button>`).join('')}</div></section>` : ''}
        <section class="panel mk-shop"><div class="ph"><b>${SH.g === 'all' ? '전체 상품' : esc(SH.c ? CAT_N[SH.c] : TREE.find((t) => t[0] === SH.g)?.[1] || '')}</b><span class="tag">${items.length}</span><span class="grow"></span><small class="mut">시세 지수 <b class="mono ${k > 1 ? 'up' : ''}">×${k.toFixed(2)}</b></small></div>
          ${items.length ? `<div class="mk-shopg">${items.map((x) => shopCard(x, k, pid)).join('')}</div>` : '<p class="mut mk-none">조건에 맞는 상품이 없어요</p>'}
          <p class="hint">기준 가격 × 시세 지수(0.9 + 0.1 × 모두의 평균 총재산 ÷ ${MK.REF.toLocaleString()}, ${MK.IDX_MIN}~${MK.IDX_MAX}). 수입: 승 ${MK.WIN} · 패 ${MK.LOSS} · 출석 ${MK.ATT}. 산 물건은 경매장에서 되팔 수 있어요.</p></section>
      </div></div>`, `<div class="mk-tool" data-k="tool"><label class="mk-srch">${ic('search')}<input class="inp" id="mksh-q" placeholder="상품 찾기" autocomplete="off"></label><select class="inp" id="mksh-sort" aria-label="정렬"><option value="rec">추천순</option><option value="pop">인기순</option><option value="low">낮은 가격</option><option value="high">높은 가격</option></select><button class="btn xs ${SH.mine ? 'gold' : 'ghost'}" data-a="mkShMine">${ic('eye')}보유 숨기기</button></div>`);
  },
});

// ---------- 경매장 ----------
// 물건: item(상점 물건, wallet.inv) · champ(챔피언) · skin(스킨) · shard(가챠 조각) — 가챠 물건은 gacha/{선수}
const champs = () => Object.fromEntries((S.champs || []).map((c) => [c.id, c]));
const tile = (id, num = 0) => `https://ddragon.leagueoflegends.com/cdn/img/champion/tiles/${id === 'Fiddlesticks' ? 'FiddleSticks' : id}_${num}.jpg`;
const TIER_N = { common: '일반', epic: '에픽', legendary: '전설', ultimate: '궁극', mythic: '신화', transcendent: '초월' };
export const itName = (it) => it.k === 'item' ? (shopBy(it.id)?.n || it.name || it.id) + (it.n > 1 ? ` ×${it.n}` : '') : it.k === 'champ' ? `${champs()[it.id]?.name || it.name || it.id} (챔피언)` : it.k === 'skin' ? (it.name || '스킨') : `가챠 조각 ×${it.n}`;
const itArt = (it, cls = '') => it.k === 'item' ? artItem(shopBy(it.id) || { e: it.e, img: it.img }, cls) : it.k === 'shard' ? `<span class="mk-art ${cls}"><i>💠</i><b>${it.n}</b></span>` : `<span class="mk-art img ${cls}"><img src="${tile(it.k === 'skin' ? it.c : it.id, it.k === 'skin' ? +it.num : 0)}" alt="" loading="lazy" decoding="async" width="56" height="56"></span>`;
const itKey = (it) => it.k === 'item' ? 'i:' + it.id : it.k === 'champ' ? 'c:' + it.id : it.k === 'skin' ? 's:' + it.id : 'sh';
const itKind = (it) => it.k === 'item' ? (perm(it.id) ? 'deco' : 'use') : it.k;
const KIND_N = { all: '전체', deco: '꾸미기', use: '사용 아이템', champ: '챔피언', skin: '스킨', shard: '조각' };
const minBid = (l) => (l.bid ? +l.bid.v + Math.max(10, Math.ceil(+l.bid.v * 0.05)) : +l.start);
const leftTxt = (ms) => { if (ms <= 0) return '마감'; const m = Math.ceil(ms / 60e3); return m < 60 ? `${m}분` : m < 1440 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${Math.floor(m / 1440)}일 ${Math.floor((m % 1440) / 60)}시간`; };
// 가챠 문서에서 꺼내기·넣기
function gTake(d, it) {
  const n = { ...d, champs: { ...(d.champs || {}) }, skins: { ...(d.skins || {}) }, shards: +d.shards || 0 };
  if (it.k === 'champ') { if ((+n.champs[it.id] || 0) < 1) return null; n.champs[it.id] -= 1; if (!n.champs[it.id]) delete n.champs[it.id]; }
  else if (it.k === 'skin') { const x = n.skins[it.id]; if (!x || (+x.n || 0) < 1) return null; if (x.n > 1) n.skins[it.id] = { ...x, n: x.n - 1 }; else delete n.skins[it.id]; }
  else if (it.k === 'shard') { if (n.shards < it.n) return null; n.shards -= it.n; }
  return n;
}
function gGive(d, it) {
  const n = { ...d, champs: { ...(d.champs || {}) }, skins: { ...(d.skins || {}) }, shards: +d.shards || 0 };
  if (it.k === 'champ') n.champs[it.id] = (+n.champs[it.id] || 0) + 1;
  else if (it.k === 'skin') { const x = n.skins[it.id]; n.skins[it.id] = x ? { ...x, n: (+x.n || 0) + 1 } : { n: 1, c: it.c, num: +it.num, name: it.name, tier: it.tier || '' }; }
  else if (it.k === 'shard') n.shards += it.n;
  return n;
}
// 물건 꺼내기(등록) · 넣기(낙찰·되돌림). 표시(esc·rcv)로 두 번 하지 않는다
async function escrow(pid, lid, it) {
  if (it.k === 'item') return wtx(pid, (w) => { if ((+w.inv?.[it.id] || 0) < it.n) throw new Error('물건이 모자라요'); if (equipped(pid, it.id) && +w.inv[it.id] <= it.n) throw new Error('달고 있는 꾸미기는 먼저 떼어 주세요'); return { ...w, inv: { ...w.inv, [it.id]: +w.inv[it.id] - it.n }, esc: { ...w.esc, [lid]: { it, at: Date.now() } } }; });
  return S.store.tx('gacha', pid, (d) => { if (!d) throw new Error('가챠 보관함이 없어요'); const n = gTake(d, it); if (!n) throw new Error('물건이 모자라요'); return { ...n, mkEsc: { ...(d.mkEsc || {}), [lid]: { it, at: Date.now() } } }; });
}
async function receive(pid, lid, it) {
  if (it.k === 'item') return S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; if (w.rcv?.[lid]) return null; return { ...w, inv: { ...w.inv, [it.id]: (+w.inv?.[it.id] || 0) + it.n }, rcv: { ...prune(w.rcv), [lid]: dayNo() } }; });
  return S.store.tx('gacha', pid, (d0) => { const d = d0 || { pid, used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] }; if (d.mkRcv?.[lid]) return null; return { ...gGive(d, it), mkRcv: { ...prune(d.mkRcv), [lid]: dayNo() } }; });
}
// 내가 낼 수 있는 물건 목록(보관함 + 가챠)
async function sources(pid) {
  await loadChamps().catch(() => {});
  const w = wal(pid) || {}, out = [], C = champs(), p = S.store.data.players?.[pid] || {};
  for (const [k, n] of Object.entries(w.inv || {})) { const x = shopBy(k); if (!x || (+n || 0) < 1) continue; const lock = equipped(pid, k) && +n <= 1; out.push({ it: { k: 'item', id: k, n: 1, name: x.n }, max: perm(k) ? 1 : +n, why: lock ? '달고 있어요 (먼저 떼기)' : '' }); }
  const g = await S.store.get('gacha', pid).catch(() => null);
  if (g) {
    for (const [id, n] of Object.entries(g.champs || {})) { const c = C[id]; if (!c || (+n || 0) < 1) continue; const lock = +n <= 1 && p.champ === c.name; out.push({ it: { k: 'champ', id, n: 1, name: c.name }, max: 1, why: lock ? '선수 카드에 쓰는 중' : '' }); }
    for (const [sid, x] of Object.entries(g.skins || {})) { if (!x || (+x.n || 0) < 1) continue; const c = C[x.c]; const lock = +x.n <= 1 && p.skin?.champ === c?.name && +p.skin?.num === +x.num; out.push({ it: { k: 'skin', id: sid, c: x.c, num: +x.num, name: x.name || '스킨', tier: x.tier || '', n: 1 }, max: 1, why: lock ? '선수 카드에 쓰는 중' : '' }); }
    if ((+g.shards || 0) > 0) out.push({ it: { k: 'shard', n: 1 }, max: +g.shards, why: '' });
  }
  return out;
}
const myOpen = (pid) => LST().filter((l) => l.by === pid && lstate(l).k === 'open').length;
act('mkSell', () => spend(async (pid) => {
  if (myOpen(pid) >= MK.LIST_MAX) throw new Error(`동시에 ${MK.LIST_MAX}개까지만 올릴 수 있어요`);
  const list = await sources(pid);
  if (!list.length) throw new Error('올릴 물건이 없어요. 상점에서 사거나 가챠에서 뽑아 보세요');
  SELL.list = list; SELL.i = list.findIndex((x) => !x.why);
  modal(sellHTML(), 'mk-sheet mk-sellw');
}));
const SELL = { list: [], i: -1, q: '' };
function sellHTML() {
  const f = SELL.q.trim(), rows = SELL.list.map((x, i) => ({ x, i })).filter(({ x }) => !f || itName(x.it).includes(f));
  const cur = SELL.list[SELL.i];
  return `${mh('경매 올리기')}<input class="inp" id="mksell-q" placeholder="물건 찾기" value="${esc(SELL.q)}" autocomplete="off">
    <div class="mk-src">${rows.map(({ x, i }) => `<button class="mk-srcit ${i === SELL.i ? 'on' : ''}" data-a="mkSellPick" data-i="${i}" ${x.why ? `disabled title="${esc(x.why)}"` : ''}>${itArt(x.it, 'sm')}<span><b>${esc(itName({ ...x.it, n: 1 }))}</b><small>${x.why ? esc(x.why) : x.max > 1 ? `${x.max}개 보유` : KIND_N[itKind(x.it)]}</small></span></button>`).join('') || '<p class="mut sm">찾는 물건이 없어요</p>'}</div>
    ${cur ? `<form id="mksell" class="mk-sellf">
      ${cur.max > 1 ? `<label class="fld"><span>수량 <small class="mut">(최대 ${cur.max})</small></span><input class="inp" name="n" type="number" min="1" max="${cur.max}" value="1"></label>` : ''}
      <label class="fld"><span>시작가</span><input class="inp" name="start" type="number" min="${MK.MIN_START}" step="10" value="${recentPrice(itKey(cur.it)) || 1000}" required></label>
      <label class="fld"><span>즉시 구매가 <small class="mut">(비우면 없음)</small></span><input class="inp" name="buy" type="number" min="${MK.MIN_START}" step="10" placeholder="없음"></label>
      <label class="fld"><span>기간</span><select class="inp" name="dur">${MK.DURS.map((h) => `<option value="${h}" ${h === 24 ? 'selected' : ''}>${h}시간</option>`).join('')}</select></label>
      <p class="hint">팔리면 판매 수수료 ${MK.FEE * 100}%를 떼고 받아요. 입찰이 없으면 언제든 취소할 수 있고, 안 팔리면 물건이 그대로 돌아와요.${recentPrice(itKey(cur.it)) ? ` 최근 거래가 ${gtxt(recentPrice(itKey(cur.it)))}` : ''}</p>
      <button class="btn pri block">경매 올리기</button></form>` : '<p class="mut sm">올릴 물건을 골라 주세요</p>'}`;
}
const resell = () => { const el = document.querySelector('#modal.on .mk-sellw'); if (!el) return; const q = document.getElementById('mksell-q'), pos = q?.selectionStart; el.innerHTML = sellHTML(); const nq = document.getElementById('mksell-q'); if (q && document.activeElement !== nq && SELL.focus) { nq.focus(); try { nq.setSelectionRange(pos, pos); } catch {} } };
act('mkSellPick', (d) => { SELL.i = +d.i; SELL.focus = false; resell(); });
document.addEventListener('input', (e) => { if (e.target.id === 'mksell-q') { SELL.q = e.target.value; SELL.focus = true; resell(); } });
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'mksell') return;
  e.preventDefault();
  const f = new FormData(e.target), cur = SELL.list[SELL.i]; if (!cur) return;
  const n = Math.max(1, Math.min(cur.max, Math.floor(+f.get('n') || 1))), start = Math.floor(+f.get('start') || 0), buy = Math.floor(+f.get('buy') || 0), dur = MK.DURS.includes(+f.get('dur')) ? +f.get('dur') : 24;
  if (start < MK.MIN_START) return toast(`시작가는 ${MK.MIN_START} G 이상이어야 해요`);
  if (buy && buy < start) return toast('즉시 구매가는 시작가보다 커야 해요');
  spend(async (pid) => {
    if (myOpen(pid) >= MK.LIST_MAX) throw new Error(`동시에 ${MK.LIST_MAX}개까지만 올릴 수 있어요`);
    const it = { ...cur.it, n }, lid = uid(), now = xnow();
    await escrow(pid, lid, it);
    try { await S.store.put('mlist', lid, { at: now, by: pid, it, start, buy, end: now + dur * H_MS, bid: null, nb: 0, bh: [], st: 'open', bought: null, ann: false, got: false, fin: false, upto: 9e15, deleted: false }); }
    catch (er) { await receive(pid, 'x' + lid, it).catch(() => {}); throw new Error('올리지 못해 물건을 돌려드렸어요: ' + (er.code || er.message)); }
    closeModal(); toast(`'${itName(it)}' 경매를 올렸어요 (${dur}시간)`);
  });
});
act('mkBid', (d) => spend(async (pid) => {
  const l = S.store.data.mlist?.[d.id]; if (!l) throw new Error('없는 경매예요');
  if (l.by === pid) throw new Error('내 경매에는 입찰할 수 없어요');
  if (l.bid?.p === pid) throw new Error('이미 최고 입찰자예요');
  const min = minBid(l), v = Math.floor(+prompt(`입찰 금액 (최소 ${gtxt(min)}${+l.buy ? ` · 즉시 구매가 ${gtxt(l.buy)}` : ''})`, String(min)) || 0);
  if (!v) return;
  if (v < min) throw new Error(`최소 ${gtxt(min)} 이상 불러야 해요`);
  if (+l.buy && v >= +l.buy) return buyNow(pid, l.id);
  if (money(pid).avail < v) throw new Error('쓸 수 있는 돈이 모자라요');
  await S.store.tx('mlist', l.id, (x) => {
    const now = xnow(); if (!x || lstate(x, now).k !== 'open') throw new Error('이미 끝난 경매예요');
    if (x.bid?.p === pid) throw new Error('이미 최고 입찰자예요');
    if (v < minBid(x)) throw new Error(`그사이 더 높은 입찰이 있었어요 (최소 ${gtxt(minBid(x))})`);
    return { ...x, bid: { p: pid, v, at: now }, nb: (+x.nb || 0) + 1, bh: [{ p: pid, v, at: now }, ...(x.bh || [])].slice(0, 10), end: +x.end - now < MK.SNIPE ? now + MK.SNIPE : +x.end };
  });
  toast(`${gtxt(v)}에 입찰했어요. 더 높은 입찰이 나오면 돈은 바로 풀려요`);
}));
act('mkBuyNow', (d) => spend(async (pid) => { const l = S.store.data.mlist?.[d.id]; if (!l) throw new Error('없는 경매예요'); if (!confirm(`'${itName(l.it)}'을(를) ${gtxt(l.buy)}에 바로 살까요?`)) return; await buyNow(pid, l.id); }));
async function buyNow(pid, id) {
  const l = S.store.data.mlist?.[id]; if (!l || !+l.buy) throw new Error('즉시 구매가 없는 경매예요');
  if (l.by === pid) throw new Error('내 경매는 살 수 없어요');
  const holdHere = l.bid?.p === pid ? +l.bid.v : 0;
  if (money(pid).avail + holdHere < +l.buy) throw new Error('쓸 수 있는 돈이 모자라요');
  await S.store.tx('mlist', id, (x) => { const now = xnow(); if (!x || lstate(x, now).k !== 'open') throw new Error('이미 끝난 경매예요'); return { ...x, bought: { p: pid, v: +x.buy, at: now }, ann: true }; });
  announce({ ...l, bought: { p: pid, v: +l.buy } }, true);
  toast(`'${itName(l.it)}'을(를) 샀어요!`); burst(innerWidth / 2, innerHeight / 3, 60, ['#f6e3a8', '#d9a441', '#fff']);
  settle();
}
act('mkCancel', (d) => spend(async (pid) => {
  const l = S.store.data.mlist?.[d.id]; if (!l || l.by !== pid) throw new Error('내 경매가 아니에요');
  if (l.bid) throw new Error('입찰이 있으면 취소할 수 없어요');
  if (!confirm(`'${itName(l.it)}' 경매를 내릴까요? 물건은 보관함으로 돌아와요`)) return;
  await S.store.tx('mlist', l.id, (x) => { if (!x || lstate(x).k !== 'open' || x.bid) throw new Error('이미 입찰이 있거나 끝난 경매예요'); return { ...x, st: 'cancel', end: xnow() }; });
  toast('경매를 내렸어요'); settle();
}));
// 채팅 알림(팔렸을 때 한 번): 즉시 구매는 산 사람이, 마감 낙찰은 그 뒤 처음 본 사람이 ann 표시와 함께 올린다
function announce(l, now) { const s = lstate(l); if (s.k !== 'sold') return; sysChat(`🏷️ 경매장 · ${nameOf(l.by)}님의 '${itName(l.it)}' → ${nameOf(s.p)}님이 ${gtxt(s.v)}에 ${now ? '즉시 구매' : '낙찰'}했어요`); }
// 정산: 내 몫(돈 반영·물건 받기), 끝난 경매 알림·마무리(fin), 등록하다 멈춘 물건 되돌리기. 시장 화면을 볼 때 한 번씩
const ST = { busy: false, at: 0 };
export async function settle() {
  if (!live() || ST.busy || !S.store.loaded('mlist') || !S.store.loaded('wallet')) return;
  ST.busy = true; ST.at = Date.now();
  const pid = me(), now = xnow();
  try {
    for (const l of LST()) {
      if (l.fin) continue;
      const s = lstate(l, now); if (s.k === 'open') continue;
      // 알림
      if (s.k === 'sold' && !l.ann) { let ok = false; await S.store.tx('mlist', l.id, (x) => { if (!x || x.ann) return null; ok = true; return { ...x, ann: true }; }).catch(() => {}); if (ok) announce(l, false); }
      // 내 돈
      if (pid && s.k === 'sold' && (l.by === pid || s.p === pid) && !wal(pid)?.done?.[l.id]) {
        const delta = (l.by === pid ? s.v - fee(s.v) : 0) - (s.p === pid ? s.v : 0);
        await S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; if (w.done?.[l.id]) return null; const esc2 = { ...(w.esc || {}) }; delete esc2[l.id]; return { ...w, adj: (+w.adj || 0) + delta, done: { ...prune(w.done, 120), [l.id]: dayNo() }, esc: esc2, log: logPush(w, { k: l.by === pid ? 'asell' : 'abuy', v: delta, n: itName(l.it) }) }; }).catch((e) => console.warn(e));
      }
      // 내 물건(낙찰자 또는 되돌려 받는 판매자)
      const to = s.k === 'sold' ? s.p : l.by;
      if (pid && to === pid && !l.got) { try { await receive(pid, l.id, l.it); await S.store.patch('mlist', l.id, { got: true }); if (s.k === 'sold') toast(`경매로 산 '${itName(l.it)}'이(가) 보관함에 들어왔어요`); } catch (e) { console.warn(e); } }
    }
    // 마무리: 양쪽 정산·물건 전달이 끝난 경매는 fin(7일 뒤부터 구독에서 빠짐)
    for (const l of LST()) {
      if (l.fin) continue; const s = lstate(l, now); if (s.k === 'open') continue;
      const ok = s.k === 'sold' ? l.got && !!wal(l.by)?.done?.[l.id] && !!wal(s.p)?.done?.[l.id] : l.got;
      if (ok) await S.store.tx('mlist', l.id, (x) => (x && !x.fin ? { ...x, fin: true, upto: Date.now() } : null)).catch(() => {});
    }
    // 등록하다 멈춘 물건(경매 문서가 안 생김): 3분 지나면 되돌림. 경매 문서가 있으면 표시만 지움(3일 넘은 표시는 되돌리지 않고 지움)
    if (pid) {
      const w = wal(pid), ids = new Set(Object.keys(S.store.data.mlist || {}));
      const es0 = Object.entries(w?.esc || {}).filter(([lid, e]) => ids.has(lid) || Date.now() - +e.at > 180e3);
      if (es0.length) await S.store.tx('wallet', pid, (w0) => {
        if (!w0?.esc) return null; const es = { ...w0.esc }, inv = { ...(w0.inv || {}) }; let ch = false;
        for (const [lid, e] of es0) { if (!es[lid]) continue; if (!ids.has(lid) && Date.now() - +e.at < 3 * D_MS) inv[e.it.id] = (+inv[e.it.id] || 0) + e.it.n; delete es[lid]; ch = true; }
        return ch ? { ...w0, inv, esc: es } : null;
      }).catch(() => {});
      await gEscCheck(pid, ids);
    }
  } finally { ST.busy = false; }
}
// 가챠 물건 등록이 멈췄을 때: gacha.mkEsc 에 남아 있고 경매 문서가 없으면 3분 뒤 되돌림(가챠 문서는 30분에 한 번만 확인)
const GE = {};
async function gEscCheck(pid, ids) {
  if (GE[pid] && Date.now() - GE[pid] < 30 * 60e3) return;
  GE[pid] = Date.now();
  const d = await S.store.get('gacha', pid).catch(() => null); if (!d?.mkEsc) return;
  const stale = Object.entries(d.mkEsc).filter(([lid, e]) => ids.has(lid) || Date.now() - +e.at > 180e3);
  if (!stale.length) return;
  await S.store.tx('gacha', pid, (x) => { if (!x) return null; let n = { ...x }; const es = { ...(x.mkEsc || {}) }; let ch = false; for (const [lid, e] of stale) { if (!es[lid]) continue; if (!ids.has(lid) && Date.now() - +e.at < 3 * D_MS) n = gGive(n, e.it); delete es[lid]; ch = true; } return ch ? { ...n, mkEsc: es } : null; }).catch(() => {});
}
const recentPrice = (key) => { const xs = LST().filter((l) => itKey(l.it) === key && lstate(l).k === 'sold').map((l) => lstate(l).v / Math.max(1, l.it.n || 1)); return xs.length ? Math.round(xs.slice(-5).reduce((a, b) => a + b, 0) / Math.min(5, xs.length) / 10) * 10 : 0; };

// ---------- 화면 공통 ----------
const PAGES = ['market', 'mshop', 'mauc', 'mbank', 'mstock'];
const onMk = () => PAGES.includes(S.page);
function needData() { S.store.need('wallet'); S.store.need('mlist'); S.store.need('mkt'); }
let TMR = 0;
function arm() {
  if (TMR) return;
  TMR = setInterval(() => { if (!onMk()) { clearInterval(TMR); TMR = 0; return; } if (document.hidden) return; settle(); stockTick(); refresh(); }, 30e3);
}
const closedFor = () => !mkOpen() && !isAdmin();
const closedHTML = () => `<div class="panel empty mk-closed" data-k="c"><span class="mk-cl-ic">${ic('coin')}</span><small class="mk-k">NAEJEONPOT MARKET</small><h2>시장 준비 중</h2><p class="mut">상점 · 경매장 · 은행 · 주식이 곧 열려요.<br>내전에서 이기고 출석해서 모은 돈으로 꾸미기와 특별한 아이템을 살 수 있어요.</p><button class="btn ghost xs" data-a="mkOpen" data-v="1">${ic('shield')}관리자 열기</button></div>`;
const adminBar = () => mkOpen()
  ? (isAdmin() ? `<div class="mk-adm on" data-k="adm">${ic('shield')}<span><b>시장 공개 중</b> · ${cfg().openAt ? `${fmtDT(+cfg().openAt)}부터 수입 계산` : ''}</span><span class="grow"></span><button class="btn ghost xs" data-a="mkOpen" data-v="0">비공개로 돌리기</button></div>` : '')
  : `<div class="mk-adm" data-k="adm">${ic('shield')}<span><b>아직 비공개</b> · 관리자만 미리 보고 있어요(다른 사람에겐 '준비 중'). 열기 전에는 돈이 생기거나 쓰이지 않아요</span><span class="grow"></span><button class="btn gold xs" data-a="mkOpen" data-v="1">시장 열기</button></div>`;
act('mkOpen', (d) => needAdmin(async () => {
  const on = d.v === '1', c = cfg();
  if (!confirm(on ? `시장을 열까요?\n${c.openAt ? '처음 연 시각 이후의 경기 수입은 그대로 이어져요.' : '지금부터 경기 승패·출석으로 돈이 쌓이기 시작해요(모두 0 G에서 시작).'}\n2일 동안 접속하면 시장 안내 공지가 떠요.` : '시장을 다시 비공개로 돌릴까요?\n가진 돈·물건은 그대로고, 다시 열면 이어져요.')) return;
  const now = Date.now();
  await S.store.patch('meta', 'settings', { market: { ...c, open: on, at: now, ...(on && !c.openAt ? { openAt: now } : {}), ...(on ? { popAt: now } : {}) } });
  if (on) sysChat('🪙 시장이 열렸어요! 메뉴 즐길 거리 > 시장에서 출석 체크하고, 상점·경매장·은행·주식을 둘러보세요');
  toast(on ? '시장을 열었어요' : '비공개로 돌렸어요'); refresh();
}));
function walletBar() {
  const pid = me();
  if (!pid) return `<div class="mk-bar out" data-k="bar">${ic('lock')}<span>로그인한 선수만 지갑을 쓸 수 있어요(관리자 입장은 보기만)</span></div>`;
  const w = wealth(pid), un = unlocked();
  return `<div class="mk-bar" data-k="bar"><span class="mk-me">${gname(pid)}</span>
    <span class="mk-bv"><small>쓸 수 있는 돈</small>${G(w.avail)}</span>${w.hold ? `<span class="mk-bv sub"><small>입찰로 묶임</small>${G(w.hold)}</span>` : ''}
    <span class="mk-bv sub"><small>총재산</small>${G(w.total)}</span><span class="grow"></span>
    ${live() ? `<button class="btn ${attDone(pid) ? 'ghost' : 'gold'} xs" data-a="mkAtt" ${attDone(pid) ? 'disabled' : ''}>${ic('cal')}${attDone(pid) ? '출석 완료' : `출석 +${MK.ATT}`}</button>` : ''}
    <button class="btn xs ${un ? 'mk-un' : ''}" data-a="${un ? 'mkLock' : 'mkUnlock'}" title="${un ? '누르면 지갑을 잠가요' : '돈을 쓰려면 PIN으로 지갑을 열어요(10분)'}">${ic(un ? 'unlock' : 'lock')}${un ? '지갑 열림' : '지갑 잠김'}</button></div>`;
}
const shell = (body) => { needData(); arm(); return closedFor() ? closedHTML() : adminBar() + walletBar() + body; };
const after = (entering) => { if (closedFor()) return; settle(); stockTick(); if (entering) loadChamps().then(() => onMk() && refresh()).catch(() => {}); };
const loading = () => !S.store.loaded('wallet') || !S.store.loaded('mlist') || !S.store.loaded('mkt');
const LOG_N = { att: '출석', buy: '상점 구매', use: '아이템 사용', refund: '아이템 돌려받음', bank: '은행 맡김', bankout: '은행 찾음', sbuy: '주식 매수', ssell: '주식 매도', asell: '경매 판매', abuy: '경매 낙찰', adm: '관리자 조정' };

// ---------- 내 지갑 ----------
page('market', {
  keyed: true, title: '시장 · 내 지갑',
  after,
  render() {
    if (closedFor()) return shell('');
    const pid = me();
    if (!pid) return shell(rankHTML());
    if (loading()) return shell('<div class="panel empty" data-k="ld">지갑을 불러오는 중…</div>');
    const w = wealth(pid), inc = income(pid), wl = wal(pid) || {}, at = wl.att || {}, inv = Object.entries(wl.inv || {}).filter(([k, n]) => +n > 0 && shopBy(k)), mk = mkOf(pid);
    const permI = inv.filter(([k]) => perm(k)), useI = inv.filter(([k]) => !perm(k));
    return shell(`<div class="mk-grid" data-k="g">
      <section class="panel mk-sum" data-k="sum"><div class="ph"><b>${ic('coin')}내 자산</b><small class="mut">시세 지수 ${idx().toFixed(2)}</small></div>
        <div class="mk-kv">
          <div class="mk-big"><small>보유 현금</small>${G(w.cash)}</div>
          <div><small>쓸 수 있는 돈</small>${G(w.avail)}</div><div><small>은행</small>${G(w.bank)}</div><div><small>주식 평가</small>${G(w.stock)}</div><div class="tot"><small>총재산</small>${G(w.total)}</div>
        </div>
        <ul class="mk-inc"><li><span>승리 ${inc.w}판 × ${MK.WIN}</span>${G(inc.w * MK.WIN)}</li><li><span>패배 ${inc.l}판 × ${MK.LOSS}</span>${G(inc.l * MK.LOSS)}</li><li><span>출석 ${+at.n || 0}일 · ${+at.d >= dayNo() - 1 ? +at.s || 0 : 0}일 연속</span><small class="mut">7일 연속마다 +${MK.STREAK_BONUS}</small></li>${w.pend ? `<li><span>경매 정산 대기</span>${G(w.pend)}</li>` : ''}${w.hold ? `<li><span>입찰로 묶인 돈</span>${G(-w.hold)}</li>` : ''}</ul>
      </section>
      <section class="panel mk-deco" data-k="deco"><div class="ph"><b>${ic('star')}내 꾸미기</b><small class="mut">모두에게 보여요</small></div>
        <div class="mk-prev">${gname(pid)}${mk.t && +mk.tu > Date.now() ? `<em class="mk-ttl">${esc(mk.t)}</em>` : ''}</div>
        <ul class="mk-eq">${[['ic', '이름 아이콘'], ['nc', '이름 색'], ['fr', '카드 테두리']].map(([sl, n]) => { const k = mk[sl] ? `${sl}:${mk[sl]}` : '', x = k && shopBy(k); return `<li><small>${n}</small><span>${x ? esc(x.n) : '<span class="mut">없음</span>'}</span>${x ? `<button class="btn ghost xs" data-a="mkEquip" data-k="${k}" data-off="1">떼기</button>` : ''}</li>`; }).join('')}
          <li><small>칭호</small><span>${mk.t && +mk.tu > Date.now() ? `「${esc(mk.t)}」 <small class="mut">~${fmtDT(+mk.tu)}</small>` : '<span class="mut">없음</span>'}</span></li>
          <li><small>라이벌</small><span>${mk.rv && +mk.ru > Date.now() ? `${gname(mk.rv)} <small class="mut">~${fmtDT(+mk.ru)}</small>` : '<span class="mut">없음</span>'}</span></li></ul>
      </section>
      <section class="panel mk-inv" data-k="inv"><div class="ph"><b>${ic('gacha')}보관함</b><span class="tag">${inv.length}종</span><span class="grow"></span><a class="btn xs" href="#/mshop">상점 가기</a></div>
        ${inv.length ? `<div class="mk-items">${[...permI, ...useI].map(([k, n]) => { const x = shopBy(k), eq = equipped(pid, k); return `<div class="mk-it">${artItem(x)}<div><b>${esc(x.n)}${perm(k) ? '' : ` <em class="mono">×${n}</em>`}</b><p>${esc(x.d)}</p></div>${perm(k) ? (eq ? '<span class="tag ok">달고 있음</span>' : `<button class="btn gold xs" data-a="mkEquip" data-k="${k}">달기</button>`) : `<button class="btn gold xs" data-a="mkUse" data-k="${k}">쓰기</button>`}</div>`; }).join('')}</div>` : '<p class="mut sm">아직 산 물건이 없어요.</p>'}
      </section>
      <section class="panel mk-log" data-k="log"><div class="ph"><b>${ic('scroll')}최근 기록</b><small class="mut">최근 40개 · 경기 수입은 위 표에서</small></div>
        ${(wl.log || []).length ? `<ul class="mk-lg">${wl.log.map((l) => `<li><small>${fmtDT(l.at)}</small><span>${LOG_N[l.k] || l.k}${l.n ? ` · ${esc(l.n)}` : ''}${l.s ? ` · ${l.s}일 연속` : ''}${l.why ? ` · ${esc(l.why)}` : ''}</span>${l.v ? `<b class="mono ${l.v > 0 ? 'up' : 'dn'}">${l.v > 0 ? '+' : ''}${Math.round(l.v).toLocaleString()}</b>` : ''}</li>`).join('')}</ul>` : '<p class="mut sm">아직 기록이 없어요. 오늘 출석부터 해 보세요!</p>'}
      </section>
      ${rankHTML()}
    </div>`);
  },
});
function rankHTML() {
  if (loading()) return '';
  const rows = (S.st?.list || []).map((s) => ({ id: s.id, w: wealth(s.id) })).filter((r) => r.w.total > 0).sort((a, b) => b.w.total - a.w.total).slice(0, 10);
  return `<section class="panel mk-rank" data-k="rk"><div class="ph"><b>${ic('crown')}부자 순위</b><small class="mut">총재산 = 현금 + 은행 + 주식</small></div>
    ${rows.length ? `<ol class="mk-rl">${rows.map((r, i) => `<li class="${r.id === me() ? 'me' : ''}"><i class="mono">${i + 1}</i><span>${gname(r.id)}</span>${G(r.w.total)}</li>`).join('')}</ol>` : '<p class="mut sm">아직 아무도 돈이 없어요.</p>'}</section>`;
}

// ---------- 상점 ----------
const SH = { cat: 'all' };
act('mkCat', (d) => { SH.cat = d.c; refresh(); });
page('mshop', {
  keyed: true, title: '시장 · 상점',
  after,
  render() {
    if (closedFor()) return shell('');
    if (loading()) return shell('<div class="panel empty" data-k="ld">상점을 불러오는 중…</div>');
    const k = idx(), pid = me(), items = allShop().filter((x) => !x.off && (SH.cat === 'all' || x.cat === SH.cat));
    return shell(`<section class="panel mk-shop" data-k="shop"><div class="ph"><b>${ic('gshop')}상점</b><small class="mut">가격은 모두의 총재산에 따라 바뀌어요 · 지금 시세 지수 <b class="mono ${k > 1 ? 'up' : ''}">${k.toFixed(2)}</b></small></div>
      <div class="seg mk-cats">${['all', 'icon', 'color', 'frame', 'use'].map((c) => `<button class="${SH.cat === c ? 'on' : ''}" data-a="mkCat" data-c="${c}">${c === 'all' ? '전체' : CAT_N[c]}</button>`).join('')}</div>
      <div class="mk-shopg">${items.map((x) => { const p = priceOf(x, k), have = pid && perm(x.k) && (owned(pid, x.k) || equipped(pid, x.k)); return `<div class="mk-sc c-${x.cat}">${artItem(x, 'lg')}<b>${esc(x.n)}</b><p>${esc(x.d)}</p>${x.cat === 'icon' ? `<span class="mk-demo">${esc(pid ? nameOf(pid) : '이름')} ${x.img ? `<img class="mki" src="${esc(x.img)}" alt="">` : `<i class="mki">${x.e}</i>`}</span>` : x.cat === 'color' ? `<span class="mk-demo"><span class="mkn nc-${x.k.slice(3)}">${esc(pid ? nameOf(pid) : '이름')}</span></span>` : ''}<div class="mk-pr">${G(p)}${have ? '<span class="tag ok">보유</span>' : `<button class="btn gold xs" data-a="mkBuy" data-k="${x.k}">사기</button>`}</div></div>`; }).join('')}</div>
      <p class="hint">기준 가격은 내전 약 20일치 수입이에요(승 ${MK.WIN} · 패 ${MK.LOSS} · 출석 ${MK.ATT}). 시세 지수 = 0.9 + 0.1 × (모두의 평균 총재산 ÷ ${MK.REF.toLocaleString()}), ${MK.IDX_MIN}~${MK.IDX_MAX}. 산 물건은 경매장에서 다른 사람에게 팔 수도 있어요.</p></section>`);
  },
});

// ---------- 경매장 ----------
const AU = { tab: 'all', kind: 'all', sort: 'end', q: '' };
act('mkAuTab', (d) => { AU.tab = d.t; refresh(); });
act('mkAuKind', (d) => { AU.kind = d.k; refresh(); });
act('mkAuSort', (d) => { AU.sort = d.s; refresh(); });
document.addEventListener('input', (e) => { if (e.target.id === 'mkau-q') { AU.q = e.target.value; refresh(); } });
function aucCard(l, now, pid) {
  const s = lstate(l, now), cur = l.bid ? +l.bid.v : +l.start, mine = l.by === pid, top = l.bid?.p === pid;
  const left = +l.end - now;
  return `<div class="mk-ac k-${itKind(l.it)} ${s.k}${top ? ' top' : ''}${mine ? ' mine' : ''}">${itArt(l.it)}
    <div class="mk-acb"><b>${esc(itName(l.it))}</b><small>${gname(l.by)}${l.it.k === 'skin' && TIER_N[l.it.tier] ? ` · <span class="tier t-${esc(l.it.tier)}">${TIER_N[l.it.tier]}</span>` : ''}</small>
      <div class="mk-acp"><span><small>${s.k === 'open' ? (l.bid ? `현재가 · 입찰 ${+l.nb || 0}` : '시작가') : s.k === 'sold' ? (l.bought ? '즉시 구매' : '낙찰가') : (l.st === 'cancel' ? '취소됨' : '유찰')}</small>${G(s.k === 'sold' ? s.v : cur)}</span>${+l.buy && s.k === 'open' ? `<span><small>즉시 구매</small>${G(l.buy)}</span>` : ''}</div>
      <div class="mk-acf">${s.k === 'open' ? `<span class="mk-left ${left < 10 * 60e3 ? 'soon' : ''}">${ic('clock')}${leftTxt(left)}</span>` : s.k === 'sold' ? `<span class="mut sm">${gname(s.p)} · ${fmtDT(l.bought?.at || +l.end)}</span>` : `<span class="mut sm">${fmtDT(+l.end)}</span>`}<span class="grow"></span>
        ${s.k !== 'open' ? '' : mine ? (l.bid ? '<span class="tag">입찰 있음</span>' : `<button class="btn ghost xs" data-a="mkCancel" data-id="${l.id}">내리기</button>`) : `${top ? '<span class="tag ok">최고 입찰</span>' : `<button class="btn xs" data-a="mkBid" data-id="${l.id}">입찰</button>`}${+l.buy ? `<button class="btn gold xs" data-a="mkBuyNow" data-id="${l.id}">즉시 구매</button>` : ''}`}</div>
      ${s.k === 'open' && (l.bh || []).length ? `<details class="mk-bh"><summary>입찰 기록 ${(l.bh || []).length}</summary><ul>${l.bh.map((b) => `<li>${gname(b.p)} <b class="mono">${(+b.v).toLocaleString()}</b> <small>${fmtDT(b.at)}</small></li>`).join('')}</ul></details>` : ''}</div></div>`;
}
page('mauc', {
  keyed: true, title: '시장 · 경매장',
  after,
  render() {
    if (closedFor()) return shell('');
    if (loading()) return shell('<div class="panel empty" data-k="ld">경매장을 불러오는 중…</div>');
    const now = xnow(), pid = me(), all = LST();
    let rows = all.filter((l) => {
      const s = lstate(l, now);
      if (AU.tab === 'all') return s.k === 'open';
      if (AU.tab === 'mine') return l.by === pid;
      if (AU.tab === 'bids') return (l.bh || []).some((b) => b.p === pid) || (s.k === 'sold' && s.p === pid);
      return s.k === 'sold';
    }).filter((l) => (AU.kind === 'all' || itKind(l.it) === AU.kind) && (!AU.q.trim() || itName(l.it).includes(AU.q.trim())));
    const cur = (l) => (l.bid ? +l.bid.v : +l.start);
    rows.sort(AU.tab === 'done' ? (a, b) => (b.bought?.at || +b.end) - (a.bought?.at || +a.end) : AU.sort === 'new' ? (a, b) => b.at - a.at : AU.sort === 'low' ? (a, b) => cur(a) - cur(b) : AU.sort === 'high' ? (a, b) => cur(b) - cur(a) : (a, b) => { const x = lstate(a, now).k === 'open', y = lstate(b, now).k === 'open'; return x !== y ? (x ? -1 : 1) : x ? a.end - b.end : b.end - a.end; });
    const openN = all.filter((l) => lstate(l, now).k === 'open').length;
    return shell(`<section class="panel mk-au" data-k="au"><div class="ph"><b>${ic('auction')}경매장</b><span class="tag">진행 중 ${openN}</span><span class="grow"></span>${pid ? `<button class="btn gold xs" data-a="mkSell">${ic('plus')}경매 올리기 <small>(${myOpen(pid)}/${MK.LIST_MAX})</small></button>` : ''}</div>
      <div class="seg mk-tabs">${[['all', '진행 중'], ['mine', '내 판매'], ['bids', '내 입찰'], ['done', '거래 완료']].map(([t, n]) => `<button class="${AU.tab === t ? 'on' : ''}" data-a="mkAuTab" data-t="${t}">${n}</button>`).join('')}</div>
      <div class="mk-filt"><div class="seg">${Object.entries(KIND_N).map(([k, n]) => `<button class="${AU.kind === k ? 'on' : ''}" data-a="mkAuKind" data-k="${k}">${n}</button>`).join('')}</div>
        <input class="inp" id="mkau-q" placeholder="물건 이름 찾기" value="${esc(AU.q)}" autocomplete="off">${AU.tab === 'done' ? '' : `<select class="inp" data-c="mkAuSort">${[['end', '마감 임박'], ['new', '최신'], ['low', '낮은 가격'], ['high', '높은 가격']].map(([s, n]) => `<option value="${s}" ${AU.sort === s ? 'selected' : ''}>${n}</option>`).join('')}</select>`}</div>
      ${rows.length ? `<div class="mk-acg">${rows.map((l) => aucCard(l, now, pid)).join('')}</div>` : `<p class="mut mk-none">${AU.tab === 'all' ? '진행 중인 경매가 없어요. 첫 경매를 올려 보세요!' : '해당하는 경매가 없어요.'}</p>`}
    </section>
    <section class="panel mk-rules" data-k="ru"><div class="ph"><b>${ic('scroll')}경매장 규칙</b></div><ul class="mk-ul">
      <li><b>올릴 수 있는 것</b> 상점 물건(꾸미기는 떼어 둔 것만) · 가챠 챔피언 · 스킨 · 조각. 선수 카드에 쓰고 있는 하나뿐인 챔피언·스킨은 못 올려요.</li>
      <li><b>올리기</b> 시작가 · 즉시 구매가(선택) · 기간 ${MK.DURS.join('/')}시간. 한 사람이 동시에 ${MK.LIST_MAX}개까지. 올리면 물건은 경매장에 맡겨져요.</li>
      <li><b>입찰</b> 지금 값보다 5%(최소 10 G) 이상 높게. 입찰한 돈은 묶이고, 누가 더 높게 부르면 바로 풀려요. 마감 2분 안에 입찰이 들어오면 2분 늘어나요.</li>
      <li><b>끝나면</b> 가장 높게 부른 사람이 사요. 판매자는 수수료 ${MK.FEE * 100}%를 떼고 받아요. 안 팔리면 물건이 돌아와요. 팔리면 채팅창에 알려요.</li>
      <li><b>정산</b> 시장 화면을 열면 돈과 물건이 자동으로 들어와요(가챠 물건은 가챠 보관함으로).</li></ul></section>`);
  },
});
document.addEventListener('change', (e) => { if (e.target.dataset?.c === 'mkAuSort') { AU.sort = e.target.value; refresh(); } });

// ---------- 은행 ----------
// 30일 예상 잔액(지금 금액 그대로 두면) 그래프
function bankProj(a) {
  const W2 = 520, H2 = 120, n = 31, pts = []; let v = a;
  for (let i = 0; i < n; i++) { pts.push(v); v += Math.min(v, MK.BANK_CAP) * MK.BANK_R; }
  const mn = pts[0], mx = pts[n - 1], r = mx - mn || 1, x = (i) => (i / (n - 1)) * W2, y = (v) => 12 + (1 - (v - mn) / r) * (H2 - 30);
  const line = pts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg class="mk-bkch" viewBox="0 0 ${W2} ${H2}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="bkg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0cc7a" stop-opacity=".35"/><stop offset="1" stop-color="#f0cc7a" stop-opacity="0"/></linearGradient></defs>
    <polygon points="0,${H2 - 18} ${line} ${W2},${H2 - 18}" fill="url(#bkg)"/><polyline points="${line}" fill="none" stroke="#f0cc7a" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
    ${[0, 7, 14, 21, 30].map((i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(pts[i]).toFixed(1)}" r="3" fill="#f6e3a8"/><text x="${Math.min(W2 - 4, Math.max(4, x(i))).toFixed(1)}" y="${H2 - 3}" text-anchor="${i === 0 ? 'start' : i === 30 ? 'end' : 'middle'}">${i ? i + '일' : '오늘'}</text>`).join('')}</svg>`;
}
page('mbank', {
  keyed: true, title: '시장 · 은행',
  after: (en) => { after(en); bkPrev(); },
  render() {
    if (closedFor()) return shell('');
    if (loading()) return shell('<div class="panel empty" data-k="ld">은행을 불러오는 중…</div>');
    const pid = me(), w = pid ? wal(pid) || {} : {}, a = bankVal(w.bank), d = dayNo(), cash = pid ? money(pid).avail : 0;
    const tomorrow = Math.min(a, MK.BANK_CAP) * MK.BANK_R, earned = w.bank?.p != null ? Math.max(0, a - w.bank.p) : null;
    let m30 = a; for (let i = 0; i < 30; i++) m30 += Math.min(m30, MK.BANK_CAP) * MK.BANK_R;
    const capPct = Math.min(100, (a / MK.BANK_CAP) * 100), hist = (w.log || []).filter((l) => l.k === 'bank' || l.k === 'bankout').slice(0, 8);
    const holders = Object.values(W()).filter((x) => bankVal(x?.bank) > 0).length;
    const total = Object.values(W()).reduce((t, x) => t + bankVal(x?.bank), 0);
    return shell(`<div class="mk-bank2" data-k="bk">
      <section class="mk-bhero">
        <div class="mk-vault" aria-hidden="true"><i class="v1"></i><i class="v2"></i><i class="v3"></i></div>
        <div class="mk-bcard"><div class="mk-bct"><span class="mk-bclogo">${ic('mbank')}<b>NAEJEON<i>BANK</i></b></span><em>PREMIUM SAVINGS</em></div>
          <i class="mk-chip" aria-hidden="true"></i>
          <div class="mk-bcb"><small>예금 잔액</small><b class="mono" data-live="bka">${Math.floor(a).toLocaleString()}<span class="gu">G</span></b></div>
          <div class="mk-bcf"><span>${pid ? esc(nameOf(pid)) : 'GUEST'}</span><span class="mono">일 ${(MK.BANK_R * 100).toFixed(1)}% · 복리</span></div></div>
        <div class="mk-bkpi">
          <div><small>내일 붙을 이자</small><b class="mono up">+${tomorrow.toFixed(1)}</b></div>
          <div><small>30일 뒤 예상</small><b class="mono">${Math.floor(m30).toLocaleString()}</b></div>
          <div><small>지금까지 받은 이자</small><b class="mono">${earned == null ? '—' : '+' + earned.toFixed(1)}</b></div>
          <div class="cap"><small>이자 한도 ${MK.BANK_CAP.toLocaleString()} G</small><span class="mk-capb"><i style="width:${capPct.toFixed(1)}%"></i></span><b class="mono">${capPct.toFixed(0)}%</b></div>
        </div>
      </section>
      <div class="mk-bgrid">
        <section class="panel mk-bact">${pid ? `<div class="mk-bseg"><button class="${BK.t === 'in' ? 'on' : ''}" data-a="mkBankT" data-t="in">${ic('down')}맡기기</button><button class="${BK.t === 'out' ? 'on out' : ''}" data-a="mkBankT" data-t="out">${ic('coin')}찾기</button></div>
          <div class="mk-bsrc"><span>${BK.t === 'in' ? '쓸 수 있는 현금' : '찾을 수 있는 돈'}</span>${G(BK.t === 'in' ? cash : Math.floor(a))}</div>
          <label class="mk-bamt"><input class="inp mono" id="mkbank-v" type="number" min="1" step="1" placeholder="0" inputmode="numeric" aria-label="금액"><span>G</span></label>
          <div class="mk-bq">${[[100, '+100'], [1000, '+1,000'], [5000, '+5,000'], ['half', '절반'], ['all', '전부']].map(([v, n]) => `<button class="btn ghost xs" data-a="mkBankQ" data-v="${v}">${n}</button>`).join('')}</div>
          <div class="mk-bkpv"></div>
          <button class="btn ${BK.t === 'in' ? 'gold' : 'pri'} mk-bgo" data-a="mkBank" data-t="${BK.t}">${BK.t === 'in' ? '은행에 맡기기' : '은행에서 찾기'}</button>
          <p class="hint">${ic('lock')} 처리할 때 지갑 PIN을 확인해요 · 수수료 없음</p>` : `<p class="mut">로그인한 선수만 은행을 쓸 수 있어요.</p>`}</section>
        <section class="panel mk-bproj"><div class="ph"><b>${ic('scores')}30일 예상 잔액</b><small class="mut">지금 금액을 그대로 두면</small></div>${a > 0 ? bankProj(a) : '<p class="mut sm mk-none">맡긴 돈이 생기면 그래프가 그려져요</p>'}
          <div class="mk-bstat"><span><small>은행 이용자</small><b class="mono">${holders}명</b></span><span><small>은행 총 예금</small><b class="mono">${Math.floor(total).toLocaleString()}</b></span><span><small>맡긴 지</small><b class="mono">${w.bank?.d && a > 0 ? `${d - +w.bank.d}일째` : '—'}</b></span></div></section>
        <section class="panel mk-bhist"><div class="ph"><b>${ic('scroll')}입출금 내역</b></div>${hist.length ? `<ul class="mk-bhl">${hist.map((l) => `<li class="${l.k === 'bank' ? 'in' : 'out'}"><i>${ic(l.k === 'bank' ? 'down' : 'coin')}</i><span>${l.k === 'bank' ? '입금' : '출금'}<small>${fmtDT(l.at)}</small></span><b class="mono">${l.k === 'bank' ? '+' : '−'}${Math.abs(Math.round(l.v)).toLocaleString()}</b></li>`).join('')}</ul>` : '<p class="mut sm">아직 내역이 없어요</p>'}</section>
        <section class="panel mk-bguide"><div class="ph"><b>${ic('shield')}이용 안내</b></div><ul class="mk-ul"><li>이자는 <b>한국 시간 자정마다</b> 하루치가 붙어요(맡긴 다음 날부터, 복리).</li><li>이자는 <b>${MK.BANK_CAP.toLocaleString()} G</b>까지만 붙어요. 그 위로 맡긴 돈에는 이자가 없어요.</li><li>언제든 찾을 수 있고 수수료가 없어요. 은행에 맡긴 돈은 구매·입찰에 바로 쓸 수 없어요(찾은 뒤에 써요).</li></ul></section>
      </div></div>`);
  },
});

// ---------- 주식 ----------
const SK = { id: '', range: 24 };
act('mkStkPick', (d) => { SK.id = d.id; refresh(); setTimeout(() => document.querySelector('.mk-sd')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60); });
act('mkStkRange', (d) => { SK.range = +d.r; refresh(); });
function spark(a, w = 90, h = 26) {
  if (a.length < 2) return `<svg class="mk-sp" viewBox="0 0 ${w} ${h}"></svg>`;
  const mn = Math.min(...a), mx = Math.max(...a), r = mx - mn || 1, pts = a.map((v, i) => `${(i / (a.length - 1) * w).toFixed(1)},${(h - 2 - (v - mn) / r * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg class="mk-sp ${a[a.length - 1] >= a[0] ? 'up' : 'dn'}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}
function chart(a) {
  const W2 = 640, H2 = 220, PB = 40, n = a.length;
  if (n < 2) return `<div class="mk-chart empty"><p class="mut sm">한 시간 뒤부터 그래프가 그려져요</p></div>`;
  const mn = Math.min(...a) * 0.98, mx = Math.max(...a) * 1.02, r = mx - mn || 1, x = (i) => (i / (n - 1)) * W2, y = (v) => 10 + (1 - (v - mn) / r) * (H2 - PB - 20);
  const up = a[n - 1] >= a[0], line = a.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const bw = Math.max(1.5, W2 / n - 1.5), bars = a.map((v, i) => { if (!i) return ''; const c = (v - a[i - 1]) / a[i - 1], hh = Math.min(PB - 6, Math.abs(c) / MK.LIM * (PB - 6)) + 1; return `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${(H2 - hh).toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" class="${c >= 0 ? 'u' : 'd'}"/>`; }).join('');
  const grid = [0, 0.5, 1].map((t) => { const v = mn + r * (1 - t), yy = 10 + t * (H2 - PB - 20); return `<line x1="0" x2="${W2}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/><text x="${W2 - 4}" y="${(t ? yy - 3 : yy + 12).toFixed(1)}" text-anchor="end">${Math.round(v).toLocaleString()}</text>`; }).join('');
  return `<svg class="mk-chart ${up ? 'up' : 'dn'}" viewBox="0 0 ${W2} ${H2}" preserveAspectRatio="none" role="img" aria-label="가격 그래프"><defs><linearGradient id="mkg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".28"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    <g class="gr">${grid}</g><polygon points="0,${H2 - PB} ${line} ${W2},${H2 - PB}" fill="url(#mkg)"/><polyline points="${line}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><circle cx="${x(n - 1)}" cy="${y(a[n - 1]).toFixed(1)}" r="4" fill="currentColor"/><g class="vb">${bars}</g></svg>`;
}
page('mstock', {
  keyed: true, title: '시장 · 주식',
  after,
  render() {
    if (closedFor()) return shell('');
    if (loading()) return shell('<div class="panel empty" data-k="ld">주식 시장을 불러오는 중…</div>');
    const pid = me(), w = pid ? wal(pid) || {} : {}, ids = stockIds().filter((id) => stockDoc()?.px?.[id] || !live());
    if (!SK.id || !ids.includes(SK.id)) SK.id = ids[0] || '';
    const H = hrNo(), nextMin = 60 - new Date(xnow()).getMinutes();
    const myVal = Object.entries(w.stk || {}).reduce((a, [id, s]) => a + s.q * px(id), 0), myCost = invested(w);
    const rows = ids.map((id) => { const a = histOf(id); return { id, a, p: px(id), c1: chg(a, 1), c24: chg(a, 24), q: +w.stk?.[id]?.q || 0 }; }).sort((x, y) => y.p - x.p);
    const sel = rows.find((r) => r.id === SK.id), a = sel ? histOf(sel.id).slice(-SK.range) : [], pos = sel && w.stk?.[sel.id];
    return shell(`<div class="mk-stk" data-k="stk">
      <section class="panel mk-sl"><div class="ph"><b>${ic('scores')}종목</b><small class="mut">${ids.length}개 · 다음 가격 변동까지 ${nextMin}분</small></div>
        ${pid ? `<div class="mk-myst"><span><small>내 주식 평가</small>${G(myVal)}</span><span><small>산 금액</small>${G(myCost)} <small class="mut">/ ${MK.STK_CAP.toLocaleString()}</small></span><span><small>평가 손익</small><b class="mono ${myVal - myCost >= 0 ? 'up' : 'dn'}">${myVal - myCost >= 0 ? '+' : ''}${Math.round(myVal - myCost).toLocaleString()}</b></span></div>` : ''}
        <div class="mk-st">${rows.map((r) => `<button class="mk-sr ${r.id === SK.id ? 'on' : ''}" data-a="mkStkPick" data-id="${r.id}"><span class="mk-sn"><b>${esc(coinName(r.id))}</b>${r.q ? `<small>${r.q}주 보유</small>` : ''}</span>${spark(histOf(r.id).slice(-24))}<span class="mk-spx"><b class="mono">${r.p.toLocaleString()}</b><small class="mono ${r.c1 > 0 ? 'up' : r.c1 < 0 ? 'dn' : ''}">${pctTxt(r.c1)}</small>${limTag(histOf(r.id))}</span></button>`).join('')}</div></section>
      ${sel ? `<section class="panel mk-sd"><div class="ph"><b>${esc(coinName(sel.id))}</b>${limTag(histOf(sel.id))}<span class="grow"></span><div class="seg">${[[24, '24시간'], [72, '3일'], [168, '7일']].map(([r, n]) => `<button class="${SK.range === r ? 'on' : ''}" data-a="mkStkRange" data-r="${r}">${n}</button>`).join('')}</div></div>
        <div class="mk-sdh"><b class="mono mk-sdp">${sel.p.toLocaleString()}</b><small class="gu">G</small><span class="mono ${sel.c1 >= 0 ? 'up' : 'dn'}">1시간 ${pctTxt(sel.c1)}</span><span class="mono ${sel.c24 >= 0 ? 'up' : 'dn'}">24시간 ${pctTxt(sel.c24)}</span><span class="mut sm">최고 ${Math.max(...a).toLocaleString()} · 최저 ${Math.min(...a).toLocaleString()}</span></div>
        ${chart(a)}
        ${pid ? `<div class="mk-trade">${pos ? `<p class="sm">보유 <b>${pos.q}주</b> · 평균 단가 <b class="mono">${Math.round(pos.c / pos.q).toLocaleString()}</b> · 평가 손익 <b class="mono ${pos.q * sel.p - pos.c >= 0 ? 'up' : 'dn'}">${pos.q * sel.p - pos.c >= 0 ? '+' : ''}${Math.round(pos.q * sel.p - pos.c).toLocaleString()}</b></p>` : '<p class="sm mut">아직 이 종목이 없어요</p>'}
          <div class="mk-tf"><input class="inp" id="mkstk-q" type="number" min="1" step="1" value="1" inputmode="numeric" aria-label="수량"><span class="mut sm">주</span><button class="btn gold" data-a="mkStk" data-t="buy" data-id="${sel.id}" ${+w.sth?.[sel.id] === H ? 'disabled title="이번 시간에는 이미 거래했어요"' : ''}>사기</button><button class="btn" data-a="mkStk" data-t="sell" data-id="${sel.id}" ${!pos || +w.sth?.[sel.id] === H ? 'disabled' : ''}>팔기</button></div></div>` : ''}
      </section>` : ''}
      <section class="panel mk-rules"><div class="ph"><b>${ic('scroll')}주식 규칙</b></div><ul class="mk-ul">
        <li>선수마다 한 종목(<b>○○코인</b>)이 있고, 처음 값은 ${MK.BASE.toLocaleString()} G예요. 값은 <b>매시 정각</b>에 무작위로 바뀌어요(선수 실력과는 상관없음).</li>
        <li>한 시간에 <b>최대 ±30%</b>까지만 움직여요(상한가·하한가). 값이 너무 오르거나 내리면 다시 ${MK.BASE.toLocaleString()} 쪽으로 돌아오려는 힘이 있어서, 오래 들고 있어도 큰돈을 벌기는 어려워요.</li>
        <li>살 때 수수료 ${(MK.BUY_FEE * 100).toFixed(1)}% · 팔 때 ${(MK.SELL_FEE * 100).toFixed(1)}%. 같은 종목은 <b>한 시간에 한 번</b>만 사고팔 수 있어요.</li>
        <li>주식에 넣을 수 있는 돈은 산 금액 합 <b>${MK.STK_CAP.toLocaleString()} G</b>까지예요.</li></ul></section>
    </div>`);
  },
});

// ---------- 관리 > 시장 ----------
const AD = { img: '', busy: false };
export function marketAdminHTML() {
  needData();
  const c = cfg(), icons = S.store.data.meta?.mkicons?.list || [], ready = !loading();
  const rows = ready ? (S.st?.list || []).map((s) => ({ s, w: wealth(s.id) })).sort((a, b) => b.w.total - a.w.total) : [];
  return `<div class="adm-2"><div class="adm-col">
    <div class="panel mk-adp"><div class="ph"><b>${ic('coin')}시장</b><span class="tag ${c.open ? 'ok' : ''}">${c.open ? '공개 중' : '비공개(준비 중)'}</span><span class="grow"></span><button class="btn ${c.open ? 'ghost' : 'gold'} xs" data-a="mkOpen" data-v="${c.open ? 0 : 1}">${c.open ? '비공개로' : '시장 열기'}</button><a class="btn xs" href="#/market">시장 보기</a></div>
      <p class="sm">${c.openAt ? `수입 계산 시작: <b>${fmtDT(+c.openAt)}</b>(처음 연 시각, 다시 열어도 그대로)` : '아직 한 번도 열지 않았어요. 열면 그 순간부터 경기 승패·출석으로 돈이 쌓여요(모두 0 G에서 시작).'}</p>
      <p class="hint">규칙: 승 ${MK.WIN} · 패 ${MK.LOSS} · 출석 ${MK.ATT}(7일 연속 +${MK.STREAK_BONUS}) · 상점 기준가 약 20일치 × 시세 지수(지금 ${ready ? idx().toFixed(2) : '…'}) · 경매 수수료 ${MK.FEE * 100}% · 은행 하루 ${(MK.BANK_R * 100).toFixed(1)}% · 주식 한 시간 ±30%. 숫자는 js/market.js 맨 위 MK.</p></div>
    <div class="panel mk-adp"><div class="ph"><b>${ic('star')}이름 아이콘 만들기</b><small class="mut">그림을 올리면 상점에 아이콘 아이템이 생겨요</small></div>
      <form id="mkicf" class="fgrid">
        <label class="fld wide"><span>그림 <small class="mut">(PNG·JPG·WEBP·GIF, 정사각형이 좋아요. 64×64로 줄여 저장)</small></span><input class="inp" type="file" id="mkic-file" accept="image/*"></label>
        <div class="fld"><span>미리 보기</span><span class="mk-icprev">${AD.img ? `<img src="${AD.img}" alt="" width="64" height="64"><span class="mk-demo">${esc(nameOf(me()) || '이름')} <img class="mki" src="${AD.img}" alt=""></span>` : '<span class="mut sm">그림을 고르면 보여요</span>'}</span></div>
        <label class="fld"><span>이름</span><input class="inp" name="n" maxlength="12" placeholder="예: 황금 용" required></label>
        <label class="fld"><span>기준 가격 <small class="mut">(시세 지수가 곱해짐)</small></span><input class="inp" name="p" type="number" min="100" step="100" value="4000" required></label>
        <label class="fld"><span>&nbsp;</span><button class="btn pri">아이콘 만들기</button></label></form>
      ${icons.length ? `<div class="mk-iclist">${icons.map((x) => `<div class="${x.off ? 'off' : ''}"><img src="${esc(x.img)}" alt="" width="32" height="32"><b>${esc(x.n)}</b><span class="mono">${(+x.p).toLocaleString()}</span><button class="btn ghost xs" data-a="mkIcOff" data-id="${x.id}">${x.off ? '다시 팔기' : '판매 중지'}</button></div>`).join('')}</div><p class="hint">판매 중지해도 이미 산 사람은 계속 쓸 수 있어요. 지우지는 않아요.</p>` : ''}</div>
  </div><div class="adm-col">
    <div class="panel mk-adp"><div class="ph"><b>${ic('users')}선수별 자산</b><small class="mut">시장 화면을 열 때 받는 지갑 기준</small></div>
      ${ready ? `<div class="tw"><table class="tbl mk-adt"><thead><tr><th class="l">선수</th><th>현금</th><th>은행</th><th>주식</th><th>총재산</th></tr></thead><tbody>${rows.map(({ s, w }) => `<tr><td class="l">${esc(s.name)}</td><td class="mono">${Math.floor(w.cash).toLocaleString()}</td><td class="mono">${Math.floor(w.bank).toLocaleString()}</td><td class="mono">${Math.floor(w.stock).toLocaleString()}</td><td class="mono"><b>${Math.floor(w.total).toLocaleString()}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="mut sm">불러오는 중…</p>'}
      <form id="mkadj" class="fgrid"><label class="fld"><span>선수</span><select class="inp" name="pid">${(S.st?.list || []).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
        <label class="fld"><span>더하거나 뺄 돈 <small class="mut">(빼려면 −)</small></span><input class="inp" name="v" type="number" step="1" required></label>
        <label class="fld wide"><span>사유 <small class="mut">(그 선수 기록에 남음)</small></span><input class="inp" name="why" maxlength="30" placeholder="예: 오류 보상"></label>
        <label class="fld"><span>&nbsp;</span><button class="btn">잔액 조정</button></label></form></div>
  </div></div>`;
}
document.addEventListener('change', (e) => {
  if (e.target.id !== 'mkic-file') return;
  const f = e.target.files?.[0]; if (!f) return;
  if (f.size > 5e6) return toast('5MB 이하 그림만 올릴 수 있어요');
  const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const s = Math.min(img.width, img.height), sx = (img.width - s) / 2, sy = (img.height - s) / 2;
    x.imageSmoothingQuality = 'high'; x.drawImage(img, sx, sy, s, s, 0, 0, 64, 64);
    AD.img = c.toDataURL('image/png'); URL.revokeObjectURL(url);
    if (AD.img.length > 60000) { AD.img = c.toDataURL('image/webp', 0.9); }
    refresh();
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast('그림을 읽지 못했어요'); };
  img.src = url;
});
document.addEventListener('submit', (e) => {
  if (e.target.id === 'mkicf') {
    e.preventDefault(); const f = new FormData(e.target), n = String(f.get('n') || '').trim().slice(0, 12), p = Math.max(100, Math.floor(+f.get('p') || 0));
    if (!AD.img) return toast('그림을 먼저 골라 주세요');
    if (!n) return toast('이름을 넣어 주세요');
    needAdmin(async () => {
      const id = uid(), img = AD.img;
      try { await S.store.tx('meta', 'mkicons', (d) => ({ ...(d || {}), list: [...(d?.list || []), { id, n, img, p, off: false, at: Date.now() }] })); } catch (er) { return toast('저장 실패: ' + (er.code || er.message)); }
      AD.img = ''; toast(`'${n} 아이콘'을 상점에 올렸어요`); refresh();
    });
  } else if (e.target.id === 'mkadj') {
    e.preventDefault(); const f = new FormData(e.target), pid = String(f.get('pid')), v = Math.trunc(+f.get('v') || 0), why = String(f.get('why') || '').trim().slice(0, 30);
    if (!pid || !v) return toast('선수와 금액을 넣어 주세요');
    needAdmin(async () => {
      if (!confirm(`${nameOf(pid)}님의 지갑에 ${v > 0 ? '+' : ''}${v.toLocaleString()} G를 할까요?`)) return;
      try { await S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; return { ...w, adj: (+w.adj || 0) + v, log: logPush(w, { k: 'adm', v, why }) }; }); } catch (er) { return toast('실패: ' + (er.code || er.message)); }
      toast('조정했어요'); refresh();
    });
  }
});
act('mkIcOff', (d) => needAdmin(async () => {
  await S.store.tx('meta', 'mkicons', (x) => (x ? { ...x, list: (x.list || []).map((i) => (i.id === d.id ? { ...i, off: !i.off } : i)) } : null));
  refresh();
}));
