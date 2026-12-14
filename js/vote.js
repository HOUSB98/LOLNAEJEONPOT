// 투표: 로그인한 선수가 만들고, 로그인한 선수가 한 투표에 한 번씩 참여한다(바꿀 수 없음).
// 비밀 투표: 투표 문서 votes/{id} 에는 '누가 참여했는지'(voters{선수id: 1})만 남는다. 무엇을 골랐는지는 이름·시각 없는
// 투표 용지 ballots/{무작위 id} = { vid, o:[선택지 키] } 에 따로 담는다. 투표 용지는 아무도 실시간으로 받지 않고,
// 마감 뒤에 처음 본 사람이 한 번 세어 결과(res{키: 표 수}, resN)를 투표 문서에 적는다 → 진행 중에는 결과도, 누가 어디에 찍었는지도 안 보인다.
// 만든 사람은 본인 PIN(로그인·가챠와 같은 PIN)을 넣어 고치기·마감·삭제를 한다. 관리자는 어떤 투표든(모두 한꺼번에도) 지울 수 있다.
// 지우기는 문서를 없애지 않고 deleted:true. 새 투표는 만든 뒤 24시간 동안, 아직 참여하지 않은 접속자에게 알림 카드를 띄운다.
import { S, page, act, esc, col, refresh, toast, modal, closeModal, mh, ic, needAdmin, isAdmin, DOTS, navDots, loginId, go, ddMenu, pname, moreTop, emptyBox } from './core.js';
import { pinHash } from './gacha.js';
import { sysChat } from './social.js';

const MAX_T = 80, MAX_D = 400, MAX_O = 10, MAX_OT = 50, POP_MS = 864e5, DOT_MS = 3 * 864e5;
const DUR = [[3600e3, '1시간'], [6 * 3600e3, '6시간'], [864e5, '하루'], [3 * 864e5, '3일'], [7 * 864e5, '일주일']];
const VT = { open: false, title: '', desc: '', opts: ['', ''], multi: false, dur: 864e5, busy: false, sel: {}, casting: new Set(), OLD: {}, loading: false, noMore: false, res: new Set(), got: new Set(), hl: '', dd: '' };
const now = () => Math.round(S.store?.serverNow?.() || Date.now());
const rid = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join(''); // 시각이 섞이지 않은 무작위 id(투표 용지)
const all = () => { const live = col('votes'), ids = new Set(live.map((v) => v.id)); return [...live, ...Object.values(VT.OLD).filter((v) => v && !ids.has(v.id))]; };
const votes = () => all().filter((v) => v && !v.deleted && v.title && Array.isArray(v.opts)).sort((a, b) => b.at - a.at);
const ended = (v) => !!v.closed || now() >= +v.end;
const nVoters = (v) => Object.keys(v.voters || {}).length;
const store = (k) => ({ get() { try { return JSON.parse(localStorage.getItem(k())) || {}; } catch { return {}; } }, set(v) { try { localStorage.setItem(k(), JSON.stringify(v)); } catch {} } });
const MY = store(() => `naejeon:myvote:${S.key}:${loginId()}`); // 내가 고른 것(화면 표시용, 이 기기에만)
const POPX = store(() => `naejeon:votepop:${S.key}:${loginId()}`); // 알림 카드를 닫은 투표
const readKey = () => `naejeon:voteread:${S.key}:${loginId()}`;
const readAt = () => { try { return +localStorage.getItem(readKey()) || 0; } catch { return Infinity; } };
const trim = (o) => Object.fromEntries(Object.entries(o).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 40)); // 기기에 남기는 기록은 최근 40개까지
function ago(t) {
  const s = Math.max(0, (now() - t) / 1000);
  if (s < 60) return '방금 전'; if (s < 3600) return `${Math.floor(s / 60)}분 전`; if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`;
}
function left(v) {
  const ms = +v.end - now();
  if (ms >= 864e5) return `${Math.floor(ms / 864e5)}일 ${Math.floor((ms % 864e5) / 3600e3)}시간 남음`;
  if (ms >= 3600e3) return `${Math.floor(ms / 3600e3)}시간 ${Math.floor((ms % 3600e3) / 60e3)}분 남음`;
  return `${Math.max(1, Math.ceil(ms / 60e3))}분 남음`;
}
const endAt = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// ---------- 안 읽은 투표(메뉴 점) · 새 투표 알림 카드 ----------
export const unreadVotes = () => { const r = readAt(), me = loginId(); return votes().filter((v) => +v.at > r && now() - +v.at < DOT_MS && v.by !== me); };
DOTS.vote = () => unreadVotes().length > 0;
function markRead() {
  const top = Math.max(0, ...votes().map((v) => +v.at || 0));
  if (top > readAt()) { try { localStorage.setItem(readKey(), String(top)); } catch {} }
  navDots();
}
const popList = () => { const me = loginId(), x = POPX.get(); return votes().filter((v) => !ended(v) && now() - +v.at < POP_MS && v.by !== me && !(me && v.voters?.[me]) && !x[v.id]); };
let popT = 0;
// ---------- 진행 중인 투표 바로가기: PC 왼쪽 메뉴 위('내전 시작' 줄 아래) · 휴대폰 메뉴(더보기) 창 맨 위 ----------
// 아직 안 한 투표 → 마감이 가까운 순으로 하나를 크게 보여 주고, 여러 개면 개수 + 누르면 투표 화면. 받은 투표 목록으로만 그린다(읽기 없음)
const leftShort = (v) => { const ms = +v.end - now(); return ms >= 864e5 ? `${Math.floor(ms / 864e5)}일 남음` : ms >= 3600e3 ? `${Math.floor(ms / 3600e3)}시간 남음` : `${Math.max(1, Math.ceil(ms / 60e3))}분 남음`; };
function shortcut(m) {
  if (!S.store) return '';
  const me = loginId(), list = votes().filter((v) => !ended(v)).sort((a, b) => (!!(me && a.voters?.[me]) - !!(me && b.voters?.[me])) || +a.end - +b.end);
  if (!list.length) return '';
  const v = list[0], done = !!(me && v.voters?.[me]), soon = +v.end - now() < 3600e3;
  return `<a class="vsc ${m ? 'vsc-m' : ''} ${!m && S.page === 'vote' ? 'on' : ''}" href="${list.length > 1 ? '#/vote' : '#/vote/' + v.id}" ${m ? 'data-a="close"' : ''} title="진행 중인 투표: ${esc(v.title)}">
    <span class="vsc-h"><i class="vsc-dot" aria-hidden="true"></i><b>투표 진행 중</b>${list.length > 1 ? `<em>${list.length}</em>` : ''}<span class="vsc-left ${soon ? 'soon' : ''}">${ic('clock')}${leftShort(v)}</span></span>
    <span class="vsc-r"><span class="vsc-t">${esc(v.title)}</span>${done ? '<i class="vsc-b ok">✓ 참여</i>' : me ? '<i class="vsc-b go">참여 전</i>' : ''}</span></a>`;
}
function sideDraw() {
  const cta = document.querySelector('#side .side-cta'); if (!cta || !S.store) return; // 초대 링크 없는 화면 등 DB 연결 전에는 그리지 않음
  let el = document.getElementById('vtside');
  const html = shortcut(false);
  if (!html) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'vtside'; cta.after(el); }
  if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
}
moreTop.push(() => shortcut(true));
export function votePop() {
  sideDraw();
  if (popT) return;
  let n = 0;
  popT = setInterval(() => {
    if (++n > 240) { clearInterval(popT); popT = 0; return; }
    if (document.getElementById('splash') || document.body.classList.contains('np-locked') || document.getElementById('np-closed') || document.getElementById('pause')?.classList.contains('on')) return;
    clearInterval(popT); popT = 0; popDraw();
  }, 500);
}
function popDraw() {
  const list = S.page === 'vote' ? [] : popList();
  let el = document.getElementById('vtpop');
  if (!list.length) { el?.remove(); return; }
  const v = list[0];
  const html = `<i class="vtp-ic">${ic('vote')}</i><div class="vtp-t"><small>새로운 투표가 있어요${list.length > 1 ? ` · 외 ${list.length - 1}개` : ''}</small><b>${esc(v.title)}</b><span>${pname(v.by)} · ${left(v)} · ${nVoters(v)}명 참여</span></div>
    <div class="vtp-b"><button class="btn pri sm" data-a="vtPopGo" data-id="${v.id}">투표하러 가기</button><button class="btn ghost xs" data-a="vtPopX" aria-label="닫기" title="닫기">${ic('x')}</button></div>`;
  if (!el) { el = document.createElement('div'); el.id = 'vtpop'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
}
const popHide = (ids) => { const x = POPX.get(); ids.forEach((id) => (x[id] = 1)); POPX.set(trim(x)); document.getElementById('vtpop')?.remove(); };
act('vtPopGo', (d) => { popHide([d.id]); go('#/vote/' + d.id); });
act('vtPopX', () => popHide(popList().map((v) => v.id)));
// app.js onStore('votes'): 실시간으로 바뀌면(새 투표·참여) 화면·점·알림 카드를 다시
export function votesChanged() {
  if (S.page === 'vote') { refresh(); markRead(); } else navDots();
  sideDraw();
  if (document.getElementById('vtpop')) popDraw(); else votePop();
}
addEventListener('hashchange', () => { if (/^#\/vote/.test(location.hash)) document.getElementById('vtpop')?.remove(); setTimeout(sideDraw, 0); });
setInterval(() => { if (document.hidden || !S.store) return; if (S.page === 'vote') refresh(); if (document.getElementById('vtpop')) popDraw(); sideDraw(); }, 30e3); // 남은 시간·마감 전환

// ---------- 본인 확인(만든 사람의 PIN, 매번 묻는다) ----------
async function pinOk(pid, pin) {
  if (!pin) return false;
  const doc = await S.store.get('gacha', pid).catch(() => null);
  if (!doc?.pinHash) { toast('만든 사람의 PIN을 확인할 수 없어요'); return false; }
  return (await pinHash(pid, pin)) === doc.pinHash;
}
const pinField = (v) => `<label class="vt-pin">${ic('lock')}<input class="inp grow" id="vtpin" type="password" inputmode="numeric" autocomplete="off" placeholder="${esc(S.store.data.players?.[v.by]?.name || '만든 사람')}님의 PIN"></label>`;
function pinModal(v, title, body, btn, run, cls = 'pri') {
  const el = modal(`${mh(title)}<form class="col vt-pf" id="vtpf">${body}${pinField(v)}<div class="row"><span class="grow"></span><button type="button" class="btn ghost" data-a="close">취소</button><button class="btn ${cls}">${btn}</button></div></form>`);
  const inp = el.querySelector('#vtpin'); (el.querySelector('[autofocus]') || inp).focus();
  let busy = false;
  el.querySelector('#vtpf').onsubmit = async (e) => {
    e.preventDefault(); if (busy) return;
    const pin = inp.value.trim(); if (!pin) return inp.focus();
    busy = true;
    try {
      if (!(await pinOk(v.by, pin))) { busy = false; inp.value = ''; inp.focus(); return toast('PIN이 맞지 않아요'); }
      if ((await run(el)) !== false) closeModal();
    } catch (err) { toast('실패: ' + (err.code || err.message)); }
    busy = false;
  };
}
async function reload(id) { if (VT.OLD[id]) { const v = await S.store.get('votes', id).catch(() => null); if (v) VT.OLD[id] = v; } refresh(); }

// ---------- 결과 세기(마감 뒤 한 번) ----------
async function count(v) {
  if (VT.res.has(v.id)) return;
  VT.res.add(v.id);
  try {
    const res = Object.fromEntries(v.opts.map((o) => [o.k, 0]));
    let n = 0;
    if (nVoters(v)) {
      let after = '';
      for (let i = 0; i < 20; i++) {
        const b = await S.store.byField('ballots', 'vid', v.id, after, 100);
        b.forEach((x) => { n++; (Array.isArray(x.o) ? x.o : []).forEach((k) => { if (k in res) res[k]++; }); });
        if (b.length < 100) break; after = b[b.length - 1].id;
      }
    }
    await S.store.tx('votes', v.id, (d) => (d && !d.res ? { ...d, res, resN: n } : null));
    await reload(v.id);
  } catch (e) { console.warn('[vote] 결과 세기 실패', e); setTimeout(() => VT.res.delete(v.id), 30e3); }
}
// 마감 직후 몇 초는 막 넣은 투표 용지가 저장 중일 수 있어 조금 기다렸다가 센다
const countDue = (v) => !v.res && ended(v) && now() >= (v.closed ? +v.closedAt || 0 : +v.end) + 4000;

// ---------- 화면 ----------
function optRows(v, me) {
  const done = ended(v), voted = !!(me && v.voters?.[me]), mine = new Set(MY.get()[v.id] || []), sel = VT.sel[v.id] || new Set();
  if (done) {
    if (!v.res) return `<div class="vt-wait">${ic('clock')}결과를 세는 중이에요…</div>`;
    const total = v.opts.reduce((a, o) => a + (+v.res[o.k] || 0), 0), top = Math.max(0, ...v.opts.map((o) => +v.res[o.k] || 0));
    return `<div class="vt-os res">${v.opts.map((o) => { const c = +v.res[o.k] || 0, p = total ? Math.round((c / total) * 100) : 0, win = top > 0 && c === top;
      return `<div class="vt-o r ${win ? 'win' : ''} ${mine.has(o.k) ? 'mine' : ''}"><i class="vt-bar" style="width:${p}%"></i><span class="vt-ot">${win ? ic('crown') : ''}${esc(o.t)}${mine.has(o.k) ? '<em>내 선택</em>' : ''}</span><b class="mono">${c}표 <small>${p}%</small></b></div>`; }).join('')}</div>`;
  }
  if (voted || !me) return `<div class="vt-os">${v.opts.map((o) => `<div class="vt-o off ${mine.has(o.k) ? 'mine' : ''}"><i class="vt-ck ${v.multi ? 'sq' : ''}"></i><span class="vt-ot">${esc(o.t)}${mine.has(o.k) ? '<em>내 선택</em>' : ''}</span></div>`).join('')}</div>`;
  return `<div class="vt-os" role="${v.multi ? 'group' : 'radiogroup'}">${v.opts.map((o) => `<button type="button" class="vt-o ${sel.has(o.k) ? 'on' : ''}" data-a="vtPick" data-id="${v.id}" data-k="${o.k}" role="${v.multi ? 'checkbox' : 'radio'}" aria-checked="${sel.has(o.k)}"><i class="vt-ck ${v.multi ? 'sq' : ''}"></i><span class="vt-ot">${esc(o.t)}</span></button>`).join('')}</div>`;
}
function card(v, me) {
  const done = ended(v), voted = !!(me && v.voters?.[me]), n = nVoters(v), mineV = me && v.by === me;
  const names = Object.keys(v.voters || {}).map((id) => S.store.data.players?.[id]?.name || '?').sort((a, b) => a.localeCompare(b, 'ko'));
  const menu = ddMenu(`${mineV && !done ? `<button data-a="vtEdit" data-id="${v.id}">${ic('edit')}고치기</button><button data-a="vtClose" data-id="${v.id}">${ic('lock')}지금 마감</button>` : ''}${mineV ? `<button class="danger" data-a="vtDel" data-id="${v.id}">${ic('trash')}삭제</button>` : ''}<button class="danger" data-a="vtAdminDel" data-id="${v.id}">${ic('shield')}관리자 삭제</button>`, VT.dd === v.id ? 'xs open' : 'xs'); // 실시간으로 다시 그려도 열어 둔 ⋯ 메뉴는 그대로
  const sel = VT.sel[v.id]?.size || 0, busy = VT.casting.has(v.id);
  const foot = done ? `<span class="vt-st">${v.res ? `${ic('flag')}마감 · ${v.resN ?? n}표` : '마감'}</span>`
    : voted ? `<span class="vt-st ok">✓ 투표 완료 · 결과는 마감 뒤 공개</span>`
    : !me ? '<span class="vt-st">로그인한 선수만 투표할 수 있어요</span>'
    : `<button class="btn pri vt-go" data-a="vtCast" data-id="${v.id}" ${sel && !busy ? '' : 'disabled'}>${ic('vote')}${busy ? '넣는 중…' : sel ? `투표하기${v.multi ? ` (${sel}개)` : ''}` : v.multi ? '고른 뒤 투표하기' : '하나를 고르세요'}</button>`;
  return `<article class="panel vt-card ${done ? 'done' : voted ? 'voted' : 'live'} ${VT.hl === v.id ? 'hl' : ''}" id="vt-${v.id}" data-k="v-${v.id}">
    <header class="vt-h"><span class="vt-by">${ic('user')}${pname(v.by)}</span><small class="mut">${ago(v.at)}${v.edited ? ' · 고침' : ''}</small><span class="grow"></span>
      <span class="vt-left ${done ? 'end' : +v.end - now() < 3600e3 ? 'soon' : ''}" title="마감 ${endAt(v.closed ? v.closedAt || v.end : v.end)}">${ic('clock')}${done ? '마감됨' : left(v)}</span>${menu}</header>
    <h3 class="vt-ti">${esc(v.title)}</h3>${v.desc ? `<p class="vt-desc">${esc(v.desc)}</p>` : ''}
    ${(() => { const tp = done ? 100 : Math.max(0, Math.min(100, ((now() - +v.at) / Math.max(1, +v.end - +v.at)) * 100)), tot = S.st?.list?.length || 0, pp = tot ? Math.min(100, (n / tot) * 100) : 0;
      return `<div class="vt-prog"><div class="vt-pb t ${done ? 'end' : tp > 85 ? 'soon' : ''}"><span>${done ? '마감' : '남은 시간'}</span><i style="--p:${tp.toFixed(1)}%"></i></div><div class="vt-pb p"><span>참여 ${n}${tot ? `/${tot}` : ''}명</span><i style="--p:${pp.toFixed(1)}%"></i></div></div>`; })()}
    <div class="vt-tags"><span>${v.multi ? '여러 개 선택' : '하나만 선택'}</span><span>${ic('lock')}비밀 투표</span>${done ? '' : `<span>마감 ${endAt(v.end)}</span>`}</div>
    ${optRows(v, me)}
    <footer class="vt-f">${foot}</footer>
    <div class="vt-who"><b>${ic('users')}${n}명 참여</b>${names.length ? `<span class="vt-nm">${names.map((x) => `<i>${esc(x)}</i>`).join('')}</span>` : '<span class="mut">아직 아무도 참여하지 않았어요</span>'}</div>
  </article>`;
}
function form(me) {
  if (!VT.open) return `<button class="panel vt-open" data-a="vtOpen" ${me ? '' : 'disabled'}>${ic('plus')}<span>${me ? '새 투표 만들기' : '로그인한 선수만 투표를 만들 수 있어요'}</span>${ic('vote')}</button>`;
  return `<form class="panel vt-form" id="vtf" onsubmit="return false">
    <div class="vt-fh">${ic('vote')}<b>새 투표</b><small class="mut">만든 사람: ${pname(me)} · 본인 PIN으로 고치거나 지울 수 있어요</small></div>
    <input id="vtt" class="inp vt-tin" maxlength="${MAX_T}" placeholder="무엇을 정할까요? (예: 이번 주 내전 날짜)" value="${esc(VT.title)}" data-i="vtT" autocomplete="off">
    <textarea id="vtd" class="inp vt-din" maxlength="${MAX_D}" placeholder="설명 (선택)" data-i="vtD">${esc(VT.desc)}</textarea>
    <div class="vt-oin">${VT.opts.map((o, i) => `<div class="vt-oi"><span class="mono">${i + 1}</span><input class="inp" id="vto${i}" maxlength="${MAX_OT}" placeholder="선택지 ${i + 1}" value="${esc(o)}" data-i="vtO" data-n="${i}" autocomplete="off">${VT.opts.length > 2 ? `<button type="button" class="btn ghost xs" data-a="vtODel" data-n="${i}" aria-label="선택지 ${i + 1} 빼기" title="빼기">${ic('x')}</button>` : ''}</div>`).join('')}
      ${VT.opts.length < MAX_O ? `<button type="button" class="btn ghost sm vt-add" data-a="vtOAdd">${ic('plus')}선택지 추가</button>` : ''}</div>
    <div class="vt-set"><span class="vt-lb">마감</span><div class="vt-dur">${DUR.map(([ms, t]) => `<button type="button" class="${VT.dur === ms ? 'on' : ''}" data-a="vtDur" data-ms="${ms}" aria-pressed="${VT.dur === ms}">${t}</button>`).join('')}</div>
      <label class="vt-multi"><input type="checkbox" data-c="vtMulti" ${VT.multi ? 'checked' : ''}> 여러 개 고를 수 있게</label></div>
    <div class="row vt-fb"><span class="grow"></span><button type="button" class="btn ghost" data-a="vtCancel">취소</button><button type="button" class="btn pri" data-a="vtMake" ${VT.busy ? 'disabled' : ''}>${ic('vote')}투표 만들기</button></div>
  </form>`;
}
page('vote', {
  render(hid) {
    const me = loginId(), list = votes();
    VT.dd = document.querySelector('#main .vt-card .dd.open')?.closest('.vt-card')?.id.slice(3) || '';
    if (hid && hid !== VT.hl) VT.hl = hid;
    if (hid && !list.some((v) => v.id === hid) && !VT.got.has(hid)) { VT.got.add(hid); S.store.get('votes', hid).then((v) => { if (v) { VT.OLD[hid] = v; refresh(); } }).catch(() => {}); }
    const live = list.filter((v) => !ended(v)), done = list.filter(ended);
    live.sort((a, b) => (!!(me && a.voters?.[me]) - !!(me && b.voters?.[me])) || +a.end - +b.end); // 아직 안 한 투표 → 마감이 가까운 순
    list.filter(countDue).forEach(count);
    const loading = S.store.got?.('votes') === false;
    return `<div class="h2row"><h1>${ic('vote')}투표</h1><span class="tag">${live.length}개 진행 중</span></div>
      <p class="hint">${ic('lock')} 비밀 투표예요. <b>누가 참여했는지</b>만 보이고, 누가 어디에 찍었는지는 아무도 몰라요. 결과는 마감된 뒤에 공개돼요.</p>
      ${form(me)}
      <section class="vt-sec"><h2 class="vt-h2">진행 중 <small>${live.length}</small></h2>
        <div class="vt-list">${live.map((v) => card(v, me)).join('') || (loading ? '<div class="panel empty">투표를 불러오는 중…</div>' : emptyBox('vote', '진행 중인 투표가 없어요', '내전 날짜·규칙처럼 다 같이 정할 일이 있으면 투표를 열어 보세요. 누가 어디에 찍었는지는 아무도 몰라요.', me && !VT.open ? `<button class="btn pri sm" data-a="vtOpen">${ic('plus')}새 투표 만들기</button>` : ''))}</div></section>
      ${done.length ? `<section class="vt-sec"><h2 class="vt-h2">마감된 투표 <small>${done.length}</small></h2><div class="vt-list">${done.map((v) => card(v, me)).join('')}</div></section>` : ''}
      ${!loading && !VT.noMore && col('votes').length >= 8 ? `<button class="btn block ghost" data-a="vtMore" ${VT.loading ? 'disabled' : ''}>${VT.loading ? '불러오는 중…' : '이전 투표 더 보기'}</button>` : ''}
      ${isAdmin() ? `<div class="vt-adm"><button class="btn ghost sm danger" data-a="vtAdminAll">${ic('trash')}관리자: 투표 모두 지우기</button></div>` : ''}`;
  },
  after(entering) {
    if (S.store.got?.('votes') !== false) markRead();
    document.getElementById('vtpop')?.remove();
    if (entering && VT.hl) {
      const el = document.getElementById('vt-' + VT.hl);
      if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => { VT.hl = ''; el.classList.remove('hl'); }, 2600); }
    }
  },
});

// ---------- 만들기 ----------
act('vtOpen', () => { if (!loginId()) return toast('로그인한 선수만 투표를 만들 수 있어요'); VT.open = true; refresh(); setTimeout(() => document.getElementById('vtt')?.focus(), 50); });
act('vtCancel', () => { VT.open = false; refresh(); });
act('vtT', (d, el) => { VT.title = el.value; });
act('vtD', (d, el) => { VT.desc = el.value; });
act('vtO', (d, el) => { VT.opts[+d.n] = el.value; });
act('vtOAdd', () => { if (VT.opts.length >= MAX_O) return; VT.opts.push(''); refresh(); setTimeout(() => document.getElementById('vto' + (VT.opts.length - 1))?.focus(), 50); });
act('vtODel', (d) => { if (VT.opts.length <= 2) return; VT.opts.splice(+d.n, 1); refresh(); });
act('vtDur', (d) => { VT.dur = +d.ms; refresh(); });
act('vtMulti', (d, el) => { VT.multi = el.checked; });
const cleanOpts = (arr) => { const seen = new Set(); return arr.map((t) => String(t).trim().slice(0, MAX_OT)).filter((t) => t && !seen.has(t) && seen.add(t)); };
act('vtMake', () => {
  const me = loginId(); if (!me) return toast('로그인한 선수만 투표를 만들 수 있어요');
  const title = VT.title.trim().slice(0, MAX_T), desc = VT.desc.trim().slice(0, MAX_D), opts = cleanOpts(VT.opts);
  if (!title) { document.getElementById('vtt')?.focus(); return toast('투표 제목을 적어 주세요'); }
  if (opts.length < 2) return toast('서로 다른 선택지를 2개 이상 적어 주세요');
  const fake = { by: me };
  pinModal(fake, `${ic('vote')}투표 만들기`, `<p class="mut"><b>${esc(title)}</b> · 선택지 ${opts.length}개 · ${DUR.find((x) => x[0] === VT.dur)?.[1] || ''} 뒤 마감</p><p class="hint">본인 PIN을 넣으면 투표가 올라가요. 나중에 고치거나 지울 때도 이 PIN을 써요.</p>`, '올리기', async () => {
    VT.busy = true;
    try {
      await S.store.clockSoon?.();
      const at = Math.round(now()), id = at.toString(36) + rid().slice(0, 6);
      await S.store.put('votes', id, { at, by: me, title, desc, opts: opts.map((t, i) => ({ k: 'o' + i, t })), multi: !!VT.multi, end: at + VT.dur, closed: false, voters: {}, deleted: false });
      Object.assign(VT, { open: false, title: '', desc: '', opts: ['', ''], multi: false, dur: 864e5, hl: id });
      toast('투표를 올렸어요');
      sysChat(`🗳️ 새 투표가 올라왔어요: ${title}`);
    } finally { VT.busy = false; refresh(); }
  });
});

// ---------- 투표하기 ----------
act('vtPick', (d) => {
  const v = votes().find((x) => x.id === d.id); if (!v || ended(v)) return;
  const s = VT.sel[d.id] || (VT.sel[d.id] = new Set());
  if (v.multi) { if (s.has(d.k)) s.delete(d.k); else s.add(d.k); } else { const on = s.has(d.k); s.clear(); if (!on) s.add(d.k); }
  refresh();
});
act('vtCast', async (d) => {
  const me = loginId(), sel = [...(VT.sel[d.id] || [])], v = votes().find((x) => x.id === d.id);
  if (!me) return toast('로그인한 선수만 투표할 수 있어요');
  if (!v || !sel.length || VT.casting.has(d.id)) return;
  if (!confirm(`'${v.opts.filter((o) => sel.includes(o.k)).map((o) => o.t).join(', ')}'에 투표할까요?\n한 번 넣으면 바꿀 수 없어요.`)) return;
  VT.casting.add(d.id); refresh();
  let ok = false, why = '';
  try {
    await S.store.tx('votes', d.id, (x) => {
      ok = false;
      if (!x || x.deleted) { why = '지워진 투표예요'; return null; }
      if (x.closed || now() >= +x.end) { why = '이미 마감된 투표예요'; return null; }
      if (x.voters?.[me]) { why = '이미 투표했어요'; return null; }
      const keys = new Set((x.opts || []).map((o) => o.k));
      if (sel.some((k) => !keys.has(k)) || (!x.multi && sel.length > 1)) { why = '선택지가 바뀌었어요. 다시 골라 주세요'; return null; }
      ok = true; return { ...x, voters: { ...(x.voters || {}), [me]: 1 } };
    });
    if (!ok) { toast(why || '투표하지 못했어요'); return; }
    // 참여 표시가 된 뒤 이름 없는 투표 용지를 넣는다(실패하면 몇 번 더)
    for (let i = 0; ; i++) {
      try { await S.store.put('ballots', rid(), { vid: d.id, o: sel, deleted: false }); break; }
      catch (e) { if (i >= 3) throw e; await new Promise((r) => setTimeout(r, 800 * (i + 1))); }
    }
    MY.set(trim({ ...MY.get(), [d.id]: sel }));
    delete VT.sel[d.id];
    toast('투표했어요. 결과는 마감 뒤에 공개돼요');
    reload(d.id);
  } catch (e) { toast('투표 실패: ' + (e.code || e.message)); }
  finally { VT.casting.delete(d.id); refresh(); }
});
act('vtMore', async () => {
  if (VT.loading) return; VT.loading = true; refresh();
  try {
    const oldest = Math.min(...all().map((v) => +v.at || Infinity));
    const docs = await S.store.older('votes', Number.isFinite(oldest) ? oldest : now() + 1, 10);
    docs.forEach((v) => (VT.OLD[v.id] = v));
    if (docs.length < 10) VT.noMore = true;
  } catch (e) { toast('불러오기 실패: ' + (e.code || e.message)); }
  VT.loading = false; refresh();
});

// ---------- 만든 사람: 고치기 · 마감 · 삭제(본인 PIN) ----------
const find = (id) => votes().find((v) => v.id === id);
act('vtEdit', (d) => {
  const v = find(d.id); if (!v || ended(v)) return;
  if (v.by !== loginId()) return toast('만든 사람만 고칠 수 있어요');
  const lock = nVoters(v) > 0;
  const body = `<input class="inp" id="vte-t" maxlength="${MAX_T}" value="${esc(v.title)}" placeholder="제목" autofocus autocomplete="off">
    <textarea class="inp vt-din" id="vte-d" maxlength="${MAX_D}" placeholder="설명 (선택)">${esc(v.desc || '')}</textarea>
    ${lock ? `<p class="hint">이미 ${nVoters(v)}명이 참여해서 선택지는 바꿀 수 없어요.</p>` : `<textarea class="inp vt-din" id="vte-o" placeholder="선택지(한 줄에 하나)">${esc(v.opts.map((o) => o.t).join('\n'))}</textarea><p class="hint">선택지는 한 줄에 하나씩, 2~${MAX_O}개.</p>`}
    <label class="vt-lb2">마감 <select class="inp" id="vte-e"><option value="0">그대로 (${endAt(v.end)})</option>${DUR.map(([ms, t]) => `<option value="${ms}">지금부터 ${t}</option>`).join('')}</select></label>`;
  pinModal(v, `${ic('edit')}투표 고치기`, body, '저장', async (el) => {
    const title = el.querySelector('#vte-t').value.trim().slice(0, MAX_T), desc = el.querySelector('#vte-d').value.trim().slice(0, MAX_D), add = +el.querySelector('#vte-e').value;
    if (!title) { toast('제목을 적어 주세요'); return false; }
    let opts = null;
    if (!lock) {
      const ts = cleanOpts(el.querySelector('#vte-o').value.split('\n')).slice(0, MAX_O);
      if (ts.length < 2) { toast('서로 다른 선택지를 2개 이상 적어 주세요'); return false; }
      const old = Object.fromEntries(v.opts.map((o) => [o.t, o.k])); let nx = Math.max(-1, ...v.opts.map((o) => +String(o.k).slice(1) || 0)) + 1;
      opts = ts.map((t) => ({ k: old[t] || 'o' + nx++, t }));
    }
    let ok = false, why = '';
    await S.store.tx('votes', v.id, (x) => {
      ok = false;
      if (!x || x.deleted || x.closed || now() >= +x.end) { why = '이미 마감되었거나 지워진 투표예요'; return null; }
      if (opts && Object.keys(x.voters || {}).length) { why = '그사이 누가 참여해서 선택지는 바꿀 수 없어요'; return null; }
      ok = true; return { ...x, title, desc, ...(opts ? { opts } : {}), ...(add ? { end: now() + add } : {}), edited: now() };
    });
    if (!ok) { toast(why); return false; }
    toast('투표를 고쳤어요'); VT.sel[v.id]?.clear(); reload(v.id);
  });
});
act('vtClose', (d) => {
  const v = find(d.id); if (!v || ended(v)) return;
  if (v.by !== loginId()) return toast('만든 사람만 마감할 수 있어요');
  pinModal(v, `${ic('lock')}지금 마감`, `<p class="mut"><b>${esc(v.title)}</b> 투표를 지금 마감하고 결과를 공개할까요? (${nVoters(v)}명 참여)</p>`, '마감하기', async () => {
    await S.store.tx('votes', v.id, (x) => (x && !x.deleted && !x.closed ? { ...x, closed: true, closedAt: now() } : null));
    toast('투표를 마감했어요. 곧 결과가 나와요'); reload(v.id);
    setTimeout(() => refresh(), 4500);
  });
});
async function remove(id, by) {
  await S.store.patch('votes', id, { deleted: true, deletedBy: by, deletedAt: Date.now() });
  if (VT.OLD[id]) VT.OLD[id] = { ...VT.OLD[id], deleted: true };
  toast('투표를 지웠어요'); refresh();
}
act('vtDel', (d) => {
  const v = find(d.id); if (!v) return;
  if (v.by !== loginId()) return toast('만든 사람만 지울 수 있어요');
  pinModal(v, `${ic('trash')}투표 삭제`, `<p class="mut"><b>${esc(v.title)}</b> 투표를 지울까요? 참여 기록과 결과도 함께 안 보이게 돼요.</p>`, '삭제', () => remove(v.id, 'author'), 'danger');
});
act('vtAdminDel', (d) => needAdmin(() => { const v = find(d.id); if (v && confirm(`관리자 권한으로 '${v.title}' 투표를 지울까요?`)) remove(v.id, 'admin').catch((e) => toast('삭제 실패: ' + (e.code || e.message))); }));
act('vtAdminAll', () => needAdmin(async () => {
  try {
    const got = Object.fromEntries(all().map((v) => [v.id, v]));
    for (let i = 0; i < 50; i++) { // 실시간으로 받지 않은 이전 투표까지 모두 읽는다
      const oldest = Math.min(...Object.values(got).map((v) => +v.at || Infinity));
      const docs = await S.store.older('votes', Number.isFinite(oldest) ? oldest : now() + 1, 50);
      docs.forEach((v) => (got[v.id] = v)); if (docs.length < 50) break;
    }
    const list = Object.values(got).filter((v) => !v.deleted);
    if (!list.length) return toast('지울 투표가 없어요');
    if (!confirm(`투표 ${list.length}개를 모두 지울까요? (진행 중인 것도 포함)`)) return;
    await S.store.bulk(async () => { for (const v of list) await S.store.patch('votes', v.id, { deleted: true, deletedBy: 'admin', deletedAt: Date.now() }); });
    list.forEach((v) => { if (VT.OLD[v.id]) VT.OLD[v.id] = { ...VT.OLD[v.id], deleted: true }; });
    toast(`투표 ${list.length}개를 지웠어요`); refresh();
  } catch (e) { toast('삭제 실패: ' + (e.code || e.message)); }
}));
