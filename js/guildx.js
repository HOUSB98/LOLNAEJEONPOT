// 천하정세(#/guilds, 정파·마교 비교)와 문파 상점(#/gshop). 둘 다 길드 메뉴(맨 위·맨 아래). 처음 들어갈 때 받는다.
// 천하정세: 구역마다 왼쪽 정파 · 오른쪽 마교로 나눠 한눈에 비교(가운데는 비교 막대·VS). 숫자는 모두 길드 화면과 같은 계산(경기 기록에서)
// 상점: 문파 금고(냥)로 효과를 산다. 살 수 있는 사람 = 관리자, 각 문파의 무림맹주·천마(본인 PIN). 지출·효과는 meta/guild(spent·fx), 구매 기록은 gshop
import { S, page, act, esc, ic, refresh, toast, modal, closeModal, mh, isAdmin, needAdmin, champIcon, fmtDay, uid, LANES, LANE_NAME, LANE_ICON, pct, GUILDS, GK, guildMeta, guildOn, gOf, gem, gname, ghref } from './core.js';
import { dayKey } from './stats.js';
import { sysChat } from './social.js';
import { curQ, ledger, qName, gData, realm, rwins, RANKS, rankOf, counts, meId, treasury, econ, money, CUR, fxOf, fxOn, pill, FAVOR, loadAssets, leadOf, introOf, myPin, other, assetsOk, BOUNTY_WIN, SUPPLY_PCT } from './guild.js';
import { seal, ensureArt } from './guildart.js';
import { simulate, mapSVG, fortsOf, CAPS, regionName, regionId, regionIdx } from './gmap.js';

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
    const all = gData('all'), q = gData('q'), car = gData('car'), T = treasury(), c = counts();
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
    // 보유 아이템(상점 효과): 지금 걸려 있는 것과 남은 시간, 영약 개수, 지금까지 산 횟수
    const left = (exp) => { const h = Math.max(0, Math.round((+exp - Date.now()) / 3600e3)); return h >= 24 ? `${Math.floor(h / 24)}일 ${h % 24}시간` : `${h}시간`; };
    const items = (g) => { const f = fxOf(g), out = [];
      if (fxOn(g, 'feast')) out.push(['🏮', '연회', `${left(f.feast.exp)} 남음`]);
      if (fxOn(g, 'banner')) out.push(['📯', '포고문', `${esc(f.banner.t || '')} · ${left(f.banner.exp)}`]);
      if (fxOn(g, 'favor')) out.push(['🎖️', '총애 하사', `${esc(S.st.P[f.favor.id]?.name || '?')} · ${left(f.favor.exp)}`]);
      if (fxOn(g, 'chal')) out.push(['⚔️', '도전장', `${left(f.chal.exp)} 남음`]);
      if (pill(g)) out.push(['💊', '영약', `${pill(g)}개 · 경지 +${pill(g) * 10}승`]);
      return out.length ? `<ul class="wl-it">${out.map(([e, n, d]) => `<li><span>${e}</span><b>${n}</b><small>${d}</small></li>`).join('')}</ul>` : '<span class="wl-sub">보유한 아이템 없음</span>'; };
    const warList = (g) => { const w = wars.filter((x) => x.wg === g); return w.length ? `<ul class="wl-wl">${w.slice(0, 3).map((x) => `<li><em>정마대전</em><span>${fmtDay(dayKey(x.m.at)).slice(5)} 승리</span></li>`).join('')}</ul>` : '<span class="wl-sub">최근 승리 없음</span>'; };
    return `<div class="wl">
      <div class="h2row" data-k="h"><h1>${ic('guilds')}천하정세</h1><span class="tag">정파 vs 마교</span><span class="grow"></span><small class="mut">왼쪽 정파 · 오른쪽 마교</small></div>
      <section class="wl-row wl-top" data-k="top"><div class="wl-h gd-j wl-scene">${head('j')}</div><div class="wl-mid wl-vs"><b>VS</b></div><div class="wl-h gd-m wl-scene">${head('m')}</div></section>
      ${sec('gold', '문파 금고', '庫', `<div class="wl-big"><b class="mono">${money(T.j.bal)}</b></div><span class="wl-sub">이번 주 ${T.j.week >= 0 ? '+' : ''}${money(T.j.week)}</span>`, `<div class="wl-big"><b class="mono">${money(T.m.bal)}</b></div><span class="wl-sub">이번 주 ${T.m.week >= 0 ? '+' : ''}${money(T.m.week)}</span>`, bar(T.j.bal, T.m.bal, (v) => money(v)) + '<a class="lnk sm" href="#/gshop">상점 가기</a>')}
      ${sec('it', '보유 아이템', '寶', items('j'), items('m'), '<a class="lnk sm" href="#/gshop">상점에서 사기</a>')}
      ${sec('war', '정마대전', '爭', `<div class="wl-big"><b class="mono">${q.j.war.w}</b><small>승</small></div><span class="wl-sub">이번 분기 · 창설 이후 ${all.j.war.w}승</span>${warList('j')}`, `<div class="wl-big"><b class="mono">${q.m.war.w}</b><small>승</small></div><span class="wl-sub">이번 분기 · 창설 이후 ${all.m.war.w}승</span>${warList('m')}`, bar(q.j.war.w, q.m.war.w) + GK.filter((G) => fxOn(G, 'chal')).map((G) => `<em class="wl-chal">⚔️ ${N(G)} 도전장</em>`).join(''))}
      ${sec('q', '이번 분기 전적', '勢', rec(q.j), rec(q.m), bar(Math.round(wr(q.j) * 1000) / 10, Math.round(wr(q.m) * 1000) / 10, (v) => v + '%'))}
      ${sec('all', '창설 이후 전적', '史', rec(all.j), rec(all.m), bar(all.j.w, all.m.w, (v) => v + '승'))}
      ${sec('pw', '전력', '力', `<dl class="wl-dl"><div><dt>평균 MMR</dt><dd class="mono">${Math.round(avg('j', (s) => s.mmr)) || '—'}</dd></div><div><dt>통산 KDA</dt><dd class="mono">${kda(car.j).toFixed(2)}</dd></div><div><dt>통산 승률</dt><dd class="mono">${(wr(car.j) * 100).toFixed(1)}%</dd></div></dl>`, `<dl class="wl-dl"><div><dt>평균 MMR</dt><dd class="mono">${Math.round(avg('m', (s) => s.mmr)) || '—'}</dd></div><div><dt>통산 KDA</dt><dd class="mono">${kda(car.m).toFixed(2)}</dd></div><div><dt>통산 승률</dt><dd class="mono">${(wr(car.m) * 100).toFixed(1)}%</dd></div></dl>`, bar(Math.round(avg('j', (s) => s.mmr)), Math.round(avg('m', (s) => s.mmr))))}
      ${sec('rk', '문파 직위', '門', ranks('j'), ranks('m'), `<small class="mut">직위 = 내전 통산 판수</small>`)}
      ${sec('ch', '대표 챔피언', '兵', champs(car.j), champs(car.m), '<small class="mut">문도·교도 통산 많이 쓴 순</small>')}
      ${sec('ln', '강세 라인', '陣', (() => { const l = lane(car.j); return l ? `<div class="wl-big"><b>${LANE_ICON[l]} ${LANE_NAME[l]}</b></div><span class="wl-sub">승률 ${pct(car.j.lanes[l].w, car.j.lanes[l].g)}% · ${car.j.lanes[l].g}판</span>` : '<span class="wl-sub">기록 부족</span>'; })(), (() => { const l = lane(car.m); return l ? `<div class="wl-big"><b>${LANE_ICON[l]} ${LANE_NAME[l]}</b></div><span class="wl-sub">승률 ${pct(car.m.lanes[l].w, car.m.lanes[l].g)}% · ${car.m.lanes[l].g}판</span>` : '<span class="wl-sub">기록 부족</span>'; })(), '<small class="mut">통산 5판 이상 라인 중 승률 1위</small>')}
    </div>`;
  },
});

// ---------- 문파 상점 ----------
// 효과는 모두 화면 표시만 바꾼다(경기 기록·점수·팀 짜기에는 영향 없음)
export const SHOP = [
  { id: 'post', n: '전서구', p: 3000, e: '📜', img: 'letter', cat: 'say', d: '사이트 채팅에 우리 문파 이름으로 공지 한 줄을 띄워요.', ask: '채팅에 띄울 한 줄' },
  { id: 'feast', n: '연회', p: 6000, e: '🏮', img: 'lantern', cat: 'look', d: '24시간 동안 문파 화면 현판에 연회 장식(정파 매화 등불 · 마교 혈등)이 걸려요.', hours: 24 },
  { id: 'favor', n: '총애 하사', p: 10000, e: '🎖️', img: 'lotus', cat: 'look', d: '문도·교도 한 명에게 7일 동안 특별 칭호(맹주의 총애 · 천마의 총애)를 내려요.', pick: true, hours: 168 },
  { id: 'chal', n: '도전장', p: 15000, e: '⚔️', img: 'i-scroll', cat: 'war', d: '상대 문파에 정마대전 도전장을 보내요. 채팅 공지 + 24시간 동안 천하정세·상대 문파 화면에 도전장 표시.', hours: 24 },
  { id: 'banner', n: '포고문', p: 20000, e: '📯', img: 'b-red', cat: 'say', d: '24시간 동안 모든 사람의 홈 화면 맨 위에 우리 문파 포고문 한 줄이 걸려요.', ask: '포고문 내용', hours: 24 },
  { id: 'pill', n: '영약', p: 50000, e: '💊', img: 'jar', cat: 'grow', d: '문파 경지 게이지에 10승을 영구히 더해요(엠블럼 별이 빨리 늘어나요).' },
  // 2026-11-30 추가
  { id: 'bounty', n: '현상금', p: 8000, e: '💰', img: 'pouch', cat: 'war', d: `상대 문파원 한 명에게 48시간 현상금을 걸어요. 이름 옆에 💰 표시, 그동안 그 사람을 이기면 ${BOUNTY_WIN.toLocaleString()}냥 보너스(한 번).`, foe: true, hours: 48 },
  { id: 'title', n: '문파 칭호', p: 15000, e: '🏷️', img: 'b-pur', cat: 'look', d: '7일 동안 우리 문파원 모두의 이름 옆(문파·선수 화면, 채팅)에 칭호 한 줄을 달아요.', ask: '칭호 (10자까지)', max: 10, hours: 168 },
  { id: 'fort', n: '요새 건설', p: 20000, e: '🏯', img: 'house', cat: 'war', d: '영역전 지도의 우리 땅 하나에 요새를 세워요. 요새를 세운 땅은 정마대전에서 져도 상대가 빼앗지 못해요.', fort: true },
  { id: 'dojo', n: '수련장 확장', p: 30000, e: '⛩️', img: 'i-yy', cat: 'look', d: '문파 화면 현판이 한 단계 화려해져요(영구, 최대 3단계).', lv: 3 },
  // 2026-12-01 추가
  { id: 'supply', n: '군량 보급', p: 2000, e: '🌾', img: 'chest', cat: 'grow', d: `7일 동안 일반 내전에서 이기면 금고 수입 +${SUPPLY_PCT}%(한 사람당). 많이 뛸수록 이득이에요. 이미 보급 중이면 7일 연장.`, hours: 168 },
  { id: 'spy', n: '첩보', p: 3000, e: '🔮', img: 'i-orb', cat: 'war', d: '24시간 동안 우리 문파 화면 게시판 위에 상대 문파의 이번 주 퀘스트 진행도가 보여요.', hours: 24 },
];
const CATS = [['all', '전체'], ['say', '알리기'], ['look', '꾸미기·명예'], ['war', '대결·영역'], ['grow', '성장·금고']];
const sIco = (n) => `img/gshop/${n}.webp${window.NP_V ? '?v=' + window.NP_V : ''}`;
// 살 수 없는 까닭(없으면 '')
const why = (it, g) => it.id === 'dojo' && (+fxOf(g).dojo || 0) >= 3 ? '이미 최대(3단계)' : it.id === 'fort' && !fortable(g).length ? '요새를 세울 우리 땅이 없어요(본산·요새 제외)' : '';
const canBuy = (g) => isAdmin() || (!!leadOf(g) && leadOf(g) === meId());
const SH = { logs: [], un: null };
function shWatch() { if (SH.un) return; SH.un = S.store.watchRecent('gshop', 20, (docs) => { SH.logs = docs; if (S.page === 'gshop') refresh(); }, () => {}); }
addEventListener('hashchange', () => setTimeout(() => { if (S.page !== 'gshop' && SH.un) { SH.un(); SH.un = null; } }, 0));
page('gshop', {
  keyed: true, title: '문파 상점',
  render() {
    if (!assetsOk()) return wait('gshop');
    if (!guildOn()) return notYet();
    ensureArt(); shWatch();
    const T = treasury(), e = econ();
    const fxList = (g) => { const fx = []; if (fxOn(g, 'feast')) fx.push('🏮 연회'); if (fxOn(g, 'banner')) fx.push('📯 포고문'); if (fxOn(g, 'chal')) fx.push('⚔️ 도전장'); if (fxOn(g, 'favor')) fx.push(`🎖️ ${esc(S.st.P[fxOf(g).favor.id]?.name || '?')} 총애`); if (fxOn(g, 'supply')) fx.push(`🌾 군량 ~${left(fxOf(g).supply.exp)}`); if (fxOn(g, 'spy')) fx.push(`🔮 첩보 ~${left(fxOf(g).spy.exp)}`); if (pill(g)) fx.push(`💊 영약 ${pill(g)}`); return fx; };
    const vault = (g) => { const t = T[g], fx = fxList(g);
      return `<div class="wl-h gd-${g} gs-v"><span class="wl-gem">${gem(g)}</span><small>${N(g)} 금고</small><div class="wl-big"><b class="mono">${money(t.bal)}</b></div>
        <dl class="gs-dl"><div><dt>일반 내전 승리</dt><dd>+${money(t.win)}</dd></div><div><dt>일반 내전 패배</dt><dd>−${money(t.lose)}</dd></div><div><dt>정마대전</dt><dd>+${money(t.gwWin)} / −${money(t.gwLose)}</dd></div>${t.quest ? `<div><dt>문파 퀘스트</dt><dd>+${money(t.quest)}</dd></div>` : ''}${t.sup ? `<div><dt>군량 보급</dt><dd>+${money(t.sup)}</dd></div>` : ''}${t.lotto ? `<div><dt>복권 당첨</dt><dd>+${money(t.lotto)}</dd></div>` : ''}${t.xmas ? `<div><dt>크리스마스 선물</dt><dd>+${money(t.xmas)}</dd></div>` : ''}${t.bounty ? `<div><dt>현상금</dt><dd>+${money(t.bounty)}</dd></div>` : ''}<div><dt>상점 지출</dt><dd>−${money(t.spent)}</dd></div>${t.adj ? `<div><dt>관리자 조정</dt><dd>${t.adj > 0 ? '+' : '−'}${money(Math.abs(t.adj))}</dd></div>` : ''}</dl>
        <span class="wl-sub">${fx.length ? fx.join(' · ') : '진행 중인 효과 없음'}</span><span class="gs-who">${canBuy(g) ? '구매 가능' : `구매: 관리자 · ${GUILDS[g].lead}`}</span></div>`; };
    const chip = (g) => { const t = T[g], fx = fxList(g); return `<div class="gs-chip g-${g}">${gem(g)}<span><small>${N(g)} 금고${canBuy(g) ? ' · <em>구매 가능</em>' : ''}</small><b class="mono">${money(t.bal)}</b><i>이번 주 ${t.week >= 0 ? '+' : '−'}${money(Math.abs(t.week))}${fx.length ? ' · ' + fx.join(' ') : ''}</i></span></div>`; };
    const cat = SH.cat || 'all', list = SHOP.filter((it) => cat === 'all' || it.cat === cat);
    const state = (it, g) => it.id === 'dojo' && +fxOf(g).dojo ? `${Math.min(3, +fxOf(g).dojo)}/3` : it.hours && fxOn(g, it.id) ? '진행 중' : it.id === 'pill' && pill(g) ? `보유 ${pill(g)}` : '';
    const btn = (it, g) => { const no = !canBuy(g) ? `관리자 · ${GUILDS[g].lead}만 살 수 있어요` : why(it, g) || (T[g].bal >= it.p ? '' : '금고가 부족해요'), st = state(it, g);
      return `<button class="btn xs gs-b g-${g}" data-a="gsBuy" data-i="${it.id}" data-g="${g}" ${no ? `disabled title="${no}"` : `title="${N(g)} 금고로 구매"`}>${gem(g)}<span>${N(g)}</span>${st ? `<small>${st}</small>` : ''}</button>`; };
    return `<div class="wl gs">
      <section class="gs-hero" data-k="hero"><div class="gs-hbg" aria-hidden="true"></div><img class="gs-plate" src="${sIco('plate')}" alt="문파상점" width="300" height="74"><p>문파 금고(${CUR})로 효과를 사요 · 살 수 있는 사람: 관리자 · ${GUILDS.j.lead} · ${GUILDS.m.lead}</p><div class="gs-chips">${chip('j')}${chip('m')}</div></section>
      <section class="gs-shop" data-k="it"><div class="gs-cats" role="tablist">${CATS.map(([k, t]) => `<button class="${cat === k ? 'on' : ''}" data-a="gsCat" data-c="${k}" role="tab" aria-selected="${cat === k}">${t}<small>${k === 'all' ? SHOP.length : SHOP.filter((x) => x.cat === k).length}</small></button>`).join('')}</div>
        <div class="gs-list">${list.map((it) => `<div class="gs-r" data-i="${it.id}"><img class="gs-ic" src="${sIco(it.img)}" alt="" loading="lazy" decoding="async" width="52" height="52"><div class="gs-tx"><b>${it.n}<em class="mono">${money(it.p)}</em></b><p>${it.d}</p></div><div class="gs-bt">${GK.map((g) => btn(it, g)).join('')}</div></div>`).join('')}</div></section>
      ${lottoHTML(T)}
      <details class="gs-led" data-k="v"><summary><b>${ic('coin')}금고 장부 자세히</b><small>수입·지출 내역 · 버는 법</small></summary>
        <section class="wl-row">${vault('j')}<div class="wl-mid"><i class="wl-hj">庫</i><b>금고</b>${bar(T.j.bal, T.m.bal, (v) => money(v))}</div>${vault('m')}</section>
        <p class="hint gs-rule">${ic('coin')} 버는 법: 일반 내전에서 문도·교도가 이기면 한 사람당 <b>+${e.win}${CUR}</b>, 지면 <b>−${e.lose}${CUR}</b>. 정마대전(블루·레드가 각각 한 문파로만 구성된 경기)은 이긴 문파 <b>+${e.gwWin}${CUR}</b>, 진 문파 <b>−${e.gwLose}${CUR}</b>. 군량 보급 중에는 일반 내전 승리 수입이 <b>+${SUPPLY_PCT}%</b>. 소속이 3명 이상이 된 문파부터 쌓이고, 금고는 분기가 바뀌어도 그대로 이어져요. 기준은 관리자가 바꿀 수 있어요.</p></details>
      <section class="gp gs-log" data-k="lg"><div class="gp-h"><i class="gp-hj" aria-hidden="true">帳</i><b>구매 기록</b></div>${SH.logs.length ? `<ul class="gs-ul">${SH.logs.map((x) => `<li>${gem(x.g)}<b>${esc(SHOP.find((i) => i.id === x.item)?.n || x.item)}</b><span>${esc(x.note || '')}</span><small>${money(x.p)} · ${esc(x.by || '')} · ${fmtDay(dayKey(x.at)).slice(5)}</small></li>`).join('')}</ul>` : '<p class="gp-none"><span>아직 구매 기록이 없어요.</span></p>'}</section>
    </div>`;
  },
});
const left = (exp) => { const h = Math.max(0, Math.ceil((+exp - Date.now()) / 3600e3)); return h >= 24 ? `${Math.floor(h / 24)}일${h % 24 ? ` ${h % 24}시간` : ''}` : `${h}시간`; };
act('gsCat', (d) => { SH.cat = d.c; refresh(); });
act('gsBuy', async (d) => {
  const g = d.g, it = SHOP.find((x) => x.id === d.i); if (!it || !GUILDS[g]) return;
  if (!canBuy(g)) return toast(`관리자 · ${GUILDS[g].lead}만 살 수 있어요`);
  if (treasury()[g].bal < it.p) return toast('금고가 부족해요');
  let note = '', target = '';
  if (why(it, g)) return toast(why(it, g));
  if (it.ask) { note = await askText(`${it.e} ${it.n}`, it.max ? it.ask : `${it.ask} (60자까지)`, it.max || 60); if (!note) return; }
  if (it.fort) {
    const el = modal(`${mh('요새 건설 · 땅 고르기')}<p class="mut sm">요새를 세운 땅은 상대가 빼앗지 못해요.</p><div class="gs-pick">${fortable(g).map((i) => `<button class="btn" data-a="gsPick" data-id="${regionId(i)}">${regionName(i)}</button>`).join('')}</div>`);
    target = await new Promise((res) => { SH.pick = res; new MutationObserver((_, ob) => { if (!el.isConnected || !document.querySelector('.gs-pick')) { ob.disconnect(); res(''); } }).observe(document.getElementById('modal'), { childList: true }); });
    if (!target) return;
    note = regionName(regionIdx(target));
  }
  if (it.pick || it.foe) {
    const ids = live().filter((p) => p.guild === (it.foe ? other(g) : g));
    const el = modal(`${mh(`${it.n} · 받을 사람`)}<div class="gs-pick">${ids.map((p) => `<button class="btn" data-a="gsPick" data-id="${p.id}">${esc(p.name)}</button>`).join('')}</div>`);
    target = await new Promise((res) => { SH.pick = res; new MutationObserver((_, ob) => { if (!el.isConnected || !document.querySelector('.gs-pick')) { ob.disconnect(); res(''); } }).observe(document.getElementById('modal'), { childList: true }); });
    if (!target) return;
    note = S.store.data.players[target]?.name || '';
  }
  if (!confirm(`${N(g)} 금고 ${money(it.p)}로 '${it.n}'을(를) 살까요?${note ? `\n${note}` : ''}`)) return;
  if (!isAdmin() && !(await myPin(meId(), `${GUILDS[g].lead}만 문파 금고를 쓸 수 있어요.`))) return;
  const now = Date.now(), fx = {}; let bad = false;
  if (it.hours) fx[it.id] = it.id === 'favor' || it.id === 'bounty' ? { id: target, exp: now + it.hours * 3600e3 } : it.id === 'banner' || it.id === 'title' ? { t: note, exp: now + it.hours * 3600e3 } : it.id === 'supply' ? { exp: Math.max(now, fxOn(g, 'supply') ? +fxOf(g).supply.exp : 0) + it.hours * 3600e3 } : { exp: now + it.hours * 3600e3 };
  try {
    await S.store.tx('meta', 'guild', (r) => {
      if (!r) return null;
      const q = curQ(), sq = { ...(r.sq || {}) }; sq[q] = { ...(sq[q] || {}) }; sq[q][g] = (+sq[q][g] || 0) + it.p; // 이번 분기 지출(금고는 분기마다 새로 시작)
      const cur = { ...((r.fx || {})[g] || {}) };
      if (it.id === 'pill') cur.pill = (+cur.pill || 0) + 1; else if (it.id === 'dojo') { if ((+cur.dojo || 0) >= 3) { bad = true; return null; } cur.dojo = (+cur.dojo || 0) + 1; } else if (it.id === 'fort') { const f = (Array.isArray(cur.forts) ? cur.forts : []).filter((x) => x && typeof x === 'object'); if (f.some((x) => x.r === target)) { bad = true; return null; } cur.forts = [...f, { r: target, at: now }]; } else Object.assign(cur, fx);
      const sup = it.id === 'supply' ? [...(Array.isArray(r.sup) ? r.sup : []), { g, at: now, exp: fx.supply.exp }].slice(-60) : r.sup; // 군량 보급 기록(금고 보너스 계산용: 기간이 겹치면 한 번만 셈)
      const bh = it.id === 'bounty' ? [...(Array.isArray(r.bh) ? r.bh : []), { g, id: target, at: now, exp: fx.bounty.exp }].slice(-60) : r.bh; // 현상금 기록(보너스 계산용)
      return { ...r, sq, fx: { ...(r.fx || {}), [g]: cur }, ...(bh ? { bh } : {}), ...(sup ? { sup } : {}) };
    });
    if (bad) return toast('이미 반영돼 있어요');
    const by = isAdmin() ? '관리자' : S.store.data.players[meId()]?.name || '';
    await S.store.put('gshop', uid(), { at: now, g, item: it.id, p: it.p, by, note, deleted: false });
    if (it.id === 'post') sysChat(`📜 [${N(g)} 전서구] ${note}`);
    if (it.id === 'chal') sysChat(`⚔️ ${N(g)}이(가) ${N(other(g))}에 정마대전 도전장을 보냈습니다!`);
    if (it.id === 'banner') sysChat(`📯 ${N(g)} 포고문: ${note}`);
    if (it.id === 'favor') sysChat(`🎖️ ${note}님이 ${FAVOR[g]}을(를) 받았어요`);
    if (it.id === 'bounty') sysChat(`💰 ${N(g)}이(가) ${note}님에게 현상금을 걸었습니다! 48시간 안에 이기면 ${BOUNTY_WIN.toLocaleString()}냥`);
    if (it.id === 'title') sysChat(`🏷️ ${N(g)} ${GUILDS[g].mem} 모두에게 칭호 「${note}」 (7일)`);
    if (it.id === 'fort') sysChat(`🏯 ${N(g)}이(가) 영역전 지도 ${note}에 요새를 세웠습니다(빼앗기지 않음)`);
    if (it.id === 'supply') sysChat(`🌾 ${N(g)}이(가) 군량을 보급했습니다! 7일 동안 일반 내전 승리 수입 +${SUPPLY_PCT}%`);
    if (it.id === 'spy') sysChat(`🔮 ${N(g)}이(가) 첩자를 보냈습니다… (24시간)`);
    if (it.id === 'dojo') sysChat(`⛩️ ${N(g)} 수련장이 ${Math.min(3, (+fxOf(g).dojo || 0))}단계로 확장되었습니다`);
    toast(`'${it.n}'을(를) 샀어요`);
  } catch (e) { toast('실패: ' + (e.code || e.message)); }
});
// 한 줄 입력 창(전서구·포고문): 브라우저 기본 입력창 대신 사이트 창
function askText(title, ph, max = 60) {
  return new Promise((res) => {
    const el = modal(`${mh(esc(title))}<form class="col" id="gsask"><input class="inp" id="gsask-t" maxlength="${max}" autocomplete="off" placeholder="${esc(ph)}" aria-label="${esc(ph)}"><button class="btn pri">다음</button></form>`);
    el.querySelector('#gsask-t').focus();
    let done = false; const fin = (v) => { if (!done) { done = true; res(v); } };
    new MutationObserver((_, ob) => { if (!document.getElementById('gsask')) { ob.disconnect(); fin(''); } }).observe(document.getElementById('modal'), { childList: true });
    el.querySelector('#gsask').addEventListener('submit', (e) => { e.preventDefault(); const v = el.querySelector('#gsask-t').value.trim().slice(0, max); if (!v) return toast('내용을 써 주세요'); fin(v); closeModal(); });
  });
}
act('gsPick', (d) => { const f = SH.pick; SH.pick = null; closeModal(); f?.(d.id); });

// 관리 > 길드: 금고 기준·조정
export function econAdminHTML() {
  if (!guildOn()) return '';
  const e = econ(), gm = guildMeta();
  return archiveHTML() + `<div class="panel gadm"><div class="ph"><b>${ic('coin')}문파 금고 기준</b><small class="mut">단위 ${CUR} · 금고는 계속 이어짐 · 기준을 바꾸면 지난 기록도 새 기준으로 다시 계산</small></div>
    <div class="ga-econ">${[['win', '일반 내전 승리(1인당 +)'], ['lose', '일반 내전 패배(1인당 −)'], ['gwWin', '정마대전 승리(문파 +)'], ['gwLose', '정마대전 패배(문파 −)']].map(([k, n]) => `<label class="fld"><span>${n}</span><input class="inp mono" id="ge-${k}" type="number" min="0" step="1" value="${e[k]}"></label>`).join('')}</div>
    <div class="row wrapr"><button class="btn xs" data-a="geSave">기준 저장</button></div>
    <div class="ga-econ">${GK.map((g) => `<label class="fld"><span>${N(g)} 이번 분기 관리자 조정(지금 ${(+gm.aq?.[curQ()]?.[g] || 0) >= 0 ? '+' : ''}${+gm.aq?.[curQ()]?.[g] || 0}${CUR})</span><input class="inp mono" id="ga-adj-${g}" type="number" step="10" placeholder="예: 500 또는 -200"></label>`).join('')}</div>
    <div class="row wrapr"><button class="btn xs" data-a="geAdj">조정 더하기</button></div></div>`;
}
act('geSave', () => needAdmin(async () => { const v = {}; for (const k of ['win', 'lose', 'gwWin', 'gwLose']) v[k] = Math.max(0, Math.round(+document.getElementById('ge-' + k).value || 0)); await S.store.patch('meta', 'guild', { econ: v }); toast('금고 기준을 저장했어요'); }));
act('geAdj', () => needAdmin(async () => {
  const add = Object.fromEntries(GK.map((g) => [g, Math.round(+document.getElementById('ga-adj-' + g).value || 0)]));
  if (!add.j && !add.m) return toast('조정할 금액을 넣어 주세요');
  const q = curQ();
  await S.store.tx('meta', 'guild', (r) => (r ? { ...r, aq: { ...(r.aq || {}), [q]: Object.fromEntries(GK.map((g) => [g, (+r.aq?.[q]?.[g] || 0) + add[g]])) } } : null));
  toast('금고를 조정했어요');
}));

// 관리 > 문파: 분기 결과 보관(창설 이후 모든 분기, 최근 분기부터). 저장하지 않고 경기 기록에서 계산 → 경기를 고치면 결과도 따라 바뀜
function archiveHTML() {
  const L = ledger(), qs = Object.keys(L).sort().reverse(), now = curQ();
  const row = (x) => { const w = x.war.j === x.war.m ? (x.j.w / Math.max(1, x.j.g) === x.m.w / Math.max(1, x.m.g) ? '' : x.j.w / Math.max(1, x.j.g) > x.m.w / Math.max(1, x.m.g) ? 'j' : 'm') : x.war.j > x.war.m ? 'j' : 'm';
    return `<tr class="${x.q === now ? 'now' : ''}"><td class="l"><b>${qName(x.q)}</b>${x.q === now ? ' <em class="tag">진행 중</em>' : ''}</td><td>${w ? `${gem(w)}${N(w)}` : '무승부'}</td><td class="mono">${x.gw.j} : ${x.gw.m}</td>${GK.map((g) => `<td class="mono">${x[g].w}승 ${x[g].g - x[g].w}패</td><td class="mono">${money(x[g].earn)} / −${money(x[g].spent)}${x[g].adj ? ` / ${x[g].adj > 0 ? '+' : '−'}${money(Math.abs(x[g].adj))}` : ''}<br><b>${money(x[g].bal)}</b></td>`).join('')}</tr>`; };
  return `<div class="panel gadm"><div class="ph"><b>${ic('scroll')}분기 결과 보관</b><small class="mut">분기 승자 = 정마대전 승수(같으면 문파 승률) · 금고 칸은 그 분기 수입 / 지출 / 조정과 그 분기 몫(금고 잔액은 분기와 상관없이 계속 이어짐)</small></div>
    <div class="tw"><table class="tbl ga-arc"><thead><tr><th class="l">분기</th><th>승자</th><th>정마대전</th><th>정파 전적</th><th>정파 금고 (수입 / 지출 → 남음)</th><th>마교 전적</th><th>마교 금고 (수입 / 지출 → 남음)</th></tr></thead>
    <tbody>${qs.map((q) => row(L[q])).join('') || '<tr><td colspan="7" class="empty">아직 기록이 없어요</td></tr>'}</tbody></table></div></div>`;
}

// ---------- 천운 복권(로또, 2026-11-30): 문파 금고 1,000냥으로 한 장. 당첨금도 문파 금고로 ----------
// 사는 사람 = 관리자·문파 대장(상점과 같음), 문파마다 하루(새벽 6시 기준) 10장까지. 확률은 화면에 공개
// 저장: 지출 sq[분기][문파] += 1,000 · 당첨금 lw[분기][문파] += 상금 · 오늘 산 장수 lt = { d: 날짜, j, m } (모두 meta/guild 한 문서, 한 번에)
// 추첨 기록은 glotto(최근 12장만 실시간으로 봄). 난수는 브라우저 암호 난수(crypto)
export const LOTTO = { price: 1000, daily: 10, ranks: [[1, '1등', 100000, 1], [2, '2등', 30000, 4], [3, '3등', 10000, 25], [4, '4등', 1000, 70], [5, '5등', 100, 390], [0, '꽝', 0, 510]] }; // [등수, 이름, 상금, 1000장 중 몇 장]
const LT = { logs: [], un: null, busy: false };
function ltWatch() { if (LT.un) return; LT.un = S.store.watchRecent('glotto', 12, (docs) => { LT.logs = docs; if (S.page === 'gshop') refresh(); }, () => {}); }
addEventListener('hashchange', () => setTimeout(() => { if (S.page !== 'gshop' && LT.un) { LT.un(); LT.un = null; } }, 0));
const ltToday = (g) => { const lt = guildMeta()?.lt; return lt?.d === dayKey(Date.now()) ? +lt[g] || 0 : 0; };
function draw() { const a = new Uint32Array(1), lim = 4294967296 - (4294967296 % 1000); let v; do { crypto.getRandomValues(a); v = a[0]; } while (v >= lim); v %= 1000; let acc = 0; for (const r of LOTTO.ranks) { acc += r[3]; if (v < acc) return r; } return LOTTO.ranks[LOTTO.ranks.length - 1]; }
function lottoHTML(T) {
  ltWatch();
  const btn = (g) => { const n = ltToday(g), no = !canBuy(g) ? `관리자 · ${GUILDS[g].lead}만 살 수 있어요` : n >= LOTTO.daily ? '오늘은 다 샀어요(내일 새벽 6시에 다시)' : T[g].bal < LOTTO.price ? '금고가 부족해요' : '';
    return `<button class="btn gs-b lt-b g-${g}" data-a="ltBuy" data-g="${g}" ${no ? `disabled title="${no}"` : `title="${N(g)} 금고 ${money(LOTTO.price)}로 한 장"`}>${gem(g)}${N(g)} 한 장 <small class="mono">${n}/${LOTTO.daily}</small></button>`; };
  return `<section class="gp lt" data-k="lt"><div class="gp-h"><i class="gp-hj" aria-hidden="true">運</i><b>천운 복권</b><small class="gp-s">한 장 ${money(LOTTO.price)} · 문파마다 하루 ${LOTTO.daily}장 · 당첨금은 문파 금고로</small></div>
    <div class="lt-in"><table class="lt-odds"><thead><tr><th>등수</th><th>당첨금</th><th>확률</th></tr></thead><tbody>${LOTTO.ranks.map(([k, n, p, c]) => `<tr class="r${k}"><td><b>${n}</b></td><td class="mono">${p ? money(p) : '—'}</td><td class="mono">${(c / 10).toLocaleString(undefined, { maximumFractionDigits: 1 })}%</td></tr>`).join('')}</tbody></table>
    <div class="lt-side"><div class="row lt-btns">${GK.map(btn).join('')}</div><p class="hint">한 장 기대 당첨금은 ${LOTTO.ranks.reduce((a, r) => a + (r[2] * r[3]) / 1000, 0).toLocaleString()}냥이에요(금고를 불리는 수단이 아니라 운 시험). 1~3등은 채팅에 알려요.</p>
      <ul class="lt-log">${LT.logs.length ? LT.logs.map((x) => `<li class="r${x.rank}">${gem(x.g)}<b>${x.rank ? `${x.rank}등` : '꽝'}</b><span class="mono">${x.prize ? '+' + money(x.prize) : ''}</span><small>${esc(x.by || '')} · ${fmtDay(dayKey(x.at)).slice(5)}</small></li>`).join('') : '<li class="mut">아직 추첨 기록이 없어요</li>'}</ul></div></div></section>`;
}
act('ltBuy', async (d) => {
  const g = d.g; if (!GUILDS[g] || LT.busy) return;
  if (!canBuy(g)) return toast(`관리자 · ${GUILDS[g].lead}만 살 수 있어요`);
  if (ltToday(g) >= LOTTO.daily) return toast('오늘은 다 샀어요');
  if (treasury()[g].bal < LOTTO.price) return toast('금고가 부족해요');
  if (!confirm(`${N(g)} 금고 ${money(LOTTO.price)}로 천운 복권 한 장을 살까요?\n(오늘 ${ltToday(g) + 1}/${LOTTO.daily}장째)`)) return;
  if (!isAdmin() && !(await myPin(meId(), `${GUILDS[g].lead}만 문파 금고를 쓸 수 있어요.`))) return;
  LT.busy = true;
  const r = draw(), [rank, name, prize] = r, day = dayKey(Date.now()); let over = false;
  try {
    await S.store.tx('meta', 'guild', (x) => {
      if (!x) return null;
      const lt = x.lt?.d === day ? { ...x.lt } : { d: day, j: 0, m: 0 };
      if ((+lt[g] || 0) >= LOTTO.daily) { over = true; return null; }
      lt[g] = (+lt[g] || 0) + 1;
      const q = curQ(), sq = { ...(x.sq || {}) }; sq[q] = { ...(sq[q] || {}) }; sq[q][g] = (+sq[q][g] || 0) + LOTTO.price;
      const lw = { ...(x.lw || {}) }; if (prize) { lw[q] = { ...(lw[q] || {}) }; lw[q][g] = (+lw[q][g] || 0) + prize; }
      return { ...x, lt, sq, lw };
    });
    if (over) { LT.busy = false; return toast('오늘은 다 샀어요'); }
    const by = isAdmin() ? '관리자' : S.store.data.players[meId()]?.name || '';
    await S.store.put('glotto', uid(), { at: Date.now(), g, rank, prize, by, deleted: false });
    if (rank && rank <= 3) sysChat(`🎫 ${N(g)} 천운 복권 ${name} 당첨! +${money(prize)}`);
    modal(`<div class="lt-res r${rank}"><small>${N(g)} · 천운 복권</small><div class="lt-tk"><i></i><b>${rank ? name : '꽝'}</b></div><p>${prize ? `<b class="mono">+${money(prize)}</b> 문파 금고로` : '다음 기회에…'}</p><button class="btn pri" data-a="close">확인</button></div>`, 'lt-sheet');
  } catch (e) { toast('실패: ' + (e.code || e.message)); }
  LT.busy = false;
});

// 크리스마스 이벤트 '천운 복권 5장'(js/xevent.js): 개인이 한 장씩 무료로 긁는다. 금고 지출·하루 10장 제한에 들어가지 않고 당첨금만 내 문파 금고(lw)로
export async function xmasLotto(g, by) {
  if (!GUILDS[g]) throw new Error('문파가 없어요');
  const r = draw(), [rank, name, prize] = r;
  if (prize) await S.store.tx('meta', 'guild', (x) => { if (!x) return null; const q = curQ(), lw = { ...(x.lw || {}) }; lw[q] = { ...(lw[q] || {}) }; lw[q][g] = (+lw[q][g] || 0) + prize; return { ...x, lw }; });
  await S.store.put('glotto', uid(), { at: Date.now(), g, rank, prize, by: by + ' 🎄', deleted: false });
  if (rank && rank <= 3) sysChat(`🎄 ${by}님의 크리스마스 천운 복권 ${name} 당첨! ${N(g)} 금고 +${money(prize)}`);
  return { rank, name, prize };
}

// ---------- 영역전(#/gterr): 정파·마교가 함께 쓰는 무림 지도(js/gmap.js). 정마대전에서 이긴 문파가 땅을 하나씩 넓히고, 중립 땅이 없으면 상대 땅을 빼앗는다 ----------
let TR = { st: null, gm: null, pv: null, v: null };
export function terr() {
  const gm = guildMeta();
  if (TR.st === S.st && TR.gm === gm && TR.pv === S.pv && TR.v) return TR.v;
  const sim = simulate([...gData('all').wars].reverse());
  return (TR = { st: S.st, gm, pv: S.pv, v: sim }).v;
}
// 요새를 세울 수 있는 우리 땅(본산·이미 요새인 곳 빼고)
const fortable = (g) => { const T = terr(), have = fortsOf(g).map((f) => f.r); return T.owner.map((o, i) => (o === g && regionId(i) !== CAPS[g] && !have.includes(regionId(i)) ? i : -1)).filter((i) => i >= 0); };
const kindTxt = (e) => (e.kind === 'hold' ? '더 넓힐 땅이 없음' : e.kind === 'seize' ? `${regionName(e.r)} 탈취(${N(e.from)}에게서)` : `${regionName(e.r)} 점령`);
page('gterr', {
  keyed: true, title: '영역전',
  after(entering) { const w = document.querySelector('.gm-wrap'); if (entering && w && w.scrollWidth > w.clientWidth) w.scrollLeft = (w.scrollWidth - w.clientWidth) / 2; }, // 휴대폰: 지도 가운데부터
  render() {
    if (!assetsOk()) return wait('gterr');
    if (!guildOn()) return notYet();
    ensureArt();
    const T = terr(), lastEv = [...T.ev].reverse().find((e) => e.r >= 0), fortsBy = Object.fromEntries(GK.map((g) => [g, fortsOf(g).map((f) => f.r)]));
    const side = (g) => `<div class="wl-h gd-${g} tr-s"><span class="wl-gem">${gem(g)}</span><small>${N(g)} 영역</small><div class="wl-big"><b class="mono">${T.count[g]}</b><small>곳</small></div><span class="wl-sub">본산 ${regionName(regionIdx(CAPS[g]))} · 요새 ${fortsBy[g].filter((r) => T.owner[regionIdx(r)] === g).length}곳</span></div>`;
    return `<div class="wl tr">
      <div class="h2row" data-k="h"><h1>${ic('gterr')}영역전</h1><span class="tag">무림 지도</span><span class="grow"></span><small class="mut">정마대전에서 이긴 문파가 땅을 하나씩 넓혀요 · 중립 ${T.count.n}곳</small></div>
      <section class="wl-row" data-k="sum">${side('j')}<div class="wl-mid"><i class="wl-hj">域</i><b>천하 판도</b>${bar(T.count.j, T.count.m, (v) => v + '곳')}</div>${side('m')}</section>
      <section class="gp tr-box" data-k="map"><div class="gm-wrap">${mapSVG(T, { fortsBy, last: lastEv ? lastEv.r : -1, small: innerWidth <= 860 })}</div>
        <p class="gm-legend"><span class="o-j">정파</span><span class="o-m">마교</span><span class="o-n">중립</span><span class="gm-lg-f">요새(빼앗기지 않음)</span><span class="gm-swipe">↔ 지도를 옆으로 밀어 보세요</span><small>처음엔 정파 서쪽 3곳·마교 동쪽 3곳. 이기면 맞닿은 중립 땅 하나 → 중립이 없으면 상대의 맞닿은 땅 하나를 빼앗아요. 본산과 요새는 빼앗기지 않아요.</small></p></section>
      <section class="gp" data-k="log"><div class="gp-h"><i class="gp-hj" aria-hidden="true">史</i><b>전황 기록</b><small class="gp-s">정마대전 ${T.ev.length}회 · 최근 순 · 요새는 상점에서</small></div>${T.ev.length ? `<ul class="tr-log">${[...T.ev].reverse().slice(0, 24).map((e) => `<li class="${e.kind}">${gem(e.g)}<b>#${e.n}</b><span>${N(e.g)} ${kindTxt(e)}</span><small>${fmtDay(dayKey(e.at)).slice(5)}</small></li>`).join('')}</ul>` : '<p class="gp-none"><span>아직 정마대전이 없어요. 정마대전(블루·레드가 각각 한 문파로만 구성된 경기)이 열릴 때마다 이긴 문파의 영역이 넓어져요.</span></p>'}</section>
    </div>`;
  },
});
