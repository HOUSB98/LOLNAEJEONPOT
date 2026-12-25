// 로그인: 사이트를 열면(어느 화면 주소로 들어와도) 등록된 선수 이름을 고르고 그 선수의 본인 PIN을 넣어야 들어온다.
// - 선수 목록에 없는 사람은 들어올 수 없다(관리자가 관리 > 선수 관리에서 추가해야 이름이 생김). 지운 선수(deleted)도 못 들어옴
// - PIN은 가챠·크리스마스 이벤트와 같은 본인 PIN(gacha/{선수}.pinHash, js/gacha.js pinHash). PIN이 없는 선수는 이름을 누르면 새로 정한다
// - 로그인하면 가챠·이벤트도 그 선수로 열린 상태(gmeSet)가 되고, 내 페이지는 그 선수가 먼저 보인다(js/me.js)
// - 접속 유지: 화면을 보고 있는 동안은 계속 유지하고, 떠난(탭을 닫거나 숨긴) 뒤 30분이 지나면 다시 묻는다
// - 관리자 PIN으로도 들어올 수 있다(선수가 아닌 관리자가 선수를 추가할 수 있게)
// 이 확인은 화면 단계의 잠금이다(데이터 자체의 보안은 초대 링크 코드와 Firestore 규칙이 맡는다)
import { S, esc, toast, settings, col, sha, act, moreHooks, modal, mh, closeModal, LANE_ICON, LANE_COLOR, liteStart, glWhy } from './core.js';
import { LANES, LANE_NAME } from './stats.js';
import { pinHash, gmeSet } from './gacha.js';
import { lgGL, LG_REVEAL } from './lggl.js';
import { calmDown } from './glkit.js';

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

// ---------- 로그인 창(2026-12-18 '노을 → 밤하늘'): 로고 없이 '로그인 하시겠어요?' 한 줄 + 작은 유리 칸 ----------
// 뒤는 해가 막 진 지평선(아래 금빛 노을 · 위로 짙은 남색 · 희미한 별). 이름은 칸 안에 모두 버튼으로 나와 한 번 누르면 골라짐.
// 이 기기에서 지난번에 들어온 선수는 미리 골라져 있어 PIN만 넣으면 됨. PIN이 맞으면 칸이 가라앉고 카메라가 위로 올라가
// 노을이 아래로 빠지며 별이 가득한 밤하늘 → 그 밤하늘이 홈 화면으로 바뀜(약 2.8초). 가벼운 모드·동작 줄이기는 바로 들어감
const L = { pre: null, doc: null, pid: '', has: false, wrong: 0, until: 0, busy: false, adm: false };
const quiet = () => ['lite', 'rm'].includes(glWhy());
// 별: 세 묶음(서로 다른 박자로 반짝임) × 위로 갈수록 촘촘하게. box-shadow 한 줄로 그려 요소 수를 늘리지 않는다(휴대폰도 가볍게)
function stars(W, H, n, top, seed) {
  let r = seed; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const out = [];
  for (let i = 0; i < n; i++) {
    const y = Math.pow(rnd(), 1.6) * H * top, x = rnd() * W, big = rnd() < 0.07, a = (0.4 + rnd() * 0.6).toFixed(2), c = `rgba(255,${(236 + rnd() * 19) | 0},${(214 + rnd() * 41) | 0},${a})`;
    out.push(`${x.toFixed(0)}px ${y.toFixed(0)}px 0 ${big ? '1px' : '0'} ${c}`); if (big) out.push(`${x.toFixed(0)}px ${y.toFixed(0)}px 4px 1px rgba(255,236,200,.18)`); // 밝은 별은 옅은 번짐
  }
  return out.join(',');
}
function skyHTML() {
  const W = innerWidth, H = innerHeight, k = W * H > 900 * 700 ? 1 : 0.65; // 작은 화면은 별 수를 줄인다
  const lay = (cls, n, top, seed) => `<i class="lg-sx ${cls}" style="box-shadow:${stars(W, H * 2.6, Math.round(n * k), top, seed)}"></i>`;
  return `<div class="lg-sky" aria-hidden="true"><div class="lg-far">${lay('s1', 260, 1, 7)}</div>
    <div class="lg-world"><i class="lg-mw"></i>${lay('s2', 320, 0.93, 11)}${lay('s3', 240, 0.9, 23)}<i class="lg-glow"></i><svg class="lg-hill" viewBox="0 0 1200 120" preserveAspectRatio="none"><path d="M0 120V78C120 64 210 52 330 60S560 86 690 70 930 40 1050 52 1170 70 1200 66V120Z"/></svg></div></div>`;
}
async function show() {
  document.getElementById('np-login')?.remove();
  const sp = document.getElementById('splash'), boot = sp?.classList.contains('on') && sp.querySelector('.ik-logo') && globalThis.NP_BOOT;
  if (boot) { const w = 2600 - (Date.now() - boot); if (w > 0) await new Promise((r) => setTimeout(r, w)); } // (로그인된 기기가 다시 잠긴 경우만) 먹물 연출이 끝날 때까지
  document.getElementById('np-login')?.remove();
  const dusk = sp?.classList.contains('dusk'); // 첫 화면이 이미 노을(index.html): 같은 하늘에서 칸만 떠오름
  sp?.classList.remove('on');
  const low = liteStart(); if (low === 1) document.body.classList.add('lite'); // 가벼운 모드를 켜 둔 기기는 로그인 화면부터 가볍게(예전엔 들어온 뒤에야 적용됨). 사양이 낮게 나오는 기기도 WebGL을 써 보고, 재서 느리면 CSS 하늘
  document.body.classList.add('np-locked');
  document.body.insertAdjacentHTML('beforeend', `<div id="np-login" class="np-closed np-login dusk${dusk ? ' from-dusk' : ''}" role="dialog" aria-modal="true" aria-labelledby="lg-h">${skyHTML()}<p class="lg-enter" aria-hidden="true">입장합니다</p><div class="lg-scr"><div class="panel lg-card"><div class="lg-in"></div></div></div></div>`);
  try { sessionStorage.setItem('naejeon:welcomed', '1'); } catch {} // 로그인 창이 인사 화면을 대신한다(들어온 뒤 인사 화면을 또 띄우지 않음)
  const box = document.getElementById('np-login');
  let sky = null; // WebGL 풍경·유리(lggl.js). 없거나 느리면 아래 CSS 하늘 그대로
  return new Promise((res) => {
    box.done = (s) => {
      begin(s);
      if (quiet()) { box.classList.add('out'); document.body.classList.remove('np-locked'); setTimeout(() => box.remove(), 260); return res(); }
      // 칸이 가라앉음(0~0.5초) → '입장합니다' 한 번(0.35~1.6초) → 카메라가 위로(1.5~3.4초, 노을이 아래로 빠지고 별이 가득) → 밤하늘이 걷히며 홈(3.1~3.95초). 홈은 그 사이 뒤에서 그려 둔다
      // 홈을 그리는 일이 연출과 겹치면 끊기므로: 홈부터 뒤에서 그리고(버튼은 도는 표시, 보통 0.1~0.5초) 화면이 한가해지면 연출 시작. 연출 중에는 뒤 화면을 숨겨(np-cover) 그리지 않는다
      box.classList.add('hold'); document.getElementById('lg-go')?.classList.add('wait'); document.activeElement?.blur?.(); document.body.classList.add('np-cover'); res();
      calmDown(1500).then(() => {
        const gl = sky && box.classList.contains('gl'); if (gl) sky.go(); // WebGL: 창이 빛 가루로 흩어짐 → 구름을 뚫고 상승 → 우주(약 4.8초)
        box.classList.add('go');
        setTimeout(() => {
          document.body.classList.remove('np-locked', 'np-cover'); document.body.classList.add('np-arrive');
          calmDown(500).then(() => { sky?.freeze(); box.classList.add('reveal'); setTimeout(() => { sky?.stop(); box.remove(); document.body.classList.remove('np-arrive'); }, 870); });
        }, gl ? LG_REVEAL * 1000 - 100 : 3050);
      });
    };
    form();
    if (!glWhy()) requestAnimationFrame(() => { if (box.isConnected && !box.classList.contains('go') && !(sky = lgGL(box, { onDrop: () => box.classList.add('low') }))) box.classList.add('low'); }); else box.classList.add('low');
  });
}
const inner = () => document.querySelector('#np-login .lg-in');
const nameOf = (pid) => S.store.data.players?.[pid]?.name || '';
function prefetch(pid) { if (pid && L.pre?.pid !== pid) { L.pre = { pid, p: S.store.getFast('gacha', pid) }; L.pre.p.catch(() => {}); } } // 이름을 고르자마자 PIN 정보를 받아 둔다
// 주라인(stats.js compute와 같은 규칙: 정해 둔 주라인, 없으면 점수가 가장 높은 라인)
const laneOf = (p) => (LANES.includes(p.mainLane) ? p.mainLane : LANES.reduce((a, l) => ((p.scores?.[l] || 0) > (p.scores?.[a] || 0) ? l : a), 'top'));
// 이름 칸: 라인별 세로 줄 5개. 칸마다 라인 아이콘(라인 색: 탑 칼·정글 풀·미드 지팡이·원딜 활·서폿 힐) + 이름
const SV = (b, s) => `<i class="lg-man" aria-hidden="true"><svg viewBox="0 0 24 24" ${s ? 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"' : 'fill="currentColor"'}>${b}</svg></i>`;
const ICO = {
  top: SV('<path d="M20.6 3.4l-.7 3.7-9.1 9.1-3-3 9.1-9.1z"/><path d="M5.3 12.3l6.4 6.4-1.4 1.4-1.7-1.7-2.9 2.9-1.4-1.4 2.9-2.9-1.7-1.7z"/>'),
  jg: SV('<path d="M11.4 21c-.6-6.4.3-11.8 2.9-17.6.8 5.5-.1 11.6-1.2 17.6z"/><path d="M10 21c-1.2-4.3-3.4-7.4-6.7-9.9 4.1 1.1 6.8 4.3 8.2 9.9z"/><path d="M14.2 21c1.3-4.8 3.6-8 6.8-10-2.3 3.1-3.8 6.3-4.8 10z"/>'),
  mid: SV('<path d="M3.5 20.5l10-10"/><circle cx="16" cy="8" r="3.2" fill="currentColor" stroke="none"/><path d="M20.5 2.2v3M19 3.7h3" stroke-width="1.6"/>', 1),
  adc: SV('<path d="M5 4c8.5 0 15 6.5 15 15"/><path d="M5 4l15 15" stroke-width="1"/><path d="M3.5 20.5L17 7"/><path d="M17 7h-4M17 7v4"/>', 1),
  sup: SV('<path d="M9.6 3h4.8v6.6H21v4.8h-6.6V21H9.6v-6.6H3V9.6h6.6z"/>'),
};
function lanes(list) {
  return LANES.map((l) => { const g = list.filter((p) => laneOf(p) === l); return `<div class="lg-ln" data-l="${l}" style="--lc:${LANE_COLOR[l]}"><div class="lg-lh">${LANE_ICON[l]}<span>${LANE_NAME[l]}</span><small class="mono">${g.length}</small></div>${g.map((p) => {
    return `<button type="button" role="radio" aria-checked="${p.id === L.pid}" data-lg="${esc(p.id)}"${p.id === L.pid ? ' class="on"' : ''}>${ICO[l]}<b>${esc(p.name)}</b></button>`; }).join('') || '<span class="lg-emp">—</span>'}</div>`; }).join('');
}
function form() {
  L.adm = false; L.has = true; L.doc = null; L.pre = null; // 창을 새로 띄울 때마다 PIN 정보도 새로(예전 값이 남아 '처음이에요'로 잘못 나오던 문제)
  const list = players();
  let last = ''; try { last = localStorage.getItem(LAST()) || ''; } catch {}
  L.pid = list.some((p) => p.id === last) ? last : '';
  const adm = !!settings().pinHash;
  inner().innerHTML = `<h1 id="lg-h">로그인 하시겠어요?</h1>
    <form id="lg-f" class="lg-f" autocomplete="off">
      <div class="lg-fd lg-nm"><span class="lg-lb" id="lg-nl">본인 이름을 눌러 주세요</span>
        <div class="lg-names" role="radiogroup" aria-labelledby="lg-nl">${list.length ? lanes(list) : '<p class="lg-none">등록된 선수가 없어요. 관리자에게 문의해 주세요.</p>'}</div></div>
      <div class="lg-pin">
        <div class="lg-fd lg-pw"><label for="lg-p" id="lg-pl">PIN</label><input class="lg-inp" id="lg-p" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="숫자 4~8자리" aria-labelledby="lg-pl"></div>
        <div class="lg-fd lg-p2w" hidden><label for="lg-p2">PIN 확인</label><input class="lg-inp" id="lg-p2" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="한 번 더" aria-label="PIN 한 번 더"></div>
        <button class="lg-go" id="lg-go">들어가기</button>
      </div>
      <p class="lg-note" hidden></p>
      <p class="lg-msg" role="alert"></p>
    </form>
    <div class="lg-foot"><span>PIN을 잊었으면 관리자에게 초기화를 부탁해 주세요</span>${adm ? '<button type="button" class="lg-link" id="lg-adm">관리자 입장</button>' : ''}</div>`;
  inner().querySelectorAll('.lg-names [data-lg]').forEach((b) => (b.onclick = () => pick(b.dataset.lg)));
  inner().querySelector('#lg-adm')?.addEventListener('click', () => admin(!L.adm));
  inner().querySelector('#lg-f').addEventListener('submit', submit);
  if (L.pid) { pick(L.pid, true); setTimeout(() => document.getElementById('lg-p')?.focus({ preventScroll: true }), 60); }
  else ready(false);
}
// 이름을 고르기 전에는 PIN 칸·버튼을 흐리게(무엇을 먼저 할지 보이게)
function ready(on) { const box = inner(); if (!box) return; box.querySelector('.lg-pin').classList.toggle('off', !on); box.querySelector('#lg-go').disabled = !on; box.querySelector('#lg-p').placeholder = on ? (box.querySelector('.lg-p2w').hidden ? '숫자 4~8자리' : '새 PIN (4~8자리)') : '이름을 먼저 눌러 주세요'; }
const msg = (t) => { const m = inner()?.querySelector('.lg-msg'); if (m) { m.textContent = t || ''; m.classList.toggle('on', !!t); } };
function shake() { const c = document.querySelector('#np-login .lg-card'); if (!c) return; c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); }
// 이름 고르기(한 번 누르기): PIN 칸으로. PIN이 아직 없는 선수면 'PIN 확인' 칸과 안내가 나온다(서버 확인이 끝나는 대로)
async function pick(pid, silent) {
  L.pid = pid; L.doc = null; L.has = true; msg('');
  const box = inner(); if (!box) return;
  box.querySelectorAll('.lg-names [data-lg]').forEach((b) => { const on = b.dataset.lg === pid; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
  setNew(false); ready(true);
  if (!silent) setTimeout(() => document.getElementById('lg-p')?.focus({ preventScroll: true }), 30);
  prefetch(pid);
  const doc = await docOf(pid).catch(() => null);
  if (L.pid !== pid || L.adm) return;
  L.doc = doc; L.has = !!doc?.pinHash; setNew(!L.has);
}
// PIN 정보: 미리 받아 둔 값(서버가 늦으면 이 기기에 저장된 값으로 먼저), 저장된 값에 PIN이 없으면 새로 정하기 전에 서버로 꼭 확인
async function docOf(pid) {
  prefetch(pid);
  let d = await L.pre.p;
  if (d?.cached && !d.pinHash) { try { d = await S.store.get('gacha', pid); } catch {} }
  return d;
}
function setNew(on) {
  const box = inner(); if (!box) return;
  box.querySelector('.lg-p2w').hidden = !on;
  const n = box.querySelector('.lg-note'); n.hidden = !on; n.textContent = on ? '처음이네요. 앞으로 쓸 PIN(숫자 4~8자리)을 정해 주세요 · 가챠·이벤트와 같은 PIN이에요' : '';
  if (!box.querySelector('.lg-pin').classList.contains('off')) box.querySelector('#lg-p').placeholder = on ? '새 PIN (4~8자리)' : '숫자 4~8자리';
  box.querySelector('#lg-go').textContent = on ? 'PIN 정하고 들어가기' : '들어가기';
}
function admin(on) {
  L.adm = on; msg('');
  const box = inner(); if (!box) return;
  box.querySelector('.lg-nm').hidden = on;
  if (on) setNew(false); else if (L.pid) setNew(!L.has);
  box.querySelector('#lg-pl').textContent = on ? '관리자 PIN' : 'PIN';
  box.querySelector('#lg-go').textContent = on ? '관리자로 입장' : (box.querySelector('.lg-p2w').hidden ? '들어가기' : 'PIN 정하고 들어가기');
  if (on) { box.querySelector('.lg-pin').classList.remove('off'); box.querySelector('#lg-go').disabled = false; box.querySelector('#lg-p').placeholder = '관리자 PIN'; } else ready(!!L.pid);
  box.querySelector('#lg-adm').textContent = on ? '← 선수로 로그인' : '관리자 입장';
  const p = box.querySelector('#lg-p'); p.value = ''; p.focus({ preventScroll: true });
}
const blocked = () => { const w = L.until - Date.now(); if (w > 0) { const t = `잠시 후 다시 해 주세요 (${Math.ceil(w / 1000)}초)`; if (document.getElementById('np-login')) msg(t); else toast(t); return true; } return false; };
function miss(t) { L.wrong++; if (L.wrong >= 5) { L.wrong = 0; L.until = Date.now() + 30e3; } if (document.getElementById('np-login')) { msg(t); shake(); const p = document.getElementById('lg-p'); if (p) { p.value = ''; p.focus({ preventScroll: true }); } } else toast(t); }
async function submit(e) {
  e.preventDefault();
  if (L.busy || blocked()) return;
  const pin = document.getElementById('lg-p').value.trim(), p2el = document.getElementById('lg-p2');
  if (L.adm) {
    const h = await sha(pin);
    if (!pin || !h || h !== settings().pinHash) return miss('관리자 PIN이 맞지 않아요');
    return document.getElementById('np-login').done({ adm: 1, pid: '', h });
  }
  const pid = L.pid;
  if (!pid) { msg('본인 이름을 먼저 눌러 주세요'); return shake(); }
  if (!/^\d{4,8}$/.test(pin)) { msg('PIN은 숫자 4~8자리예요'); return shake(); }
  L.busy = true;
  const btn = document.getElementById('lg-go'), txt = btn?.textContent;
  if (btn) { btn.disabled = true; btn.classList.add('wait'); }
  const undo = () => { if (btn?.isConnected) { btn.disabled = false; btn.classList.remove('wait'); btn.textContent = txt; } };
  try {
    let d = L.doc || await docOf(pid).catch(() => null);
    if (L.pid !== pid) { L.busy = false; return undo(); }
    L.doc = d; L.has = !!d?.pinHash;
    if (!L.has && p2el.closest('.lg-p2w').hidden) { L.busy = false; undo(); setNew(true); msg('처음 쓰는 PIN이에요. 확인 칸에 한 번 더 넣어 주세요'); document.getElementById('lg-p2').focus(); return; }
    const h = await pinHash(pid, pin);
    if (L.has) { // 이미 PIN이 있는 선수: 받아 둔 PIN 정보와 바로 비교. 저장된 옛값이라 안 맞으면 서버로 한 번 더 확인
      if (d.pinHash !== h && d.cached) { try { d = await S.store.get('gacha', pid); L.doc = d; } catch {} }
      L.busy = false; undo();
      if (d?.pinHash !== h) return miss('PIN이 맞지 않아요');
      L.wrong = 0;
      document.getElementById('np-login').done({ pid, h });
      if (d.cached) recheck({ pid, h }); // 저장된 값으로 들어왔으면 서버와 맞는지 뒤에서 확인(다르면 다시 로그인 창)
      return;
    }
    if (p2el.value.trim() !== pin) { L.busy = false; undo(); msg('두 번 넣은 PIN이 달라요. 다시 확인해 주세요'); shake(); return; }
    // 새 PIN: 그사이 다른 기기에서 먼저 정했으면 바꾸지 않는다(가챠 화면과 같은 방식)
    let seen = '';
    await S.store.tx('gacha', pid, (doc) => {
      const cur = doc || { pid, pinHash: '', used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] };
      seen = cur.pinHash || h;
      return cur.pinHash ? null : { ...cur, pinHash: h, at: Date.now() };
    });
    L.busy = false; undo();
    if (seen !== h) { L.doc = null; L.pre = null; setNew(false); return miss('이미 다른 PIN이 정해져 있어요. 그 PIN으로 들어와 주세요'); }
    L.wrong = 0;
    document.getElementById('np-login').done({ pid, h });
  } catch (err) { L.busy = false; undo(); msg('실패: ' + (err.code || err.message)); }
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
