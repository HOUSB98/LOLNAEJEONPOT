// 코인(2026-12-10 시장 개편): 돈·지갑·코인 거래·출석·보내기·라인 지원 돈 계산(화면은 js/coin.js · 관리 > 코인 = js/mkadmin.js · 출석 창 = js/mkpop.js)
// 상점·거래장·은행·정기예금·추첨 상승권·구매 주문·수집 배지·찜·주간 할인·이번 주 요약·1,000 G 지급 공지·환전소는 2026-12-10에 없앰.
// 빈 시간 코인 값·배당 = worker/worker.js mkStockTick·mkPayout
// ── 돈(골드, G) ──────────────────────────────────────────────────────────────────────────────────────────
//  · 보유 현금 = 경기 수입(시장을 처음 연 시각 openAt 이후 경기: 승 WIN · 패 LOSS, 저장 안 함 — 경기 기록에서 계산)
//               + 1,000 G 지급(core.js MKGIFT, 계산) + 지갑 증감 wallet/{선수}.adj(출석·코인·보내기·라인 지원·관리자 조정)
//               + 옛 거래장 정산 대기(개편 전에 끝난 경매 중 아직 지갑에 반영하지 않은 판매 대금 + / 낙찰 대금 −)
//               + 옛 자산 환산(legacyOf: 은행·정기예금·남은 상승권·쓰지 않은 사용 아이템 — 지갑에 옮기기 전까지 계산으로 더함)
//  · 총재산 = 보유 현금 + 코인 평가액(가진 개수 × 지금 값)
//  · 돈을 쓰는 일(코인 사고팔기·보내기·라인 지원)은 본인 PIN(가챠와 같은 PIN)으로 지갑을 연 뒤에만. 10분 동안 아무것도 안 하면 다시 잠김
// ── 데이터 ─────────────────────────────────────────────────────────────────────────────────────────────
//  wallet/{선수} = { pid, adj, att{d(마지막 출석 날 번호), s(연속), n(누적)}, stk{선수:{q(개), c(산 금액 합), d(받은 배당 기준), e(상장폐지 회차)}},
//                   sth{선수: 마지막으로 사고판 시(時) 번호}, sr{p(실현 손익 합), c(판 코인의 산 금액 합)}, snd{d, v}(오늘 보낸 G), gin{보내기id: 날},
//                   lbh(라인 지원 판 id)·lbv(맡긴 G), log[최근 100], cv(옛 자산을 옮긴 시각) — 옛 필드(inv·bank·fd·done·rcv·esc)는 읽기만 }
//  mkt/coin = { at(개편 시각 — 처음 새 코드로 접속한 사람이 적음), m0(그때 총재산 중앙값 = 라인 지원 시장가 기준), by }
//  mkt/stock = { h(마지막으로 값을 정한 시 번호), px{선수:값}, dps{선수: 1개당 누적 배당}, ap{경기id: 반영한 시}(최근 7일), dl{선수:{n,h,p,dps}}, sx[최근 급등·급락 10], fair{선수: 기준값}, at }
//  mkh/stock = { h, hist{선수:[최근 720시간 = 30일]}, vol{선수:{시번호:개}}, tr[최근 체결 40{id,t:b|s,q,p,at,by}] } — 차트용(코인 화면에서만 구독)
//  mlist/{경매id}·mkt/ord = 옛 거래장·구매 주문(읽기만: 개편 때 진행 중이던 것은 취소, 끝난 거래는 정산·물건 전달만 마무리)
//  meta/settings.market = { open, at, openAt(처음 연 시각 = 수입 계산 시작), by }
//  players/{선수}.mk = 이미 산 꾸미기(이름 아이콘·색·카드 테두리·칭호·라이벌) — 개편 뒤에도 그대로 보임(칭호·라이벌은 남은 기간까지)
import { loginId, S, act, esc, refresh, toast, modal, closeModal, mh, settings, needAdmin, uid, xnow, burst, MKGIFT, MKINC, xevG, XEV, laneW, laneG, LMON } from './core.js';
import { pinHash } from './gacha.js';
import { sysChat } from './social.js';
import { softErr } from './hook.js';
import { ntPush } from './mknote.js';
const soft = (w) => softErr(w, import.meta.url); // 돈·물건 뒤처리 실패는 조용히 넘기지 않고 오류 보고

// ---------- 규칙(숫자) ----------
export const MK = {
  WIN: MKINC.WIN, LOSS: MKINC.LOSS, ATT: 100, STREAK: 7, STREAK_BONUS: 25, // 승 50 · 패 15 · 출석 100(7일 연속마다 +25)
  BASE: 1000, LIM: 0.1, BUY_FEE: 0.005, SELL_FEE: 0.007, STK_CAP: 10000, HIST: 720, // 코인: 시작 1,000 · 한 시간 ±10% · 수수료 0.5%/0.7% · 산 금액 합 1만 G까지 · 차트 기록 30일(2026-12-10 7일 → 30일)
  G_WIN: 0.04, G_LOSS: 0.05, FORM: 2, FORM_UP: 1.5, FAIR: [400, 1600], FORM_N: 20, IDLE: 30, DIV_R: 0.0015, DL: 300, // 경기 연동: 이긴 판 +4% · 진 판 −5% · 기준값(최근 20판 승률) · 배당 0.15% · 300 아래 상장폐지
  SHOCK_P: 1 / 1440, SHOCK: [0.12, 0.15], // 급등·급락: 코인마다 한 시간에 1/1,440 확률 · 그 시간만 ±12~15%
  BACK: [7, 5, 150], // 복귀 보상: 마지막 출석 뒤 7일 이상 지나 출석하면 지난 날 × 5 G(최대 150 G)
  FEE: 0.05, FEE_T: [[10000, 0.05], [30000, 0.07], [Infinity, 0.1]], BANK_R: 0.002, BANK_CAP: 20000, // 옛 거래장 수수료·은행 이자(옛 자산 계산용)
  TR_N: 40, UNLOCK: 10 * 60e3,
};
const H_MS = 3600e3, D_MS = 864e5;
const dayNo = (t = xnow()) => Math.floor((t + 9 * H_MS) / D_MS); // 한국 날짜 번호
const hrNo = (t = xnow()) => Math.floor(t / H_MS);
const r2 = (v) => Math.round(v * 100) / 100;
const G = (v) => `<b class="mono">${Math.floor(+v || 0).toLocaleString()}</b><small class="gu">G</small>`;
const gtxt = (v) => `${Math.floor(+v || 0).toLocaleString()} G`;
const nameOf = (pid) => S.st?.P[pid]?.name || S.store.data.players?.[pid]?.name || '?';
const cfg = () => settings().market || {};
export const mkOpen = () => !!cfg().open;
const live = () => mkOpen() && !!+cfg().openAt;
const me = () => loginId();
const W = () => S.store.data.wallet || {};
const wal = (pid) => W()[pid] || null;
const blankW = (pid) => ({ pid, adj: 0, att: {}, stk: {}, sth: {}, log: [], deleted: false });
const LST = () => Object.values(S.store.data.mlist || {}).filter((l) => l && !l.deleted && l.it);
const LOG_MAX = 100;
const logPush = (w, e) => [{ at: xnow(), ...e }, ...(w.log || [])].slice(0, LOG_MAX);
const prune = (m, keep = 60) => { const d = dayNo(), o = {}; for (const [k, v] of Object.entries(m || {})) if (d - (+v || 0) <= keep) o[k] = v; return o; };
export const median = (a) => { const v = [...a].sort((x, y) => x - y), n = v.length; return !n ? 0 : n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2; };
export const coinName = (id) => `${nameOf(id)} 코인`;
export const pDel = (id) => !!S.store.data.players?.[id]?.deleted;
const loading = () => !S.store.loaded('wallet') || !S.store.loaded('mlist') || !S.store.loaded('mkt');
function needData() { S.store.need('wallet'); S.store.need('mlist'); S.store.need('mkt'); }

// ---------- 개편 시각·옛 자산 ----------
// 개편 시각(mkt/coin.at): 처음 새 코드로 코인 화면(또는 라인 지원 돈 지원)을 연 사람이 적는다. 이 시각에 진행 중이던 경매는 취소로 보고,
// 은행 이자·정기예금 이자는 이 시각까지만 계산한다(그 뒤로 늘지 않음). 아직 없으면 지금 시각으로 계산
const coinDoc = () => S.store.data.mkt?.coin || null;
export const cutAt = () => +coinDoc()?.at || xnow();
// 남은 상승권은 뽑기 값(800 G), 쓰지 않은 사용 아이템은 상점 기준가로 돌려준다. 꾸미기(이름 아이콘·색·테두리)와 라인 우선 고정권(라인 지원 창에서 계속 씀)은 그대로
export const LEG_ITEM = { lb1: ['추첨 상승권 하', 800], lb: ['추첨 상승권 중', 800], lb2: ['추첨 상승권 상', 800], lb3: ['추첨 상승권 극', 800], title: ['칭호권', 4000], rival: ['라이벌권', 4000], wr: ['승률 초기화권', 6000], mega: ['확성기', 1200] };
export function bankVal(b, d = dayNo()) {
  let a = +b?.a || 0; if (a <= 0) return 0;
  const n = Math.min(3650, Math.max(0, d - (+b.d || d)));
  for (let i = 0; i < n; i++) a += Math.min(a, MK.BANK_CAP) * MK.BANK_R;
  return Math.floor(a * 100) / 100;
}
// 정기예금: 원금 + 개편 시각까지 지난 날만큼의 이자(만기 이율 × 지난 비율, 만기가 지났으면 전부)
const fdNow = (x, cut) => r2(+x.a * (1 + (+x.r || 0) * Math.min(1, Math.max(0, (cut - +x.at) / ((+x.days || 1) * D_MS)))));
export function legacyOf(w, cut = cutAt()) {
  if (!w) return { bank: 0, fd: 0, it: 0, items: [], v: 0 };
  const bank = bankVal(w.bank, dayNo(cut));
  const fd = r2(Object.values(w.fd || {}).reduce((a, x) => (+x?.a > 0 ? a + fdNow(x, cut) : a), 0));
  // 개편 뒤에 옛 화면(새로 고침 전 탭)에서 산 아이템은 낸 값만큼만(주간 할인으로 싸게 사서 제값에 바꾸는 일 막기)
  const late = {}; for (const l of w.log || []) if (l.k === 'buy' && +l.at > cut && +l.v < 0) (late[l.n] ||= []).push(-l.v);
  const items = Object.entries(LEG_ITEM).map(([k, [n, p]]) => { const c = Math.max(0, Math.floor(+w.inv?.[k] || 0)), paid = (late[n] || []).slice(0, c); return { k, n, p, c, v: (c - paid.length) * p + paid.reduce((a, x) => a + Math.min(p, x), 0) }; }).filter((x) => x.c > 0);
  const it = items.reduce((a, x) => a + x.v, 0);
  return { bank, fd, it, items, v: r2(bank + fd + it) };
}
// 옛 자산을 지갑 현금(adj)으로 옮긴다(본인이 코인 화면을 열 때). 계산으로 이미 현금에 들어 있어서 옮겨도 총재산은 그대로
async function legacyConv(pid) {
  if (!coinDoc() || !(legacyOf(wal(pid)).v > 0)) return;
  let L = null;
  await S.store.tx('wallet', pid, (w0) => {
    L = null; if (!w0) return null; const l = legacyOf(w0); if (!(l.v > 0)) return null; L = l;
    const inv = { ...(w0.inv || {}) }; for (const k of Object.keys(LEG_ITEM)) delete inv[k];
    let log = w0.log;
    if (l.bank) log = logPush({ log }, { k: 'cvbank', v: l.bank, x: 1 });
    if (l.fd) log = logPush({ log }, { k: 'cvfd', v: l.fd, x: 1 });
    for (const x of l.items) log = logPush({ log }, { k: 'cvit', v: x.v, n: x.v === x.c * x.p ? `${x.n} ${x.c}개 × ${x.p.toLocaleString()} G` : `${x.n} ${x.c}개(개편 뒤 산 것은 낸 값)`, x: 1 });
    return { ...w0, adj: r2((+w0.adj || 0) + l.v), bank: { a: 0, d: dayNo(), p: 0 }, fd: {}, inv, cv: xnow(), log };
  }).catch(soft('옛 자산 옮기기'));
  if (L) toast(`🪙 코인 개편 · 은행·예금·아이템을 현금 ${gtxt(L.v)}로 바꿨어요`);
}
// 개편 시각 적기: 지갑·코인 데이터를 모두 받은 뒤 한 번(이미 있으면 아무것도 안 함). m0 = 그때 총재산 중앙값(돈이 있는 사람만)
let CUTB = false;
export async function ensureCut() {
  if (coinDoc() || CUTB || !live() || loading()) return;
  CUTB = true;
  const m0 = Math.max(1, Math.round(median((S.st?.list || []).map((s) => wealth(s.id).total).filter((t) => t > 0)) || 1));
  await S.store.tx('mkt', 'coin', (r) => (r?.at ? null : { at: xnow(), m0, by: me() || '' })).catch((e) => { CUTB = false; soft('개편 시각 적기')(e); });
}

// ---------- 돈 계산 ----------
export const giftSum = () => (live() ? MKGIFT.reduce((a, g) => a + (xnow() >= g.at ? g.v : 0), 0) : 0);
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
// 옛 경매 상태: sold(팔림) · back(유찰·취소 — 물건은 판매자에게) · open. 개편 시각 뒤에 끝날 예정이던 경매(즉시 구매 안 된 것)는 취소
export function lstate(l, now = xnow()) {
  if (l.bought) return { k: 'sold', p: l.bought.p, v: +l.bought.v, now: true };
  if (l.st === 'cancel') return { k: 'back' };
  if (coinDoc() && +l.end > cutAt()) return { k: 'back' };
  if (now >= +l.end) return l.bid ? { k: 'sold', p: l.bid.p, v: +l.bid.v } : { k: 'back' };
  return { k: 'open' };
}
const progFee = (v) => { let f = 0, lo = 0; for (const [hi, r] of MK.FEE_T) { if (v > lo) f += (Math.min(v, hi) - lo) * r; lo = hi; } return Math.floor(f); };
const feeOf = (l, v) => (+l.fv >= 2 ? progFee(v) : Math.floor(v * MK.FEE));
export function money(pid) {
  const w = wal(pid) || {}, done = w.done || {}, now = xnow();
  let pend = 0, hold = 0;
  for (const l of LST()) {
    const s = lstate(l, now);
    if (s.k === 'open') { if (l.bid?.p === pid) hold += +l.bid.v; continue; }
    if (s.k === 'sold' && !done[l.id]) { if (l.by === pid) pend += s.v - feeOf(l, s.v); if (s.p === pid) pend -= s.v; }
  }
  const leg = legacyOf(w).v, inc = income(pid).v, gift = giftSum(), adj = +w.adj || 0, cash = inc + gift + adj + pend + leg;
  return { inc, gift, adj, pend, leg, hold, cash, avail: cash - hold };
}
export const stockDoc = () => S.store.data.mkt?.stock || null;
export const px = (id) => +stockDoc()?.px?.[id] || MK.BASE;
// 상장폐지: dl[선수].n 이 늘면 그 전에 산 코인(stk.e 가 다름)은 가치 0. 보유 계산은 모두 stkOf 를 거친다
const epOf = (id) => +stockDoc()?.dl?.[id]?.n || 0;
const aliveS = (id, s) => (+s?.e || 0) === epOf(id);
export const stkOf = (w) => Object.fromEntries(Object.entries(w?.stk || {}).filter(([id, s]) => +s?.q > 0 && aliveS(id, s)));
export function wealth(pid) {
  const w = wal(pid) || {}, m = money(pid);
  const stock = Object.entries(stkOf(w)).reduce((a, [id, s]) => a + (+s.q || 0) * px(id), 0);
  return { ...m, stock, total: m.cash + stock };
}
export const invested = (w) => Object.values(stkOf(w)).reduce((a, s) => a + (+s.c || 0), 0);

// ---------- 지갑 잠금(PIN) ----------
const U = { until: 0, pid: '' };
export const unlocked = () => U.pid === me() && U.until > Date.now();
async function unlock() {
  const pid = me(); if (!pid) { toast('로그인한 선수만 쓸 수 있어요'); return false; }
  if (unlocked()) { U.until = Date.now() + MK.UNLOCK; return true; }
  const g = await S.store.get('gacha', pid).catch(() => null);
  if (!g?.pinHash) { toast('본인 PIN이 아직 없어요. 다시 로그인해 PIN을 정해 주세요'); return false; }
  return new Promise((res) => {
    const el = modal(`${mh('지갑 열기')}<p class="mut"><b>${esc(nameOf(pid))}</b>님의 PIN(로그인·가챠와 같은 PIN)을 넣으면 10분 동안 코인을 사고팔고 보낼 수 있어요.</p><form class="row" id="mkpin"><input class="inp grow" id="mkpin-i" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="본인 PIN" aria-label="본인 PIN"><button class="btn pri">열기</button></form>`, 'mk-sheet');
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
export async function spend(fn) {
  if (!live()) return toast('코인 시장이 열린 뒤에 할 수 있어요');
  if (!me()) return toast('로그인한 선수만 쓸 수 있어요');
  if (B.busy) return;
  if (!(await unlock())) return;
  B.busy = true;
  try { await fn(me()); } catch (e) { toast(e?.message || '실패했어요'); } finally { B.busy = false; refresh(); }
}
act('mkLock', () => { U.until = 0; refresh(); toast('지갑을 잠갔어요'); });
act('mkUnlock', async () => { if (await unlock()) toast('지갑을 열었어요 (10분)'); });
// 지갑 거래: 지금 쓸 수 있는 돈(지갑 밖 수입·정산·입찰은 화면 값, adj·옛 자산은 거래 안의 최신 값)으로 확인한다
async function wtx(pid, fn) {
  const m = money(pid); let out = null;
  await S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; const base = m.avail - m.adj - m.leg; out = fn(w, (need) => base + (+w.adj || 0) + legacyOf(w).v >= need); return out; });
  return out;
}

// ---------- 출석 ----------
export async function attend() {
  if (!live()) return toast('코인 시장이 열린 뒤에 할 수 있어요');
  const pid = me(); if (!pid) return toast('로그인한 선수만 출석할 수 있어요');
  let got = 0, s = 0, back = 0, away = 0;
  try {
    await S.store.tx('wallet', pid, (w0) => {
      const w = { ...blankW(pid), ...(w0 || {}) }, d = dayNo(), a = w.att || {};
      got = 0; back = 0; if (+a.d === d) return null;
      s = +a.d === d - 1 ? (+a.s || 0) + 1 : 1; got = MK.ATT + (s % MK.STREAK === 0 ? MK.STREAK_BONUS : 0);
      ({ back, away } = backOf(a));
      let log = logPush(w, { k: 'att', v: got, s }); if (back) log = logPush({ log }, { k: 'back', v: back, n: `${away}일 만에` });
      return { ...w, adj: (+w.adj || 0) + got + back, att: { d, s, n: (+a.n || 0) + 1 }, log };
    });
  } catch (e) { return toast('실패: ' + (e.code || e.message)); }
  if (!got) return toast('오늘은 이미 출석했어요');
  toast(back ? `${away}일 만이에요! 출석 +${got} G · 복귀 보상 +${back} G` : `출석 +${got} G · ${s}일 연속${s % MK.STREAK === 0 ? ' (연속 보너스!)' : ''}`);
  const b = document.querySelector('[data-a=mkAtt],[data-a=attPopGo]')?.getBoundingClientRect(); if (b) burst(b.left + b.width / 2, b.top, 40, ['#f6e3a8', '#d9a441', '#fff']);
  return true;
}
act('mkAtt', attend);
export const attDone = (pid) => +wal(pid)?.att?.d === dayNo();
export function backOf(a, open = +cfg().openAt || xnow()) { const d = dayNo(), away = d - Math.max(+a?.d || 0, dayNo(open)); return { away, back: away >= MK.BACK[0] ? Math.min(MK.BACK[2], away * MK.BACK[1]) : 0 }; }

// ---------- G 보내기 ----------
// 보내는 사람이 금액 + 수수료 5%를 내고, 받는 사람은 금액을 그대로 받는다(수수료는 사라짐). 한 사람이 하루(한국 날짜)에 보낼 수 있는 합 5,000 G.
// PIN 필요. 보내는 쪽 지갑에서 먼저 빼고(snd: 오늘 보낸 합) 받는 쪽 지갑에 넣는다(gin{보내기id}로 두 번 안 넣음). 넣지 못하면 보낸 쪽에 돌려준다
export const SEND = { FEE: 0.05, DAY: 5000, MIN: 10, MEMO: 30 };
const sentToday = (w) => (+w?.snd?.d === dayNo() ? +w.snd.v || 0 : 0);
export const sendFee = (v) => Math.ceil(v * SEND.FEE);
function sendHTML(pid, to = '') {
  const left = Math.max(0, SEND.DAY - sentToday(wal(pid))), av = Math.floor(money(pid).avail);
  const ps = (S.st?.list || []).filter((p) => p.id !== pid).map((p) => ({ id: p.id, n: nameOf(p.id) })).sort((a, b) => a.n.localeCompare(b.n, 'ko'));
  return `${mh('🎁 G 보내기')}<form id="mksend" class="mk-sendf">
    <label class="fld"><span>받는 사람</span><select class="inp" name="to" required><option value="">선수 고르기</option>${ps.map((p) => `<option value="${esc(p.id)}" ${p.id === to ? 'selected' : ''}>${esc(p.n)}</option>`).join('')}</select></label>
    <label class="fld"><span>보낼 금액 <small class="mut">(${SEND.MIN} G 이상 · 오늘 남은 한도 ${left.toLocaleString()} G)</small></span><input class="inp" name="v" type="number" min="${SEND.MIN}" max="${left}" step="10" inputmode="numeric" placeholder="예: 500" required></label>
    <div class="mk-sendq">${[100, 500, 1000, 3000].filter((v) => v <= left).map((v) => `<button type="button" class="btn ghost xs" data-a="mkSendQ" data-v="${v}">${v.toLocaleString()}</button>`).join('')}</div>
    <label class="fld"><span>한마디 <small class="mut">(선택 · ${SEND.MEMO}자)</small></span><input class="inp" name="memo" maxlength="${SEND.MEMO}" placeholder="예: 어제 캐리 고마워" autocomplete="off"></label>
    <div class="mk-sendpv" id="mksend-pv">${sendPv(0, left, av)}</div>
    <p class="hint">수수료 ${Math.round(SEND.FEE * 100)}%는 보내는 사람이 내고 사라져요. 하루(한국 자정 기준)에 보낼 수 있는 합은 ${SEND.DAY.toLocaleString()} G예요. 보낸 돈은 되돌릴 수 없어요.</p>
    <button class="btn pri block">보내기</button></form>`;
}
const sendPv = (v, left, av) => { const f = v > 0 ? sendFee(v) : 0, over = v > left, poor = v + f > av; return `<span><small>받는 금액</small><b class="mono">${(v || 0).toLocaleString()}</b></span><span><small>수수료 ${Math.round(SEND.FEE * 100)}%</small><b class="mono">${f.toLocaleString()}</b></span><span class="${poor ? 'bad' : ''}"><small>내가 내는 돈</small><b class="mono">${(v + f || 0).toLocaleString()}</b></span><span class="${over ? 'bad' : ''}"><small>보낸 뒤 오늘 한도</small><b class="mono">${Math.max(0, left - v).toLocaleString()}</b></span>${over ? '<em class="bad">오늘 한도를 넘어요</em>' : poor ? '<em class="bad">쓸 수 있는 돈이 모자라요</em>' : ''}`; };
const sendRe = () => { const f = document.getElementById('mksend'), pid = me(); if (!f || !pid) return; const v = Math.floor(+f.elements.v.value || 0), pv = document.getElementById('mksend-pv'); if (pv) pv.innerHTML = sendPv(v, Math.max(0, SEND.DAY - sentToday(wal(pid))), Math.floor(money(pid).avail)); };
act('mkSend', (d) => { const pid = me(); if (!pid) return toast('로그인한 선수만 보낼 수 있어요'); if (!live()) return toast('코인 시장이 열린 뒤에 할 수 있어요'); modal(sendHTML(pid, d.to || ''), 'mk-sheet mk-sendw'); });
act('mkSendQ', (d) => { const f = document.getElementById('mksend'); if (!f) return; f.elements.v.value = d.v; sendRe(); });
document.addEventListener('input', (e) => { if (e.target.closest?.('#mksend')) sendRe(); });
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'mksend') return;
  e.preventDefault();
  const f = new FormData(e.target), to = String(f.get('to') || ''), v = Math.floor(+f.get('v') || 0), memo = String(f.get('memo') || '').replace(/\s+/g, ' ').trim().slice(0, SEND.MEMO);
  spend(async (pid) => {
    if (!to || !S.st?.P?.[to]) throw new Error('받는 사람을 골라 주세요');
    if (to === pid) throw new Error('나에게는 보낼 수 없어요');
    if (v < SEND.MIN) throw new Error(`${SEND.MIN} G 이상 보낼 수 있어요`);
    const fee = sendFee(v), tid = uid(), mt = memo ? ` · “${memo}”` : '';
    if (sentToday(wal(pid)) + v > SEND.DAY) throw new Error(`오늘 보낼 수 있는 돈은 ${gtxt(Math.max(0, SEND.DAY - sentToday(wal(pid))))} 남았어요`);
    if (!confirm(`${nameOf(to)}님에게 ${gtxt(v)}을(를) 보낼까요?\n수수료 ${gtxt(fee)} · 내가 내는 돈 ${gtxt(v + fee)}${memo ? `\n한마디: ${memo}` : ''}`)) return;
    await wtx(pid, (w, can) => {
      const today = sentToday(w);
      if (today + v > SEND.DAY) throw new Error(`오늘 보낼 수 있는 돈은 ${gtxt(Math.max(0, SEND.DAY - today))} 남았어요`);
      if (!can(v + fee)) throw new Error('쓸 수 있는 돈이 모자라요');
      return { ...w, adj: r2((+w.adj || 0) - v - fee), snd: { d: dayNo(), v: today + v }, log: logPush(w, { k: 'send', v: -(v + fee), f: fee, n: `${nameOf(to)}님에게 ${gtxt(v)}${mt}` }) };
    });
    try {
      await S.store.tx('wallet', to, (w0) => { const w = { ...blankW(to), ...(w0 || {}) }; if (w.gin?.[tid]) return null; return { ...w, adj: r2((+w.adj || 0) + v), gin: { ...prune(w.gin, 30), [tid]: dayNo() }, log: logPush(w, { k: 'rcv', v, n: `${nameOf(pid)}님이 보냄${mt}` }) }; });
    } catch (er) {
      await wtx(pid, (w) => ({ ...w, adj: r2((+w.adj || 0) + v + fee), snd: { d: dayNo(), v: Math.max(0, sentToday(w) - v) }, log: logPush(w, { k: 'sendback', v: v + fee, n: `${nameOf(to)}님에게 못 보내 돌려받음` }) })).catch(soft('G 보내기 돌려받기'));
      throw new Error('보내지 못해 돌려드렸어요: ' + (er.code || er.message));
    }
    ntPush(to, 'gift', `${nameOf(pid)}님이 ${gtxt(v)}을(를) 보냈어요${mt}`, '#/cwallet');
    closeModal(); toast(`${nameOf(to)}님에게 ${gtxt(v)}을(를) 보냈어요 (수수료 ${gtxt(fee)})`);
    const b = document.querySelector('[data-a=mkSend]')?.getBoundingClientRect(); if (b) burst(b.left + b.width / 2, b.top, 30, ['#f6e3a8', '#d9a441', '#fff']);
  });
});

// ---------- 코인(선수마다 하나 '○○ 코인', 한 시간마다 값이 바뀜) ----------
export const stockIds = () => (S.st?.list || []).map((s) => s.id);
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
// 한 시간 등락: 기준값 쪽으로 끌리는 힘 + 작은 흔들림(보통 ±1% 안팎) + 가끔(2%) 크게(악재 −5~10% · 호재 +3~6%) + 경기 결과(bias), ±10%에서 멈춤
export function stepPrice(p, R = Math.random, N = gauss, bias = 0, base = MK.BASE) {
  let r = -0.02 * Math.log(p / base) + 0.009 * N() - 0.0003 + bias;
  if (R() < 0.02) r += R() < 0.5 ? -(0.05 + R() * 0.05) : 0.03 + R() * 0.03;
  r = Math.max(-MK.LIM, Math.min(MK.LIM, r));
  return Math.max(10, Math.min(Math.floor(p * (1 + MK.LIM)), Math.max(Math.ceil(p * (1 - MK.LIM)), Math.round(p * (1 + r)))));
}
// 기준값: 최근 FORM_N판 승률(5판 미만이면 50%). 50% 아래는 더 가파르게(FORM), 위는 완만하게(FORM_UP). 마지막 경기가 IDLE일 넘으면 1,000
export const fairWr = (wr) => Math.round(Math.max(MK.FAIR[0], Math.min(MK.FAIR[1], MK.BASE * (1 + (wr > 0.5 ? MK.FORM_UP : MK.FORM) * (wr - 0.5)))));
export const fairOf = (id) => { const s = S.st?.P?.[id]; if (!s || xnow() - (+s.lastAt || 0) > MK.IDLE * D_MS) return MK.BASE; const r = (s.results || []).slice(-MK.FORM_N); return fairWr(r.length >= 5 ? r.filter(Boolean).length / r.length : 0.5); };
// 아직 값에 반영하지 않은 경기(시장을 연 뒤 · 최근 7일 · ap에 없음) → 선수별 bias·이긴 판 수
function gameEvents(r, H) {
  const ap0 = r?.ap || {}, ap = {}, cut = xnow() - 7 * D_MS, openAt = +cfg().openAt || 0, bias = {}, wins = {};
  for (const [k, v] of Object.entries(ap0)) if (+v * H_MS >= cut) ap[k] = +v;
  for (const m of S.st?.matches || []) {
    if (!m.winner || !m.id || m.at < openAt || m.at < cut || ap0[m.id]) continue;
    ap[m.id] = H; if (!r?.ap) continue;
    for (const side of ['blue', 'red']) for (const id of m[side] || []) { const win = m.winner === side; bias[id] = (bias[id] || 0) + (win ? MK.G_WIN : -MK.G_LOSS); if (win) wins[id] = (wins[id] || 0) + 1; }
  }
  return { ap, bias, wins };
}
const TICK = { busy: false, at: 0 };
export async function stockTick() {
  if (!live() || TICK.busy || !S.store.loaded('mkt')) return;
  const H = hrNo(), d = stockDoc(), ids = stockIds();
  if (d && +d.h >= H && ids.every((id) => d.px?.[id])) return;
  if (Date.now() - TICK.at < 5000) return;
  TICK.busy = true; TICK.at = Date.now();
  let out = null;
  try {
    await S.store.tx('mkt', 'stock', (r) => {
      out = null;
      if (r && +r.h >= H && ids.every((id) => r.px?.[id])) return null;
      const P = { ...(r?.px || {}) }, add = {}, dps = { ...(r?.dps || {}) }, dl = { ...(r?.dl || {}) }, rs = [], sx = [];
      const steps = r ? Math.min(MK.HIST, Math.max(0, H - +r.h)) : 0, ev = steps || !r?.ap ? gameEvents(r, H) : { ap: r.ap, bias: {}, wins: {} };
      for (const [id, n] of Object.entries(ev.wins)) if (P[id] && !pDel(id)) dps[id] = r2((+dps[id] || 0) + n * +P[id] * MK.DIV_R);
      for (let i = 0; i < steps; i++) for (const id of Object.keys(P)) {
        if (pDel(id)) continue;
        const p0 = +P[id], hh = H - (steps - 1 - i);
        if (Math.random() < MK.SHOCK_P) { const x = (Math.random() < 0.5 ? 1 : -1) * (MK.SHOCK[0] + Math.random() * (MK.SHOCK[1] - MK.SHOCK[0])); P[id] = Math.max(10, Math.round(p0 * (1 + x))); sx.push({ id, h: hh, r: Math.round((P[id] / p0 - 1) * 10000) / 10000, a: p0, b: P[id] }); }
        else P[id] = stepPrice(p0, Math.random, gauss, i === steps - 1 ? ev.bias[id] || 0 : 0, fairOf(id));
        if (P[id] < MK.DL) { dl[id] = { n: (+dl[id]?.n || 0) + 1, h: hh, p: P[id], dps: +dps[id] || 0 }; P[id] = MK.BASE; add[id] = []; if (!rs.includes(id)) rs.push(id); }
        (add[id] ||= []).push(P[id]);
      }
      for (const id of ids) if (!P[id]) { P[id] = MK.BASE; add[id] = [MK.BASE]; }
      out = { H, add, rs, sx, low: Object.fromEntries(rs.map((id) => [id, dl[id].p])), old: r?.hist ? { hist: r.hist, vol: r.vol || {}, tr: r.tr || [] } : null };
      const { hist, vol, tr, ...rest } = r || {};
      const fair = Object.fromEntries(ids.filter((id) => !pDel(id)).map((id) => [id, fairOf(id)]));
      return { ...rest, h: H, px: P, dps, dl, ap: ev.ap, sx: [...sx.map(({ id, h, r }) => ({ id, h, r })), ...(r?.sx || [])].slice(0, 10), fair, at: xnow() };
    });
    if (out) { await histPush(out); for (const x of out.sx) sysChat(`${x.r > 0 ? '🚀 급등' : '💥 급락'} · ${coinName(x.id)} ${x.r > 0 ? '+' : ''}${(x.r * 100).toFixed(1)}% (${x.a.toLocaleString()} → ${x.b.toLocaleString()} G)`); for (const id of out.rs) sysChat(`📉 상장폐지 · ${coinName(id)}이(가) ${gtxt(out.low[id])}까지 떨어져 상장폐지됐어요. 가진 코인은 사라지고 ${gtxt(MK.BASE)}로 새로 시작해요`); }
  } catch (e) { console.warn('[coin] 값 갱신 실패', e); } finally { TICK.busy = false; }
}
async function histPush({ H, add, rs = [], old }) {
  await S.store.tx('mkh', 'stock', (r) => {
    const b = r || (old ? { h: H - 1, ...old } : { h: H - 1, hist: {}, vol: {}, tr: [] });
    if (+b.h >= H) return r ? null : b;
    const hist = {}; for (const [k, a] of Object.entries(b.hist || {})) hist[k] = [...a];
    for (const id of rs) hist[id] = [];
    for (const [id, a] of Object.entries(add)) hist[id] = [...(hist[id] || []), ...a].slice(-MK.HIST);
    return { ...b, h: H, hist };
  }).catch((e) => console.warn('[coin] 차트 기록 실패', e));
}
export const hDoc = () => S.store.data.mkh?.stock || null;
export const histOf = (id) => hDoc()?.hist?.[id] || stockDoc()?.hist?.[id] || [px(id)];
export const volOf = (id) => (hDoc() || stockDoc())?.vol?.[id] || {};
// 배당: mkt/stock.dps[선수] = 1개당 누적 배당. 내 몫 = 개수 × (지금 dps − 내가 마지막으로 받은 때의 dps(stk.d))
const divOne = (s, dv) => r2(Math.max(0, (+s?.q || 0) * (dv - (+s?.d || 0))));
export const divPend = (w) => r2(Object.entries(stkOf(w)).reduce((a, [id, s]) => a + divOne(s, +stockDoc()?.dps?.[id] || 0), 0));
async function divClaim(pid) {
  const w = wal(pid); if (!w || divPend(w) < 0.01) return;
  const dps = stockDoc()?.dps || {};
  await S.store.tx('wallet', pid, (w0) => {
    if (!w0?.stk) return null; let t = 0; const stk = {};
    for (const [id, x] of Object.entries(w0.stk)) { const dv = +dps[id] || 0, g = aliveS(id, x) ? divOne(x, dv) : 0; t += g; stk[id] = g ? { ...x, d: dv } : x; }
    t = r2(t); if (t < 0.01) return null;
    return { ...w0, adj: r2((+w0.adj || 0) + t), stk, log: logPush(w0, { k: 'div', v: t }) };
  }).catch((e) => console.warn('[coin] 배당 받기 실패', e));
}
// 상장폐지된 코인 정리(폐지 직전까지 쌓인 배당은 주고 코인은 지움) · 지운 선수 코인은 멈춘 값 그대로 돌려줌
async function dlClaim(pid) {
  const w = wal(pid), sd = stockDoc(); if (!w?.stk || !sd) return;
  if (Object.entries(w.stk).every(([id, s]) => aliveS(id, s) && !(pDel(id) && +s?.q > 0))) return;
  const lost = [], paid = [];
  await S.store.tx('wallet', pid, (w0) => {
    if (!w0?.stk) return null; lost.length = 0; paid.length = 0; const stk = { ...w0.stk }, sr = { p: +w0.sr?.p || 0, c: +w0.sr?.c || 0 }; let log = w0.log, pay = 0;
    for (const [id, s] of Object.entries(w0.stk)) {
      if (aliveS(id, s)) {
        if (!pDel(id) || !(+s.q > 0)) continue;
        const p = px(id), q = +s.q, c = +s.c || 0, v = r2(q * p), g = divOne(s, +sd.dps?.[id] || 0);
        delete stk[id]; pay = r2(pay + v + g); paid.push({ id, q, p, v: r2(v + g) }); sr.p = r2(sr.p + v - c); sr.c += c;
        log = logPush({ log }, { k: 'sdel', v: r2(v + g), c, id, q, n: `${coinName(id)} ${q}개 × ${p.toLocaleString()} G` });
        continue;
      }
      const dl = sd.dl?.[id] || {}, g = (+s.e || 0) === (+dl.n || 0) - 1 ? divOne(s, +dl.dps || 0) : 0;
      delete stk[id]; pay = r2(pay + g); lost.push({ id, q: +s.q || 0, c: +s.c || 0 }); sr.p = r2(sr.p - (+s.c || 0)); sr.c += +s.c || 0;
      log = logPush({ log }, { k: 'sdl', v: g, c: +s.c || 0, n: `${coinName(id)} ${+s.q || 0}개` });
    }
    return lost.length || paid.length ? { ...w0, adj: r2((+w0.adj || 0) + pay), stk, sr, log } : null;
  }).catch((e) => console.warn('[coin] 상장폐지 정리 실패', e));
  for (const x of paid) toast(`💱 ${coinName(x.id)} 정리 · 선수가 명단에서 빠져 가진 ${x.q}개를 1개 ${gtxt(x.p)}로 돌려받았어요(${gtxt(x.v)})`);
  for (const x of lost) toast(`📉 ${coinName(x.id)} 상장폐지 · 가진 ${x.q}개(산 돈 ${gtxt(x.c)})가 사라졌어요`);
}
// 사고팔기(시장가): 같은 코인은 한 시간에 한 번 · 내 코인은 살 수 없음 · 산 금액 합 1만 G까지 · 사고팔기 전에 쌓인 배당을 먼저 받음
export async function trade(pid, id, buy, q) {
  await stockTick();
  const H = hrNo(), sd = stockDoc();
  if (!sd || +sd.h !== H) throw new Error('코인 값을 새로 받는 중이에요. 잠시 뒤 다시 눌러 주세요');
  q = Math.floor(+q || 0); if (q <= 0) throw new Error('수량을 넣어 주세요');
  if (pDel(id)) throw new Error('명단에서 빠진 선수의 코인은 사고팔 수 없어요(가진 코인은 그때 값으로 돌려받아요)');
  const p = +sd.px?.[id]; if (!p) throw new Error('없는 코인이에요');
  if (buy && id === pid) throw new Error('내 코인은 살 수 없어요(내 경기 결과로 값이 움직여서). 이미 가진 건 팔 수 있어요');
  const amt = q * p, f = Math.ceil(amt * (buy ? MK.BUY_FEE : MK.SELL_FEE));
  if (!confirm(`${coinName(id)} ${q.toLocaleString()}개를 ${buy ? '살까요' : '팔까요'}?\n1개 ${gtxt(p)} × ${q.toLocaleString()} = ${gtxt(amt)} · 수수료 ${gtxt(f)}\n${buy ? '내는 돈' : '받는 돈'} ${gtxt(buy ? amt + f : amt - f)}`)) return false;
  await wtx(pid, (w, can) => {
    if (+w.sth?.[id] === H) throw new Error('같은 코인은 한 시간에 한 번만 사고팔 수 있어요');
    const e = +sd.dl?.[id]?.n || 0, s0 = w.stk?.[id], s = s0 && (+s0.e || 0) === e ? s0 : { q: 0, c: 0 };
    const stk = { ...w.stk }, sth = { ...w.sth, [id]: H }, dv = +sd.dps?.[id] || 0, pd = divOne(s, dv);
    let log = pd ? logPush(w, { k: 'div', v: pd, n: coinName(id) }) : w.log;
    if (buy) {
      if (!can(amt + f)) throw new Error('쓸 수 있는 돈이 모자라요');
      if (invested(w) + amt > MK.STK_CAP) throw new Error(`코인은 산 금액 합 ${gtxt(MK.STK_CAP)}까지만 가질 수 있어요`);
      stk[id] = { q: +s.q + q, c: +s.c + amt, d: dv, e };
      return { ...w, adj: r2((+w.adj || 0) - amt - f + pd), stk, sth, log: logPush({ log }, { k: 'sbuy', v: -(amt + f), f, id, q, p, n: `${coinName(id)} ${q}개` }) };
    }
    if (q > +s.q) throw new Error('가진 코인보다 많이 팔 수 없어요');
    const left = +s.q - q, c2 = left ? Math.round(+s.c * left / +s.q) : 0, cp = +s.c - c2; if (left) stk[id] = { q: left, c: c2, d: dv, e }; else delete stk[id];
    const sr = { p: r2((+w.sr?.p || 0) + (amt - f) - cp), c: (+w.sr?.c || 0) + cp };
    return { ...w, adj: r2((+w.adj || 0) + amt - f + pd), stk, sth, sr, log: logPush({ log }, { k: 'ssell', v: amt - f, f, id, q, p, c: cp, n: `${coinName(id)} ${q}개` }) };
  });
  // 거래량(시간별)·체결 내역: 모두가 보는 차트 문서에. 실패해도 거래는 그대로
  S.store.tx('mkh', 'stock', (r) => { if (!r) return null; const vol = { ...(r.vol || {}) }, v = { ...(vol[id] || {}) }; v[H] = (+v[H] || 0) + q; for (const k of Object.keys(v)) if (+k < H - MK.HIST) delete v[k]; vol[id] = v; return { ...r, vol, tr: [{ id, t: buy ? 'b' : 's', q, p, at: xnow(), by: pid }, ...(r.tr || [])].slice(0, MK.TR_N) }; }).catch(soft('코인 거래량 기록'));
  toast(buy ? `${coinName(id)} ${q.toLocaleString()}개를 샀어요` : `${coinName(id)} ${q.toLocaleString()}개를 팔았어요`);
  return true;
}

// ---------- 옛 거래장 마무리(개편 전 경매·구매 주문) ----------
// 진행 중이던 경매는 취소(st:'cancel') · 열린 구매 주문은 취소 · 끝난 경매는 예전처럼 돈(done)·물건(got) 정리. 물건은 판매자에게 돌아간다
const gGive = (d, it) => {
  const n = { ...d, champs: { ...(d.champs || {}) }, skins: { ...(d.skins || {}) }, shards: +d.shards || 0 };
  if (it.k === 'champ') n.champs[it.id] = (+n.champs[it.id] || 0) + 1;
  else if (it.k === 'skin') { const x = n.skins[it.id]; n.skins[it.id] = x ? { ...x, n: (+x.n || 0) + 1 } : { n: 1, c: it.c, num: +it.num, name: it.name, tier: it.tier || '' }; }
  else if (it.k === 'shard') n.shards += it.n;
  return n;
};
async function receive(pid, lid, it) {
  if (it.k === 'item') return S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; if (w.rcv?.[lid]) return null; return { ...w, inv: { ...(w.inv || {}), [it.id]: (+w.inv?.[it.id] || 0) + it.n }, rcv: { ...prune(w.rcv), [lid]: dayNo() } }; });
  return S.store.tx('gacha', pid, (d0) => { const d = d0 || { pid, used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] }; if (d.mkRcv?.[lid]) return null; return { ...gGive(d, it), mkRcv: { ...prune(d.mkRcv), [lid]: dayNo() } }; });
}
const itName = (it) => (it.k === 'item' ? it.name || it.id : it.k === 'champ' ? `${it.name || it.id} (챔피언)` : it.k === 'skin' ? it.name || '스킨' : `가챠 조각 ×${it.n}`);
const LG = { busy: false, cut: false };
async function legacySettle(pid) {
  if (LG.busy || !coinDoc() || !S.store.loaded('mlist')) return;
  LG.busy = true;
  try {
    if (!LG.cut) { // 진행 중이던 경매·주문 취소(누구든 처음 본 사람이 한 번)
      LG.cut = true;
      for (const l of LST()) if (!l.bought && l.st !== 'cancel' && +l.end > cutAt()) await S.store.tx('mlist', l.id, (x) => (x && !x.bought && x.st !== 'cancel' && +x.end > cutAt() ? { ...x, st: 'cancel', end: cutAt(), cx: 'coin' } : null)).catch(() => {});
      const o = S.store.data.mkt?.ord?.o || {};
      if (Object.values(o).some((z) => z?.st === 'open')) await S.store.tx('mkt', 'ord', (r) => { if (!r?.o) return null; const m = { ...r.o }; let ch = false; for (const [k, z] of Object.entries(m)) if (z?.st === 'open') { m[k] = { ...z, st: 'cancel', end: cutAt() }; ch = true; } return ch ? { ...r, o: m } : null; }).catch(() => {});
    }
    for (const l of LST()) {
      if (l.fin) continue;
      const s = lstate(l); if (s.k === 'open') continue;
      if (pid && s.k === 'sold' && (l.by === pid || s.p === pid) && !wal(pid)?.done?.[l.id]) {
        const delta = (l.by === pid ? s.v - feeOf(l, s.v) : 0) - (s.p === pid ? s.v : 0);
        await S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; if (w.done?.[l.id]) return null; const esc2 = { ...(w.esc || {}) }; delete esc2[l.id]; return { ...w, adj: r2((+w.adj || 0) + delta), done: { ...prune(w.done, 120), [l.id]: dayNo() }, esc: esc2, log: logPush(w, { k: l.by === pid ? 'asell' : 'abuy', v: delta, n: itName(l.it) }) }; }).catch(soft('옛 경매 돈 정산'));
      }
      const to = s.k === 'sold' ? s.p : l.by;
      if (pid && to === pid && !l.got) { try { await receive(pid, l.id, l.it); await S.store.patch('mlist', l.id, { got: true }); toast(s.k === 'sold' ? `옛 거래장에서 산 '${itName(l.it)}'을(를) 받았어요` : `옛 거래장에 올린 '${itName(l.it)}'을(를) 돌려받았어요`); } catch (e) { soft('옛 경매 물건 전달')(e); } }
    }
    for (const l of LST()) {
      if (l.fin) continue; const s = lstate(l); if (s.k === 'open') continue;
      const ok = s.k === 'sold' ? l.got && !!wal(l.by)?.done?.[l.id] && !!wal(s.p)?.done?.[l.id] : l.got;
      if (ok) await S.store.tx('mlist', l.id, (x) => (x && !x.fin ? { ...x, fin: true, upto: xnow() } : null)).catch(() => {});
    }
    if (pid) { // 등록하다 멈춘 물건 되돌리기(지갑·가챠)
      const w = wal(pid), ids = new Set(Object.keys(S.store.data.mlist || {}));
      const es0 = Object.entries(w?.esc || {}).filter(([lid, e]) => ids.has(lid) || xnow() - +e.at > 180e3);
      if (es0.length) await S.store.tx('wallet', pid, (w0) => {
        if (!w0?.esc) return null; const es = { ...w0.esc }, inv = { ...(w0.inv || {}) }; let ch = false;
        for (const [lid, e] of es0) { if (!es[lid]) continue; if (!ids.has(lid) && xnow() - +e.at < 3 * D_MS) inv[e.it.id] = (+inv[e.it.id] || 0) + e.it.n; delete es[lid]; ch = true; }
        return ch ? { ...w0, inv, esc: es } : null;
      }).catch(soft('등록 멈춘 물건 되돌리기'));
      if (!LG.g) { LG.g = true; const g = await S.store.get('gacha', pid).catch(() => null); const stale = Object.entries(g?.mkEsc || {}).filter(([lid, e]) => ids.has(lid) || xnow() - +e.at > 180e3);
        if (stale.length) await S.store.tx('gacha', pid, (x) => { if (!x) return null; let n = { ...x }; const es = { ...(x.mkEsc || {}) }; let ch = false; for (const [lid, e] of stale) { if (!es[lid]) continue; if (!ids.has(lid) && xnow() - +e.at < 3 * D_MS) n = gGive(n, e.it); delete es[lid]; ch = true; } return ch ? { ...n, mkEsc: es } : null; }).catch(soft('가챠 물건 되돌리기')); }
    }
  } finally { LG.busy = false; }
}

// ---------- 크리스마스 아이템 → G(이벤트가 끝난 12/27부터, 본인이 코인 화면을 열 때 한 번에) ----------
const XC = { pid: '' };
// 아이템 1개 값(G): 기본 확률로 정한 값 ÷ 한 번에 받는 개수(천운 복권은 5장이 한 번에 나와서 1장 = ÷5)
export const xevUnitG = (x) => Math.round(xevG(x.p, x.shard) / (+x.give || 1));
// 이벤트 중 바로 G로 바꾸기(문파 금고·천운 복권 — 문파 금고가 없어져서, 2026-12-10). 보관함에서 뺀 뒤 부른다
export async function xmasCash(pid, g, n, name) {
  if (!pid || !(g > 0)) return 0;
  await S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; return { ...w, adj: r2((+w.adj || 0) + g), log: logPush(w, { k: 'xconv', v: g, n: `${name} ${n}개` }) }; });
  return g;
}
export async function xmasConv(pid, force) {
  if (!pid || xnow() < XEV.end || (!force && XC.pid === pid)) return 0;
  XC.pid = pid;
  const d = await S.store.get('xev', pid).catch(() => null); if (!d) return 0;
  let cv = d.cv || null;
  if (!cv) {
    const { xevItems } = await import('./xevent.js'), P = Object.fromEntries(xevItems().map((x) => [x.k, xevUnitG(x)]));
    await S.store.tx('xev', pid, (x) => {
      cv = null; if (!x || x.cv) { cv = x?.cv || null; return null; }
      const items = Object.entries(x.inv || {}).filter(([k, n]) => +n > 0 && P[k]); if (!items.length) return null;
      const inv = { ...x.inv }, keep = {}; let g = 0, n = 0;
      for (const [k, c] of items) { g += P[k] * +c; n += +c; keep[k] = +c; inv[k] = 0; }
      cv = { id: uid(), at: xnow(), g, n, inv: keep, paid: false };
      return { ...x, inv, cv };
    });
  }
  if (!cv || cv.paid) return 0;
  let got = 0;
  await S.store.tx('wallet', pid, (w0) => { got = 0; const w = { ...blankW(pid), ...(w0 || {}) }; if (w.xcv === cv.id) return null; got = cv.g; return { ...w, adj: r2((+w.adj || 0) + cv.g), xcv: cv.id, log: logPush(w, { k: 'xconv', v: cv.g, n: `크리스마스 아이템 ${cv.n}개` }) }; });
  await S.store.patch('xev', pid, { cv: { ...cv, paid: true } }).catch(soft('크리스마스 환전 완료 표시'));
  if (got) toast(`🎄 크리스마스 아이템 ${cv.n}개를 ${gtxt(got)}로 바꿨어요`);
  return got;
}

// ---------- 라인 지원 돈 지원(board.js) ----------
// 시장가 보정 k = 지금 총재산 중앙값(돈이 있는 사람) ÷ 개편 날 중앙값(mkt/coin.m0). 배율 = core.js laneW(낸 돈, k) · 이 배율에 드는 돈 = laneG(배율, k)
// 내면 지갑에서 바로 빠져 wallet.lbh(판 id)·lbv(G)로 맡긴다. 추첨이 끝나면(finishRun 한 사람이): 몰려서 추첨(roll)에 들어간 적 없음 → 돌려받음 · 추첨에 들어감 → 뽑히든 떨어지든 사라짐
export function laneK() {
  const m0 = +coinDoc()?.m0, med = median((S.st?.list || []).map((s) => wealth(s.id).total).filter((t) => t > 0));
  // 시장가 배율은 개편 날의 0.5~3배 안에서만 움직인다(사람들 재산이 갑자기 늘거나 줄어도 기준값이 너무 튀지 않게)
  return m0 > 0 && med > 0 ? Math.min(LMON.KMAX, Math.max(LMON.KMIN, med / m0)) : 1;
}
// 라인 지원 창에 보여 줄 값: { k, avail, pre[[배율, 값]], max(×3 값), min(×1.01 값) } — 데이터가 아직이면 받기 시작하고 null
export function laneInfo(pid) {
  if (!pid || !live()) return null;
  needData();
  if (loading()) return null;
  if (!coinDoc()) { ensureCut(); return null; }
  const k = laneK();
  return { k, avail: Math.floor(money(pid).avail), pre: LMON.PRE.map((w) => [w, laneG(w, k)]), max: laneG(LMON.WMAX, k), min: laneG(1.01, k), lbh: wal(pid)?.lbh || '' };
}
export async function laneBet(pid, rid, v) {
  v = Math.floor(+v || 0); if (v <= 0) throw new Error('금액을 넣어 주세요');
  const ok = await wtx(pid, (w, can) => {
    if (w.lbh) throw new Error('이미 다른 라인 지원 판에 낸 돈이 있어요(그 판이 끝나면 돌려받거나 쓰여요)');
    if (!can(v)) throw new Error('쓸 수 있는 돈이 모자라요');
    return { ...w, adj: r2((+w.adj || 0) - v), lbh: rid, lbv: v, log: logPush(w, { k: 'lbet', v: -v }) };
  });
  return !!ok;
}
export const laneBetBack = (pid, rid) => S.store.tx('wallet', pid, (w) => (w && w.lbh === rid ? { ...w, adj: r2((+w.adj || 0) + (+w.lbv || 0)), lbh: '', lbv: 0, ...(+w.lbv ? { log: logPush(w, { k: 'lback', v: +w.lbv }) } : {}) } : null)).catch(soft('라인 지원 돈 돌려주기'));
export const laneBetSpend = (pid, rid, n) => S.store.tx('wallet', pid, (w) => (w && w.lbh === rid ? { ...w, lbh: '', lbv: 0, log: logPush(w, { k: 'lspent', v: 0, g: +w.lbv || 0, n }) } : null)).catch(soft('라인 지원 돈 쓰기'));
export function availOf(pid) {
  if (!pid || !live()) return null;
  S.store.need('wallet'); S.store.need('mlist');
  return S.store.loaded('wallet') && S.store.loaded('mlist') ? Math.floor(money(pid).avail) : null;
}

// ---------- 화면을 열 때 뒤처리(코인 화면, 30초마다) ----------
// 개편 시각 · 옛 거래장 마무리 · 옛 자산 옮기기 · 상장폐지·지운 선수 코인 정리 · 배당 · 추첨 없이 닫힌 라인 지원 판에 낸 돈 돌려받기 · 크리스마스 아이템 환전
const HK = { busy: false };
export async function housekeep() {
  if (!live() || HK.busy || loading()) return;
  HK.busy = true;
  const pid = me();
  try {
    await ensureCut();
    await legacySettle(pid);
    if (pid) {
      await legacyConv(pid);
      await dlClaim(pid);
      await divClaim(pid);
      const bw = wal(pid), bd = S.store.data.meta?.board;
      if (bw?.lbh && bd && (bd.rid !== bw.lbh || bd.status === 'closed')) {
        if (+bw.lbv) await laneBetBack(pid, bw.lbh);
        else await S.store.tx('wallet', pid, (w) => (w && w.lbh === bw.lbh ? { ...w, lbh: '', lbk: '', adj: r2((+w.adj || 0) + 800), log: logPush(w, { k: 'lback', v: 800, n: '라인 지원에 쓴 추첨 상승권(추첨 없음) → 800 G' }) } : null)).catch(soft('상승권 돌려주기')); // 개편 전에 쓴 상승권: 추첨 없이 닫혔으면 800 G로
      }
      await xmasConv(pid).catch((e) => console.warn('[coin] 크리스마스 아이템 환전 실패', e));
    }
  } finally { HK.busy = false; }
}

// 관리자: 코인 시장 공개·비공개(처음 연 시각 = 수입 계산 시작은 그대로)
act('mkOpen', (d) => needAdmin(async () => {
  const on = d.v === '1', c = cfg();
  if (!confirm(on ? `코인 시장을 열까요?\n${c.openAt ? '처음 연 시각 이후의 경기 수입은 그대로 이어져요.' : '지금부터 경기 승패·출석으로 돈이 쌓이기 시작해요(모두 0 G에서 시작).'}` : '코인 시장을 다시 비공개로 돌릴까요?\n가진 돈·코인은 그대로고, 다시 열면 이어져요.')) return;
  const now = xnow();
  await S.store.patch('meta', 'settings', { market: { ...c, open: on, at: now, ...(on && !c.openAt ? { openAt: now } : {}) } });
  if (on) sysChat('🪙 코인 시장이 열렸어요! 메뉴 즐길 거리 > 코인에서 출석하고 코인을 사고팔아 보세요');
  toast(on ? '코인 시장을 열었어요' : '비공개로 돌렸어요'); refresh();
}));

export { LST, W, wal, cfg, dayNo, hrNo, H_MS, D_MS, loading, logPush, blankW, me, nameOf, needData, G, gtxt, live, r2, laneW, laneG };
