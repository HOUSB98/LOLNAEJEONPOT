// 로그인: 사이트를 열면(어느 화면 주소로 들어와도) 등록된 선수 이름을 고르고 그 선수의 본인 PIN을 넣어야 들어온다.
// - 선수 목록에 없는 사람은 들어올 수 없다(관리자가 관리 > 선수 관리에서 추가해야 이름이 생김). 지운 선수(deleted)도 못 들어옴
// - PIN은 가챠·크리스마스 이벤트와 같은 본인 PIN(gacha/{선수}.pinHash, js/gacha.js pinHash). PIN이 없는 선수는 이름을 누르면 새로 정한다
// - 로그인하면 가챠·이벤트도 그 선수로 열린 상태(gmeSet)가 되고, 내 페이지는 그 선수가 먼저 보인다(js/me.js)
// - 접속 유지: 화면을 보고 있는 동안은 계속 유지하고, 떠난(탭을 닫거나 숨긴) 뒤 30분이 지나면 다시 묻는다
// - 관리자 PIN으로도 들어올 수 있다(선수가 아닌 관리자가 선수를 추가할 수 있게)
// 이 확인은 화면 단계의 잠금이다(데이터 자체의 보안은 초대 링크 코드와 Firestore 규칙이 맡는다)
import { S, esc, toast, settings, col, sha, act, moreHooks, modal, mh, closeModal, LANE_ICON, champImgMap } from './core.js';
import { LANES, LANE_NAME } from './stats.js';
import { pinHash, gmeSet } from './gacha.js';

const TTL = 30 * 60e3; // 떠난 뒤 이만큼 지나면 다시 로그인
const K = () => 'naejeon:login:' + S.key;
const LAST = () => 'naejeon:lastpid:' + S.key;
const read = () => { try { return JSON.parse(localStorage.getItem(K()) || 'null'); } catch { return null; } };
const write = (v) => { try { v ? localStorage.setItem(K(), JSON.stringify(v)) : localStorage.removeItem(K()); } catch {} };
// 시험용(가짜 사이트 주소에서만): 기존 시험들은 로그인 없이 바로 들어간다. 실제 사이트 주소에서는 아무 효과 없음
const skip = () => { try { return location.origin === 'https://site.test' && localStorage.getItem('naejeon:loginskip') === '1'; } catch { return false; } };
const players = () => col('players').filter((p) => !p.deleted && p.name).sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true })); // 선수2가 선수10보다 앞에
const alive = (p) => !!p && !p.deleted;

// 지금 로그인한 선수 id(관리자 입장이나 로그인 전이면 '')
export const loginPid = () => { const s = read(); return s && !s.adm && s.exp > Date.now() && alive(S.store?.data?.players?.[s.pid]) ? s.pid : ''; };

function valid(s) {
  if (!s || !s.h || !(s.exp > Date.now())) return false;
  if (s.adm) return s.h === settings().pinHash;
  return alive(S.store.data.players?.[s.pid]);
}
const touch = () => { const s = read(); if (s && s.exp > Date.now()) write({ ...s, exp: Date.now() + TTL }); };

// 시작할 때 부른다. 이미 로그인돼 있으면 바로 끝나고, 아니면 로그인 창을 띄워 들어올 때까지 기다린다
export async function loginGate() {
  if (skip()) return;
  const s = read();
  if (valid(s)) { begin(s); recheck(s); return; }
  write(null);
  await show();
  if (!/^#\/?(auction\/.|recruit(\/|$)|vote(\/|$))/.test(location.hash)) history.replaceState(history.state, '', location.pathname + location.search + '#/'); // 들어오면 홈으로(어느 주소로 열었든). 경매 방 링크(팀장·관전)·내전 모집·투표 링크만 그 화면으로
}

let armed = false;
function begin(s) {
  write({ ...s, exp: Date.now() + TTL });
  if (!s.adm) {
    gmeSet(s.pid, s.h); // 가챠·크리스마스 이벤트도 이 선수로 열린 상태
    try { localStorage.setItem(LAST(), s.pid); } catch {} // 다음 로그인 창에서 맨 위에 보여 줄 '지난번 선수'
    try {
      localStorage.setItem('naejeon:me:' + S.key, s.pid); // 내 페이지 등 '나'
      const nm = S.store.data.players?.[s.pid]?.name;
      if (nm) localStorage.setItem('naejeon:nick', nm.slice(0, 12)); // 접속자 목록·채팅 이름 = 로그인한 선수 이름(직접 바꾸지 않음)
    } catch {}
  } else { try { sessionStorage.setItem('naejeon:admin:' + S.key, s.h); } catch {} }
  if (armed) return; armed = true;
  // 보고 있는 동안은 1분마다 유지 시간을 늘리고, 숨겼다 돌아왔을 때 30분이 지났으면 다시 잠근다
  setInterval(() => { if (document.visibilityState === 'visible' && !document.getElementById('np-login')) touch(); }, 60e3);
  document.addEventListener('visibilitychange', () => {
    if (document.getElementById('np-login')) return;
    if (document.visibilityState === 'hidden') return touch();
    if (!valid(read())) relock(); else touch();
  });
  addEventListener('pagehide', () => { if (!document.getElementById('np-login')) touch(); });
  // 다른 탭에서 로그아웃하면 이 탭도 잠근다
  addEventListener('storage', (e) => { if (e.key === K() && !e.newValue && !document.getElementById('np-login')) relock(); });
}
// 저장된 로그인이 지금도 맞는지 뒤에서 확인(관리자가 PIN을 초기화했으면 다시 로그인). 화면은 기다리지 않는다
function recheck(s) {
  if (s.adm) return;
  S.store.get('gacha', s.pid).then((d) => { if (d?.pinHash !== s.h && read()?.pid === s.pid) { write(null); relock(); } }).catch(() => {});
}
async function relock() { const prev = read()?.pid || ''; write(null); await show(); if ((read()?.pid || '') !== prev) location.reload(); } // 다른 사람으로 들어오면 화면을 새로(내 페이지·가챠 등 '나'가 바뀜)

export function logout() { write(null); try { sessionStorage.removeItem('naejeon:admin:' + S.key); } catch {} location.replace(location.pathname + location.search + '#/'); location.reload(); }
act('logout', () => { if (confirm('로그아웃할까요?')) logout(); });
moreHooks.push(() => (read() ? '<button class="btn" data-a="logout">로그아웃</button>' : '')); // 휴대폰: 더보기 창 아래(왼쪽 메뉴가 없어서)

// ---------- 로그인 창 ----------
const L = { pre: null, doc: null, pid: '', has: false, wrong: 0, until: 0, busy: false };
async function show() {
  document.getElementById('np-login')?.remove();
  const sp = document.getElementById('splash'), boot = sp?.classList.contains('on') && sp.querySelector('.ik-logo') && globalThis.NP_BOOT;
  if (boot) { const w = 2600 - (Date.now() - boot); if (w > 0) await new Promise((r) => setTimeout(r, w)); } // 첫 화면 먹물 연출이 끝날 때까지 잠깐 기다렸다가 로그인 창으로 넘어간다(이어지는 흑백 화면)
  document.getElementById('np-login')?.remove();
  sp?.classList.remove('on');
  document.body.classList.add('np-locked');
  document.body.insertAdjacentHTML('beforeend', `<div id="np-login" class="np-closed np-login${boot ? ' from-ink' : ''}" role="dialog" aria-modal="true" aria-labelledby="lg-h"><div class="panel"><img class="lg-logo" src="img/logo-ink.webp" alt="NAEJEONPOT" width="1100" height="241" decoding="async"><div class="lg-in"></div></div></div>`);
  try { sessionStorage.setItem('naejeon:welcomed', '1'); } catch {} // 로그인 창이 인사 화면을 대신한다(들어온 뒤 인사 화면을 또 띄우지 않음)
  const box = document.getElementById('np-login');
  return new Promise((res) => {
    box.done = (s) => { begin(s); box.classList.add('out'); document.body.classList.remove('np-locked'); setTimeout(() => box.remove(), 260); res(); };
    names();
  });
}
const inner = () => document.querySelector('#np-login .lg-in');
// 이름 고르기는 게임 로비처럼: 주 라인(stats.js와 같은 규칙: 정한 주 라인, 없으면 라인 점수가 가장 높은 라인)별 다섯 칸, 동그라미 초상은 내전에서 가장 많이 한 챔피언
// (판이 없으면 라인 아이콘). 챔피언 그림 주소는 기기에 저장된 챔피언 목록에서, 없으면 받는 대로 채운다
const mainLane = (p) => p.mainLane || LANES.reduce((a, l) => ((p.scores?.[l] || 0) > (p.scores?.[a] || 0) ? l : a), 'top');
let IMG = null, imgWait = null;
function prof() {
  const by = {};
  for (const m of col('matches')) {
    if (m.deleted) continue;
    for (const side of ['blue', 'red']) (m[side] || []).forEach((id, i) => { const o = (by[id] ||= { g: 0, c: {} }); o.g++; const ch = m.champs?.[side]?.[i]; if (ch) o.c[ch] = (o.c[ch] || 0) + 1; });
  }
  for (const o of Object.values(by)) o.ch = Object.entries(o.c).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  return by;
}
const av = (ch, lane, cls = '') => `<span class="lg-av ${cls}" data-ch="${esc(ch || '')}">${ch && IMG?.[ch] ? `<img src="${esc(IMG[ch])}" alt="" decoding="async">` : LANE_ICON[lane]}</span>`;
function fillImgs() {
  if (IMG) return;
  imgWait ||= champImgMap().then((m) => { IMG = m; document.querySelectorAll('#np-login .lg-av[data-ch]').forEach((e) => { const u = IMG[e.dataset.ch]; if (u) e.innerHTML = `<img src="${esc(u)}" alt="" decoding="async">`; }); }).catch(() => {});
}
function names() {
  L.pid = ''; const list = players(), adm = !!settings().pinHash, pf = prof();
  let last = ''; try { last = localStorage.getItem(LAST()) || ''; } catch {}
  const lp = list.find((p) => p.id === last);
  if (lp && L.pre?.pid !== lp.id) { L.pre = { pid: lp.id, p: S.store.getFast('gacha', lp.id) }; L.pre.p.catch(() => {}); } // 지난번 선수의 PIN 정보는 창이 뜨자마자 미리 받아 둔다(누르면 바로 PIN 칸)
  const by = Object.fromEntries(LANES.map((l) => [l, []])); list.forEach((p) => by[mainLane(p)].push(p));
  const btn = (p) => `<button type="button" class="lg-pp${p === lp ? ' me' : ''}" data-lg="${esc(p.id)}">${av(pf[p.id]?.ch, mainLane(p))}<span>${esc(p.name)}</span></button>`;
  document.getElementById('np-login').classList.add('lobby');
  inner().innerHTML = `<div class="lg-k">SELECT SUMMONER</div><h1 id="lg-h">누구세요?</h1><p class="mut">본인 이름을 누르고 PIN을 넣으면 들어와요</p>
    ${lp ? `<button type="button" class="lg-last" data-lg="${esc(lp.id)}">${av(pf[lp.id]?.ch, mainLane(lp))}<b>${esc(lp.name)}</b><small>(으)로 바로 들어가기 →</small></button>` : ''}
    ${list.length ? `<div class="lg-names">${LANES.map((l) => `<section class="lg-col"><div class="lg-ch">${LANE_ICON[l]}${LANE_NAME[l]}<em>${by[l].length}</em></div><div class="lg-g">${by[l].map(btn).join('')}</div></section>`).join('')}</div>` : '<p class="hint">등록된 선수가 없어요. 관리자에게 문의해 주세요.</p>'}
    <p class="hint">이름이 없으면 관리자에게 선수 추가를 부탁해 주세요.</p>
    ${adm ? `<details class="lg-adm"><summary>관리자 입장</summary><form id="lg-af" class="row"><input class="inp grow" id="lg-ap" type="password" inputmode="numeric" autocomplete="off" placeholder="관리자 PIN" aria-label="관리자 PIN"><button class="btn">입장</button></form></details>` : ''}`;
  fillImgs();
  inner().querySelectorAll('[data-lg]').forEach((b) => (b.onclick = () => pick(b.dataset.lg)));
  inner().querySelector('#lg-af')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (blocked()) return;
    const h = await sha(document.getElementById('lg-ap').value.trim());
    if (!h || h !== settings().pinHash) return miss('관리자 PIN이 맞지 않아요');
    document.getElementById('np-login').done({ adm: 1, pid: '', h });
  });
}
async function pick(pid) {
  if (L.busy) return; L.busy = true;
  const p = S.store.data.players?.[pid];
  inner().innerHTML = '<p class="mut lg-wait">확인 중…</p>';
  let doc = null;
  const slow = setTimeout(() => { const w = inner()?.querySelector('.lg-wait'); if (w) w.textContent = '연결이 느려요. 잠시만 기다려 주세요…'; }, 3000);
  // 서버 답이 늦으면(아침 휴대폰 연결 등) 이 기기에 저장된 PIN 정보로 먼저 진행하고, 서버 확인은 들어온 뒤 뒤에서 한다(recheck)
  try { doc = await (L.pre?.pid === pid ? L.pre.p : S.store.getFast('gacha', pid)); L.pre = null; } catch (e) { clearTimeout(slow); L.busy = false; toast('불러오지 못했어요: ' + (e.code || e.message)); return names(); }
  clearTimeout(slow);
  if (doc?.cached && !doc.pinHash) { try { doc = await S.store.get('gacha', pid); } catch {} } // 저장된 값에 PIN이 없으면 새로 정하기 전에 서버로 꼭 확인
  L.busy = false; L.pid = pid; L.doc = doc; L.has = !!doc?.pinHash;
  const pf = prof()[pid] || {};
  inner().innerHTML = `${p ? av(pf.ch, mainLane(p), 'big') : ''}<h1 id="lg-h">${esc(p?.name || '?')}</h1>${p ? `<p class="lg-ln">${LANE_ICON[mainLane(p)]}${LANE_NAME[mainLane(p)]} · ${pf.g || 0}판</p>` : ''}
    <p class="mut">${L.has ? '본인 PIN을 넣어 주세요.' : '처음이네요! 앞으로 쓸 PIN(숫자 4~8자리)을 정해 주세요.'}<br><small>가챠·크리스마스 이벤트와 같은 PIN이에요.</small></p>
    <form id="lg-f" class="lg-f"><input class="inp" id="lg-p" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="${L.has ? 'PIN' : '새 PIN (4~8자리)'}" aria-label="PIN">
      ${L.has ? '' : '<input class="inp" id="lg-p2" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="PIN 한 번 더" aria-label="PIN 한 번 더">'}
      <button class="btn pri">${L.has ? '들어가기' : 'PIN 정하고 들어가기'}</button></form>
    ${L.has ? '<p class="hint">PIN을 잊었으면 관리자에게 초기화를 부탁해 주세요.</p>' : '<p class="hint">본인 이름이 맞는지 꼭 확인해 주세요. 한 번 정하면 관리자만 초기화할 수 있어요.</p>'}
    <button type="button" class="btn ghost xs lg-back">← 다른 이름</button>`;
  inner().querySelector('.lg-back').onclick = names;
  setTimeout(() => document.getElementById('lg-p')?.focus(), 30);
  inner().querySelector('#lg-f').addEventListener('submit', submit);
}
const blocked = () => { const w = L.until - Date.now(); if (w > 0) { toast(`잠시 후 다시 해 주세요 (${Math.ceil(w / 1000)}초)`); return true; } return false; };
function miss(msg) { L.wrong++; if (L.wrong >= 5) { L.wrong = 0; L.until = Date.now() + 30e3; } toast(msg); }
async function submit(e) {
  e.preventDefault();
  if (L.busy || blocked()) return;
  const pid = L.pid, pin = document.getElementById('lg-p').value.trim(), p2 = document.getElementById('lg-p2');
  if (!/^\d{4,8}$/.test(pin)) return toast('PIN은 숫자 4~8자리예요');
  if (p2 && p2.value.trim() !== pin) return toast('두 번 넣은 PIN이 달라요. 다시 확인해 주세요');
  L.busy = true;
  const btn = document.querySelector('#lg-f .btn'), txt = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = '확인 중…'; }
  const undo = () => { if (btn?.isConnected) { btn.disabled = false; btn.textContent = txt; } };
  try {
    const h = await pinHash(pid, pin);
    if (!p2) { // 이미 PIN이 있는 선수: 받아 둔 PIN 정보와 바로 비교(서버를 다시 기다리지 않음). 저장된 옛값이라 안 맞으면 서버로 한 번 더 확인
      let d = L.doc;
      if (d?.pinHash !== h && d?.cached) { try { d = await S.store.get('gacha', pid); L.doc = d; } catch {} }
      L.busy = false; undo();
      if (d?.pinHash !== h) return miss('PIN이 맞지 않아요');
      L.wrong = 0;
      document.getElementById('np-login').done({ pid, h });
      if (d.cached) recheck({ pid, h }); // 저장된 값으로 들어왔으면 서버와 맞는지 뒤에서 확인(다르면 다시 로그인 창)
      return;
    }
    // 새 PIN: 그사이 다른 기기에서 먼저 정했으면 바꾸지 않는다(가챠 화면과 같은 방식). 저장 결과는 거래 안에서 바로 알 수 있어 다시 읽지 않는다
    let seen = '';
    await S.store.tx('gacha', pid, (doc) => {
      const cur = doc || { pid, pinHash: '', used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] };
      seen = cur.pinHash || h;
      return cur.pinHash ? null : { ...cur, pinHash: h, at: Date.now() };
    });
    L.busy = false; undo();
    if (seen !== h) return miss('이미 다른 PIN이 정해져 있어요. 다시 골라 주세요');
    L.wrong = 0;
    if (p2) toast('PIN을 정했어요');
    document.getElementById('np-login').done({ pid, h });
  } catch (err) { L.busy = false; undo(); toast('실패: ' + (err.code || err.message)); }
}

// ---------- 내 PIN 바꾸기(내 페이지) ----------
// 지금 PIN을 맞게 넣어야 바뀐다. 같은 gacha/{선수}.pinHash라 가챠·크리스마스 이벤트 PIN도 같이 바뀌고, 이 기기는 로그인을 그대로 유지
// 그사이 다른 기기에서 PIN이 바뀌었으면(관리자 초기화 등) 바꾸지 않는다
act('myPinChange', () => {
  const pid = loginPid(); if (!pid) return toast('로그인한 선수만 바꿀 수 있어요');
  const nm = esc(S.store.data.players?.[pid]?.name || '');
  const el = modal(`${mh('PIN 바꾸기')}<p class="mut sm"><b>${nm}</b>님의 PIN을 바꿔요. 가챠·크리스마스 이벤트 PIN도 같이 바뀌어요.</p>
    <form id="pcf" class="lg-f pc-f"><input class="inp" id="pc-o" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="지금 PIN" aria-label="지금 PIN">
      <input class="inp" id="pc-n" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="새 PIN (4~8자리)" aria-label="새 PIN">
      <input class="inp" id="pc-n2" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="새 PIN 한 번 더" aria-label="새 PIN 한 번 더">
      <button class="btn pri">바꾸기</button></form><p class="hint">지금 PIN을 잊었으면 관리자에게 초기화를 부탁해 주세요.</p>`, 'pc-sheet');
  setTimeout(() => el.querySelector('#pc-o')?.focus(), 30);
  let busy = false;
  el.querySelector('#pcf').addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy || blocked()) return;
    const o = el.querySelector('#pc-o').value.trim(), n = el.querySelector('#pc-n').value.trim(), n2 = el.querySelector('#pc-n2').value.trim();
    if (!/^\d{4,8}$/.test(o)) return toast('지금 PIN을 넣어 주세요');
    if (!/^\d{4,8}$/.test(n)) return toast('새 PIN은 숫자 4~8자리예요');
    if (n !== n2) return toast('새 PIN 두 번이 달라요. 다시 확인해 주세요');
    if (n === o) return toast('지금 PIN과 다른 PIN으로 정해 주세요');
    busy = true;
    try {
      const [oh, nh] = await Promise.all([pinHash(pid, o), pinHash(pid, n)]);
      let ok = false;
      await S.store.tx('gacha', pid, (doc) => { ok = false; if (!doc || doc.pinHash !== oh) return null; ok = true; return { ...doc, pinHash: nh, at: Date.now() }; });
      if (!ok) { busy = false; return miss('지금 PIN이 맞지 않아요'); }
      L.wrong = 0;
      const s = read(); if (s) write({ ...s, h: nh, exp: Date.now() + TTL });
      gmeSet(pid, nh); closeModal(); toast('PIN을 바꿨어요. 다음부터 새 PIN으로 들어와요');
    } catch (err) { toast('실패: ' + (err.code || err.message)); }
    busy = false;
  });
});
