// 천하정세(#/guilds, 정파·마교 비교)와 영역전(#/gterr). 처음 들어갈 때 받는다. 문파 상점(#/gshop)은 2026-12-10 없앰(옛 주소는 천하정세로)
// 천하정세: 구역마다 왼쪽 정파 · 오른쪽 마교로 나눠 한눈에 비교(가운데는 비교 막대·VS). 숫자는 모두 길드 화면과 같은 계산(경기 기록에서)
import { S, page, esc, ic, refresh, champIcon, fmtDay, LANES, LANE_NAME, LANE_ICON, pct, GUILDS, GK, guildMeta, guildOn, gem, gname, ghref } from './core.js';
import { dayKey } from './stats.js';
import { gData, realm, rwins, RANKS, rankOf, counts, loadAssets, leadOf, introOf, assetsOk } from './guild.js';
import { seal, ensureArt } from './guildart.js';
import { simulate, mapSVG, CAPS, regionName, regionIdx } from './gmap.js';

const N = (g) => GUILDS[g].n;
const wr = (v) => (v.g ? v.w / v.g : 0);
const live = () => Object.values(S.store.data.players || {}).filter((p) => !p.deleted);
const wait = (id) => { loadAssets().then(() => { if (S.page === id) refresh(); }); return '<div class="panel empty lazy-wait">불러오는 중…</div>'; };
const notYet = () => `<div class="panel empty gd-wait">${gem('j')}${gem('m')}<h2>정파 · 마교</h2><p>관리자가 문파를 창설하면 열려요.</p></div>`;
// 비교 막대(가운데): 정파 몫 %
const bar = (a, b, fmt = (v) => v) => { const t = Math.abs(a) + Math.abs(b), p = t ? Math.round((Math.abs(a) / t) * 100) : 50; return `<div class="wl-bar"><b class="j">${fmt(a)}</b><i style="--p:${p}%"></i><b class="m">${fmt(b)}</b></div>`; };
const sec = (k, t, hj, j, m, mid = '') => `<section class="wl-row" data-k="${k}"><div class="wl-h gd-j"><span class="wl-gem">${gem('j')}</span>${j}</div><div class="wl-mid"><i class="wl-hj">${hj}</i><b>${t}</b>${mid}</div><div class="wl-h gd-m"><span class="wl-gem">${gem('m')}</span>${m}</div></section>`;

// ---------- 천하정세 ----------
page('guilds', {
  keyed: true, title: '천하정세',
  render() {
    if (!assetsOk()) return wait('guilds');
    if (!guildOn()) return notYet();
    ensureArt();
    const all = gData('all'), q = gData('q'), car = gData('car'), c = counts();
    const mem = (g) => live().filter((p) => p.guild === g).map((p) => p.id);
    const avg = (g, f) => { const ids = mem(g).map((id) => S.st.P[id]).filter(Boolean); return ids.length ? ids.reduce((a, s) => a + f(s), 0) / ids.length : 0; };
    const kda = (d) => (d.kdaG ? (d.kda[0] + d.kda[2]) / Math.max(1, d.kda[1]) : 0);
    const top3 = (d) => Object.values(d.champs).sort((a, b) => b.g - a.g).slice(0, 3);
    const lane = (d) => LANES.filter((l) => d.lanes[l].g >= 5).sort((a, b) => wr(d.lanes[b]) - wr(d.lanes[a]))[0];
    const head = (g) => { const rl = realm(rwins(g)), ld = leadOf(g); return `<a class="wl-hero" href="${ghref(g)}"><span class="wl-seal">${seal(g, rl.lv)}</span><span class="wl-id"><small>${GUILDS[g].en}</small><b>${GUILDS[g].h} ${N(g)}</b><em>${esc(introOf(g))}</em><span class="wl-meta">${GUILDS[g].lead} <u>${ld ? gname(ld) : '미정'}</u> · ${GUILDS[g].mem} ${c[g]}명 · 경지 <u>${rl.n}</u></span></span><span class="wl-go">${N(g)} 가기 ›</span></a>`; };
    const rec = (d) => `<div class="wl-big"><b class="mono">${d.w}</b><small>승</small><b class="mono">${d.g - d.w}</b><small>패</small></div><span class="wl-sub">${d.g ? `승률 ${(wr(d) * 100).toFixed(1)}%` : '아직 경기 없음'}</span>`;
    const ranks = (g) => { const ids = mem(g), rs = ids.map((id) => rankOf(g, id).n); return `<div class="wl-rk">${[GUILDS[g].lead, ...[...RANKS[g]].reverse().map((x) => x[1])].map((n) => { const k = rs.filter((x) => x === n).length; return k ? `<span>${esc(n)} <b>${k}</b></span>` : ''; }).join('')}</div>`; };
    const champs = (d) => { const t = top3(d); return t.length ? `<div class="wl-ch">${t.map((x) => `<span>${champIcon(x.name, 'sm')}<b>${esc(x.name)}</b><small>${x.g}판 · ${pct(x.w, x.g)}%</small></span>`).join('')}</div>` : '<span class="wl-sub">아직 기록 없음</span>'; };
    const wars = all.wars.slice(0, 6);
    const warList = (g) => { const w = wars.filter((x) => x.wg === g); return w.length ? `<ul class="wl-wl">${w.slice(0, 3).map((x) => `<li><em>정마대전</em><span>${fmtDay(dayKey(x.m.at)).slice(5)} 승리</span></li>`).join('')}</ul>` : '<span class="wl-sub">최근 승리 없음</span>'; };
    return `<div class="wl">
      <div class="h2row" data-k="h"><h1>${ic('guilds')}천하정세</h1><span class="tag">정파 vs 마교</span><span class="grow"></span><small class="mut">왼쪽 정파 · 오른쪽 마교</small></div>
      <section class="wl-row wl-top" data-k="top"><div class="wl-h gd-j wl-scene">${head('j')}</div><div class="wl-mid wl-vs"><b>VS</b></div><div class="wl-h gd-m wl-scene">${head('m')}</div></section>
      ${sec('war', '정마대전', '爭', `<div class="wl-big"><b class="mono">${q.j.war.w}</b><small>승</small></div><span class="wl-sub">이번 분기 · 창설 이후 ${all.j.war.w}승</span>${warList('j')}`, `<div class="wl-big"><b class="mono">${q.m.war.w}</b><small>승</small></div><span class="wl-sub">이번 분기 · 창설 이후 ${all.m.war.w}승</span>${warList('m')}`, bar(q.j.war.w, q.m.war.w))}
      ${sec('q', '이번 분기 전적', '勢', rec(q.j), rec(q.m), bar(Math.round(wr(q.j) * 1000) / 10, Math.round(wr(q.m) * 1000) / 10, (v) => v + '%'))}
      ${sec('all', '창설 이후 전적', '史', rec(all.j), rec(all.m), bar(all.j.w, all.m.w, (v) => v + '승'))}
      ${sec('pw', '전력', '力', `<dl class="wl-dl"><div><dt>평균 MMR</dt><dd class="mono">${Math.round(avg('j', (s) => s.mmr)) || '—'}</dd></div><div><dt>통산 KDA</dt><dd class="mono">${kda(car.j).toFixed(2)}</dd></div><div><dt>통산 승률</dt><dd class="mono">${(wr(car.j) * 100).toFixed(1)}%</dd></div></dl>`, `<dl class="wl-dl"><div><dt>평균 MMR</dt><dd class="mono">${Math.round(avg('m', (s) => s.mmr)) || '—'}</dd></div><div><dt>통산 KDA</dt><dd class="mono">${kda(car.m).toFixed(2)}</dd></div><div><dt>통산 승률</dt><dd class="mono">${(wr(car.m) * 100).toFixed(1)}%</dd></div></dl>`, bar(Math.round(avg('j', (s) => s.mmr)), Math.round(avg('m', (s) => s.mmr))))}
      ${sec('rk', '문파 직위', '門', ranks('j'), ranks('m'), `<small class="mut">직위 = 내전 통산 판수</small>`)}
      ${sec('ch', '대표 챔피언', '兵', champs(car.j), champs(car.m), '<small class="mut">문도·교도 통산 많이 쓴 순</small>')}
      ${sec('ln', '강세 라인', '陣', (() => { const l = lane(car.j); return l ? `<div class="wl-big"><b>${LANE_ICON[l]} ${LANE_NAME[l]}</b></div><span class="wl-sub">승률 ${pct(car.j.lanes[l].w, car.j.lanes[l].g)}% · ${car.j.lanes[l].g}판</span>` : '<span class="wl-sub">기록 부족</span>'; })(), (() => { const l = lane(car.m); return l ? `<div class="wl-big"><b>${LANE_ICON[l]} ${LANE_NAME[l]}</b></div><span class="wl-sub">승률 ${pct(car.m.lanes[l].w, car.m.lanes[l].g)}% · ${car.m.lanes[l].g}판</span>` : '<span class="wl-sub">기록 부족</span>'; })(), '<small class="mut">통산 5판 이상 라인 중 승률 1위</small>')}
    </div>`;
  },
});

// ---------- 문파 상점(2026-12-10 없앰): 옛 주소 #/gshop은 천하정세로. 금고(냥)·상점 효과도 함께 없앰(DB의 meta/guild fx·sq·gshop·glotto 기록은 남김) ----------
page('gshop', { title: '문파', render: () => { setTimeout(() => location.replace('#/guilds'), 0); return '<div class="panel empty">문파 상점은 없어졌어요 · 천하정세로 옮겨요…</div>'; } });

export const econAdminHTML = () => ''; // 관리 > 문파: 금고 기준·분기 금고 보관은 금고와 함께 없앰(2026-12-10)

// ---------- 영역전(#/gterr): 정파·마교가 함께 쓰는 무림 지도(js/gmap.js). 정마대전에서 이긴 문파가 땅을 하나씩 넓히고, 중립 땅이 없으면 상대 땅을 빼앗는다 ----------
let TR = { st: null, gm: null, pv: null, v: null };
export function terr() {
  const gm = guildMeta();
  if (TR.st === S.st && TR.gm === gm && TR.pv === S.pv && TR.v) return TR.v;
  const sim = simulate([...gData('all').wars].reverse());
  return (TR = { st: S.st, gm, pv: S.pv, v: sim }).v;
}
const kindTxt = (e) => (e.kind === 'hold' ? '더 넓힐 땅이 없음' : e.kind === 'seize' ? `${regionName(e.r)} 탈취(${N(e.from)}에게서)` : `${regionName(e.r)} 점령`);
page('gterr', {
  keyed: true, title: '영역전',
  after(entering) { const w = document.querySelector('.gm-wrap'); if (entering && w && w.scrollWidth > w.clientWidth) w.scrollLeft = (w.scrollWidth - w.clientWidth) / 2; }, // 휴대폰: 지도 가운데부터
  render() {
    if (!assetsOk()) return wait('gterr');
    if (!guildOn()) return notYet();
    ensureArt();
    const T = terr(), lastEv = [...T.ev].reverse().find((e) => e.r >= 0), fortsBy = { j: [], m: [] };
    const side = (g) => `<div class="wl-h gd-${g} tr-s"><span class="wl-gem">${gem(g)}</span><small>${N(g)} 영역</small><div class="wl-big"><b class="mono">${T.count[g]}</b><small>곳</small></div><span class="wl-sub">본산 ${regionName(regionIdx(CAPS[g]))}</span></div>`;
    return `<div class="wl tr">
      <div class="h2row" data-k="h"><h1>${ic('gterr')}영역전</h1><span class="tag">무림 지도</span><span class="grow"></span><small class="mut">정마대전에서 이긴 문파가 땅을 하나씩 넓혀요 · 중립 ${T.count.n}곳</small></div>
      <section class="wl-row" data-k="sum">${side('j')}<div class="wl-mid"><i class="wl-hj">域</i><b>천하 판도</b>${bar(T.count.j, T.count.m, (v) => v + '곳')}</div>${side('m')}</section>
      <section class="gp tr-box" data-k="map"><div class="gm-wrap">${mapSVG(T, { fortsBy, last: lastEv ? lastEv.r : -1, small: innerWidth <= 860 })}</div>
        <p class="gm-legend"><span class="o-j">정파</span><span class="o-m">마교</span><span class="o-n">중립</span><span class="gm-swipe">↔ 지도를 옆으로 밀어 보세요</span><small>처음엔 정파 서쪽 3곳·마교 동쪽 3곳. 이기면 맞닿은 중립 땅 하나 → 중립이 없으면 상대의 맞닿은 땅 하나를 빼앗아요. 본산과 요새는 빼앗기지 않아요.</small></p></section>
      <section class="gp" data-k="log"><div class="gp-h"><i class="gp-hj" aria-hidden="true">史</i><b>전황 기록</b><small class="gp-s">정마대전 ${T.ev.length}회 · 최근 순</small></div>${T.ev.length ? `<ul class="tr-log">${[...T.ev].reverse().slice(0, 24).map((e) => `<li class="${e.kind}">${gem(e.g)}<b>#${e.n}</b><span>${N(e.g)} ${kindTxt(e)}</span><small>${fmtDay(dayKey(e.at)).slice(5)}</small></li>`).join('')}</ul>` : '<p class="gp-none"><span>아직 정마대전이 없어요. 정마대전(블루·레드가 각각 한 문파로만 구성된 경기)이 열릴 때마다 이긴 문파의 영역이 넓어져요.</span></p>'}</section>
    </div>`;
  },
});
