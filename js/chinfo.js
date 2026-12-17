// 2026-12-17 챔피언 정보 패널(팀 구성하기 챔피언 고르기 창): 검색하거나 마우스를 올린 챔피언의 리그 데이터를 전문 분석처럼 보여 준다.
// 경기 기록(판수·승률·밴·라인·장인) + 리플레이(최종 아이템·신발·룬·평균 KDA·인분). 저장 없음, 고르기 창이 열릴 때마다 계산.
// 소환사 주문은 리플레이(.rofl) 파일에 들어 있지 않아 모을 수 없다 → 패널에 그렇게 적는다
import { S, esc, LANES, LANE_NAME, LANE_ICON, LANE_COLOR, pct } from './core.js';
import { perf } from './scout.js';
import { item, itemImg, rune, runeImg, itemsReady } from './ddata.js';

const tone = (w) => (w >= 58 ? 'good' : w <= 42 ? 'bad' : '');
const tally = (rs, pick) => { const t = {}; for (const r of rs) for (const k of new Set(pick(r))) { const o = (t[k] ||= { k, g: 0, w: 0 }); o.g++; if (r.win) o.w++; } return t; };
const top = (t, n) => Object.values(t).sort((a, b) => b.g - a.g || b.w - a.w).slice(0, n);

// 경기 기록에서 한 챔피언: 판수·승수·라인별·선수별·밴
function base(st, name) {
  const o = { g: 0, w: 0, ban: 0, lane: {}, users: {} };
  for (const m of st.matches) {
    for (const side of ['blue', 'red']) {
      const i = (m.champs?.[side] || []).indexOf(name);
      if (i >= 0 && m[side][i]) {
        const win = m.winner === side, l = LANES[i], id = m[side][i];
        o.g++; if (win) o.w++;
        const L = (o.lane[l] ||= { g: 0, w: 0 }); L.g++; if (win) L.w++;
        const U = (o.users[id] ||= { g: 0, w: 0 }); U.g++; if (win) U.w++;
      }
      if ((m.bans?.[side] || []).includes(name)) o.ban++;
    }
  }
  return o;
}

export const ready = () => itemsReady();

// lane: 지금 고르는 칸의 라인(그 라인 칩을 강조) · pid: 그 칸 선수(장인 목록에서 강조)
export function champInfo(name, lane = '', pid = '') {
  const st = S.st; if (!name || !st) return '';
  const B = base(st, name), N = st.matches.length || 1;
  const c = S.champs.find((x) => x.name === name);
  const rows = perf(st).rows.filter((r) => r.champ === name && r.m.stats?.[r.id]);
  const its = (r, kind) => (r.m.stats[r.id].items || []).filter((x) => x && item(x)?.kind === kind);
  const hasIt = rows.filter((r) => (r.m.stats[r.id].items || []).some(Boolean)), hasRu = rows.filter((r) => r.m.stats[r.id].ru?.[0]);
  const ok = itemsReady();
  const bar = (g, n) => `<i class="ci-bar"><u style="width:${n ? Math.round((g / n) * 100) : 0}%"></u></i>`;
  const stat = (x, n) => `<span class="ci-v"><b class="mono">${pct(x.g, n)}%</b>${bar(x.g, n)}</span><span class="ci-w mono ${x.g >= 3 ? tone(pct(x.w, x.g)) : ''}">${pct(x.w, x.g)}%<small>${x.g}판</small></span>`;

  // 머리: 그림 · 이름 · 판수 · 승률 · 픽률 · 밴
  const wr = B.g ? pct(B.w, B.g) : null;
  const head = `<div class="ci-hd">${c ? `<img class="ci-im" src="${c.img}" alt="">` : ''}<div class="ci-nm"><small class="mono">LEAGUE CHAMPION DATA</small><b>${esc(name)}</b></div>
    <div class="ci-kpi"><span><small>판수</small><b class="mono">${B.g}</b></span><span><small>승률</small><b class="mono ${B.g >= 3 ? tone(wr) : ''}">${wr === null ? '—' : wr + '%'}</b></span><span><small>픽률</small><b class="mono">${pct(B.g, N)}%</b></span><span><small>밴</small><b class="mono">${B.ban}</b></span></div></div>`;
  if (!B.g && !B.ban) return `${head}<p class="ci-none">우리 리그에서 아직 아무도 안 한 챔피언이에요.</p>${spells}`;

  // 라인 분포
  const lanes = LANES.filter((l) => B.lane[l]).sort((a, b) => B.lane[b].g - B.lane[a].g);
  const laneRow = lanes.length ? `<div class="ci-ln">${lanes.map((l) => { const L = B.lane[l]; return `<span class="${l === lane ? 'on' : ''}" style="--lc:${LANE_COLOR[l]}">${LANE_ICON[l]}${LANE_NAME[l]} <b class="mono">${L.g}판</b><em class="mono ${L.g >= 3 ? tone(pct(L.w, L.g)) : ''}">${pct(L.w, L.g)}%</em></span>`; }).join('')}</div>` : '';

  // 리플레이 요약: 평균 KDA·인분·분당 딜·분당 CS
  const avg = (f) => rows.reduce((a, r) => a + f(r), 0) / rows.length;
  const perfRow = rows.length ? `<div class="ci-pf">${[['KDA', avg((r) => r.kda).toFixed(2)], ['인분', avg((r) => r.inb || 0).toFixed(2)], ['분당 딜', Math.round(avg((r) => r.dpm)).toLocaleString()], ['분당 CS', avg((r) => r.cspm).toFixed(1)], ['킬관여', Math.round(avg((r) => r.kp) * 100) + '%']].map(([k, v]) => `<span><small>${k}</small><b class="mono">${v}</b></span>`).join('')}</div>` : '';

  // 빌드: 핵심 아이템 · 신발
  const itemBox = (kind, title, n) => {
    const L = top(tally(hasIt, (r) => its(r, kind)), n);
    return L.length ? `<div class="ci-sec"><h5>${title}<small>사용률 · 승률</small></h5>${L.map((x) => `<div class="ci-row">${itemImg(x.k, 'ci-it')}<span class="ci-n">${esc(item(x.k)?.name || '')}</span>${stat(x, hasIt.length)}</div>`).join('')}</div>` : '';
  };
  // 가장 많이 나온 완성 3코어 조합(순서 무시)
  const core3 = (() => {
    const T = tally(hasIt, (r) => { const a = [...new Set(its(r, 'core'))].sort((p, q) => p - q); return a.length >= 3 ? [a.slice(0, 3).join('-')] : []; });
    const x = top(T, 1)[0]; if (!x || x.g < 2) return '';
    return `<div class="ci-core"><small>자주 나온 3코어</small><span>${x.k.split('-').map((k) => itemImg(k, 'ci-it lg')).join('<i>+</i>')}</span><em class="mono">${x.g}판 · 승 ${pct(x.w, x.g)}%</em></div>`;
  })();
  // 룬: 핵심 룬 + 보조 계열 · 가장 많이 쓴 룬 페이지 전체
  const runeBox = (() => {
    if (!hasRu.length) return `<div class="ci-sec"><h5>룬</h5><p class="ci-none sm">룬은 2026-12-17 이후 올린 리플레이부터 모여요.</p></div>`;
    const ru = (r) => r.m.stats[r.id].ru;
    const L = top(tally(hasRu, (r) => [ru(r)[0] + '|' + (ru(r)[7] || 0)]), 3);
    const page = top(tally(hasRu, (r) => [ru(r).slice(0, 6).join('-')]), 1)[0];
    const pg = page ? (() => { const a = page.k.split('-'), r0 = hasRu.find((r) => ru(r).slice(0, 6).join('-') === page.k), p = ru(r0);
      return `<div class="ci-page" title="가장 많이 쓴 룬 페이지 ${page.g}판"><span class="ci-pt">${runeImg(p[6], 'ci-ru tr')}${a.slice(0, 4).map((k, i) => runeImg(k, 'ci-ru' + (i ? '' : ' ks'))).join('')}</span><span class="ci-pt sub">${runeImg(p[7], 'ci-ru tr')}${a.slice(4, 6).map((k) => runeImg(k, 'ci-ru')).join('')}</span><em class="mono">${page.g}판</em></div>`; })() : '';
    return `<div class="ci-sec"><h5>핵심 룬 · 보조 계열<small>사용률 · 승률</small></h5>${L.map((x) => { const [k, sub] = x.k.split('|');
      return `<div class="ci-row">${runeImg(k, 'ci-ru ks')}${+sub ? runeImg(sub, 'ci-ru tr') : ''}<span class="ci-n">${esc(rune(k)?.name || '')}${+sub ? `<small> + ${esc(rune(sub)?.name || '')}</small>` : ''}</span>${stat(x, hasRu.length)}</div>`; }).join('')}${pg}</div>`;
  })();
  const build = rows.length ? (ok ? `${core3}<div class="ci-grid">${itemBox('core', '핵심 아이템', 5)}<div>${itemBox('boots', '신발', 2)}${runeBox}</div></div>` : '<p class="ci-none">아이템 정보를 불러오는 중…</p>')
    : `<p class="ci-none">이 챔피언은 리플레이가 올라간 경기가 없어 아이템·룬 데이터가 아직 없어요.</p>`;

  // 장인: 판수 순 3명(이 칸 선수는 금색)
  const us = Object.entries(B.users).sort((a, b) => b[1].g - a[1].g || b[1].w - a[1].w).slice(0, 3);
  const users = us.length ? `<div class="ci-us"><small>장인</small>${us.map(([id, u]) => `<span class="${id === pid ? 'me' : ''}"><b>${esc(st.P[id]?.name || '?')}</b><em class="mono ${u.g >= 3 ? tone(pct(u.w, u.g)) : ''}">${u.g}판 ${pct(u.w, u.g)}%</em></span>`).join('')}${pid && st.P[pid] && !us.some(([id]) => id === pid) ? `<span class="me"><b>${esc(st.P[pid].name)}</b><em class="mono">${B.users[pid] ? `${B.users[pid].g}판 ${pct(B.users[pid].w, B.users[pid].g)}%` : '첫 판'}</em></span>` : ''}</div>` : '';
  return `${head}${laneRow}${users}${perfRow}${build}${spells}<p class="ci-foot">리그 경기 ${B.g}판 · 리플레이 ${rows.length}판 기준 · 아이템은 경기 끝났을 때 갖고 있던 것 · 판수가 적으면 참고용</p>`;
}
const spells = '<p class="ci-sp"><b>소환사 주문</b> 리플레이 파일(.rofl)에 주문 정보가 들어 있지 않아 모을 수 없어요.</p>';
