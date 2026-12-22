// 오늘의 내전: 라인업 보드(점수·예상승률·해설) + 경기 결과 입력/수정
import { mtgl, glWarm, glDrop, GL_HIT, GL_LEN, GL_STOP } from './mtgl.js';
import { calmDown, coarse } from './glkit.js';
import { fmtDT, gname, S, page, act, esc, uid, pname, go, refresh, champIcon, artUrl, toast, pickChamp, pickPlayer, history, ic, dots, burst, settings, LANES, LANE_NAME, LANE_ICON, LANE_COLOR, pct, modal, closeModal, mh } from './core.js';
import { kakaoBtn } from './kakao.js';
import { evalLineup, bestDuo, todayG, adjWr, sk, SC_MAX, mtLimits, AI_SPLITS } from './stats.js';
import { openAiVote, aiVoteLive } from './aivote.js';
import { notify } from './hook.js';
import { seriesUsed, matchCard } from './app.js';
import { sysChat } from './social.js';
import { boardLive, talkOf, talkIcon } from './board.js';
import { champInfo, ciReset } from './chinfo.js';
import { oracleHTML, oracleSig } from './oracle.js';

const five = () => ['', '', '', '', ''];
const blank = () => ({ blue: five(), red: five(), winner: '', champs: { blue: five(), red: five() }, bans: { blue: five(), red: five() }, kda: {}, newSeries: false, at: '', more: false, ai: '', aiRid: '' });
const remoteDraft = () => S.store?.data?.meta?.todayDraft || null;
let draftUpdatedAt = 0;
let draftBase = null;

function draftState(d) {
  return JSON.stringify({
    blue: d.blue, red: d.red, winner: d.winner || '',
    champs: d.champs, bans: d.bans, kda: d.kda || {},
    newSeries: !!d.newSeries, at: d.at || '', more: !!d.more, gw: !!d.gw, ai: d.ai || '', aiRid: d.aiRid || ''
  });
}

const cloneDraft = (d) => JSON.parse(JSON.stringify(d));

function mergeDraftChanges(base, local, remote) {
  const next = cloneDraft(remote || blank());
  const arr = (key, side) => {
    const b = base?.[key]?.[side] || five();
    const l = local?.[key]?.[side] || five();
    const r = remote?.[key]?.[side] || five();
    next[key] ||= {};
    next[key][side] = r.map((v, i) => (l[i] !== b[i] ? l[i] : v));
  };
  ['blue', 'red'].forEach((side) => {
    const b = base?.[side] || five(), l = local?.[side] || five(), r = remote?.[side] || five();
    next[side] = r.map((v, i) => (l[i] !== b[i] ? l[i] : v));
    arr('champs', side);
    arr('bans', side);
  });

  const scalars = ['winner', 'newSeries', 'at', 'more', 'gw', 'ai', 'aiRid']; // gw: 옛 문파전 표시(문파 기능은 없앴고, 옛 경기를 고칠 때 값만 그대로 둔다)
  scalars.forEach((k) => {
    const b = base?.[k], l = local?.[k], r = remote?.[k];
    if (l !== b) next[k] = l;
    else next[k] = r;
  });

  next.kda = { ...(remote?.kda || {}) };
  const keys = new Set([...Object.keys(base?.kda || {}), ...Object.keys(local?.kda || {}), ...Object.keys(remote?.kda || {})]);
  keys.forEach((k) => {
    if ((local?.kda || {})[k] !== (base?.kda || {})[k]) next.kda[k] = (local?.kda || {})[k] || '';
  });
  next.updatedAt = Date.now();
  return next;
}

// 라인업 초안 동기화(meta/todayDraft). 연속 입력은 한 번으로 묶고(120ms), 전송은 한 번에 하나만 보낸다.
// 보내는 동안 또 바뀌면 끝난 뒤 최신 상태로 한 번 더 보낸다. 다른 사람의 변경과는 칸 단위로 합친다(mergeDraftChanges).
let syncTimer = 0, syncBusy = false, syncAgain = false, appliedAt = -1;
function syncDraft() {
  if (edit || S.store?.mode !== 'firebase' || !draft) return;
  clearTimeout(syncTimer); syncTimer = setTimeout(pushDraft, 120);
}
async function pushDraft() {
  syncTimer = 0;
  if (syncBusy) { syncAgain = true; return; }
  if (edit || !draft) return;
  syncBusy = true;
  const local = cloneDraft(draft), base = cloneDraft(draftBase || remoteDraft() || blank());
  try {
    const merged = await S.store.tx('meta', 'todayDraft', (remote) => mergeDraftChanges(base, local, remote || blank()));
    if (merged) {
      const changedMeanwhile = draftState(draft) !== draftState(local); // 전송 중에 내가 또 고쳤으면 그 내용은 다음 전송에서 합친다
      draftBase = cloneDraft(merged); appliedAt = Number(merged.updatedAt) || 0;
      if (!changedMeanwhile) {
        const same = draftState(merged) === draftState(draft);
        draft = merged; draftUpdatedAt = appliedAt || Date.now();
        localStorage.setItem(dkey(), JSON.stringify(draft));
        if (!same) refresh();
      } else syncAgain = true;
    }
  } catch (e) {
    toast('팀 동기화 실패: ' + (e.code || e.message));
  }
  syncBusy = false;
  if (syncAgain) { syncAgain = false; pushDraft(); }
}

function applyRemoteDraft() {
  if (edit || S.store?.mode !== 'firebase') return;
  const r = remoteDraft();
  if (!r) return;
  const at = Number(r.updatedAt) || 0;
  if (draft && at === appliedAt) return; // 이미 반영한 버전: 화면을 그릴 때마다 다시 비교하지 않는다
  if (syncBusy) return; // 내 변경을 보내는 중이면 응답에서 합쳐진다
  appliedAt = at;
  const pad = (a) => [...(a || []), '', '', '', '', ''].slice(0, 5);
  const remote = {
    ...blank(), ...r, blue: pad(r.blue), red: pad(r.red),
    champs: { blue: pad(r.champs?.blue), red: pad(r.champs?.red) }, bans: { blue: pad(r.bans?.blue), red: pad(r.bans?.red) }, kda: { ...(r.kda || {}) },
  };
  if (!draft || draftState(remote) !== draftState(draft)) {
    // 아직 보내지 않은 내 변경이 있으면 원격 내용 위에 내 변경을 얹는다
    draft = draft && draftBase && syncTimer && draftState(draft) !== draftState(draftBase) ? mergeDraftChanges(draftBase, draft, remote) : remote;
    draftUpdatedAt = at || Date.now();
    localStorage.setItem(dkey(), JSON.stringify(draft));
  }
  draftBase = cloneDraft(remote);
}
const dkey = () => 'naejeon:draft:' + S.key;
let draft = null, edit = null, lastSaved = null;
const isFull = (d) => { const all = [...d.blue, ...d.red]; return all.every(Boolean) && new Set(all).size === 10; };
function D() {
  if (S.page === 'today' && S.arg[0] === 'edit') {
    const m = S.store.data.matches[S.arg[1]];
    if (m && edit?.id !== m.id) edit = { ...blank(), ...JSON.parse(JSON.stringify(m)), champs: { blue: five(), red: five(), ...m.champs }, bans: { blue: [...(m.bans?.blue || []), ...five()].slice(0, 5), red: [...(m.bans?.red || []), ...five()].slice(0, 5) }, kda: Object.fromEntries(Object.entries(m.kda || {}).map(([k, v]) => [k, v.join('/')])), at: toLocal(m.at), more: true };
    if (m) return edit;
  }
  edit = null;
  if (!draft) {
    try {
      const local = JSON.parse(localStorage.getItem(dkey()));
      draft = { ...blank(), ...(local || {}) };
      draftUpdatedAt = Number(local?.updatedAt) || 0;
    } catch {
      draft = blank();
      draftUpdatedAt = 0;
    }
  }
  applyRemoteDraft();
  return draft;
}
const keep = () => {
  if (!edit) {
    draftUpdatedAt = Date.now();
    draft.updatedAt = draftUpdatedAt;
    localStorage.setItem(dkey(), JSON.stringify(draft));
    syncDraft();
  }
  refresh();
};
const toLocal = (at) => { const d = new Date(at - new Date().getTimezoneOffset() * 6e4); return d.toISOString().slice(0, 16); };
// ai: AI 팀 나누기 기준(tj·tm·tb·min). 비어 있으면 색감 효과·연결선이 꺼진 상태(라인 지원으로 새 라인업이 들어오면 비움, 2026-12-18)
export function setDraftTeams(blue, red, ai = '') {
  D(); draft = { ...blank(), blue: [...blue, ...five()].slice(0, 5), red: [...red, ...five()].slice(0, 5), ai };
  draftUpdatedAt = Date.now(); draft.updatedAt = draftUpdatedAt;
  localStorage.setItem(dkey(), JSON.stringify(draft)); syncDraft();
}
// AI 추천 투표 결과 반영(aivote.js): 라인별 두 사람이 같으면 진영만 바꾸고(챔피언도 사람을 따라감), 다르면 그 라인을 결과대로 채운다.
// 기준(ai)과 투표 번호(aiRid)를 같이 적어, 여러 기기가 반영해도 한 번만(같은 aiRid면 그대로). sync: 공용 라인업(meta/todayDraft)에도 보냄
export function applyAiDraft(blue, red, k, rid, sync) {
  const d = D(); if (edit) return false;
  if (d.aiRid === rid && d.ai === k && LANES.every((_, i) => d.blue[i] === blue[i] && d.red[i] === red[i])) { if (sync === 'force') syncDraft(); return false; }
  LANES.forEach((_, i) => {
    if (d.blue[i] === blue[i] && d.red[i] === red[i]) return;
    if (d.blue[i] === red[i] && d.red[i] === blue[i]) { [d.blue[i], d.red[i]] = [d.red[i], d.blue[i]]; [d.champs.blue[i], d.champs.red[i]] = [d.champs.red[i], d.champs.blue[i]]; return; }
    d.blue[i] = blue[i]; d.red[i] = red[i]; d.champs.blue[i] = ''; d.champs.red[i] = '';
  });
  d.ai = k; d.aiRid = rid;
  draftUpdatedAt = Date.now(); d.updatedAt = draftUpdatedAt;
  localStorage.setItem(dkey(), JSON.stringify(d));
  if (sync) syncDraft();
  return true;
}
export const draftNow = () => D(); // aivote.js: 지금 라인업 읽기
// 리플레이 분석 결과를 입력 화면에 채운다(저장은 사용자가 확인 후 직접)
export function importDraft(x) {
  D(); draft = { ...blank(), ...x, more: true };
  localStorage.setItem(dkey(), JSON.stringify(draft));
}
// 주사위 결과 반영: 해당 라인의 블루/레드 자리에 두 사람을 넣는다
export function assignLane(i, blueId, redId) {
  const d = D();
  for (const s of ['blue', 'red']) d[s] = d[s].map((id) => (id === blueId || id === redId ? '' : id));
  d.blue[i] = blueId; d.red[i] = redId; keep();
}
export const placedIds = () => { const d = D(); return [...d.blue, ...d.red].filter(Boolean); };
const sameRoster = (m, d) => { const k = (a) => [...a].sort().join(); const a = k(m.blue), b = k(m.red), x = k(d.blue), y = k(d.red); return (a === x && b === y) || (a === y && b === x); };
function seriesFor(d) {
  if (edit) return edit.seriesId || edit.id;
  const last = S.st.matches[S.st.matches.length - 1];
  const at = d.at ? new Date(d.at).getTime() : Date.now();
  if (!d.newSeries && last && d.blue.every(Boolean) && d.red.every(Boolean) && sameRoster(last, d) && Math.abs(at - last.at) < 8 * 3600e3) return last.seriesId || last.id;
  return null;
}

page('today', {
  css: ['today'], // 화면 전용 스타일(css/p-today.css)
  keyed: true, // 라인업·점수판·결과 칸마다 바뀐 구역만 다시 그림(core.js keyedRender). 라인 지원 중 누가 누를 때마다 화면 전체를 다시 그리지 않음
  after(entering) { dgTouch(); mtAfter(entering); splitLink(); orcAfter(entering); busyBtns(); },
  render() {
    const d = D(), st = S.st, ev = evalLineup(d.blue, d.red, st);
    const sid = seriesFor(d), sr = sid && st.series.find((s) => s.id === sid);
    const any = d.blue.some(Boolean) || d.red.some(Boolean), pb = any ? Math.round(ev.pBlue * 100) : 50;
    const filled = [...d.blue, ...d.red].filter(Boolean).length;
    const full = isFull(d);
    const mt = (MT.tier = full && (edit || d.ai) ? tierOf(ev) : ''), ss = serScore(sr, d);
    // 우세 팀(점수 합이 더 높은 팀 = 예상 승률이 더 높은 팀): 10명이 다 차고 점수가 다를 때만. 차이가 클수록 빛이 진해진다(--wi 0.35~1)
    const fav = full && pb !== 50 ? (pb > 50 ? 'blue' : 'red') : '', wi = Math.min(1, Math.max(0.35, (Math.max(pb, 100 - pb) - 50) / 30));
    // 팀 합 소통(보여 주기만, 팀 짜기에는 안 씀): 고른 사람들의 합 · 몇 명이 골랐는지. 아무도 안 골랐으면 표시 안 함
    const tkSum = (ids) => { const v = ids.filter(Boolean).map((id) => talkOf(id)).filter(Boolean); return v.length ? `<em class="sb-tk" title="소통 합(과묵 1 · 조용 2 · 수다 3 · 샷콜러 4) · ${v.length}명이 고름">${ic('mic', 'ie')}<span class="sb-tl">소통</span><b class="mono">${v.reduce((a, b) => a + b, 0)}</b><span class="sb-tn">· ${v.length}명</span></em>` : ''; };
    const slot = (side, i) => {
      const id = d[side][i], l = LANES[i], s = st.P[id];
      const ch = d.champs[side][i], art = ch && artUrl(ch) ? ` art" style="--img:url('${artUrl(ch)}')` : '';
      const champ = `<button class="sl-champ" data-a="tChamp" data-s="${side}" data-i="${i}" title="챔피언 선택 (선택 사항)">${ch ? champIcon(ch) : `<span class="ci plus">${ic('plus')}</span>`}</button>`;
      if (!s) return `<div class="slot ${side} emp${art}" data-ds="${side}" data-di="${i}">${champ}<button class="sl-body" data-a="tSlot" data-s="${side}" data-i="${i}"><span>${ic('plus')}${LANE_NAME[l]}<em class="m-hide"> 선수 선택</em></span></button><i class="sl-ghost" aria-hidden="true">${LANE_ICON[l]}</i></div>`;
      const ln = s.lanes[l], off = s.mainLane !== l;
      return `<div class="slot ${side}${art}" data-ds="${side}" data-di="${i}">${champ}<button class="sl-body" data-a="tSlot" data-s="${side}" data-i="${i}">
        <span class="sl-top"><b>${gname(id, s.name)}</b>${(() => { const t = talkOf(id); return t ? talkIcon(t, 'sl-talk') : ''; })()}${off ? `<i class="off" title="주라인은 ${LANE_NAME[s.mainLane]}">${LANE_ICON[s.mainLane]}오프</i>` : '<i class="main">주라인</i>'}</span>
        <span class="sl-meta"><span>${LANE_NAME[l]} ${ln.g ? `${pct(ln.w, ln.g)}% · ${ln.g}판` : '기록 없음'}</span><span class="mono">MMR ${Math.round(s.mmr)}</span>${dots(s.recent)}${todayG(s) ? `<em class="sl-tg" title="오늘 뛴 판수">오늘 ${todayG(s)}판</em>` : ''}</span>
      </button><span class="sl-score mono" data-a="tWhy" data-s="${side}" data-i="${i}" role="button" tabindex="0" title="점수 근거 보기">${(+s.p.scores?.[l] || 0).toFixed(1)}</span></div>`;
    };
    // 2026-12-16: 위쪽 팀 칸의 승리 버튼 → 확인 창 → 바로 저장(스크롤 없이). 밴·KDA·시간은 입력하지 않음(경기 수정 화면은 아래 결과 칸 그대로)
    const winBtn = (side) => (edit ? '' : `<button class="sb-win ${side}" data-a="tWinSave" data-w="${side}" ${full ? '' : 'disabled'} title="${full ? `${side === 'blue' ? '블루' : '레드'} 승리로 경기 결과 저장(확인 창이 한 번 떠요)` : '10명을 모두 배치하면 저장할 수 있어요'}">${ic('rank')}${side === 'blue' ? '블루' : '레드'} 승리</button>`);
    const duo = (side) => { const b = bestDuo(d[side], st); return b ? `<span class="${side}">${gname(b.a)} + ${gname(b.b)} <b class="mono">${pct(b.w, b.g)}%</b> <small>${b.g}판</small></span>` : `<span class="mut">${side === 'blue' ? '블루' : '레드'} — 함께한 기록 부족</span>`; };
    return `<div class="h2row td-h" data-k="hd"><h1>${ic('today')}${edit ? `경기 수정 <span class="mono">#${st.MI[edit.id]?.no ?? ''}</span>` : '팀 구성하기'}</h1><span class="tag ${full ? 'ok' : ''}">${filled}/10 배치</span>${mt ? `<span class="mt-tag mt-${mt}" title="${MTT[mt].tip}"><em>${MTT[mt].k}</em>${MTT[mt].ko}</span>` : ''}<span class="grow"></span><span class="td-acts">
      ${edit ? '<a class="btn" href="#/matches">취소</a>' : `<button class="btn gold ai-btn${full && !d.ai ? ' ai-nudge' : ''}${d.ai ? ' ai-set' : ''}" data-a="tAi" ${full ? '' : 'disabled'} title="${full ? '접속자 모두에게 AI 추천 창이 열려요: 기준 4가지(탑·정글 / 탑·미드 / 탑·바텀 / 점수 최소차)로 함께 투표 → 연 사람이 확정(45초가 지나면 가장 많이 고른 기준)' : '10명을 모두 배치하면 쓸 수 있어요'}">${ic('bolt')}AI<span class="m-hide"> ${d.ai ? '· ' + (AI_SHORT[d.ai] || '추천') : '추천'}</span></button>${full && !d.ai ? '<span class="ai-tip" aria-hidden="true">기준을 골라 팀을 나눠 보세요</span>' : ''}<button class="btn gold gbtn ${boardLive() ? 'bd-on' : ''}" data-a="tBoard" title="라인 지원: 모두 함께 원하는 라인 고르기 → 몰린 라인은 추첨">${ic('users')}<span><span class="n-hide">라인 </span>${boardLive() ? '지원 중' : '지원'}</span></button><button class="btn gold" data-a="tDice">${ic('dice')}<span class="n-hide">라인 </span>주사위</button><span class="td-sub"><button class="btn td-mini" data-a="tSwap" title="블루·레드 진영 교체" aria-label="진영 교체">${ic('swap')}<span class="td-mt">진영 교체</span></button><button class="btn td-mini td-clr" data-a="tClear" title="라인업과 입력 내용 비우기" aria-label="비우기">${ic('trash')}<span class="td-mt">비우기</span></button></span><button class="btn td-mini td-more${full && !d.ai ? ' ai-nudge' : ''}" data-a="tMenu" aria-label="더 보기" title="AI 추천 · 진영 교체 · 비우기">⋯</button>`}</span></div>
    <section class="arena">
      <div class="scorebar" data-k="sb" style="--wi:${fav ? wi.toFixed(2) : 0}"><div class="sb blue${fav === 'blue' ? ' fav' : ''}">${fav === 'blue' ? FAV_RING : ''}<small>BLUE TEAM</small><b class="mono" data-live="bs" title="팀 점수 = 다섯 명 라인 점수 합(바텀도 원딜·서폿 그대로 더함)">${ev.bs.toFixed(1)}</b><span><em class="sb-hap">5명 합</em><i class="sb-dot"> · </i>평균 MMR ${ev.mmrB ? Math.round(ev.mmrB) : '—'}</span>${tkSum(d.blue)}${winBtn('blue')}</div>
        <div class="sb-mid">${winRing(pb, full, any, filled, wi)}${mt ? mtIn(mt) : ''}${ss ? `<i class="sb-vs ser" title="이 시리즈(같은 열 명) ${ss.n}판 결과 · 다음은 ${ss.n + 1}번째 판" aria-label="시리즈 블루 ${ss.b} 대 레드 ${ss.r}"><b class="${ss.b > ss.r ? 'lead' : ''}">${ss.b}</b><span>:</span><b class="${ss.r > ss.b ? 'lead' : ''}">${ss.r}</b></i>` : '<i class="sb-vs" aria-hidden="true">VS</i>'}</div>
        <div class="sb red${fav === 'red' ? ' fav' : ''}">${fav === 'red' ? FAV_RING : ''}<small>RED TEAM</small><b class="mono" data-live="rs" title="팀 점수 = 다섯 명 라인 점수 합(바텀도 원딜·서폿 그대로 더함)">${ev.rs.toFixed(1)}</b><span><em class="sb-hap">5명 합</em><i class="sb-dot"> · </i>평균 MMR ${ev.mmrR ? Math.round(ev.mmrR) : '—'}</span>${tkSum(d.red)}${winBtn('red')}</div></div>
      <div class="prob" data-k="pb"><i style="width:${pb}%"></i></div>
      ${(() => { // 2026-12-15: 원딜·서폿은 '바텀' 하나로 비교(두 사람 점수 평균의 차이 = 합 ÷ 2, 우위 빛도 하나). 블루·레드 각각 한 칸(바텀 점수 크게 · 두 사람 점수 작게), 자리·드래그는 그대로
        const gtxt = (g, both, nm) => `<small class="${both ? (g > 0 ? 'blue' : g < 0 ? 'red' : '') : ''} mono">${both ? (g === 0 ? 'EVEN' : (g > 0 ? '◀ ' : '') + Math.abs(g).toFixed(1) + (g < 0 ? ' ▶' : '')) : nm}</small>`;
        const adv = (g, both) => (both && g ? `<i class="ladv ${g > 0 ? 'blue' : 'red'}" style="--a:${Math.min(1, Math.abs(g) / sk(12)).toFixed(2)}" aria-hidden="true"></i>` : '');
        const row = (x, i, mid, k) => `<div class="lrow" data-k="${k}" style="--d:${i};--lc:${LANE_COLOR[x.lane]}">${slot('blue', i)}<div class="lmid">${mid}</div>${slot('red', i)}${adv(x.bs - x.rs, x.b && x.r)}</div>`;
        const top3 = ev.lanes.slice(0, 3).map((x, i) => row(x, i, `<span class="lm-ic">${LANE_ICON[x.lane]}</span>${gtxt(x.bs - x.rs, x.b && x.r, LANE_NAME[x.lane])}`, 'l' + i)).join('');
        const [A, U] = [ev.lanes[3], ev.lanes[4]], bg = (A.bs + U.bs - (A.rs + U.rs)) / 2, bboth = !!(A.b && A.r && U.b && U.r);
        const bv = (a, b) => (a.b || b.b ? `<b class="mono">${((a.bs + b.bs) / 2).toFixed(1)}</b>` : '<b class="mono mut">—</b>'), bx = A.b || U.b, rx = A.r || U.r;
        const box = (side) => { const sc = side === 'blue' ? bv({ b: A.b, bs: A.bs }, { b: U.b, bs: U.bs }) : bv({ b: A.r, bs: A.rs }, { b: U.r, bs: U.rs }); // 한 칸: 머리에 바텀 점수(원딜·서폿 평균) 크게, 안의 두 사람 점수는 작게
          return `<div class="lb-box ${side}${(side === 'blue' ? bx : rx) ? '' : ' none'}"><div class="lb-tot" title="바텀 점수 = 원딜·서폿 평균(팀 점수 합에는 두 사람 점수가 그대로 들어감)"><em>바텀 평균</em>${sc}</div>${slot(side, 3)}${slot(side, 4)}</div>`; };
        return top3 + `<div class="lrow lbot" data-k="lb" style="--d:3;--lc:${LANE_COLOR.adc};--lc2:${LANE_COLOR.sup}">${box('blue')}<div class="lmid lb-mid" title="바텀 점수(원딜·서폿 평균): 블루 ${((A.bs + U.bs) / 2).toFixed(1)} · 레드 ${((A.rs + U.rs) / 2).toFixed(1)}"><span class="lm-ic">${LANE_ICON.adc}</span><span class="lm-ic" style="--lc:${LANE_COLOR.sup}">${LANE_ICON.sup}</span>${gtxt(bg, bboth, '바텀')}</div>${box('red')}${adv(bg, bboth)}</div>`;
      })()}
      ${anaHTML(ev, st, d)}
      <div class="syn" data-k="syn"><small>SYNERGY</small>${duo('blue')}<i>VS</i>${duo('red')}${mt ? `<button class="mt-snd" data-a="tMtSnd" title="균형·접전·우세·도전 효과음 켜기·끄기" aria-label="연출 효과음" aria-pressed="${mtMuted() ? 'false' : 'true'}">${ic(mtMuted() ? 'mute' : 'sound')}</button>` : ''}</div>
    </section>

    ${edit ? `<div class="sec-h" data-k="rh"><h2>${ic('rank')}경기 결과 기록</h2>${edit ? '' : sr ? `<span class="tag ok">시리즈 ${sr.ms.length + 1}번째 판</span><span class="mut sm">피어리스: 사용된 챔피언 ${Object.keys(seriesUsed(sid)).length}개 잠김</span><label class="mini"><input type="checkbox" data-c="tNew" ${d.newSeries ? 'checked' : ''}> 새 시리즈로 시작</label>` : '<span class="tag">새 시리즈 1번째 판</span>'}</div>
    <div class="panel" data-k="rp">
      <div class="winrow"><button class="wbtn blue ${d.winner === 'blue' ? 'on' : ''}" data-a="tWin" data-w="blue"><small>BLUE</small>블루 승리</button><button class="wbtn red ${d.winner === 'red' ? 'on' : ''}" data-a="tWin" data-w="red"><small>RED</small>레드 승리</button></div>
      <button class="btn block ghost" data-a="tMore">${d.more ? '밴 · KDA · 시간 접기' : '밴 · KDA · 경기 시간 입력 (선택)'}</button>
      ${d.more ? `<div class="more">
        ${['blue', 'red'].map((s) => `<div class="banrow"><small>${s === 'blue' ? 'BLUE BAN' : 'RED BAN'}</small>${d.bans[s].map((b, i) => `<button class="sl-champ" data-a="tBan" data-s="${s}" data-i="${i}">${b ? champIcon(b) : `<span class="ci plus">${ic('plus')}</span>`}</button>`).join('')}</div>`).join('')}
        <div class="kda">${['blue', 'red'].map((s) => `<div>${d[s].map((id, i) => (id ? `<label><span>${LANE_ICON[LANES[i]]} ${pname(id)}</span><input class="inp xs2 mono" id="kda-${id}" inputmode="numeric" placeholder="K/D/A" value="${esc(d.kda[id] || '')}" data-c="tKda" data-id="${id}"></label>` : '')).join('')}</div>`).join('')}</div>
        <label class="mini">경기 시간 <input class="inp" type="datetime-local" value="${esc(d.at)}" data-c="tAt"> <span class="mut">비우면 지금 시각</span></label>
      </div>` : ''}
      <button class="btn pri block big" data-a="tSave">${edit ? '수정 내용 저장' : '경기 결과 저장'}</button>
    </div>` : ''}
    ${lastSaved && !edit && S.st.MI[lastSaved] ? `<div class="sec-h"><h2>방금 기록한 경기</h2><span class="grow"></span>${kakaoBtn('match', lastSaved)}</div>${matchCard(S.store.data.matches[lastSaved])}` : ''}`;
  },
});

// 예상 승률 원형 그래프: 바깥 금테 + 눈금, 블루·레드 두 호. 가운데에는 승률이 더 높은 팀의 승률을 보여 주고 그 팀의 호를 빛나게 한다.
// 10명이 다 차야 빛나는 효과와 '○○ 예상 승률'을 표시하고, 배치 중에는 흐리게 지금까지의 예상만 보여 준다.
const RC = 2 * Math.PI * 50; // 호의 둘레(반지름 50)
// 우세 팀 점수판 테두리를 따라 도는 빛(바깥 틀이 테두리 모양으로 자르고, 안쪽 빛 판만 회전 → 그래픽 카드가 처리)
const FAV_RING = '<i class="sb-ring" aria-hidden="true"><i></i></i>';

// ---------- 분석 칸: ORACLE 예측 엔진(2026-12-18, js/oracle.js · 예전 팀 컨셉·컬러·방향 카드를 대신) ----------
// 열 명이 다 차면 '분석 터미널' 연출(로그 → 승률 바 → 팀별 승리 플랜). 위 칸의 색감 효과(MT)가 끝난 뒤에 시작하고, 라인 지원·AI 추천 투표 창이 떠 있으면 닫힌 뒤.
// 같은 라인업(+AI 기준)은 한 번만 연출, 다른 화면에서 들어오면 색감 효과처럼 다시. 가벼운 모드·동작 줄이기는 연출 없이 결과만
const ORC = { done: '', run: '', t: 0, t2: 0, t3: 0 };
const orcSet = (sig) => { const [a, ai] = String(sig).split('/'); return a.split(',').sort().join() + '/' + ai; }; // 진영과 상관없는 열 명 + AI 기준
const orcSwap = (sig) => !!ORC.done && ORC.done !== sig && orcSet(ORC.done) === orcSet(sig); // 연출을 마친 라인업에서 진영만 바뀜
const orcQuiet = () => document.body.classList.contains('lite') || NP_RM();
function anaHTML(ev, st, d) {
  const full = isFull(d), sig = oracleSig(d);
  return oracleHTML(st, d, ev, full, ORC.done === sig || orcSwap(sig) || orcQuiet() ? 'done' : 'idle');
}
function orcAfter(entering) {
  const el = document.querySelector('#main .orc');
  if (entering) { clearTimeout(ORC.t); clearTimeout(ORC.t2); ORC.run = ''; if (!orcQuiet()) ORC.done = ''; }
  if (!el || el.classList.contains('wait')) { clearTimeout(ORC.t); ORC.run = ''; return; }
  const sig = el.dataset.sig, set = (k) => { el.classList.remove('idle', 'run', 'done'); el.classList.add(k); };
  // 진영 교체: 같은 열 명이면 터미널을 다시 돌리지 않고, 두 플랜이 자리를 바꿔 들어오는 짧은 전환(0.8초)
  if (!entering && !orcQuiet() && orcSwap(sig)) {
    ORC.done = sig; set('done'); clearTimeout(ORC.t3);
    el.classList.remove('swp'); void el.offsetWidth; el.classList.add('swp');
    ORC.t3 = setTimeout(() => document.querySelector('#main .orc.swp')?.classList.remove('swp'), 1700); return;
  }
  if (orcQuiet() || ORC.done === sig) { ORC.done = sig; set('done'); return; }
  if (entering && el.classList.contains('done')) set('idle');
  if (ORC.run === sig) { if (!el.classList.contains('run') && !ORC.t) set('done'); return; } // 연출 중에 칸이 새로 그려졌으면 결과만
  clearTimeout(ORC.t); clearTimeout(ORC.t2); ORC.run = sig;
  if (boardUp()) { ORC.run = ''; return; } // 창이 닫히면 MutationObserver가 다시 부름
  const wait = Math.max(0, MT.endAt - performance.now()) + 250; // 색감 효과가 끝난 뒤
  ORC.t = setTimeout(() => {
    ORC.t = 0;
    const e = document.querySelector('#main .orc');
    if (!e || e.dataset.sig !== sig || ORC.run !== sig) return;
    e.classList.remove('idle', 'done'); void e.offsetWidth; e.classList.add('run');
    ORC.t2 = setTimeout(() => { ORC.done = sig; ORC.run = ''; const x = document.querySelector('#main .orc'); if (x?.dataset.sig === sig) { x.classList.remove('idle', 'run'); x.classList.add('done'); } }, 4300);
  }, wait);
}

// ---------- 시리즈 점수판: 같은 열 명이 이어서 하는 판들의 승수(지금 블루 자리에 선 다섯 명 기준, 진영을 바꿔도 팀을 따라감) ----------
function serScore(sr, d) {
  if (!sr || !sr.ms.length) return null;
  const k = (a) => [...a].sort().join(), kb = k(d.blue); let b = 0, r = 0;
  for (const m of sr.ms) { if (!m.winner) continue; const same = k(m.blue) === kb; ((m.winner === 'blue') === same) ? b++ : r++; }
  return { b, r, n: sr.ms.length };
}

// ---------- 균형·접전·도전 연출(2026-12-14, 옛 정마대전 연출을 점수 차 기준으로) ----------
// 10명이 다 차면 팀 점수 합 차이로 단계를 정한다. 0점 = 균형(흰·검 고요), MT_CLOSE 이하 = 접전(정마대전 매화·마교), 그 사이 = 우세(연노랑·연주황 햇살), MT_CHAL 이상 = 도전(사파이어·루비 열기).
// 단계가 바뀌면 두 한자가 양쪽에서 날아와 예상 승률 원 가운데서 부딪히고, 부딪히는 순간(MT_HIT, 빛이 폭발하는 때) 화면 색(#main data-mt)·분위기 입자가 함께 바뀐다.
// 라인업은 모두가 같이 보므로(meta/todayDraft) 접속자 모두 같은 때 바뀐다. 라인 지원 창이 떠 있는 동안은 미뤘다가 창이 닫히면 진행(board.js 라인업 확인 → 모두 같이 닫힘)
// 2026-12-18: 라인업에 AI 기준(draft.ai)이 있어야 단계·색감 효과가 켜진다(라인 지원으로 막 들어온 라인업은 꺼진 채, AI 추천 투표가 확정되는 순간 모두 같이 연출 — aivote.js). 경기 수정 화면은 항상
// 문턱은 20점 만점 때 3·10점 → 최대 점수에 맞춰 늘림(sk). 2026-12-15: 관리 화면에서 바꿀 수 있음(meta/settings.mtClose·mtChal, 정할 때의 최대 점수 mtSm 기준)
// 2026-12-15: 접전과 도전 사이(예전엔 연출 없음)에 '우세(優勢)' 단계 추가 — 연노랑·연주황 햇살
const MT_HIT = 900, MT_LEN = 4700; // 2026-12-22: 부딪히기 전 빛이 모이는 시간을 두고(0.54 → 0.9초) 전체를 길게(2.7 → 4.7초)
let MT_CLOSE = 3, MT_CHAL = 10;
const mtSync = () => { ({ close: MT_CLOSE, chal: MT_CHAL } = mtLimits(settings())); };
const MTT = {
  even: { k: '均衡', a: '均', b: '衡', ko: '균형', sub: '고요한 저울', tip: '두 팀 점수 합이 똑같아요' },
  close: { k: '接戰', a: '接', b: '戰', ko: '접전', sub: '한 끗 차이', get tip() { mtSync(); return `두 팀 점수 차이가 ${MT_CLOSE}점 이하예요`; } },
  lead: { k: '優勢', a: '優', b: '勢', ko: '우세', sub: '기울어진 햇살', get tip() { mtSync(); return `두 팀 점수 차이가 ${MT_CLOSE}점 초과 ${MT_CHAL}점 미만이에요`; } },
  chal: { k: '挑戰', a: '挑', b: '戰', ko: '도전', sub: '뜨거운 도전', get tip() { mtSync(); return `두 팀 점수 차이가 ${MT_CHAL}점 이상이에요 · 약팀의 도전!`; } },
};
function tierOf(ev) { mtSync(); const g = Math.abs(ev.bs - ev.rs); return g < 0.05 ? 'even' : g <= MT_CLOSE ? 'close' : g >= MT_CHAL ? 'chal' : 'lead'; }
const mtBits = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
// 테두리 빛 흐름(2026-12-15, 모든 단계): 팀 구성 칸 테두리를 따라 두 빛줄기(단계 색 --mta·--mtb)가 서로 반대편에서 한 바퀴씩 돈다. 선명한 선 + 옅고 넓은 번짐 두 겹
const MT_EDGE = '<i class="mt-edge"></i><i class="mt-edge soft"></i>';
const MT_FX = {
  even: `<i class="mt-axis"></i>${mtBits(3, () => '<i class="mt-rip"></i>')}${mtBits(14, (i) => `<i class="mt-mote" style="left:${(i * 37 + 6) % 94}%;top:${(i * 53 + 12) % 86}%;animation-duration:${(5 + (i % 4) * 1.3).toFixed(1)}s;animation-delay:-${((i * 1.9) % 7).toFixed(1)}s"></i>`)}`,
  close: `<div class="mt-half l">${mtBits(14, (i) => `<i class="mt-petal" style="left:${(i * 37 + 5) % 96}%;animation-duration:${(7 + ((i * 5) % 6)).toFixed(1)}s;animation-delay:-${((i * 2.3) % 9).toFixed(1)}s;--sp:${(2.6 + ((i * 3) % 4) * 0.5).toFixed(1)}s;--s:${(0.7 + ((i * 3) % 5) * 0.12).toFixed(2)}"></i>`)}</div><div class="mt-half r">${mtBits(12, (i) => `<i class="mt-spark" style="left:${(i * 41 + 9) % 94}%;animation-duration:${(4.5 + ((i * 3) % 5) * 0.6).toFixed(1)}s;animation-delay:-${((i * 1.7) % 6).toFixed(1)}s;--sp:${(1.8 + ((i * 2) % 3) * 0.4).toFixed(1)}s;--s:${(0.6 + ((i * 7) % 5) * 0.15).toFixed(2)}"></i>`)}${mtBits(3, (i) => `<b class="mt-mist" style="left:${[8, 42, 70][i]}%;animation-duration:${[9, 11, 13][i]}s;animation-delay:-${[0, 4, 8][i]}s"></b>`)}</div>`,
  lead: `<i class="mt-glow"></i>${mtBits(5, (i) => `<i class="mt-ray" style="left:${[14, 32, 50, 68, 86][i]}%;--r:${[-18, -8, 0, 8, 18][i]}deg;animation-delay:-${(i * 1.7).toFixed(1)}s"></i>`)}${mtBits(14, (i) => `<i class="mt-sun ${i % 2 ? 'o' : 'y'}" style="left:${(i * 37 + 4) % 95}%;animation-duration:${(7 + ((i * 3) % 5) * 0.9).toFixed(1)}s;animation-delay:-${((i * 1.9) % 8).toFixed(1)}s;--sp:${(2.4 + ((i * 2) % 4) * 0.5).toFixed(1)}s;--s:${(0.6 + ((i * 7) % 5) * 0.14).toFixed(2)}"></i>`)}`,
  chal: `<i class="mt-heat l"></i><i class="mt-heat r"></i>${mtBits(15, (i) => { const c = i % 5 === 4 ? 'g' : i % 2 ? 'r' : 'b', x = c === 'g' ? 44 + ((i * 7) % 12) : c === 'b' ? (i * 23 + 3) % 42 : 56 + ((i * 29) % 42); return `<i class="mt-ember ${c}" style="left:${x}%;animation-duration:${(3.6 + ((i * 3) % 5) * 0.55).toFixed(1)}s;animation-delay:-${((i * 1.3) % 5).toFixed(1)}s;--s:${(0.6 + ((i * 7) % 5) * 0.15).toFixed(2)}"></i>`; })}`,
};
const MT_BURST = mtBits(18, (i) => `<i class="${i % 2 ? 'b' : 'a'}${i % 3 ? '' : ' far'}" style="transform:rotate(${i * 20 + (i % 3) * 6}deg)"></i>`);
// 성립 순간 연출 칸: 예상 승률 원 칸(.sb-mid) 안에 있어 원 가운데서 부딪힘. 자기 단계 색을 스스로 가진다(경기장 색은 부딪힌 뒤 바뀜)
const mtIn = (t) => `<div class="mtin mt-${t}" aria-hidden="true"><b class="mti-a">${MTT[t].a}</b><b class="mti-b">${MTT[t].b}</b><i class="mti-flash"></i><i class="mti-ring"></i><i class="mti-ring r2"></i><span class="mti-burst">${MT_BURST}</span><span class="mti-t"><b>${MTT[t].k}</b><small>${MTT[t].sub}</small></span></div>`;
// tier: 지금 라인업의 단계 · k: 마지막으로 연출을 시작한 단계 · shown: 화면 색이 지금 바뀌어 있는 단계 · wait: 라인 지원 창 때문에 미룬 중 · cue: 다음 연출은 소리도(모두 같이 닫힘)
const MT = { tier: '', k: '', shown: '', t: 0, h: 0, font: false, wait: false, cue: false, endAt: 0 }; // endAt: 색감 연출이 끝나는 시각(performance.now 기준, 분석 터미널이 그 뒤에 시작)
export function mtCue() { MT.cue = true; }
// AI 추천 확정(aivote.js): 같은 단계여도 연출을 처음부터 다시(효과음 포함)
export function mtReplay() { MT.k = ''; MT.cue = true; }
export function tierOfGap(g) { mtSync(); g = Math.abs(g); return g < 0.05 ? 'even' : g <= MT_CLOSE ? 'close' : g >= MT_CHAL ? 'chal' : 'lead'; }
export const tierName = (t) => MTT[t] || null;
const mtMuted = () => { try { return localStorage.getItem('naejeon:mtmute') === '1'; } catch { return false; } };
act('tMtSnd', (d, el) => { const m = !mtMuted(); try { localStorage.setItem('naejeon:mtmute', m ? '1' : '0'); } catch {} el.innerHTML = ic(m ? 'mute' : 'sound'); el.setAttribute('aria-pressed', m ? 'false' : 'true'); if (!m) mtSound(MT.tier || 'even'); toast(m ? '연출 효과음을 껐어요' : '연출 효과음을 켰어요'); });
const boardUp = () => !!document.querySelector('#modal.on .lp, #modal.on .av'); // 라인 지원 창·AI 추천 투표 창
// 라인 지원 창이 닫히면(라인업 확인·Esc 등 어떤 방법이든) 미뤄 둔 연출을 진행
new MutationObserver(() => { if (!boardUp() && S.page === 'today') { if (MT.wait) { MT.wait = false; mtAfter(false); } orcAfter(false); } }).observe(document.getElementById('modal'), { attributes: true, attributeFilter: ['class'] });
// 화면 색·분위기 입자를 단계 k로 바꾼다. fade: 새 입자를 서서히(부딪히는 순간), 아니면 바로(다시 그린 뒤 맞춤)
function mtApply(k, fade) {
  const main = document.getElementById('main'), a = main.querySelector('.arena'); if (!a || S.page !== 'today') return;
  MT.shown = k;
  if (k) main.dataset.mt = k; else delete main.dataset.mt;
  a.classList.remove('mt', 'mt-even', 'mt-close', 'mt-lead', 'mt-chal'); if (k) a.classList.add('mt', 'mt-' + k);
  const olds = [...a.querySelectorAll(':scope>.mtfx')];
  if (fade) olds.forEach((o) => { o.classList.add('out'); setTimeout(() => o.remove(), 1450); }); else olds.forEach((o) => o.remove());
  if (!k) return;
  a.insertAdjacentHTML('afterbegin', `<div class="mtfx${fade ? ' fresh' : ''}" data-k="${k}" aria-hidden="true">${MT_EDGE}${MT_FX[k]}</div>`);
  if (fade) { const f = a.firstElementChild; requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('fresh'))); }
}
// 2026-12-16 팀 나누기 기준 연결선: 라인업의 AI 기준(draft.ai, 2026-12-18부터 AI 추천 투표로 정함)이 묶음 기준(tj·tm·tb)이고 10명이 다 찼을 때, 그 기준의 두 묶음(예: 탑+바텀 / 정글+미드)
// 중 각 팀이 강한 묶음의 두 칸을 팀 색으로 빛내고, 팀 바깥쪽 가장자리로 두 칸을 잇는 빛나는 선(흐르는 빛 점 + 처음 한 번 그려지는 연출)을 긋는다.
// 지금 라인업(손으로 바꾼 것 포함)으로 매번 계산. 한 팀이 두 묶음 다 강하면 그 팀의 더 강한 묶음 하나만. 세기는 항상 같음
const SP = { sig: '', ro: null };
const SP_ROW = { top: 0, jg: 1, mid: 2, bot: 3 };
function splitPlan() {
  const d = D(), st = S.st, k = AI_SPLITS[d.ai] ? d.ai : '';
  if (!k || !isFull(d)) return null;
  const ev = evalLineup(d.blue, d.red, st), L = ev.lanes;
  const u = (g, side) => { const f = side === 'blue' ? 'bs' : 'rs'; return g === 'bot' ? (L[3][f] + L[4][f]) / 2 : L[SP_ROW[g]][f]; };
  const df = AI_SPLITS[k].map((G) => G.reduce((a, g) => a + u(g, 'blue') - u(g, 'red'), 0));
  const side = (x) => (x > 0 ? 'blue' : x < 0 ? 'red' : '');
  const s0 = side(df[0]), s1 = side(df[1]);
  const out = [];
  if (s0 && s1 && s0 === s1) { const i = Math.abs(df[0]) >= Math.abs(df[1]) ? 0 : 1; out.push({ side: s0, g: AI_SPLITS[k][i] }); }
  else { if (s0) out.push({ side: s0, g: AI_SPLITS[k][0] }); if (s1) out.push({ side: s1, g: AI_SPLITS[k][1] }); }
  return out.length ? out : null;
}
const spCell = (a, side, g) => (g === 'bot' ? a.querySelector(`.lrow.lbot .lb-box.${side}`) : a.querySelector(`.lrow[data-k="l${SP_ROW[g]}"] .slot.${side}`));
function splitLink() {
  const main = document.getElementById('main'), a = main.querySelector('.arena');
  if (!a) { SP.ro?.disconnect(); SP.ro = null; SP.sig = ''; return; }
  a.querySelectorAll('.sp-on').forEach((e) => e.classList.remove('sp-on'));
  const plan = splitPlan();
  let svg = a.querySelector(':scope>svg.sp-link');
  if (!plan) { svg?.remove(); a.querySelector(':scope>.sp-mvw')?.remove(); SP.ro?.disconnect(); SP.ro = null; SP.sig = ''; return; }
  const sig = plan.map((p) => p.side + p.g.join('')).join('|');
  let fresh = sig !== SP.sig; SP.sig = sig;
  if (!svg) { svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'sp-link'); svg.setAttribute('aria-hidden', 'true'); a.appendChild(svg); }
  // 흐르는 빛 점은 SVG 선 그림(번짐 필터 2겹)을 매 프레임 다시 그리지 않도록 선 위를 달리는 작은 점(offset-path)으로 따로 둔다(2026-12-17 점검)
  let mvw = a.querySelector(':scope>.sp-mvw'); if (!mvw) { mvw = document.createElement('div'); mvw.className = 'sp-mvw'; mvw.setAttribute('aria-hidden', 'true'); a.appendChild(mvw); }
  plan.forEach((p) => p.g.forEach((g) => spCell(a, p.side, g)?.classList.add('sp-on')));
  const draw = () => {
    const ar = a.getBoundingClientRect(); if (!ar.width) return;
    svg.setAttribute('viewBox', `0 0 ${ar.width} ${ar.height}`); svg.setAttribute('width', ar.width); svg.setAttribute('height', ar.height);
    const gap = ar.width < 520 ? 6 : 10;
    const html = plan.map((p) => {
      const [c1, c2] = p.g.map((g) => spCell(a, p.side, g)?.getBoundingClientRect()); if (!c1 || !c2) return '';
      const bl = p.side === 'blue', ex = bl ? Math.min(c1.left, c2.left) - ar.left : Math.max(c1.right, c2.right) - ar.left;
      const xo = bl ? Math.max(3, ex - gap) : Math.min(ar.width - 3, ex + gap), dir = bl ? -1 : 1;
      const y1 = c1.top + c1.height / 2 - ar.top, y2 = c2.top + c2.height / 2 - ar.top, r = Math.min(8, Math.abs(xo - ex) - 1, Math.abs(y2 - y1) / 2), sy = y2 > y1 ? 1 : -1;
      const x1 = (bl ? c1.left : c1.right) - ar.left, x2 = (bl ? c2.left : c2.right) - ar.left;
      const dd = `M${x1.toFixed(1)} ${y1.toFixed(1)}H${(xo - dir * r).toFixed(1)}Q${xo.toFixed(1)} ${y1.toFixed(1)} ${xo.toFixed(1)} ${(y1 + sy * r).toFixed(1)}V${(y2 - sy * r).toFixed(1)}Q${xo.toFixed(1)} ${y2.toFixed(1)} ${(xo - dir * r).toFixed(1)} ${y2.toFixed(1)}H${x2.toFixed(1)}`;
      const c = `var(--${p.side})`;
      return `<g class="sp-g ${p.side}" style="--spc:${c}"><path class="sp-halo" d="${dd}" pathLength="100"/><path class="sp-line" d="${dd}" pathLength="100"/><path class="sp-dot" d="${dd}" pathLength="100"/><circle class="sp-end" cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="2.6"/><circle class="sp-end" cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="2.6"/></g>`;
    }).join('');
    // 같은 자리면 그대로 둔다(흐르는 빛 점이 처음부터 다시 돌지 않게). 새로 생긴 연결이면 한 번 그려지는 연출
    if (html === svg.dataset.h && !fresh) return;
    svg.dataset.h = html; svg.innerHTML = html; svg.classList.toggle('draw', fresh);
    mvw.innerHTML = [...svg.querySelectorAll('.sp-g')].map((g) => `<i class="sp-mv ${g.classList[1]}" style="offset-path:path('${g.querySelector('.sp-dot').getAttribute('d')}');--spc:var(--${g.classList[1]})"></i>`).join('');
    mvw.classList.toggle('draw', fresh); fresh = false;
  };
  // 화면에 막 들어온 때는 줄마다 아래에서 떠오르는 연출(#main.enter의 rise, 0.5초+줄별 지연) 중이라 칸 위치가 아직 아래에 있다.
  // 그때 그으면 휴대폰·다른 화면에서 넘어온 사람의 선 끝이 칸 가운데보다 14px쯤 아래에 남는다(2026-12-17 점검) → 떠오르기가 끝난 뒤에 긋는다
  const rising = document.getAnimations?.().filter((x) => x.animationName === 'rise' && x.playState !== 'finished' && x.effect?.target && (a.contains(x.effect.target) || x.effect.target.contains(a))) || [];
  let wait = rising.length > 0;
  if (wait) Promise.all(rising.map((x) => x.finished.catch(() => {}))).then(() => { wait = false; if (a.isConnected && svg.isConnected) draw(); });
  else draw();
  // 창 크기·글자 줄바꿈으로 칸 위치가 바뀌면 선만 다시 긋는다(그리는 연출은 처음 한 번만)
  SP.ro?.disconnect();
  SP.ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (!wait && a.isConnected && svg.isConnected) draw(); }) : null;
  SP.ro?.observe(a);
}
function mtAfter(entering) {
  const main = document.getElementById('main'), a = main.querySelector('.arena');
  if (entering) { clearTimeout(MT.t); clearTimeout(MT.h); cineOff(); MT.k = ''; MT.shown = ''; delete main.dataset.mt; } // 다른 화면에서 들어오면 처음부터(색은 부딪히는 순간에)
  if (!a) return;
  if (glOk()) setTimeout(() => { if (S.page === 'today' && glOk()) glWarm(); }, 700); // 연출 도구를 미리 준비(첫 연출부터 끊기지 않게)
  if (boardUp()) { MT.wait = true; return; } // 라인 지원 창이 떠 있는 동안은 미룸(창이 닫히면 MutationObserver가 진행)
  const k = MT.tier;
  // 다시 그려져 경기장 칸이 새로 생겼으면 지금 보이는 단계로 맞춤(연출 없이)
  if ((a.querySelector(':scope>.mtfx')?.dataset.k || '') !== MT.shown || a.classList.contains('mt-' + MT.shown) !== !!MT.shown) mtApply(MT.shown, false);
  if (k && !MT.font) { MT.font = true; if (!document.getElementById('mt-font')) { const f = document.createElement('link'); f.id = 'mt-font'; f.rel = 'stylesheet'; f.href = 'https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&display=swap&text=' + encodeURIComponent('均衡接戰挑優勢'); document.head.appendChild(f); } }
  if (k === MT.k) return;
  MT.k = k; clearTimeout(MT.h);
  const snd = !entering || MT.cue; MT.cue = false;
  if (!k) { clearTimeout(MT.t); a.classList.remove('mt-in', 'mt-gl'); cineOff(); mtApply('', true); return; } // 단계가 풀리면 조용히 원래 색으로
  mtIntro(a, k, snd);
}
// 빛 연출(2026-12-22): 어두워지며 사방의 빛이 원으로 모임(0~0.9초) → 폭발: 화면 전체 섬광 · 가로 빛줄기 · 방사형 빛살 · 충격파(이때 색이 바뀜) → 빛살이 천천히 돌며 사라짐(~4초)
// 경기장 안(.mt-cine, 점수판 아래)과 화면 전체(.mt-sky, 누르는 것을 막지 않음) 두 겹. 위치는 예상 승률 원의 가운데
// 연출 중에는 끝없이 도는 장식만 멈췄다가 다시 돌린다(선수 칸이 나타나는 것처럼 한 번 하고 끝나는 움직임까지 멈추면 칸이 안 보이는 채로 남으므로 그대로 둠)
// (스크립트로 멈추면 그 뒤로 절전 멈춤(body.rest 등 CSS)이 안 듣게 되므로 멈춤 클래스를 붙인다. ::before·::after는 따로)
const HOLD = { '': 'mt-hold', '::before': 'mt-hold-b', '::after': 'mt-hold-a' };
const mtRun = (on) => {
  document.body.classList.toggle('mt-run', on); (MT.held || []).forEach(([e, c]) => e.classList.remove(c)); MT.held = null; if (!on) return;
  const m = new Map(); document.getAnimations().forEach((x) => { const e = x.effect?.target, c = HOLD[x.effect?.pseudoElement || '']; if (!x.animationName || !e || !c || e.closest('.mtgl-t')) return; const o = m.get(e) || m.set(e, {}).get(e); o[c] = (o[c] ?? true) && x.effect.getTiming().iterations === Infinity; });
  MT.held = [...m].flatMap(([e, o]) => Object.keys(o).filter((c) => o[c]).map((c) => [e, c])); MT.held.forEach(([e, c]) => e.classList.add(c));
};
const cineOff = () => { if (document.body.classList.contains('mt-run')) mtRun(false); MT.gl?.stop(); MT.gl = null; document.querySelectorAll('.mt-cine,.mt-sky,.mtgl-t').forEach((e) => e.remove()); };
function cine(a, k) {
  cineOff();
  const r = a.querySelector('.wring')?.getBoundingClientRect(), ar = a.getBoundingClientRect(), wy = r ? Math.round(r.top + r.height / 2 - ar.top) + 'px' : '95px';
  a.insertAdjacentHTML('beforeend', `<div class="mt-cine mt-${k}" style="--wy:${wy}" aria-hidden="true"><i class="mc-dark"></i><i class="mc-rays"></i><i class="mc-rays b"></i>${mtBits(20, (i) => `<b class="mc-in" style="--r:${i * 18 + (i % 3) * 5}deg;--d:${((i * 7) % 10) * 0.035}s;--l:${300 + ((i * 53) % 5) * 60}px"><i></i></b>`)}<i class="mc-core"></i><i class="mc-beam"></i><i class="mc-wave"></i><i class="mc-wave w2"></i></div>`);
  document.body.insertAdjacentHTML('beforeend', `<div class="mt-sky mt-${k}" style="--sx:${Math.round(ar.left + ar.width / 2)}px;--sy:${Math.round(ar.top + parseFloat(wy))}px" aria-hidden="true"></div>`);
  return wy;
}
// WebGL 연출(mtgl.js): 단계마다 번개·태극·햇살·불길. 가벼운 모드이거나 그릴 수 없거나 지난번에 끊겼던 기기는 null → 위의 CSS 연출(cine)
// 두 한자는 캔버스 위에 따로 띄운다(경기장 안의 .mtin 은 캔버스에 덮이므로 .mt-gl 로 숨김)
const glOk = () => !MT.slow && !document.body.classList.contains('lite') && !NP_RM() && document.visibilityState === 'visible';
function glIntro(a, k) {
  const r = a.querySelector('.wring')?.getBoundingClientRect(), src = a.querySelector('.mtin');
  if (!r || !src || !glOk() || r.bottom < 0 || r.top > innerHeight) return null;
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const sum = (s) => LANES.reduce((n, l, i) => n + (+S.st.P[D()[s][i]]?.p.scores?.[l] || 0), 0), df = sum('blue') - sum('red'); // 점수 차 → 앞서는 팀 쪽 빛·불길이 더 크고 상대 쪽으로 밀고 들어감
  const adv = k === 'even' ? 0 : Math.sign(df) * (k === 'close' ? 0.15 : 0.3 + 0.7 * Math.min(1, Math.abs(df) / 35));
  const teams = ['blue', 'red'].map((s) => { const q = [...a.querySelectorAll(`.sb.${s},.slot.${s},.lb-box.${s}`)].map((e) => e.getBoundingClientRect()), l = Math.min(...q.map((r) => r.left)), t = Math.min(...q.map((r) => r.top)); return { left: l, top: t, width: Math.max(...q.map((r) => r.right)) - l, height: Math.max(...q.map((r) => r.bottom)) - t }; }); // 여운이 흘러들 두 팀 칸
  const g = mtgl({ k, x, y, adv, teams, onEnd: (q) => { if (q.n > 20 && q.fps < (window.NP_GLMIN ?? 22) && document.visibilityState === 'visible') MT.slow = true; } }); // 해상도를 낮춰도 끊기면 새로 고칠 때까지 CSS 연출
  if (!g) { MT.slow = true; return null; }
  const c = getComputedStyle(src), t = document.createElement('div'); t.className = `mtin mtgl-t mt-${k}`; t.setAttribute('aria-hidden', 'true');
  t.style.cssText = `--hd:${GL_HIT[k]}s;left:${x}px;top:${y}px;--mta:${c.getPropertyValue('--mta')};--mtb:${c.getPropertyValue('--mtb')}`;
  src.querySelectorAll('.mti-a,.mti-b,.mti-t').forEach((e) => t.append(e.cloneNode(true))); document.body.append(t);
  return g;
}
addEventListener('hashchange', () => { if (!/^#\/today/.test(location.hash)) { if (document.querySelector('.mt-sky,.mtgl-t')) { clearTimeout(MT.t); clearTimeout(MT.h); cineOff(); } setTimeout(() => { if (S.page !== 'today') glDrop(); }, 1500); } }); // 연출 중에 다른 화면으로 가면 바로 치운다
function mtIntro(a, k, snd) {
  clearTimeout(MT.t); a.classList.remove('mt-in', 'mt-gl'); MT.endAt = performance.now() + GL_LEN[k] * 1000 + 50;
  if (NP_RM()) { MT.endAt = 0; mtApply(k, false); return; }
  const id = (MT.seq = (MT.seq || 0) + 1), first = glOk(); cineOff(); MT.endAt += first ? 500 : 0;
  const run = () => {
    a = document.querySelector('#main .arena'); if (!a || MT.k !== k || MT.seq !== id) { if (MT.seq === id) mtRun(false); return; }
    MT.gl = first ? glIntro(a, k) : null; mtRun(!!MT.gl);
    const gl = !!MT.gl, hit = gl ? GL_HIT[k] * 1000 : MT_HIT, len = gl ? GL_LEN[k] * 1000 : MT_LEN; MT.endAt = performance.now() + len + 50;
    if (snd && !mtMuted() && document.visibilityState === 'visible') setTimeout(() => mtSound(k, hit), 0);
    a.classList.toggle('mt-gl', gl); void a.offsetWidth; a.classList.add('mt-in'); // 연출 칸은 단계마다 새로 그려지므로 처음부터 재생
    const wy = gl ? '' : cine(a, k);
    MT.t = setTimeout(() => { document.querySelector('#main .arena')?.classList.remove('mt-in', 'mt-gl'); a.classList.remove('mt-in', 'mt-gl'); cineOff(); }, len);
    MT.h = setTimeout(() => { // 부딪히는 순간: 색이 바뀐다(CSS 연출은 원 가운데서 번지는 빛도 함께)
      if (MT.k !== k || MT.seq !== id) return;
      if (!gl && a.isConnected) { const w = document.createElement('i'); w.className = 'mt-wash mt-' + k; w.style.setProperty('--wy', wy); a.appendChild(w); setTimeout(() => w.remove(), 2100); }
      // 색을 1.4초 동안 서서히 바꾸면 매 장면 화면 전체를 다시 계산해 절정에서 끊긴다 → WebGL 연출·휴대폰은 터지기 직전의 멈춤(GL_STOP) 동안 한 번에 바꾼다(빛에 가려 자연스럽다)
      const main = document.getElementById('main'), snap = gl || coarse(); if (snap) main.classList.add('mt-snap');
      mtApply(k, true); if (snap) requestAnimationFrame(() => requestAnimationFrame(() => { main.classList.remove('mt-snap'); if (MT.gl && MT.seq === id) mtRun(true); })); // 새로 놓인 장식도 연출이 끝날 때까지 멈춤
    }, hit - (gl && k !== 'even' ? GL_STOP * 1000 : 0));
  };
  // 라인업을 다시 그리는 일이 끝나고 화면이 한가해지면 시작. 연출 중에는 뒤의 장식 애니메이션·눈을 멈춘다(mt-run)
  if (first) { document.body.classList.add('mt-run'); calmDown(450).then(run); } else requestAnimationFrame(run);
}
// 효과음(파일 없이 Web Audio): 날아오는 바람 → 부딪힘 → 단계별 여운(균형: 고요한 종 하나 · 접전: 정마대전 징·종·마기 · 도전: 낮은 북과 불길, 금빛 울림)
let MAC = null, MNZ = null;
document.addEventListener('pointerdown', () => { if (MAC?.state === 'suspended') MAC.resume(); }, { passive: true });
function mtSound(k, hit = MT_HIT) {
  try {
    MAC ||= new (window.AudioContext || window.webkitAudioContext)(); if (MAC.state === 'suspended') MAC.resume();
    const A = MAC, t0 = A.currentTime + 0.01 + (hit / 1000 - 0.54), out = A.createGain(); out.gain.value = 0.85; out.connect(A.destination);
    if (!MNZ) { MNZ = A.createBuffer(1, A.sampleRate, A.sampleRate); const ch = MNZ.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1; }
    const tone = (f, at, d, type = 'sine', v = 0.1, f2 = 0) => { const o = A.createOscillator(), g = A.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0 + at); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + at + d); g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(v, t0 + at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + d); o.connect(g).connect(out); o.start(t0 + at); o.stop(t0 + at + d + 0.05); };
    const noise = (at, d, f1, f2, v) => { const n = A.createBufferSource(); n.buffer = MNZ; const bp = A.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2; bp.frequency.setValueAtTime(f1, t0 + at); bp.frequency.exponentialRampToValueAtTime(f2, t0 + at + d); const g = A.createGain(); g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(v, t0 + at + d * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + d); n.connect(bp).connect(g).connect(out); n.start(t0 + at); n.stop(t0 + at + d + 0.02); };
    tone(70, 0.54 - hit / 1000, hit / 1000 - 0.04, 'sine', k === 'even' ? 0.05 : 0.1, 300); // 빛이 모이는 동안 차오르는 소리
    if (k === 'even') { // 고요: 옅은 바람 → 낮고 부드러운 맞닿음 → 맑은 종 하나가 길게
      noise(0, 0.5, 400, 1600, 0.06); tone(180, 0.5, 0.45, 'sine', 0.12, 90);
      tone(659, 0.55, 3.2, 'sine', 0.06); tone(988, 0.56, 2.6, 'sine', 0.03); tone(1318, 0.58, 2, 'sine', 0.015);
    } else if (k === 'close') { // 정마대전 그대로: 바람 → 굉음 + 징 → 맑은 종(정파)·낮은 울림(마교)
      noise(0, 0.5, 400, 2600, 0.12); tone(120, 0.5, 0.7, 'sine', 0.42, 38); tone(70, 0.5, 0.5, 'triangle', 0.2, 34); noise(0.5, 0.25, 1800, 300, 0.2);
      if (hit > MT_HIT) [0.75, 1.0, 1.29, 1.57].forEach((s, i) => { tone(95 + i * 14, 0.54 + s - hit / 1000, 0.22, 'triangle', 0.13, 52); noise(0.54 + s - hit / 1000, 0.12, 900, 2400, 0.07); }); // 맞붙어 밀고 밀리는 소리(WebGL 연출)
      [1, 1.48, 2.1, 2.57, 3.12].forEach((m, i) => tone(92 * m, 0.52 + i * 0.004, 2.4 - i * 0.35, 'sine', 0.13 / (1 + i * 0.7)));
      tone(1318, 0.78, 1.1, 'sine', 0.045); tone(1976, 0.9, 0.9, 'sine', 0.03); tone(110, 0.8, 1.4, 'sawtooth', 0.025, 82);
    } else if (k === 'lead') { // 우세: 부드러운 바람 → 따뜻한 맞닿음 → 밝은 장조 화음이 햇살처럼 퍼짐
      noise(0, 0.5, 500, 2000, 0.08); tone(220, 0.5, 0.5, 'sine', 0.2, 140); noise(0.5, 0.2, 1500, 500, 0.08);
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.56 + i * 0.07, 1.8 - i * 0.2, i % 2 ? 'triangle' : 'sine', 0.05 - i * 0.008));
    } else { // 도전: 바람 → 낮은 북 → 타오르는 불길 + 금빛 울림
      noise(0, 0.5, 400, 2600, 0.12); tone(60, 0.5, 1, 'sine', 0.45, 35); tone(90, 0.5, 0.6, 'triangle', 0.22, 40); noise(0.5, 0.3, 1800, 300, 0.2);
      noise(0.6, 1.5, 250, 1100, 0.1); tone(784, 0.62, 1.2, 'triangle', 0.04); tone(1175, 0.7, 1, 'sine', 0.03);
    }
  } catch {}
}
// 점수 근거: 관리자가 매긴 라인 점수 = 팀 점수에 쓰는 값(그 라인 기록은 참고로만)
act('tWhy', (d) => {
  const id = D()[d.s][+d.i], s = S.st.P[id], l = LANES[+d.i]; if (!s) return;
  const base = +s.p.scores?.[l] || 0, ln = s.lanes[l];
  modal(`${mh(`${esc(s.name)} · ${LANE_NAME[l]} 점수`)}<div class="why"><div class="tot"><span>팀 점수에 쓰는 라인 점수</span><b class="mono">${base.toFixed(1)}</b></div>
    <div><span>${LANE_NAME[l]} 기록 <small>참고용 · 점수에는 안 더함</small></span><b class="mono">${ln.g ? `${ln.g}판 ${pct(ln.w, ln.g)}%` : '없음'}</b></div>
    <p class="mut sm">팀 점수 합 차이로 예상 승률을 계산해요. MMR ${Math.round(s.mmr)} · 오늘 ${todayG(s)}판</p></div>`, 'why-sheet');
});
function winRing(pb, full, any, filled, wi = 0.6, nm = { blue: '블루', red: '레드' }) {
  const even = pb === 50, hi = even ? '' : pb > 50 ? 'blue' : 'red', hv = even ? 50 : Math.max(pb, 100 - pb);
  const gap = any && pb > 0 && pb < 100 ? 3 : 0, bl = Math.max(0, (RC * pb) / 100 - gap), rl = Math.max(0, (RC * (100 - pb)) / 100 - gap);
  const label = !any ? '예상 승률' : even ? '완전 팽팽' : `${nm[hi]} 예상 승률`;
  const ticks = Array.from({ length: 40 }, (_, i) => `<line x1="60" y1="2.5" x2="60" y2="${i % 5 ? 5 : 7.5}" transform="rotate(${i * 9} 60 60)"/>`).join('');
  const glow = full && hi ? `<svg class="wr-glow" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="50" fill="none" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(hi === 'blue' ? bl : rl).toFixed(2)} ${RC.toFixed(2)}" transform="rotate(-90 60 60)" style="stroke-dashoffset:${(hi === 'blue' ? -gap / 2 : -(RC * pb) / 100 - gap / 2).toFixed(2)}"/></svg>
    <i class="wr-sp s1"></i><i class="wr-sp s2"></i><i class="wr-sp s3"></i>` : '';
  return `<div class="wring ${full ? 'full' : 'part'} ${hi}${full && hv >= 70 ? ' warn' : ''}" title="${full && hv >= 70 ? '한쪽으로 많이 기울었어요 · AI 추천으로 다시 나눠 보세요' : ''}" style="--wi:${wi.toFixed(2)}" role="img" aria-label="${label} ${hv}%">${glow}
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <defs><linearGradient id="wr-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbeec8"/><stop offset=".5" stop-color="#d9a441"/><stop offset="1" stop-color="#7a5418"/></linearGradient>
        <radialGradient id="wr-in" cx=".5" cy=".38" r=".7"><stop offset="0" stop-color="#16213a"/><stop offset="1" stop-color="#070b13"/></radialGradient></defs>
      <circle cx="60" cy="60" r="58.5" fill="none" stroke="url(#wr-gold)" stroke-width="1.2" opacity=".85"/>
      <g class="wr-ticks" stroke="url(#wr-gold)" stroke-width=".8">${ticks}</g>
      <circle cx="60" cy="60" r="50" fill="none" class="wr-track" stroke-width="8"/>
      ${any ? `<circle cx="60" cy="60" r="50" fill="none" class="wr-arc b ${hi === 'blue' ? 'hi' : ''}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${bl.toFixed(2)} ${RC.toFixed(2)}" transform="rotate(-90 60 60) translate(0 0)" style="stroke-dashoffset:${(-gap / 2).toFixed(2)}"/>
      <circle cx="60" cy="60" r="50" fill="none" class="wr-arc r ${hi === 'red' ? 'hi' : ''}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${rl.toFixed(2)} ${RC.toFixed(2)}" transform="rotate(-90 60 60)" style="stroke-dashoffset:${(-(RC * pb) / 100 - gap / 2).toFixed(2)}"/>` : ''}
      <circle cx="60" cy="60" r="42.5" fill="url(#wr-in)" stroke="url(#wr-gold)" stroke-width=".6" stroke-opacity=".5"/>
    </svg>
    <div class="wr-c"><small>${label}</small><b class="mono" data-live="pb">${hv}<i>%</i></b><span>${full ? (even ? '누가 이겨도 이상하지 않아요' : `${nm[hi === 'blue' ? 'red' : 'blue']} ${100 - hv}%`) : any ? `배치 중 ${filled}/10` : '선수를 배치하세요'}</span></div>
  </div>`;
}

act('tSlot', (d) => {
  const dr = D(), i = +d.i;
  pickPlayer({
    title: `${d.s === 'blue' ? '블루' : '레드'} ${LANE_NAME[LANES[i]]}`, lane: LANES[i], allowClear: !!dr[d.s][i],
    onPick(id) {
      const dr = D(); // 창을 연 동안 다른 사람의 변경으로 초안이 새 객체로 바뀌었을 수 있다 → 고르는 순간의 초안에 넣는다
      if (id) for (const s of ['blue', 'red']) { const j = dr[s].indexOf(id); if (j >= 0) dr[s][j] = dr[d.s][i]; }
      dr[d.s][i] = id; keep();
    },
  });
});
function usedNow(dr, skip) {
  const used = seriesUsed(seriesFor(dr), edit?.id);
  ['blue', 'red'].forEach((s) => {
    dr.champs[s].forEach((c, i) => { if (c && skip !== `c${s}${i}`) used[c] = '이번 판에서 선택됨'; });
    dr.bans[s].forEach((c, i) => { if (c && skip !== `b${s}${i}`) used[c] = '이번 판 밴'; });
  });
  return used;
}
// 챔피언 추천(누를 때만 계산): 그 선수의 장인 챔피언 → 이 라인에서 2판 이상 한 챔피언(보정 승률 순). 읽기·쓰기 없음
function champRec(id, lane) {
  const s = S.st.P[id]; if (!s) return [];
  const out = [], seen = new Set(), li = LANES.indexOf(lane), t = {};
  (s.masters || []).forEach((m) => { if (!seen.has(m.c)) { seen.add(m.c); out.push({ n: m.c, s: `장인 ${Math.round((m.w / m.g) * 100)}%`, t: `${m.g}판 ${m.w}승` }); } });
  for (const m of S.st.matches) { for (const sd of ['blue', 'red']) { if (m[sd][li] !== id) continue; const ch = m.champs?.[sd]?.[li]; if (!ch) continue; const v = (t[ch] ||= { g: 0, w: 0 }); v.g++; if (m.winner === sd) v.w++; } }
  Object.entries(t).filter(([, v]) => v.g >= 2).sort((a, b) => adjWr(b[1]) - adjWr(a[1]) || b[1].g - a[1].g).forEach(([c, v]) => { if (!seen.has(c)) { seen.add(c); out.push({ n: c, s: `${LANE_NAME[lane]} ${Math.round((v.w / v.g) * 100)}%`, t: `${LANE_NAME[lane]} ${v.g}판 ${v.w}승` }); } });
  return out.slice(0, 6);
}
act('tChamp', (d) => {
  const dr = D(), i = +d.i, id = dr[d.s][i];
  ciReset(); // 챔피언 정보는 늘 LOL.PS · 에메랄드+ · 추천 세트부터
  pickChamp({ title: `${id ? S.st.P[id]?.name : LANE_NAME[LANES[i]]} 챔피언`, used: usedNow(dr, `c${d.s}${i}`), current: dr.champs[d.s][i], rec: id ? champRec(id, LANES[i]) : [], info: (n) => champInfo(n, LANES[i], id), onPick(n) { D().champs[d.s][i] = n; keep(); } });
});
act('tBan', (d) => {
  const dr = D(), i = +d.i;
  pickChamp({ title: `${d.s === 'blue' ? '블루' : '레드'} 밴 ${i + 1}`, used: usedNow(dr, `b${d.s}${i}`), current: dr.bans[d.s][i], onPick(n) { D().bans[d.s][i] = n; keep(); } });
});
act('tWin', (d) => { const dr = D(); dr.winner = dr.winner === d.w ? '' : d.w; keep(); });
act('tMore', () => { D().more = !D().more; keep(); });
act('tNew', (d, el) => { D().newSeries = el.checked; keep(); });
act('tAt', (d, el) => { D().at = el.value; keep(); });
act('tKda', (d, el) => {
  D().kda[d.id] = el.value.trim();
  if (!edit) keep();
});
// 휴대폰 팀 구성 머리(2026-12-07): 지원·주사위만 크게 두고 AI 추천·진영 교체·비우기는 ⋯ 안에(PC는 그대로 한 줄)
act('tMenu', (d, el) => { el.closest('.td-acts')?.classList.toggle('mopen'); });
document.addEventListener('click', (e) => { const o = document.querySelector('.td-acts.mopen'); if (o && !e.target.closest?.('[data-a=tMenu]')) o.classList.remove('mopen'); });
// AI 추천(2026-12-18): 바로 바꾸지 않고 접속자 모두에게 투표 창을 연다(aivote.js). 기준 4가지 중 하나를 함께 고른 뒤 연 사람이 확정(팀 결과는 확정 뒤 공개)
const AI_SHORT = { tj: '탑·정글', tm: '탑·미드', tb: '탑·바텀', min: '최소차' };
// 함께 보는 창 겹침 막기(2026-12-18): 라인 지원·AI 추천 투표·라인 주사위는 접속자 모두의 창을 바꾸므로, 하나가 진행 중이면 다른 것을 시작하지 않는다
// (예: 라인 지원 창을 숨긴 사람이 주사위를 굴리면 다른 사람들의 지원 창이 주사위 창으로 바뀌어 지원하던 화면이 사라졌다). 막히면 이유를 알려 줌
export function sharedBusy(me = '') {
  const m = S.store?.data?.meta || {}, now = S.store?.serverNow?.() || Date.now();
  if (me !== 'board' && boardLive()) return '라인 지원이 진행 중이에요. 끝난 뒤에 해 주세요';
  if (me !== 'ai' && aiVoteLive()) return 'AI 추천 투표 중이에요. 끝난 뒤에 해 주세요';
  if (me !== 'dice' && now < (+m.dice?.startAt || 0) + 5800) return '주사위가 굴러가는 중이에요. 잠시 뒤에 해 주세요';
  return '';
}
// 막힌 버튼은 겉으로 표시(2026-12-18): 흐리게 + 이유(마우스를 올리면·휴대폰은 누르면 안내). 누를 수는 있어 이유를 알려 줌.
// 끝나는 순간(주사위 6.5초 · 투표 마감 · 라인 지원 종료)을 놓치지 않게 팀 구성하기에 있는 동안 1초마다 화면 값만 확인(읽기 없음)
function busyBtns() {
  if (S.page !== 'today') return;
  const set = (sel, why) => { const b = document.querySelector('#main .td-acts ' + sel); if (!b) return;
    if (b.dataset.tip === undefined) b.dataset.tip = b.title || '';
    b.classList.toggle('td-busy', !!why); if (why) { b.title = why; b.setAttribute('aria-disabled', 'true'); } else { b.title = b.dataset.tip; b.removeAttribute('aria-disabled'); } };
  set('[data-a=tAi]', sharedBusy('ai')); set('[data-a=tDice]', sharedBusy('dice')); set('[data-a=tBoard]', boardLive() ? '' : sharedBusy('board'));
}
setInterval(busyBtns, 1000);
act('tAi', () => {
  const dr = D(); if (!isFull(dr)) return toast('양 팀 10명을 모두 배치해 주세요');
  const busy = sharedBusy('ai'); if (busy) return toast(busy);
  document.querySelector('.td-acts.mopen')?.classList.remove('mopen');
  openAiVote(LANES.map((_, i) => [dr.blue[i], dr.red[i]]));
});
act('tSwap', () => { const dr = D(); [dr.blue, dr.red] = [dr.red, dr.blue]; [dr.champs.blue, dr.champs.red] = [dr.champs.red, dr.champs.blue]; [dr.bans.blue, dr.bans.red] = [dr.bans.red, dr.bans.blue]; if (dr.winner) dr.winner = dr.winner === 'blue' ? 'red' : 'blue'; keep(); });
act('tClear', () => { if (confirm('라인업과 입력 내용을 모두 비울까요?')) { draft = blank(); keep(); } });
// 같은 경기 두 번 저장 방지(2026-12-10): 같은 팀 구성으로 여러 판 하는 일은 흔하므로, 열 명의 챔피언까지 모두 같은 경기가
// 12시간 안에 이미 있을 때만 저장 확인 창에 경고를 띄운다(진영이 바뀐 경우도 같은 경기로 본다). 새 기록일 때만
// (2026-12-16) 챔피언을 다 안 적었어도: 같은 팀·같은 승리 팀 경기가 20분 안에 이미 있으면 경고(롤 한 판이 20분보다 길어 다른 판일 수 없음 —
// 두 사람이 다른 기기에서 같은 판을 저장하는 경우). 확인 창을 띄운 뒤 다른 기기가 먼저 저장해도 '저장'을 누를 때 다시 확인한다
const DUP_MS = 12 * 3600e3, DUP_NEAR_MS = 20 * 60e3;
function dupOf(dr) {
  if (edit) return null;
  const cmap = (blue, red, cb, cr) => { const o = {}; blue.forEach((p, i) => (o[p] = cb?.[i] || '')); red.forEach((p, i) => (o[p] = cr?.[i] || '')); return o; };
  const mine = cmap(dr.blue, dr.red, dr.champs.blue, dr.champs.red), ids = Object.keys(mine), full = ids.length === 10 && ids.every((p) => mine[p]);
  const team = (a) => [...a].sort().join(), tb = team(dr.blue), tr = team(dr.red), at = dr.at ? new Date(dr.at).getTime() : Date.now();
  const same = Object.values(S.store.data.matches || {}).filter((m) => m && !m.deleted && Math.abs(+m.at - at) < DUP_MS && ((team(m.blue) === tb && team(m.red) === tr) || (team(m.blue) === tr && team(m.red) === tb)));
  const champ = full && same.find((m) => { const c = cmap(m.blue, m.red, m.champs?.blue, m.champs?.red); return ids.every((p) => c[p] === mine[p]); });
  if (champ) return { m: champ, kind: 'champ' };
  const near = dr.winner && same.filter((m) => Math.abs(+m.at - at) < DUP_NEAR_MS && m[m.winner] && team(m[m.winner]) === team(dr[dr.winner])).sort((a, b) => b.at - a.at)[0];
  return near ? { m: near, kind: 'near' } : null;
}
const dupMsg = (x, at) => {
  const w = `${x.m.winner === 'blue' ? '블루' : '레드'} 승리`;
  if (x.kind === 'champ') return `<b>같은 팀·같은 챔피언 경기가 이미 있어요</b><br>${fmtDT(x.m.at)} · ${w}로 저장된 경기와 열 명의 챔피언이 모두 같아요. 같은 판을 두 번 저장하는 건 아닌지 확인해 주세요.`;
  const min = Math.max(0, Math.round(Math.abs(at - x.m.at) / 60e3));
  return `<b>같은 팀·같은 결과 경기가 ${min ? `${min}분 전에` : '방금'} 저장됐어요</b><br>${fmtDT(x.m.at)} · ${w}. 다른 사람이 먼저 저장했을 수 있어요. 경기 기록에서 확인해 주세요.`;
};
async function saveMatch(d, btn) {
  const dr = D(), all = [...dr.blue, ...dr.red];
  if (!all.every(Boolean) || new Set(all).size !== 10) return toast('양 팀 10명을 모두 배치해 주세요');
  if (!dr.winner) return toast('승리팀을 선택해 주세요');
  const dup = dupOf(dr);
  if (!d.ok || (dup && dup.m.id !== d.dup)) { // 잘못 누름 방지: 이긴 팀과 명단을 한 번 더 보여 주고 저장. 창을 띄운 뒤 다른 기기가 같은 판을 먼저 저장했으면 다시 묻는다
    if (d.ok && document.getElementById('tsv-ok')) closeModal();
    const nm = (ids) => ids.map((p, i) => `<li><small>${LANE_NAME[LANES[i]]}</small>${esc(S.st.P[p]?.name || '?')}</li>`).join('');
    modal(`${mh(edit ? '수정 내용 저장' : '경기 결과 저장')}<div class="tsv"><p class="tsv-h ${dr.winner}"><b>${dr.winner === 'blue' ? '블루' : '레드'} 승리</b>로 저장할까요?</p><div class="tsv-t"><ol class="blue ${dr.winner === 'blue' ? 'win' : ''}"><h4>BLUE${dr.winner === 'blue' ? ' 🏆' : ''}</h4>${nm(dr.blue)}</ol><ol class="red ${dr.winner === 'red' ? 'win' : ''}"><h4>RED${dr.winner === 'red' ? ' 🏆' : ''}</h4>${nm(dr.red)}</ol></div>
      ${edit ? '' : (() => { const sid = seriesFor({ ...dr, newSeries: false }), sr = sid && S.st.series.find((x) => x.id === sid);
        return sr ? `<label class="mini tsv-ser"><input type="checkbox" data-c="tNew" ${dr.newSeries ? 'checked' : ''}> 새 시리즈로 시작 <span class="mut">(아니면 시리즈 ${sr.ms.length + 1}번째 판)</span></label>` : ''; })()}
      ${dup ? `<p class="tsv-dup">⚠️ ${dupMsg(dup, dr.at ? new Date(dr.at).getTime() : Date.now())}</p>` : ''}<div class="row tsv-b"><button class="btn" data-a="close">취소</button><button class="btn pri" id="tsv-ok" data-a="tSave" data-ok="1"${dup ? ` data-dup="${dup.m.id}"` : ''}>${dup ? '그래도 저장' : '저장'}</button></div></div>`, 'tsv-sheet');
    return;
  }
  if (document.getElementById('tsv-ok')) closeModal();
  const kda = {};
  for (const id of all) {
    const v = (dr.kda[id] || '').split(/[^0-9]+/).filter(Boolean).map(Number);
    if (v.length === 3) kda[id] = v; else if (v.length) return toast(`${S.st.P[id].name} KDA는 3/2/10 형식으로 입력해 주세요`);
  }
  const ev = evalLineup(dr.blue, dr.red, S.st), old = edit && S.store.data.matches[edit.id];
  const sameLine = old && old.blue.join() === dr.blue.join() && old.red.join() === dr.red.join();
  const at = dr.at ? new Date(dr.at).getTime() : Date.now(), id = old?.id || uid();
  const m = {
    id, at, seq: old?.seq || 0, seriesId: seriesFor(dr) || id, blue: [...dr.blue], red: [...dr.red], winner: dr.winner,
    champs: { blue: [...dr.champs.blue], red: [...dr.champs.red] }, bans: { blue: dr.bans.blue.filter(Boolean), red: dr.bans.red.filter(Boolean) }, kda,
    snap: sameLine && old.snap ? old.snap : { bs: ev.bs, rs: ev.rs, pBlue: +ev.pBlue.toFixed(4), sm: SC_MAX },
    ...((dr.gw ?? old?.gw) ? { gw: true } : {}), // 옛 문파전 표시는 고쳐도 그대로 둔다(문파 기능은 2026-12-13 없앰)
    ...(dr.stats || old?.stats ? { stats: dr.stats || old.stats } : {}), ...(dr.dur || old?.dur ? { dur: dr.dur || old.dur } : {}), // 리플레이에서 읽은 상세 기록
  };
  btn.disabled = true;
  try {
    if (old) await history('match-edit', old);
    await S.store.put('matches', id, m);
  } catch (e) { btn.disabled = false; return toast('저장 실패: ' + (e.code || e.message)); }
  toast(old ? '수정했습니다' : `저장했습니다 · ${dr.winner === 'blue' ? '블루' : '레드'} 승리`);
  if (old) { edit = null; return go('#/matches'); }
  burst(innerWidth / 2, innerHeight / 3);
  sysChat(`경기 기록 · ${dr.winner === 'blue' ? '블루' : '레드'} 승리 (${m[dr.winner].map((p) => S.st.P[p]?.name).join(', ')})`);
  notify('match', id); // 디스코드 알림(연동 서버가 설정돼 있을 때만)
  lastSaved = id;
  draft = { ...blank(), blue: dr.blue, red: dr.red, ai: dr.ai || '', aiRid: dr.aiRid || '' }; // 같은 팀으로 다음 판을 바로 기록할 수 있게 라인업은 유지(AI 기준·색감 효과도 그대로)
  keep(); window.scrollTo(0, 0); document.getElementById('main').scrollTop = 0;
}
act('tSave', saveMatch);
// 위쪽 팀 칸의 '블루 승리'·'레드 승리': 승리 팀을 정하고 바로 확인 창(취소하면 고른 승리 팀만 남음)
act('tWinSave', (d, btn) => { const dr = D(); if (dr.winner !== d.w) { dr.winner = d.w; keep(); } return saveMatch({}, btn); });

// ---------- 드래그로 선수 교환 ----------
// 마우스는 끌기 시작하면 바로, 터치는 꾹 누르면(0.3초) 집어 든다. 다른 칸(빈 칸 포함)에 놓으면 두 자리의 선수·챔피언을 맞바꾼다.
const DG = { from: null, src: null, ghost: null, x0: 0, y0: 0, dx: 0, dy: 0, pid: -1, touch: false, on: false, timer: 0, over: null, block: false };
const slotAt = (x, y) => document.elementFromPoint(x, y)?.closest('.arena .slot[data-ds]') || null;
function dgClean() {
  clearTimeout(DG.timer);
  DG.ghost?.remove(); DG.src?.classList.remove('dg-src'); DG.over?.classList.remove('dg-over');
  document.body.classList.remove('dragging');
  Object.assign(DG, { from: null, src: null, ghost: null, on: false, over: null, pid: -1 });
}
function dgLift(x, y) {
  if (!DG.src || !document.body.contains(DG.src)) return dgClean();
  const r = DG.src.getBoundingClientRect();
  DG.on = true; DG.dx = x - r.left; DG.dy = y - r.top;
  DG.ghost = DG.src.cloneNode(true); DG.ghost.classList.add('dg-ghost'); DG.ghost.style.width = r.width + 'px'; DG.ghost.style.height = r.height + 'px';
  document.body.appendChild(DG.ghost); DG.src.classList.add('dg-src'); document.body.classList.add('dragging');
  navigator.vibrate?.(15);
  dgPlace(x, y);
}
function dgPlace(x, y) {
  if (DG.ghost) DG.ghost.style.transform = `translate(${x - DG.dx}px,${y - DG.dy}px) rotate(-2deg) scale(1.04)`;
  const t = slotAt(x, y), ok = t && t !== DG.src ? t : null;
  if (ok !== DG.over) { DG.over?.classList.remove('dg-over'); ok?.classList.add('dg-over'); DG.over = ok; }
}
document.addEventListener('pointerdown', (e) => {
  if (edit || S.page !== 'today' || e.button > 0 || DG.from) return;
  const slot = e.target.closest('.arena .slot[data-ds]');
  if (!slot || slot.classList.contains('emp') || e.target.closest('.sl-champ')) return;
  Object.assign(DG, { from: { s: slot.dataset.ds, i: +slot.dataset.di }, src: slot, x0: e.clientX, y0: e.clientY, pid: e.pointerId, touch: e.pointerType !== 'mouse' });
  if (DG.touch) DG.timer = setTimeout(() => dgLift(DG.x0, DG.y0), 320);
});
document.addEventListener('pointermove', (e) => {
  if (!DG.from || e.pointerId !== DG.pid) return;
  if (!DG.on) {
    const dist = Math.hypot(e.clientX - DG.x0, e.clientY - DG.y0);
    if (DG.touch) { if (dist > 10) dgClean(); return; } // 꾹 누르기 전에 움직이면 그냥 스크롤
    if (dist < 6) return;
    dgLift(e.clientX, e.clientY);
  }
  e.preventDefault(); dgPlace(e.clientX, e.clientY);
});
document.addEventListener('pointerup', (e) => {
  if (!DG.from || e.pointerId !== DG.pid) return;
  if (DG.on) {
    const t = slotAt(e.clientX, e.clientY), f = DG.from;
    DG.block = true; setTimeout(() => (DG.block = false), 60); // 놓는 순간의 클릭(선수 선택 창)이 열리지 않게
    if (t && !(t.dataset.ds === f.s && +t.dataset.di === f.i)) {
      const dr = D(), ts = t.dataset.ds, ti = +t.dataset.di;
      [dr[f.s][f.i], dr[ts][ti]] = [dr[ts][ti], dr[f.s][f.i]];
      [dr.champs[f.s][f.i], dr.champs[ts][ti]] = [dr.champs[ts][ti], dr.champs[f.s][f.i]];
      const r = t.getBoundingClientRect();
      dgClean(); keep(); burst(r.left + r.width / 2, r.top + r.height / 2, 40);
      return;
    }
  }
  dgClean();
});
document.addEventListener('pointercancel', () => DG.from && dgClean());
// 끄는 동안 화면이 같이 밀리지 않게. 문서 전체에 걸면 휴대폰이 어디를 스크롤하든 이 처리를 기다리느라 끊기므로 선수 칸에만 건다(칸은 다시 그려질 수 있어 after()에서 새 칸마다)
const noPan = (e) => { if (DG.on && e.cancelable) e.preventDefault(); }, dgTouch = () => document.querySelectorAll('.arena .slot[data-ds]').forEach((x) => x.addEventListener('touchmove', noPan, { passive: false })); // 같은 함수라 여러 번 걸어도 한 번
document.addEventListener('contextmenu', (e) => { if (DG.from && DG.touch) e.preventDefault(); });
document.addEventListener('click', (e) => { if (DG.block) { DG.block = false; e.stopPropagation(); e.preventDefault(); } }, true);
