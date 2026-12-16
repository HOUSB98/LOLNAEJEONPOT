// 선수 카드(홀로 카드) / 솔랭 분석 (케미 화면은 2026-11-30 없앰)
import { S, page, act, esc, pname, go, refresh, fmtDT, wrClass, wrBar, dots, streak, titleChips, champIcon, splashUrl, tileUrl, artUrl, sigChamp, baseChamp, skinList, skinBad, pickChamp, needAdmin, isAdmin, modal, closeModal, mh, toast, ic, logo, countUp, burst, LANES, LANE_NAME, LANE_ICON, LANE_COLOR, pct } from './core.js';
import { chem, playerLine, SC_MAX, sk } from './stats.js';
import { cardChamp, canPickChamp, gname, szStats, loginId } from './core.js';
import { szList, szCur, szShort, szName } from './stats.js';
// 크리스마스 이벤트 아이템 '카드 크리스마스 테두리'(players.xmf = 끝나는 시각)
const xmf = (s) => (+s.p?.xmf > Date.now() ? ' xmf' : '');
import { gcBadge } from './gacha.js';

const PV = { view: 'card', dl: 'all', gr: 'mmr' };
const LANE_EN = { top: 'TOP LANE', jg: 'JUNGLE', mid: 'MID LANE', adc: 'BOT CARRY', sup: 'SUPPORT' };
const opgg = (rid) => (rid && rid.includes('#') ? `https://op.gg/ko/lol/summoners/kr/${encodeURIComponent(rid.replace('#', '-'))}` : '');
const rarity = (s, n) => { const r = s.ovrRank / n; return r <= 0.12 ? ['★★★', 'LEGEND', 'legend'] : r <= 0.4 ? ['★★', 'RARE', 'rare'] : ['★', 'COMMON', 'common']; };
const MOVE = { top: '탑 솔로킬', jg: '정글 장악', mid: '미드 로밍', adc: '원딜 캐리', sup: '서폿 이니시' };

function listView() {
  const st = S.st, n = st.list.length;
  const seg = `<div class="seg">${[['card', '카드'], ['solo', '솔랭 분석']].map(([k, t]) => `<button class="${PV.view === k ? 'on' : ''}" data-a="pvView" data-v="${k}">${t}</button>`).join('')}<a href="#/players/vs" class="seg-a">${ic('scale')}비교</a></div>`;
  if (!n) return `<h1>${ic('players')}선수 카드</h1><div class="panel empty">등록된 선수가 없습니다.<br><a class="btn pri" href="#/admin/players">관리에서 선수 추가 / 시트 데이터 가져오기</a></div>`;
  if (PV.view === 'solo') {
    return `<div class="h2row"><h1>${ic('target')}솔랭 분석</h1><span class="grow"></span>${seg}</div>
    <p class="hint">솔랭 티어는 내전 MMR 초기값으로 쓰입니다. 내용은 관리 &gt; 선수 상세 수정에서 고칠 수 있습니다.</p>
    <div class="solo">${st.list.map((s) => { const p = s.p, o = p.solo || {}; return `<div class="panel"><div class="ph"><a href="#/players/${s.id}"><b>${esc(s.name)}</b></a><span class="tag gold">${esc(p.soloTier || '티어 정보 없음')}</span>${o.pos ? `<span class="tag">${esc(o.pos)}</span>` : ''}<span class="grow"></span>${opgg(p.riotId) ? `<a class="btn xs" href="${opgg(p.riotId)}" target="_blank" rel="noopener">op.gg</a>` : ''}</div>
      ${p.riotId ? `<div class="mut sm">${esc(p.riotId)} · 전적 ${esc(o.record || '-')} · 최고 ${esc(o.peak || '-')}</div>` : ''}
      ${o.most ? `<div class="sm">모스트 3 · ${esc(o.most)}</div>` : ''}${o.comment ? `<p>${esc(o.comment)}</p>` : '<p class="mut">솔랭 분석 정보가 없습니다.</p>'}</div>`; }).join('')}</div>`;
  }
  // 주라인별로 묶고, 묶음 안에서는 오버롤 높은 순
  const card = (s, i) => { const r = rarity(s, n); return `<a class="pcard ${r[2]} ${skinTier(s)}${xmf(s)}" href="#/players/${s.id}" style="--tc:${LANE_COLOR[s.mainLane]};--img:url('${tileUrl(cardChamp(s))}');--d:${Math.min(i, 16)}">${xmf(s) ? '<i class="pc-snow" aria-hidden="true"></i>' : ''}
    <div class="pc-art"></div><i class="pc-no mono">${i + 1}</i>
    <div class="pc-top"><span class="pc-type">${LANE_ICON[s.mainLane]}</span><b>${gname(s.id, s.name)}</b><span class="pc-ovr mono"><small>OVR</small>${s.ovr}</span></div>
    <div class="pc-bot"><span class="mono">${s.g ? `${s.rg ? s.wr + '%' : '—'} · ${s.g}판` : '출전 없음'}</span><span class="pc-rar">${r[0]}</span></div>
    <div class="pc-title">${s.titles[0] ? `${s.titles[0].e} ${s.titles[0].n}` : '&nbsp;'}</div></a>`; };
  let k = 0;
  return `<div class="h2row"><h1>${ic('players')}선수 카드</h1><span class="tag">${n}명</span><span class="mut sm">주라인별 · 오버롤 순</span><span class="grow"></span>${seg}</div>
  ${LANES.map((l) => { const g = st.byOvr.filter((s) => s.mainLane === l); if (!g.length) return ''; const base = k; k += g.length;
    return `<section class="lgroup" style="--tc:${LANE_COLOR[l]}"><header><span class="lg-ic">${LANE_ICON[l]}</span><div class="lg-t"><small>${LANE_EN[l]}</small><h2>${LANE_NAME[l]}</h2></div><i class="lg-line"></i><span class="lg-best"><small>BEST</small><b>${esc(g[0].name)}</b><em class="mono">${g[0].ovr}</em></span><span class="lg-n mono">${g.length}<small>명</small></span></header>
      <div class="pgrid">${g.map((s, i) => card(s, i).replace(/--d:\d+/, `--d:${Math.min(base + i, 16)}`)).join('')}</div></section>`; }).join('')}`;
}

// 가챠 스킨 등급(전설 이상)을 적용하면 카드 테두리가 그 등급 색으로 빛난다
const skinTier = (s) => { const k = s.p?.skin; return k && k.champ === s.p.champ && +k.num && ['legendary', 'ultimate', 'mythic', 'transcendent'].includes(k.tier) ? 'gt gt-' + k.tier : ''; };
function holo(s, n) {
  const p = s.p, r = rarity(s, n), sc = LANES.map((l) => [l, +p.scores?.[l] || 0]).sort((a, b) => b[1] - a[1]);
  const weak = sc[4][0], sig = cardChamp(s), line = playerLine(s, S.st).split('. ')[0].replace(/\.$/, '') + '.';
  const move = ([l, v]) => `<div class="hc-move"><span class="en">${LANE_ICON[l].repeat(v >= sk(15) ? 3 : v >= sk(9) ? 2 : 1)}</span><div><b>${MOVE[l]}</b><small>${LANE_NAME[l]} 승률 ${s.lanes[l].g ? `${pct(s.lanes[l].w, s.lanes[l].g)}% (${s.lanes[l].g}판)` : '기록 없음'}</small></div><em class="mono">${Math.round(v * 10)}</em></div>`;
  return `<div class="holo-wrap ${r[2]} ${skinTier(s)}${xmf(s)}" style="--tc:${LANE_COLOR[s.mainLane]}">
    <div class="holo-tilt"><div class="holo ${r[2]}">
    <div class="hc-in">
      <div class="hc-head"><span class="hc-stage">${r[1]}</span><b>${gname(s.id, s.name)}</b><span class="hc-hp mono"><small>OVR</small>${s.ovr}</span><span class="hc-type">${LANE_ICON[s.mainLane]}</span></div>
      <div class="hc-art" style="--img:url('${artUrl(sig)}')">${sig ? `<span>SIGNATURE · ${esc(sig)}</span>` : `<i>${LANE_ICON[s.mainLane]}</i>`}</div>
      <div class="hc-strip">No.${String(s.ovrRank).padStart(3, '0')} · ${LANE_NAME[s.mainLane]} 타입 · ${s.g ? `${s.g}전 ${s.w}승 ${s.g - s.w}패` : '미데뷔'} · MMR ${Math.round(s.mmr)}</div>
      ${move(sc[0])}${move(sc[1])}
      <div class="hc-foot"><div><small>약점</small>${LANE_ICON[weak]}<b class="mono">${sc[4][1]}</b></div><div><small>폼</small><b>${{ '⬆️': '최상', '↗️': '좋음', '➡️': '보통', '↘️': '주춤', '⬇️': '부진', '➖': '—' }[s.cond]}</b></div><div><small>통산 승률</small><b class="mono">${s.g ? s.wr + '%' : '—'}</b></div></div>
      <p class="hc-flavor">${esc(line)}</p>
      <div class="hc-bottom"><span>${r[0]}</span><span>NAEJEONPOT · ${new Date().getFullYear()}</span><span class="mono">${String(s.ovrRank).padStart(3, '0')}/${String(n).padStart(3, '0')}</span></div>
    </div><div class="hc-shine"></div><div class="hc-glare"></div><div class="hc-sweep"></div>
  </div><div class="holo-back ${r[2]}">${logo(false, 120)}<b>NAEJEON<i>POT</i></b></div></div>
  <div class="gdeck" aria-hidden="true"><i class="gd-halo"></i><i class="gd-beam"></i><i class="gd-core"></i>${Array.from({ length: 14 }, (_, i) => `<u style="--i:${i}"></u>`).join('')}
    <div class="gd-con"><span class="jc l"><i class="stick"></i><i class="dpad"></i></span><span class="scr"><i class="scr-card"></i><i class="scr-scan"></i></span><span class="jc r"><i class="btns"></i><i class="stick"></i></span></div>
    <i class="gd-ring r1"></i><i class="gd-ring r2"></i><i class="gd-shadow"></i></div>
  ${canPickChamp(s) ? `<button class="btn gold deco-btn" data-a="decoOpen" data-id="${s.id}" title="가챠에서 뽑은 챔피언·스킨으로 꾸미기 (본인 PIN)">${ic('star')}카드 꾸미기</button>` : ''}
  ${gcBadge(s.id)}
  <small class="mut">카드 위에서 마우스를 움직여 보세요 · <button class="lnk" data-a="pcReplay">다시 소환</button> · <button class="lnk" data-a="cardEdit" data-id="${s.id}" title="관리자 PIN 필요">카드 수정(관리자)</button></small></div>`;
}

// 리플레이로 쌓인 상세 지표. 여러 라인을 도는 선수가 불리하지 않도록 "맞라인 대비"와 "라인 평균=100 지수"를 함께 보여 준다
function detailPanel(s) {
  if (!s.dx) return `<div class="panel"><div class="ph"><b>리플레이 상세 지표</b><span class="tag">리플레이 0판</span></div><p class="mut sm">경기 기록에서 리플레이를 넣은 경기가 생기면 분당 CS·피해량·시야와 라인 보정 지수가 라인별로 표시됩니다.</p></div>`;
  const tabs = LANES.filter((l) => s.dxl[l]), cur = PV.dl !== 'all' && s.dxl[PV.dl] ? PV.dl : 'all', x = cur === 'all' ? s.dx : s.dxl[cur];
  const n = (v, d = 0) => (+v || 0).toLocaleString('ko-KR', { maximumFractionDigits: d, minimumFractionDigits: d });
  const sign = (v, d = 0) => (v === null ? '—' : `<span class="${v >= 0 ? 'good' : 'bad'}">${v >= 0 ? '+' : '−'}${n(Math.abs(v), d)}</span>`);
  const cell = (label, val, sub, hot) => `<div class="dcell ${hot ? 'hot' : ''}"><small>${label}</small><b class="mono">${val}</b><span>${sub || ''}</span></div>`;
  const gauge = (label, v) => `<div class="ixrow"><span>${label}</span><div class="ixbar"><i class="${v >= 100 ? 'up' : 'dn'}" style="${v >= 100 ? `left:50%;width:${Math.min(50, (v - 100) / 2)}%` : `right:50%;width:${Math.min(50, (100 - v) / 2)}%`}"></i><u></u></div><b class="mono ${v >= 105 ? 'good' : v <= 95 ? 'bad' : ''}">${v}</b></div>`;
  const e = x.x, per = (k, d = 0) => n(e[k] / x.xg, d), dsum = e ? e.pd + e.md + e.td : 0, share = (v) => (dsum ? Math.round((v / dsum) * 100) : 0);
  const ext = e ? `<div class="ph"><b>세부 지표</b><small class="mut">판당 평균 · 리플레이 ${x.xg}판 기준</small></div>
    ${dsum ? `<div class="dmix"><span>피해 구성</span><div class="dmixbar"><i class="pd" style="width:${share(e.pd)}%"></i><i class="md" style="width:${share(e.md)}%"></i><i class="td" style="width:${share(e.td)}%"></i></div><small><b class="pd">물리 ${share(e.pd)}%</b><b class="md">마법 ${share(e.md)}%</b><b class="td">고정 ${share(e.td)}%</b></small></div>` : ''}
    <div class="dgrid six">
      ${cell('오브젝트 피해', per('obj'), `분당 ${n(e.obj / Math.max(1, x.xmin))}`)}${cell('포탑 피해', per('tur'), `포탑 파괴 ${per('tw', 1)}개`)}
      ${cell('치유량', per('heal'), `아군 치유 ${per('healT')}`)}${cell('아군 보호막', per('shT'), '보호막으로 막아 준 피해')}
      ${cell('피해 경감', per('mit'), `받은 피해 ${n(x.taken)}`)}${cell('CC 시간', per('cc', 1) + '초', '상대를 묶어 둔 시간')}
      ${cell('와드 제거', per('wk', 1), `설치 ${n(x.wards, 1)}개`)}${cell('제어 와드', per('cw', 1), '구매 수')}
      ${cell('정글 CS 비중', (e.mk + e.jk ? Math.round((e.jk / (e.mk + e.jk)) * 100) : 0) + '%', `미니언 ${per('mk')} · 정글 ${per('jk')}`)}${cell('사망 시간', per('dead') + '초', '회색 화면으로 보낸 시간')}
      ${cell('멀티킬', `${e.dk}<small> 더블</small>`, `트리플 ${e.tk} · 쿼드라 ${e.qk} · 펜타 ${e.pk}`, e.pk > 0)}${cell('최대 치명타', n(e.critMax), `최대 연속 킬 평균 ${per('spree', 1)}`)}
    </div>` : '';
  return `<div class="panel dxp"><div class="ph"><b>리플레이 상세 지표</b><span class="tag gold">리플레이 ${x.g}판</span><span class="tag">${x.w}승 ${x.g - x.w}패</span><span class="grow"></span><span class="tag ${x.score >= 105 ? 'ok' : x.score <= 95 ? 'bad' : ''}">라인 보정 종합 ${x.score}</span></div>
    <div class="seg full lseg dxseg"><button class="${cur === 'all' ? 'on' : ''}" data-a="pvLane" data-l="all"><span>전체</span><small class="mono">${s.dx.g}</small></button>${tabs.map((l) => `<button class="${cur === l ? 'on' : ''}" data-a="pvLane" data-l="${l}">${LANE_ICON[l]}<span>${LANE_NAME[l]}</span><small class="mono">${s.dxl[l].g}</small></button>`).join('')}</div>
    <div class="dgrid">
      ${cell('분당 CS', n(x.cspm, 1), `맞라인 대비 ${sign(x.csd, 1)}`)}
      ${cell('분당 골드', n(x.gpm), `맞라인 대비 ${sign(x.gd)}`)}
      ${cell('분당 피해량', n(x.dpm), `팀 내 비중 ${n(x.share * 100)}%`, x.share >= 0.28)}
      ${cell('분당 시야', n(x.vpm, 2), `와드 설치 ${n(x.wards, 1)}개`)}
      ${cell('평균 KDA', x.kda ? `${n(x.kda[0], 1)}/${n(x.kda[1], 1)}/${n(x.kda[2], 1)}` : '—', x.kda ? `평점 ${n((x.kda[0] + x.kda[2]) / Math.max(1, x.kda[1]), 2)}` : '')}
      ${cell('킬 관여율', x.kp === null ? '—' : Math.round(x.kp * 100) + '%', '팀 킬 중 킬+어시')}
      ${cell('받은 피해', n(x.taken), '판당 평균')}
      ${cell('최대 멀티킬', x.multi || '—', ['', '', '더블킬', '트리플킬', '쿼드라킬', '펜타킬'][x.multi] || '', x.multi >= 4)}
    </div>
    <div class="ph"><b>라인 보정 지수</b><small class="mut">${cur === 'all' ? '그 경기에서 맡은 라인의' : LANE_NAME[cur] + ' 라인'} 리그 평균을 100으로 환산 · 100보다 크면 평균 이상</small></div>
    ${gauge('골드', x.idx.gold)}${gauge('피해량', x.idx.dmg)}${gauge('시야', x.idx.vis)}${gauge('CS', x.idx.cs)}
    ${ext}
    <p class="hint">${x.xg < x.g ? `세부 지표(피해 구성·치유·CC 등)는 새 형식으로 넣은 리플레이 ${x.xg}판만 집계됩니다. 예전에 넣은 경기는 경기 상세의 "리플레이 교체"로 다시 넣으면 채워집니다. ` : ''}라인을 고르면 그 라인으로 뛴 판만 따로 봅니다. 표본이 적을 때는 참고용으로만 보세요.</p></div>`;
}

// 시즌 배지: 끝난 시즌에서 시즌 순위 1~3위면 영구히 표시(저장 없이 경기 기록에서 계산)
const MEDAL = ['', '🥇', '🥈', '🥉'];
function szBadges(id) {
  return szList().map((k) => szStats(k)).filter((x) => x.done).map((x) => { const r = x.st.P[id]?.srk; return r && r <= 3 ? `<span class="chip szb r${r}" title="${szName(x.k)} 시즌 순위 ${r}위">${MEDAL[r]} ${szShort(x.k)} ${r}위</span>` : ''; }).join('');
}
// 시즌 기록: 뛴 시즌마다 전적·승률·시즌 순위(기준 미달이면 몇 판 더 필요한지)
function szPanel(id) {
  const cur = szCur();
  const rows = szList().map((k) => ({ k, x: szStats(k) })).map(({ k, x }) => ({ k, x, s: x.st.P[id] })).filter((r) => r.s?.g);
  const body = rows.map(({ k, x, s }) => `<div class="szp-r"><b>${szShort(k)}${k === cur ? '<i>진행 중</i>' : ''}</b><span>${s.g}판 ${s.w}승 ${s.g - s.w}패 · <em class="${wrClass(s.wr)}">${s.rg ? s.wr + '%' : '—'}</em>${s.rg < s.g ? `<small class="wr-rs">초기화 후 ${s.rg}판</small>` : ''}</span><span class="szp-rk">${s.srk ? `${s.srk <= 3 ? MEDAL[s.srk] + ' ' : ''}시즌 ${s.srk}위` : `<small>순위 기준 ${x.need}판까지 ${x.need - s.g}판</small>`}</span></div>`).join('');
  return `<div class="panel szp"><div class="ph"><b>시즌 기록</b><small class="mut">시즌 순위: 그 시즌 최다 출전의 절반 이상 뛴 사람 중 승률 순</small></div>${body || `<p class="mut sm">${szName(cur)} 출전 기록이 아직 없어요.</p>`}</div>`;
}

// 성장 그래프: 경기마다 내전 MMR / 누적 승률(+최근 10판 승률)의 변화. 선은 SVG로 늘려 그리고, 점·눈금 글자는 HTML로 얹어 화면 폭이 달라도 찌그러지지 않게 한다
function growthPanel(s) {
  const h = s.hist || [];
  const head = (extra = '') => `<div class="ph"><b>${ic('rank')}성장 그래프</b><small class="mut">경기마다 바뀐 기록</small><span class="grow"></span>${extra}</div>`;
  if (h.length < 2) return `<div class="panel">${head()}<p class="mut sm">${h.length ? '경기가 2판 이상 쌓이면' : '내전에 출전하면'} 내전 MMR과 승률이 어떻게 변했는지 그래프로 보여 드려요.</p></div>`;
  const mode = PV.gr === 'wr' ? 'wr' : 'mmr', n = h.length;
  const seg = `<div class="seg">${[['mmr', 'MMR'], ['wr', '승률']].map(([k, t]) => `<button class="${mode === k ? 'on' : ''}" data-a="pvGr" data-v="${k}">${t}</button>`).join('')}</div>`;
  const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
  let pts, sub = null, lo, hi, ticks, fmt;
  if (mode === 'mmr') {
    pts = [{ i: 0, v: s.mmrInit, label: `시작 MMR ${s.mmrInit}` }, ...h.map((x, k) => ({ i: k + 1, v: x.mmr, win: x.win, label: `${k + 1}판째 · ${md(x.at)} · ${x.win ? '승' : '패'} · MMR ${Math.round(x.mmr)}` }))];
    const vs = pts.map((p) => p.v); lo = Math.min(...vs); hi = Math.max(...vs);
    const padv = Math.max(8, (hi - lo) * 0.12); lo = Math.floor((lo - padv) / 10) * 10; hi = Math.ceil((hi + padv) / 10) * 10;
    const step = Math.max(10, Math.ceil((hi - lo) / 4 / 10) * 10); ticks = []; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
    fmt = (v) => Math.round(v);
  } else {
    pts = h.map((x, k) => ({ i: k + 1, v: (x.w / x.g) * 100, win: x.win, label: `${k + 1}판째 · ${md(x.at)} · ${x.win ? '승' : '패'} · 누적 ${Math.round((x.w / x.g) * 100)}% (${x.w}승 ${x.g - x.w}패)` }));
    sub = h.map((x, k) => { const r = h.slice(Math.max(0, k - 9), k + 1); return { i: k + 1, v: (r.filter((y) => y.win).length / r.length) * 100 }; });
    lo = 0; hi = 100; ticks = [0, 25, 50, 75, 100]; fmt = (v) => v + '%';
  }
  const X = (i) => (n ? (i / n) * 100 : 0), Y = (v) => 100 - ((v - lo) / (hi - lo)) * 100;
  const line = (arr) => arr.map((p, k) => `${k ? 'L' : 'M'}${X(p.i).toFixed(2)},${Y(p.v).toFixed(2)}`).join('');
  const main = line(pts), area = `${main}L${X(pts[pts.length - 1].i).toFixed(2)},100L${X(pts[0].i).toFixed(2)},100Z`;
  const ref = mode === 'wr' ? 50 : s.mmrInit;
  const dots = n <= 80 ? pts.filter((p) => p.win !== undefined).map((p) => `<i class="gr-dot ${p.win ? 'w' : 'l'}" style="left:${X(p.i).toFixed(2)}%;top:${Y(p.v).toFixed(2)}%" title="${p.label}"></i>`).join('') : '';
  const last = pts[pts.length - 1];
  const best = mode === 'mmr' ? h.reduce((a, x, k) => (x.mmr > a.v ? { v: x.mmr, k } : a), { v: s.mmrInit, k: -1 }) : null;
  const r10 = h.slice(-10), r10w = r10.filter((x) => x.win).length;
  const stats = mode === 'mmr'
    ? `<span>현재 <b class="mono">${Math.round(s.mmr)}</b></span><span>시작 대비 <b class="mono ${s.mmr >= s.mmrInit ? 'good' : 'bad'}">${s.mmr >= s.mmrInit ? '+' : '−'}${Math.abs(Math.round(s.mmr - s.mmrInit))}</b></span><span>최고 <b class="mono">${Math.round(best.v)}</b>${best.k >= 0 ? ` <small>${best.k + 1}판째</small>` : ''}</span>`
    : `<span>통산 <b class="mono">${s.rg ? s.wr + '%' : '—'}</b>${s.rg < s.g ? ` <small class="wr-rs">초기화 후 ${s.rg}판</small>` : ''}</span><span>최근 10판 <b class="mono ${r10w * 2 >= r10.length ? 'good' : 'bad'}">${Math.round((r10w / r10.length) * 100)}%</b> <small>${r10w}승 ${r10.length - r10w}패</small></span>`;
  return `<div class="panel gr">${head(seg)}
    <div class="gr-stats">${stats}</div>
    <div class="gr-box ${mode}"><div class="gr-plot">
      ${ticks.map((v) => `<span class="gr-tick" style="top:${Y(v).toFixed(2)}%"><em class="mono">${fmt(v)}</em></span>`).join('')}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="gr-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="gr-s0"/><stop offset="1" class="gr-s1"/></linearGradient></defs>
        <line class="gr-ref" x1="0" x2="100" y1="${Y(ref).toFixed(2)}" y2="${Y(ref).toFixed(2)}"/>
        <path class="gr-area" d="${area}"/>${sub ? `<path class="gr-sub" d="${line(sub)}"/>` : ''}<path class="gr-line" d="${main}"/>
      </svg>${dots}<i class="gr-now" style="left:${X(last.i).toFixed(2)}%;top:${Y(last.v).toFixed(2)}%"></i>
    </div><div class="gr-x"><span>${mode === 'mmr' ? '시작' : md(h[0].at)}</span><span>${n}판 · ${md(h[n - 1].at)}</span></div></div>
    <p class="hint">${mode === 'mmr' ? `점선은 시작 MMR(${s.mmrInit}). 점 색: <b class="good">승</b> · <b class="bad">패</b>` : '실선 = 누적 승률 · 옅은 선 = 최근 10판 승률 · 점선 = 50%'}${n > 80 ? '' : ' · 점에 마우스를 올리면 그 경기 정보'}</p></div>`;
}

function cardView(id) {
  const st = S.st, s = st.P[id];
  if (!s) return `<div class="panel empty">선수를 찾을 수 없습니다. <a href="#/players">목록으로</a></div>`;
  const n = st.list.length, p = s.p, o = p.solo || {}, c = chem(st, id, 3);
  const row = (k, v) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`;
  const who = (x, f) => (x ? `${pname(x.id)} · ${f(x)}` : '<span class="mut">아직 차이 없음</span>');
  const duoF = (x) => `${x.wr}% (${x.g}판)`, vsF = (x) => `${x.w}승 ${x.g - x.w}패`;
  const lv = st.laneVs[id] || {};
  const laneOpp = (l) => { const e = Object.entries(lv).filter(([k]) => k.startsWith(l + '|')).sort((a, b) => b[1].g - a[1].g)[0]; return e ? `vs ${pname(e[0].split('|')[1])} ${e[1].w}승 ${e[1].g - e[1].w}패` : '—'; };
  const champs = Object.entries(s.champs).sort((a, b) => b[1].g - a[1].g);
  const games = st.matches.filter((m) => m.blue.includes(id) || m.red.includes(id)).slice(-8).reverse();
  const kda = s.kdaG ? `${(s.kda[0] / s.kdaG).toFixed(1)} / ${(s.kda[1] / s.kdaG).toFixed(1)} / ${(s.kda[2] / s.kdaG).toFixed(1)} <small>(${s.kdaG}판)</small>` : '<span class="mut">기록 없음</span>';
  return `<div class="h2row"><a class="btn xs" href="#/players">← 목록</a><span class="grow"></span><a class="btn xs" href="#/players/vs/${id}">${ic('scale')}다른 선수와 비교</a>
    <select class="inp" data-c="pcSel" aria-label="다른 선수 보기">${st.list.map((x) => `<option value="${x.id}" ${x.id === id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
  <div class="pdetail">${holo(s, n)}
   <div class="pd-info">
    <div class="kstats">
      <div class="ks ovr"><small>OVERALL</small><b class="mono" data-count="${s.ovr}">${s.ovr}</b><span>리그 <em>${s.ovrRank}위</em> / ${n}명</span></div>
      <div class="ks wr ${s.g ? (s.wr >= 55 ? 'up' : s.wr <= 45 ? 'dn' : '') : ''}"><small>WIN RATE</small><b class="mono" ${s.rg ? `data-count="${s.wr}" data-suf="%"` : ''}>${s.rg ? s.wr + '%' : '—'}</b><span>${s.g}판 ${s.w}승 ${s.g - s.w}패${s.rg < s.g ? ` · 승률 초기화 후 ${s.rg}판 ${s.rw}승` : ''}</span><i class="ksbar"><u style="width:${s.g ? s.wr : 0}%"></u></i></div>
      <div class="ks mmr"><small>IN-HOUSE MMR</small><b class="mono" data-count="${Math.round(s.mmr)}">${Math.round(s.mmr).toLocaleString()}</b><span>${s.g ? `<em class="${s.mmrLast >= 0 ? 'good' : 'bad'}">${s.mmrLast >= 0 ? '▲' : '▼'}${Math.abs(Math.round(s.mmrLast))}</em> 최근 경기 · ` : ''}시작 ${s.mmrInit}</span></div>
      <div class="ks form"><small>RECENT FORM</small><b>${dots(s.recent)}</b><span>${streak(s.cur) || (s.g ? '연속 기록 없음' : '출전 기록 없음')}</span></div>
    </div>
    <div class="chips big">${szBadges(id)}${titleChips(s) || '<span class="mut sm">아직 칭호 없음</span>'}</div>
    ${szPanel(id)}
    ${growthPanel(s)}
    <div class="panel"><div class="ph"><b>라인 파워</b><small class="mut">점수(${SC_MAX}점 만점) · 세로선은 리그 평균 · 오른쪽은 라인 승률</small></div>
      ${LANES.map((l) => { const v = +p.scores?.[l] || 0, a = st.laneAvg[l], rk = st.laneRank[id][l]; return `<div class="pw">${LANE_ICON[l]}<span>${LANE_NAME[l]}</span><div class="bar"><i style="width:${Math.min(100, (v / SC_MAX) * 100)}%;background:${LANE_COLOR[l]}"></i><u style="left:${Math.min(100, (a / SC_MAX) * 100)}%"></u></div><b class="mono">${v}</b><small class="mono">${rk}위</small><small class="mono ${wrClass(pct(s.lanes[l].w, s.lanes[l].g))}">${s.lanes[l].g ? `${pct(s.lanes[l].w, s.lanes[l].g)}% (${s.lanes[l].g})` : '—'}</small></div>`; }).join('')}</div>
    <div class="grid2">
      <div class="panel"><div class="ph"><b>기록</b></div>
        ${row('전적', `${s.g}판 ${s.w}승 ${s.g - s.w}패`)}${row('최근 5판', dots(s.recent))}${row('연속 기록', streak(s.cur) || '—')}
        ${row('희생 지수', s.g ? `${s.off.g}/${s.g}판 주라인 밖 · ${pct(s.off.g, s.g)}%` : '—')}
        ${row('진영 전적', `<span class="blue">${s.side.blue.w}승 ${s.side.blue.g - s.side.blue.w}패</span> · <span class="red">${s.side.red.w}승 ${s.side.red.g - s.side.red.w}패</span>`)}
        ${row('내전 MMR', `<span class="mono">${Math.round(s.mmr).toLocaleString()}</span> <small class="${s.mmrLast >= 0 ? 'good' : 'bad'}">${s.g ? (s.mmrLast >= 0 ? '▲' : '▼') + Math.abs(Math.round(s.mmrLast)) : ''}</small> <small>시작 ${s.mmrInit} · 신뢰도 ${s.rel[1]}</small>`)}
        ${row('평균 KDA', kda)}${row('마지막 출전', s.lastAt ? `${fmtDT(s.lastAt)} (${Math.floor((Date.now() - s.lastAt) / 864e5)}일 전)` : '—')}</div>
      <div class="panel"><div class="ph"><b>케미</b></div>
        ${row('베스트 듀오', who(c.best, duoF))}${row('상극 듀오', who(c.worst, duoF))}${row('천적 (내가 약한 상대)', who(c.nemesis, vsF))}${row('내가 강한 상대', who(c.prey, vsF))}
        <div class="ph"><b>맞라인 전적</b></div>${LANES.map((l) => row(`${LANE_ICON[l]} ${LANE_NAME[l]}`, laneOpp(l))).join('')}</div>
    </div>
    ${detailPanel(s)}
    <div class="panel"><div class="ph"><b>솔랭 분석</b><span class="tag gold">${esc(p.soloTier || '정보 없음')}</span><span class="grow"></span>${opgg(p.riotId) ? `<a class="btn xs" href="${opgg(p.riotId)}" target="_blank" rel="noopener">op.gg</a>` : ''}</div>
      <div class="grid2 tight"><div>${row('전적', esc(o.record || '—'))}${row('최고 티어', esc(o.peak || '—'))}</div><div>${row('주 포지션', esc(o.pos || '—'))}${row('모스트 3', esc(o.most || '—'))}</div></div>
      ${o.comment ? `<p class="quote">${esc(o.comment)}</p>` : ''}</div>
    <div class="panel"><div class="ph"><b>내전 챔피언</b><small class="mut">${s.champG}판 ${s.champKinds}종</small></div>
      <div class="chlist">${champs.map(([nm, v]) => `<div>${champIcon(nm)}<span>${esc(nm)}</span><small class="mono ${wrClass(pct(v.w, v.g))}">${v.g}판 ${pct(v.w, v.g)}%</small></div>`).join('') || '<span class="mut">챔피언 기록이 없습니다.</span>'}</div></div>
    <div class="panel"><div class="ph"><b>최근 경기</b></div>
      ${games.map((m) => { const side = m.blue.includes(id) ? 'blue' : 'red', i = m[side].indexOf(id), win = m.winner === side; return `<div class="gm ${win ? 'w' : 'l'}"><b>${win ? 'WIN' : 'LOSE'}</b><span class="mono">#${st.MI[m.id].no} · ${fmtDT(m.at)}</span><span class="${side}">${side === 'blue' ? 'BLUE' : 'RED'}</span><span>${LANE_ICON[LANES[i]]} ${LANE_NAME[LANES[i]]}</span>${champIcon(m.champs?.[side]?.[i], 'sm')}<span class="mut">${esc(m.champs?.[side]?.[i] || '')}</span>${m.kda?.[id] ? `<small class="mono">${m.kda[id].join('/')}</small>` : ''}</div>`; }).join('') || '<span class="mut">출전 기록이 없습니다.</span>'}</div>
   </div></div>`;
}
// ---------- 두 선수 비교(2026-12-16, #/players/vs/A/B) ----------
// 저장 없이 경기 기록에서 바로 센다: 맞대결(상대 팀으로 만난 판·같은 라인 맞상대), 같은 팀일 때, 지표·라인 점수·자주 쓰는 챔피언을 나란히
const VS = { a: '', b: '' }; // 지금 보이는 두 사람(주소에 B가 없어 자동으로 고른 경우도)
const vsPick = (st, a) => { // B를 안 골랐으면: 가장 많이 상대한 선수 → 없으면 OVR 순으로 A 다음 사람
  const vs = st.list.filter((x) => x.id !== a).map((x) => [x.id, st.versus[a + '>' + x.id]?.g || 0]).sort((x, y) => y[1] - x[1]);
  return vs[0]?.[1] ? vs[0][0] : st.byOvr.find((x) => x.id !== a)?.id || '';
};
function vsView(a, b) {
  const st = S.st, list = st.list;
  if (list.length < 2) return `<div class="h2row"><a class="btn xs" href="#/players">← 목록</a></div><div class="panel empty">비교하려면 선수가 두 명 이상 있어야 해요.</div>`;
  if (!st.P[a]) a = (st.P[loginId()] && loginId()) || st.byOvr[0].id;
  if (!st.P[b] || b === a) b = vsPick(st, a);
  const A = st.P[a], B = st.P[b]; VS.a = a; VS.b = b;
  const opp = st.versus[a + '>' + b] || { g: 0, w: 0 }, tog = st.together[a < b ? a + '|' + b : b + '|' + a] || { g: 0, w: 0 };
  const meet = st.matches.filter((m) => (m.blue.includes(a) || m.red.includes(a)) && (m.blue.includes(b) || m.red.includes(b)));
  const sel = (id, k) => `<select class="inp vs-sel" data-c="vsSel" data-k="${k}" aria-label="${k === 'a' ? '왼쪽' : '오른쪽'} 선수 고르기">${list.map((x) => `<option value="${x.id}" ${x.id === id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;
  const head = (s, k) => `<div class="vs-card ${k}" style="--tc:${LANE_COLOR[s.mainLane]};--img:url('${tileUrl(cardChamp(s))}')"><i class="vs-art" aria-hidden="true"></i>
    <div class="vs-top"><span class="pc-type" title="${LANE_NAME[s.mainLane]}">${LANE_ICON[s.mainLane]}</span>${sel(s.id, k)}</div>
    <a class="vs-nm" href="#/players/${s.id}">${gname(s.id, s.name)}</a>
    <div class="vs-ovr mono"><small>OVR</small>${s.ovr}</div>
    <div class="vs-sub"><span>${s.g ? `${s.rg ? s.wr + '%' : '—'} · ${s.g}판` : '출전 없음'}</span><span>${dots(s.recent)}</span></div></div>`;
  // 맞대결 요약: 상대 팀으로 만난 판(A 승 : B 승) · 같은 팀일 때 · 같은 라인 맞상대
  const lv = LANES.map((l) => [l, st.laneVs[a]?.[l + '|' + b]]).filter(([, v]) => v?.g);
  const rec = `<section class="panel vs-rec"><div class="ph"><b>맞대결</b><small class="mut">상대 팀으로 만난 판</small></div>
    ${opp.g ? `<div class="vs-score"><b class="mono ${opp.w > opp.g - opp.w ? 'lead' : ''}">${opp.w}</b><span>${opp.g}판</span><b class="mono ${opp.g - opp.w > opp.w ? 'lead' : ''}">${opp.g - opp.w}</b></div>
      <div class="vs-meter" role="img" aria-label="${esc(A.name)} ${opp.w}승, ${esc(B.name)} ${opp.g - opp.w}승"><i style="width:${(opp.w / opp.g) * 100}%"></i></div>` : '<p class="mut vs-none">아직 상대 팀으로 만난 적이 없어요.</p>'}
    <div class="vs-kv"><span>같은 팀일 때</span><b>${tog.g ? `${tog.g}판 ${tog.w}승 ${tog.g - tog.w}패 · <em class="${wrClass(pct(tog.w, tog.g))}">${pct(tog.w, tog.g)}%</em>` : '<span class="mut">아직 없음</span>'}</b></div>
    <div class="vs-kv"><span>같은 라인 맞상대</span><b>${lv.length ? lv.map(([l, v]) => `<span class="vs-ln">${LANE_ICON[l]}${LANE_NAME[l]} ${v.w}승 ${v.g - v.w}패</span>`).join('') : '<span class="mut">아직 없음</span>'}</b></div></section>`;
  // 지표 비교: 더 나은 쪽을 금색으로, 가운데로 모이는 막대
  const ratio = (s) => (s.kdaG ? (s.kda[0] + s.kda[2]) / Math.max(1, s.kda[1]) : null);
  const r10 = (s) => { const r = s.results.slice(-10); return r.length ? Math.round((r.filter(Boolean).length / r.length) * 100) : null; };
  const rows = [
    ['OVR', A.ovr, B.ovr, (v) => v], ['내전 MMR', Math.round(A.mmr), Math.round(B.mmr), (v) => v.toLocaleString()],
    ['승률', A.rg ? A.wr : null, B.rg ? B.wr : null, (v) => v + '%'], ['최근 10판 승률', r10(A), r10(B), (v) => v + '%'],
    ['출전', A.g, B.g, (v) => v + '판'], ['평균 KDA', ratio(A), ratio(B), (v) => v.toFixed(2)],
    ['최장 연승', A.maxStreak, B.maxStreak, (v) => v + '연승'], ['역배 승리', A.dogWins, B.dogWins, (v) => v + '번'],
  ];
  const cmpRow = ([t, x, y, f]) => { const mx = Math.max(Math.abs(x ?? 0), Math.abs(y ?? 0)) || 1, bx = x != null && y != null && x > y, by = x != null && y != null && y > x;
    return `<div class="vs-row"><span class="vs-v a${bx ? ' win' : ''}">${x == null ? '—' : f(x)}</span><i class="vs-bar a"><u style="width:${x == null ? 0 : (Math.max(0, x) / mx) * 100}%"></u></i><b>${t}</b><i class="vs-bar b"><u style="width:${y == null ? 0 : (Math.max(0, y) / mx) * 100}%"></u></i><span class="vs-v b${by ? ' win' : ''}">${y == null ? '—' : f(y)}</span></div>`; };
  const cmp = `<section class="panel vs-cmp"><div class="ph"><b>지표 비교</b><small class="mut">더 높은 쪽이 금색</small></div>${rows.map(cmpRow).join('')}</section>`;
  // 라인 점수(관리자 점수) + 그 라인 실전 전적
  const lnRec = (s, l) => { const v = s.lanes[l]; return v.g ? `${v.g}판 ${pct(v.w, v.g)}%` : '—'; };
  const lanes = `<section class="panel vs-lanes"><div class="ph"><b>라인 점수</b><small class="mut">${SC_MAX}점 만점 · 아래는 그 라인 실전 전적</small></div>
    ${LANES.map((l) => { const x = +A.p.scores?.[l] || 0, y = +B.p.scores?.[l] || 0;
      return `<div class="vs-row ln" style="--lc:${LANE_COLOR[l]}"><span class="vs-v a${x > y ? ' win' : ''}">${x}<small>${lnRec(A, l)}</small></span><i class="vs-bar a"><u style="width:${Math.min(100, (x / SC_MAX) * 100)}%"></u></i><b>${LANE_ICON[l]}${LANE_NAME[l]}</b><i class="vs-bar b"><u style="width:${Math.min(100, (y / SC_MAX) * 100)}%"></u></i><span class="vs-v b${y > x ? ' win' : ''}">${y}<small>${lnRec(B, l)}</small></span></div>`; }).join('')}</section>`;
  const top3 = (s) => Object.entries(s.champs).sort((x, y) => y[1].g - x[1].g).slice(0, 3);
  const chCol = (s) => `<div class="vs-ch">${top3(s).map(([nm, v]) => `<div>${champIcon(nm)}<span>${esc(nm)}</span><small class="mono ${wrClass(pct(v.w, v.g))}">${v.g}판 ${pct(v.w, v.g)}%</small></div>`).join('') || '<span class="mut">챔피언 기록 없음</span>'}</div>`;
  const champs = `<section class="panel vs-chs"><div class="ph"><b>자주 쓰는 챔피언</b></div><div class="vs-2">${chCol(A)}${chCol(B)}</div></section>`;
  // 함께 뛴 최근 경기(같은 팀·상대 팀 모두)
  const sideOf = (m, id) => (m.blue.includes(id) ? 'blue' : 'red');
  const chOf = (m, id) => { const sd = sideOf(m, id); return m.champs?.[sd]?.[m[sd].indexOf(id)] || ''; };
  const games = `<section class="panel vs-games"><div class="ph"><b>함께한 최근 경기</b><small class="mut">${meet.length}판</small></div>
    ${meet.slice(-8).reverse().map((m) => { const sa = sideOf(m, a), sb = sideOf(m, b), same = sa === sb, wa = m.winner === sa;
      return `<button class="vs-g ${same ? 'same' : 'opp'}" data-a="matchDetail" data-id="${m.id}" aria-label="#${st.MI[m.id]?.no ?? ''} 경기 자세히"><span class="mono">#${st.MI[m.id]?.no ?? '?'} · ${fmtDT(m.at)}</span><em>${same ? '같은 팀' : '상대 팀'}</em>
        <span class="vs-gp ${wa ? 'w' : 'l'}">${chOf(m, a) ? champIcon(chOf(m, a)) : ''}<b>${esc(A.name)}</b>${wa ? '승' : '패'}</span>
        <span class="vs-gp ${m.winner === sb ? 'w' : 'l'}">${chOf(m, b) ? champIcon(chOf(m, b)) : ''}<b>${esc(B.name)}</b>${m.winner === sb ? '승' : '패'}</span></button>`; }).join('') || '<p class="mut vs-none">함께한 경기가 아직 없어요.</p>'}</section>`;
  return `<div class="h2row"><a class="btn xs" href="#/players">← 목록</a><h1 class="vs-h1">${ic('scale')}선수 비교</h1><span class="grow"></span></div>
  <div class="vs-head">${head(A, 'a')}<div class="vs-mid"><b>VS</b><button class="btn xs ghost vs-swap" data-a="vsSwap" title="좌우 바꾸기" aria-label="좌우 바꾸기">${ic('swap')}</button></div>${head(B, 'b')}</div>
  <div class="vs-grid">${rec}${cmp}${lanes}${champs}</div>${games}`;
}
act('vsSel', (d, el) => { const cur = { ...VS, [d.k]: el.value }; if (cur.a === cur.b) cur[d.k === 'a' ? 'b' : 'a'] = VS[d.k]; go(`#/players/vs/${cur.a}/${cur.b}`); }); // 같은 사람을 고르면 서로 자리 바꿈
act('vsSwap', () => go(`#/players/vs/${VS.b}/${VS.a}`));
page('players', {
  css: ['players', 'gacha'], // 화면 전용 스타일(css/p-players.css) + 카드에 붙는 가챠 표시·꾸미기 창(css/p-gacha.css)
  render: (id, a, b) => (id === 'vs' ? vsView(a, b) : id ? cardView(id) : listView()),
  after(entering) { // 홀로 카드: 등장할 때 빙글 돌며 정면으로 멈추고, 그 뒤에는 마우스 위치에 따라 기울기와 빛 반사를 바꾼다
    const w = document.querySelector('.holo-wrap'), h = w?.querySelector('.holo-tilt'); if (!h) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (entering) countUp(document.querySelector('.kstats') || document.createElement('i'));
    // 등장: 바닥에 누운 게임기 화면에서 작은 카드가 빛기둥을 타고 솟아올라, 회전하면서 커져 정면으로 멈춘다.
    // 앞·뒷면 전환은 각도를 보고 직접 바꾼다(브라우저의 3D 뒷면 처리에 기대지 않아 카드가 사라지는 일이 없다)
    const summon = () => {
      const T = 3000, A0 = -1260, t0 = performance.now(), deck = w.querySelector('.gdeck');
      const D = h.offsetHeight / 2 + (deck ? deck.offsetHeight * 0.52 : 90); // 카드 중심 → 게임기 화면까지 거리
      w.classList.add('intro'); w.classList.remove('lit'); h.classList.remove('live');
      const settle = () => {
        if (!w.classList.contains('intro')) return;
        h.style.transform = ''; h.style.opacity = ''; h.style.filter = ''; h.classList.remove('flip'); w.classList.remove('intro'); w.classList.add('lit');
        if (document.visibilityState === 'visible' && document.body.contains(h)) { const r = h.getBoundingClientRect(); burst(r.left + r.width / 2, r.bottom - 30, 70); }
      };
      (function spin(now) {
        if (!document.body.contains(h)) return;
        const u = Math.min(1, (now - t0) / T), e = 1 - (1 - u) ** 4, rise = 1 - (1 - Math.min(1, u / 0.62)) ** 3, grow = u < 0.12 ? 0 : ((u - 0.12) / 0.88) ** 1.6;
        const a = A0 * (1 - e), n = ((a % 360) + 360) % 360, sc = 0.07 + 0.93 * (1 - (1 - grow) ** 2.2);
        h.classList.toggle('flip', n > 90 && n < 270);
        h.style.transform = `translateY(${((1 - rise) * D).toFixed(1)}px) rotateY(${a.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
        h.style.opacity = Math.min(1, u * 9);
        h.style.filter = u < 0.5 ? `brightness(${(2.6 - u * 3.2).toFixed(2)})` : '';
        if (u < 1) return requestAnimationFrame(spin);
        settle();
      })(t0);
      // 탭이 뒤에 있어 화면 갱신이 멈춘 경우에도 카드가 안 보이는 채로 남지 않게, 시간이 지나면 정면 상태로 확정한다
      setTimeout(settle, T + 400);
    };
    w.summon = summon;
    if (entering && !reduce) summon(); else w.classList.add('lit');
    if (matchMedia('(hover: none)').matches || reduce) return;
    // 기준 좌표는 기울지 않는 바깥 틀(w)에서 잡고, 화면 주사율에 맞춰 한 번씩만 갱신한다(떨림 방지)
    let raf = 0, px = 0, py = 0;
    const paint = () => {
      raf = 0;
      const r = w.getBoundingClientRect(), x = Math.min(1, Math.max(0, (px - r.left) / r.width)), y = Math.min(1, Math.max(0, (py - r.top) / h.offsetHeight));
      h.style.setProperty('--mx', (x * 100).toFixed(1) + '%'); h.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      h.style.setProperty('--rx', ((0.5 - y) * 10).toFixed(2) + 'deg'); h.style.setProperty('--ry', ((x - 0.5) * 12).toFixed(2) + 'deg');
    };
    h.onpointermove = (e) => { if (w.classList.contains('intro')) return; px = e.clientX; py = e.clientY; h.classList.add('live'); if (!raf) raf = requestAnimationFrame(paint); };
    h.onpointerleave = () => { cancelAnimationFrame(raf); raf = 0; h.classList.remove('live'); h.style.setProperty('--rx', '0deg'); h.style.setProperty('--ry', '0deg'); };
  },
});
act('pvView', (d) => { PV.view = d.v; refresh(); });
act('pvGr', (d) => { PV.gr = d.v; refresh(); });
// 관리자 카드 수정: 챔피언(전체 중) → 그 챔피언의 스킨을 골라 players/{id}.champ·skin 에 저장한다(모든 화면에 반영)
act('cardEdit', (d) => needAdmin(() => {
  const s = S.st.P[d.id]; if (!s) return;
  pickChamp({ title: `${s.name} · 카드 챔피언 고르기 (관리자)`, current: baseChamp(sigChamp(s)), note: '관리자는 보유 여부와 상관없이 정할 수 있어요. 선수가 나중에 가챠 보관함에서 다시 적용하면 그걸로 바뀌어요. 비우기 = 원래대로', onPick: (name) => {
    if (!name) return saveCard(d.id, '', 0, '');
    skinModal(s, name, 0);
  } });
}));
function skinModal(s, name, tries) {
  const c = S.champBy[name]; if (!c) return;
  const list = skinList(name);
  if (!list) { // 스킨 목록을 받는 중이면 잠시 기다렸다 다시 연다
    if (tries === 0) modal(`${mh(`${esc(s.name)} · ${esc(name)} 스킨 선택`)}<p class="mut">스킨 목록을 불러오는 중…</p>`, 'tall');
    if (tries < 20) return setTimeout(() => skinModal(s, name, tries + 1), 250);
    // 목록을 못 받았으면 기본 스킨만이라도 고를 수 있게
    return modal(`${mh(`${esc(s.name)} · ${esc(name)} 스킨 선택`)}<p class="mut sm">스킨 목록을 불러오지 못했어요(인터넷 연결 확인). 기본 스킨으로는 지금 바로 정할 수 있어요.</p>
      <button class="btn pri" data-a="cardSkin" data-id="${s.id}" data-n="0" data-c="${esc(name)}" data-nm="기본">${esc(name)} 기본 스킨으로 정하기</button>`);
  }
  const url = (n) => `https://ddragon.leagueoflegends.com/cdn/img/champion/tiles/${c.id === 'Fiddlesticks' ? 'FiddleSticks' : c.id}_${n}.jpg`;
  const cur = s.p.champ === name ? +s.p.skin?.num || 0 : -1;
  modal(`${mh(`${esc(s.name)} · ${esc(name)} 스킨 선택`)}
    <p class="mut sm">고른 챔피언·스킨이 선수 카드·랭킹·홈 등 이 선수가 나오는 모든 화면에 보여요. <b>선수가 나중에 가챠 보관함에서 다른 챔피언·스킨을 적용하면 그걸로 바뀌어요.</b></p>
    <div class="skgrid">${[[0, '기본'], ...list].map(([n, nm]) => `<button class="skp ${n === cur ? 'on' : ''}" data-a="cardSkin" data-id="${s.id}" data-n="${n}" data-c="${esc(name)}" data-nm="${esc(nm)}"><img src="${url(n)}" alt=""><span>${esc(nm)}</span></button>`).join('')}</div>`, 'tall').querySelectorAll('.skp img').forEach((im) => {
    const b = im.closest('.skp'), drop = () => { b.remove(); skinBad(name, +b.dataset.n); }; // 일러스트가 없는 스킨은 빼고 기록
    if (+b.dataset.n) { im.onerror = drop; if (im.complete && !im.naturalWidth) drop(); }
  });
}
async function saveCard(id, champ, num, nm) {
  if (!isAdmin()) return toast('관리자만 바꿀 수 있어요');
  try { await S.store.patch('players', id, { champ, skin: { champ, num: +num || 0, name: +num ? nm : '', art: '' } }); closeModal(); toast(champ ? '선수 카드를 바꿨어요' : '선수 카드를 기본으로 되돌렸어요'); refresh(); }
  catch (e) { toast('저장 실패: ' + (e.code || e.message)); }
}
act('cardSkin', (d) => saveCard(d.id, d.c, d.n, d.nm));
act('pvLane', (d) => { PV.dl = d.l; refresh(); });
act('pcReplay', () => { const w = document.querySelector('.holo-wrap'); if (w?.summon && !w.classList.contains('intro')) w.summon(); });
act('pcSel', (d, el) => go('#/players/' + el.value));

// 케미 화면(#/chem)은 2026-11-30 없앰. 케미 계산(stats.js chem)은 그대로 두고 선수 상세·내 페이지의 케미 칸에서 쓴다
