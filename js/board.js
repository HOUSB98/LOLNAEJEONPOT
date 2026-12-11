// 라인 지원: 참가자가 원하는 라인(탑~서폿·상관없음)을 직접 고르고 '선택 완료'를 누른다. 모두 완료하면 자동으로 추첨이 시작되고,
// 2명 넘게 몰린 라인은 무작위로 2명을 뽑아 라인업에 넣는다. 연 사람·관리자는 취소하거나 강제 마감할 수 있다.
// meta/board 문서 하나로 모든 접속자가 같은 지원 현황과 같은 추첨 장면을 같은 시각에 본다(시작 시각은 서버 시계 기준).
import { gname, S, act, go, isAdmin, esc, modal, closeModal, mh, toast, burst, refresh, ic, settings, LANES, LANE_NAME, LANE_ICON, LANE_COLOR, xevOpen } from './core.js';
import { confirmPin, xevTake, xevGive } from './gacha.js';
import { recruitIds } from './recruit.js'; // 오늘 내전 모집 참가자(라인 지원 참가자로 미리 골라 둠)
import { setDraftTeams, placedIds } from './today.js';
import { aiBalance } from './stats.js';
import { notify, softErr } from './hook.js';
import { ntPush } from './mknote.js'; // 라인 추첨 결과 알림
const soft = (w) => softErr(w, import.meta.url); // 상승권·고정권 돌려주기 실패는 오류 보고(2026-12-09)
import { sysChat, nick, cid } from './social.js';
import { betW, LBT, lbtOf, lbtName, laneW, LMON } from './core.js';
const MKT = () => import('./market.js'); // 돈 거래는 시장 코드(필요할 때만 받음)
let MKM = null, MKW = 0, MKN = 0; // 받은 시장 코드 · 쓸 수 있는 돈을 다시 그릴 때 쓰는 시각
function myInfo(pid) { // 코인 코드·지갑 데이터를 받기 시작하고, 아직이면 잠시 뒤 다시 그림(돈 지원 칸: 쓸 수 있는 돈·시장가)
  if (!MKM) { MKT().then((m) => { MKM = m; draw(); }).catch(() => {}); return null; }
  const v = MKM.laneInfo(pid); if (v === null && Date.now() - MKW > 1500 && MKN++ < 10) { MKW = Date.now(); setTimeout(() => { if (view()) draw(); }, 1200); }
  return v;
}
const laneBetBack = (...a) => MKT().then((m) => m.laneBetBack(...a)), laneBetSpend = (...a) => MKT().then((m) => m.laneBetSpend(...a));
// 강제 마감·취소·AI 추천은 게시자(연 사람의 브라우저)와 관리자만 할 수 있다.
// owner가 없는 예전 게시물은 연 사람 닉네임으로 비교한다(닉네임도 없으면 누구나).
const isOwner = (d) => !d || isAdmin() || (d.owner ? d.owner === cid : !d.by || d.by === '익명' || d.by === nick());

const OPTS = [...LANES, 'any'];
const NAME = { ...LANE_NAME, any: '상관없음' };
const COLOR = { ...LANE_COLOR, any: '#d9a441' };
const ANY_ICON = '<svg class="lic" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3 14.300 9.100 20.800 9.300 15.700 13.300 17.500 19.600 12 16 6.500 19.600 8.300 13.300 3.200 9.300 9.700 9.100z"/></svg>';
const icon = (o) => (o === 'any' ? ANY_ICON : LANE_ICON[o]);

// 소통(1~4: 과묵·조용·수다·샷콜러, 팀 짜기에는 쓰지 않음). 관리 화면 선수 관리에서 고정값(players.talk)을 정할 수 있고,
// 라인 지원 창에서 본인이 그날 기분대로 바꿀 수 있다(meta/board.tk: 1~4 = 오늘만 이 단계, 0 = 오늘은 표시 안 함, 없으면 고정값).
// 오늘의 내전 라인업 칸에 마이크 + 막대로 보인다. 라인 지원을 연 지 16시간이 지나면 그날 바꾼 값은 끝나고 고정값으로 돌아간다.
// (처음 5단계로 저장했던 meta/board.talk 는 쓰지 않는다)
export const TALK = ['과묵', '조용', '수다', '샷콜러'];
const tkOk = (n) => Number.isInteger(n) && n >= 1 && n <= TALK.length;
export const talkIcon = (n, cls = '') => `<span class="tk-ico tkl${n} ${cls}" title="소통: ${TALK[n - 1]} (${n}/${TALK.length})" aria-label="소통 ${TALK[n - 1]}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4" fill="none"/></svg><span class="tb">${TALK.map((_, k) => `<u class="${k < n ? 'on' : ''}"></u>`).join('')}</span></span>`;
// 소통 점수: 관리 화면에서 정한 기준 소통 점수(players.talk)만 쓴다(2026-12-10 라인 지원 창의 '오늘 소통' 입력은 없앰)
export const talkFixed = (id) => { const n = +S.st.P[id]?.p?.talk; return tkOk(n) ? n : 0; };
export const talkOf = (id) => (id ? talkFixed(id) : 0);
const BD = { me: localStorage.getItem('naejeon:bdme:' + S.key) || '', sel: [], playing: '', timers: [], muted: localStorage.getItem('naejeon:bdmute') === '1', prev: {} };
const cur = () => { const d = S.store?.data?.meta?.board; return d && d.rid ? d : null; };
const nm = (id) => S.st.P[id]?.name || (S.store.data.players?.[id]?.name ? `${S.store.data.players[id].name}(지운 선수)` : '?'); // 지운 선수가 참가자로 남아 있으면 이름 옆에 표시(방장이 명단에서 뺄 수 있음, 2026-12-09)
// 진행 중 판단: 지원 중이면 마지막 움직임(열기·지원)부터 2시간, 추첨 중이면 시작부터 10분이 지나면 끝난 것으로 본다.
// 시간이 지나면 버튼의 '진행 중' 표시가 꺼지고, 다음에 누르면 새로 열 수 있다.
const OPEN_TTL = 2 * 3600e3, PLAY_TTL = 10 * 60e3;
const live = (d) => {
  if (!d) return false;
  const t = S.store.serverNow();
  if (d.status === 'open') return t - (+d.upd || +d.at || 0) < OPEN_TTL;
  if (d.status === 'play') return t - (+d.startAt || +d.at || 0) < PLAY_TTL;
  return false;
};
const view = () => document.querySelector('#modal.on .lp');
const rnd = (n, R) => (R ? Math.min(n - 1, Math.floor(R() * n)) : crypto.getRandomValues(new Uint32Array(1))[0] % n); // R: 확률 미리 계산(몬테카를로)용 난수, 없으면 실제 추첨(암호학적 난수)
const shuffle = (a, R) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1, R); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const boardLive = () => live(cur());
export const boardNow = () => cur(); // 홈 '오늘의 내전' 칸용(읽기만)
// 지망: picks[선수] = ['top','mid','any'] 처럼 1~3지망 목록(예전 문서의 문자열 한 개도 1지망으로 읽는다)
const myPrefs = (d) => (BD.opt && BD.opt.rid === d.rid ? BD.opt.p : prefs(d, BD.me)); // 내가 방금 누른 지망을 저장이 끝나기 전에도 바로 보여 줌
// 대리 지원으로 남의 이름을 고르면 그 사람이 다른 기기에서 고른 지망·고정은 가린다(누가 어느 라인에 갔는지 짐작 못 하게, 2026-12-10).
// who[선수] = 마지막으로 그 사람 지망을 저장한 기기. 이 기기가 아니고 고른 게 있으면 가림 → '새로 고르기'(bdReset)로 지우고 다시 고를 수만 있다
const hidOf = (d, id = BD.me) => !!(d && id && d.ids.includes(id) && d.who?.[id] && d.who[id] !== cid && (prefs(d, id).length || fixOf(d, id)));
const hidMsg = () => { if (!hidOf(cur())) return false; toast(`${nm(BD.me)} 님이 다른 기기에서 고른 지망은 가려져 있어요 · 대신 고르려면 '새로 고르기'를 눌러 주세요`); return true; };
const prefs = (d, id) => { const v = d.picks?.[id]; return Array.isArray(v) ? v.filter(Boolean) : v ? [v] : []; };
const RANK = ['1지망', '2지망', '3지망'];
// 완료: done[선수] = true. 모두 완료하면 마지막으로 누른 사람의 쓰기에서 바로 추첨 단계로 넘어간다.
const isDone = (d, id) => !!d.done?.[id];
// 라인 고정: fixed[선수] = 'adc'. 고정한 사람은 지망 없이 완료로 치고, 추첨 전에 그 라인에 먼저 배치한다(한 라인 최대 2명).
// 지원 화면의 라인 카드에는 고정 인원 수만 보여 준다(누가 고정했는지는 최종 라인업에서만 보인다).
const fixOf = (d, id) => (LANES.includes(d.fixed?.[id]) && d.ids.includes(id) ? d.fixed[id] : '');
const fixN = (d, l) => d.ids.filter((id) => fixOf(d, id) === l).length;
// 크리스마스 '라인 우선 고정권'(12/1~12/26): pri[선수] = true. 그 라인에 이미 2명이 (무료) 고정했으면 그중 한 명(무작위)의 고정을 풀고 들어간다(bumped[그 사람] = 라인).
// 한 라인에 우선 고정은 2명까지. 우선 고정은 되돌릴 수 없다(고정권 1장 소모). 표시는 다른 고정과 같다(숫자만)
const priOf = (d, id) => !!d.pri?.[id] && !!fixOf(d, id);
const priN = (d, l) => d.ids.filter((id) => priOf(d, id) && fixOf(d, id) === l).length;
const XT = {}; // 선수별 우선 고정권 수(라인 지원 창에서만 한 번 읽음, 1분) — { x: 크리스마스 보관함, m: 시장 보관함(wallet.inv.lane) }
const mkLaneOn = () => !!settings().market?.open && !!+settings().market?.openAt;
function laneTix(pid) {
  if ((!xevOpen() && !mkLaneOn()) || !pid) return 0;
  const c = XT[pid];
  if (!c || (!c.busy && Date.now() - c.at > 60e3)) {
    XT[pid] = { busy: true, at: Date.now(), n: c?.n || 0, x: c?.x || 0, m: c?.m || 0 };
    Promise.all([xevOpen() ? S.store.get('xev', pid).catch(() => null) : null, mkLaneOn() ? S.store.get('wallet', pid).catch(() => null) : null]).then(([d, w]) => {
      const x = +d?.inv?.lane || 0, m = +w?.inv?.lane || 0; XT[pid] = { at: Date.now(), n: x + m, x, m, lbs: Object.fromEntries(LBT.map((t) => [t.k, +w?.inv?.[t.k] || 0])), lbh: w?.lbh || '' };
      if (w?.lbh && (cur()?.rid !== w.lbh || cur()?.status === 'closed')) (+w.lbv ? laneBetBack(pid, w.lbh) : lbBack(pid, w.lbh, true)).then(() => { XT[pid] = null; }); // 추첨 없이 닫힌 판에 낸 돈은 돌려준다(개편 전에 쓴 상승권은 800 G로)
      if (document.querySelector('#modal.on .lp-h') && BD.me === pid) draw();
    });
  }
  return XT[pid].n;
}
// 고정권 1장 쓰기: 크리스마스 보관함에 있으면 그것부터, 없으면 시장 보관함. 실패하면 같은 곳에 돌려준다
async function laneTake(pid) {
  if (xevOpen() && (XT[pid]?.x || 0) > 0 && (await xevTake(pid, 'lane'))) return 'x';
  if (!mkLaneOn()) return '';
  let ok = false;
  await S.store.tx('wallet', pid, (w) => { if (!w || (+w.inv?.lane || 0) < 1) return null; ok = true; return { ...w, inv: { ...w.inv, lane: +w.inv.lane - 1 }, log: [{ at: Date.now(), k: 'use', n: '라인 우선 고정권' }, ...(w.log || [])].slice(0, 40) }; }).catch(() => {});
  return ok ? 'm' : '';
}
// ---------- 돈 지원(2026-12-10 코인 개편) ----------
// bid[선수] = 낸 G · bidw[선수] = 낼 때 정해진 가중치(core.js laneW(낸 돈, k), k = 지금 총재산 중앙값 ÷ 개편 날 중앙값 = 시장가).
// 기준: ×1.25 600 · ×1.5 1,000 · ×2 1,800 · ×3 3,400(k = 1일 때) — 4개만 있는 게 아니라 낸 만큼 이어지는 값(최대 ×3).
// 1·2·3지망 모든 추첨(몰려서 뽑을 때)에서 가중치로 곱한다(1지망 보정과 곱함). 모두에게 💰로 보인다.
// 내면 지갑에서 바로 빠져 wallet.lbh(판 id)·lbv(G)에 맡긴다. 추첨이 끝나면(finishRun 한 사람이): 몰려서 추첨(roll)에 들어간 적 없음 → 돌려받음 ·
// 추첨에 들어감 → 뽑히든 떨어지든 쓰임. 추첨 없이 닫힌 판은 다음에 라인 지원·코인 화면을 열 때 돌려받는다. 선택 완료를 누른 뒤에는 내거나 거둘 수 없다.
// 옛 boost[선수] = 상승권 키(개편 전에 쓴 것, ×w)와 옛 boost = true(가산권 ×1.5)도 그대로 읽는다(걸려 있던 판 정산용 — 안 쓰이면 800 G로 돌려받음)
export const LB_W = 1.5;
const boostW = (d, id) => (!d.ids.includes(id) || fixOf(d, id) ? 1 : +d.bid?.[id] ? +d.bidw?.[id] || betW(+d.bid[id]) : d.boost?.[id] ? lbtOf(d.boost[id])?.w || LB_W : 1);
const boostTxt = (d, id) => (+d.bid?.[id] ? `${(+d.bid[id]).toLocaleString()} G` : lbtOf(d.boost?.[id]) ? `상승권 ${lbtOf(d.boost[id]).g}` : '가산권');
const boostOf = (d, id) => boostW(d, id) > 1;
const wx = (w) => `×${(Math.round(w * 100) / 100).toString()}`;
// 개편 전에 쓴 상승권: 소모(refund=false)면 맡김만 풀고, 안 쓰였으면 800 G로 돌려준다(상승권은 개편으로 없어짐)
const lbBack = (pid, rid, refund) => S.store.tx('wallet', pid, (w) => { if (!w || w.lbh !== rid || +w.lbv) return null; const k = lbtOf(w.lbk) ? w.lbk : 'lb'; return { ...w, lbh: '', lbk: '', ...(refund ? { adj: Math.round(((+w.adj || 0) + 800) * 100) / 100, log: [{ at: Date.now(), k: 'lback', v: 800, n: `${lbtName(lbtOf(k))} → 800 G(코인 개편)` }, ...(w.log || [])].slice(0, 100) } : {}) }; }).catch(soft('상승권 돌려주기·소모'));
export const usedBoost = (d, id) => (d.steps || []).some((s) => s.kind === 'roll' && s.cands.includes(id));
const settleBoost = (d) => Promise.all(Object.keys(d.boost || {}).map((id) => lbBack(id, d.rid, !usedBoost(d, id))));
// 낸 돈 결과(정산·최종 라인업 표시가 같은 규칙): 추첨(roll)에 안 들어감 → back(돌려받음) · 들어감 → used(뽑힌 라인 lane, 다 떨어졌으면 lane 없음)
function betOutcome(d) {
  const rolls = (d.steps || []).filter((s) => s.kind === 'roll');
  return Object.entries(d.bid || {}).map(([id, v0]) => {
    const v = Math.floor(+v0 || 0); if (!v) return null;
    const mine = rolls.filter((s) => s.cands.includes(id)), won = mine.find((s) => s.pick.includes(id));
    return mine.length ? { id, v, w: boostW(d, id), kind: 'used', lane: won?.lane || '', last: mine[mine.length - 1].lane } : { id, v, w: boostW(d, id), kind: 'back' };
  }).filter(Boolean);
}
// 낸 돈 정산(finishRun 한 사람만)
async function settleBid(d) {
  const msg = [];
  for (const o of betOutcome(d)) {
    if (o.kind === 'back') { await laneBetBack(o.id, d.rid); msg.push(`${nm(o.id)} ${o.v.toLocaleString()} G 추첨 없음 → 돌려받음`); continue; }
    await laneBetSpend(o.id, d.rid, o.lane ? `${LANE_NAME[o.lane]} 추첨 당첨` : `${LANE_NAME[o.last]} 추첨에서 떨어짐`);
    msg.push(`${nm(o.id)} ${o.v.toLocaleString()} G(${wx(o.w)}) ${o.lane ? `${LANE_NAME[o.lane]} 당첨` : '추첨에서 떨어짐'} → 쓰임`);
  }
  if (msg.length) sysChat('💰 라인 추첨 돈 지원 · ' + msg.join(' / '));
}
// 최종 라인업 아래 낸 돈 결과(모두에게)
function betResult(d) {
  const rows = betOutcome(d); if (!rows.length) return '';
  const txt = (o) => (o.kind === 'back' ? '<em class="bk">추첨 없음 · 돌려받음</em>' : o.lane ? `<em class="wn">${LANE_NAME[o.lane]} 추첨 당첨</em><span class="lfb-to">· 쓰임</span>` : `<em class="ls">${LANE_NAME[o.last]} 추첨에서 떨어짐</em><span class="lfb-to">· 쓰임</span>`);
  return `<div class="lf-bets"><div class="lfb-h">💰 <b>돈 지원 결과</b></div>${rows.map((o) => `<div class="lfb-r"><span class="lfb-n"><b>${esc(nm(o.id))}</b><span class="mono">${o.v.toLocaleString()} G · ${wx(o.w)}</span></span><span class="lfb-o">${txt(o)}</span></div>`).join('')}</div>`;
}
const boostList = (d) => { const ids = d.ids.filter((id) => boostOf(d, id)); return ids.length ? `<p class="lp-lbl">💰 돈 지원: ${ids.map((id) => `<b>${esc(nm(id))}</b> ${boostTxt(d, id)} <small>(${wx(boostW(d, id))})</small>`).join(' · ')} <small>몰려서 추첨할 때 가중치</small></p>` : ''; };
const BM = { v: 0 }; // 돈 지원 칸에 넣고 있는 금액(이 기기만)
const r2w = (w) => Math.round(w * 100) / 100;
// 금액에 따른 가중치만 보여 준다. 확률(예시 포함)·지망별 미리 보기는 두지 않는다 —
// 라인 지원 단계에서 '누가 내 라인에 왔는지' 짐작할 거리를 없애기 위해(2026-12-10)
const bidPrevHTML = (info, v) => { const w = r2w(laneW(v, info.k)); return v > 0 && w > 1 ? `가중치 <b>${wx(w)}</b>${v > info.avail ? ' <small>· 돈이 모자라요</small>' : ''}` : `<small>${info.min.toLocaleString()} G부터 가중치가 올라가요</small>`; };
function bidPrev(info) { // 다시 그리지 않고 글자만 바꾼다
  const v = Math.max(0, Math.floor(BM.v || 0)), el = document.querySelector('.lp-mw'); if (!el) return;
  el.innerHTML = bidPrevHTML(info, v); el.classList.toggle('bad', v > info.avail);
}
// 낸 돈이 어떻게 되는지(정산 규칙 settleBid·bidFate와 같음) 한눈에(2026-12-10)
const fateHTML = (old) => `<span class="lp-fate"><span class="bk"><i>↩</i><b>돌려받음</b><small>추첨 없이 자리가 정해지면${old ? ' (800 G로)' : ''} · 판이 추첨 없이 닫히면</small></span><span class="us"><i>✓</i><b>쓰임</b><small>추첨에 들어가 뽑히면</small></span><span class="us"><i>✕</i><b>쓰임</b><small>추첨에 들어가 떨어지면</small></span></span>`;
function boostRow(d) {
  const me = BD.me, v = +d.bid?.[me] || 0, done = isDone(d, me);
  const lockTxt = '<small class="lp-lk">🔒 선택 완료해서 잠겼어요 · 바꾸려면 아래 \'다시 고르기\'</small>';
  if (v) return `<div class="lp-lbrow on${done ? ' lock' : ''}">💰 <b>${v.toLocaleString()} G 지원 · 가중치 ${wx(boostW(d, me))}</b><small>몰려서 추첨할 때(1·2·3지망) 가중치로 쓰여요 · 모두에게 보여요</small>${done ? lockTxt : '<button class="btn ghost xs" data-a="bdBetOff">거두기</button>'}${fateHTML()}</div>`;
  if (d.boost?.[me]) { const t = lbtOf(d.boost[me]); return `<div class="lp-lbrow on${done ? ' lock' : ''}">🎲 <b>${t ? lbtName(t) : '추첨 가산권'} 사용 중</b><small>개편 전에 쓴 상승권 · 몰려서 추첨할 때 가중치 ${wx(boostW(d, me))} </small>${done ? lockTxt : '<button class="btn ghost xs" data-a="bdLbOff">거두기</button>'}${fateHTML(true)}</div>`; }
  if (!mkLaneOn()) return '';
  if (done) return '';
  const info = myInfo(me);
  if (!info) return '<div class="lp-lbrow bet none"><span class="lp-tg">💰 <b>돈 지원</b></span><small>지갑을 불러오는 중…</small></div>';
  if (info.lbh && info.lbh !== d.rid) return '<div class="lp-lbrow bet none"><span class="lp-tg">💰 <b>돈 지원</b></span><small>지난 판에 낸 돈을 정리하는 중이에요 · 잠시 뒤 다시 열어 주세요</small></div>';
  const top = Math.min(info.max, Math.max(0, info.avail)), val = Math.min(BM.v || 0, Math.max(top, 0));
  return `<div class="lp-lbrow bet lp-money"><span class="lp-bt"><span class="lp-tg">💰 <b>돈 지원</b></span><small>지망이 몰려 추첨할 때 가중치가 올라가요(1·2·3지망 모두) · 모두에게 보여요 · 선택 완료를 누르면 바꿀 수 없어요</small></span>${fateHTML()}
    <div class="lp-bets">${info.pre.map(([w, g]) => `<button class="btn xs lp-lbt" data-a="bdBidSet" data-v="${g}" ${g > info.avail ? 'disabled title="쓸 수 있는 돈이 모자라요"' : ''}><b>×${w}</b> <small class="mono">${g.toLocaleString()} G</small></button>`).join('')}</div>
    <div class="lp-mrow"><input type="range" id="lp-mr" min="0" max="${top}" step="10" value="${val}" aria-label="지원할 돈" ${top < info.min ? 'disabled' : ''}><label class="lp-mv"><input class="inp mono" id="lp-mv" type="number" min="0" max="${top}" step="10" value="${val || ''}" placeholder="0" inputmode="numeric" aria-label="지원할 돈"><em>G</em></label><button class="btn gold xs" data-a="bdBid" ${top < info.min ? 'disabled' : ''}>지원하기</button></div>
    <span class="lp-mw${val > info.avail ? ' bad' : ''}">${bidPrevHTML(info, val)}</span>
    <small class="lp-betx">쓸 수 있는 돈 <b class="mono">${info.avail.toLocaleString()}</b> G · 시장가 ×${info.k.toFixed(2)}(사람들 총재산 중앙값에 맞춰 움직여요) · 최대 ×${LMON.WMAX} = ${info.max.toLocaleString()} G</small></div>`;
}
document.addEventListener('input', (e) => {
  const id = e.target.id; if (id !== 'lp-mr' && id !== 'lp-mv') return;
  BM.v = Math.max(0, Math.floor(+e.target.value || 0));
  const other = document.getElementById(id === 'lp-mr' ? 'lp-mv' : 'lp-mr'); if (other) other.value = String(BM.v || (id === 'lp-mr' ? '' : 0));
  const info = MKM?.laneInfo(BD.me); if (info) bidPrev(info);
});
act('bdBidSet', (x) => { BM.v = +x.v || 0; ['lp-mr', 'lp-mv'].forEach((i) => { const el = document.getElementById(i); if (el) el.value = String(BM.v); }); const info = MKM?.laneInfo(BD.me); if (info) bidPrev(info); });
const lockMsg = () => toast('선택 완료한 뒤에는 내거나 거둘 수 없어요 · 아래 \'다시 고르기\'를 누르면 바꿀 수 있어요');
act('bdBid', async () => {
  if (hidMsg()) return;
  const d = cur(); if (!d || d.status !== 'open' || BD.lbBusy) return;
  const me = BD.me;
  if (!d.ids.includes(me)) return toast('위쪽 참가자 목록에서 본인 이름을 먼저 눌러 주세요');
  if (isDone(d, me)) return lockMsg();
  if (fixOf(d, me)) return toast('라인을 고정한 사람은 추첨이 없어 낼 필요가 없어요');
  if (d.bid?.[me] || d.boost?.[me]) return toast('이미 지원했어요(거둔 뒤 다시 낼 수 있어요)');
  const info = MKM?.laneInfo(me); if (!info) return toast('지갑을 불러오는 중이에요 · 잠시 뒤 다시 눌러 주세요');
  const v = Math.floor(BM.v || 0);
  if (v < info.min) return toast(`${info.min.toLocaleString()} G 이상 내야 가중치가 올라가요`);
  if (v > info.avail) return toast('쓸 수 있는 돈이 모자라요');
  if (v > info.max) return toast(`최대 ×${LMON.WMAX}(${info.max.toLocaleString()} G)까지만 낼 수 있어요`);
  const w = r2w(laneW(v, info.k));
  if (!confirm(`${v.toLocaleString()} G를 내고 가중치 ${wx(w)}로 지원할까요?\n지망 라인이 몰려 추첨할 때(1·2·3지망) 가중치로 곱해져요.\n추첨에 들어가면 뽑히든 떨어지든 쓰이고, 추첨이 없으면 돌려받아요. 모두에게 💰로 보여요.`)) return;
  const pinOk = await confirmPin(me, '돈 지원은 본인만 할 수 있어요.');
  if (!view() && cur()) openBoard(); // PIN 창이 라인 지원 창을 덮었으므로 다시 연다
  if (!pinOk) return;
  BD.lbBusy = true;
  try {
    let paid = false;
    try { paid = await MKM.laneBet(me, d.rid, v); } catch (e) { return toast(e?.message || '내지 못했어요'); }
    if (!paid) return toast('내지 못했어요');
    let res = null;
    try { res = await S.store.tx('meta', 'board', (r) => (r && r.rid === d.rid && r.status === 'open' && r.ids.includes(me) && !isDone(r, me) && !fixOf(r, me) && !r.bid?.[me] && !r.boost?.[me] ? { ...r, bid: { ...(r.bid || {}), [me]: v }, bidw: { ...(r.bidw || {}), [me]: w }, upd: S.store.serverNow() } : null)); } catch { res = null; }
    if (!res) { await laneBetBack(me, d.rid); return toast('지원하지 못해 돈을 돌려드렸어요'); }
    BM.v = 0; sfx('lock'); toast(`💰 ${v.toLocaleString()} G 지원 · 가중치 ${wx(w)}`); draw();
  } finally { BD.lbBusy = false; }
});
act('bdLbOff', async () => {
  if (hidMsg()) return;
  const d = cur(); if (!d || d.status !== 'open') return;
  const me = BD.me; if (!d.boost?.[me]) return;
  if (isDone(d, me)) return lockMsg();
  let res = null;
  try { res = await S.store.tx('meta', 'board', (r) => { if (!r || r.rid !== d.rid || r.status !== 'open' || !r.boost?.[me] || isDone(r, me)) return null; const boost = { ...r.boost }; delete boost[me]; return { ...r, boost, upd: S.store.serverNow() }; }); } catch { res = null; }
  if (!res) return;
  await lbBack(me, d.rid, true); XT[me] = null; toast('상승권을 거두고 800 G로 돌려받았어요'); draw();
});
act('bdBetOff', async () => {
  if (hidMsg()) return;
  const d = cur(); if (!d || d.status !== 'open') return;
  const me = BD.me; if (!d.bid?.[me]) return;
  if (isDone(d, me)) return lockMsg();
  let res = null;
  try { res = await S.store.tx('meta', 'board', (r) => { if (!r || r.rid !== d.rid || r.status !== 'open' || !r.bid?.[me] || isDone(r, me)) return null; const bid = { ...r.bid }, bidw = { ...(r.bidw || {}) }; delete bid[me]; delete bidw[me]; return { ...r, bid, bidw, upd: S.store.serverNow() }; }); } catch { res = null; }
  if (!res) return;
  await laneBetBack(me, d.rid); XT[me] = null; toast('낸 돈을 거두고 돌려받았어요'); draw();
});
const laneGive = (pid, src) => (src === 'x' ? xevGive(pid, 'lane', 1, 'refund') : S.store.tx('wallet', pid, (w) => (w ? { ...w, inv: { ...w.inv, lane: (+w.inv?.lane || 0) + 1 } } : null)));

// ---------- 1지망 추첨 보정 ----------
// meta/luck.miss[선수] = 1지망 추첨에서 떨어진 횟수(최대 3). 떨어질 때마다 1지망 추첨 가중치 +50%(1 → 1.5 → 2 → 2.5배),
// 1지망에 뽑히면(추첨 당첨이든 경쟁 없이 바로 들어가든) 0으로 초기화. 2·3지망 추첨과 빈 자리 배치는 모두 같은 확률.
export const LUCK_STEP = 0.5, LUCK_MAX = 3;
const luckDoc = () => S.store?.data?.meta?.luck || {};
export const missOf = (id, L = luckDoc()) => Math.max(0, Math.min(LUCK_MAX, Math.floor(+L.miss?.[id] || 0)));
export const weightOf = (n) => 1 + LUCK_STEP * Math.max(0, Math.min(LUCK_MAX, n));
const xw = (w) => `×${+w.toFixed(1)}`;
// 가중치 순차 추첨(뽑힌 사람은 빠지고 남은 사람끼리 다시 가중치 비율로)에서 k명 안에 들 확률을 정확히 계산한다(후보 20명까지).
export function inclusion(ws, k) {
  const n = ws.length;
  if (k >= n) return ws.map(() => 1);
  if (k <= 0) return ws.map(() => 0);
  const memo = new Map();
  const rec = (mask, r) => {
    if (r === 0 || !mask) return null;
    const key = mask * 32 + r; if (memo.has(key)) return memo.get(key);
    let tot = 0; for (let i = 0; i < n; i++) if (mask >> i & 1) tot += ws[i];
    const out = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      if (!(mask >> i & 1)) continue;
      const p = ws[i] / tot; out[i] += p;
      const sub = rec(mask & ~(1 << i), r - 1);
      if (sub) for (let j = 0; j < n; j++) out[j] += p * sub[j];
    }
    memo.set(key, out); return out;
  };
  return rec((1 << n) - 1, k);
}
// 실제 추첨: 남은 후보 가중치 합 안에서 무작위 지점을 골라 한 명씩 뽑는다(암호학적 난수)
export function weightedPick(ids, ws, k, R) {
  const pool = ids.map((id, i) => ({ id, w: ws[i] })), got = [];
  while (got.length < k && pool.length) {
    const tot = pool.reduce((a, x) => a + x.w, 0);
    let t = (R ? R() : crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * tot, i = 0;
    for (; i < pool.length - 1; i++) { t -= pool[i].w; if (t < 0) break; }
    got.push(pool.splice(i, 1)[0].id);
  }
  return got;
}
// 지원 중인 판에서 이 선수가 1지망에 들어갈 확률(1지망 라운드는 라인끼리 서로 영향이 없어서 정확히 계산된다)
function firstChance(d, id) {
  const l = prefs(d, id)[0]; if (!LANES.includes(l) || fixOf(d, id)) return null;
  const c = d.ids.filter((x) => !fixOf(d, x) && prefs(d, x)[0] === l), free = Math.max(0, 2 - fixN(d, l));
  const L = luckDoc(), ws = c.map((x) => weightOf(missOf(x, L)));
  return { lane: l, n: c.length, free, p: inclusion(ws, free)[c.indexOf(id)] };
}
const pctTxt = (p) => (p >= 0.9995 ? '100%' : p <= 0.0005 ? '0%' : `${(p * 100).toFixed(p < 0.1 ? 1 : 0)}%`);
const allDone = (d) => d.ids.length > 0 && d.ids.every((id) => isDone(d, id));

// ---------- 효과음(파일 없이 Web Audio로, 부드러운 전자음만) ----------
let AC = null;
const ac = () => { try { AC ||= new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; } catch { return null; } };
document.addEventListener('pointerdown', () => { if (AC?.state === 'suspended') AC.resume(); }, { passive: true });
// 효과음 켜고 끄기: 라인 지원·추첨 창 머리에 글자로 상태를 보여 준다(2026-12-10)
function sndBtn() { return `<button class="btn ghost xs lp-snd${BD.muted ? ' off' : ''}" data-a="bdMute" aria-pressed="${BD.muted ? 'false' : 'true'}" title="효과음 ${BD.muted ? '켜기' : '끄기'}">${ic(BD.muted ? 'mute' : 'sound')}<span>${BD.muted ? '소리 꺼짐' : '소리 켜짐'}</span></button>`; }
function sfx(kind) {
  if (BD.muted) return;
  const a = ac(); if (!a) return;
  const t0 = a.currentTime;
  const tone = (f, at, dur, vol, type = 'sine') => {
    const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0 + at);
    g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
    o.connect(g).connect(a.destination); o.start(t0 + at); o.stop(t0 + at + dur + 0.05);
  };
  if (kind === 'tick') tone(1320, 0, 0.06, 0.05, 'triangle');
  else if (kind === 'pick') tone(880, 0, 0.12, 0.08, 'triangle');
  else if (kind === 'lock') { tone(660, 0, 0.18, 0.08); tone(990, 0.08, 0.22, 0.07); }
  else if (kind === 'win') { tone(784, 0, 0.25, 0.1); tone(1046, 0.1, 0.3, 0.09); tone(1568, 0.2, 0.45, 0.06, 'triangle'); }
  else if (kind === 'beat') { tone(70, 0, 0.16, 0.22); tone(60, 0.2, 0.2, 0.16); } // 심장 소리(접전 마지막 0.5초)
  else if (kind === 'lever') { tone(140, 0, 0.12, 0.2, 'square'); tone(90, 0.1, 0.2, 0.18); [300, 420, 560].forEach((f, i) => tone(f, 0.18 + i * 0.05, 0.08, 0.05, 'triangle')); } // 레버 '철컥' + 릴 출발
  else if (kind === 'tickme') { tone(1760, 0, 0.08, 0.08, 'triangle'); tone(2349, 0.03, 0.08, 0.05, 'triangle'); } // 내 칸이 지날 때 더 높은 소리
  else if (kind === 'jackpot') { [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, 0.06 + i * 0.07, 0.3, 0.07, 'square')); tone(1568, 0.5, 0.6, 0.06, 'triangle'); } // 확정 팡파르
  else if (kind === 'stamp') { tone(95, 0, 0.18, 0.28); tone(190, 0, 0.06, 0.12, 'square'); } // 낙관 '탁'
  else if (kind === 'start') { [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.35, 0.07, 'triangle')); }
}

// ---------- 지원 화면 ----------
// 라인 카드(2026-11-25): 각 라인에 몇 명이 지원했는지(1·2·3지망 인원·몰림 상태·막대)는 보여 주지 않는다(눈치 보지 않고 원하는 라인을 고르게).
// 라인 고정 인원만 모두에게 보인다(몰래 고정한 사람이 없게). 대신 카드에 내 그 라인 기록(판수·승률·라인 점수)과 최근 배정 기록을 보여 준다(나에게만)
function card(d, o) {
  const fx = o === 'any' ? 0 : fixN(d, o), full = o !== 'any' && 2 - fx <= 0;
  const myRank = BD.me && !hidOf(d) ? myPrefs(d).indexOf(o) : -1;
  const state = full ? '<span class="lp-st fix">고정으로 마감</span>' : '';
  return `<button class="lp-card ${myRank >= 0 ? 'mine' : ''} ${o === 'any' ? 'any' : ''} ${full ? 'full' : ''}" data-a="bdPick" data-o="${o}" style="--lc:${COLOR[o]}" ${d.status !== 'open' || (BD.me && (isDone(d, BD.me) || hidOf(d))) ? 'disabled' : ''}>
    <span class="lp-ch"><i class="lp-ico">${icon(o)}</i><b>${NAME[o]}</b>${myRank >= 0 ? `<em class="r${myRank + 1}">${RANK[myRank]}</em>` : ''}</span>
    <span class="lp-meta">${o === 'any' ? '빈 자리에 배치' : '모집 2명'}${o === 'any' ? '' : `<span class="lp-fx${fx ? ' on' : ''}" title="이 라인을 고정한 사람 수(모두에게 보여요)">${ic('lock', 'ie')}고정 ${fx}/2</span>`}${state}</span>
    ${myLane(o)}<i class="lp-big" aria-hidden="true">${icon(o)}</i>
  </button>`;
}
// 내 라인 기록(카드 안, 나에게만): 전체 판수·승률·라인 점수 + 최근 10판 중 이 라인 횟수·마지막으로 간 날. '상관없음' 카드는 최근 5판 라인 순서
const REC = { st: null, me: '', v: null };
function myRec() {
  if (REC.st === S.st && REC.me === BD.me) return REC.v;
  const me = BD.me, out = [];
  if (me && S.st?.matches) for (let i = S.st.matches.length - 1; i >= 0 && out.length < 10; i--) { const m = S.st.matches[i], b = m.blue.indexOf(me), r = m.red.indexOf(me); if (b >= 0 || r >= 0) out.push({ lane: LANES[b >= 0 ? b : r], at: m.at, win: m.winner === (b >= 0 ? 'blue' : 'red') }); }
  REC.st = S.st; REC.me = me; REC.v = out; return out;
}
const ago = (t) => { const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? '오늘' : d === 1 ? '어제' : `${d}일 전`; };
function myLane(o) {
  const s = BD.me && S.st?.P?.[BD.me];
  if (!s) return '<span class="lp-mine dim">이름을 고르면 내 라인 기록이 보여요</span>';
  const rec = myRec();
  if (o === 'any') return `<span class="lp-mine"><small>내 최근 ${Math.min(5, rec.length)}판 라인</small><span class="lp-seq">${rec.slice(0, 5).map((x) => `<i class="${x.win ? 'w' : 'l'}" style="--lc:${COLOR[x.lane]}" title="${NAME[x.lane]} ${x.win ? '승' : '패'}">${icon(x.lane)}</i>`).join('') || '<em>기록 없음</em>'}</span></span>`;
  const v = s.lanes[o] || { g: 0, w: 0 }, sc = +s.p.scores?.[o] || 0, n = rec.filter((x) => x.lane === o).length, last = rec.find((x) => x.lane === o);
  return `<span class="lp-mine"><span class="lp-rec"><b class="mono">${v.g ? Math.round((v.w / v.g) * 100) + '%' : '—'}</b><small>${v.g ? `${v.g}판 ${v.w}승` : '아직 안 가 봄'}</small><span class="lp-sc" title="라인 점수">${sc}점</span></span><small class="lp-rct">최근 10판 중 <b>${n}</b>번${last ? ` · ${ago(last.at)}` : ''}</small></span>`;
}
// 내 지망별 가중치(나에게만): 확률(%)은 보여 주지 않는다 — 확률은 다른 사람의 지망에 따라 바뀌어서
// 숫자가 떨어지는 것으로 '누가 내 라인에 왔는지' 짐작할 수 있기 때문(2026-12-10, 누가 어디 지원했는지는 추첨 창에서만).
// 가중치는 내 것(1지망 보정·돈 지원)만으로 정해져 다른 사람의 지원과 상관없다. 1지망 보정은 1지망 추첨에만, 돈 지원은 모든 지망에
function chanceHTML(d, id) {
  const mine = myPrefs(d);
  if (!mine.length) return '<span class="lp-chance lp-pct"><small>라인을 고르면 지망별 내 추첨 가중치가 보여요</small></span>';
  const wl = weightOf(missOf(id, luckDoc())), wb = boostW(d, id);
  return `<span class="lp-chance lp-pct">${mine.map((l, r) => (l === 'any' ? `<span class="lp-pc any"><small>${RANK[r]}</small><b>상관없음</b><em>빈 자리</em></span>` : `<span class="lp-pc" style="--lc:${COLOR[l]}"><small>${RANK[r]}</small>${icon(l)}<b class="mono">${xw(r2w((r === 0 ? wl : 1) * wb))}</b></span>`)).join('')}<small>몰려서 추첨할 때 내 가중치(기본 ×1) · 1지망 보정 ${xw(wl)} · 돈 지원 ${xw(wb)} · 누가 어느 라인에 지원했는지는 추첨 창에서 공개돼요</small></span>`;
}
// 보정 현황(모두에게 보인다): 누가 어느 라인을 골랐는지는 없고 떨어진 횟수와 가중치만
function luckTable() {
  const L = luckDoc(), rows = Object.keys(L.miss || {}).filter((id) => missOf(id, L) && S.st.P[id]).sort((a, b) => missOf(b, L) - missOf(a, L) || nm(a).localeCompare(nm(b), 'ko'));
  return `<details class="lp-luckt"><summary>${ic('target')}<b>1지망 보정 현황</b><small>${rows.length ? `${rows.length}명 보정 중` : '보정 중인 사람 없음'}</small></summary>
    <p class="hint">1지망 추첨에서 떨어질 때마다 다음 1지망 추첨 가중치가 +50%씩 올라가요(최대 3번 · ×2.5). 1지망에 들어가면 0으로 돌아가요. 2·3지망 추첨과 빈 자리 배치는 모두 같은 확률이에요.</p>
    ${rows.length ? `<div class="lp-lrows">${rows.map((id) => `<span class="lp-lr"><b>${esc(nm(id))}</b><small>${missOf(id, L)}번 떨어짐</small><em class="mono">${xw(weightOf(missOf(id, L)))}</em></span>`).join('')}</div>` : ''}</details>`;
}
// 우선 고정권: 가진 게 있으면 쓰기 버튼(장 수). 상점은 없어졌고(코인 개편) 가진 것·크리스마스 보관함 것만 쓸 수 있다
function tixBtn() {
  const n = laneTix(BD.me);
  return n > 0 ? `<button class="btn xs lp-xpri" data-a="bdPri" title="그 라인에 이미 2명이 고정했어도 추첨 없이 들어가요(1장 소모, 되돌릴 수 없음)">📌 우선 고정권 <b>${n}장</b> · 쓰기</button>` : '';
}
function openHTML(d) {
  const doneN = d.ids.filter((id) => isDone(d, id)).length, isMe = d.ids.includes(BD.me), hid = hidOf(d), mine = isMe && !hid ? myPrefs(d) : [], meDone = isMe && isDone(d, BD.me), own = isOwner(d);
  const myFix = isMe && !hid ? fixOf(d, BD.me) : '';
  const mem = (id) => {
    const p = prefs(d, id)[0], me = id === BD.me, ok = isDone(d, id);
    const st = ok ? 'done' : p ? 'ok' : '';
    return `<button class="lp-mem ${me ? 'me' : ''} ${st}" data-a="bdMe" data-id="${id}" style="--lc:${ok ? '#4fd08b' : p ? '#d9a441' : '#5a6a84'}" title="${ok ? '선택 완료' : p ? '고르는 중 (아직 완료 안 누름)' : '아직 안 고름'}">${ok ? '<i>✓</i>' : p ? `<i>${me && !hid ? icon(p) : '…'}</i>` : '<i class="dot"></i>'}${esc(nm(id))}${boostOf(d, id) ? `<b class="lp-lb" title="${+d.bid?.[id] ? `${(+d.bid[id]).toLocaleString()} G 걸음` : '라인 추첨 가산권'} (가중치 ${wx(boostW(d, id))})">🎲</b>` : ''}${missOf(id) ? `<b class="lp-luck" title="1지망 추첨에서 ${missOf(id)}번 연속 떨어져 1지망 당첨 가중치 ${xw(weightOf(missOf(id)))}">${xw(weightOf(missOf(id)))}</b>` : ''}</button>`;
  };
  const myBtn = !isMe ? '<span class="lp-wait">본인 이름을 먼저 눌러 주세요</span>'
    : hid ? (fixOf(d, BD.me) ? '<span class="lp-wait">라인 고정한 사람이라 대신 바꿀 수 없어요</span>' : `<button class="btn ghost" data-a="bdReset">${ic('edit')}새로 고르기</button>`)
    : myFix ? `<button class="btn ghost" data-a="bdUnfix">${ic('unlock')}고정 해제</button>`
    : meDone ? `<button class="btn ghost" data-a="bdUndo">${ic('edit')}다시 고르기</button>`
    : `<button class="btn pri lp-done" data-a="bdDone" ${mine.length ? '' : 'disabled title="라인을 하나 이상 고르세요 (상관없음도 가능)"'}>✓ 선택 완료</button>`;
  const waiting = d.ids.filter((id) => !isDone(d, id));
  const ownBtns = own ? `<div class="lp-own">${waiting.length ? `<button class="btn ghost xs" data-a="bdNudge" title="공용 채팅에 남은 사람 이름을 올려 알려요">${ic('bell')}남은 ${waiting.length}명 부르기</button>` : ''}<button class="btn ghost xs" data-a="bdEditOpen">${ic('users')}참가자 편집</button><button class="btn ghost xs" data-a="bdShut">취소하기</button><button class="btn ghost xs" data-a="bdGo" ${d.ids.some((id) => prefs(d, id).length) ? '' : 'disabled'}>${ic('dice')}강제 마감</button></div>` : '';
  return `<div class="lp-h"><div><small><i class="live"></i>LIVE · 모두 같은 화면</small><h2>${ic('users')}라인 지원</h2></div><span class="grow"></span>
      ${sndBtn()}<button class="btn ghost xs" data-a="bdHide" title="닫기 (라인 지원은 계속 열려 있음)">${ic('x')}</button></div>
    <ol class="lp-steps"><li class="${isMe ? 'done' : 'on'}">내 이름 선택</li><li class="${isMe ? (mine.length ? 'done' : 'on') : ''}">라인 1~3지망 선택</li><li class="${meDone ? 'done' : isMe && mine.length ? 'on' : ''}">선택 완료 누르기</li><li>모두 완료 → 자동 추첨</li></ol>
    ${isMe && !hid && !myFix && !meDone && d.bumped?.[BD.me] ? `<p class="lp-bump">📌 ${NAME[d.bumped[BD.me]] || ''} 고정이 <b>우선 고정권</b>에 밀려 풀렸어요. 다시 골라 주세요</p>` : ''}
    ${hid ? `<div class="lp-my locked lp-hid"><b>${esc(nm(BD.me))}</b><span class="lp-rk on" style="--lc:#5a6a84"><small>🔒</small>가려짐</span><small class="mut">다른 기기에서 고른 ${fixOf(d, BD.me) ? '라인 고정은' : '지망은'} 보이지 않아요(누가 어느 라인에 갔는지 모르게) · ${fixOf(d, BD.me) ? '고정한 사람은 대신 바꿀 수 없어요' : "대신 고르려면 아래 '새로 고르기' — 그 사람이 고른 지망은 지워져요"}</small></div>` : ''}
    ${isMe && myFix ? `<div class="lp-my locked"><b>${esc(nm(BD.me))}</b><span class="lp-rk on" style="--lc:${COLOR[myFix]}"><small>${ic('lock', 'ie')}${priOf(d, BD.me) ? '우선 고정' : '고정'}</small>${icon(myFix)}${NAME[myFix]}</span><small class="mut">이 라인으로 고정돼 추첨 없이 배치돼요 · 다른 사람에게는 '고정 1'처럼 숫자만 보여요</small></div>` : ''}
    ${isMe && !hid && !myFix && !meDone ? `<div class="lp-fixrow">${BD.fixing ? `<span class="lp-fxq">${ic('lock', 'ie')}고정할 라인</span>${LANES.map((l) => `<button class="btn xs lp-fxb" data-a="bdFix" data-o="${l}" style="--lc:${COLOR[l]}" ${fixN(d, l) >= 2 ? 'disabled title="이미 2명이 고정했어요"' : ''}>${icon(l)}${NAME[l]}</button>`).join('')}<button class="btn ghost xs" data-a="bdFixOpen">취소</button>` : BD.prifix ? `<span class="lp-fxq xpri">📌 우선 고정할 라인</span>${LANES.map((l) => `<button class="btn xs lp-fxb" data-a="bdPriGo" data-o="${l}" style="--lc:${COLOR[l]}" ${priN(d, l) >= 2 ? 'disabled title="이미 2명이 우선 고정했어요"' : ''}>${icon(l)}${NAME[l]}</button>`).join('')}<button class="btn ghost xs" data-a="bdPri">취소</button>` : '<button class="btn ghost xs lp-fxopen" data-a="bdFixOpen" title="오늘 이 라인으로 가기로 정해졌으면 고정하세요">' + ic('lock') + '라인 고정</button>' + tixBtn()}</div>` : ''}
    ${isMe && !hid && !myFix ? `<div class="lp-my ${meDone ? 'locked sealed' : ''}"><b>${esc(nm(BD.me))}</b>의 지망${[0, 1, 2].map((r) => `<span class="lp-rk ${mine[r] ? 'on' : ''}" style="--lc:${mine[r] ? COLOR[mine[r]] : '#3a4a64'}"><small>${RANK[r]}</small>${mine[r] ? `${icon(mine[r])}${NAME[mine[r]]}` : '—'}</span>`).join('')}<small class="mut">${meDone ? '완료했어요 · 바꾸려면 아래 \'다시 고르기\'' : '카드를 누른 순서대로 1·2·3지망 · 다시 누르면 빠져요'}</small>${chanceHTML(d, BD.me)}</div>` : ''}
    ${isMe && !hid && !myFix ? boostRow(d) : ''}${boostList(d)}
    ${isMe && !BD.roster ? `<div class="lp-sec lp-mini"><span>${ic('user')}<b>${esc(nm(BD.me))}</b>(으)로 지원 중</span><button class="btn ghost xs" data-a="bdRoster">참가자 현황 · 대리 지원</button></div>`
      : `<div class="lp-sec"><div class="lp-sh"><b>참가자</b><small>${isMe ? `<b>${esc(nm(BD.me))}</b>(으)로 지원 중 · 다른 이름을 누르면 대리 지원` : '본인 이름을 눌러 주세요'}</small></div>
      <div class="lp-roster">${d.ids.map(mem).join('')}</div></div>`}
    ${own && BD.edit ? `<div class="lp-sec lp-edit"><div class="lp-sh"><b>참가자 편집</b><small>누르면 추가 ↔ 제외 · 빠진 사람의 지망은 지워져요 · ${d.ids.length}명</small><span class="grow"></span><button class="btn ghost xs" data-a="bdEditOpen">닫기</button></div>
      <div class="lp-roster">${S.st.list.map((s) => `<button class="lp-mem ${d.ids.includes(s.id) ? 'done' : ''}" data-a="bdEdit" data-id="${s.id}" style="--lc:${d.ids.includes(s.id) ? '#4fd08b' : '#5a6a84'}">${d.ids.includes(s.id) ? '<i>✓</i>' : '<i class="dot"></i>'}${gname(s.id, s.name)}</button>`).join('')}${d.ids.filter((id) => !S.st.P[id]).map((id) => `<button class="lp-mem done gone" data-a="bdEdit" data-id="${esc(id)}" style="--lc:#ff8a8a" title="명단에서 지운 선수 — 눌러서 빼기"><i>✕</i>${esc(nm(id))}</button>`).join('')}</div></div>` : ''}
    <div class="lp-grid">${OPTS.map((o) => card(d, o)).join('')}</div>
    ${luckTable()}
    <div class="lp-foot"><div class="lp-count"><b class="mono">${doneN}</b> / <span class="mono">${d.ids.length}</span> 완료<span class="lp-prog"><i style="width:${d.ids.length ? (doneN / d.ids.length) * 100 : 0}%"></i></span><small class="lp-ttl">모두 완료하면 자동으로 추첨이 시작돼요${d.by ? ` · 연 사람 ${esc(d.by)}` : ''}</small></div>
      <div class="lp-act">${myBtn}${ownBtns}</div></div>`;
}
function finalHTML(d) {
  const rk = d.rankOf || {};
  const drawn = new Set((d.steps || []).filter((s) => s.kind === 'roll' && !s.fill).flatMap((s) => s.pick));
  const tag = (id) => (fixOf(d, id) && d.result?.[fixOf(d, id)]?.includes(id) ? '<em class="fx">' + ic('lock', 'ie') + '고정</em>' : rk[id] ? `<em class="r${rk[id]}">${RANK[rk[id] - 1]}${drawn.has(id) ? '·추첨' : ''}</em>` : '<em>배치</em>');
  const cell = (id, side, i) => (id ? `<span class="lf-n ${side}" style="--i:${i}">${esc(nm(id))}${tag(id)}</span>` : '<span class="lf-n empty">빈 자리</span>');
  return `<div class="lp-h"><div><small>RESULT</small><h2>${ic('today')}최종 라인업</h2></div><span class="grow"></span><button class="btn ghost xs" data-a="bdClose" title="닫기">${ic('x')}</button></div>
    <div class="lf"><span></span><b class="blue">BLUE</b><b class="red">RED</b>
      ${LANES.map((l, i) => `<span class="lf-l" style="--lc:${COLOR[l]}">${LANE_ICON[l]}${LANE_NAME[l]}</span>${cell(d.result?.[l]?.[0], 'blue', i * 2)}${cell(d.result?.[l]?.[1], 'red', i * 2 + 1)}`).join('')}</div>
    ${d.left?.length ? `<p class="mut center">대기: ${d.left.map((x) => esc(nm(x))).join(', ')}</p>` : ''}
    ${betResult(d)}
    ${(() => { const { win, lose } = luckDelta(d.steps), reset = win.filter((id) => (luckDoc().rid === d.rid ? (luckDoc().last || []).some((c) => c.id === id && c.to === 0) : missOf(id) > 0)); return lose.length || reset.length ? `<p class="lf-luck center">${ic('target')}1지망 보정 · ${lose.length ? `다음 1지망 확률 증가: ${lose.map((x) => { const L = luckDoc(), applied = L.rid === d.rid, c = applied ? (L.last || []).find((y) => y.id === x) : null, max = applied ? c && c.from >= LUCK_MAX : missOf(x) >= LUCK_MAX; return esc(nm(x)) + (max ? '(최대 유지)' : ''); }).join(', ')}` : ''}${lose.length && reset.length ? ' · ' : ''}${reset.length ? `초기화: ${reset.map((x) => esc(nm(x))).join(', ')}` : ''}</p>` : ''; })()}
    <p class="hint center"><em class="lf-tag">N지망</em> 몇 지망으로 들어갔는지 (·추첨: 몰려서 뽑힘) · <em class="lf-tag">배치</em> 상관없음·지망 실패·미지원으로 빈 자리에 들어감 · <em class="lf-tag">${ic('lock', 'ie')}고정</em> 라인 고정으로 추첨 없이 배치 · 진영·자리 교체는 라인업에서 끌어다 놓으면 됩니다</p>
    ${d.ai ? `<p class="lf-ai center">${ic('bolt')}AI 추천 배치 · 점수 <b class="blue">${(+d.ai.bs).toFixed(1)}</b> : <b class="red">${(+d.ai.rs).toFixed(1)}</b> (차이 ${(+d.ai.diff).toFixed(1)})</p>` : ''}
    <div class="lp-foot center">${isOwner(d) ? '' : '<span class="mut sm">AI 추천은 연 사람만 쓸 수 있어요</span>'}${isOwner(d) ? `<button class="btn gold" data-a="bdAi" ${LANES.every((l) => d.result?.[l]?.[0] && d.result?.[l]?.[1]) ? '' : 'disabled title="빈 자리가 있으면 쓸 수 없어요"'}>${ic('bolt')}AI 추천</button>` : ''}<button class="btn pri" data-a="bdLineup">${ic('today')}라인업 확인</button><button class="btn ghost" data-a="bdClose">닫기</button></div>`;
}
// 다시 그리기: 바뀐 게 없으면 화면을 건드리지 않고, 누르고 있는 동안(손가락·마우스가 눌린 사이)에는 미뤘다가 뗀 뒤에 그린다
// (여럿이 동시에 고를 때 누르는 사이에 카드가 새로 그려지면 클릭이 사라져 한 번에 안 눌리던 문제)
function draw() {
  const el = view(), d = cur();
  if (!el || !d || BD.playing === d.rid) return;
  if (BD.hold) { BD.later = true; return; }
  const html = d.status === 'done' ? finalHTML(d) : openHTML(d);
  if (html === BD.html && el.firstElementChild) { BD.prev = { ...(d.picks || {}) }; return; }
  el.classList.remove('drawing');
  if (BD.html && el.firstElementChild) morph(el, html); else el.innerHTML = html;
  BD.html = html;
  BD.prev = { ...(d.picks || {}) };
  const info = el.querySelector('.lp-mw') && MKM?.laneInfo(BD.me); if (info) bidPrev(info);
}
// 바뀐 부분만 바꾸기: 새 화면을 메모리에서 만든 뒤 칸(최대 3단계 안쪽)마다 비교해 달라진 칸만 갈아 끼운다.
// 누가 지원할 때마다 창 전체를 다시 그리면 느린 휴대폰에서 한 번에 수십 ms씩 멈춰서, 여럿이 동시에 고를 때 끊겨 보였다
const keep = (n) => n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim());
const attrs = (e) => [...e.attributes].map((a) => a.name + '=' + a.value).join('\u0001');
function morphKids(a, b, depth) {
  const x = [...a.childNodes].filter(keep), y = [...b.childNodes].filter(keep);
  if (x.length !== y.length) { a.replaceChildren(...b.childNodes); return; }
  y.forEach((n, i) => {
    const o = x[i];
    if (n.nodeType === 3 || o.nodeType === 3) { if (n.nodeType !== o.nodeType || n.textContent !== o.textContent) o.replaceWith(n); return; }
    if (o.outerHTML === n.outerHTML) return;
    if (depth > 0 && o.tagName === n.tagName && attrs(o) === attrs(n)) morphKids(o, n, depth - 1); else o.replaceWith(n);
  });
}
function morph(el, html) { const t = document.createElement('template'); t.innerHTML = html; morphKids(el, t.content, 3); }
// 라인 지원 창이 떠 있는 동안 뒤 화면의 움직임(시즌 눈·장식·카드 효과)을 멈춰 고르는 동안 끊기지 않게(body.bd-open, 창을 닫으면 다시 움직임)
{ const mEl = document.getElementById('modal'); if (mEl) new MutationObserver(() => document.body.classList.toggle('bd-open', mEl.classList.contains('on') && !!mEl.querySelector('.lp-sheet'))).observe(mEl, { attributes: true, attributeFilter: ['class'] }); }
for (const [ev, on] of [['pointerdown', 1], ['pointerup', 0], ['pointercancel', 0]]) document.addEventListener(ev, (e) => {
  if (on) { if (e.target.closest?.('#modal.on .lp')) BD.hold = true; return; }
  if (!BD.hold) return;
  BD.hold = false; if (BD.later) { BD.later = false; setTimeout(draw, 0); } // 클릭이 먼저 처리되게 한 박자 뒤
}, true);
function openBoard() {
  const d = cur(); if (!d) return;
  modal('<div class="lp"></div>', 'lp-sheet'); BD.html = '';
  BD.prev = { ...(d.picks || {}) };
  if (d.status === 'play') play(d); else draw();
}

// ---------- 열기·지원 ----------
// 처음 창을 열 때만(비어 있으면) 오늘 내전 모집 참가자(2명 이상) → 배치된 선수 → 최근 내전 참가자 순서로 채운다. 창 안에서 모두 해제하면 빈 채로 둔다
function setup(fresh) {
  const st = S.st, last = st.matches[st.matches.length - 1], rc = recruitIds();
  if (fresh && !BD.sel.length) { const p = placedIds(); BD.sel = rc.length >= 2 ? [...rc] : p.length >= 2 ? p : last ? [...last.blue, ...last.red] : []; }
  const list = [...st.list].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const html = `${mh(`${ic('users')}라인 지원 열기`)}
    <p class="mut">오늘 내전에 참가할 사람을 고르세요. 라인 지원을 열면 <b class="good">접속한 모든 사람의 화면에 함께 뜹니다.</b> 각자 원하는 라인을 고르고 <b>선택 완료</b>를 누르면, 모두 완료한 순간 자동으로 추첨해서 라인업에 넣습니다.</p>
    <div class="ph"><b>참가자</b><span class="tag ${BD.sel.length === 10 ? 'ok' : ''}">${BD.sel.length}명</span><span class="grow"></span>${rc.length ? `<button class="btn xs" data-a="bdRecruit">모집 참가자 ${rc.length}명</button>` : ''}${last ? '<button class="btn xs" data-a="bdRecent">최근 내전 참가자</button>' : ''}<button class="btn xs ghost" data-a="bdNone">해제</button></div>
    <div class="chipsel lp-pick lp-pick5">${(() => {
      // 주라인별로 묶고(탑·정글·미드·원딜·서폿·주라인 없음), 칸 안에서는 최근 3주 안에 뛴 사람 먼저 · 그 외는 흐리게
      const ago3 = Date.now() - 21 * 864e5, rec = new Set();
      for (let i = st.matches.length - 1; i >= 0 && st.matches[i].at >= ago3; i--) for (const id of [...st.matches[i].blue, ...st.matches[i].red]) if (id) rec.add(id);
      const chip = (s) => `<button class="${BD.sel.includes(s.id) ? 'on' : ''}${rec.has(s.id) ? '' : ' old'}" data-a="bdSel" data-id="${s.id}" style="--lc:${COLOR[s.mainLane] || '#5a6a84'}" ${rec.has(s.id) ? '' : 'title="최근 3주 안에 뛴 기록 없음"'}>${esc(s.name)}</button>`;
      const groups = [...LANES, ''].map((l) => ({ l, ps: list.filter((s) => (LANES.includes(s.mainLane) ? s.mainLane : '') === l).sort((a, b) => rec.has(b.id) - rec.has(a.id) || a.name.localeCompare(b.name, 'ko')) })).filter((g) => g.ps.length);
      return groups.map((g) => `<section class="lp-pg" style="--lc:${COLOR[g.l] || '#5a6a84'}"><h6 class="lp-gh">${g.l ? `<i class="cs-l">${LANE_ICON[g.l]}</i>${LANE_NAME[g.l]}` : '주라인 없음'}<small>${g.ps.filter((s) => BD.sel.includes(s.id)).length}/${g.ps.length}</small></h6><div class="lp-pgl">${g.ps.map(chip).join('')}</div></section>`).join('');
    })()}</div>
    <p class="hint lp-pickh">주라인별로 묶었어요 · 칸마다 최근 3주 안에 뛴 사람이 먼저, 그 외는 흐리게</p>
    <button class="btn pri block big" data-a="bdOpen" ${BD.sel.length >= 2 ? '' : 'disabled'}>${BD.sel.length >= 2 ? `${BD.sel.length}명으로 라인 지원 열기` : '참가자를 2명 이상 고르세요'}</button>`;
  const open = document.querySelector('#modal.on .sheet.lp-setup');
  if (open) { const y = open.querySelector('.chipsel')?.scrollTop || 0; open.innerHTML = html; open.querySelector('.chipsel').scrollTop = y; } else modal(html, 'tall lp-setup');
}
act('tBoard', () => (live(cur()) ? openBoard() : setup(true)));
act('bdSel', (x) => { BD.sel = BD.sel.includes(x.id) ? BD.sel.filter((i) => i !== x.id) : [...BD.sel, x.id]; setup(); });
act('bdRecent', () => { const l = S.st.matches[S.st.matches.length - 1]; if (l) BD.sel = [...l.blue, ...l.red]; setup(); });
act('bdNone', () => { BD.sel = []; setup(); });
act('bdRecruit', () => { const rc = recruitIds(); if (rc.length) BD.sel = [...rc]; setup(); });
act('bdOpen', async () => {
  if (BD.sel.length < 2) return;
  await S.store.syncServerClock?.();
  const d = { rid: Date.now().toString(36) + rnd(1e6).toString(36), status: 'open', at: S.store.serverNow(), ids: [...BD.sel], picks: {}, by: nick() || '익명', owner: cid };
  BD.prev = {};
  bseen = d.rid + d.status; // 내 화면은 직접 연다(내 쓰기가 돌아와도 다시 열지 않게)
  try { await S.store.put('meta', 'board', d); } catch (e) { return toast('게시 실패: ' + (e.code || e.message)); }
  sysChat(`라인 지원이 열렸습니다 · 참가자 ${d.ids.length}명`);
  notify('board', d.rid); // 디스코드 알림
  sfx('start'); openBoard();
});
act('bdMe', (x) => {
  // 이미 다른 기기에서 이 이름으로 고르고 있으면 한 번 확인(실수로 남의 지망을 덮어쓰지 않게). 대리 지원은 확인 후 그대로 가능
  const d = cur(), other = d?.who?.[x.id];
  if (x.id !== BD.me && other && other !== cid && !confirm(`${nm(x.id)} 님은 다른 기기에서 이미 지원 중이에요.\n이 이름으로 대리 지원할까요? (그 사람이 고른 지망은 보이지 않고, 새로 고르면 지워져요)`)) return;
  BD.me = x.id; BD.roster = false; BD.fixing = false; BD.prifix = false; localStorage.setItem('naejeon:bdme:' + S.key, x.id); draw(); });
act('bdRoster', () => { BD.roster = true; draw(); });
act('bdReset', async () => { // 대리 지원: 가려진 남의 지망을 지우고 이 기기에서 새로 고르기(고정한 사람은 안 됨)
  const d = cur(); if (!d || d.status !== 'open' || !hidOf(d)) return;
  const me = BD.me;
  if (fixOf(d, me)) return toast('라인 고정한 사람은 대신 바꿀 수 없어요');
  if (!confirm(`${nm(me)} 님이 고른 지망을 지우고 새로 고를까요?\n(지운 지망은 볼 수 없고 되돌릴 수 없어요)`)) return;
  let res = null;
  try { res = await S.store.tx('meta', 'board', (r) => { if (!r || r.rid !== d.rid || r.status !== 'open' || !r.ids.includes(me) || r.fixed?.[me]) return null; const picks = { ...(r.picks || {}) }, done = { ...(r.done || {}) }; delete picks[me]; delete done[me]; return { ...r, picks, done, who: { ...(r.who || {}), [me]: cid }, upd: S.store.serverNow() }; }); } catch { res = null; }
  if (!res) return toast('지우지 못했어요 · 잠시 뒤 다시 눌러 주세요');
  toast(`${nm(me)} 님 지망을 지웠어요 · 새로 골라 주세요`); draw();
});
act('bdPick', async (x) => {
  if (hidMsg()) return;
  const d = cur(); if (!d || d.status !== 'open') return;
  if (!live(d)) { toast('2시간 동안 움직임이 없어 라인 지원이 닫혔어요. 다시 열어 주세요'); closeModal(); if (S.page === 'today') refresh(); return; }
  if (!d.ids.includes(BD.me)) { toast('위쪽 참가자 목록에서 본인 이름을 먼저 눌러 주세요'); view()?.querySelector('.lp-roster')?.classList.add('nudge'); setTimeout(() => view()?.querySelector('.lp-roster')?.classList.remove('nudge'), 900); return; }
  if (fixOf(d, BD.me)) { toast('라인 고정 중이에요. 고정을 풀면 지망을 고를 수 있어요'); return; }
  if (isDone(d, BD.me)) { toast("완료한 뒤에는 바꿀 수 없어요. '다시 고르기'를 누른 뒤 고쳐 주세요"); return; }
  if (x.o !== 'any' && fixN(d, x.o) >= 2 && !prefs(d, BD.me).includes(x.o)) { toast(`${NAME[x.o]} 자리는 고정한 사람으로 이미 꽉 찼어요`); return; }
  const me = BD.me, rid = d.rid;
  // 바로 반영: 저장 결과를 기다리지 않고 내 화면의 지망을 먼저 바꾼다(저장은 누른 순서대로 하나씩)
  const base = myPrefs(d);
  let guess;
  if (base.includes(x.o)) guess = base.filter((v) => v !== x.o);
  else { const lanes = base.filter((v) => v !== 'any'), any = base.includes('any') || x.o === 'any'; guess = [...(x.o === 'any' ? lanes : [...lanes, x.o]), ...(any ? ['any'] : [])]; }
  if (guess.length > 3) { toast('3지망까지 고를 수 있어요. 하나를 빼고 다시 골라 주세요'); return; }
  BD.opt = { rid, p: guess }; BD.optN = (BD.optN || 0) + 1; draw();
  sfx('pick');
  const job = (BD.q || Promise.resolve()).then(() => pickTx(x, me, rid));
  BD.q = job.catch(() => {});
  await job.finally(() => { if (--BD.optN <= 0) { BD.optN = 0; BD.opt = null; draw(); } });
});
async function pickTx(x, me, rid) {
  // 실제 DB(Firestore)에서는 내 칸(picks.내id)만 합쳐 쓰기: 읽기 없이 쓰기 1번, 여럿이 동시에 골라도 서로 다시 시도하지 않음(트랜잭션 충돌 없음)
  // 지망 계산은 내가 보고 있는 최신 상태(+방금 누른 것)로 한다. 체험 모드는 예전처럼 트랜잭션
  if (S.store.mode === 'firebase') {
    const d = cur(); if (!d || d.rid !== rid || d.status !== 'open' || isDone(d, me)) return;
    const curP = BD.sent && BD.sent.rid === rid ? BD.sent.p : prefs(d, me);
    let next;
    if (curP.includes(x.o)) next = curP.filter((v) => v !== x.o);
    else { const lanes = curP.filter((v) => v !== 'any'), any = curP.includes('any') || x.o === 'any'; next = [...(x.o === 'any' ? lanes : [...lanes, x.o]), ...(any ? ['any'] : [])]; }
    if (next.length > 3) return;
    BD.sent = { rid, p: next };
    try { await S.store.patch('meta', 'board', { picks: { [me]: next }, who: { [me]: cid }, upd: S.store.serverNow() }); }
    catch (e) { toast('지원 실패: ' + (e.code || e.message)); }
    finally { if (!BD.optN || BD.optN <= 1) BD.sent = null; }
    return;
  }
  try {
    await S.store.tx('meta', 'board', (r) => {
      if (!r || r.rid !== rid || r.status !== 'open' || isDone(r, me)) return null;
      const picks = { ...(r.picks || {}) }, curP = prefs(r, me);
      let next;
      if (curP.includes(x.o)) next = curP.filter((v) => v !== x.o); // 다시 누르면 빠진다
      else {
        const lanes = curP.filter((v) => v !== 'any'), any = curP.includes('any') || x.o === 'any';
        next = [...(x.o === 'any' ? lanes : [...lanes, x.o]), ...(any ? ['any'] : [])]; // '상관없음'은 항상 마지막
        if (next.length > 3) { toast('3지망까지 고를 수 있어요. 하나를 빼고 다시 골라 주세요'); return null; }
      }
      if (next.length) picks[me] = next; else delete picks[me];
      return { ...r, picks, who: { ...(r.who || {}), [me]: cid }, upd: S.store.serverNow() };
    });
  } catch (e) { toast('지원 실패: ' + (e.code || e.message)); }
}
act('bdDone', async () => {
  if (hidMsg()) return;
  const d = cur(); if (!d || d.status !== 'open') return;
  if (!live(d)) { toast('2시간 동안 움직임이 없어 라인 지원이 닫혔어요. 다시 열어 주세요'); closeModal(); if (S.page === 'today') refresh(); return; }
  const me = BD.me;
  if (!d.ids.includes(me)) return toast('위쪽 참가자 목록에서 본인 이름을 먼저 눌러 주세요');
  if (!prefs(d, me).length) return toast('라인을 하나 이상 골라 주세요 (상관없음도 돼요)');
  await S.store.syncServerClock?.();
  let res = null;
  try {
    res = await S.store.tx('meta', 'board', (r) => {
      if (!r || r.rid !== d.rid || r.status !== 'open' || !prefs(r, me).length) return null;
      const next = { ...r, done: { ...(r.done || {}), [me]: true }, who: { ...(r.who || {}), [me]: cid }, upd: S.store.serverNow() };
      if (!allDone(next)) return next;
      return { ...next, status: 'play', startAt: S.store.serverNow() + 1800, ...plan(next), runner: nick() || '익명' }; // 마지막 완료 → 바로 추첨
    });
  } catch (e) { return toast('완료 실패: ' + (e.code || e.message)); }
  if (!res) return;
  const r = S.store.mode === 'local' ? cur() : res;
  sfx('lock');
  if (r?.status === 'play' && r.rid === d.rid) { BD.runner = r.rid; bseen = r.rid + r.status; play(r); }
});
// 라인 고정/해제: 고정하면 지망을 지우고 완료로 친다(모두 완료되면 바로 추첨). 해제하면 미완료로 돌아간다.
act('bdFixOpen', () => { if (hidMsg()) return; BD.fixing = !BD.fixing; BD.prifix = false; draw(); });
act('bdFix', async (x) => {
  if (hidMsg()) return;
  const d = cur(); if (!d || d.status !== 'open' || !LANES.includes(x.o)) return;
  if (!live(d)) { toast('2시간 동안 움직임이 없어 라인 지원이 닫혔어요. 다시 열어 주세요'); closeModal(); if (S.page === 'today') refresh(); return; }
  const me = BD.me; if (!d.ids.includes(me)) return toast('위쪽 참가자 목록에서 본인 이름을 먼저 눌러 주세요');
  await S.store.syncServerClock?.();
  let res = null, full = false;
  try {
    res = await S.store.tx('meta', 'board', (r) => {
      if (!r || r.rid !== d.rid || r.status !== 'open' || !r.ids.includes(me)) return null;
      if (fixN(r, x.o) >= 2 && fixOf(r, me) !== x.o) { full = true; return null; }
      const picks = { ...(r.picks || {}) }; delete picks[me];
      const next = { ...r, picks, fixed: { ...(r.fixed || {}), [me]: x.o }, done: { ...(r.done || {}), [me]: true }, who: { ...(r.who || {}), [me]: cid }, upd: S.store.serverNow() };
      if (!allDone(next)) return next;
      return { ...next, status: 'play', startAt: S.store.serverNow() + 1800, ...plan(next), runner: nick() || '익명' };
    });
  } catch (e) { return toast('고정 실패: ' + (e.code || e.message)); }
  if (full) return toast(`${NAME[x.o]} 자리는 이미 2명이 고정했어요`);
  if (!res) return;
  BD.fixing = false; sfx('lock'); toast(`${NAME[x.o]} 라인으로 고정했어요`);
  const r = S.store.mode === 'local' ? cur() : res;
  if (r?.status === 'play' && r.rid === d.rid) { BD.runner = r.rid; bseen = r.rid + r.status; play(r); } else draw();
});
act('bdPri', () => { if (hidMsg()) return; BD.prifix = !BD.prifix; BD.fixing = false; draw(); });
act('bdPriGo', async (x) => {
  if (hidMsg()) return;
  const d = cur(); if (!d || d.status !== 'open' || !LANES.includes(x.o) || BD.priBusy) return;
  if (!live(d)) { toast('2시간 동안 움직임이 없어 라인 지원이 닫혔어요. 다시 열어 주세요'); closeModal(); if (S.page === 'today') refresh(); return; }
  const me = BD.me; if (!d.ids.includes(me)) return toast('위쪽 참가자 목록에서 본인 이름을 먼저 눌러 주세요');
  if (!confirm(`${NAME[x.o]} 라인에 우선 고정권 1장을 쓸까요?\n이미 2명이 고정했으면 그중 한 명의 고정이 풀리고, 쓰고 나면 되돌릴 수 없어요.`)) return;
  const pinOk = await confirmPin(me, '우선 고정권은 본인만 쓸 수 있어요.');
  if (!view() && cur()) openBoard(); // PIN 창이 라인 지원 창을 덮었으므로 다시 연다
  if (!pinOk) return;
  BD.priBusy = true;
  try {
    const src = await laneTake(me);
    if (!src) { XT[me] = { at: Date.now(), n: 0, x: 0, m: 0 }; draw(); return toast('우선 고정권이 없어요'); }
    await S.store.syncServerClock?.();
    let full = false, res = null;
    try {
      res = await S.store.tx('meta', 'board', (r) => {
        if (!r || r.rid !== d.rid || r.status !== 'open' || !r.ids.includes(me)) return null;
        if (priN(r, x.o) >= 2 && !priOf(r, me)) { full = true; return null; }
        const picks = { ...(r.picks || {}) }, fixed = { ...(r.fixed || {}) }, done = { ...(r.done || {}) }, bumped = { ...(r.bumped || {}) }, pri = { ...(r.pri || {}) };
        const others = r.ids.filter((id) => id !== me && fixOf(r, id) === x.o && !priOf(r, id));
        if (priN(r, x.o) + others.length >= 2 && others.length) { const v = others[rnd(others.length)]; delete fixed[v]; delete done[v]; bumped[v] = x.o; }
        delete picks[me]; delete bumped[me]; fixed[me] = x.o; pri[me] = true; done[me] = true;
        const next = { ...r, picks, fixed, done, bumped, pri, who: { ...(r.who || {}), [me]: cid }, upd: S.store.serverNow() };
        if (!allDone(next)) return next;
        return { ...next, status: 'play', startAt: S.store.serverNow() + 1800, ...plan(next), runner: nick() || '익명' };
      });
    } catch (e) { res = null; toast('실패: ' + (e.code || e.message)); }
    if (!res) { await laneGive(me, src).catch(soft('우선 고정권 돌려주기')); XT[me] = null; if (full) toast(`${NAME[x.o]}에는 이미 2명이 우선 고정했어요 (고정권은 돌려받았어요)`); return; }
    XT[me] = null;
    BD.prifix = false; sfx('lock'); toast(`📌 ${NAME[x.o]} 라인으로 우선 고정했어요`);
    const r = S.store.mode === 'local' ? cur() : res;
    if (r?.status === 'play' && r.rid === d.rid) { BD.runner = r.rid; bseen = r.rid + r.status; play(r); } else draw();
  } finally { BD.priBusy = false; }
});
act('bdUnfix', async () => {
  if (hidMsg()) return;
  const d = cur(); if (!d || d.status !== 'open') return;
  const me = BD.me;
  if (priOf(d, me)) return toast('우선 고정권으로 고정한 라인은 되돌릴 수 없어요');
  try {
    await S.store.tx('meta', 'board', (r) => {
      if (!r || r.rid !== d.rid || r.status !== 'open' || !fixOf(r, me)) return null;
      const fixed = { ...(r.fixed || {}) }, done = { ...(r.done || {}) }; delete fixed[me]; delete done[me];
      return { ...r, fixed, done, upd: S.store.serverNow() };
    });
  } catch (e) { toast('실패: ' + (e.code || e.message)); }
});
act('bdUndo', async () => {
  if (hidMsg()) return;
  const d = cur(); if (!d || d.status !== 'open') return;
  const me = BD.me;
  try {
    await S.store.tx('meta', 'board', (r) => {
      if (!r || r.rid !== d.rid || r.status !== 'open' || !isDone(r, me)) return null;
      const done = { ...(r.done || {}) }; delete done[me];
      return { ...r, done, upd: S.store.serverNow() };
    });
  } catch (e) { toast('실패: ' + (e.code || e.message)); }
});
act('bdHide', () => closeModal());
act('bdEditOpen', () => { BD.edit = !BD.edit; draw(); });
// 연 사람·관리자: 진행 중에 참가자 추가/제외(늦게 온 사람 때문에 다시 열지 않아도 되게). 빠진 사람의 지망·고정·완료는 지운다.
// 남은 사람이 모두 완료 상태가 되면 다른 완료와 똑같이 바로 추첨
act('bdEdit', async (x) => {
  const d = cur(); if (!d || d.status !== 'open' || !isOwner(d)) return;
  if (!live(d)) { toast('2시간 동안 움직임이 없어 라인 지원이 닫혔어요. 다시 열어 주세요'); closeModal(); return; }
  const id = x.id, adding = !d.ids.includes(id);
  if (!adding && d.ids.length <= 2) return toast('참가자는 2명 이상이어야 해요');
  if (!adding && (prefs(d, id).length || fixOf(d, id)) && !confirm(`${nm(id)} 님을 빼면 고른 지망이 지워져요. 뺄까요?`)) return;
  await S.store.syncServerClock?.();
  let res = null;
  try {
    res = await S.store.tx('meta', 'board', (r) => {
      if (!r || r.rid !== d.rid || r.status !== 'open' || r.ids.includes(id) !== !adding) return null;
      if (!adding && r.ids.length <= 2) return null;
      const drop = (o) => { const n = { ...(o || {}) }; delete n[id]; return n; };
      const next = adding ? { ...r, ids: [...r.ids, id], upd: S.store.serverNow() }
        : { ...r, ids: r.ids.filter((v) => v !== id), picks: drop(r.picks), done: drop(r.done), fixed: drop(r.fixed), who: drop(r.who), upd: S.store.serverNow() };
      if (adding || !allDone(next)) return next;
      return { ...next, status: 'play', startAt: S.store.serverNow() + 1800, ...plan(next), runner: nick() || '익명' };
    });
  } catch (e) { return toast('편집 실패: ' + (e.code || e.message)); }
  if (!res) return;
  toast(adding ? `${nm(id)} 님을 추가했어요` : `${nm(id)} 님을 뺐어요`);
  const r = S.store.mode === 'local' ? cur() : res;
  if (r?.status === 'play' && r.rid === d.rid) { BD.edit = false; BD.runner = r.rid; bseen = r.rid + r.status; play(r); }
});
// 연 사람: 아직 완료하지 않은 사람을 공용 채팅으로 부르기(30초에 한 번)
act('bdNudge', () => {
  const d = cur(); if (!d || d.status !== 'open' || !isOwner(d)) return;
  if (Date.now() - (BD.nudged || 0) < 30e3) return toast('조금 뒤에 다시 부를 수 있어요');
  const w = d.ids.filter((id) => !isDone(d, id)); if (!w.length) return;
  BD.nudged = Date.now();
  sysChat(`🔔 라인 지원: ${w.map(nm).join(', ')} 님의 선택을 기다리고 있어요`);
  toast('공용 채팅으로 불렀어요');
});
act('bdMute', () => { BD.muted = !BD.muted; try { localStorage.setItem('naejeon:bdmute', BD.muted ? '1' : '0'); } catch {} document.querySelectorAll('.lp [data-a="bdMute"]').forEach((x) => (x.outerHTML = sndBtn())); if (!BD.muted) sfx('tick'); });
act('bdShut', async () => {
  const d = cur(); if (!d) return;
  if (!isOwner(d)) return toast('라인 지원을 연 사람만 취소할 수 있어요');
  if (!confirm('라인 지원을 취소할까요? 지원 내용이 사라집니다.')) return;
  await S.store.put('meta', 'board', { ...d, status: 'closed' }).catch(() => {});
  closeModal();
});
act('bdLineup', () => { closeModal(); go('#/today'); });

// ---------- 추첨 계획: 지망 단계별 추첨 ----------
// 1라운드: 모두 1지망으로. 남은 자리 이하면 바로 확정, 넘치면 무작위로 남은 자리만큼 뽑는다.
// 2·3라운드: 아직 자리가 없는 사람만 2지망 → 3지망으로 넘어가 남은 자리 안에서 같은 방식으로 정한다.
// 라운드마다 라인을 처리하는 순서는 무작위. 끝까지 남은 사람(상관없음·지망 실패·미지원)은 빈 자리에 무작위 배치.
// 블루·레드는 무작위. 이후 교체는 라인업에서 직접 한다.
function plan(d, R) { // R: 확률 미리 계산용 난수(없으면 실제 추첨)
  const P = Object.fromEntries(d.ids.map((id) => [id, prefs(d, id)]));
  const slots = Object.fromEntries(LANES.map((l) => [l, []])), steps = [], rankOf = {}, L = luckDoc();
  let left = [...d.ids];
  // 고정한 사람은 추첨 없이 먼저 그 라인에(한 라인 최대 2명, 넘치면 남는 사람은 일반 배치로)
  for (const id of shuffle(d.ids, R)) { const l = fixOf(d, id); if (l && slots[l].length < 2) { slots[l].push(id); left = left.filter((x) => x !== id); } }
  for (let r = 0; r < 3; r++) {
    for (const l of shuffle(LANES, R)) {
      const free = 2 - slots[l].length; if (free <= 0) continue;
      const c = left.filter((id) => P[id][r] === l); if (!c.length) continue;
      const pre = [...slots[l]];
      // 1지망 라운드만 보정 가중치(wl)를 쓴다. 돈 지원(bid, 옛 상승권 boost)은 모든 지망 라운드에서 가중치(wb)로 곱한다(최종 = wl × wb).
      // 쓴 가중치는 단계 기록에 남겨 추첨 장면(확률 공개 표·막대 레이스)에서 그대로 보여 준다
      const wl = c.map((id) => (r === 0 ? weightOf(missOf(id, L)) : 1)), wb = c.map((id) => boostW(d, id)), ws = wl.map((x, i) => x * wb[i]), wt = r === 0 || ws.some((w) => w !== 1);
      const got = c.length <= free ? c : wt ? weightedPick(c, ws, free, R) : shuffle(c, R).slice(0, free);
      steps.push({ round: r + 1, lane: l, kind: c.length > free ? 'roll' : 'direct', cands: c, pick: got, pre, ...(wt ? { w: ws, wl, wb } : {}) });
      got.forEach((id) => { slots[l].push(id); rankOf[id] = r + 1; });
      left = left.filter((id) => !got.includes(id));
    }
  }
  left = shuffle(left, R);
  for (const l of shuffle(LANES, R)) {
    const need = 2 - slots[l].length; if (need <= 0 || !left.length) continue;
    const got = left.splice(0, need);
    steps.push({ round: 4, lane: l, kind: 'direct', cands: got, pick: got, pre: [...slots[l]], fill: true });
    slots[l].push(...got);
  }
  const result = Object.fromEntries(LANES.map((l) => [l, shuffle(slots[l], R)]));
  return { steps, result, left, rankOf };
}
act('bdGo', async () => {
  const d = cur(); if (!d || d.status !== 'open') return;
  if (!isOwner(d)) return toast('라인 지원을 연 사람만 강제 마감할 수 있어요');
  if (!live(d)) { toast('라인 지원이 만료됐어요. 다시 열어 주세요'); closeModal(); if (S.page === 'today') refresh(); return; }
  const miss = d.ids.filter((id) => !isDone(d, id)).length;
  if (miss && !confirm(`아직 ${miss}명이 완료를 누르지 않았어요. 지금 고른 지망대로(안 고른 사람은 '상관없음') 강제 마감할까요?`)) return;
  await S.store.syncServerClock?.();
  BD.runner = d.rid; // 내 쓰기가 먼저 돌아와 재생이 시작돼도 내가 라인업을 반영하도록 미리 표시
  let mine = null;
  try {
    mine = await S.store.tx('meta', 'board', (r) => {
      if (!r || r.rid !== d.rid || r.status !== 'open' || !isOwner(r)) return null;
      const p = plan(r);
      return { ...r, status: 'play', startAt: S.store.serverNow() + 1800, ...p, runner: nick() || '익명' };
    });
  } catch (e) { return toast('추첨 시작 실패: ' + (e.code || e.message)); }
  if (!mine) return;
  const r = S.store.mode === 'local' ? cur() : mine;
  BD.runner = r.rid;
  play(r);
});

// ---------- 추첨 재생 (모든 화면이 같은 시각표를 따른다, 2026-12-10 개편) ----------
// 화면: 위 = 라인 진행 줄(대기·추첨 중·확정) · 가운데 = 지금 라인 무대 · 오른쪽(휴대폰은 아래) = 확정 보드(고정한 사람부터 차례로 채워짐) · 내 이름은 늘 금색
// 몰린 라인(추첨): ⑥ 확률 공개(2.6초: 이름 | 1지망 보정 × | 돈 지원 × | 최종 가중치 | 확률) → ① 가중치 막대 레이스(막대 길이 = 이번에 뽑힐 확률, 빛이 막대 위를 달리다 느려지며 멈춤)
// ⑤ 강약: 경쟁 없는 라인은 0.5초씩 바로 확정 · 비슷하거나 많이 몰린 추첨은 길게(마지막 0.5초 슬로모션 + 심장 소리) · 빈 자리 배치는 끝에 빠르게 → 마무리
// 시각표는 단계 기록(steps)과 시작 시각만으로 정해져 모든 화면이 같은 순간에 같은 장면을 본다(늦게 들어와도 지난 부분은 바로 채움)
const T_INTRO = 2400, T_REVEAL = 2600, T_DIRECT = 500, T_FILL = 350, T_GAP = 900, T_FIN = 1400, HOLD = 1500;
const now = () => S.store.serverNow();
const wait = (ms) => new Promise((res) => BD.timers.push(setTimeout(res, Math.max(0, ms))));
function clearTimers() { BD.timers.forEach(clearTimeout); BD.timers = []; }
// 단계의 가중치: wl(1지망 보정)·wb(돈 지원) — 옛 단계는 w(합친 값)만 있으므로 wl = w, wb = 1
const stepW = (s) => {
  const n = s.cands.length, ok = (a) => Array.isArray(a) && a.length === n;
  const wl = ok(s.wl) ? s.wl.map(Number) : ok(s.w) ? s.w.map(Number) : s.cands.map(() => 1), wb = ok(s.wb) ? s.wb.map(Number) : s.cands.map(() => 1);
  return { wl, wb, w: wl.map((x, i) => x * wb[i]) };
};
// 한 번 뽑을 때 걸리는 시간: 남은 후보가 많을수록 · 확률이 비슷할수록 길게(뽑힐 사람과 상관없이 후보 구성만 보고 정함)
function pickDur(ws) {
  const tot = ws.reduce((a, b) => a + b, 0) || 1, ps = ws.map((w) => w / tot), close = 1 - (Math.max(...ps) - Math.min(...ps));
  return Math.round(4300 + 450 * Math.min(4, ws.length - 2) + 1600 * close);
}
const tense = (ws) => { const tot = ws.reduce((a, b) => a + b, 0) || 1, ps = ws.map((w) => w / tot); return ws.length >= 4 || Math.max(...ps) - Math.min(...ps) < 0.25; };
function timeline(d) {
  const start = +d.startAt || now(), all = d.steps || [], main = all.filter((s) => !s.fill && s.pick.length), fills = all.filter((s) => s.fill && s.pick.length);
  let t = start + T_INTRO; const ev = [];
  for (const s of main) {
    if (s.kind !== 'roll') { ev.push({ s, kind: 'direct', at: t, end: t + T_DIRECT }); t += T_DIRECT; continue; }
    const { w } = stepW(s), e = { s, kind: 'roll', at: t, rv: t + T_REVEAL, picks: [] }; t += T_REVEAL;
    let pool = s.cands.map((id, i) => ({ id, w: w[i] }));
    for (const id of s.pick) { const ws = pool.map((x) => x.w), dur = pickDur(ws); e.picks.push({ id, at: t, dur, tense: tense(ws), pool: pool.map((x) => x.id), ws }); t += dur + HOLD; pool = pool.filter((x) => x.id !== id); }
    e.end = t; ev.push(e); t += T_GAP;
  }
  for (const s of fills) { ev.push({ s, kind: 'fill', at: t, end: t + T_FILL }); t += T_FILL; }
  return { start, ev, end: t + T_FIN };
}
const meCls = (id) => (id === BD.me ? ' me' : '');
const nmTag = (id) => `<b class="dr-nm${meCls(id)}">${esc(nm(id))}</b>`;
function drawHTML(d, tl) {
  const fixed = LANES.map((l) => d.ids.filter((id) => fixOf(d, id) === l && (d.result?.[l] || []).includes(id)));
  return `<div class="lp-h"><div><small><i class="live"></i>LIVE · 추첨 중<em class="ld-proto" aria-hidden="true">天命抽籤 · DRAW PROTOCOL</em></small><h2>${ic('dice')}라인 추첨</h2></div><span class="grow"></span>
      ${sndBtn()}<button class="btn xs" data-a="bdSkip">건너뛰기 ▸▸</button></div>
    <ol class="dr-tl" aria-label="라인 진행">${tl.ev.filter((e) => e.kind !== 'fill').map((e, i) => `<li class="dr-ch ${e.kind}" data-i="${i}" style="--lc:${COLOR[e.s.lane]}"><i class="lp-ico">${LANE_ICON[e.s.lane]}</i><span><b>${LANE_NAME[e.s.lane]}</b><small>${RANK[(e.s.round || 1) - 1]}${e.kind === 'roll' ? ` · ${e.s.cands.length}명→${e.s.pick.length}` : ''}</small></span><em class="dr-st">대기</em></li>`).join('')}${tl.ev.some((e) => e.kind === 'fill') ? '<li class="dr-ch fillc" data-i="fill"><span><b>빈 자리</b><small>배치</small></span><em class="dr-st">대기</em></li>' : ''}</ol>
    <p class="lp-cap">지망 순서대로 정해요 · 경쟁 없는 라인은 바로 확정, 몰린 라인만 추첨 · 라인 순서는 무작위</p>
    <div class="dr-main"><section class="dr-stage" aria-live="polite"><div class="dr-idle"><b>${ic('dice')}곧 추첨을 시작합니다</b><small>참가 ${d.ids.length}명 · 추첨할 라인 ${tl.ev.filter((e) => e.kind === 'roll').length}곳</small></div></section>
      <aside class="dr-board" aria-label="확정 보드"><div class="dr-bh"><b>확정 보드</b><small class="mono dr-cnt">0/10</small></div>
        ${LANES.map((l, i) => `<div class="dr-bl" data-lane="${l}" style="--lc:${COLOR[l]}"><span class="dr-bli">${LANE_ICON[l]}<b>${LANE_NAME[l]}</b></span><span class="dr-bs">${[0, 1].map((k) => (fixed[i][k] ? `<i class="dr-slot on fx${meCls(fixed[i][k])}" data-id="${fixed[i][k]}">${ic('lock', 'ie')}${esc(nm(fixed[i][k]))}</i>` : '<i class="dr-slot"></i>')).join('')}</span></div>`).join('')}</aside></div>`;
}
// 확정 보드에 이름 넣기(이미 있으면 그대로) · 진행 줄 상태
function boardPut(el, lane, ids, fresh) {
  const row = el.querySelector(`.dr-bl[data-lane="${lane}"]`); if (!row) return;
  for (const id of ids) {
    if (row.querySelector(`.dr-slot[data-id="${id}"]`)) continue;
    const slot = row.querySelector('.dr-slot:not(.on)'); if (!slot) continue;
    slot.className = `dr-slot on${meCls(id)}${fresh ? ' new' : ''}`; slot.dataset.id = id; slot.textContent = nm(id);
  }
  const n = el.querySelectorAll('.dr-slot.on').length, c = el.querySelector('.dr-cnt'); if (c) c.textContent = `${n}/10`;
}
function chState(el, i, st) {
  const c = el.querySelector(`.dr-ch[data-i="${i}"]`); if (!c) return;
  c.classList.toggle('on', st === 'on'); c.classList.toggle('done', st === 'done');
  c.querySelector('.dr-st').textContent = st === 'on' ? '추첨 중' : st === 'done' ? '확정' : '대기';
  if (st === 'on') c.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'smooth' });
}
const cap = (el, h) => { const c = el.querySelector('.lp-cap'); if (c) { c.innerHTML = h; c.classList.remove('hit'); void c.offsetWidth; c.classList.add('hit'); } };
const stage = (el, h, cls = '') => { const s = el.querySelector('.dr-stage'); if (s) { s.className = 'dr-stage ' + cls; s.style.setProperty('--lc', ''); s.innerHTML = h; } return s; };
const stHead = (s, sub) => `<div class="dr-sh" data-lane="${s.lane}" style="--lc:${COLOR[s.lane]}"><i class="lp-ico">${LANE_ICON[s.lane]}</i><div><b>${LANE_NAME[s.lane]}</b><small>${RANK[(s.round || 1) - 1]} · ${sub}</small></div>${(s.pre || []).length ? `<span class="dr-pre">먼저 확정 ${(s.pre || []).map(nmTag).join(' ')}</span>` : ''}</div>`;
// ⑥ 확률 공개 표
function revealHTML(s) {
  const { wl, wb, w } = stepW(s), pr = inclusion(w, s.pick.length), ord = s.cands.map((id, i) => i).sort((a, b) => pr[b] - pr[a]);
  return `${stHead(s, `${s.cands.length}명 중 ${s.pick.length}명 · 확률 공개`)}<div class="dr-rv" role="table"><div class="dr-rvh" role="row"><span>이름</span><span>1지망 보정</span><span>돈 지원</span><span>최종 가중치</span><span>확률</span></div>
    ${ord.map((i, k) => `<div class="dr-rvr${meCls(s.cands[i])}" role="row" style="--k:${k}"><span>${nmTag(s.cands[i])}</span><span class="mono ${wl[i] > 1 ? 'up' : 'mut'}">${wx(wl[i])}</span><span class="mono ${wb[i] > 1 ? 'up' : 'mut'}">${wb[i] > 1 ? `${wx(wb[i])}${+BD.d?.bid?.[s.cands[i]] ? ` <small>${(+BD.d.bid[s.cands[i]]).toLocaleString()} G</small>` : ''}` : '—'}</span><span class="mono"><b>${wx(w[i])}</b></span><span class="mono dr-pp"><b>${pctTxt(pr[i])}</b></span></div>`).join('')}</div>`;
}
// ① 슬롯머신 추첨(2026-12-10): 이름 칸 높이 = 이번 자리 확률(원형 룰렛의 조각 넓이처럼) · 릴 위치는 '시작부터 지난 시간'만으로 정해져
// 모든 화면이 같은 순간 같은 칸을 지나고(늦게 들어와도 같은 자리), 멈출 칸 안의 위치는 판·라인·자리 해시(결과와 무관).
const hsh = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; };
const SL_COL = ['#ff4d6d', '#ffc23d', '#3a9bff', '#a066ff', '#16d9a0', '#ff7a2f', '#ff3fa4', '#2fd3ff', '#9be15d', '#f5f0e0'];
const SL_U = 66, SL_MIN = 34, SL_SETTLE = 420; // 평균 칸 높이 · 최소 칸 · 마지막 되돌아오기(ms)
function slotGeo(s, p, k) {
  const tot = p.ws.reduce((a, b) => a + b, 0) || 1, n = p.pool.length, raw = p.ws.map((w) => Math.max(SL_MIN, (SL_U * n * w) / tot));
  const hs = raw, C = hs.reduce((a, b) => a + b, 0), tops = hs.map((_, i) => hs.slice(0, i).reduce((a, b) => a + b, 0));
  const loops = p.tense ? 9 : 7, ti = p.pool.indexOf(p.id), h = hsh(`${BD.d?.rid || ''}|${s.lane}|${s.round || 1}|${k}|slot`);
  const frac = 0.12 + ((h % 1000) / 1000) * 0.76, y0 = C * 1.35, yT = C * (loops + 2) + tops[ti] + frac * hs[ti];
  return { tot, n, hs, C, tops, loops, y0, D: yT - y0, over: Math.min(hs[ti] * 0.3, 22) };
}
const slEase = (u) => 1 - Math.pow(1 - u, 4.2); // 빠르게 돌다 길게 느려짐
const SL_KICK = 300; // 출발 직전 릴이 살짝 뒤로 젖혀졌다 튀어 나감
function slotPos(g, t, run) { // t: 시작부터 ms → 릴 위의 결승선 위치(px)
  const sp = Math.max(SL_KICK + 1, run - SL_SETTLE);
  if (t <= 0) return g.y0;
  if (t < SL_KICK) return g.y0 - 18 * Math.sin((Math.PI * t) / SL_KICK);
  if (t < sp) return g.y0 + (g.D + g.over) * slEase((t - SL_KICK) / (sp - SL_KICK));
  const u = Math.min(1, (t - sp) / SL_SETTLE), b = 1 - Math.pow(1 - u, 3);
  return g.y0 + g.D + g.over * (1 - b);
}
function slotHTML(s, p, k) {
  const g = slotGeo(s, p, k), col = (id) => SL_COL[Math.max(0, s.cands.indexOf(id)) % SL_COL.length], done = s.pick.slice(0, k);
  const cells = Array.from({ length: g.loops + 4 }, () => p.pool.map((id, i) => `<div class="sl-c${meCls(id)}" data-id="${id}" style="--h:${g.hs[i].toFixed(1)}px;--cc:${col(id)}"><b>${esc(nm(id))}</b><em class="mono">${pctTxt(p.ws[i] / g.tot)}</em></div>`).join('')).join('');
  const bulbs = Array.from({ length: 22 }, (_, i) => `<i style="--i:${i}"></i>`).join('');
  return `${stHead(s, `${s.cands.length}명 중 ${s.pick.length}명 · ${k + 1}번째 자리`)}<div class="sl-wrap">
    <div class="sl-mac"><i class="sl-pil l" aria-hidden="true"></i><i class="sl-pil r" aria-hidden="true"></i>
      <div class="sl-top"><span class="sl-bulbs">${bulbs}</span><b class="sl-title">天命 <span>JACKPOT</span></b><small>${LANE_NAME[s.lane]} · ${k + 1}번째 자리${done.length ? ` · 확정 ${done.map((id) => esc(nm(id))).join(', ')}` : ''}</small></div>
      <div class="sl-win"><div class="sl-strip">${cells}</div><i class="sl-shade"></i><i class="sl-glass"></i><i class="sl-line"></i><i class="sl-ar l"></i><i class="sl-ar r"></i><i class="sl-rays" aria-hidden="true"></i><div class="sl-ban"><small>확정</small><b></b></div></div>
      <div class="sl-area" aria-label="확률 영역">${p.pool.map((id, i) => `<span class="${meCls(id).trim()}" data-id="${id}" style="--w:${((p.ws[i] / g.tot) * 100).toFixed(2)}%;--cc:${col(id)}"><b>${esc(nm(id))}</b><em class="mono">${pctTxt(p.ws[i] / g.tot)}</em></span>`).join('')}</div>
      <span class="sl-bulbs b">${bulbs}</span><div class="sl-tray" aria-hidden="true"><span>天 命 抽 籤</span></div>
    </div>
    <div class="sl-lever" aria-hidden="true"><i></i><b></b></div>
  </div>`;
}
async function race(el, p, late, alive, s, k) {
  const mac = el.querySelector('.sl-mac'), win = el.querySelector('.sl-win'), strip = el.querySelector('.sl-strip'), wrap = el.querySelector('.sl-wrap'), sg = el.querySelector('.dr-stage');
  if (!mac || !strip) return;
  const g = slotGeo(s, p, k), run = p.dur, cells = [...strip.children], areas = [...el.querySelectorAll('.sl-area span')];
  const lite = document.body.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 칸 경계(릴 전체) 미리 계산 → 결승선이 어느 칸에 있는지 이분 탐색
  const edges = []; let acc = 0; for (const c of cells) { edges.push(acc); acc += parseFloat(c.style.getPropertyValue('--h')); }
  const at = (y) => { let lo = 0, hi = edges.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (edges[m] <= y) lo = m; else hi = m - 1; } return lo; };
  if (late < 300) { wrap?.classList.add('pull'); sfx('lever'); }
  mac.classList.add('spin');
  let last = -1, lastTick = 0, prevY = slotPos(g, late, run), prevT = performance.now(), beat = 0, slow = false;
  await new Promise((res) => {
    const frame = () => {
      if (!alive()) return res();
      const t = now() - p.at, y = slotPos(g, t, run), wh = win.clientHeight;
      strip.style.transform = `translate3d(0,${(-(y - wh / 2)).toFixed(1)}px,0)`;
      const pt = performance.now(), v = Math.abs(y - prevY) / Math.max(1, pt - prevT); prevY = y; prevT = pt; // px/ms
      if (!lite) strip.style.filter = v > 0.35 ? `blur(${Math.min(5, v * 1.6).toFixed(1)}px)` : '';
      mac.classList.toggle('fast', v > 0.9);
      const ci = at(y);
      if (ci !== last) {
        last = ci; const id = cells[ci]?.dataset.id, mine = !!BD.me && id === BD.me;
        areas.forEach((a) => a.classList.toggle('hl', a.dataset.id === id));
        mac.classList.toggle('mine', mine && v < 0.9); // 느려진 뒤 내 칸이 결승선을 지나면 금빛 번쩍
        if (pt - lastTick > 45) { lastTick = pt; sfx(mine && v < 0.9 ? 'tickme' : 'tick'); }
      }
      const remain = run - t;
      if (!slow && remain < 1500) { slow = true; mac.classList.add('slow'); sg?.classList.add('slow'); }
      if (p.tense && remain < 1300 && beat < 1) { beat++; sfx('beat'); }
      if (p.tense && remain < 650 && beat < 2) { beat++; sfx('beat'); }
      if (t >= run) return res();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  if (!alive()) return;
  strip.style.filter = '';
  const hit = cells[at(slotPos(g, run, run))];
  const q = p.ws[p.pool.indexOf(p.id)] / (p.ws.reduce((a, b) => a + b, 0) || 1), rare = q < 0.3, me = p.id === BD.me; // 30% 미만이 뽑히면 '역전!'
  mac.classList.remove('spin', 'slow', 'fast', 'mine'); sg?.classList.remove('slow'); mac.classList.add('win'); mac.classList.toggle('rare', rare); hit?.classList.add('hit');
  const ban = el.querySelector('.sl-ban b'), bs = el.querySelector('.sl-ban small'); if (ban) ban.textContent = nm(p.id); if (bs) bs.textContent = me ? '당첨!' : rare ? '역전!' : '확정';
  sfx('stamp'); sfx('jackpot');
  if (!lite) {
    const r = win.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, cs = [col0(s, p.id), '#ffd56b', '#fff4c2'];
    burst(cx, cy, 90, cs); BD.timers.push(setTimeout(() => alive() && burst(cx, cy - 20, rare || me ? 120 : 50, rare ? ['#ff3b4e', '#ffd56b', '#fff'] : cs), 320));
  }
  await wait(Math.min(HOLD, p.at + p.dur + HOLD - now()));
}
const col0 = (s, id) => SL_COL[Math.max(0, s.cands.indexOf(id)) % SL_COL.length];
function finish(el, d) {
  clearTimers();
  BD.playing = '';
  if (!el || !document.body.contains(el)) return;
  el.classList.remove('drawing');
  const c = cur(); el.innerHTML = finalHTML(c && c.rid === d.rid ? c : d); // 그사이 AI 추천으로 바뀌었으면 최신 배치로
  sfx('win'); burst(innerWidth / 2, innerHeight / 3, 150);
}
async function play(d) {
  if (BD.playing === d.rid && view()?.querySelector('.dr-main')) return;
  clearTimers(); clearTimeout(BD.finT);
  if (!view()) modal('<div class="lp"></div>', 'lp-sheet');
  const el = view();
  BD.playing = d.rid; BD.d = d; BD.skipped = false;
  // 서버 시각은 접속할 때 미리 맞추지 않으므로, 다른 사람이 시작한 추첨을 볼 때 여기서 맞춘다(모두 같은 순간에 같은 장면).
  if (!S.store.serverClockReady?.()) { await S.store.clockSoon?.(1500); if (BD.playing !== d.rid) return; }
  const tl = timeline(d), { start, ev, end } = tl;
  // 라인업 반영은 건너뛰기와 상관없이 시각표 끝에 한 번(추첨을 시작한 사람, 없으면 남은 사람)
  BD.finT = setTimeout(() => finishRun(d), Math.max(0, end - now()) + (BD.runner === d.rid ? 0 : 3000));
  if (now() >= end - T_FIN) return finish(el, d);
  el.classList.add('drawing');
  el.innerHTML = drawHTML(d, tl);
  const alive = () => BD.playing === d.rid && !BD.skipped && document.body.contains(el);
  const main = ev.filter((e) => e.kind !== 'fill');
  // 이미 지난 단계는 바로 채움
  main.forEach((e, i) => { if (e.end <= now()) { boardPut(el, e.s.lane, e.s.pick, false); chState(el, i, 'done'); } });
  if (now() < start + T_INTRO) { await wait(start - now()); if (!alive()) return; sfx('start'); cap(el, '추첨을 시작합니다…'); await wait(start + T_INTRO - now()); }
  for (let i = 0; i < main.length; i++) {
    const e = main[i], s = e.s;
    if (e.end <= now()) continue;
    if (!alive()) return;
    await wait(e.at - now()); if (!alive()) return;
    chState(el, i, 'on');
    if (e.kind === 'direct') {
      stage(el, `${stHead(s, '경쟁 없음 · 바로 확정')}<div class="dr-direct">${s.pick.map((id) => `<span class="dr-dn${meCls(id)}">${esc(nm(id))}</span>`).join('')}</div>`, 'direct');
      cap(el, `${RANK[(s.round || 1) - 1]} · ${LANE_NAME[s.lane]} — ${s.pick.map(nmTag).join(' · ')} 바로 확정`);
      boardPut(el, s.lane, s.pick, true); sfx('pick');
      await wait(e.end - now()); if (!alive()) return;
      chState(el, i, 'done'); continue;
    }
    // 몰린 라인: ⑥ 확률 공개 → ① 슬롯머신(한 자리씩)
    if (now() < e.rv) { stage(el, revealHTML(s), 'reveal'); cap(el, `${RANK[(s.round || 1) - 1]} 추첨 · ${LANE_NAME[s.lane]} — ${s.cands.length}명 중 ${s.pick.length}명 · 확률을 공개합니다`); sfx('start'); await wait(e.rv - now()); if (!alive()) return; }
    for (let k = 0; k < e.picks.length; k++) {
      const p = e.picks[k];
      if (p.at + p.dur + HOLD <= now()) { boardPut(el, s.lane, [p.id], false); continue; }
      await wait(p.at - now()); if (!alive()) return;
      stage(el, slotHTML(s, p, k), 'slot' + (p.tense ? ' tense' : ''));
      cap(el, `${LANE_NAME[s.lane]} · ${k + 1}번째 자리 — 릴이 돕니다${p.tense ? ' · <b>접전</b>' : ''}`);
      await race(el, p, Math.max(0, now() - p.at), alive, s, k); if (!alive()) return;
      boardPut(el, s.lane, [p.id], true);
      cap(el, `${nmTag(p.id)} · ${LANE_NAME[s.lane]} 확정`);
    }
    chState(el, i, 'done');
    await wait(e.end - now());
  }
  // 빈 자리 배치(끝에 빠르게) → 마무리
  const fills = ev.filter((e) => e.kind === 'fill');
  if (fills.length && alive()) {
    chState(el, 'fill', 'on'); stage(el, '<div class="dr-idle"><b>빈 자리 배치</b><small>상관없음 · 지망 실패 · 미지원</small></div>', 'fill');
    for (const e of fills) { await wait(e.at - now()); if (!alive()) return; boardPut(el, e.s.lane, e.s.pick, true); sfx('tick'); cap(el, `빈 자리 · ${LANE_NAME[e.s.lane]} ← ${e.s.pick.map(nmTag).join(' · ')}`); }
    chState(el, 'fill', 'done');
  }
  if (!alive()) return;
  el.querySelector('.dr-board')?.classList.add('fin'); stage(el, '<div class="dr-idle fin"><b>라인업 완성</b><small>최종 라인업을 보여 드려요</small></div>', 'fin'); cap(el, '모든 라인이 정해졌어요');
  await wait(end - now());
  if (alive()) finish(el, d);
}
// AI 추천: 라인별 두 사람은 그대로 두고 블루/레드만 점수 차이가 가장 작게 다시 나눈다(높은 원딜·높은 서폿은 같은 팀 안 됨).
// 결과는 meta/board에 적어 모든 화면에 같이 보이고, 라인업에 이미 반영됐으면 라인업도 바꾼다.
act('bdAi', async () => {
  const d = cur(); if (!d?.result) return;
  if (!isOwner(d)) return toast('라인 지원을 연 사람만 AI 추천을 적용할 수 있어요');
  const r = aiBalance(LANES.map((l) => [d.result[l]?.[0], d.result[l]?.[1]]), S.st);
  if (!r) return toast('빈 자리가 있으면 AI 추천을 쓸 수 없어요');
  const result = Object.fromEntries(LANES.map((l, i) => [l, [r.blue[i], r.red[i]]]));
  const ai = { bs: r.bs, rs: r.rs, diff: r.diff };
  let next = null;
  try { next = await S.store.tx('meta', 'board', (x) => (x && x.rid === d.rid && isOwner(x) ? { ...x, result, ai } : null)); } catch (e) { return toast('AI 추천 실패: ' + (e.code || e.message)); }
  if (!next) return;
  if (S.store.mode === 'local') next = cur(); // 체험 모드의 tx는 true/false만 돌려준다
  if (next.status === 'done') { setDraftTeams(r.blue, r.red); if (S.page === 'today') refresh(); }
  const el = view(); if (el && BD.playing !== d.rid) { el.classList.remove('drawing'); el.innerHTML = finalHTML(next); }
  sfx('lock'); burst(innerWidth / 2, innerHeight / 3, 80);
  toast(r.swaps ? `AI 추천 배치 · 점수 차 ${r.diff.toFixed(1)}` : `이미 가장 균형 잡힌 배치예요 · 점수 차 ${r.diff.toFixed(1)}`);
  sysChat(`AI 추천 배치 · 블루 ${r.blue.map(nm).join('/')} vs 레드 ${r.red.map(nm).join('/')} (점수 차 ${r.diff.toFixed(1)})`);
});
act('bdSkip', () => { BD.skipped = true; finish(view(), BD.d || cur()); });
act('bdClose', () => closeModal());
// 1지망 결과로 보정 횟수를 고친다: 1지망 라인에 들어간 사람 → 0, 1지망 추첨에서 떨어진 사람 → +1(최대 3).
// 같은 판을 두 번 반영하지 않게 meta/luck.rid 에 마지막으로 반영한 판을 적는다. 고정·상관없음·1지망 없음은 그대로.
export function luckDelta(steps) {
  const win = new Set(), lose = new Set();
  for (const s of steps || []) {
    if (s.round !== 1 || s.fill) continue;
    s.pick.forEach((id) => win.add(id));
    s.cands.filter((id) => !s.pick.includes(id)).forEach((id) => lose.add(id));
  }
  return { win: [...win], lose: [...lose].filter((id) => !win.has(id)) };
}
async function applyLuck(d) {
  const { win, lose } = luckDelta(d.steps);
  if (!win.length && !lose.length) return;
  try {
    await S.store.tx('meta', 'luck', (x) => {
      if (x?.rid === d.rid) return null;
      const miss = { ...(x?.miss || {}) }, changes = [];
      for (const id of win) { const from = missOf(id, x || {}); if (from) changes.push({ id, from, to: 0 }); delete miss[id]; }
      for (const id of lose) { const from = missOf(id, x || {}), to = Math.min(LUCK_MAX, from + 1); miss[id] = to; changes.push({ id, from, to }); }
      return { ...(x || {}), miss, rid: d.rid, at: S.store.serverNow(), last: changes };
    });
  } catch (e) { console.warn('[luck]', e); }
}
async function finishRun(d) { // 'play'→'done'을 먼저 바꾼 한 사람만 라인업에 반영한다(중복 반영·중복 채팅 방지)
  let ok = false;
  try { ok = await S.store.tx('meta', 'board', (r) => (r && r.rid === d.rid && r.status === 'play' ? { ...r, status: 'done' } : null)); } catch { return; }
  if (!ok) return;
  if (d.boost) settleBoost(d); // 가산권: 추첨에 들어간 사람은 소모, 아니면 돌려줌
  if (d.bid) settleBid(d); // 건 돈: 돌려줌 · 떨어진 사람에게 나눔 · 사라짐
  const latest = S.store.mode === 'local' ? cur() : ok; // 추첨 재생 중에 AI 추천으로 진영이 바뀌었으면 그 결과를 쓴다
  if (latest?.rid === d.rid && latest.result) d = latest;
  const blue = LANES.map((l) => d.result[l]?.[0] || ''), red = LANES.map((l) => d.result[l]?.[1] || '');
  setDraftTeams(blue, red);
  if (S.page === 'today') refresh();
  await applyLuck(d);
  sysChat('라인 지원 결과 · ' + LANES.map((l) => `${LANE_NAME[l]} ${d.result[l].map(nm).join('/') || '-'}`).join(' · '));
  laneNotes(d);
}
// 추첨(roll)에 들어갔던 사람에게 결과 알림(내 알림 종). 직접 배정만 된 사람은 화면에서 바로 보이므로 생략. 실패해도 결과는 그대로
export function laneNotes(d) {
  const rolls = (d.steps || []).filter((s) => s.kind === 'roll'), ids = [...new Set(rolls.flatMap((s) => s.cands || []))];
  ids.forEach((id) => {
    const parts = rolls.filter((s) => s.cands.includes(id)).map((s) => `${LANE_NAME[s.lane]} ${s.pick.includes(id) ? '당첨' : '탈락'}`);
    const fin = LANES.find((l) => (d.result?.[l] || []).includes(id));
    const last = parts[parts.length - 1] || '';
    ntPush(id, 'lane', `라인 추첨 결과 · ${parts.join(' → ')}${fin && last !== `${LANE_NAME[fin]} 당첨` ? ` · 최종 ${LANE_NAME[fin]}` : ''}`, '#/today');
  });
}

// ---------- 다른 사람의 게시판 받기 ----------
let bseen = null;
function onBoard(d) {
  const k = d ? d.rid + d.status : '';
  if (bseen === null) { bseen = k; return; }
  if (k === bseen) { if (d?.status === 'open' || (d?.status === 'done' && view())) draw(); return; }
  bseen = k;
  if (!d) return;
  if (d.status === 'open') { if (view()) draw(); else { sfx('start'); openBoard(); } }
  else if (d.status === 'play') { if (BD.playing !== d.rid) play(d); }
  else if (d.status === 'done') { if (view() && BD.playing !== d.rid) draw(); }
  else if (d.status === 'closed' && view() && !BD.playing) { closeModal(); toast('라인 지원이 취소되었습니다'); }
  if (S.page === 'today') refresh();
}
export function watchBoard(initial) {
  const d = cur();
  if (initial) { if (bseen === null) bseen = d ? d.rid + d.status : ''; }
  else onBoard(d);
  // 문서를 따로 구독하지 않는다: meta 컬렉션 구독(app.js)이 바뀔 때마다 이 함수를 불러 준다(같은 변경을 두 번 읽지 않게)
}
// 열어 둔 화면에서도 시간이 지나 만료되면 '라인 지원 중' 버튼 표시를 끈다(1분마다 확인)
let liveWas = null;
setInterval(() => { if (!S.store) return; const l = boardLive(); if (liveWas !== null && l !== liveWas && S.page === 'today') refresh(); liveWas = l; }, 60e3);
