// 라인 등수(2026-12-15, 왼쪽 메뉴 기록 > '라인 등수', 따로 있는 화면): 접속자가 라인마다 1~10등을 매기고, 마감 뒤 모두의 생각을 모아 본다.
// 탭: 등수 매기기 · 종합 등수(마감 뒤) · 전체 용지(마감 뒤, 익명)
// 진행 정보 meta/lrank = { cur: 진행 중인 회차 id | '', rounds: [{ id, at, title, closedAt }], voters: { 회차: { 선수id: 시각 } } }
//   → 누가 참여했는지(실명)만 여기에 남는다.
// 용지 lrb/{id} = { r: 회차, top:[선수id…], jg, mid, adc, sup, deleted:false } — 이름·시각 없음, 아무도 실시간으로 받지 않는다.
//   다시 제출할 수 있게 용지 id는 sha('lrank:회차:선수')로 정해 같은 칸을 덮어쓴다(그래서 DB를 직접 뜯어보면 이어 볼 수는 있음 — 화면에는 절대 안 나옴).
// 마감은 관리자(PIN). 결과 탭(종합 등수·전체 용지)은 관리자이거나 관리자가 정한 '열람 PIN'(meta/settings.lrPinHash = sha('lrank:PIN'),
// 점수 담당자에게 알려 줌)을 넣은 기기만, 마감 뒤에 본다. 연 사람이 용지를 한 번 읽어(byField) 이 기기 안에서 계산한다(저장하는 통계 없음).
// 화면 단계의 잠금(데이터 보안은 초대 링크·Firestore 규칙 몫).
import { S, page, act, esc, refresh, toast, ic, needAdmin, isAdmin, loginId, sha, emptyBox, settings, LANES, LANE_NAME, LANE_ICON, LANE_COLOR } from './core.js';
import { sysChat } from './social.js';

// 2026-12-15: 10명 제한 없앰. 라인마다 등록 선수 전원까지 원하는 등수만큼만 넣고 제출 가능
const cap = () => Math.max(1, players().length); // 칸 수 = 선수 수
const TABS = [['do', '등수 매기기'], ['sum', '종합 등수'], ['all', '전체 용지']];
const L = { tab: 'do', lane: 'top', view: '', draft: null, dkey: '', mineAsk: '', busy: false, res: {}, loading: '', cnt: {} };
const now = () => Math.round(S.store?.serverNow?.() || Date.now());
const meta = () => S.store.data.meta?.lrank || {};
const rounds = () => (Array.isArray(meta().rounds) ? meta().rounds : []).filter((r) => r && r.id).sort((a, b) => b.at - a.at);
const curRound = () => { const m = meta(); return m.cur ? rounds().find((r) => r.id === m.cur && !r.closedAt) || null : null; };
const voters = (rid) => Object.entries(meta().voters?.[rid] || {}).sort((a, b) => a[1] - b[1]).map(([pid]) => pid);
const players = () => (S.st?.list || []).slice().sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
const nameOf = (pid) => S.st?.P?.[pid]?.name || '(지운 선수)';
const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
const ballotId = async (rid, pid) => (await sha(`lrank:${rid}:${pid}`)).slice(0, 24);
const empty = () => Object.fromEntries(LANES.map((l) => [l, []]));
const clean = (b) => Object.fromEntries(LANES.map((l) => [l, (Array.isArray(b?.[l]) ? b[l] : []).filter((x, i, a) => typeof x === 'string' && x && a.indexOf(x) === i).slice(0, 100)]));
const viewKey = () => 'naejeon:lrview:' + S.key;
const canSee = () => isAdmin() || (!!settings().lrPinHash && (() => { try { return sessionStorage.getItem(viewKey()) === settings().lrPinHash; } catch { return false; } })());
const dkey = (rid) => `naejeon:lrank:${S.key}:${rid}:${loginId()}`;

// 내 용지(작성 중): 이 기기에 저장 → 없으면 제출한 용지를 서버에서 한 번 받아 옴
function draft(rid) {
  const k = dkey(rid);
  if (L.dkey !== k) {
    L.dkey = k; L.draft = null;
    try { const v = JSON.parse(localStorage.getItem(k) || 'null'); if (v) L.draft = clean(v); } catch {}
    if (!L.draft) {
      L.draft = empty();
      const me = loginId();
      if (me && meta().voters?.[rid]?.[me] && L.mineAsk !== k) {
        L.mineAsk = k;
        ballotId(rid, me).then((id) => S.store.get('lrb', id)).then((b) => { if (b && L.dkey === k && !LANES.some((l) => L.draft[l].length)) { L.draft = clean(b); save(); refresh(); } }).catch(() => {});
      }
    }
  }
  return L.draft;
}
function save() { try { localStorage.setItem(L.dkey, JSON.stringify(L.draft)); } catch {} }

// ---------- 결과 계산(마감 뒤) ----------
async function load(rid) {
  if (L.res[rid] || L.loading === rid) return;
  L.loading = rid;
  try {
    const out = []; let after = '';
    for (let i = 0; i < 20; i++) {
      const b = await S.store.byField('lrb', 'r', rid, after, 100);
      out.push(...b.map((x) => ({ id: x.id, ...clean(x) })).filter((x) => LANES.some((l) => x[l].length)));
      if (b.length < 100) break; after = b[b.length - 1].id;
    }
    L.res[rid] = out; // 문서 id(해시) 순서 = 제출 순서와 무관
  } catch (e) { console.warn('[lrank] 용지 읽기 실패', e); toast('결과를 불러오지 못했어요'); }
  finally { L.loading = ''; refresh(); }
}
// 점수(2026-12-15~): 1등 N점, 2등 N−1점 …(N = 선수 수). 안 넣은 사람은 그 용지에서 제외(잘 모르는 사람은 빼고 매기라고, 2026-12-15 요청)
// → 라인 점수 = 받은 점수 합 ÷ 그 사람을 넣은 용지 수. 넣은 용지가 그 라인 용지의 절반 미만이면 few(반영 적음 표시). 예전 설명: = 받은 점수 합 ÷ 그 라인을 매긴 용지 수(안 뽑힌 용지는 0점) → 높은 순
export function tally(ballots, N = cap()) {
  const lane = {}, total = {};
  for (const l of LANES) {
    const bs = ballots.filter((b) => b[l]?.length), n = bs.length, m = {};
    for (const b of bs) b[l].forEach((pid, i) => { const x = (m[pid] ||= { pid, pts: 0, k: 0, rs: 0, first: 0 }); x.pts += Math.max(1, N - i); x.k++; x.rs += i + 1; if (!i) x.first++; });
    lane[l] = Object.values(m).map((x) => ({ ...x, sc: x.pts / x.k, avg: x.rs / x.k, n, few: x.k * 2 < n })).sort((a, b) => b.sc - a.sc || b.k - a.k || b.first - a.first || a.avg - b.avg);
    lane[l].n = n;
    for (const x of lane[l]) { const t = (total[x.pid] ||= { pid: x.pid, sc: 0, k: 0, rs: 0, lanes: {} }); t.sc += x.sc; t.lanes[l] = x.sc; t.k += x.k; t.rs += x.rs; }
  }
  const tn = LANES.reduce((a, l) => a + lane[l].n, 0); // 합산: 다섯 라인 용지 수 합 중 넣어 준 횟수가 절반 미만이면 반영 적음
  return { lane, total: Object.values(total).map((t) => ({ ...t, avg: t.rs / t.k, n: tn, few: t.k * 2 < tn })).sort((a, b) => b.sc - a.sc || b.k - a.k) };
}

// ---------- 화면 ----------
// 결과 열람 가능한 사람(점수 담당자·관리자)에게만: 모든 라인 합쳐 20명 이하로 매긴 참여자 이름을 빨간색으로(2026-12-15 요청 10명 미만 → 2026-12-16 20명 이하).
// 용지 id = 회차+선수 해시라 이 기기에서 맞춰 볼 수 있다. 참여자 명단(제출 시각 포함)이 바뀌면 다시 센다
const SHORT = 20; // 이 수 이하면 빨간색
const vsig = (rid) => Object.entries(meta().voters?.[rid] || {}).map((x) => x.join(':')).sort().join();
async function loadCnt(rid, sig) {
  const c = (L.cnt[rid] = { sig, n: null });
  try {
    let bs = L.res[rid];
    if (!bs || curRound()?.id === rid) {
      bs = []; let after = '';
      for (let i = 0; i < 20; i++) { const b = await S.store.byField('lrb', 'r', rid, after, 100); bs.push(...b.map((x) => ({ id: x.id, ...clean(x) }))); if (b.length < 100) break; after = b[b.length - 1].id; }
    }
    const by = Object.fromEntries(bs.map((b) => [b.id, LANES.reduce((a, l) => a + b[l].length, 0)])), n = {};
    for (const pid of voters(rid)) n[pid] = by[await ballotId(rid, pid)] ?? 0;
    if (L.cnt[rid] === c) { c.n = n; refresh(); }
  } catch (e) { console.warn('[lrank] 참여자 용지 세기 실패', e); }
}
const shortOf = (rid) => {
  if (!canSee()) return null;
  const sig = vsig(rid), c = L.cnt[rid];
  if (!c || c.sig !== sig) { loadCnt(rid, sig); return null; }
  return c.n;
};
const who = (rid) => {
  const v = voters(rid), n = shortOf(rid), red = (p) => n && n[p] <= SHORT;
  const nm = (p) => (red(p) ? `<em class="lr-short">${esc(nameOf(p))}</em>` : esc(nameOf(p)));
  return `<div class="lr-who"><b>${ic('users')}참여 ${v.length}명</b>${v.length ? `<span>${v.map(nm).join(' · ')}</span>` : '<span class="mut">아직 없어요</span>'}</div>`;
};
const adminRow = (cur) => `<div class="lr-adm">${cur ? `<button class="btn xs ghost" data-a="lrClose">${ic('lock')}마감하기</button>` : `<button class="btn xs gold" data-a="lrStart">${ic('plus')}새로 시작</button>`}<button class="btn xs ghost" data-a="lrPinSet">${ic('eye')}결과 열람 PIN ${settings().lrPinHash ? '바꾸기' : '정하기'}</button><small class="mut">관리자 PIN 필요</small></div>`;
// 결과 탭 잠금: 관리자 또는 열람 PIN
const gate = () => settings().lrPinHash
  ? emptyBox('lock', '점수 담당자·관리자만 볼 수 있어요', '관리자가 정한 결과 열람 PIN을 넣어 주세요. 이 창을 닫기 전까지 열려 있어요.', `<form class="lr-pin"><input class="inp mono" id="lrpin" type="password" inputmode="numeric" autocomplete="off" placeholder="열람 PIN"><button class="btn pri" data-a="lrUnlock">열기</button></form><button class="btn xs ghost" data-a="lrAdm">${ic('shield')}관리자로 열기</button>`)
  : emptyBox('lock', '점수 담당자·관리자만 볼 수 있어요', '아직 결과 열람 PIN이 없어요. 관리자가 \'등수 매기기\' 탭 아래에서 정할 수 있어요.', `<button class="btn xs ghost" data-a="lrAdm">${ic('shield')}관리자로 열기</button>`);

function doTab(cur) {
  if (!cur) {
    const last = rounds()[0];
    return emptyBox('vote', '지금은 진행 중인 라인 등수 매기기가 없어요', last ? `지난 회차(${esc(last.title)})는 '종합 등수'·'전체 용지' 탭에서 볼 수 있어요.` : '관리자가 시작하면 여기서 라인마다 1~10등을 매길 수 있어요.', adminRow(null));
  }
  const me = loginId();
  if (!me) return `${who(cur.id)}${emptyBox('lock', '선수로 로그인해야 참여할 수 있어요', '등록된 선수 이름으로 들어오면 등수를 매길 수 있어요.')}${adminRow(cur)}`;
  const d = draft(cur.id), list = d[L.lane], done = !!meta().voters?.[cur.id]?.[me];
  const seg = `<div class="seg lr-lanes">${LANES.map((l) => `<button class="${L.lane === l ? 'on' : ''}" data-a="lrLane" data-v="${l}" style="--lc:${LANE_COLOR[l]}">${LANE_ICON[l]}${LANE_NAME[l]}<small class="mono">${d[l].length}명</small></button>`).join('')}</div>`;
  const N = cap(), slots = Array.from({ length: N }, (_, i) => {
    const pid = list[i];
    return pid ? `<li class="lr-slot on" data-slot="${i}" data-drag="slot" data-id="${esc(pid)}"><i class="lr-grip" aria-hidden="true"></i><b class="mono">${i + 1}</b><span>${esc(nameOf(pid))}</span><button class="btn xs ghost" data-a="lrMove" data-i="${i}" data-d="-1" ${i ? '' : 'disabled'} aria-label="위로">▲</button><button class="btn xs ghost" data-a="lrMove" data-i="${i}" data-d="1" ${i < list.length - 1 ? '' : 'disabled'} aria-label="아래로">▼</button><button class="btn xs ghost" data-a="lrDel" data-i="${i}" aria-label="빼기">${ic('x')}</button></li>`
      : `<li class="lr-slot" data-slot="${i}"><b class="mono">${i + 1}</b><span class="mut">${i === list.length ? '선수를 누르거나 여기로 끌어 오세요' : '비어 있음'}</span></li>`;
  }).join('');
  const chips = players().map((s) => { const k = list.indexOf(s.id); return `<button class="lr-chip ${k >= 0 ? 'on' : ''}" data-a="lrPick" data-drag="chip" data-id="${esc(s.id)}">${k >= 0 ? `<i class="mono">${k + 1}</i>` : ''}${esc(s.name)}</button>`; }).join('');
  const filled = LANES.filter((l) => d[l].length).length;
  return `${who(cur.id)}
    <div class="panel lr-do">
      <p class="lr-help">라인마다 <b>잘한다고 생각하는 순서대로 원하는 등수까지만</b> 골라 주세요(전원 다 채우지 않아도 제출돼요). <b>잘 모르는 사람은 넣지 마세요</b> — 안 넣은 사람은 내 용지에서 빠져 점수에 영향이 없어요(못한다고 생각하면 뒤쪽 등수에 넣어 주세요). 선수를 누르면 다음 칸에 들어가고, <b>끌어서 원하는 칸에 놓거나 칸끼리 순서를 바꿀 수 있어요</b>(휴대폰은 꾹 눌러서 끌기). 누가 몇 등을 줬는지는 아무에게도 보이지 않아요(참여한 사람 이름만 보이고, 모은 결과는 점수 담당자·관리자만 마감 뒤에 봐요). 마감 전에는 몇 번이든 다시 제출할 수 있어요.</p>
      ${seg}
      <div class="lr-grid"><ol class="lr-slots" style="--rows:${Math.ceil(N / 2)}" aria-label="${LANE_NAME[L.lane]} 등수">${slots}</ol>
      <div class="lr-pool"><div class="lr-pool-h"><b>${LANE_ICON[L.lane]} ${LANE_NAME[L.lane]} 선수 고르기</b>${list.length ? `<button class="btn xs ghost" data-a="lrClear">이 라인 비우기</button>` : ''}</div><div class="lr-chips">${chips}</div></div></div>
      <div class="lr-foot"><span class="mut sm">${done ? `${ic('star')}제출했어요 · 고친 뒤 다시 제출하면 바뀌어요` : `${filled}/5 라인 작성 중 · 이 기기에 임시 저장돼요`}</span><button class="btn pri" data-a="lrSubmit" ${L.busy ? 'disabled' : ''}>${L.busy ? '제출 중…' : done ? '다시 제출' : '제출하기'}</button></div>
    </div>${adminRow(cur)}`;
}
function pickRound(cur) {
  const closed = rounds().filter((r) => r.closedAt);
  if (!closed.length) return null;
  if (!closed.some((r) => r.id === L.view)) L.view = closed[0].id;
  return closed.find((r) => r.id === L.view);
}
function locked(cur) {
  return `${cur ? who(cur.id) : ''}${emptyBox('lock', '마감 뒤에 볼 수 있어요', cur ? '진행 중에는 참여한 사람 이름만 보이고, 결과·용지는 관리자가 마감한 뒤에 볼 수 있어요.' : '아직 마감된 회차가 없어요.')}`;
}
const roundSel = (r) => { const closed = rounds().filter((x) => x.closedAt); return closed.length > 1 ? `<select class="inp sm lr-sel" data-c="lrView">${closed.map((x) => `<option value="${esc(x.id)}" ${x.id === r.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>` : `<span class="tag">${esc(r.title)}</span>`; };
function sumTab(cur) {
  const r = pickRound(cur); if (!r) return locked(cur);
  const bs = L.res[r.id]; if (!bs) { load(r.id); return `<div class="lr-bar">${roundSel(r)}</div>${who(r.id)}<div class="panel empty">결과를 모으는 중…</div>`; }
  if (!bs.length) return `<div class="lr-bar">${roundSel(r)}</div>${who(r.id)}${emptyBox('vote', '제출된 용지가 없어요')}`;
  const t = tally(bs), mx = (a) => Math.max(1e-9, ...a.map((x) => x.sc));
  const card = (title, list, n, sub, color) => { const m = mx(list); return `<div class="panel lr-card" style="--lc:${color}"><div class="ph"><b>${title}</b><small class="mut">${sub}</small></div><ol>${list.map((x, i) => `<li class="${i < 3 ? 'lr-t' + (i + 1) : ''}${x.few ? ' few' : ''}"><b class="mono">${i + 1}</b><span class="nm">${esc(nameOf(x.pid))}${x.few ? '<em class="lr-few">반영 적음</em>' : ''}</span><i class="bar"><u style="width:${((x.sc / m) * 100).toFixed(1)}%"></u></i><small class="mono">${`평균 ${x.avg.toFixed(1)}위 · ${x.k}/${x.n}${n === x.n ? '명' : '회'}`}</small></li>`).join('') || '<li class="mut">매긴 사람이 없어요</li>'}</ol></div>`; };
  return `<div class="lr-bar">${roundSel(r)}<small class="mut">용지 ${bs.length}장 · 1등 ${cap()}점·2등 ${cap() - 1}점 …, 안 넣은 용지는 빼고 넣어 준 사람 수로 나눈 평균 점수 순 · '반영 적음' = 그 라인 용지의 절반 미만에만 들어감</small></div>${who(r.id)}
    <div class="lr-cards">${card(`${ic('crown')}라인 합산`, t.total, 0, '다섯 라인 평균 점수를 더한 순 · 넣어 준 횟수/다섯 라인 용지 수', 'var(--gold2)')}${LANES.map((l) => card(`${LANE_ICON[l]} ${LANE_NAME[l]}`, t.lane[l], t.lane[l].n, `${t.lane[l].n}명이 매김`, LANE_COLOR[l])).join('')}</div>`;
}
function allTab(cur) {
  const r = pickRound(cur); if (!r) return locked(cur);
  const bs = L.res[r.id]; if (!bs) { load(r.id); return `<div class="lr-bar">${roundSel(r)}</div>${who(r.id)}<div class="panel empty">용지를 모으는 중…</div>`; }
  if (!bs.length) return `<div class="lr-bar">${roundSel(r)}</div>${who(r.id)}${emptyBox('vote', '제출된 용지가 없어요')}`;
  const cards = bs.map((b, k) => `<div class="panel lr-paper"><div class="ph"><b>용지 ${k + 1}</b><small class="mut">익명</small></div>
    <div class="tw"><table class="tbl lr-pt"><thead><tr><th>#</th>${LANES.map((l) => `<th style="--lc:${LANE_COLOR[l]}">${LANE_ICON[l]}${LANE_NAME[l]}</th>`).join('')}</tr></thead>
    <tbody>${Array.from({ length: Math.max(...LANES.map((l) => b[l].length)) }, (_, i) => `<tr><td class="mono">${i + 1}</td>${LANES.map((l) => `<td>${b[l][i] ? esc(nameOf(b[l][i])) : '<span class="mut">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`).join('');
  return `<div class="lr-bar">${roundSel(r)}<small class="mut">용지 ${bs.length}장 · 누가 낸 용지인지는 나오지 않아요(순서도 제출 순서와 무관)</small></div>${who(r.id)}<div class="lr-papers">${cards}</div>`;
}

page('lrank', {
  after() { document.querySelectorAll('#main [data-drag]').forEach((x) => x.addEventListener('touchmove', noPan, { passive: false })); },
  title: '라인 등수',
  render() {
    const cur = curRound();
    const tabs = `<div class="seg lr-tabs">${TABS.map(([v, t]) => `<button class="${L.tab === v ? 'on' : ''}" data-a="lrTab" data-v="${v}">${t}</button>`).join('')}</div>`;
    const head = `<div class="lr-top"><h1>${ic('vote')}라인 등수</h1>${cur ? `<span class="tag live">진행 중 · ${esc(cur.title)}</span>` : ''}</div>`;
    if (!S.st?.list?.length) return `${head}<div class="panel empty">등록된 선수가 없어요.</div>`;
    const res = L.tab === 'sum' || L.tab === 'all';
    return `${head}${tabs}${res && !canSee() ? gate() : L.tab === 'sum' ? sumTab(cur) : L.tab === 'all' ? allTab(cur) : doTab(cur)}`;
  },
});

act('lrTab', (d) => { L.tab = d.v; refresh(); });
act('lrLane', (d) => { L.lane = d.v; refresh(); });
act('lrView', (d, el) => { L.view = el.value; refresh(); });
act('lrPick', (d) => {
  const cur = curRound(); if (!cur) return;
  const list = draft(cur.id)[L.lane], k = list.indexOf(d.id);
  if (k >= 0) list.splice(k, 1); else list.push(d.id);
  save(); refresh();
});
act('lrDel', (d) => { const cur = curRound(); if (!cur) return; draft(cur.id)[L.lane].splice(+d.i, 1); save(); refresh(); });
act('lrMove', (d) => {
  const cur = curRound(); if (!cur) return;
  const list = draft(cur.id)[L.lane], i = +d.i, j = i + +d.d;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]]; save(); refresh();
});
act('lrClear', () => { const cur = curRound(); if (!cur) return; draft(cur.id)[L.lane] = []; save(); refresh(); });
act('lrSubmit', async () => {
  const cur = curRound(), me = loginId();
  if (!cur || !me || L.busy) return;
  const d = clean(draft(cur.id));
  if (!LANES.some((l) => d[l].length)) return toast('한 명 이상 골라 주세요');
  L.busy = true; refresh();
  try {
    let ok = false;
    await S.store.tx('meta', 'lrank', (x) => {
      ok = false;
      if (!x || x.cur !== cur.id) return null;
      ok = true; return { ...x, voters: { ...(x.voters || {}), [cur.id]: { ...(x.voters?.[cur.id] || {}), [me]: now() } } };
    });
    if (!ok) { toast('이미 마감됐어요'); return; }
    const id = await ballotId(cur.id, me);
    for (let i = 0; ; i++) {
      try { await S.store.put('lrb', id, { r: cur.id, ...d, deleted: false }); break; }
      catch (e) { if (i >= 3) throw e; await new Promise((r) => setTimeout(r, 800 * (i + 1))); }
    }
    toast('제출했어요. 마감 전까지 다시 고칠 수 있어요');
  } catch (e) { toast('제출 실패: ' + (e.code || e.message)); }
  finally { L.busy = false; refresh(); }
});
act('lrStart', () => needAdmin(async () => {
  if (curRound()) return toast('이미 진행 중이에요');
  const def = `${md(now())} 라인 등수`, title = (prompt('이번 회차 이름', def) ?? '').trim();
  if (!title) return;
  const id = 'r' + now().toString(36);
  await S.store.tx('meta', 'lrank', (x) => ({ ...(x || {}), cur: id, rounds: [...(Array.isArray(x?.rounds) ? x.rounds : []), { id, at: now(), title: title.slice(0, 40), closedAt: 0 }], voters: { ...(x?.voters || {}), [id]: {} } }));
  sysChat(`🏅 라인 등수 매기기가 시작됐어요: ${title.slice(0, 40)} — 메뉴 기록 > 라인 등수`);
  L.tab = 'do'; toast('시작했어요'); refresh();
}));
act('lrClose', () => needAdmin(async () => {
  const cur = curRound(); if (!cur) return;
  if (!confirm(`'${cur.title}'을(를) 마감할까요?\n마감하면 더는 제출할 수 없고, 종합 등수·전체 용지(익명)를 점수 담당자·관리자가 볼 수 있어요.`)) return;
  await S.store.tx('meta', 'lrank', (x) => (x ? { ...x, cur: '', rounds: (x.rounds || []).map((r) => (r.id === cur.id ? { ...r, closedAt: now() } : r)) } : null));
  sysChat(`🏅 라인 등수 매기기가 마감됐어요: ${cur.title} — 참여해 주셔서 고마워요`);
  L.tab = 'sum'; L.view = cur.id; toast('마감했어요'); refresh();
}));
document.addEventListener('submit', (e) => { if (e.target.matches?.('.lr-pin')) { e.preventDefault(); e.stopPropagation(); } }, true); // Enter는 '열기' 버튼 클릭으로 처리됨
act('lrUnlock', async () => {
  const el = document.getElementById('lrpin'), v = String(el?.value || '').trim();
  if (!v) return el?.focus();
  const h = await sha('lrank:' + v);
  if (h !== settings().lrPinHash) { toast('PIN이 맞지 않아요'); el.value = ''; el.focus(); return; }
  try { sessionStorage.setItem(viewKey(), h); } catch {}
  toast('열었어요'); refresh();
});
act('lrAdm', () => needAdmin(() => refresh()));
act('lrPinSet', () => needAdmin(async () => {
  const a = (prompt('결과 열람 PIN (점수 담당자에게 알려 줄 번호, 4자리 이상)') ?? '').trim();
  if (!a) return;
  if (a.length < 4) return toast('4자리 이상으로 정해 주세요');
  if ((prompt('한 번 더 입력해 주세요') ?? '').trim() !== a) return toast('두 번 넣은 PIN이 달라요');
  const h = await sha('lrank:' + a);
  await S.store.patch('meta', 'settings', { lrPinHash: h });
  try { sessionStorage.setItem(viewKey(), h); } catch {}
  toast('결과 열람 PIN을 정했어요'); refresh();
}));

// ---------- 끌어서 놓기(2026-12-15) ----------
// 선수 칩 → 칸에 놓으면 그 등수에 끼워 넣음 · 칸 → 다른 칸이면 순서 바꿈, 선수 목록 쪽에 놓으면 빠짐.
// 마우스는 5px 움직이면 바로, 손가락은 꾹(0.28초) 누른 뒤 끌기(그냥 밀면 화면 스크롤). 칸 왼쪽 손잡이는 손가락도 바로 끌림.
export function place(list, id, j) {
  const k = list.indexOf(id); if (k >= 0) list.splice(k, 1);
  list.splice(Math.max(0, Math.min(j, list.length)), 0, id);
  return list;
}
const DG = { st: null, on: false, ghost: null, tm: 0, over: null, eat: 0 };
function dgEnd() {
  clearTimeout(DG.tm); DG.ghost?.remove(); DG.ghost = null;
  document.querySelectorAll('.lr-slot.drop,.lr-pool.drop,.lr-drag-src').forEach((e) => e.classList.remove('drop', 'lr-drag-src'));
  document.body.classList.remove('lr-dragging'); DG.st = null; DG.on = false; DG.over = null;
}
function dgStart() {
  const st = DG.st; if (!st) return;
  DG.on = true; document.body.classList.add('lr-dragging'); st.el.classList.add('lr-drag-src');
  const g = DG.ghost = document.createElement('div'); g.className = 'lr-ghost'; g.textContent = st.name; document.body.appendChild(g);
  try { navigator.vibrate?.(12); } catch {}
  dgMove(st.x, st.y);
}
function dgMove(x, y) {
  if (DG.ghost) DG.ghost.style.transform = `translate(${x}px,${y}px) translate(-50%,-120%)`;
  const hit = document.elementFromPoint(x, y), slot = hit?.closest?.('#main .lr-slot'), pool = !slot && DG.st?.type === 'slot' ? hit?.closest?.('#main .lr-pool') : null, t = slot || pool;
  if (t !== DG.over) { DG.over?.classList.remove('drop'); t?.classList.add('drop'); DG.over = t; }
  const m = 56; if (y < m) scrollBy(0, -12); else if (y > innerHeight - m) scrollBy(0, 12); // 화면 끝에 가까우면 스크롤
  const box = document.querySelector('#main .lr-slots'); // 휴대폰은 칸 상자 안에서 스크롤 → 상자 위·아래 끝에서도 스크롤
  if (box && box.scrollHeight > box.clientHeight + 1) { const r = box.getBoundingClientRect(); if (x >= r.left && x <= r.right) { if (y >= r.top - 20 && y < r.top + 28) box.scrollTop -= 10; else if (y > r.bottom - 28 && y <= r.bottom + 20) box.scrollTop += 10; } }
}
function dgDrop() {
  const cur = curRound(), st = DG.st, t = DG.over;
  if (!cur || !st || !t) return;
  const list = draft(cur.id)[L.lane];
  if (t.classList.contains('lr-pool')) { const k = list.indexOf(st.id); if (k >= 0) list.splice(k, 1); }
  else place(list, st.id, +t.dataset.slot);
  save(); refresh();
}
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest?.('#main [data-drag]'); if (!el || e.button > 0 || S.page !== 'lrank' || e.target.closest('button:not([data-drag])')) return;
  dgEnd();
  const touch = e.pointerType !== 'mouse', grip = !!e.target.closest('.lr-grip');
  DG.st = { el, type: el.dataset.drag, id: el.dataset.id, name: el.querySelector('span')?.textContent || el.textContent.replace(/^\d+/, '').trim(), x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, touch, grip, pid: e.pointerId };
  if (touch && !grip) DG.tm = setTimeout(dgStart, 280);
});
addEventListener('pointermove', (e) => {
  const st = DG.st; if (!st || e.pointerId !== st.pid) return;
  st.x = e.clientX; st.y = e.clientY;
  const dist = Math.hypot(st.x - st.x0, st.y - st.y0);
  if (!DG.on) { if (st.touch && !st.grip) { if (dist > 8) dgEnd(); } else if (dist > 5) dgStart(); return; } // 꾹 누르기 전에 밀면 스크롤로 봄
  e.preventDefault(); dgMove(st.x, st.y);
}, { passive: false });
const noPan = (e) => { if ((DG.on || DG.st?.grip) && e.cancelable) e.preventDefault(); }; // 끄는 동안 화면이 같이 밀리지 않게. 끌 수 있는 칸에만 건다(문서 전체에 걸면 모든 화면의 스크롤이 이 처리를 기다림)
addEventListener('pointerup', (e) => { if (!DG.st || e.pointerId !== DG.st.pid) return; if (DG.on) { DG.eat = Date.now(); dgDrop(); } dgEnd(); });
addEventListener('pointercancel', () => dgEnd());
addEventListener('click', (e) => { if (Date.now() - DG.eat < 400 && e.target.closest?.('#main .lr-do')) { e.stopPropagation(); e.preventDefault(); DG.eat = 0; } }, true); // 끌고 놓은 뒤 따라오는 클릭은 무시
addEventListener('contextmenu', (e) => { if (DG.st?.touch && e.target.closest?.('#main [data-drag]')) e.preventDefault(); }); // 꾹 누를 때 뜨는 메뉴 막기
