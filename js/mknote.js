// 내 알림(2026-12-09 시장 알림 → 2026-12-10 사이트 전체): 내 입찰이 밀림 · 낙찰 · 내 물건이 팔림 · 구매 주문 체결 · G를 받음
//   + 라인 추첨 결과 · 크리스마스 선물 받음 · 문파 이동 · 정기예금 만기(Worker)
// 저장: mknt/{선수} = { pid, n[최근 30 {id, k, t(문구), at, h(누르면 갈 주소)}], deleted:false } — 일이 생긴 쪽(입찰한 사람·산 사람·보낸 사람)이 받는 사람 문서에 붙인다
// 듣기: 로그인했으면 내 문서 하나만 실시간으로 구독(watchDoc, 알림이 올 때만 읽기 1번). 어느 화면에 있어도
//       새 알림은 토스트로 한 번 알려 주고, 오른쪽 위 종 버튼에 안 읽은 수를 붙인다. 종을 누르면 목록 창이 열리고 읽음 처리.
//       읽음은 이 기기에만(localStorage naejeon:ntseen:선수 = 마지막으로 본 시각)
import { S, loginId, toast, uid, xnow, act, esc, ic, modal, mh, fmtDT } from './core.js';

const NT = { pid: '', un: null, doc: null };
const K_SEEN = (p) => 'naejeon:ntseen:' + p, K_TOAST = (p) => 'naejeon:nttoast:' + p;
const lsGet = (k) => { try { return +localStorage.getItem(k) || 0; } catch { return 0; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} };
export const NT_KIND = { outbid: '⚠️', won: '🏆', sold: '💰', ord: '🛒', gift: '🎁', ordx: '🛒', fd: '🏦', lane: '🎲', xgift: '🎄', guild: '🏯' };
export const NT_MARKET = new Set(['outbid', 'won', 'sold', 'ord', 'gift', 'ordx', 'fd']); // 시장 화면 알림 칸에 보이는 종류

export const ntList = () => (NT.pid && NT.pid === loginId() ? (NT.doc?.n || []) : []);
export const ntSeen = () => lsGet(K_SEEN(NT.pid));
export const ntUnread = () => { const s = ntSeen(); return ntList().filter((n) => +n.at > s).length; };
export function ntRead() { const l = ntList(); if (!l.length) return; lsSet(K_SEEN(NT.pid), Math.max(...l.map((n) => +n.at || 0))); bell(); }

// ---------- 오른쪽 위 종 버튼 ----------
// PC: 검색 버튼(.fd-top) 바로 왼쪽(검색 버튼 너비를 재서 --fdw에 넣음). 휴대폰: 위쪽 줄 검색 버튼 왼쪽. 로그인 안 했으면 숨김
const fdw = () => { const fd = document.querySelector('.fd-top'); if (fd?.offsetWidth) document.documentElement.style.setProperty('--fdw', fd.offsetWidth + 'px'); };
function bell() {
  let b = document.getElementById('nt-top');
  if (!b) {
    const main = document.getElementById('main'); if (!main) return;
    main.insertAdjacentHTML('beforebegin', `<button type="button" id="nt-top" class="nt-top" data-a="ntOpen" title="내 알림" aria-label="내 알림" hidden>${ic('bell')}<b class="nt-n" hidden></b></button>`);
    b = document.getElementById('nt-top');
  }
  fdw();
  b.hidden = !NT.pid;
  document.body.classList.toggle('has-nt', !!NT.pid);
  const n = ntUnread(), el = b.querySelector('.nt-n');
  el.hidden = !n; el.textContent = n > 9 ? '9+' : String(n);
  b.classList.toggle('on', n > 0);
  b.setAttribute('aria-label', n ? `내 알림 · 안 읽은 ${n}개` : '내 알림');
}
addEventListener('resize', fdw);

export const ntItem = (n, s0) => `<li class="${+n.at > s0 ? 'new' : ''}"><i>${NT_KIND[n.k] || '🔔'}</i><a href="${esc(n.h || '#/home')}" data-a="close">${esc(n.t)}</a><small>${fmtDT(+n.at)}</small></li>`;
function ntModal() {
  const l = ntList(), s0 = ntSeen();
  modal(`${mh(`${ic('bell')}내 알림`)}<p class="mut sm nt-sub">최근 ${l.length}개 · 누르면 그 화면으로 가요 · 읽음은 이 기기에만 표시</p>
    ${l.length ? `<ul class="mk-ntl nt-all">${l.map((n) => ntItem(n, s0)).join('')}</ul>` : '<p class="mut sm nt-empty">아직 알림이 없어요. 입찰이 밀리거나 물건이 팔리거나, 라인 추첨·선물·문파 이동이 생기면 어느 화면에 있어도 알려 드려요.</p>'}`, 'nt-sheet');
  ntRead();
}
act('ntOpen', () => ntModal());

function onDoc(d) {
  NT.doc = d;
  const tk = K_TOAST(NT.pid), last = lsGet(tk), seen = lsGet(K_SEEN(NT.pid));
  // 새로 온 것만(이 기기에서 아직 안 띄운 것 · 읽음 처리 전 · 10분 안) 최대 3개 토스트
  const fresh = (d?.n || []).filter((n) => +n.at > Math.max(last, seen) && xnow() - +n.at < 10 * 60e3).slice(0, 3);
  if (fresh.length) { lsSet(tk, Math.max(...fresh.map((n) => +n.at))); fresh.reverse().forEach((n, i) => setTimeout(() => toast(`${NT_KIND[n.k] || "🔔"} ${n.t}`), i * 2600)); }
  bell();
  document.dispatchEvent(new CustomEvent('mknote'));
}
// 로그인이 바뀌면 구독을 다시 건다(여러 번 불러도 같으면 종 숫자만 다시 그림)
export function ntSync() {
  const pid = loginId(), want = pid && S.store?.watchDoc ? pid : '';
  if (want === NT.pid) { bell(); return; }
  try { NT.un?.(); } catch {}
  NT.un = null; NT.doc = null; NT.pid = want;
  if (want) NT.un = S.store.watchDoc('mknt', want, onDoc, () => {});
  bell();
}
// 알림 붙이기: 실패해도 본래 일(입찰·구매·보내기·추첨)은 그대로. 나 자신·명단에서 빠진 선수에게는 안 보냄
export function ntPush(pid, k, t, h = '#/cwallet') {
  if (!pid || pid === loginId() || S.store?.data?.players?.[pid]?.deleted) return Promise.resolve();
  const n = { id: uid(), k, t: String(t).slice(0, 120), at: xnow(), h };
  return S.store.tx('mknt', pid, (d) => ({ pid, deleted: false, n: [n, ...((d?.n) || [])].slice(0, 30) })).catch((e) => console.warn('[알림] 붙이기 실패', e));
}
