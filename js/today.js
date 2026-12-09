// 오늘의 내전: 라인업 보드(점수·예상승률·해설) + 경기 결과 입력/수정
import { mkImpact, mkImpactTxt, fmtDT } from './core.js';
import { gname, gOf, gem, guildOn, pureWar, mkRival, S, page, act, esc, uid, pname, go, refresh, champIcon, artUrl, toast, pickChamp, pickPlayer, history, ic, dots, burst, LANES, LANE_NAME, LANE_ICON, LANE_COLOR, pct, modal, closeModal, mh } from './core.js';
import { kakaoBtn } from './kakao.js';
import { evalLineup, commentary, bestDuo, aiBalance, todayG, adjWr } from './stats.js';
import { notify } from './hook.js';
import { seriesUsed, matchCard } from './app.js';
import { sysChat } from './social.js';
import { boardLive, talkOf, talkIcon } from './board.js';

const five = () => ['', '', '', '', ''];
const blank = () => ({ blue: five(), red: five(), winner: '', champs: { blue: five(), red: five() }, bans: { blue: five(), red: five() }, kda: {}, newSeries: false, at: '', more: false });
const remoteDraft = () => S.store?.data?.meta?.todayDraft || null;
let draftUpdatedAt = 0;
let draftBase = null;

function draftState(d) {
  return JSON.stringify({
    blue: d.blue, red: d.red, winner: d.winner || '',
    champs: d.champs, bans: d.bans, kda: d.kda || {},
    newSeries: !!d.newSeries, at: d.at || '', more: !!d.more, gw: !!d.gw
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

  const scalars = ['winner', 'newSeries', 'at', 'more', 'gw']; // gw: 문파전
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
export function setDraftTeams(blue, red) {
  D(); draft = { ...blank(), blue: [...blue, ...five()].slice(0, 5), red: [...red, ...five()].slice(0, 5) };
  draftUpdatedAt = Date.now(); draft.updatedAt = draftUpdatedAt;
  localStorage.setItem(dkey(), JSON.stringify(draft)); syncDraft();
}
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
  after(entering) { gwAfter(entering); },
  render() {
    const d = D(), st = S.st, ev = evalLineup(d.blue, d.red, st);
    const sid = seriesFor(d), sr = sid && st.series.find((s) => s.id === sid);
    const any = d.blue.some(Boolean) || d.red.some(Boolean), pb = any ? Math.round(ev.pBlue * 100) : 50;
    const filled = [...d.blue, ...d.red].filter(Boolean).length;
    const full = isFull(d);
    // 정마대전(블루·레드가 각각 한 문파 다섯 명): 팀 색·이름을 문파로 바꾸고 문파 연출(gwFx). 조건이 깨지면 바로 원래 블루·레드
    const pw = (GW.pw = full && guildOn() ? pureWar(d.blue, d.red, gOf) : null), NM = pw ? { blue: GWN[pw.blue], red: GWN[pw.red] } : { blue: '블루', red: '레드' };
    // 우세 팀(점수 합이 더 높은 팀 = 예상 승률이 더 높은 팀): 10명이 다 차고 점수가 다를 때만. 차이가 클수록 빛이 진해진다(--wi 0.35~1)
    const fav = full && pb !== 50 ? (pb > 50 ? 'blue' : 'red') : '', wi = Math.min(1, Math.max(0.35, (Math.max(pb, 100 - pb) - 50) / 30));
    // 팀 합 소통(보여 주기만, 팀 짜기에는 안 씀): 고른 사람들의 합 · 몇 명이 골랐는지. 아무도 안 골랐으면 표시 안 함
    const tkSum = (ids) => { const v = ids.filter(Boolean).map((id) => talkOf(id)).filter(Boolean); return v.length ? `<em class="sb-tk" title="소통 합(과묵 1 · 조용 2 · 수다 3 · 샷콜러 4) · ${v.length}명이 고름">${ic('mic', 'ie')}<span class="sb-tl">소통</span><b class="mono">${v.reduce((a, b) => a + b, 0)}</b><span class="sb-tn">· ${v.length}명</span></em>` : ''; };
    // 시장 라이벌권: 지목한 라이벌이 상대 팀에 있으면 두 자리에 라이벌 표시 + 위쪽 띠(지목한 쪽 기준, 서로 지목해도 한 줄)
    const RV = {}, rvPairs = [];
    // 라이벌 매치: 정마대전(pw)과 겹치면 정마대전 연출만
    if (!pw) for (const [a, b] of [['blue', 'red'], ['red', 'blue']]) d[a].filter(Boolean).forEach((id) => { const r = mkRival(id); if (r && d[b].includes(r)) { RV[id] = r; RV[r] ||= id; if (!rvPairs.some((x) => x[0] === r && x[1] === id)) rvPairs.push([id, r]); } });
    const slot = (side, i) => {
      const id = d[side][i], l = LANES[i], s = st.P[id];
      const ch = d.champs[side][i], art = ch && artUrl(ch) ? ` art" style="--img:url('${artUrl(ch)}')` : '';
      const champ = `<button class="sl-champ" data-a="tChamp" data-s="${side}" data-i="${i}" title="챔피언 선택 (선택 사항)">${ch ? champIcon(ch) : `<span class="ci plus">${ic('plus')}</span>`}</button>`;
      if (!s) return `<div class="slot ${side} emp${art}" data-ds="${side}" data-di="${i}">${champ}<button class="sl-body" data-a="tSlot" data-s="${side}" data-i="${i}"><span>${ic('plus')}${LANE_NAME[l]}<em class="m-hide"> 선수 선택</em></span></button><i class="sl-ghost" aria-hidden="true">${LANE_ICON[l]}</i></div>`;
      const ln = s.lanes[l], off = s.mainLane !== l;
      return `<div class="slot ${side}${art}${RV[id] ? ' rival' : ''}" data-ds="${side}" data-di="${i}">${RV[id] ? `<i class="sl-rv" title="라이벌 · ${esc(pname(RV[id]))}" aria-label="라이벌">⚔</i>` : ''}${champ}<button class="sl-body" data-a="tSlot" data-s="${side}" data-i="${i}">
        <span class="sl-top"><b>${gname(id, s.name)}</b>${(() => { const t = talkOf(id); return t ? talkIcon(t, 'sl-talk') : ''; })()}${off ? `<i class="off" title="주라인은 ${LANE_NAME[s.mainLane]}">${LANE_ICON[s.mainLane]}오프</i>` : '<i class="main">주라인</i>'}</span>
        <span class="sl-meta"><span>${LANE_NAME[l]} ${ln.g ? `${pct(ln.w, ln.g)}% · ${ln.g}판` : '기록 없음'}</span><span class="mono">MMR ${Math.round(s.mmr)}</span>${dots(s.recent)}${todayG(s) ? `<em class="sl-tg" title="오늘 뛴 판수">오늘 ${todayG(s)}판</em>` : ''}</span>
      </button><span class="sl-score mono" data-a="tWhy" data-s="${side}" data-i="${i}" role="button" tabindex="0" title="점수 근거 보기">${(+s.p.scores?.[l] || 0).toFixed(1)}</span></div>`;
    };
    const duo = (side) => { const b = bestDuo(d[side], st); return b ? `<span class="${side}">${gname(b.a)} + ${gname(b.b)} <b class="mono">${pct(b.w, b.g)}%</b> <small>${b.g}판</small></span>` : `<span class="mut">${side === 'blue' ? '블루' : '레드'} — 함께한 기록 부족</span>`; };
    return `<div class="h2row td-h" data-k="hd"><h1>${ic('today')}${edit ? `경기 수정 <span class="mono">#${st.MI[edit.id]?.no ?? ''}</span>` : '팀 구성하기'}</h1><span class="tag ${full ? 'ok' : ''}">${filled}/10 배치</span>${gwBadge(d)}<span class="grow"></span><span class="td-acts">
      ${edit ? '<a class="btn" href="#/matches">취소</a>' : `<button class="btn gold" data-a="tAi" ${full ? '' : 'disabled'} title="${full ? '라인은 그대로 두고, 점수 차이가 가장 작아지도록 블루·레드를 나눕니다 (높은 원딜·높은 서폿은 같은 팀 안 됨)' : '10명을 모두 배치하면 쓸 수 있어요'}">${ic('bolt')}AI<span class="m-hide"> 추천</span></button><button class="btn gold gbtn ${boardLive() ? 'bd-on' : ''}" data-a="tBoard" title="라인 지원: 모두 함께 원하는 라인 고르기 → 몰린 라인은 추첨">${ic('users')}<span><span class="n-hide">라인 </span>${boardLive() ? '지원 중' : '지원'}</span></button><button class="btn gold" data-a="tDice">${ic('dice')}<span class="n-hide">라인 </span>주사위</button><span class="td-sub"><button class="btn td-mini" data-a="tSwap" title="블루·레드 진영 교체" aria-label="진영 교체">${ic('swap')}<span class="td-mt">진영 교체</span></button><button class="btn td-mini td-clr" data-a="tClear" title="라인업과 입력 내용 비우기" aria-label="비우기">${ic('trash')}<span class="td-mt">비우기</span></button></span><button class="btn td-mini td-more" data-a="tMenu" aria-label="더 보기" title="AI 추천 · 진영 교체 · 비우기">⋯</button>`}</span></div>
    <section class="arena">
      <div class="scorebar" data-k="sb" style="--wi:${fav ? wi.toFixed(2) : 0}"><div class="sb blue${fav === 'blue' ? ' fav' : ''}">${fav === 'blue' ? FAV_RING : ''}${pw ? `<small class="gw-nm"><em>${GWH[pw.blue]}</em>${NM.blue}</small>${gwMed(pw.blue)}` : '<small>BLUE TEAM</small>'}<b class="mono" data-live="bs">${ev.bs.toFixed(1)}</b><span>평균 MMR ${ev.mmrB ? Math.round(ev.mmrB) : '—'}</span>${tkSum(d.blue)}</div>
        <div class="sb-mid">${winRing(pb, full, any, filled, wi, NM)}${pw ? gwIn(pw) : ''}<i class="sb-vs" aria-hidden="true">${pw ? `<em>${GWC[pw.blue]}</em>VS<em>${GWC[pw.red]}</em>` : 'VS'}</i></div>
        <div class="sb red${fav === 'red' ? ' fav' : ''}">${fav === 'red' ? FAV_RING : ''}${pw ? `<small class="gw-nm"><em>${GWH[pw.red]}</em>${NM.red}</small>${gwMed(pw.red)}` : '<small>RED TEAM</small>'}<b class="mono" data-live="rs">${ev.rs.toFixed(1)}</b><span>평균 MMR ${ev.mmrR ? Math.round(ev.mmrR) : '—'}</span>${tkSum(d.red)}</div></div>
      <div class="prob" data-k="pb"><i style="width:${pb}%"></i></div>
      ${rvPairs.length ? `<div class="rvb" data-k="rv"><div class="rvb-fx" aria-hidden="true"><i class="rvf l"></i><i class="rvf r"></i><i class="rvz"></i><i class="rvs s1"></i><i class="rvs s2"></i><i class="rvs s3"></i><i class="rvs s4"></i></div><small class="rvb-t"><i>⚔</i>RIVAL MATCH<i>⚔</i></small><div class="rvb-l">${rvPairs.map((x) => (d.blue.includes(x[0]) ? x : [x[1], x[0]])).map(([a, b]) => `<div class="rvb-p"><span class="a">${gname(a)}</span><b class="rvb-vs" aria-label="대"><i>V</i><i>S</i></b><span class="b">${gname(b)}</span></div>`).join('')}</div><p class="rvb-s">숙명의 라이벌이 상대 팀에서 만났어요!</p></div>` : ''}
      ${ev.lanes.map((x, i) => { const g = x.bs - x.rs, both = x.b && x.r, adv = both && g ? (g > 0 ? 'blue' : 'red') : ''; return `<div class="lrow" data-k="l${i}" style="--d:${i};--lc:${LANE_COLOR[x.lane]}">${slot('blue', i)}
        <div class="lmid"><span class="lm-ic">${LANE_ICON[x.lane]}</span><small class="${both ? (g > 0 ? 'blue' : g < 0 ? 'red' : '') : ''} mono">${both ? (g === 0 ? 'EVEN' : (g > 0 ? '◀ ' : '') + Math.abs(g).toFixed(1) + (g < 0 ? ' ▶' : '')) : LANE_NAME[x.lane]}</small></div>
        ${slot('red', i)}${adv ? `<i class="ladv ${adv}" style="--a:${Math.min(1, Math.abs(g) / 12).toFixed(2)}" aria-hidden="true"></i>` : ''}</div>`; }).join('')}
      <div class="talk${TK.open ? ' open' : ''}" data-k="tk" data-a="tTalk">${ic('mega')}<p>${esc(gwTalk(commentary(ev, st).replace('🎙️ ', ''), pw, NM))}</p><button class="talk-more" aria-label="해설 펼치기">${TK.open ? '접기' : '더 보기'}</button></div>
      <div class="syn" data-k="syn"><small>SYNERGY</small>${duo('blue')}<i>VS</i>${duo('red')}${pw ? `<button class="gw-snd" data-a="tGwSnd" title="정마대전 효과음 켜기·끄기" aria-label="정마대전 효과음" aria-pressed="${gwMuted() ? 'false' : 'true'}">${ic(gwMuted() ? 'mute' : 'sound')}</button>` : ''}</div>
    </section>

    <div class="sec-h" data-k="rh"><h2>${ic('rank')}경기 결과 기록</h2>${edit ? '' : sr ? `<span class="tag ok">시리즈 ${sr.ms.length + 1}번째 판</span><span class="mut sm">피어리스: 사용된 챔피언 ${Object.keys(seriesUsed(sid)).length}개 잠김</span><label class="mini"><input type="checkbox" data-c="tNew" ${d.newSeries ? 'checked' : ''}> 새 시리즈로 시작</label>` : '<span class="tag">새 시리즈 1번째 판</span>'}</div>
    <div class="panel${pw ? ` gwp gw-b${pw.blue}` : ''}" data-k="rp">
      <div class="winrow"><button class="wbtn blue ${d.winner === 'blue' ? 'on' : ''}" data-a="tWin" data-w="blue"><small>${pw ? GWH[pw.blue] : 'BLUE'}</small>${NM.blue} 승리</button><button class="wbtn red ${d.winner === 'red' ? 'on' : ''}" data-a="tWin" data-w="red"><small>${pw ? GWH[pw.red] : 'RED'}</small>${NM.red} 승리</button></div>
      <button class="btn block ghost" data-a="tMore">${d.more ? '밴 · KDA · 시간 접기' : '밴 · KDA · 경기 시간 입력 (선택)'}</button>
      ${d.more ? `<div class="more">
        ${['blue', 'red'].map((s) => `<div class="banrow"><small>${s === 'blue' ? 'BLUE BAN' : 'RED BAN'}</small>${d.bans[s].map((b, i) => `<button class="sl-champ" data-a="tBan" data-s="${s}" data-i="${i}">${b ? champIcon(b) : `<span class="ci plus">${ic('plus')}</span>`}</button>`).join('')}</div>`).join('')}
        <div class="kda">${['blue', 'red'].map((s) => `<div>${d[s].map((id, i) => (id ? `<label><span>${LANE_ICON[LANES[i]]} ${pname(id)}</span><input class="inp xs2 mono" id="kda-${id}" inputmode="numeric" placeholder="K/D/A" value="${esc(d.kda[id] || '')}" data-c="tKda" data-id="${id}"></label>` : '')).join('')}</div>`).join('')}</div>
        <label class="mini">경기 시간 <input class="inp" type="datetime-local" value="${esc(d.at)}" data-c="tAt"> <span class="mut">비우면 지금 시각</span></label>
      </div>` : ''}
      <button class="btn pri block big" data-a="tSave">${edit ? '수정 내용 저장' : '경기 결과 저장'}</button>
    </div>
    ${lastSaved && !edit && S.st.MI[lastSaved] ? `<div class="sec-h"><h2>방금 기록한 경기</h2><span class="grow"></span>${kakaoBtn('match', lastSaved)}</div>${matchCard(S.store.data.matches[lastSaved])}` : ''}`;
  },
});

// 예상 승률 원형 그래프: 바깥 금테 + 눈금, 블루·레드 두 호. 가운데에는 승률이 더 높은 팀의 승률을 보여 주고 그 팀의 호를 빛나게 한다.
// 10명이 다 차야 빛나는 효과와 '○○ 예상 승률'을 표시하고, 배치 중에는 흐리게 지금까지의 예상만 보여 준다.
const RC = 2 * Math.PI * 50; // 호의 둘레(반지름 50)
// 우세 팀 점수판 테두리를 따라 도는 빛(바깥 틀이 테두리 모양으로 자르고, 안쪽 빛 판만 회전 → 그래픽 카드가 처리)
const FAV_RING = '<i class="sb-ring" aria-hidden="true"><i></i></i>';
const TK = { open: false }; // 휴대폰 해설: 두 줄만 보이고 누르면 펼침(PC는 늘 다 보임, CSS)
act('tTalk', (d, el) => { TK.open = !TK.open; el.classList.toggle('open', TK.open); const b = el.querySelector('.talk-more'); if (b) b.textContent = TK.open ? '접기' : '더 보기'; });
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
  pickChamp({ title: `${id ? S.st.P[id]?.name : LANE_NAME[LANES[i]]} 챔피언`, used: usedNow(dr, `c${d.s}${i}`), current: dr.champs[d.s][i], rec: id ? champRec(id, LANES[i]) : [], onPick(n) { D().champs[d.s][i] = n; keep(); } });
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
// AI 추천: 라인별 두 사람은 그대로, 블루/레드만 다시 나눈다(챔피언 선택도 사람을 따라간다)
act('tAi', () => {
  const dr = D(); if (!isFull(dr)) return toast('양 팀 10명을 모두 배치해 주세요');
  const r = aiBalance(LANES.map((_, i) => [dr.blue[i], dr.red[i]]), S.st);
  if (!r) return;
  if (!r.swaps) return toast(`이미 가장 균형 잡힌 배치예요 · 점수 차 ${r.diff.toFixed(1)}`);
  LANES.forEach((_, i) => {
    if (r.blue[i] === dr.blue[i]) return;
    [dr.blue[i], dr.red[i]] = [dr.red[i], dr.blue[i]];
    [dr.champs.blue[i], dr.champs.red[i]] = [dr.champs.red[i], dr.champs.blue[i]];
  });
  keep(); burst(innerWidth / 2, innerHeight / 3, 60);
  toast(`AI 추천 배치 · 점수 ${r.bs.toFixed(1)} : ${r.rs.toFixed(1)} (차이 ${r.diff.toFixed(1)})`);
});
// 정마대전 버튼: 문파가 생긴 뒤에는 늘 보인다(흐리게). 10명을 다 배치했고 블루·레드가 각각 한 문파로만(다섯 명 모두) 구성되면 빛난다.
// 누르면 요건·지금 상태를 알려 준다. 저장하면 문파 화면이 경기 당시 소속으로 정마대전을 알아서 센다(따로 저장하는 값 없음)
function gwBadge(d) {
  if (!guildOn()) return '';
  const pw = isFull(d) && pureWar(d.blue, d.red, gOf);
  return `<button class="gwind${pw ? ' on' : ''}" data-a="tGwInfo" aria-pressed="${pw ? 'true' : 'false'}" title="${pw ? '블루·레드가 각각 한 문파로만 구성됐어요. 이 경기는 정마대전으로 기록돼요' : '블루·레드를 각각 한 문파 다섯 명으로 채우면 정마대전이 돼요'}">${pw ? gem(pw.blue) : gem('j')}<b>정마대전</b>${pw ? gem(pw.red) : gem('m')}</button>`;
}
act('tGwInfo', () => { const d = D(); toast(isFull(d) && pureWar(d.blue, d.red, gOf) ? '정마대전 성립! 이 경기를 저장하면 정마대전으로 기록돼요' : '블루·레드를 각각 한 문파 다섯 명으로 채우면 정마대전이 돼요'); });

// ---------- 정마대전 연출(2026-12-03) ----------
// 팀 구성이 정마대전이 되면: 팀 색 = 문파 색(정파 매화 분홍 · 마교 보라, CSS 변수 --blue·--red를 그 칸 안에서만 바꿈), 팀 이름 = 문파 이름,
// 점수판에 문파 메달, 경기장 뒤 깃발, 정파 쪽엔 매화 꽃잎이 떨어지고 마교 쪽엔 보라 마기가 피어오름(계속).
// 성립하는 순간 한 번: 두 문파 메달이 양쪽에서 날아와 부딪히고 섬광·충격파·꽃잎/마기 폭발 + '正魔大戰' 낙관(약 2.4초) + 효과음.
// 움직임은 전부 transform·opacity(그래픽 카드가 처리, 다시 그리기 없음). 연출 칸은 점수판·라인 줄과 따로라 숫자가 바뀌어도 끊기지 않음.
// 가벼운 모드·동작 줄이기에선 움직임 없이 색·그림만. 화면 밖으로 스크롤하면 반복 움직임은 멈춤(app.js offPause)
const GWN = { j: '정파', m: '마교' }, GWH = { j: '正派', m: '魔敎' }, GWC = { j: '正', m: '魔' };
const gwMed = (g) => `<img class="sb-med" src="img/guild/med-${g}.webp" alt="" width="96" height="96" decoding="async" aria-hidden="true">`;
// 꽃잎·마기 위치·속도는 고정 값(무작위 없음 → 다시 그려도 같은 모양이라 움직임이 이어짐)
const gwBits = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
// 키프레임에는 변수를 쓰지 않음(매 프레임 값 계산 없이 그래픽 카드가 그대로 돌림): 위치·속도·지연만 칸마다 다르게, 흔들림 폭은 CSS에서 3가지
const GW_PETAL = gwBits(14, (i) => `<i style="left:${(i * 37 + 5) % 96}%;animation-duration:${(7 + ((i * 5) % 6)).toFixed(1)}s;animation-delay:-${((i * 2.3) % 9).toFixed(1)}s;--sp:${(2.6 + ((i * 3) % 4) * 0.5).toFixed(1)}s;--s:${(0.7 + ((i * 3) % 5) * 0.12).toFixed(2)}"></i>`);
const GW_EMBER = gwBits(12, (i) => `<i style="left:${(i * 41 + 9) % 94}%;animation-duration:${(4.5 + ((i * 3) % 5) * 0.6).toFixed(1)}s;animation-delay:-${((i * 1.7) % 6).toFixed(1)}s;--sp:${(1.8 + ((i * 2) % 3) * 0.4).toFixed(1)}s;--s:${(0.6 + ((i * 7) % 5) * 0.15).toFixed(2)}"></i>`);
const GW_MIST = gwBits(3, (i) => `<b style="left:${[8, 42, 70][i]}%;animation-duration:${[9, 11, 13][i]}s;animation-delay:-${[0, 4, 8][i]}s"></b>`);
const GW_BURST = gwBits(18, (i) => `<i class="${i % 2 ? 'm' : 'j'}${i % 3 ? '' : ' far'}" style="transform:rotate(${i * 20 + (i % 3) * 6}deg)"></i>`);
// 경기장 뒤 깃발·꽃잎·마기: 뼈대(다시 그리기 단위)와 따로 after()에서 경기장 맨 앞에 끼워 넣음 → 정마대전이 되거나 풀려도 화면 전체를 다시 그리지 않음
const gwFx = (pw) => `<div class="gwfx" aria-hidden="true"><i class="gwf f-${pw.blue} sl"></i><i class="gwf f-${pw.red} sr"></i><div class="gw-half gw-j">${GW_PETAL}</div><div class="gw-half gw-m">${GW_EMBER}${GW_MIST}</div></div>`;
// 성립 순간 연출 칸: 예상 승률 원 칸(.sb-mid) 안에 있어 원 가운데에서 부딪힘(위치를 읽어 계산할 필요 없음)
const gwIn = (pw) => `<div class="gwin" aria-hidden="true"><img class="gwi-a" src="img/guild/med-${pw.blue}.webp" alt="" width="96" height="96" decoding="async"><img class="gwi-b" src="img/guild/med-${pw.red}.webp" alt="" width="96" height="96" decoding="async"><i class="gwi-flash"></i><i class="gwi-ring"></i><i class="gwi-ring r2"></i><span class="gwi-burst">${GW_BURST}</span><b class="gwi-t"><em>正魔</em><em>大戰</em></b></div>`;
const GW = { k: '', t: 0, font: false, pw: null };
// 해설 글의 '블루'·'레드'도 문파 이름으로
const gwTalk = (t, pw, nm) => (pw ? t.replace(/블루/g, nm.blue).replace(/레드/g, nm.red) : t);
const gwMuted = () => { try { return localStorage.getItem('naejeon:gwmute') === '1'; } catch { return false; } };
act('tGwSnd', (d, el) => { const m = !gwMuted(); try { localStorage.setItem('naejeon:gwmute', m ? '1' : '0'); } catch {} el.innerHTML = ic(m ? 'mute' : 'sound'); el.setAttribute('aria-pressed', m ? 'false' : 'true'); if (!m) gwSound(); toast(m ? '정마대전 효과음을 껐어요' : '정마대전 효과음을 켰어요'); });
function gwAfter(entering) {
  const a = document.querySelector('#main .arena'), pw = GW.pw, k = a && pw ? pw.blue + pw.red : '';
  if (a && (a.dataset.gw || '') !== k) { // 경기장 칸의 문파 표시·연출 칸을 지금 상태에 맞춤(바뀔 때만)
    a.classList.remove('gw', 'gw-bj', 'gw-bm', 'gw-in'); a.querySelector(':scope>.gwfx')?.remove();
    if (k) { a.classList.add('gw', 'gw-b' + pw.blue); a.insertAdjacentHTML('afterbegin', gwFx(pw)); a.dataset.gw = k; } else delete a.dataset.gw;
  }
  if (entering) GW.k = '';
  if (k && !GW.font) { GW.font = true; if (!document.getElementById('gw-font')) { const f = document.createElement('link'); f.id = 'gw-font'; f.rel = 'stylesheet'; f.href = 'https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&display=swap&text=' + encodeURIComponent('正魔大戰派敎'); document.head.appendChild(f); } }
  if (k && k !== GW.k) gwIntro(a, !entering);
  GW.k = k;
}
// 성립 순간 연출: 메달 그림이 준비되면(최대 0.3초) 다음 프레임에 시작. 위치·크기를 읽지 않음(강제 레이아웃 없음)
function gwIntro(a, snd) {
  clearTimeout(GW.t); a.classList.remove('gw-in');
  const imgs = [...a.querySelectorAll('.gwin img')].map((im) => (im.complete ? 0 : im.decode?.().catch(() => {})));
  Promise.race([Promise.all(imgs), new Promise((r) => setTimeout(r, 300))]).then(() => requestAnimationFrame(() => {
    if (!a.isConnected || !a.classList.contains('gw')) return;
    const t0 = performance.now(); // 소리는 연출 첫 프레임을 막지 않게 다음 차례에 준비하고, 늦은 만큼 당겨서 부딪히는 순간에 맞춤
    if (snd && !gwMuted() && document.visibilityState === 'visible') setTimeout(() => gwSound((performance.now() - t0) / 1000), 0);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; // 한 번뿐인 연출이라 가벼운 모드에서도 보여 줌(계속 도는 꽃잎·마기만 끔)
    a.classList.add('gw-in'); GW.t = setTimeout(() => a.classList.remove('gw-in'), 2600);
  }));
}
// 효과음(파일 없이 Web Audio): 바람 가르는 소리 → 부딪힘(낮은 굉음 + 징) → 맑은 종(정파)·낮은 울림(마교)
let GAC = null, GNZ = null;
document.addEventListener('pointerdown', () => { if (GAC?.state === 'suspended') GAC.resume(); }, { passive: true });
function gwSound(late = 0) {
  try {
    GAC ||= new (window.AudioContext || window.webkitAudioContext)(); if (GAC.state === 'suspended') GAC.resume();
    const A = GAC, t0 = A.currentTime + 0.01 - Math.min(late, 0.4), out = A.createGain(); out.gain.value = 0.9; out.connect(A.destination);
    if (!GNZ) { GNZ = A.createBuffer(1, A.sampleRate, A.sampleRate); const ch = GNZ.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1; } // 잡음 1초 분량은 한 번만 만들어 다시 씀
    const tone = (f, at, d, type = 'sine', v = 0.1, f2 = 0) => { const o = A.createOscillator(), g = A.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0 + at); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + at + d); g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(v, t0 + at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + d); o.connect(g).connect(out); o.start(t0 + at); o.stop(t0 + at + d + 0.05); };
    const noise = (at, d, f1, f2, v) => { const n = A.createBufferSource(); n.buffer = GNZ; const bp = A.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2; bp.frequency.setValueAtTime(f1, t0 + at); bp.frequency.exponentialRampToValueAtTime(f2, t0 + at + d); const g = A.createGain(); g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(v, t0 + at + d * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + d); n.connect(bp).connect(g).connect(out); n.start(t0 + at); n.stop(t0 + at + d + 0.02); };
    noise(0, 0.5, 400, 2600, 0.12); // 날아오는 바람
    tone(120, 0.5, 0.7, 'sine', 0.42, 38); tone(70, 0.5, 0.5, 'triangle', 0.2, 34); noise(0.5, 0.25, 1800, 300, 0.2); // 부딪힘
    [1, 1.48, 2.1, 2.57, 3.12].forEach((k, i) => tone(92 * k, 0.52 + i * 0.004, 2.4 - i * 0.35, 'sine', 0.13 / (1 + i * 0.7))); // 징
    tone(1318, 0.78, 1.1, 'sine', 0.045); tone(1976, 0.9, 0.9, 'sine', 0.03); tone(110, 0.8, 1.4, 'sawtooth', 0.025, 82); // 종 + 마기
  } catch {}
}
act('tSwap', () => { const dr = D(); [dr.blue, dr.red] = [dr.red, dr.blue]; [dr.champs.blue, dr.champs.red] = [dr.champs.red, dr.champs.blue]; [dr.bans.blue, dr.bans.red] = [dr.bans.red, dr.bans.blue]; if (dr.winner) dr.winner = dr.winner === 'blue' ? 'red' : 'blue'; keep(); });
act('tClear', () => { if (confirm('라인업과 입력 내용을 모두 비울까요?')) { draft = blank(); keep(); } });
// 기록을 고칠 때 승패·명단·시각이 바뀌면 시장 경기 수입이 달라진다 → 저장 확인 창에 누가 얼마나 바뀌는지 보여 준다
function mkWarn(dr) {
  const old = edit && S.store.data.matches[edit.id]; if (!old) return '';
  const at = dr.at ? new Date(dr.at).getTime() : Date.now(), imp = mkImpact(old, { ...old, blue: dr.blue, red: dr.red, winner: dr.winner, at });
  return imp.length ? `<p class="tsv-mk">💰 ${esc(mkImpactTxt(imp).trim()).replace(/\n/g, '<br>')}</p>` : '';
}
// 같은 경기 두 번 저장 방지(2026-12-10): 같은 팀 구성으로 여러 판 하는 일은 흔하므로, 열 명의 챔피언까지 모두 같은 경기가
// 12시간 안에 이미 있을 때만 저장 확인 창에 경고를 띄운다(진영이 바뀐 경우도 같은 경기로 본다). 챔피언을 다 안 적었으면 묻지 않는다. 새 기록일 때만
const DUP_MS = 12 * 3600e3;
function dupOf(dr) {
  if (edit) return null;
  const cmap = (blue, red, cb, cr) => { const o = {}; blue.forEach((p, i) => (o[p] = cb?.[i] || '')); red.forEach((p, i) => (o[p] = cr?.[i] || '')); return o; };
  const mine = cmap(dr.blue, dr.red, dr.champs.blue, dr.champs.red), ids = Object.keys(mine);
  if (ids.length !== 10 || !ids.every((p) => mine[p])) return null;
  const team = (a) => [...a].sort().join(), tb = team(dr.blue), tr = team(dr.red), at = dr.at ? new Date(dr.at).getTime() : Date.now();
  return Object.values(S.store.data.matches || {}).filter((m) => m && !m.deleted && Math.abs(+m.at - at) < DUP_MS && ((team(m.blue) === tb && team(m.red) === tr) || (team(m.blue) === tr && team(m.red) === tb)))
    .find((m) => { const c = cmap(m.blue, m.red, m.champs?.blue, m.champs?.red); return ids.every((p) => c[p] === mine[p]); }) || null;
}
act('tSave', async (d, btn) => {
  const dr = D(), all = [...dr.blue, ...dr.red];
  if (!all.every(Boolean) || new Set(all).size !== 10) return toast('양 팀 10명을 모두 배치해 주세요');
  if (!dr.winner) return toast('승리팀을 선택해 주세요');
  if (!d.ok) { // 잘못 누름 방지: 이긴 팀과 명단을 한 번 더 보여 주고 저장
    const dup = dupOf(dr);
    const nm = (ids) => ids.map((p, i) => `<li><small>${LANE_NAME[LANES[i]]}</small>${esc(S.st.P[p]?.name || '?')}</li>`).join('');
    modal(`${mh(edit ? '수정 내용 저장' : '경기 결과 저장')}<div class="tsv"><p class="tsv-h ${dr.winner}"><b>${dr.winner === 'blue' ? '블루' : '레드'} 승리</b>로 저장할까요?</p><div class="tsv-t"><ol class="blue ${dr.winner === 'blue' ? 'win' : ''}"><h4>BLUE${dr.winner === 'blue' ? ' 🏆' : ''}</h4>${nm(dr.blue)}</ol><ol class="red ${dr.winner === 'red' ? 'win' : ''}"><h4>RED${dr.winner === 'red' ? ' 🏆' : ''}</h4>${nm(dr.red)}</ol></div>
      ${mkWarn(dr)}${dup ? `<p class="tsv-dup">⚠️ <b>같은 팀·같은 챔피언 경기가 이미 있어요</b><br>${fmtDT(dup.at)} · ${dup.winner === 'blue' ? '블루' : '레드'} 승리로 저장된 경기와 열 명의 챔피언이 모두 같아요. 같은 판을 두 번 저장하는 건 아닌지 확인해 주세요.</p>` : ''}<div class="row tsv-b"><button class="btn" data-a="close">취소</button><button class="btn pri" id="tsv-ok" data-a="tSave" data-ok="1">${dup ? '그래도 저장' : '저장'}</button></div></div>`, 'tsv-sheet');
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
    snap: sameLine && old.snap ? old.snap : { bs: ev.bs, rs: ev.rs, pBlue: +ev.pBlue.toFixed(4) },
    ...((dr.gw ?? old?.gw) ? { gw: true } : {}), // 문파전으로 짠 경기(문파 화면의 문파전 기록)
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
  draft = { ...blank(), blue: dr.blue, red: dr.red }; // 같은 팀으로 다음 판을 바로 기록할 수 있게 라인업은 유지
  keep(); window.scrollTo(0, 0); document.getElementById('main').scrollTop = 0;
});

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
document.addEventListener('touchmove', (e) => { if (DG.on) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', (e) => { if (DG.from && DG.touch) e.preventDefault(); });
document.addEventListener('click', (e) => { if (DG.block) { DG.block = false; e.stopPropagation(); e.preventDefault(); } }, true);
