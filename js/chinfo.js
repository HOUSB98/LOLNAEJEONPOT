// 챔피언 정보 패널(2026-12-17 개편: 한눈 대시보드). 팀 구성하기 챔피언 고르기 창 · 챔피언 화면 챔피언 창에 같은 내용.
// 스크롤 대신 버튼: [LOL.PS 추천 | 내전 기록] → (LOL.PS) 티어 [에메랄드+ | 다이아+ | 마스터+] · 라인 → 보기 [추천 세트 | 룬 2가지 | 아이템 | 스펠·듀오]
//   추천 세트 = 한 장 요약: 빛나는 핵심 룬 카드 · 스펠 · 신발 · 시작→코어 순서 · 승률 띠
// 창을 열 때마다 LOL.PS · 에메랄드+ · 추천 세트부터(사용자 요청, ciReset). 데이터: LOL.PS = data/lolps-<티어>.json 스냅샷(tools/lolps_fetch.py),
// 내전 = 경기 기록 + 리플레이(최종 아이템·룬, 소환사 주문은 .rofl에 없어 못 모음). 저장하는 값 없음
import { S, act, esc, LANES, LANE_NAME, LANE_ICON, LANE_COLOR, pct, champIcon } from './core.js';
import { perf } from './scout.js';
import { item, itemImg, rune, runeImg, itemsReady, spellImg, spell } from './ddata.js';

const tone = (w) => (w >= 58 ? 'good' : w <= 42 ? 'bad' : '');
const tone2 = (w) => (w >= 53 ? 'good' : w <= 47 ? 'bad' : ''); // LOL.PS 승률(표본이 커서 차이가 작음)
const tally = (rs, pick) => { const t = {}; for (const r of rs) for (const k of new Set(pick(r))) { const o = (t[k] ||= { k, g: 0, w: 0 }); o.g++; if (r.win) o.w++; } return t; };
const top = (t, n) => Object.values(t).sort((a, b) => b.g - a.g || b.w - a.w).slice(0, n);
const nk = (s) => String(s || '').replace(/\s/g, '');
export const PS_TIERS = [[2, '에메랄드+'], [13, '다이아+'], [3, '마스터+']];
const SHARD = { 5008: '적응형', 5005: '공격 속도', 5007: '스킬 가속', 5010: '이동 속도', 5001: '체력 성장', 5011: '체력', 5013: '강인함', 5002: '방어력', 5003: '마법 저항력' };
const TREE_C = { 8000: '#e2c178', 8100: '#e0525c', 8200: '#9b8cff', 8300: '#4cc3d1', 8400: '#8fd36a' }; // 룬 계열 색(빛)

// ---------- 보기 상태(창을 열 때 reset) ----------
const CI = { tab: 'ps', tier: 2, view: { ps: 'sum', lg: 'sum' }, bi: 0, who: '' }; // who: 챔피언 창 왼쪽에서 고른 선수(그 선수 판만, 2026-12-17)
export function ciReset() { CI.tab = 'ps'; CI.tier = 2; CI.view = { ps: 'sum', lg: 'sum' }; CI.bi = 0; CI.who = ''; ps(2); }

// ---------- LOL.PS 스냅샷(티어마다 한 파일, 처음 볼 때 한 번) ----------
const PS = {};
function ps(tier) {
  const v = PS[tier];
  if (v && v !== 'busy' && v !== 'fail') return v;
  if (!v) {
    PS[tier] = 'busy';
    fetch(`data/lolps-${tier}.json?v=${window.NP_V || ''}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => { PS[tier] = d; redrawAll(); }).catch(() => { PS[tier] = 'fail'; redrawAll(); });
  }
  return PS[tier];
}
const psChamp = (doc, name) => doc.c[name] || Object.entries(doc.c).find(([k]) => nk(k) === nk(name))?.[1] || null;

// ---------- 다시 그리기(상자 하나만) ----------
function redraw(box) { if (!box?.isConnected) return; const t = document.createElement('div'); t.innerHTML = champInfo(box.dataset.n, box.dataset.l, box.dataset.p); box.replaceWith(t.firstElementChild); }
function redrawAll() { document.querySelectorAll('.ci-box').forEach(redraw); }
let waitT = 0;
function waitItems() { if (waitT || itemsReady()) return; waitT = setTimeout(() => { waitT = 0; if (itemsReady()) redrawAll(); else waitItems(); }, 500); }
act('ciTab', (d, el) => { CI.tab = d.t; redraw(el.closest('.ci-box')); });
act('ciTier', (d, el) => { CI.tier = +d.t; redraw(el.closest('.ci-box')); });
act('ciLane', (d, el) => { const b = el.closest('.ci-box'); b.dataset.l = d.l; redraw(b); });
act('ciView', (d, el) => { CI.view[CI.tab] = d.v; redraw(el.closest('.ci-box')); });
// 2026-12-17 챔피언 창 왼쪽 '누가 썼나'에서 선수를 누르면 오른쪽이 그 선수의 이 챔피언 기록(내전 기록 · 한눈 요약)으로. 다시 누르거나 '전체'면 돌아감
act('ciWho', (d) => {
  CI.who = CI.who === d.id ? '' : d.id || ''; CI.tab = 'lg'; CI.view.lg = 'sum';
  document.querySelectorAll('[data-a=ciWho][data-id]').forEach((b) => b.classList.toggle('on', !!CI.who && b.dataset.id === CI.who));
  redrawAll();
});
act('ciBuild', (d, el) => { CI.bi = +d.i; redraw(el.closest('.ci-box')); });

// ---------- 경기 기록에서 한 챔피언 ----------
function base(st, name, who = '') {
  const o = { g: 0, w: 0, ban: 0, mg: 0, lane: {}, users: {} };
  for (const m of st.matches) {
    if ([...(m.champs?.blue || []), ...(m.champs?.red || [])].includes(name)) o.mg++;
    for (const side of ['blue', 'red']) {
      (m.champs?.[side] || []).forEach((cn, i) => { if (cn !== name || !m[side][i] || (who && m[side][i] !== who)) return;
        const win = m.winner === side, l = LANES[i], id = m[side][i];
        o.g++; if (win) o.w++;
        const L = (o.lane[l] ||= { g: 0, w: 0 }); L.g++; if (win) L.w++;
        const U = (o.users[id] ||= { g: 0, w: 0 }); U.g++; if (win) U.w++;
      });
      if ((m.bans?.[side] || []).includes(name)) o.ban++;
    }
  }
  return o;
}

// ---------- 조각 ----------
const DK = { ciLane: 'l', ciBuild: 'i', ciView: 'v' };
const seg = (a, cur, list, cls = '') => `<div class="ci-seg ${cls}">${list.map(([k, t, sub]) => `<button class="${String(cur) === String(k) ? 'on' : ''}" data-a="${a}" data-${DK[a] || 't'}="${k}">${t}${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;
const kpis = (list) => `<div class="ci-kp">${list.map(([k, v, c = '']) => `<span><small>${k}</small><b class="mono ${c}">${v}</b></span>`).join('')}</div>`;
const meter = (p) => `<i class="ci-bar"><u style="width:${Math.max(0, Math.min(100, p || 0))}%"></u></i>`;
const it = (id, cls = '') => itemImg(id, 'ci-it ' + cls);
const nameOf = (id) => esc(item(id)?.name || '');
// 룬 카드: r = [주 계열, 핵심, 주1~3, 보조 계열, 보조1~2, 파편1~3(있으면)]
function runeCard(r, head, big = true) {
  const c = TREE_C[r[0]] || '#e2c178', c2 = TREE_C[r[5]] || '#9fb2c8';
  return `<div class="ci-rc${big ? ' big' : ''}" style="--rc:${c};--rc2:${c2}">${head ? `<header>${head}</header>` : ''}
    <div class="ci-rk"><i class="ci-glow" aria-hidden="true"></i>${runeImg(r[1], 'ci-ru key')}<div><small>${esc(rune(r[0])?.name || '')}</small><b>${esc(rune(r[1])?.name || '')}</b></div></div>
    <div class="ci-rl">${r.slice(2, 5).map((k) => `<span title="${esc(rune(k)?.name || '')}">${runeImg(k, 'ci-ru')}<small>${esc(rune(k)?.name || '')}</small></span>`).join('')}</div>
    <div class="ci-rl s2"><em>${runeImg(r[5], 'ci-ru tr')}${esc(rune(r[5])?.name || '')}</em>${r.slice(6, 8).map((k) => `<span title="${esc(rune(k)?.name || '')}">${runeImg(k, 'ci-ru')}<small>${esc(rune(k)?.name || '')}</small></span>`).join('')}</div>
    ${r[8] ? `<div class="ci-sh">${r.slice(8, 11).filter(Boolean).map((k) => `<i>${SHARD[k] || k}</i>`).join('')}</div>` : ''}</div>`;
}
// 빌드 순서: 시작 → 코어1 → 코어2 …(3코어까지 금색 빛)
const path = (start, core) => `<div class="ci-path">${start?.length ? `<div class="ci-st"><small>시작</small><span>${start.map((x) => it(x)).join('')}</span></div><b class="ci-arr">›</b>` : ''}${(core || []).slice(0, 5).map((x, i, a) => `<div class="ci-cs${i < 3 ? ' hot' : ''}"><small>${i + 1}코어</small>${it(x, 'lg')}<em>${nameOf(x)}</em></div>${i < a.length - 1 ? '<b class="ci-arr">›</b>' : ''}`).join('')}</div>`;
const row = (icons, name, p, w, n) => `<div class="ci-row"><span class="ci-ic">${icons}</span><span class="ci-n">${name}</span><span class="ci-v"><b class="mono">${p ?? '—'}%</b>${meter(p)}</span><span class="ci-w mono ${tone2(w)}">${w ?? '—'}%${n ? `<small>${n}</small>` : ''}</span></div>`;

// ---------- LOL.PS 탭 ----------
function psTab(name, lane) {
  const doc = ps(CI.tier);
  const tiers = seg('ciTier', CI.tier, PS_TIERS, 'tier');
  const src = (d) => `<span class="ci-src"><b>LOL.PS 데이터</b>${d ? `KR · 패치 ${esc(d.patch)} · ${esc(d.at.slice(5).replace('-', '/'))} 기준` : 'KR'}</span>`;
  if (doc === 'busy' || !doc) return { ctl: `${src()}${tiers}`, body: '<p class="ci-none">LOL.PS 데이터를 불러오는 중…</p>' };
  if (doc === 'fail') return { ctl: `${src()}${tiers}`, body: '<p class="ci-none">LOL.PS 데이터 파일을 불러오지 못했어요.</p>' };
  const C = psChamp(doc, name);
  if (!C) return { ctl: `${src(doc)}${tiers}`, body: `<p class="ci-none">이 티어에서는 ${esc(name)} 데이터가 없어요(표본 부족).</p>` };
  const avail = Object.keys(C.l).map(Number), want = LANES.indexOf(lane), L = avail.includes(want) ? want : avail[0], D = C.l[L];
  const ratio = Object.fromEntries(C.lanes || []);
  const lanes = avail.length > 1 ? seg('ciLane', LANES[L], avail.map((l) => [LANES[l], `${LANE_ICON[LANES[l]]}${LANE_NAME[LANES[l]]}`, ratio[l] ? Math.round(ratio[l]) + '%' : '']), 'ln') : `<span class="ci-l1" style="--lc:${LANE_COLOR[LANES[L]]}">${LANE_ICON[LANES[L]]}${LANE_NAME[LANES[L]]}${lane && want >= 0 && !avail.includes(want) ? ` <small>(${LANE_NAME[lane]} 데이터 없음)</small>` : ''}</span>`;
  const v = CI.view.ps;
  const views = seg('ciView', v, [['sum', '추천 세트'], ['rune', '룬 2가지'], ['item', '아이템'], ['duo', '스펠·듀오']], 'view');
  if (!itemsReady()) waitItems();
  const B = D.b || [], bi = Math.max(0, Math.min(CI.bi, B.length - 1)), b = B[bi];
  const strip = kpis([['승률', (D.wr ?? '—') + '%', tone2(D.wr)], ['픽률', (D.pr ?? '—') + '%'], ['밴률', (D.br ?? '—') + '%'], ['표본', (D.g || 0).toLocaleString()], ...(D.tier ? [['PS 티어', D.tier + '티어']] : [])]);
  let body = '';
  if (v === 'sum' && b) {
    const spW = D.sp?.find((x) => x.includes(b.sp[0]) && x.includes(b.sp[1]));
    const bt = D.boots?.find((x) => x[0] === b.boots) || D.boots?.[0];
    body = `${strip}<div class="ci-dash">
      ${runeCard(b.ru, `${seg('ciBuild', bi, B.map((x, i) => [i, `추천 룬 ${i + 1}`, `픽 ${x.pr}%`]), 'bld')}<span class="ci-rw mono">승률 <b class="${tone2(b.wr)}">${b.wr}%</b> · ${(b.n || 0).toLocaleString()}판</span>`)}
      <div class="ci-side">
        <div class="ci-card sp"><h5>스펠</h5><div class="ci-sp2">${b.sp.map((s) => `<span>${spellImg(s, 'ci-sx big')}<small>${esc(spell(s)?.name || '')}</small></span>`).join('')}</div>${spW ? `<p class="mono">픽 ${spW[2]}% · 승 <b class="${tone2(spW[3])}">${spW[3]}%</b></p>` : ''}</div>
        <div class="ci-card ci-bc"><h5>신발</h5><div class="ci-one">${it(b.boots || bt?.[0], 'lg')}<span>${nameOf(b.boots || bt?.[0])}</span></div>${bt ? `<p class="mono">픽 ${bt[1]}% · 승 <b class="${tone2(bt[2])}">${bt[2]}%</b></p>` : ''}</div>
      </div>
      <div class="ci-card wide"><h5>아이템 빌드 <small>시작 → 코어 순서 · 추천 룬 ${bi + 1} 빌드</small></h5>${path(b.start, b.core)}</div></div>`;
  } else if (v === 'rune') {
    body = `<div class="ci-two">${B.map((x, i) => runeCard(x.ru, `<b>추천 룬 ${i + 1}</b><span class="ci-rw mono">픽 ${x.pr}% · 승 <b class="${tone2(x.wr)}">${x.wr}%</b></span><span class="ci-bsp">${x.sp.map((s) => spellImg(s, 'ci-sx')).join('')}</span>`, false)).join('')}</div>`;
  } else if (v === 'item') {
    body = `<div class="ci-two"><div class="ci-card"><h5>추천 3코어 <small>픽률 · 승률</small></h5>${(D.th || []).map(([ids, p, w]) => row(ids.map((x) => it(x)).join('<i>›</i>'), ids.map((x) => nameOf(x)).join(' · '), p, w)).join('')}</div>
      <div class="ci-card"><h5>추천 신발 <small>픽률 · 승률</small></h5>${(D.boots || []).map(([x, p, w]) => row(it(x), nameOf(x), p, w)).join('')}
      <h5 class="mt">빌드별 시작 아이템</h5>${B.map((x, i) => `<div class="ci-row s"><span class="ci-ic">${(x.start || []).map((y) => it(y)).join('')}</span><span class="ci-n">추천 룬 ${i + 1} 빌드</span><span></span><span class="ci-w mono">${x.pr}%</span></div>`).join('')}</div></div>`;
  } else if (v === 'duo') {
    const nm = (id) => doc.names?.[id] || String(id);
    body = `<div class="ci-two"><div class="ci-card"><h5>추천 스펠 <small>픽률 · 승률</small></h5>${(D.sp || []).map(([a, c, p, w]) => row(spellImg(a, 'ci-sx') + spellImg(c, 'ci-sx'), `${esc(spell(a)?.name || '')} + ${esc(spell(c)?.name || '')}`, p, w)).join('')}</div>
      <div class="ci-card"><h5>같이 쓰면 좋은 챔피언 <small>듀오 승률</small></h5><div class="ci-duo">${(D.duo || []).slice(0, 6).map(([id, pl, w, n]) => `<span>${champIcon(nm(id))}<b>${esc(nm(id))}</b><small style="--lc:${LANE_COLOR[LANES[pl]]}">${LANE_ICON[LANES[pl]]}${LANE_NAME[LANES[pl]]}</small><em class="mono ${tone2(w)}">${w}%</em><i class="mono">${n}판</i></span>`).join('') || '<p class="ci-none">듀오 데이터 없음</p>'}</div></div></div>`;
  }
  return { ctl: `${src(doc)}${tiers}${lanes}`, views, body, foot: `출처 LOL.PS(lol.ps) · 한국 서버 ${esc(doc.tierName)} 랭크 통계 스냅샷 · 우리 내전과 다를 수 있어요` };
}

// ---------- 내전 기록 탭 ----------
function lgTab(st, name, lane, pid) {
  const who = CI.who && st.P[CI.who] ? CI.who : '';
  const B = base(st, name, who), N = st.matches.length || 1, wr = B.g ? pct(B.w, B.g) : null;
  const rows = perf(st).rows.filter((r) => r.champ === name && r.m.stats?.[r.id] && (!who || r.id === who));
  const v = CI.view.lg;
  const views = seg('ciView', v, [['sum', '한눈 요약'], ['item', '아이템'], ['rune', '룬'], ['who', '장인·지표']], 'view');
  const ctl = who ? `<span class="ci-src lg who"><b>${esc(st.P[who].name)}의 ${esc(name)}</b>경기 ${B.g}판 · 리플레이 ${rows.length}판</span><button class="ci-all" data-a="ciWho" data-id="">${'전체 선수 보기'}</button>` : `<span class="ci-src lg"><b>내전 데이터</b>경기 ${B.g}판 · 리플레이 ${rows.length}판</span>`;
  if (!B.g && !B.ban) return { ctl, views: '', body: `<p class="ci-none">우리 리그에서 아직 아무도 안 한 챔피언이에요. <button class="lnk" data-a="ciTab" data-t="ps">LOL.PS 추천 보기</button></p>` };
  const strip = kpis([['판수', B.g], ['승률', wr === null ? '—' : wr + '%', B.g >= 3 ? tone(wr) : ''], ...(who ? [['KDA', rows.length ? (rows.reduce((a, r) => a + r.k + r.a, 0) / Math.max(1, rows.reduce((a, r) => a + r.d, 0))).toFixed(2) : '—'], ['인분', rows.length ? (rows.reduce((a, r) => a + (r.inb || 0), 0) / rows.length).toFixed(2) : '—']] : [['픽률', pct(B.mg, N) + '%'], ['밴', B.ban]]), ['리플레이', rows.length + '판']]);
  const its = (r, kind) => (r.m.stats[r.id].items || []).filter((x) => x && item(x)?.kind === kind);
  const hasIt = rows.filter((r) => (r.m.stats[r.id].items || []).some(Boolean)), hasRu = rows.filter((r) => r.m.stats[r.id].ru?.[0]);
  if (rows.length && !itemsReady()) waitItems();
  const ok = itemsReady();
  const spellNote = `<div class="ci-card sp"><h5>스펠</h5><p class="ci-mut">소환사 주문은 리플레이 파일에 없어 내전 기록으로 못 모아요.</p><button class="lnk" data-a="ciTab" data-t="ps">LOL.PS 추천 스펠 보기</button></div>`;
  const ru = (r) => r.m.stats[r.id].ru, toPs = (a) => [a[6], a[0], a[1], a[2], a[3], a[7], a[4], a[5]];
  const page = hasRu.length ? top(tally(hasRu, (r) => [ru(r).slice(0, 8).join('-')]), 1)[0] : null;
  const coreT = top(tally(hasIt, (r) => its(r, 'core')), 6), bootT = top(tally(hasIt, (r) => its(r, 'boots')), 2);
  const core3 = (() => { const x = top(tally(hasIt, (r) => { const a = [...new Set(its(r, 'core'))].sort((p, q) => p - q); return a.length >= 3 ? [a.slice(0, 3).join('-')] : []; }), 1)[0]; return x && x.g >= 2 ? x : null; })();
  const users = Object.entries(B.users).sort((a, b) => b[1].g - a[1].g || b[1].w - a[1].w).slice(0, 3);
  const whoLine = users.length && !who ? `<div class="ci-us"><small>장인</small>${users.map(([id, u]) => `<span class="${id === pid ? 'me' : ''}"><b>${esc(st.P[id]?.name || '?')}</b><em class="mono ${u.g >= 3 ? tone(pct(u.w, u.g)) : ''}">${u.g}판 ${pct(u.w, u.g)}%</em></span>`).join('')}</div>` : '';
  let body = '';
  if (!rows.length && v !== 'who') body = `${strip}${whoLine}<p class="ci-none">이 챔피언은 리플레이가 올라간 경기가 없어 아이템·룬 데이터가 아직 없어요. <button class="lnk" data-a="ciTab" data-t="ps">LOL.PS 추천 보기</button></p>`;
  else if (!ok && v !== 'who') body = `${strip}${whoLine}<p class="ci-none">아이템 정보를 불러오는 중…</p>`;
  else if (v === 'sum') {
    body = `${strip}<div class="ci-dash">
      ${page ? runeCard(toPs(page.k.split('-').map(Number)), `<b>가장 많이 쓴 룬</b><span class="ci-rw mono">${page.g}판 · 승 <b class="${tone(pct(page.w, page.g))}">${pct(page.w, page.g)}%</b></span>`) : '<div class="ci-rc big"><p class="ci-mut">룬은 2026-12-17 이후 올린 리플레이부터 모여요.</p></div>'}
      <div class="ci-side">${spellNote}
        <div class="ci-card ci-bc"><h5>신발</h5>${bootT[0] ? `<div class="ci-one">${it(bootT[0].k, 'lg')}<span>${nameOf(bootT[0].k)}</span></div><p class="mono">${pct(bootT[0].g, hasIt.length)}% · 승 <b class="${tone(pct(bootT[0].w, bootT[0].g))}">${pct(bootT[0].w, bootT[0].g)}%</b></p>` : '<p class="ci-mut">기록 없음</p>'}</div></div>
      <div class="ci-card wide"><h5>${core3 ? '자주 나온 3코어' : '많이 산 코어'} <small>${core3 ? `${core3.g}판 · 승 ${pct(core3.w, core3.g)}% · 순서 무관(최종 아이템 기준)` : '최종 아이템 기준'}</small></h5>${path(null, core3 ? core3.k.split('-').map(Number) : coreT.slice(0, 3).map((x) => x.k))}</div></div>${whoLine}`;
  } else if (v === 'item') {
    body = `<div class="ci-two"><div class="ci-card"><h5>핵심 아이템 <small>사용률 · 승률</small></h5>${coreT.map((x) => row(it(x.k), nameOf(x.k), pct(x.g, hasIt.length), pct(x.w, x.g), x.g + '판')).join('')}</div>
      <div class="ci-card"><h5>신발 <small>사용률 · 승률</small></h5>${bootT.map((x) => row(it(x.k), nameOf(x.k), pct(x.g, hasIt.length), pct(x.w, x.g), x.g + '판')).join('') || '<p class="ci-mut">기록 없음</p>'}</div></div>`;
  } else if (v === 'rune') {
    const ks = top(tally(hasRu, (r) => [ru(r)[0] + '|' + (ru(r)[7] || 0)]), 4);
    body = hasRu.length ? `<div class="ci-two">${page ? runeCard(toPs(page.k.split('-').map(Number)), `<b>가장 많이 쓴 룬 페이지</b><span class="ci-rw mono">${page.g}판 · 승 ${pct(page.w, page.g)}%</span>`, false) : ''}
      <div class="ci-card"><h5>핵심 룬 · 보조 계열 <small>사용률 · 승률</small></h5>${ks.map((x) => { const [k, sub] = x.k.split('|'); return row(runeImg(k, 'ci-ru') + (+sub ? runeImg(sub, 'ci-ru tr') : ''), `${esc(rune(k)?.name || '')}${+sub ? ` <small>+ ${esc(rune(sub)?.name || '')}</small>` : ''}`, pct(x.g, hasRu.length), pct(x.w, x.g), x.g + '판'); }).join('')}</div></div>`
      : '<p class="ci-none">룬은 2026-12-17 이후 올린 리플레이부터 모여요.</p>';
  } else {
    const lanes = LANES.filter((l) => B.lane[l]).sort((a, b) => B.lane[b].g - B.lane[a].g);
    const avg = (f) => rows.reduce((a, r) => a + f(r), 0) / rows.length;
    body = `<div class="ci-two"><div class="ci-card"><h5>라인별 <small>비중 · 승률</small></h5>${lanes.map((l) => row(`<i class="ci-lic" style="--lc:${LANE_COLOR[l]}">${LANE_ICON[l]}</i>`, LANE_NAME[l] + (l === lane ? ' <small>(이 칸)</small>' : ''), pct(B.lane[l].g, B.g), pct(B.lane[l].w, B.lane[l].g), B.lane[l].g + '판')).join('')}
      <h5 class="mt">장인</h5>${Object.entries(B.users).sort((a, b) => b[1].g - a[1].g).slice(0, 4).map(([id, u]) => row('', `<b class="${id === pid ? 'me' : ''}">${esc(st.P[id]?.name || '?')}</b>`, pct(u.g, B.g), pct(u.w, u.g), u.g + '판')).join('')}</div>
      <div class="ci-card"><h5>리플레이 평균</h5>${rows.length ? kpis([['KDA', avg((r) => r.kda).toFixed(2)], ['인분', avg((r) => r.inb || 0).toFixed(2)], ['분당 딜', Math.round(avg((r) => r.dpm)).toLocaleString()], ['분당 CS', avg((r) => r.cspm).toFixed(1)], ['킬관여', Math.round(avg((r) => r.kp) * 100) + '%']]) : '<p class="ci-mut">리플레이 없음</p>'}</div></div>`;
  }
  return { ctl, views, body, foot: '내전 기록 · 아이템은 경기 끝났을 때 갖고 있던 것 · 판수가 적으면 참고용' };
}

export const ready = () => itemsReady();
// lane: 지금 보는 라인(팀 구성하기 칸 · 챔피언 화면에서 고른 라인) · pid: 그 칸 선수(장인 강조)
export function champInfo(name, lane = '', pid = '') {
  const st = S.st; if (!name || !st) return '';
  const c = S.champs.find((x) => x.name === name);
  const T = CI.tab === 'lg' ? lgTab(st, name, lane, pid) : psTab(name, lane);
  const head = `<div class="ci-hd">${c ? `<img class="ci-im" src="${c.img}" alt="">` : champIcon(name)}<div class="ci-nm"><small class="mono">CHAMPION DATA</small><b>${esc(name)}</b></div>${seg('ciTab', CI.tab, [['ps', 'LOL.PS 추천'], ['lg', '내전 기록']], 'src')}</div>`;
  return `<div class="ci-box" data-n="${esc(name)}" data-l="${esc(lane || '')}" data-p="${esc(pid || '')}">${head}<div class="ci-ctl">${T.ctl}</div>${T.views ? `<div class="ci-vw">${T.views}</div>` : ''}<div class="ci-body">${T.body}</div>${T.foot ? `<p class="ci-foot">${T.foot}</p>` : ''}</div>`;
}
