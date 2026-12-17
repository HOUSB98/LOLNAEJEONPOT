// 챔피언 정보 패널(2026-12-17): 팀 구성하기 챔피언 고르기 창 · 챔피언 화면에서 챔피언을 눌렀을 때 뜨는 창에 같은 내용.
// 탭 두 개: [내전 기록] 우리 경기 기록(판수·승률·라인·장인) + 리플레이(최종 아이템·신발·룬·평균 지표) — 소환사 주문은 리플레이(.rofl)에 없어 못 모음
//          [LOL.PS 추천] data/lolps-<티어>.json 스냅샷(tools/lolps_fetch.py로 받음, 한국 서버 랭크): 추천 룬 2가지 · 스펠 · 3코어 · 신발 · 시작 아이템 · 듀오 시너지
// 저장하는 값 없음(고른 탭·티어만 이 기기에 기억). 그리는 곳: <div class="ci-box" data-n data-l data-p> — 탭·티어·라인을 누르면 그 상자만 다시 그린다
import { S, act, esc, LANES, LANE_NAME, LANE_ICON, LANE_COLOR, pct, champIcon } from './core.js';
import { perf } from './scout.js';
import { item, itemImg, rune, runeImg, itemsReady, spellImg, spell } from './ddata.js';

const tone = (w) => (w >= 58 ? 'good' : w <= 42 ? 'bad' : '');
const tone2 = (w) => (w >= 53 ? 'good' : w <= 47 ? 'bad' : ''); // LOL.PS 승률(표본이 커서 차이가 작음)
const tally = (rs, pick) => { const t = {}; for (const r of rs) for (const k of new Set(pick(r))) { const o = (t[k] ||= { k, g: 0, w: 0 }); o.g++; if (r.win) o.w++; } return t; };
const top = (t, n) => Object.values(t).sort((a, b) => b.g - a.g || b.w - a.w).slice(0, n);
const nk = (s) => String(s || '').replace(/\s/g, '');

// ---------- 기억(탭·티어) ----------
const CI = { tab: 'lg', tier: 2 };
try { const o = JSON.parse(localStorage.getItem('naejeon:ci') || '{}'); if (o.tab) CI.tab = o.tab; if (o.tier) CI.tier = o.tier; } catch {}
const save = () => { try { localStorage.setItem('naejeon:ci', JSON.stringify(CI)); } catch {} };
export const PS_TIERS = [[2, '에메랄드+'], [13, '다이아+'], [3, '마스터+']];

// ---------- LOL.PS 스냅샷 불러오기(티어마다 한 파일, 처음 볼 때 한 번) ----------
const PS = {}; // tier → doc | 'busy' | 'fail'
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

// ---------- 다시 그리기 ----------
function redraw(box) { if (!box?.isConnected) return; const t = document.createElement('div'); t.innerHTML = champInfo(box.dataset.n, box.dataset.l, box.dataset.p); const nb = t.firstElementChild; const sc = box.closest('.cp-info, .chp-ci'); const y = sc?.scrollTop || 0; box.replaceWith(nb); if (sc) sc.scrollTop = y; }
function redrawAll() { document.querySelectorAll('.ci-box').forEach(redraw); }
let waitT = 0;
function waitItems() { if (waitT || itemsReady()) return; waitT = setTimeout(() => { waitT = 0; if (itemsReady()) redrawAll(); else waitItems(); }, 500); }
act('ciTab', (d, el) => { CI.tab = d.t; save(); redraw(el.closest('.ci-box')); });
act('ciTier', (d, el) => { CI.tier = +d.t; save(); redraw(el.closest('.ci-box')); });
act('ciLane', (d, el) => { const b = el.closest('.ci-box'); b.dataset.l = d.l; redraw(b); });

// ---------- 경기 기록에서 한 챔피언: 판수·승수·라인별·선수별·밴 ----------
function base(st, name) {
  const o = { g: 0, w: 0, ban: 0, mg: 0, lane: {}, users: {} };
  for (const m of st.matches) {
    if ([...(m.champs?.blue || []), ...(m.champs?.red || [])].includes(name)) o.mg++; // 픽률 = 이 챔피언이 나온 경기 / 전체 경기
    for (const side of ['blue', 'red']) {
      (m.champs?.[side] || []).forEach((cn, i) => { if (cn !== name || !m[side][i]) return;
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

const bar = (g, n) => `<i class="ci-bar"><u style="width:${n ? Math.round((g / n) * 100) : 0}%"></u></i>`;
const stat = (x, n) => `<span class="ci-v"><b class="mono">${pct(x.g, n)}%</b>${bar(x.g, n)}</span><span class="ci-w mono ${x.g >= 3 ? tone(pct(x.w, x.g)) : ''}">${pct(x.w, x.g)}%<small>${x.g}판</small></span>`;
const pstat = (p, w, n) => `<span class="ci-v"><b class="mono">${p ?? '—'}%</b>${bar(p || 0, 100)}</span><span class="ci-w mono ${tone2(w)}">${w ?? '—'}%<small>${n ? n.toLocaleString() + '판' : '승률'}</small></span>`;
const SPELL_NOTE = '<p class="ci-sp"><b>소환사 주문</b> 리플레이 파일(.rofl)에 주문 정보가 들어 있지 않아 내전 기록으로는 모을 수 없어요. <button class="lnk" data-a="ciTab" data-t="ps">LOL.PS 추천 스펠 보기</button></p>';
// 룬 파편(능력치) 이름
const SHARD = { 5008: '적응형', 5005: '공격 속도', 5007: '스킬 가속', 5010: '이동 속도', 5001: '체력 성장', 5011: '체력', 5013: '강인함·둔화 저항', 5002: '방어력', 5003: '마법 저항력' };

// ---------- 내전 기록 탭 ----------
function leagueTab(st, name, lane, pid, B, rows) {
  if (!B.g && !B.ban) return `<p class="ci-none">우리 리그에서 아직 아무도 안 한 챔피언이에요. <button class="lnk" data-a="ciTab" data-t="ps">LOL.PS 추천 보기</button></p>`;
  const N = st.matches.length || 1, wr = B.g ? pct(B.w, B.g) : null;
  const kpi = `<div class="ci-kpi"><span><small>판수</small><b class="mono">${B.g}</b></span><span><small>승률</small><b class="mono ${B.g >= 3 ? tone(wr) : ''}">${wr === null ? '—' : wr + '%'}</b></span><span><small>픽률</small><b class="mono">${pct(B.mg, N)}%</b></span><span><small>밴</small><b class="mono">${B.ban}</b></span></div>`;
  const lanes = LANES.filter((l) => B.lane[l]).sort((a, b) => B.lane[b].g - B.lane[a].g);
  const laneRow = lanes.length ? `<div class="ci-ln">${lanes.map((l) => { const L = B.lane[l]; return `<span class="${l === lane ? 'on' : ''}" style="--lc:${LANE_COLOR[l]}">${LANE_ICON[l]}${LANE_NAME[l]} <b class="mono">${L.g}판</b><em class="mono ${L.g >= 3 ? tone(pct(L.w, L.g)) : ''}">${pct(L.w, L.g)}%</em></span>`; }).join('')}</div>` : '';
  const us = Object.entries(B.users).sort((a, b) => b[1].g - a[1].g || b[1].w - a[1].w).slice(0, 3);
  const users = us.length ? `<div class="ci-us"><small>장인</small>${us.map(([id, u]) => `<span class="${id === pid ? 'me' : ''}"><b>${esc(st.P[id]?.name || '?')}</b><em class="mono ${u.g >= 3 ? tone(pct(u.w, u.g)) : ''}">${u.g}판 ${pct(u.w, u.g)}%</em></span>`).join('')}${pid && st.P[pid] && !us.some(([id]) => id === pid) ? `<span class="me"><b>${esc(st.P[pid].name)}</b><em class="mono">${B.users[pid] ? `${B.users[pid].g}판 ${pct(B.users[pid].w, B.users[pid].g)}%` : '첫 판'}</em></span>` : ''}</div>` : '';
  const avg = (f) => rows.reduce((a, r) => a + f(r), 0) / rows.length;
  const perfRow = rows.length ? `<div class="ci-pf">${[['KDA', avg((r) => r.kda).toFixed(2)], ['인분', avg((r) => r.inb || 0).toFixed(2)], ['분당 딜', Math.round(avg((r) => r.dpm)).toLocaleString()], ['분당 CS', avg((r) => r.cspm).toFixed(1)], ['킬관여', Math.round(avg((r) => r.kp) * 100) + '%']].map(([k, v]) => `<span><small>${k}</small><b class="mono">${v}</b></span>`).join('')}</div>` : '';
  const its = (r, kind) => (r.m.stats[r.id].items || []).filter((x) => x && item(x)?.kind === kind);
  const hasIt = rows.filter((r) => (r.m.stats[r.id].items || []).some(Boolean)), hasRu = rows.filter((r) => r.m.stats[r.id].ru?.[0]);
  const itemBox = (kind, title, n) => {
    const L = top(tally(hasIt, (r) => its(r, kind)), n);
    return L.length ? `<div class="ci-sec"><h5>${title}<small>사용률 · 승률</small></h5>${L.map((x) => `<div class="ci-row">${itemImg(x.k, 'ci-it')}<span class="ci-n">${esc(item(x.k)?.name || '')}</span>${stat(x, hasIt.length)}</div>`).join('')}</div>` : '';
  };
  const core3 = (() => {
    const T = tally(hasIt, (r) => { const a = [...new Set(its(r, 'core'))].sort((p, q) => p - q); return a.length >= 3 ? [a.slice(0, 3).join('-')] : []; });
    const x = top(T, 1)[0]; if (!x || x.g < 2) return '';
    return `<div class="ci-core"><small>자주 나온 3코어</small><span>${x.k.split('-').map((k) => itemImg(k, 'ci-it lg')).join('<i>+</i>')}</span><em class="mono">${x.g}판 · 승 ${pct(x.w, x.g)}%</em></div>`;
  })();
  const runeBox = (() => {
    if (!hasRu.length) return `<div class="ci-sec"><h5>룬</h5><p class="ci-none sm">룬은 2026-12-17 이후 올린 리플레이부터 모여요.</p></div>`;
    const ru = (r) => r.m.stats[r.id].ru;
    const L = top(tally(hasRu, (r) => [ru(r)[0] + '|' + (ru(r)[7] || 0)]), 3);
    const page = top(tally(hasRu, (r) => [ru(r).slice(0, 6).join('-')]), 1)[0];
    const pg = page ? (() => { const a = page.k.split('-'), p = ru(hasRu.find((r) => ru(r).slice(0, 6).join('-') === page.k));
      return `<div class="ci-page" title="가장 많이 쓴 룬 페이지 ${page.g}판"><span class="ci-pt">${runeImg(p[6], 'ci-ru tr')}${a.slice(0, 4).map((k, i) => runeImg(k, 'ci-ru' + (i ? '' : ' kst'))).join('')}</span><span class="ci-pt sub">${runeImg(p[7], 'ci-ru tr')}${a.slice(4, 6).map((k) => runeImg(k, 'ci-ru')).join('')}</span><em class="mono">${page.g}판 · 승 ${pct(page.w, page.g)}%</em></div>`; })() : '';
    return `<div class="ci-sec"><h5>핵심 룬 · 보조 계열<small>사용률 · 승률</small></h5>${L.map((x) => { const [k, sub] = x.k.split('|');
      return `<div class="ci-row">${runeImg(k, 'ci-ru kst')}${+sub ? runeImg(sub, 'ci-ru tr') : ''}<span class="ci-n">${esc(rune(k)?.name || '')}${+sub ? `<small> + ${esc(rune(sub)?.name || '')}</small>` : ''}</span>${stat(x, hasRu.length)}</div>`; }).join('')}${pg ? `<h6>가장 많이 쓴 룬 페이지</h6>${pg}` : ''}</div>`;
  })();
  if (rows.length && !itemsReady()) waitItems();
  const build = rows.length ? (itemsReady() ? `${core3}<div class="ci-grid">${itemBox('core', '핵심 아이템', 5)}<div>${itemBox('boots', '신발', 2)}${runeBox}</div></div>` : '<p class="ci-none">아이템 정보를 불러오는 중…</p>')
    : `<p class="ci-none">이 챔피언은 리플레이가 올라간 경기가 없어 아이템·룬 데이터가 아직 없어요.</p>`;
  return `${kpi}${laneRow}${users}${perfRow}<h4 class="ci-h">내전에서 자주 쓴 빌드</h4>${build}${SPELL_NOTE}<p class="ci-foot">리그 경기 ${B.g}판 · 리플레이 ${rows.length}판 기준 · 아이템은 경기 끝났을 때 갖고 있던 것 · 판수가 적으면 참고용</p>`;
}

// ---------- LOL.PS 추천 탭 ----------
function runePage(b, i) {
  const r = b.ru; // [주 계열, 핵심, 주1, 주2, 주3, 보조 계열, 보조1, 보조2, 파편1~3]
  return `<div class="ps-rp"><header><b>추천 룬 ${i + 1}</b><span class="mono">픽 ${b.pr ?? '—'}% · 승 <em class="${tone2(b.wr)}">${b.wr ?? '—'}%</em></span><small class="mono">${(b.n || 0).toLocaleString()}판</small></header>
    <div class="ps-rr"><div class="ps-tree">${runeImg(r[0], 'ci-ru tr')}<span>${esc(rune(r[0])?.name || '')}</span></div><div class="ps-ks">${runeImg(r[1], 'ci-ru big')}<b>${esc(rune(r[1])?.name || '')}</b></div><div class="ps-rs">${r.slice(2, 5).map((k) => `<span>${runeImg(k, 'ci-ru')}<small>${esc(rune(k)?.name || '')}</small></span>`).join('')}</div></div>
    <div class="ps-rr sub"><div class="ps-tree">${runeImg(r[5], 'ci-ru tr')}<span>${esc(rune(r[5])?.name || '')}</span></div><div class="ps-rs">${r.slice(6, 8).map((k) => `<span>${runeImg(k, 'ci-ru')}<small>${esc(rune(k)?.name || '')}</small></span>`).join('')}</div>
      <div class="ps-sh">${r.slice(8, 11).filter(Boolean).map((k) => `<i>${SHARD[k] || k}</i>`).join('')}</div></div>
    <div class="ps-bl"><span title="이 빌드 스펠">${b.sp.map((s) => spellImg(s, 'ci-sx')).join('')}</span>${b.start?.length ? `<span title="시작 아이템"><small>시작</small>${b.start.map((x) => itemImg(x, 'ci-it')).join('')}</span>` : ''}${b.core?.length ? `<span title="코어 순서"><small>코어</small>${b.core.map((x) => itemImg(x, 'ci-it')).join('<i>›</i>')}</span>` : ''}${b.boots ? `<span title="신발"><small>신발</small>${itemImg(b.boots, 'ci-it')}</span>` : ''}</div></div>`;
}
function psTab(name, lane) {
  const doc = ps(CI.tier);
  const tiers = `<div class="ps-tiers">${PS_TIERS.map(([t, nm]) => `<button class="${CI.tier === t ? 'on' : ''}" data-a="ciTier" data-t="${t}">${nm}</button>`).join('')}</div>`;
  const badge = (d) => `<div class="ps-src"><b>LOL.PS 데이터</b><span>${d ? `한국 서버 랭크 · 패치 ${esc(d.patch)} · ${esc(d.at)} 기준` : '한국 서버 랭크'}</span></div>`;
  if (doc === 'busy' || !doc) return `${badge()}${tiers}<p class="ci-none">LOL.PS 데이터를 불러오는 중…</p>`;
  if (doc === 'fail') return `${badge()}${tiers}<p class="ci-none">LOL.PS 데이터 파일을 불러오지 못했어요.</p>`;
  const C = psChamp(doc, name);
  if (!C) return `${badge(doc)}${tiers}<p class="ci-none">이 티어에서는 ${esc(name)} 데이터가 없어요(표본 부족).</p>`;
  const avail = Object.keys(C.l).map(Number), want = LANES.indexOf(lane), L = avail.includes(want) ? want : avail[0], D = C.l[L];
  const ratio = Object.fromEntries(C.lanes || []);
  const laneSeg = `<div class="ps-ln">${avail.map((l) => `<button class="${l === L ? 'on' : ''}" data-a="ciLane" data-l="${LANES[l]}" style="--lc:${LANE_COLOR[LANES[l]]}">${LANE_ICON[LANES[l]]}${LANE_NAME[LANES[l]]}${ratio[l] ? `<small class="mono">${Math.round(ratio[l])}%</small>` : ''}</button>`).join('')}${lane && want >= 0 && !avail.includes(want) ? `<span class="ps-no">${LANE_NAME[lane]} 데이터 없음</span>` : ''}</div>`;
  const kpi = `<div class="ci-kpi ps"><span><small>승률</small><b class="mono ${tone2(D.wr)}">${D.wr ?? '—'}%</b></span><span><small>픽률</small><b class="mono">${D.pr ?? '—'}%</b></span><span><small>밴률</small><b class="mono">${D.br ?? '—'}%</b></span><span><small>표본</small><b class="mono">${(D.g || 0).toLocaleString()}</b></span>${D.tier ? `<span><small>PS 티어</small><b class="mono">${D.tier}</b></span>` : ''}</div>`;
  const runes = (D.b || []).map(runePage).join('');
  const spells = D.sp?.length ? `<div class="ci-sec"><h5>추천 스펠<small>픽률 · 승률</small></h5>${D.sp.map(([a, b, p, w]) => `<div class="ci-row ps2">${spellImg(a, 'ci-sx')}${spellImg(b, 'ci-sx')}<span class="ci-n">${esc(spell(a)?.name || '')} + ${esc(spell(b)?.name || '')}</span>${pstat(p, w)}</div>`).join('')}</div>` : '';
  const core = D.th?.length ? `<div class="ci-sec"><h5>추천 3코어<small>픽률 · 승률</small></h5>${D.th.map(([ids, p, w]) => `<div class="ci-row ps3"><span class="ps-3c">${ids.map((x) => itemImg(x, 'ci-it')).join('<i>›</i>')}</span><span class="ci-n">${esc(ids.map((x) => item(x)?.name || '').join(' · '))}</span>${pstat(p, w)}</div>`).join('')}</div>` : '';
  const boots = D.boots?.length ? `<div class="ci-sec"><h5>추천 신발<small>픽률 · 승률</small></h5>${D.boots.map(([x, p, w]) => `<div class="ci-row">${itemImg(x, 'ci-it')}<span class="ci-n">${esc(item(x)?.name || '')}</span>${pstat(p, w)}</div>`).join('')}</div>` : '';
  const nm = (id) => doc.names?.[id] || String(id);
  const duo = D.duo?.length ? `<div class="ci-sec"><h5>같이 쓰면 좋은 챔피언<small>듀오 승률 · 판수</small></h5><div class="ps-duo">${D.duo.slice(0, 6).map(([id, pl, w, n]) => `<span>${champIcon(nm(id))}<b>${esc(nm(id))}</b><small style="--lc:${LANE_COLOR[LANES[pl]]}">${LANE_ICON[LANES[pl]]}${LANE_NAME[LANES[pl]]}</small><em class="mono ${tone2(w)}">${w}%</em><i class="mono">${n}판</i></span>`).join('')}</div></div>` : '';
  if (!itemsReady()) waitItems();
  return `${badge(doc)}${tiers}${laneSeg}${kpi}<h4 class="ci-h">추천 룬 2가지 <small>LOL.PS 데이터</small></h4><div class="ps-rps">${runes}</div>${spells}<div class="ci-grid two">${core}${boots}</div>${duo}
    <p class="ci-foot">출처: LOL.PS(lol.ps) 한국 서버 ${esc(doc.tierName)} 랭크 통계 스냅샷 · 우리 내전과는 다를 수 있어요 · 패치가 바뀌면 관리자가 다시 받아요</p>`;
}

export const ready = () => itemsReady();

// lane: 지금 보는 라인(팀 구성하기 칸의 라인 · 챔피언 화면에서 고른 라인) · pid: 그 칸 선수(장인 목록에서 강조)
export function champInfo(name, lane = '', pid = '') {
  const st = S.st; if (!name || !st) return '';
  const B = base(st, name), c = S.champs.find((x) => x.name === name);
  const rows = perf(st).rows.filter((r) => r.champ === name && r.m.stats?.[r.id]);
  const wr = B.g ? pct(B.w, B.g) : null;
  const head = `<div class="ci-hd">${c ? `<img class="ci-im" src="${c.img}" alt="">` : champIcon(name)}<div class="ci-nm"><small class="mono">CHAMPION DATA</small><b>${esc(name)}</b><em>${B.g ? `내전 ${B.g}판 · 승률 ${wr}%` : '내전 기록 없음'}</em></div></div>`;
  const tabs = `<div class="ci-tabs" role="tablist"><button role="tab" class="${CI.tab === 'lg' ? 'on' : ''}" data-a="ciTab" data-t="lg">내전 기록<small class="mono">${B.g}판</small></button><button role="tab" class="${CI.tab === 'ps' ? 'on' : ''}" data-a="ciTab" data-t="ps">LOL.PS 추천<small>룬·스펠·듀오</small></button></div>`;
  return `<div class="ci-box" data-n="${esc(name)}" data-l="${esc(lane || '')}" data-p="${esc(pid || '')}">${head}${tabs}<div class="ci-body">${CI.tab === 'ps' ? psTab(name, lane) : leagueTab(st, name, lane, pid, B, rows)}</div></div>`;
}
