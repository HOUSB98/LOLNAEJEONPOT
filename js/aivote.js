// AI 추천 투표(2026-12-18): 팀 구성하기에서 누가 'AI 추천'을 누르면 접속자 모두의 화면(어느 화면에 있든)에 같은 투표 창이 뜬다.
// 기준 4가지(탑·정글 vs 미드·바텀 / 탑·미드 vs 정글·바텀 / 탑·바텀 vs 정글·미드 / 점수 최소차)로 나눈 팀을 카드로 미리 보여 주고,
// 누구나 카드를 눌러 의견(익명, 몇 명이 골랐는지만)을 낸다. 최종 선택은 창을 연 사람만. 연 사람이 30초 안에 확정하지 않으면
// 가장 많이 고른 기준으로 자동 확정(같으면 연 사람이 고른 것 → 점수 차가 작은 것, 아무도 안 고르면 점수 최소차).
// 확정되면 모든 접속자가 같은 서버 시각(goAt)에 창을 닫고 팀 구성하기로 가서, 그 기준의 팀 + 색감 효과(균형·접전·우세·도전) + 기준 연결선이 같이 나온다.
// 창은 닫을 수 없다(Esc·바깥 누르기·뒤로 가기로도 안 닫힘). 연 사람만 '취소'로 모두의 창을 닫을 수 있다(팀은 그대로).
// meta/aivote 문서 하나로 모두 같은 화면: { rid, status: open|done|closed, owner(연 기기), ok(연 사람의 투표 키), by, at, endAt, base, opts, votes, pick, auto, goAt }
// opts[기준] = { blue[5], red[5], bs, rs, diff, ok(엇갈리게 나눌 수 있음), a(앞 묶음이 강한 팀) } — 연 순간의 라인업으로 한 번 계산해 모두 같은 카드를 본다.
// votes[투표 키] = '기준@rid'(투표 키 = 로그인한 선수, 없으면 기기). 다른 판의 표는 세지 않는다.
import { S, act, esc, modal, closeModal, toast, ic, go, refresh, gname, uid, LANES, LANE_ICON, LANE_COLOR } from './core.js';
import { aiBalance, AI_KEYS, AI_SPLITS, splitName, laneScore } from './stats.js';
import { applyAiDraft, mtReplay, tierOfGap, tierName } from './today.js';
import { nick, cid } from './social.js';

const VOTE_MS = 30e3; // 투표 시간
const GO_LEAD = 1800; // 확정 → 모두 같이 닫히기까지(확정된 카드를 잠깐 보여 줌)
const GRACE = 15e3; // 마감 뒤 이 시간 안에는 누구든 자동 확정을 대신 할 수 있음(지나면 끝난 판으로 보고 새로 열 수 있음)
const GO_STALE = 20e3; // 한참 지난 이동 신호(늦게 접속한 사람)는 무시
const AV = { went: '', tick: 0, autoTry: '', mine: null, fb: 0 };
const NO = { tj: '①', tm: '②', tb: '③', min: '④' };
const SUB = { tj: '한 팀은 탑·정글, 다른 팀은 미드·바텀이 강하게', tm: '한 팀은 탑·미드, 다른 팀은 정글·바텀이 강하게', tb: '한 팀은 탑·바텀, 다른 팀은 정글·미드가 강하게', min: '라인 묶음 상관없이 두 팀 점수 합 차이를 가장 작게' };
const GRP = { top: 'top', jg: 'jg', mid: 'mid', adc: 'bot', sup: 'bot' };
const TN = { blue: '블루', red: '레드' };

const cur = () => { const d = S.store?.data?.meta?.aivote; return d && d.rid ? d : null; };
const now = () => S.store.serverNow();
const live = (d) => !!d && d.status === 'open' && now() < (+d.endAt || 0) + GRACE;
const voter = () => { try { return localStorage.getItem('naejeon:me:' + S.key) || cid; } catch { return cid; } };
const isOwner = (d) => !!d && d.owner === cid;
const view = () => document.querySelector('#modal.on .av');
const r2 = (v) => Math.round(v * 100) / 100;
const nm = (id) => gname(id); // 이스케이프·칭호 포함 HTML
export const aiVoteLive = () => live(cur());

// 표 세기: 이번 판(rid) 표만, 엇갈리게 못 나누는 기준의 표는 빼고
function tally(d) {
  const c = Object.fromEntries(AI_KEYS.map((k) => [k, 0]));
  for (const v of Object.values(d.votes || {})) { const [k, r] = String(v).split('@'); if (r === d.rid && k in c && d.opts?.[k]?.ok) c[k]++; }
  return c;
}
const myVote = (d) => { if (AV.mine?.rid === d.rid) return AV.mine.k; const [k, r] = String(d.votes?.[voter()] || '').split('@'); return r === d.rid ? k : ''; };
const ownerVote = (d) => { const [k, r] = String(d.votes?.[d.ok] || '').split('@'); return r === d.rid ? k : ''; };
// 자동 확정 기준: 가장 많이 고른 것 → 같으면 연 사람이 고른 것 → 점수 차가 작은 것 → 카드 순서. 아무도 안 골랐으면 점수 최소차
export function aiWinner(d) {
  const c = tally(d), keys = AI_KEYS.filter((k) => d.opts?.[k]?.ok), max = Math.max(0, ...keys.map((k) => c[k]));
  if (!max) return d.opts?.min?.ok ? 'min' : keys[0] || '';
  const top = keys.filter((k) => c[k] === max);
  if (top.length === 1) return top[0];
  const ov = ownerVote(d); if (top.includes(ov)) return ov;
  return top.sort((a, b) => d.opts[a].diff - d.opts[b].diff || AI_KEYS.indexOf(a) - AI_KEYS.indexOf(b))[0];
}
// 연 순간의 라인업으로 기준 4가지 계산(모두 같은 카드를 보도록 문서에 적어 둠)
function makeOpts(pairs) {
  const o = {};
  for (const k of AI_KEYS) {
    const r = aiBalance(pairs, S.st, k);
    if (!r) return null;
    const fail = !!r.split?.fail;
    o[k] = { blue: [...r.blue], red: [...r.red], bs: r2(r.bs), rs: r2(r.rs), diff: r2(Math.abs(r.bs - r.rs)), ok: !fail, a: fail ? '' : r.split?.a || '' };
  }
  return o;
}

// ---------- 열기 ----------
export async function openAiVote(pairs) {
  if (!S.store) return;
  const d = cur();
  if (live(d)) { show(d); return; } // 이미 누가 열어 둠 → 그 창
  if (pairs.length !== 5 || pairs.some((p) => !p[0] || !p[1])) return toast('양 팀 10명을 모두 배치해 주세요');
  await S.store.syncServerClock?.();
  const opts = makeOpts(pairs); if (!opts) return toast('양 팀 10명을 모두 배치해 주세요');
  const t = now();
  const doc = { rid: uid(), status: 'open', owner: cid, ok: voter(), by: nick() || '익명', at: t, endAt: t + VOTE_MS, base: { blue: pairs.map((p) => p[0]), red: pairs.map((p) => p[1]) }, opts, votes: {}, pick: '', auto: false, goAt: 0 };
  let res = null;
  try { res = await S.store.tx('meta', 'aivote', (x) => (live(x && x.rid ? x : null) ? null : doc)); }
  catch (e) { return toast('AI 추천 창을 열지 못했어요: ' + (e.code || e.message)); }
  const n = S.store.mode === 'local' ? cur() : res && typeof res === 'object' ? res : cur(); // 체험 모드의 tx는 true/false만 돌려준다
  if (n && (n.status === 'open' || n.rid === doc.rid)) show(n);
}

// ---------- 창 ----------
const tierTag = (g) => { const t = tierOfGap(g), m = tierName(t); return m ? `<span class="av-t t-${t}" title="${esc(m.tip)}"><em>${m.k}</em>${m.ko}</span>` : ''; };
function card(d, k, i) {
  const o = d.opts?.[k]; if (!o) return '';
  const G = AI_SPLITS[k], strong = (l) => { if (!G || !o.a) return ''; const g = GRP[l]; return G[0].includes(g) ? o.a : o.a === 'blue' ? 'red' : 'blue'; };
  const same = LANES.every((_, j) => o.blue[j] === d.base?.blue?.[j] && o.red[j] === d.base?.red?.[j]);
  const ab = o.a === 'blue' ? 'red' : 'blue', [ga, gb] = (splitName(k) || '').split(' vs ');
  const note = !o.ok ? '' : G ? `<b class="${o.a}">${TN[o.a]}</b> ${ga} 강세 · <b class="${ab}">${TN[ab]}</b> ${gb} 강세` : '라인 묶음 상관없이 두 팀 점수 합을 가장 가깝게';
  const rows = LANES.map((l, j) => { const s = strong(l);
    const cell = (side) => { const id = o[side][j]; return `<span class="av-n ${side}${s === side ? ' st' : ''}"><span class="av-nm">${nm(id)}</span><i class="mono">${laneScore(S.st, id, l).toFixed(1)}</i></span>`; };
    return `<div class="av-r" style="--lc:${LANE_COLOR[l]}">${cell('blue')}<span class="av-l">${LANE_ICON[l]}</span>${cell('red')}</div>`; }).join('');
  return `<button class="av-c${o.ok ? '' : ' off'}" data-a="avVote" data-k="${k}" style="--i:${i}" ${o.ok ? '' : 'disabled'} aria-pressed="false">
    <span class="av-ch"><span class="av-no">${NO[k]}</span><span class="av-tt"><b>${splitName(k)}</b><small>${SUB[k]}</small></span><span class="av-cnt"><b class="mono" data-av="n">0</b><small>표</small></span></span>
    ${o.ok ? `<span class="av-pips" data-av="pips"></span>
    <span class="av-sc"><span class="blue">BLUE <b class="mono">${o.bs.toFixed(1)}</b></span><span class="av-mid">${tierTag(o.diff)}<small>차 <b class="mono">${o.diff.toFixed(1)}</b>${same ? ' · 지금 배치' : ''}</small></span><span class="red"><b class="mono">${o.rs.toFixed(1)}</b> RED</span></span>
    <span class="av-rows">${rows}</span>
    <span class="av-note">${note}</span>` : `<span class="av-off">${ic('x')}이 멤버로는 ${splitName(k)}로 엇갈리게 나눌 수 없어요</span>`}
    <span class="av-mine"><i class="av-ck">✓</i>내 선택</span><span class="av-win" aria-hidden="true">확정</span>
  </button>`;
}
function html(d) {
  const own = isOwner(d);
  return `<i class="lock" hidden></i>
  <div class="av-h"><div class="av-hl"><small><i class="live"></i>LIVE · 모두 같은 화면</small><h2>${ic('bolt')}AI 팀 나누기</h2>
    <p class="av-sub" data-av="sub"><b>${esc(d.by || '익명')}</b>님이 열었어요 · 원하는 기준 카드를 눌러 의견을 보내 주세요 <span class="mut">(익명 · 몇 명이 골랐는지만 보여요)</span></p></div>
    <div class="av-clock" data-av="clock"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle class="av-arc" cx="22" cy="22" r="19" data-av="arc"/></svg><b class="mono" data-av="sec">30</b></div></div>
  <div class="av-grid">${AI_KEYS.map((k, i) => card(d, k, i)).join('')}</div>
  <div class="av-foot"><span class="av-info" data-av="info"></span><span class="grow"></span>
    ${own ? `<button class="btn ghost" data-a="avCancel">취소</button><button class="btn pri av-go" data-a="avGo" disabled><i class="av-ck">✓</i><span data-av="golbl">기준을 골라 주세요</span></button>` : `<span class="av-who">최종 선택은 <b>${esc(d.by || '연 사람')}</b>님 · 30초가 지나면 가장 많이 고른 기준으로</span>`}</div>`;
}
function show(d) {
  let el = view();
  if (!el || el.dataset.rid !== d.rid) {
    modal(`<div class="av" data-rid="${esc(d.rid)}"></div>`, 'av-sheet');
    el = view(); if (!el) return;
    el.innerHTML = html(d);
  }
  paint(d); startTick();
}
// 바뀐 부분만: 표 수·내 선택·확정 상태(창 전체를 다시 그리지 않아 누르는 중에 카드가 사라지지 않음)
function paint(d) {
  const el = view(); if (!el || el.dataset.rid !== d.rid) return;
  const c = tally(d), mine = myVote(d), total = Object.values(c).reduce((a, b) => a + b, 0), done = d.status === 'done';
  el.classList.toggle('done', done);
  el.querySelectorAll('.av-c').forEach((b) => {
    const k = b.dataset.k, n = c[k] || 0;
    const nb = b.querySelector('[data-av=n]');
    if (nb && nb.textContent !== String(n)) { // 표 수가 바뀐 카드만 고친다
      nb.textContent = n; nb.classList.remove('bump'); requestAnimationFrame(() => nb.classList.add('bump'));
      const pp = b.querySelector('[data-av=pips]'); if (pp) pp.innerHTML = '<i></i>'.repeat(Math.min(n, 12)) + (n > 12 ? `<em>+${n - 12}</em>` : '');
    }
    const sh = total ? (n / total).toFixed(3) : '0'; if (b.style.getPropertyValue('--share') !== sh) b.style.setProperty('--share', sh);
    b.classList.toggle('mine', mine === k); b.setAttribute('aria-pressed', mine === k ? 'true' : 'false');
    b.classList.toggle('win', done && d.pick === k); b.classList.toggle('lose', done && d.pick !== k);
    b.classList.toggle('lead', !done && total > 0 && n === Math.max(...Object.values(c)));
  });
  const info = el.querySelector('[data-av=info]');
  if (info) info.innerHTML = done ? '' : `${ic('users')}투표 <b class="mono">${total}</b>명${mine ? ` · 내 선택 <b>${NO[mine]}</b>` : ''}`;
  const go = el.querySelector('[data-a=avGo]');
  if (go) { go.disabled = done || !mine; const lb = go.querySelector('[data-av=golbl]'); if (lb) lb.textContent = mine ? `${NO[mine]} ${splitName(mine)}(으)로 확정` : '기준을 골라 주세요'; }
  if (done) {
    const sub = el.querySelector('[data-av=sub]');
    if (sub) sub.innerHTML = `<i class="av-ck">✓</i><b>${NO[d.pick]} ${splitName(d.pick)}</b>(으)로 확정! ${d.auto ? '<span class="mut">30초가 지나 가장 많이 고른 기준</span> · ' : ''}곧 팀 구성하기로 이동해요`;
    el.querySelectorAll('[data-a=avCancel],[data-a=avGo]').forEach((x) => { x.disabled = true; });
  }
}
// 남은 시간(서버 시각 기준) · 마감되면 자동 확정(연 사람이 먼저, 다른 사람은 조금 뒤에 대신)
function startTick() {
  if (AV.tick) return;
  const step = () => {
    const el = view(), d = cur();
    if (!el || !d || el.dataset.rid !== d.rid) { clearInterval(AV.tick); AV.tick = 0; return; }
    const rem = Math.max(0, (+d.endAt || 0) - now());
    const sec = el.querySelector('[data-av=sec]'), arc = el.querySelector('[data-av=arc]'), ck = el.querySelector('[data-av=clock]');
    if (d.status === 'open') {
      const s = String(Math.ceil(rem / 1000)); if (sec && sec.textContent !== s) sec.textContent = s;
      if (arc) arc.style.strokeDashoffset = (119.4 * (1 - rem / VOTE_MS)).toFixed(1);
      ck?.classList.toggle('hot', rem <= 5000);
      const wait = isOwner(d) ? 0 : 1500 + (cid.charCodeAt(0) % 10) * 120; // 여럿이 동시에 쓰지 않게 조금씩 어긋나게
      if (rem <= 0 && now() - d.endAt >= wait && AV.autoTry !== d.rid && live(d)) { AV.autoTry = d.rid; finalize(d.rid, ''); }
      if (rem <= 0 && now() - d.endAt > 6000 && AV.autoTry === d.rid) AV.autoTry = ''; // 실패했으면 다시 시도
    } else ck?.classList.add('fin');
  };
  step(); AV.tick = setInterval(step, 200);
}

// ---------- 투표·확정·취소 ----------
act('avVote', async (_, el) => {
  const d = cur(), k = el.dataset.k; if (!d || d.status !== 'open' || !d.opts?.[k]?.ok) return;
  if (now() >= d.endAt && !isOwner(d)) return toast('투표 시간이 끝났어요');
  if (myVote(d) === k) return;
  const me = voter(), v = k + '@' + d.rid;
  AV.mine = { rid: d.rid, k }; paint(d); // 저장을 기다리지 않고 바로 표시
  try {
    if (S.store.mode === 'firebase') await S.store.patch('meta', 'aivote', { votes: { [me]: v } });
    else await S.store.tx('meta', 'aivote', (x) => (x && x.rid === d.rid && x.status === 'open' ? { ...x, votes: { ...(x.votes || {}), [me]: v } } : null));
  } catch (e) { AV.mine = null; paint(cur() || d); return toast('투표 실패: ' + (e.code || e.message)); }
  const n = cur(); if (n) paint(n);
});
act('avGo', async (_, el) => {
  const d = cur(); if (!d || d.status !== 'open' || !isOwner(d)) return;
  const k = myVote(d); if (!k) return toast('먼저 기준 카드를 골라 주세요');
  el.disabled = true;
  await finalize(d.rid, k);
});
act('avCancel', async () => {
  const d = cur(); if (!d || d.status !== 'open' || !isOwner(d)) return;
  if (!confirm('AI 추천을 취소할까요? 모두의 창이 닫히고 팀은 그대로예요.')) return;
  try { await S.store.tx('meta', 'aivote', (x) => (x && x.rid === d.rid && x.status === 'open' ? { ...x, status: 'closed' } : null)); } catch (e) { return toast('취소 실패: ' + (e.code || e.message)); }
  closeAv(); toast('AI 추천을 취소했어요');
});
async function finalize(rid, k) {
  let res = null;
  try {
    res = await S.store.tx('meta', 'aivote', (x) => {
      if (!x || x.rid !== rid || x.status !== 'open') return null;
      const pick = k || aiWinner(x); if (!x.opts?.[pick]?.ok) return null;
      return { ...x, status: 'done', pick, auto: !k, goAt: now() + GO_LEAD };
    });
  } catch (e) { if (k) { toast('확정 실패: ' + (e.code || e.message)); paint(cur()); } return; }
  const n = S.store.mode === 'local' ? cur() : res && typeof res === 'object' ? res : null;
  if (!n || n.rid !== rid || n.status !== 'done') return;
  const o = n.opts[n.pick];
  applyAiDraft(o.blue, o.red, n.pick, n.rid, true); // 확정한 사람이 공용 라인업에 적는다(다른 기기는 goAt에 같은 값으로 바로 바꿔 보여 줌)
  onDone(n);
}
function closeAv() { clearInterval(AV.tick); AV.tick = 0; if (view()) closeModal(); }
function onDone(d) {
  paint(d);
  if (d.goAt) goAi(d);
}
// 확정 → 모두 같은 서버 시각에 창을 닫고 팀 구성하기로(어느 화면에 있든). 색감 효과는 그 순간 처음부터(효과음 포함)
function goAi(d) {
  const key = d.rid + ':' + d.goAt; if (AV.went === key) return; AV.went = key;
  const late = now() - d.goAt; if (late > GO_STALE) return;
  setTimeout(() => {
    const o = d.opts?.[d.pick]; if (!o) return;
    applyAiDraft(o.blue, o.red, d.pick, d.rid, false);
    mtReplay();
    clearInterval(AV.tick); AV.tick = 0;
    if (view()) closeModal();
    if (S.page !== 'today') go('#/today'); else refresh();
    // 확정한 사람의 라인업 저장이 오지 않으면(그 기기가 바로 꺼짐 등) 내가 대신 저장
    clearTimeout(AV.fb); AV.fb = setTimeout(() => { const r = S.store.data.meta?.todayDraft; if (r?.aiRid !== d.rid && cur()?.rid === d.rid) applyAiDraft(o.blue, o.red, d.pick, d.rid, 'force'); }, 5000 + (cid.charCodeAt(1) % 10) * 300);
  }, Math.max(0, -late));
}

// ---------- 다른 사람의 변경 받기(app.js 의 meta 구독이 바뀔 때마다 부름) ----------
export function watchAiVote(initial) {
  const d = cur(); if (!d) return;
  if (!S.st) { setTimeout(() => watchAiVote(initial), 200); return; } // 처음 접속: 통계(S.st)는 첫 화면을 그릴 때 계산되므로 그 뒤에 창을 그림
  if (initial) { // 처음 접속: 이미 지난 이동 신호는 무시, 진행 중인 투표는 바로 보여 줌
    if (d.status === 'done' && d.goAt && now() - d.goAt > 3000) AV.went = d.rid + ':' + d.goAt;
  }
  const mine = view()?.dataset.rid === d.rid;
  if (d.status === 'open') { if (live(d)) { if (mine) paint(d); else show(d); } else if (mine) closeAv(); }
  else if (d.status === 'done') { if (mine) paint(d); if (d.goAt) goAi(d); }
  else if (d.status === 'closed' && mine) { closeAv(); toast('AI 추천이 취소됐어요'); }
}
