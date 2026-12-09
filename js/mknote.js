// 시장 알림(2026-12-09): 내 입찰이 밀림 · 낙찰 · 내 물건이 팔림 · 구매 주문 체결 · G를 받음
// 저장: mknt/{선수} = { pid, n[최근 30 {id, k, t(문구), at, h(누르면 갈 주소)}], deleted:false } — 일이 생긴 쪽(입찰한 사람·산 사람·보낸 사람)이 받는 사람 문서에 붙인다
// 듣기: 로그인했고 시장이 열려 있으면 내 문서 하나만 실시간으로 구독(watchDoc, 알림이 올 때만 읽기 1번). 어느 화면에 있어도
//       새 알림은 토스트로 한 번 알려 주고, 메뉴 '시장'에 점을 붙인다. 읽음은 이 기기에만(localStorage naejeon:ntseen:선수 = 마지막으로 본 시각)
import { S, loginId, settings, toast, DOTS, navDots, uid } from './core.js';

const NT = { pid: '', un: null, doc: null, boot: 0 };
const K_SEEN = (p) => 'naejeon:ntseen:' + p, K_TOAST = (p) => 'naejeon:nttoast:' + p;
const lsGet = (k) => { try { return +localStorage.getItem(k) || 0; } catch { return 0; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} };
export const NT_KIND = { outbid: '⚠️', won: '🏆', sold: '💰', ord: '🛒', gift: '🎁', ordx: '🛒' };

export const ntList = () => (NT.pid && NT.pid === loginId() ? (NT.doc?.n || []) : []);
export const ntUnread = () => { const s = lsGet(K_SEEN(NT.pid)); return ntList().filter((n) => +n.at > s).length; };
export function ntRead() { const l = ntList(); if (!l.length) return; lsSet(K_SEEN(NT.pid), Math.max(...l.map((n) => +n.at || 0))); navDots(); }
DOTS.market = () => ntUnread() > 0;

function onDoc(d) {
  NT.doc = d;
  const tk = K_TOAST(NT.pid), last = lsGet(tk), seen = lsGet(K_SEEN(NT.pid));
  // 새로 온 것만(이 기기에서 아직 안 띄운 것 · 읽음 처리 전 · 10분 안) 최대 3개 토스트
  const fresh = (d?.n || []).filter((n) => +n.at > Math.max(last, seen) && Date.now() - +n.at < 10 * 60e3).slice(0, 3);
  if (fresh.length) { lsSet(tk, Math.max(...fresh.map((n) => +n.at))); fresh.reverse().forEach((n, i) => setTimeout(() => toast(`${NT_KIND[n.k] || "🔔"} ${n.t}`), i * 2600)); }
  navDots();
  if (S.page === 'market') document.dispatchEvent(new CustomEvent('mknote'));
}
// 로그인·시장 열림이 바뀌면 구독을 다시 건다(여러 번 불러도 같으면 아무것도 안 함)
export function ntSync() {
  const pid = loginId(), want = pid && settings().market?.open && S.store?.watchDoc ? pid : '';
  if (want === NT.pid) return;
  try { NT.un?.(); } catch {}
  NT.un = null; NT.doc = null; NT.pid = want;
  if (want) NT.un = S.store.watchDoc('mknt', want, onDoc, () => {});
  navDots();
}
// 알림 붙이기: 실패해도 본래 일(입찰·구매·보내기)은 그대로
export function ntPush(pid, k, t, h = '#/market') {
  if (!pid || pid === loginId()) return Promise.resolve();
  const n = { id: uid(), k, t: String(t).slice(0, 120), at: Date.now(), h };
  return S.store.tx('mknt', pid, (d) => ({ pid, deleted: false, n: [n, ...((d?.n) || [])].slice(0, 30) })).catch((e) => console.warn('[market] 알림 실패', e));
}
