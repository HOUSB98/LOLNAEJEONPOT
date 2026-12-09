// 크리스마스 이벤트(#/xmas 이벤트 · #/xmasbag 내 아이템 · #/xmasset 확률 설정). 기간 12/1 0시 ~ 12/26 24시(한국 시간, core.js XEV)
//  · 이벤트 가챠권: 지금까지(12/26까지) 뛴 내전 3판마다 1장(저장하지 않고 경기 기록에서 계산) + 선물 받은 장수(recv) + '가챠권 +2'(bonus) − 쓴 장수(spent)
//  · 뽑기는 통산 15판 이상 뛴 사람만. 이름 + 본인 PIN(가챠와 같은 PIN, gacha/{선수}.pinHash)으로 들어간다. 이 기기에서 한 번 열면 가챠 화면과 함께 기억
//  · 아이템은 보관함(xev/{선수}.inv)에 쌓이고 '내 아이템' 탭에서 쓴다. 12/26이 지나면 쓸 수 없다
//  · 확률은 meta/settings.xev.p(관리자, '확률 설정' 탭). 꽝 = 100 − 나머지 합
//  · 최근 당첨은 xevlog(이벤트 화면을 보는 동안만 최근 15개 실시간)
// 데이터: xev/{선수} = { pid, spent, recv, bonus, inv{아이템:개수}, used{아이템:개수}, log[{at,k,d|u|g}], deleted:false } (구독하지 않는 컬렉션, 이 화면에서만 한 번씩 읽음)
import { loginId, S, page, act, go, esc, refresh, toast, ic, modal, closeModal, mh, settings, needAdmin, isAdmin, burst, uid, gOf, GUILDS, GK, guildOn, guildMeta, XEV, xevOn, xevOpen, xevSoon, cdFmt, cdStart, xnow, fmtDT, PIN_NOTE } from './core.js';
import { pinHash, gmeGet, gmeSet, gachaAdd, xevTake, xevGive } from './gacha.js';
import { sysChat, snowFx, fireFx } from './social.js';
import { softErr } from './hook.js';
import { ntPush } from './mknote.js';

const IMG = (n) => `img/xmas/${n}.webp${window.NP_V ? '?v=' + window.NP_V : ''}`;
const EVERY = 3, NEED = 15; // 3판마다 가챠권 1장 · 뽑기는 통산 15판 이상
// 아이템: k = 저장 이름, e = 그림(이모지) 또는 img = 스프라이트, p = 기본 확률(%), use = 보관함에서 쓰는 방법
const ITEMS = [
  { k: 'guild', n: '문파 변경권', e: '🏯', p: 2, d: '정파 ↔ 마교로 바로 옮겨요(인원 차이·분기 제한 없음). 무소속은 원하는 문파로 바로 합류. 문파 대장(맹주·천마)은 쓸 수 없어요' },
  ...[1, 2, 3, 4, 5].map((n, i) => ({ k: 'ch' + n, n: `챔피언 가챠권 ${n}장`, e: '🎟️', badge: '×' + n, p: [7, 4, 2.5, 1, 0.5][i], d: `쓰면 가챠 화면의 챔피언 뽑기권이 ${n}장 늘어나요`, t: 'champ', amt: n })),
  ...[1, 2, 3, 4, 5].map((n, i) => ({ k: 'sk' + n, n: `스킨 가챠권 ${n}장`, e: '🎨', badge: '×' + n, p: [5, 3, 1.5, 0.8, 0.2][i], d: `쓰면 가챠 화면의 스킨 뽑기권이 ${n}장 늘어나요`, t: 'skin', amt: n })),
  ...[[500, 'gold5', 4, '🪙'], [1000, 'gold', 3, '💰'], [2000, 'gold2', 1.5, '💎']].map(([a, k, p, e]) => ({ k, n: `문파 금고 ${a.toLocaleString()}냥`, e, p, gold: a, d: `내가 속한 문파 금고에 ${a.toLocaleString()}냥을 더해요(무소속은 문파에 들어간 뒤에 쓸 수 있어요)` })),
  { k: 'lotto', n: '천운 복권 5장', e: '🎫', badge: '×5', p: 5, d: '대장이 아니어도 내가 직접 긁는 복권 5장. 한 장씩 긁고 당첨금은 내 문파 금고로(하루 10장 제한·금고 지출 없음)', give: 5 },
  { k: 'lane', n: '라인 우선 고정권', e: '📌', p: 4, d: "라인 지원 창의 '🎄 우선 고정권' 버튼으로 써요. 그 라인에 이미 2명이 고정했어도 추첨 없이 들어가요(되돌릴 수 없음)" },
  { k: 'wr', n: '승률 초기화권', e: '♻️', p: 2, d: '내 승률만 0판부터 다시 계산해요(경기 기록·판수·MMR·라인 점수는 그대로). 쓴 뒤의 경기만 승률에 들어가요' },
  { k: 'title', n: '크리스마스 칭호', e: '🎄', p: 4, d: '이름 옆에 🎄가 붙어요(12/26까지, 모두에게 보여요)' },
  { k: 'frame', n: '카드 크리스마스 테두리', img: 'wreath', p: 3, d: '12/26까지 내 선수 카드에 눈 덮인 금빛 테두리가 생겨요(모두에게 보여요)' },
  { k: 'gift', n: '선물 상자', img: 'gift-s', p: 4, d: '다른 사람에게 이벤트 가챠권 1장을 선물해요' },
  { k: 'snow', n: '채팅 눈송이', img: 'flake-b', p: 5, d: '쓰면 지금 접속한 모두의 화면에 내 이름으로 눈이 펑! 하고 쏟아져요' },
  { k: 'fire', n: '채팅 폭죽', e: '🎆', p: 4, d: '쓰면 지금 접속한 모두의 화면에 폭죽이 펑펑 터져요(당첨 자랑용)' },
  { k: 'sh10', n: '조각 꾸러미 10개', img: 'orn-y', badge: '×10', p: 4, shard: 10, d: '쓰면 가챠 조각이 10개 늘어나요(가챠 화면에서 뽑기권으로 교환)' },
  { k: 'sh30', n: '조각 꾸러미 30개', img: 'orn-r', badge: '×30', p: 1.5, shard: 30, d: '쓰면 가챠 조각이 30개 늘어나요(가챠 화면에서 뽑기권으로 교환)' },
  { k: 'again', n: '가챠권 +2', img: 'star', p: 3, d: '뽑자마자 이벤트 가챠권 2장을 바로 돌려받아요(보관함에 쌓이지 않음)' },
];
const MISS = { k: 'miss', n: '꽝', img: 'stock', d: '빈 양말… 다음 선물을 기대해요' };
const BY = Object.fromEntries([...ITEMS, MISS].map((x) => [x.k, x]));
export const xevItems = () => ITEMS;
// 확률(설정값 우선) · 꽝 = 나머지
export function odds() {
  const P = settings().xev?.p || {};
  const list = ITEMS.map((x) => ({ ...x, p: Math.max(0, +(P[x.k] ?? x.p) || 0) }));
  const sum = list.reduce((a, x) => a + x.p, 0);
  return { list, miss: Math.max(0, 100 - sum), sum };
}
const tier = (p) => (p <= 1 ? 'leg' : p <= 3 ? 'epi' : p <= 6 ? 'rar' : 'com');
const TIER_N = { leg: '전설', epi: '희귀', rar: '고급', com: '일반', miss: '꽝' };
const art = (x, cls = '') => `<span class="xv-art ${cls}">${x.img ? `<img src="${IMG(x.img)}" alt="" loading="lazy" decoding="async">` : `<i>${x.e}</i>`}${x.badge ? `<b>${x.badge}</b>` : ''}</span>`;
const fmtP = (v) => (v >= 1 ? v.toFixed(1) : v.toFixed(2)).replace(/\.?0+$/, '') + '%';
const nameOf = (pid) => S.st.P[pid]?.name || S.store.data.players?.[pid]?.name || '?';
const kstEnd = () => '12월 26일 밤 12시';

// ---------- 나(선수)·문서 ----------
const X = { pid: '', h: '', doc: null, docFor: '', pinOk: false, loading: false, busy: false, logs: [], un: null, pickPid: '' };
const syncMe = () => { const m = gmeGet(); if (m.pid !== X.pid || m.h !== X.h) { X.pid = m.pid; X.h = m.h; X.docFor = ''; X.pinOk = false; } };
async function loadMe(force) {
  syncMe();
  if (!X.pid || X.loading || (!force && X.docFor === X.pid)) return;
  X.loading = true; const pid = X.pid;
  try {
    const [g, d] = await Promise.all([S.store.get('gacha', pid).catch(() => null), S.store.get('xev', pid).catch(() => null)]);
    if (pid === X.pid) { X.pinOk = !!g?.pinHash && g.pinHash === X.h; X.doc = d; X.docFor = pid; }
  } finally { X.loading = false; }
  if (S.page.startsWith('xmas')) refresh();
}
const isIn = () => X.pid && X.docFor === X.pid && X.pinOk;
// 이벤트 가챠권(12/26까지 뛴 경기 기준)
const gamesOf = (pid) => S.st.matches.reduce((a, m) => a + (m.at < XEV.end && (m.blue.includes(pid) || m.red.includes(pid)) ? 1 : 0), 0);
export function tix(pid, d) {
  const g = gamesOf(pid), base = Math.floor(g / EVERY), recv = +d?.recv || 0, bonus = +d?.bonus || 0, spent = +d?.spent || 0;
  return { g, all: S.st.P[pid]?.g || 0, base, recv, bonus, spent, left: Math.max(0, base + recv + bonus - spent), next: EVERY - (g % EVERY), ok: (S.st.P[pid]?.g || 0) >= NEED };
}
const blank = (pid) => ({ pid, spent: 0, recv: 0, bonus: 0, inv: {}, used: {}, log: [], deleted: false });

// ---------- 최근 당첨(이 화면을 보는 동안만) ----------
function watchLog() { if (X.un) return; X.un = S.store.watchRecent('xevlog', 15, (docs) => { X.logs = docs; if (S.page === 'xmas') refresh(); }, () => {}); }
addEventListener('hashchange', () => setTimeout(() => { if (S.page !== 'xmas' && X.un) { X.un(); X.un = null; } }, 0));

// ---------- 화면 공통 ----------
const dday = () => { const left = Math.ceil((XEV.end - xnow()) / 86400e3); return xevOn() ? (left <= 1 ? '오늘 마감' : `D-${left - 1}`) : xnow() < XEV.start ? '곧 시작' : '종료'; };
const ended = () => xnow() >= XEV.end;
const whoBar = () => {
  if (!isIn()) return `<div class="xv-who out"><span>${ic('lock')}선물을 누르면 <b>이름과 PIN</b>을 넣고 뽑아요</span><button class="btn xs gold" data-a="xvLogin">들어가기</button></div>`;
  const t = tix(X.pid, X.doc);
  return `<div class="xv-who"><span class="xv-me">${ic('user')}<b>${esc(nameOf(X.pid))}</b></span><span class="xv-tk"><small>이벤트 가챠권</small><b class="mono">${t.left}</b>장</span><span class="xv-nx">${t.ok ? `다음 가챠권까지 <b>${t.next}</b>판` : `<span class="bad">통산 ${NEED}판부터 뽑을 수 있어요 (지금 ${t.all}판)</span>`}</span><span class="grow"></span>${t.ok && t.left >= 5 && xevOpen() ? '<button class="btn xs gold xv-five" data-a="xvDraw5" title="가챠권 5장으로 한 번에 다섯 번">🎁×5 뽑기</button>' : ''}<a class="btn xs" href="#/xmasbag">${ic('xmasbag')}내 아이템</a><button class="btn ghost xs" data-a="xvLock" title="이 기기에서 잠그기">${ic('lock')}</button></div>`;
};
const flakes = () => Array.from({ length: 14 }, (_, i) => `<i style="--x:${(i * 7.3 + 3) % 100}%;--d:${7 + (i % 5) * 1.6}s;--w:${-(i * 1.3) % 9}s;--s:${0.5 + (i % 4) * 0.22}"></i>`).join('');

// ---------- 오픈 전(관리자가 열기 전) ----------
// 닫혀 있으면 관리자 아닌 사람에게는 '준비 중'만, 관리자는 미리 보기 + 위쪽 오픈 띠(뽑기·아이템은 열린 뒤에만)
const closedFor = () => !xevOpen() && !isAdmin();
// 19시 자동 오픈 전에는 시계 그림 위에 남은 시간(1초마다)을 보여 준다
const soonClock = (cls = '') => { cdStart(); return `<div class="xv-clock ${cls}"><img src="${IMG('pop-clock')}" alt="" width="560" height="453" decoding="async"><b class="mono" data-cd="${XEV.open}">${cdFmt(XEV.open - xnow())}</b></div>`; };
const closedHTML = () => xevSoon()
  ? `<div class="panel empty xv-closed soon" data-k="c">${soonClock()}<small class="xv-ck">CHRISTMAS EVENT</small><h2>오늘 밤 <em>7시</em> OPEN</h2><p><b>3판 = 뽑기권 1장</b> · 이미 쌓여 있어요</p></div>`
  : `<div class="panel empty xv-closed" data-k="c"><img src="${IMG('gift-g')}" alt="" width="120"><h2>${ended() ? '크리스마스 이벤트가 끝났어요' : '크리스마스 이벤트 준비 중'}</h2><p class="mut">${ended() ? '함께해 주셔서 고마워요. 메리 크리스마스!' : '곧 열려요. 조금만 기다려 주세요 🎄'}</p></div>`;
const adminBar = () => { if (xevSoon()) cdStart(); return xevOpen() ? (isAdmin() ? `<div class="xv-adm on" data-k="adm">${ic('shield')}<span><b>이벤트 공개 중</b> · 모두에게 보여요</span><span class="grow"></span><button class="btn ghost xs" data-a="xvOpen" data-v="0">비공개로 돌리기</button></div>` : '')
  : `<div class="xv-adm" data-k="adm">${ic('shield')}<span><b>아직 비공개</b> · 관리자만 미리 보고 있어요${xevSoon() ? ` · <b>오늘 19:00 자동 오픈</b> (<span class="mono" data-cd="${XEV.open}">${cdFmt(XEV.open - xnow())}</span> 남음)` : ''}(다른 사람에겐 '준비 중'으로 보이고, 뽑기·아이템은 열린 뒤에 돼요)</span><span class="grow"></span>${xevOn() ? `<button class="btn gold xs" data-a="xvOpen" data-v="1">🎄 ${xevSoon() ? '지금 바로 오픈' : '이벤트 오픈'}</button>` : ''}</div>`; };
act('xvOpen', (d) => needAdmin(async () => {
  const on = d.v === '1';
  if (!confirm(on ? '크리스마스 이벤트를 열까요?\n메뉴에 나타나고 모두 뽑기·아이템을 쓸 수 있어요.' : '이벤트를 다시 비공개로 돌릴까요?\n누르면 \'준비 중\'으로 보이고 뽑기·아이템이 멈춰요(가진 것은 그대로).'+(xnow() < XEV.open ? '\n(19시 자동 오픈은 그대로 돼요)' : '\n(19시가 지났으니 저절로 다시 열리지 않아요)'))) return;
  await S.store.patch('meta', 'settings', { xev: { ...(settings().xev || {}), open: on, at: xnow(), ...(on ? { openAt: xnow() } : {}) } });
  if (on) sysChat('🎄 크리스마스 이벤트가 열렸어요! 메뉴 즐길 거리 > 크리스마스에서 선물을 뽑아 보세요');
  toast(on ? '이벤트를 열었어요' : '비공개로 돌렸어요'); refresh();
}));

// ---------- 이벤트(가챠) ----------
page('xmas', {
  keyed: true, title: '크리스마스 이벤트',
  after(entering) { if (entering && X.docFor) loadMe(true); }, // 들어올 때마다 보관함을 새로 읽음(다른 기기에서 받은 선물 등)
  render() {
    watchLog(); loadMe();
    if (closedFor()) return closedHTML();
    const O = odds(), open = xevOpen();
    const tiles = [...O.list].sort((a, b) => a.p - b.p);
    return adminBar() + `<div class="xv">
      <section class="xv-hero" data-k="hero">
        <div class="xv-bg" aria-hidden="true"></div><div class="xv-snow" aria-hidden="true">${flakes()}</div>
        <img class="xv-garl" src="${IMG('garland')}" alt="" aria-hidden="true">
        <div class="xv-head"><small>LOL내전팟 · CHRISTMAS EVENT</small><h1>메리 크리스마스 선물 뽑기</h1><p><span class="xv-dd">${dday()}</span><span class="nw">12월 1일 ~ 12월 26일</span> · <span class="nw">내전 ${EVERY}판마다 가챠권 1장</span></p></div>
        <button class="xv-gift ${open ? '' : 'off'}" data-a="xvDraw" ${open ? '' : 'disabled'} aria-label="선물 상자를 눌러 뽑기">
          <span class="xv-halo" aria-hidden="true"></span><span class="xv-rays" aria-hidden="true"></span>
          <img src="${IMG('gift-g')}" alt="" width="210" height="190">
          <em>${open ? (isIn() ? `눌러서 뽑기 · ${tix(X.pid, X.doc).left}장` : '선물을 눌러 뽑기') : ended() ? '이벤트가 끝났어요' : '곧 시작해요'}</em>
        </button>
        <img class="xv-dec d1" src="${IMG('spark')}" alt="" aria-hidden="true"><img class="xv-dec d2" src="${IMG('spark')}" alt="" aria-hidden="true">
        ${whoBar()}
      </section>
      <div class="xv-grid" data-k="g"><div class="xv-col">
        <section class="xv-card xv-guide"><div class="xv-ch"><img src="${IMG('holly')}" alt="" aria-hidden="true"><b>이벤트 안내</b></div>
          <ul class="xv-ul">
            <li><b>기간</b> 12월 1일(월) 0시 ~ ${kstEnd()}(한국 시간). 아이템도 이 기간 안에만 쓸 수 있어요.</li>
            <li><b>가챠권</b> 지금까지 뛴 내전 <b>${EVERY}판마다 1장</b>을 처음에 드려요. 기간 안에 내전을 더 뛰면 ${EVERY}판이 쌓일 때마다 1장씩 자동으로 늘어나요.</li>
            <li><b>참여 조건</b> 통산 <b>${NEED}판 이상</b> 뛴 사람만 뽑을 수 있어요. 그 전에도 가챠권은 쌓여요.</li>
            <li><b>뽑는 법</b> 가운데 선물 상자를 누르고 <b>내 이름과 PIN</b>을 넣으면 1장씩 뽑아요. PIN은 가챠와 같은 PIN이에요(처음이면 여기서 정하면 가챠에도 같이 쓰여요).</li>
            <li><b>아이템 쓰기</b> 위쪽 <a href="#/xmasbag">내 아이템</a> 탭에서 보유 현황을 보고 써요. 라인 우선 고정권은 라인 지원 창에서 써요.</li>
            <li><b>주의</b> 쓰지 않은 아이템과 가챠권은 ${kstEnd()}에 사라져요. 확률은 아래에 모두 공개해요.</li>
          </ul></section>
        <section class="xv-card xv-feed"><div class="xv-ch"><img src="${IMG('bell-s')}" alt="" aria-hidden="true"><b>최근 당첨</b><small>실시간</small></div>
          ${X.logs.length ? `<ul class="xv-fl">${X.logs.map((l) => { const x = BY[l.k] || MISS; return `<li class="t-${l.k === 'miss' ? 'miss' : tier(odds().list.find((o) => o.k === l.k)?.p ?? 9)}">${art(x, 'sm')}<span><b>${esc(l.name || '?')}</b> · ${esc(x.n)}</span><small>${fmtDT(l.at)}</small></li>`; }).join('')}</ul>` : '<p class="xv-none">아직 당첨 기록이 없어요. 첫 선물의 주인공이 되어 보세요!</p>'}</section>
        </div>
        <section class="xv-card xv-odds"><div class="xv-ch"><img src="${IMG('star')}" alt="" aria-hidden="true"><b>선물 목록 · 확률</b><small>${open ? '' : '(종료)'}</small></div>
          <div class="xv-ol">${tiles.map((x) => `<div class="xv-o t-${tier(x.p)}" title="${esc(x.d)}">${art(x)}<span><b>${esc(x.n)}</b><small>${TIER_N[tier(x.p)]}</small></span><em class="mono">${fmtP(x.p)}</em></div>`).join('')}
            <div class="xv-o t-miss" title="${esc(MISS.d)}">${art(MISS)}<span><b>꽝</b><small>빈 양말</small></span><em class="mono">${fmtP(O.miss)}</em></div></div></section>
      </div>
    </div>`;
  },
});

// 이름 + PIN 입력 창(뽑기·내 아이템 공통). PIN이 아직 없는 선수는 여기서 새로 정한다(가챠 PIN과 같은 값)
function loginModal(then) {
  const list = [...S.st.list].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  X.pickPid = X.pid || '';
  const body = () => `${mh('🎄 내 이름으로 들어가기')}<p class="mut sm">본인만 쓸 수 있도록 <b>이름과 PIN</b>으로 확인해요. 이 기기에서는 잠그기 전까지 다시 묻지 않아요.</p>${PIN_NOTE}
    <form id="xvlf" class="xv-lf"><select class="inp" id="xvl-p" data-c="xvLPick"><option value="">이름 선택</option>${list.map((s) => `<option value="${s.id}" ${s.id === X.pickPid ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
      <div id="xvl-pin"><input class="inp" type="password" inputmode="numeric" maxlength="8" placeholder="PIN" disabled></div><button class="btn gold" id="xvl-go" disabled>확인</button></form><p class="hint" id="xvl-h"></p>`;
  const el = modal(body(), 'xv-sheet');
  X.then = then;
  const setPin = async () => {
    const pid = X.pickPid, box = el.querySelector('#xvl-pin'), btn = el.querySelector('#xvl-go'), h = el.querySelector('#xvl-h');
    if (!pid) { box.innerHTML = '<input class="inp" type="password" placeholder="PIN" disabled>'; btn.disabled = true; return; }
    box.innerHTML = '<input class="inp" type="password" placeholder="확인 중…" disabled>'; btn.disabled = true;
    const g = await S.store.get('gacha', pid).catch(() => null); if (X.pickPid !== pid) return;
    X.pickHas = !!g?.pinHash;
    box.innerHTML = X.pickHas ? '<input class="inp" id="xvl-1" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="PIN 입력">'
      : '<input class="inp" id="xvl-1" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="새 PIN 정하기 (숫자 4~8자리)"><input class="inp" id="xvl-2" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="새 PIN 한 번 더">';
    btn.disabled = false; btn.textContent = X.pickHas ? '확인' : 'PIN 정하고 들어가기';
    h.textContent = X.pickHas ? 'PIN을 잊었다면 관리자에게 가챠 화면에서 PIN 초기화를 부탁하세요.' : `${nameOf(pid)}님은 아직 PIN이 없어요. 지금 정하는 PIN이 가챠 화면에도 같이 쓰여요.`;
    el.querySelector('#xvl-1').focus();
  };
  X.setPin = setPin; if (X.pickPid) setPin();
}
act('xvLPick', (d, el) => { X.pickPid = el.value; X.setPin?.(); });
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'xvlf') return;
  e.preventDefault();
  const pid = X.pickPid, a = (e.target.querySelector('#xvl-1')?.value || '').trim(), b = e.target.querySelector('#xvl-2');
  if (!pid) return toast('이름을 먼저 골라 주세요');
  if (!/^\d{4,8}$/.test(a)) return toast('PIN은 숫자 4~8자리예요');
  if (b && b.value.trim() !== a) return toast('두 번 넣은 PIN이 달라요');
  const h = await pinHash(pid, a);
  let made = false;
  try {
    await S.store.tx('gacha', pid, (doc) => { if (doc?.pinHash) return null; made = true; return { ...(doc || { pid, used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] }), pinHash: h, at: xnow() }; });
  } catch (err) { return toast('실패: ' + (err.code || err.message)); }
  const g = await S.store.get('gacha', pid).catch(() => null);
  if (g?.pinHash !== h) return toast(made ? 'PIN 저장에 실패했어요' : 'PIN이 맞지 않아요');
  gmeSet(pid, h); syncMe(); X.pinOk = true;
  closeModal(); toast(made ? 'PIN을 정했어요. 가챠에도 같은 PIN을 써요' : `${nameOf(pid)}님 어서 오세요 🎄`);
  await loadMe(true);
  const f = X.then; X.then = null; f?.();
});
act('xvLogin', () => loginModal());
act('xvLock', () => { gmeSet(X.pid, ''); syncMe(); refresh(); toast('이 기기에서 잠갔어요'); });

// ---------- 뽑기 ----------
function pick() {
  const O = odds(), a = new Uint32Array(1); crypto.getRandomValues(a);
  let v = (a[0] / 2 ** 32) * 100;
  for (const x of O.list) { if (v < x.p) return x.k; v -= x.p; }
  return 'miss';
}
act('xvDraw', async () => {
  if (!xevOpen()) return toast(ended() ? '이벤트가 끝났어요' : '아직 열리지 않았어요');
  if (X.busy) return;
  if (!isIn()) { await loadMe(true); if (!isIn()) return loginModal(() => acts_draw()); }
  acts_draw();
});
// n장 한꺼번에 뽑기(1회 · 5회). 한 번의 쓰기로 가챠권 n장을 쓰고 결과 n개를 보관함에 넣는다
const acts_draw = () => drawN(1);
async function drawN(n) {
  const pid = X.pid, t0 = tix(pid, X.doc);
  if (!t0.ok) return toast(`통산 ${NEED}판 이상 뛴 사람만 뽑을 수 있어요 (지금 ${t0.all}판)`);
  if (t0.left < n) return toast(t0.left ? `가챠권이 ${t0.left}장뿐이에요` : `가챠권이 없어요. 내전 ${t0.next}판을 더 뛰면 1장 생겨요`);
  X.busy = true;
  const ks = Array.from({ length: n }, pick); let none = false;
  try {
    await S.store.tx('xev', pid, (d) => {
      const cur = d || blank(pid), t = tix(pid, cur);
      if (t.left < n) { none = true; return null; }
      const inv = { ...(cur.inv || {}) }; let bonus = +cur.bonus || 0; const now = xnow();
      for (const k of ks) { if (k === 'again') bonus += 2; else if (k !== 'miss') inv[k] = (+inv[k] || 0) + (BY[k].give || 1); }
      return { ...cur, spent: (+cur.spent || 0) + n, bonus, inv, log: [...ks.map((k) => ({ at: now, k, d: 1 })), ...(cur.log || [])].slice(0, 40) };
    });
  } catch (e) { X.busy = false; return toast('실패: ' + (e.code || e.message)); }
  if (none) { X.busy = false; await loadMe(true); return toast('가챠권이 모자라요'); }
  const trOf = (k) => (k === 'miss' ? 'miss' : tier(odds().list.find((o) => o.k === k)?.p ?? 100));
  const now = xnow();
  ks.forEach((k, i) => { if (k !== 'miss') S.store.put('xevlog', uid(), { at: now + i, pid, name: nameOf(pid), k, deleted: false }).catch(() => {}); });
  ks.filter((k) => trOf(k) === 'leg').forEach((k) => sysChat(`🎁 ${nameOf(pid)}님이 크리스마스 선물에서 '${BY[k].n}'을(를) 뽑았어요!`));
  const best = ['leg', 'epi', 'rar', 'com', 'miss'].find((t) => ks.some((k) => trOf(k) === t));
  await openFx(best);
  await loadMe(true); X.busy = false;
  if (n === 1) showResult(BY[ks[0]], trOf(ks[0])); else showMulti(ks, trOf, best);
}
function showMulti(ks, trOf, best) {
  const t = tix(X.pid, X.doc);
  modal(`<div class="xv-res xv-multi t-${best}"><span class="xv-rb" aria-hidden="true"></span><small>5회 뽑기 결과</small>
    <div class="xv-mg">${ks.map((k, i) => { const it = BY[k], tr = trOf(k); return `<div class="xv-mc t-${tr}" style="--i:${i}">${art(it, 'mid')}<b>${esc(it.n)}</b><small>${tr === 'miss' ? '빈 양말' : TIER_N[tr]}</small></div>`; }).join('')}</div>
    ${ks.includes('again') ? `<p class="good">가챠권 +${ks.filter((k) => k === 'again').length * 2}장을 돌려받았어요!</p>` : ''}<p class="mut sm">아이템은 내 아이템 탭에 넣어 뒀어요</p>
    <div class="row xv-rbtn"><button class="btn gold" data-a="xvAgain5" ${t.left >= 5 ? '' : 'disabled'}>🎁×5 다시 <small>(${t.left}장)</small></button><button class="btn" data-a="xvAgain" ${t.left > 0 ? '' : 'disabled'}>1회</button><button class="btn" data-a="xvBag">내 아이템</button><button class="btn ghost" data-a="close">닫기</button></div></div>`, 'xv-sheet xv-wide');
  if (best !== 'miss') burst(innerWidth / 2, innerHeight * 0.35, best === 'leg' ? 160 : 90);
}
act('xvDraw5', async () => {
  if (!xevOpen()) return toast('아직 열리지 않았어요');
  if (X.busy) return;
  if (!isIn()) { await loadMe(true); if (!isIn()) return loginModal(() => drawN(5)); }
  drawN(5);
});
act('xvAgain5', () => { closeModal(); setTimeout(() => drawN(5), 120); });
// 선물이 흔들리고 열리는 연출(0.9초 + 빛 0.5초). 움직임 줄이기 설정이면 짧게
function openFx(tr) {
  const g = document.querySelector('.xv-gift'); if (!g) return Promise.resolve();
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  g.classList.remove('shake', 'pop', 'leg', 'epi'); void g.offsetWidth; g.classList.add('shake', tr);
  return new Promise((r) => setTimeout(() => { g.classList.remove('shake'); g.classList.add('pop'); setTimeout(() => { g.classList.remove('pop', 'leg', 'epi'); r(); }, rm ? 150 : 520); }, rm ? 200 : 900));
}
function showResult(it, tr) {
  const t = tix(X.pid, X.doc);
  modal(`<div class="xv-res t-${tr}"><span class="xv-rb" aria-hidden="true"></span><small>${tr === 'miss' ? '아쉬워요' : TIER_N[tr] + ' 선물'}</small>${art(it, 'big')}<h3>${esc(it.n)}</h3><p>${esc(it.d)}</p>
    ${it.k === 'again' ? '<p class="good">가챠권 2장을 돌려받았어요!</p>' : it.k !== 'miss' ? '<p class="mut sm">내 아이템 탭에 넣어 뒀어요</p>' : ''}
    <div class="row xv-rbtn"><button class="btn gold" data-a="xvAgain" ${t.left > 0 ? '' : 'disabled'}>🎁 한 번 더 <small>(${t.left}장)</small></button>${it.k !== 'miss' && it.k !== 'again' ? '<button class="btn" data-a="xvBag">내 아이템</button>' : ''}<button class="btn ghost" data-a="close">닫기</button></div></div>`, 'xv-sheet');
  if (tr !== 'miss') { burst(innerWidth / 2, innerHeight * 0.38, tr === 'leg' ? 160 : 70); }
}
act('xvAgain', () => { closeModal(); setTimeout(() => acts_draw(), 120); });
act('xvBag', () => { closeModal(); go('xmasbag'); });

// ---------- 내 아이템 ----------
page('xmasbag', {
  keyed: true, title: '크리스마스 내 아이템',
  after(entering) { if (entering && X.docFor) loadMe(true); }, // 들어올 때마다 보관함을 새로 읽음(다른 기기에서 받은 선물 등)
  render() {
    if (closedFor()) return closedHTML();
    loadMe();
    const head = adminBar() + `<div class="h2row" data-k="h"><h1>${ic('xmasbag')}내 크리스마스 아이템</h1><span class="tag gold">${dday()}</span><span class="grow"></span><small class="mut">${kstEnd()}까지 쓸 수 있어요</small></div>`;
    if (!isIn()) return head + `<div class="panel xv-lock" data-k="l"><img src="${IMG('stock')}" alt="" aria-hidden="true"><div><b>내 이름과 PIN으로 열어요</b><p class="mut sm">보유한 가챠권·아이템을 보고 쓸 수 있어요. PIN이 아직 없으면 여기서 정하면 돼요(가챠와 같은 PIN).</p><button class="btn gold" data-a="xvLogin">${ic('lock')}이름 · PIN 넣기</button></div></div>`;
    const d = X.doc || blank(X.pid), t = tix(X.pid, d), O = odds(), on = xevOpen();
    const owned = ITEMS.filter((x) => (+d.inv?.[x.k] || 0) > 0);
    const g = gOf(X.pid);
    return head + `<div class="xv-bag">
      <section class="panel xv-me" data-k="me"><div class="xv-mh">${ic('user')}<b>${esc(nameOf(X.pid))}</b>${g ? `<span class="tag">${GUILDS[g].n}</span>` : '<span class="tag">무소속</span>'}<span class="grow"></span>${X.pid === loginId() ? '' : `<button class="btn ghost xs" data-a="xvLock">${ic('lock')}잠그기</button>`}</div>
        <div class="xv-tks"><div class="xv-tkc"><small>EVENT TICKET</small><b class="mono">${t.left}</b><span>이벤트 가챠권</span></div>
          <dl class="xv-dl"><div><dt>내전 ${t.g}판 ÷ ${EVERY}</dt><dd>${t.base}장</dd></div>${t.recv ? `<div><dt>선물 받음</dt><dd>+${t.recv}장</dd></div>` : ''}${t.bonus ? `<div><dt>가챠권 +2</dt><dd>+${t.bonus}장</dd></div>` : ''}<div><dt>사용</dt><dd>−${t.spent}장</dd></div><div><dt>다음 가챠권까지</dt><dd>${t.next}판</dd></div></dl>
          <div class="xv-go">${t.ok ? '' : `<p class="bad sm">통산 ${NEED}판 이상부터 뽑을 수 있어요 (지금 ${t.all}판)</p>`}<a class="btn gold" href="#/xmas">🎁 선물 뽑으러 가기</a></div></div></section>
      <section class="panel" data-k="inv"><div class="ph"><b>${ic('star')}보유 아이템</b><span class="tag">${owned.reduce((a, x) => a + (+d.inv[x.k] || 0), 0)}개</span><span class="grow"></span>${on ? '' : '<span class="tag bad">사용 기간 종료</span>'}</div>
        ${owned.length ? `<div class="xv-inv">${owned.map((x) => { const n = +d.inv[x.k] || 0, why = useWhy(x, d); return `<div class="xv-it t-${tier(O.list.find((o) => o.k === x.k)?.p ?? 9)}">${art(x)}<div class="xv-itx"><b>${esc(x.n)} <em class="mono">×${n}</em></b><p>${esc(x.d)}</p></div><button class="btn ${x.k === 'lane' ? 'ghost' : 'gold'} xs" data-a="xvUse" data-k="${x.k}" ${on && !why ? '' : `disabled title="${esc(why || '사용 기간이 끝났어요')}"`}>${x.k === 'lane' ? '라인 지원에서' : x.k === 'lotto' ? '한 장 긁기' : '쓰기'}</button>${why && on ? `<small class="xv-why">${esc(why)}</small>` : ''}</div>`; }).join('')}</div>` : '<p class="mut sm xv-empty">아직 아이템이 없어요. 이벤트 탭에서 선물을 뽑아 보세요.</p>'}</section>
      <section class="panel" data-k="log"><div class="ph"><b>${ic('scroll')}기록</b><small class="mut">최근 40개</small></div>${(d.log || []).length ? `<ul class="xv-lg">${d.log.map((l) => { const x = BY[l.k] || (l.k === 'tix' ? { n: '이벤트 가챠권' } : MISS); return `<li><small>${fmtDT(l.at)}</small><span>${l.d ? `뽑기 → <b>${esc(x.n)}</b>` : l.u ? `사용 · ${esc(x.n)}${l.u > 1 ? ` ×${l.u}` : ''}` : `받음 · ${esc(x.n)} ×${l.g}${l.why === 'admin' ? ' (관리자)' : l.why === 'refund' ? ' (돌려받음)' : ''}`}</span></li>`; }).join('')}</ul>` : '<p class="mut sm">아직 기록이 없어요.</p>'}</section>
    </div>`;
  },
});
// 지금 쓸 수 없는 이유(없으면 '')
function useWhy(x, d) {
  const g = gOf(X.pid);
  if (x.k === 'lane') return '';
  if ((x.k === 'guild' || x.gold || x.k === 'lotto') && !guildOn()) return '문파가 아직 열리지 않았어요';
  if ((x.gold || x.k === 'lotto') && !g) return '문파에 들어간 뒤에 쓸 수 있어요';
  if (x.k === 'guild' && g && guildMeta()?.lead?.[g] === X.pid) return '문파 대장은 쓸 수 없어요';
  if (x.k === 'title' && +S.store.data.players?.[X.pid]?.xmt > xnow()) return '이미 칭호를 달고 있어요';
  if (x.k === 'frame' && +S.store.data.players?.[X.pid]?.xmf > xnow()) return '이미 테두리를 달고 있어요';
  return '';
}
async function curQ() { return (await import('./guild.js')).curQ(); }
const reload = async () => { await loadMe(true); };
act('xvUse', (dd) => useItem(dd.k));
async function useItem(k) {
  const x = BY[k]; if (!x || !isIn() || X.busy) return;
  if (!xevOpen()) return toast(ended() ? '사용 기간이 끝났어요' : '이벤트가 아직 열리지 않았어요');
  if (k === 'lane') return toast("오늘의 내전 → 라인 지원 창에서 '🎄 우선 고정권' 버튼으로 써요");
  const why = useWhy(x, X.doc); if (why) return toast(why);
  const pid = X.pid, nm = nameOf(pid), g = gOf(pid);
  const take = async () => { const ok = await xevTake(pid, k); if (!ok) { toast('아이템이 없어요'); await reload(); } return ok; };
  const fail = async (e) => { await xevGive(pid, k, 1, 'refund').catch(softErr('크리스마스 아이템 돌려주기', import.meta.url)); toast('실패해서 아이템을 돌려드렸어요: ' + (e?.code || e?.message || '')); await reload(); };
  X.busy = true;
  try {
    if (x.t) { // 챔피언·스킨 가챠권
      if (!confirm(`'${x.n}'을(를) 쓸까요? 가챠 화면의 ${x.t === 'champ' ? '챔피언' : '스킨'} 뽑기권이 ${x.amt}장 늘어나요`)) return;
      if (!(await take())) return;
      try { await gachaAdd(pid, x.t, x.amt); } catch (e) { return fail(e); }
      toast(`${x.t === 'champ' ? '챔피언' : '스킨'} 뽑기권 +${x.amt}장! 가챠 화면에서 뽑을 수 있어요`);
    } else if (k === 'guild') {
      const to = g ? (g === 'j' ? 'm' : 'j') : await chooseGuild(); if (!to) return;
      if (!confirm(g ? `${GUILDS[g].n} → ${GUILDS[to].n}(으)로 옮길까요? 쓰고 나면 되돌릴 수 없어요` : `${GUILDS[to].n}에 합류할까요?`)) return;
      if (!(await take())) return;
      try { await (await import('./guild.js')).xmasMove(pid, to); } catch (e) { return fail(e); }
      toast(`${GUILDS[to].n}(으)로 옮겼어요`);
    } else if (x.gold) {
      const a = x.gold;
      if (!confirm(`${GUILDS[g].n} 금고에 ${a.toLocaleString()}냥을 더할까요?`)) return;
      if (!(await take())) return;
      const q = await curQ();
      try { await S.store.tx('meta', 'guild', (m) => { if (!m) throw new Error('문파 정보가 없어요'); const xg = { ...(m.xg || {}) }; xg[q] = { ...(xg[q] || {}) }; xg[q][g] = (+xg[q][g] || 0) + a; return { ...m, xg }; }); } catch (e) { return fail(e); }
      sysChat(`🎄 ${nm}님이 ${GUILDS[g].n} 금고에 크리스마스 선물 ${a.toLocaleString()}냥을 넣었어요`);
      toast(`${GUILDS[g].n} 금고 +${a.toLocaleString()}냥`);
    } else if (k === 'lotto') {
      if (!(await take())) return;
      let r; try { r = await (await import('./guildx.js')).xmasLotto(g, nm); } catch (e) { return fail(e); }
      modal(`<div class="xv-res t-${r.rank && r.rank <= 3 ? 'leg' : r.rank ? 'rar' : 'miss'}"><small>${GUILDS[g].n} · 크리스마스 천운 복권</small><span class="xv-art big"><i>🎫</i></span><h3>${r.rank ? r.name : '꽝'}</h3><p>${r.prize ? `<b class="mono">+${r.prize.toLocaleString()}냥</b> ${GUILDS[g].n} 금고로` : '다음 장을 노려 봐요'}</p><div class="row xv-rbtn">${(+X.doc?.inv?.lotto || 0) > 1 ? '<button class="btn gold" data-a="xvLot">한 장 더</button>' : ''}<button class="btn ghost" data-a="close">닫기</button></div></div>`, 'xv-sheet');
      if (r.prize) burst(innerWidth / 2, innerHeight * 0.4, 80);
    } else if (k === 'wr') {
      const s = S.st.P[pid];
      if (!confirm(`승률을 초기화할까요?\n지금 승률 ${s?.wr ?? '—'}% (${s?.rg || 0}판) → 쓴 뒤의 경기만 승률로 계산해요.\n경기 기록·판수·MMR·라인 점수는 그대로예요. 되돌릴 수 없어요.`)) return;
      if (!(await take())) return;
      try { await S.store.patch('players', pid, { wrAt: xnow() }); } catch (e) { return fail(e); }
      toast('승률을 초기화했어요. 다음 경기부터 새로 쌓여요');
    } else if (k === 'title') {
      if (!(await take())) return;
      try { await S.store.patch('players', pid, { xmt: XEV.end }); } catch (e) { return fail(e); }
      toast('🎄 크리스마스 칭호를 달았어요 (12/26까지)');
    } else if (k === 'gift') {
      const to = await choosePlayer(pid); if (!to) return;
      if (!confirm(`${nameOf(to)}님에게 이벤트 가챠권 1장을 선물할까요?`)) return;
      if (!(await take())) return;
      try { await S.store.tx('xev', to, (r) => { const cur = r || blank(to); return { ...cur, recv: (+cur.recv || 0) + 1, log: [{ at: xnow(), k: 'tix', g: 1, why: 'gift:' + nm }, ...(cur.log || [])].slice(0, 40) }; }); } catch (e) { return fail(e); }
      S.store.patch('players', to, { xgift: { n: (+S.store.data.players[to]?.xgift?.n || 0) + 1, from: nm, at: xnow() } }).catch(() => {}); // 받는 사람 화면에 '선물 도착' 알림(app.js giftCheck, 선수 문서는 이미 구독 중이라 읽기 추가 없음)
      ntPush(to, 'xgift', `${nm}님이 크리스마스 가챠권 1장을 선물했어요`, '#/xmasbag'); // 내 알림 목록에도 남김
      sysChat(`🎁 ${nm}님이 ${nameOf(to)}님에게 크리스마스 가챠권을 선물했어요`);
      toast(`${nameOf(to)}님에게 선물했어요`);
    } else if (k === 'frame') {
      if (!(await take())) return;
      try { await S.store.patch('players', pid, { xmf: XEV.end }); } catch (e) { return fail(e); }
      toast('🎄 내 선수 카드에 크리스마스 테두리를 달았어요 (12/26까지)');
    } else if (x.shard) {
      if (!(await take())) return;
      try { await gachaAdd(pid, 'shards', x.shard); } catch (e) { return fail(e); }
      toast(`가챠 조각 +${x.shard}개! 가챠 화면에서 뽑기권으로 바꿀 수 있어요`);
    } else if (k === 'fire') {
      if (!(await take())) return;
      sysChat(`🎆 ${nm}님이 폭죽을 쏘아 올렸어요! 메리 크리스마스 🎉`, { fx: 'fire' }); fireFx();
    } else if (k === 'snow') {
      if (!(await take())) return;
      sysChat(`❄️ ${nm}님이 눈을 뿌렸어요! 메리 크리스마스 ☃️`, { fx: 'snow' }); snowFx();
    }
  } finally { X.busy = false; await reload(); }
}
act('xvLot', () => { closeModal(); setTimeout(() => useItem('lotto'), 100); });
// 무소속이 문파 변경권을 쓸 때: 정파·마교 고르기
function chooseGuild() {
  return new Promise((res) => {
    modal(`${mh('어느 문파로 갈까요?')}<p class="mut sm">문파 변경권을 쓰면 인원 차이와 상관없이 바로 합류해요.</p><div class="row xv-gpick">${GK.map((g) => `<button class="btn big" data-a="xvGPick" data-g="${g}">${GUILDS[g].n}</button>`).join('')}</div>`, 'xv-sheet');
    X.gres = res;
    new MutationObserver((_, ob) => { if (!document.querySelector('.xv-gpick')) { ob.disconnect(); const f = X.gres; X.gres = null; f?.(''); } }).observe(document.getElementById('modal'), { childList: true });
  });
}
act('xvGPick', (d) => { const f = X.gres; X.gres = null; closeModal(); f?.(d.g); });
// 선물 받을 사람 고르기
function choosePlayer(me) {
  const list = S.st.list.filter((s) => s.id !== me).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  return new Promise((res) => {
    modal(`${mh('🎁 누구에게 선물할까요?')}<p class="mut sm">받는 사람의 이벤트 가챠권이 1장 늘어나요.</p><div class="xv-ppick">${list.map((s) => `<button class="btn" data-a="xvPPick" data-id="${s.id}">${esc(s.name)}</button>`).join('')}</div>`, 'xv-sheet');
    X.pres = res;
    new MutationObserver((_, ob) => { if (!document.querySelector('.xv-ppick')) { ob.disconnect(); const f = X.pres; X.pres = null; f?.(''); } }).observe(document.getElementById('modal'), { childList: true });
  });
}
act('xvPPick', (d) => { const f = X.pres; X.pres = null; closeModal(); f?.(d.id); });

// ---------- 확률 설정(관리자) ----------
const SET = { draft: null };
page('xmasset', {
  keyed: true, title: '크리스마스 확률 설정',
  render() {
    if (closedFor()) return closedHTML();
    const O = odds(), adm = isAdmin(), cur = SET.draft || Object.fromEntries(O.list.map((x) => [x.k, x.p]));
    const sum = Object.values(cur).reduce((a, v) => a + (+v || 0), 0), miss = 100 - sum;
    const list = [...S.st.list].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    return adminBar() + `<div class="h2row" data-k="h"><h1>${ic('xmasset')}확률 설정</h1><span class="tag">크리스마스 이벤트</span><span class="grow"></span>${adm ? '<span class="tag good">관리자</span>' : '<button class="btn gold xs" data-a="xsUnlock">관리자 PIN으로 수정</button>'}</div>
      <p class="hint" data-k="hint">아이템마다 나올 확률(%)을 정해요. <b>꽝 = 100 − 합계</b>예요. 저장하면 바로 이벤트 화면의 확률표와 뽑기에 쓰여요. 갯수가 많은 가챠권일수록 낮게 두는 걸 추천해요.</p>
      <div class="panel xs-tbl" data-k="t"><div class="tw"><table class="tbl"><thead><tr><th class="l">아이템</th><th>기본값</th><th>확률(%)</th><th>등급</th></tr></thead><tbody>
        ${ITEMS.map((x) => `<tr><td class="l"><span class="xs-n">${art(x, 'sm')}${esc(x.n)}</span></td><td class="mono mut">${x.p}</td><td><input class="inp xs-in mono" type="number" min="0" max="100" step="0.1" data-c="xsSet" data-k="${x.k}" value="${+cur[x.k] || 0}" ${adm ? '' : 'disabled'}></td><td><span class="xs-t t-${tier(+cur[x.k] || 0)}">${TIER_N[tier(+cur[x.k] || 0)]}</span></td></tr>`).join('')}
        <tr class="xs-miss"><td class="l"><span class="xs-n">${art(MISS, 'sm')}꽝 (자동)</span></td><td></td><td class="mono ${miss < 0 ? 'bad' : ''}"><b>${miss.toFixed(2).replace(/\.?0+$/, '')}%</b></td><td></td></tr>
      </tbody></table></div>
      <div class="row xs-act"><span class="mut sm">합계 <b class="mono ${sum > 100 ? 'bad' : ''}">${sum.toFixed(2).replace(/\.?0+$/, '')}%</b>${sum > 100 ? ' · 100%를 넘을 수 없어요' : ''}</span><span class="grow"></span>${adm ? `<button class="btn ghost xs" data-a="xsDef">기본값으로</button><button class="btn pri" data-a="xsSave" ${sum > 100 ? 'disabled' : ''}>저장</button>` : ''}</div></div>
      ${adm ? `<div class="panel" data-k="g"><div class="ph"><b>${ic('star')}아이템 · 가챠권 지급</b><small class="mut">잘못 쓰였을 때 돌려주기 등(관리자)</small></div>
        <form id="xsgf" class="row wrapr"><select class="inp" id="xsg-p"><option value="">선수</option>${list.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>
          <select class="inp" id="xsg-k"><option value="tix">이벤트 가챠권</option>${ITEMS.filter((x) => x.k !== 'again').map((x) => `<option value="${x.k}">${esc(x.n)}</option>`).join('')}</select>
          <input class="inp mono" id="xsg-n" type="number" min="1" max="20" value="1" style="width:80px"><button class="btn gold">지급</button></form>
        <p class="hint">PIN을 잊은 사람은 가챠 화면에서 관리자 PIN 초기화를 해 주세요(같은 PIN).</p></div>` : ''}`;
  },
});
act('xsUnlock', () => needAdmin(() => refresh()));
act('xsSet', (d, el) => { SET.draft ||= Object.fromEntries(odds().list.map((x) => [x.k, x.p])); SET.draft[d.k] = Math.max(0, Math.min(100, +el.value || 0)); refresh(); });
act('xsDef', () => { SET.draft = Object.fromEntries(ITEMS.map((x) => [x.k, x.p])); refresh(); });
act('xsSave', () => needAdmin(async () => {
  const p = SET.draft || Object.fromEntries(odds().list.map((x) => [x.k, x.p]));
  const sum = Object.values(p).reduce((a, v) => a + (+v || 0), 0); if (sum > 100) return toast('합계가 100%를 넘어요');
  const clean = Object.fromEntries(ITEMS.map((x) => [x.k, Math.round((+p[x.k] || 0) * 100) / 100]));
  await S.store.patch('meta', 'settings', { xev: { ...(settings().xev || {}), p: clean } });
  SET.draft = null; toast('확률을 저장했어요'); refresh();
}));
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'xsgf') return;
  e.preventDefault();
  const pid = e.target.querySelector('#xsg-p').value, k = e.target.querySelector('#xsg-k').value, n = Math.max(1, Math.min(20, Math.round(+e.target.querySelector('#xsg-n').value || 1)));
  if (!pid) return toast('선수를 골라 주세요');
  needAdmin(async () => {
    const lab = k === 'tix' ? '이벤트 가챠권' : BY[k].n;
    if (!confirm(`${nameOf(pid)}님에게 ${lab} ${n}${k === 'tix' ? '장' : '개'}을 줄까요?`)) return;
    try {
      if (k === 'tix') await S.store.tx('xev', pid, (r) => { const cur = r || blank(pid); return { ...cur, bonus: (+cur.bonus || 0) + n, log: [{ at: xnow(), k: 'tix', g: n, why: 'admin' }, ...(cur.log || [])].slice(0, 40) }; });
      else await xevGive(pid, k, n * (BY[k].give || 1), 'admin');
      toast('지급했어요'); if (pid === X.pid) reload();
    } catch (err) { toast('실패: ' + (err.code || err.message)); }
  });
});
