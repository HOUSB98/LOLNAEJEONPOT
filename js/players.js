// 선수 카드 목록(2026-12-16 내 페이지 컨셉으로 개편: 스카우팅 카드) / 솔랭 분석 / 두 선수 비교. 카드를 누르면 그 선수의 리포트(#/me/id)
// 선수 상세 화면(홀로 카드·#/players/id)은 2026-12-16 없앰: 옛 주소는 core.js parseHash가 #/me/id로 바꾼다. 카드 꾸미기·관리자 카드 수정은 내 페이지 표지로 옮김
import { S, page, act, esc, go, refresh, dots, tileUrl, ic, LANES, LANE_NAME, LANE_ICON, LANE_COLOR } from './core.js';
import { cardChamp, gname, loginId, champIcon, fmtDT, wrClass, pct } from './core.js';
import { SC_MAX } from './stats.js';
import { analyze, agg, perf } from './scout.js';
import './gacha.js'; // 예전처럼 시작할 때 가챠 모듈을 함께 받음(크리스마스 이벤트·가챠권 계산·카드 꾸미기 창이 기대)
// 크리스마스 이벤트 아이템 '카드 크리스마스 테두리'(players.xmf = 끝나는 시각)
const xmf = (s) => (+s.p?.xmf > Date.now() ? ' xmf' : '');

const PV = { view: 'card', lane: '' };
const LANE_EN = { top: 'TOP LANE', jg: 'JUNGLE', mid: 'MID LANE', adc: 'BOT CARRY', sup: 'SUPPORT' };
const opgg = (rid) => (rid && rid.includes('#') ? `https://op.gg/ko/lol/summoners/kr/${encodeURIComponent(rid.replace('#', '-'))}` : '');
// 가챠 스킨 등급(전설 이상)을 적용하면 카드 테두리가 그 등급 색으로 빛난다
const skinTier = (s) => { const k = s.p?.skin; return k && k.champ === s.p.champ && +k.num && ['legendary', 'ultimate', 'mythic', 'transcendent'].includes(k.tier) ? 'gt gt-' + k.tier : ''; };
// MMR 최근 12경기 작은 선 그래프(랭킹 spark와 같은 모양)
function spark(s, W = 96, H = 24) {
  const h = (s.hist || []).slice(-12).map((x) => x.mmr), pts = h.length ? [h.length === s.hist.length ? s.mmrInit : s.hist[s.hist.length - h.length - 1].mmr, ...h] : [];
  if (pts.length < 2) return '<i class="sc-spk none"></i>';
  const lo = Math.min(...pts), hi = Math.max(...pts), r = hi - lo || 1, xy = pts.map((v, i) => `${((i / (pts.length - 1)) * (W - 4) + 2).toFixed(1)},${(H - 3 - ((v - lo) / r) * (H - 6)).toFixed(1)}`), up = pts[pts.length - 1] >= pts[0], e = xy[xy.length - 1].split(',');
  return `<svg class="sc-spk ${up ? 'up' : 'dn'}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline class="g" points="${xy.join(' ')}"/><polyline points="${xy.join(' ')}"/><circle cx="${e[0]}" cy="${e[1]}" r="2.4"/></svg>`;
};
const tone = (s) => (!s.rg ? '' : s.wr >= 58 ? 'good' : s.wr <= 42 ? 'bad' : '');
function card(s, i, rk) {
  const A = analyze(S.st, s.id), g = A.grade;
  return `<a class="pcard sc ${skinTier(s)}${xmf(s)}" href="#/me/${s.id}" style="--tc:${LANE_COLOR[s.mainLane]};--img:url('${tileUrl(cardChamp(s))}');--d:${Math.min(i, 16)}">${xmf(s) ? '<i class="pc-snow" aria-hidden="true"></i>' : ''}
    <i class="sc-art" aria-hidden="true"></i><i class="sc-veil" aria-hidden="true"></i><i class="sc-glow" aria-hidden="true"></i>
    <div class="sc-top"><span class="sc-no mono">NO.${String(rk).padStart(2, '0')}</span><span class="sc-ln" title="${LANE_NAME[s.mainLane]}">${LANE_ICON[s.mainLane]}</span><span class="grow"></span><b class="sc-gr g-${g || 'na'}" title="종합 등급(내 페이지와 같음)">${g || '—'}</b></div>
    <div class="sc-body">
      <div class="sc-nm"><b>${gname(s.id, s.name)}</b><small>${esc(A.arch)}</small></div>
      <div class="sc-ovr mono"><small>OVR</small>${s.ovr}</div>
      <div class="sc-kv"><span><small>승률</small><b class="mono ${tone(s)}">${s.rg ? s.wr + '%' : '—'}</b></span><span><small>판</small><b class="mono">${s.g}</b></span><span><small>MMR</small><b class="mono">${Math.round(s.mmr).toLocaleString()}</b></span></div>
      <div class="sc-foot">${spark(s)}<span class="sc-dots">${s.g ? dots(s.recent) : '<small class="mut">출전 없음</small>'}</span></div>
    </div></a>`;
}
function listView() {
  const st = S.st, n = st.list.length;
  const seg = `<div class="seg pv-seg">${[['card', '카드'], ['solo', '솔랭 분석']].map(([k, t]) => `<button class="${PV.view === k ? 'on' : ''}" data-a="pvView" data-v="${k}">${t}</button>`).join('')}<a href="#/players/vs" class="seg-a">${ic('scale')}비교</a></div>`;
  if (!n) return `<h1>${ic('players')}선수 카드</h1><div class="panel empty">등록된 선수가 없습니다.<br><a class="btn pri" href="#/admin/players">관리에서 선수 추가 / 시트 데이터 가져오기</a></div>`;
  const avg = Math.round(st.list.reduce((a, s) => a + s.ovr, 0) / n), act = st.list.filter((s) => s.g).length;
  const hd = (t, sub) => `<header class="pv-hd"><div class="pv-ht"><small class="mono">PLAYER DATABASE</small><h1>${ic('players')}${t}</h1><p class="pv-sum"><span><b class="mono">${n}</b>명</span><span>출전 <b class="mono">${act}</b>명</span><span>평균 OVR <b class="mono">${avg}</b></span>${sub || ''}</p></div>${seg}</header>`;
  if (PV.view === 'solo') {
    return `<div class="pv">${hd('솔랭 분석')}
    <p class="hint">솔랭 티어는 내전 MMR 초기값으로 쓰입니다. 내용은 관리 &gt; 선수 상세 수정에서 고칠 수 있습니다.</p>
    <div class="solo">${st.list.map((s) => { const p = s.p, o = p.solo || {}; return `<div class="panel"><div class="ph"><a href="#/me/${s.id}"><b>${esc(s.name)}</b></a><span class="tag gold">${esc(p.soloTier || '티어 정보 없음')}</span>${o.pos ? `<span class="tag">${esc(o.pos)}</span>` : ''}<span class="grow"></span>${opgg(p.riotId) ? `<a class="btn xs" href="${opgg(p.riotId)}" target="_blank" rel="noopener">op.gg</a>` : ''}</div>
      ${p.riotId ? `<div class="mut sm">${esc(p.riotId)} · 전적 ${esc(o.record || '-')} · 최고 ${esc(o.peak || '-')}</div>` : ''}
      ${o.most ? `<div class="sm">모스트 3 · ${esc(o.most)}</div>` : ''}${o.comment ? `<p>${esc(o.comment)}</p>` : '<p class="mut">솔랭 분석 정보가 없습니다.</p>'}</div>`; }).join('')}</div></div>`;
  }
  // 라인 고르기(전체 = 주라인별 묶음) · 묶음 안에서는 OVR 순. 카드 번호 = 리그 OVR 순위
  const me = loginId();
  const lt = `<div class="pv-lt" role="tablist" aria-label="라인">${[['', '전체'], ...LANES.map((l) => [l, LANE_NAME[l]])].map(([k, t]) => `<button class="${PV.lane === k ? 'on' : ''}" data-a="pvLane" data-l="${k}" style="--tc:${k ? LANE_COLOR[k] : 'var(--gold)'}">${k ? LANE_ICON[k] : ''}${t}${k ? `<small class="mono">${st.list.filter((s) => s.mainLane === k).length}</small>` : ''}</button>`).join('')}</div>`;
  let k = 0;
  const groups = LANES.filter((l) => !PV.lane || PV.lane === l).map((l, gi) => { const g = st.byOvr.filter((s) => s.mainLane === l); if (!g.length) return '';
    const base = k; k += g.length;
    return `<section class="pv-grp" style="--tc:${LANE_COLOR[l]}"><header class="pv-gh"><span class="pv-no mono">${String(LANES.indexOf(l) + 1).padStart(2, '0')}</span><span class="pv-en mono">${LANE_EN[l]}</span><h2>${LANE_ICON[l]}${LANE_NAME[l]}</h2><i class="pv-rule"></i><span class="pv-best"><small>BEST</small><b>${esc(g[0].name)}</b><em class="mono">${g[0].ovr}</em></span><span class="pv-n mono">${g.length}<small>명</small></span></header>
      <div class="pgrid sc-grid">${g.map((s, i) => card(s, base + i, s.ovrRank).replace('class="pcard sc ', `class="pcard sc ${s.id === me ? 'me ' : ''}`)).join('')}</div></section>`; }).join('');
  return `<div class="pv">${hd('선수 카드')}${lt}${groups}<p class="hint pv-hint">카드를 누르면 그 선수의 스카우팅 리포트가 열려요. 등급(S~D)·한 줄 유형은 리포트와 같은 계산(5판 이상부터), 번호는 리그 OVR 순위예요.</p></div>`;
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
    <a class="vs-nm" href="#/me/${s.id}">${gname(s.id, s.name)}</a>
    <div class="vs-ovr mono"><small>OVR</small>${s.ovr}</div>
    <div class="vs-sub"><span>${s.g ? `${s.rg ? s.wr + '%' : '—'} · ${s.g}판` : '출전 없음'}</span><span>${dots(s.recent)}</span></div></div>`;
  // 맞대결 요약: 상대 팀으로 만난 판(A 승 : B 승) · 같은 팀일 때 · 같은 라인 맞상대
  const lv = LANES.map((l) => [l, st.laneVs[a]?.[l + '|' + b]]).filter(([, v]) => v?.g);
  // 2026-12-16 맞라인 라인전: 같은 라인에서 맞붙은 리플레이 경기의 골드·CS 비율
  const face = (perf(st).byPid[a] || []).filter((r) => r.oid === b && r.laneG !== null);
  const laneDuel = face.length ? (() => { const g = face.reduce((x, r) => x + r.laneG, 0) / face.length, c = face.reduce((x, r) => x + (r.laneC ?? 0.5), 0) / face.length, w = face.filter((r) => r.win).length;
    return `<div class="vs-kv"><span>맞라인 라인전 <small class="mut">리플레이 ${face.length}판</small></span><b><span class="vs-ln">골드 ${Math.round(g * 100)}:${100 - Math.round(g * 100)}</span><span class="vs-ln">CS ${Math.round(c * 100)}:${100 - Math.round(c * 100)}</span><span class="vs-ln">${w}승 ${face.length - w}패</span></b></div>`; })() : '';
  const rec = `<section class="panel vs-rec"><div class="ph"><b>맞대결</b><small class="mut">상대 팀으로 만난 판</small></div>
    ${opp.g ? `<div class="vs-score"><b class="mono ${opp.w > opp.g - opp.w ? 'lead' : ''}">${opp.w}</b><span>${opp.g}판</span><b class="mono ${opp.g - opp.w > opp.w ? 'lead' : ''}">${opp.g - opp.w}</b></div>
      <div class="vs-meter" role="img" aria-label="${esc(A.name)} ${opp.w}승, ${esc(B.name)} ${opp.g - opp.w}승"><i style="width:${(opp.w / opp.g) * 100}%"></i></div>` : '<p class="mut vs-none">아직 상대 팀으로 만난 적이 없어요.</p>'}
    <div class="vs-kv"><span>같은 팀일 때</span><b>${tog.g ? `${tog.g}판 ${tog.w}승 ${tog.g - tog.w}패 · <em class="${wrClass(pct(tog.w, tog.g))}">${pct(tog.w, tog.g)}%</em>` : '<span class="mut">아직 없음</span>'}</b></div>
    <div class="vs-kv"><span>같은 라인 맞상대</span><b>${lv.length ? lv.map(([l, v]) => `<span class="vs-ln">${LANE_ICON[l]}${LANE_NAME[l]} ${v.w}승 ${v.g - v.w}패</span>`).join('') : '<span class="mut">아직 없음</span>'}</b></div>${laneDuel}</section>`;
  // 지표 비교: 더 나은 쪽을 금색으로, 가운데로 모이는 막대
  const ratio = (s) => (s.kdaG ? (s.kda[0] + s.kda[2]) / Math.max(1, s.kda[1]) : null);
  const r10 = (s) => { const r = s.results.slice(-10); return r.length ? Math.round((r.filter(Boolean).length / r.length) * 100) : null; };
  const rows = [
    ['OVR', A.ovr, B.ovr, (v) => v], ['내전 MMR', Math.round(A.mmr), Math.round(B.mmr), (v) => v.toLocaleString()],
    ['승률', A.rg ? A.wr : null, B.rg ? B.wr : null, (v) => v + '%'], ['최근 10판 승률', r10(A), r10(B), (v) => v + '%'],
    ['출전', A.g, B.g, (v) => v + '판'], ['평균 KDA', ratio(A), ratio(B), (v) => v.toFixed(2)],
    ['최장 연승', A.maxStreak, B.maxStreak, (v) => v + '연승'], ['역배 승리', A.dogWins, B.dogWins, (v) => v + '번'],
  ];
  // 2026-12-16 리플레이 지표도 비교(둘 다 리플레이 경기가 있을 때): 평균 인분·킬관여·분당 딜·CS·시야·골드 비중
  const GA = agg(st, a), GB = agg(st, b);
  if (GA && GB) rows.push(
    ['평균 인분', GA.inb, GB.inb, (v) => v.toFixed(2)], ['킬 관여', GA.v.kp && GA.v.kp * 100, GB.v.kp && GB.v.kp * 100, (v) => Math.round(v) + '%'],
    ['분당 딜', GA.v.dpm, GB.v.dpm, (v) => Math.round(v).toLocaleString()], ['분당 CS', GA.v.cspm, GB.v.cspm, (v) => v.toFixed(1)],
    ['분당 시야', GA.v.vpm, GB.v.vpm, (v) => v.toFixed(2)], ['골드 비중', GA.v.goldSh && GA.v.goldSh * 100, GB.v.goldSh && GB.v.goldSh * 100, (v) => Math.round(v) + '%']);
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
  // 2026-12-16 같은 챔피언 성적: 둘 다 해 본 챔피언(판수 합 순)
  const both = Object.keys(A.champs).filter((c) => B.champs[c]?.g && A.champs[c]?.g).sort((x, y) => (B.champs[y].g + A.champs[y].g) - (B.champs[x].g + A.champs[x].g)).slice(0, 6);
  const sameCh = both.length ? `<section class="panel vs-same"><div class="ph"><b>같은 챔피언 성적</b><small class="mut">둘 다 해 본 챔피언</small></div>${both.map((c) => { const x = A.champs[c], y = B.champs[c], wx = pct(x.w, x.g), wy = pct(y.w, y.g);
    return `<div class="vs-row vs-sc"><span class="vs-v a${wx > wy ? ' win' : ''}">${wx}%<small>${x.g}판</small></span><i class="vs-bar a"><u style="width:${wx}%"></u></i><b>${champIcon(c)}<span>${esc(c)}</span></b><i class="vs-bar b"><u style="width:${wy}%"></u></i><span class="vs-v b${wy > wx ? ' win' : ''}">${wy}%<small>${y.g}판</small></span></div>`; }).join('')}</section>` : '';
  // 2026-12-16 능력치 레이더 겹쳐 보기(리그 백분위, 내 페이지 레이더와 같은 축)
  const XA = analyze(st, a).ax, XB = analyze(st, b).ax;
  const radar = (() => {
    const R = 88, cx = 120, cy = 112, n = XA.length; if (!n) return '';
    const pt = (i, v) => { const t = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(t) * R * v, cy + Math.sin(t) * R * v]; };
    const f = (v) => v.toFixed(1), rv = (p) => Math.max(0.05, (p ?? 0) / 100);
    const poly = (fn) => XA.map((_, i) => pt(i, fn(i)).map(f).join(',')).join(' ');
    return `<section class="panel vs-rad"><div class="ph"><b>능력치 레이더</b><small class="mut">리그 백분위 · 가운데 선 = 리그 평균</small></div>
      <svg viewBox="0 0 240 232" role="img" aria-label="두 선수 능력치 레이더">${[0.25, 0.5, 0.75, 1].map((k) => `<polygon class="r${k === 0.5 ? ' mid' : ''}" points="${poly(() => k)}"/>`).join('')}
      ${XA.map((_, i) => { const [x, y] = pt(i, 1); return `<line x1="${cx}" y1="${cy}" x2="${f(x)}" y2="${f(y)}"/>`; }).join('')}
      <polygon class="pb" points="${poly((i) => rv(XB[i]?.p))}"/><polygon class="pa" points="${poly((i) => rv(XA[i]?.p))}"/>
      ${XA.map((x, i) => { const [lx, ly] = pt(i, 1.2); return `<text x="${f(lx)}" y="${f(ly + 3)}" text-anchor="middle">${esc(x.label)}</text>`; }).join('')}</svg>
      <div class="vs-rk"><span class="a">${esc(A.name)}</span><span class="b">${esc(B.name)}</span></div>
      <div class="vs-rl">${XA.map((x, i) => { const p = x.p, q = XB[i]?.p; return `<span><small>${esc(x.label)}</small><b class="mono ${p != null && q != null && p > q + 4 ? 'lead' : ''}">${p == null ? '—' : Math.round(p)}</b><i>:</i><b class="mono b ${p != null && q != null && q > p + 4 ? 'lead' : ''}">${q == null ? '—' : Math.round(q)}</b></span>`; }).join('')}</div></section>`;
  })();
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
  <div class="vs-grid">${rec}${radar}${cmp}${lanes}${champs}${sameCh}</div>${games}`;
}
act('vsSel', (d, el) => { const cur = { ...VS, [d.k]: el.value }; if (cur.a === cur.b) cur[d.k === 'a' ? 'b' : 'a'] = VS[d.k]; go(`#/players/vs/${cur.a}/${cur.b}`); }); // 같은 사람을 고르면 서로 자리 바꿈
act('vsSwap', () => go(`#/players/vs/${VS.b}/${VS.a}`));
page('players', {
  css: ['players', 'gacha'], // 화면 전용 스타일(css/p-players.css) + 카드에 붙는 가챠 스킨 등급 테두리(css/p-gacha.css)
  render: (id, a, b) => (id === 'vs' ? vsView(a, b) : listView()),
  after() { // 카드 위 마우스 빛(내 페이지와 같은 효과). 한 번만 붙임
    if (spotOn || matchMedia('(hover: none)').matches) return; spotOn = true;
    document.addEventListener('pointermove', (e) => {
      if (S.page !== 'players' || e.pointerType !== 'mouse') return;
      const c = e.target.closest?.('.pcard.sc'); if (!c) return;
      const r = c.getBoundingClientRect(); c.style.setProperty('--mx', `${e.clientX - r.left}px`); c.style.setProperty('--my', `${e.clientY - r.top}px`);
    }, { passive: true });
  },
});
let spotOn = false;
act('pvView', (d) => { PV.view = d.v; refresh(); });
act('pvLane', (d) => { PV.lane = d.l || ''; refresh(); });
