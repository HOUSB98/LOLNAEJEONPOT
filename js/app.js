// 시작점 + 홈 / 랭킹 / 경기 기록 / 챔피언 화면
import { FIREBASE_CONFIG, MAINT } from './config.js';
import { col } from './core.js';
import { createStore } from './store.js';
import { cardChamp, prefetchChamps, isAdmin, sha, baseChamp, calm } from './core.js';
import { S, page, act, ddMenu, cho, esc, settings, pname, go, refresh, initShell, loadChamps, fmtDT, fmtDay, wr, wrClass, wrBar, dots, streak, laneTag, titleChips, champIcon, tileUrl, artUrl, sigChamp, toast, download, csv, needAdmin, history, flipSides, modal, closeModal, mh, ic, logo, countUp, LANES, LANE_NAME, LANE_ICON, pct } from './core.js';
import { initSocial, renderChat, renderPresence, onMeta, chatStartsOpen, online } from './social.js';
import { duoRank, dayKey, szCur, szList, szName, szShort, szNo, szMonths, normLog, SC_MAX, seasonCompute, ovrOf } from './stats.js';
import { watchDice } from './dice.js';
import { watchBoard, boardLive, boardNow } from './board.js';
import { watchAiVote } from './aivote.js';
import { orbHTML, orbMount, orbSweep, orbIdx, size as orbSize } from './home.js'; // 홈 가운데 스킨 구
import './players.js';
import './finder.js';
import './gacha.js';
import { loginGate } from './login.js';
import { loginId } from './core.js';
import { ntSync } from './mknote.js'; // 내 알림(라인 추첨 결과 등): 내 알림 문서 하나만 구독, 오른쪽 위 종 버튼
import { lazyPage, lazyCss, preloadCss, szReset, swipeZone, swiping, recapSeason, recapYear, gname, szStats } from './core.js';
// 자주 안 쓰는 화면은 들어갈 때 받는다(그 화면 전용 스타일 css/p-*.css 도 함께). 접속 후 한가할 때 미리 받아 두므로 보통은 기다림 없이 열린다.
const LAZY_GET = [
  lazyPage('replay', () => Promise.all([import('./replay.js'), lazyCss('replay')]).then(([m]) => m), ['matchReplay']),
  lazyPage('auction', () => Promise.all([import('./auction.js'), lazyCss('auction')]).then(([m]) => m)),
  lazyPage('admin', () => Promise.all([import('./admin.js'), lazyCss('admin'), lazyCss('gacha')]).then(([m]) => m), ['slOpen']), // 관리 > 가챠 표시도 p-gacha
  lazyPage('scores', () => Promise.all([import('./scores.js'), lazyCss('scores')]).then(([m]) => m)),
  lazyPage('lrank', () => Promise.all([import('./lrank.js'), lazyCss('lrank')]).then(([m]) => m)), // 라인 등수 매기기(2026-12-15)
  lazyPage('maker', () => Promise.all([import('./maker.js'), lazyCss('maker')]).then(([m]) => m)),
  lazyPage('me', () => Promise.all([import('./me.js'), lazyCss('me'), lazyCss('gacha')]).then(([m]) => m)), // 내 페이지 = 스카우팅 리포트(카드 꾸미기 창은 p-gacha)
  lazyPage('recap', () => Promise.all([import('./recap.js'), lazyCss('recap')]).then(([m]) => m)),
  ...['xmas', 'xmasbag', 'xmasset'].map((p) => lazyPage(p, () => Promise.all([import('./xevent.js'), lazyCss('xevent')]).then(([m]) => m))),
];
setTimeout(() => (window.requestIdleCallback || setTimeout)(() => LAZY_GET.forEach((g) => g().catch(() => {}))), 6000);
import { watchPosts, postsChanged } from './talk.js';
import { votesChanged, votePop } from './vote.js';
import { xmasOn, SEASON } from './season.js';
import { kakaoBtn } from './kakao.js';
import { perf } from './scout.js'; // 경기 상세 분석·리그 메타(2026-12-16)
import { champInfo, ciReset } from './chinfo.js'; // 챔피언 창: 내전 빌드·LOL.PS 추천(2026-12-17)
import { LANE_COLOR } from './core.js';
import { item as itemInfo, itemImg as ddItem, runeImg, itemsReady } from './ddata.js'; // 카카오톡 공유 버튼(경기 상세)
import { mountRecruit, onRecruit, recruitInfo } from './recruit.js'; // 오늘 내전 모집(시간·참가 인원·카톡) // 크리스마스·새해 장식 코드는 시즌에만 받는다

const num = (v, cls = '') => `<td class="num ${cls}">${v}</td>`;
export function stat(icon, label, value, sub, tone = '') {
  const n = typeof value === 'number';
  return `<div class="stat ${tone}"><i class="st-ic">${ic(icon)}</i>${ic(icon, 'wm')}<small>${label}</small><b class="mono" ${n ? `data-count="${value}"` : ''}>${n ? value.toLocaleString() : value}</b><span>${sub || ''}</span></div>`;
}

// ---------- 홈 ----------
// 최근 7일 안에 바뀐 라인 점수를 공지 맨 위에 보여 준다(같은 선수·라인은 처음 값 → 마지막 값으로 묶는다)
function scoreChg() {
  const items = normLog(S.store.data.meta?.scorelog?.items), since = Date.now() - 7 * 864e5, by = new Map();
  for (const x of items) {
    if (!x || +x.at < since || !S.st.P[x.pid]) continue;
    const k = x.pid + ':' + x.lane, o = by.get(k);
    if (o) { o.to = x.to; o.at = x.at; } else by.set(k, { ...x });
  }
  return [...by.values()].filter((x) => x.from !== x.to).sort((a, b) => b.at - a.at);
}
// 홈 첫 화면 머리 줄 '점수 변동' 칩(2026-12-15): 최근 7일 안에 라인 점수가 바뀌었으면 보임. 점수 변동 화면을 아직 안 봤으면 NEW 점이 깜빡
function scChip() {
  const ch = scoreChg(); if (!ch.length) return '';
  const up = ch.filter((x) => x.to > x.from).length, dn = ch.length - up, ppl = new Set(ch.map((x) => x.pid)).size;
  let seen = 0; try { seen = +localStorage.getItem('naejeon:scseen') || 0; } catch {}
  const nw = seen < ch[0].at;
  return `<a class="hm-sz hm-sc${nw ? ' new' : ''}" href="#/scores" title="최근 7일 라인 점수 변경 ${ppl}명 · ${ch.length}건 · 누르면 점수 변동 화면">${nw ? '<i class="hm-scd" aria-label="새 변경"></i>' : ''}${ic('scores')}<b>점수 변동</b><em>${up ? `<u class="up">▲${up}</u>` : ''}${dn ? `<u class="dn">▼${dn}</u>` : ''}</em></a>`;
}
// 점수 변동 안내 창(2026-12-15): 들어왔을 때 최근 3일 안에 라인 점수가 바뀌었으면 짧은 안내 창을 한 번 띄운다.
// 이 기기에서 같은 변경을 이미 봤거나(naejeon:scpop = 마지막으로 띄운 변경 시각) 점수 변동 화면을 이미 봤으면 띄우지 않음. X·바깥·Esc로 그냥 닫힘
let scPopT = 0;
function scorePop() {
  if (scPopT) return;
  let tries = 0;
  scPopT = setInterval(() => {
    if (++tries > 240) { clearInterval(scPopT); scPopT = 0; return; }
    if (document.getElementById('splash') || document.body.classList.contains('np-locked') || document.getElementById('np-closed') || document.getElementById('modal').classList.contains('on') || document.getElementById('pause')?.classList.contains('on')) return;
    clearInterval(scPopT); scPopT = 0;
    if (S.page === 'auction' || S.page === 'scores' || S.page === 'admin') return; // 관리 화면에서 점수를 고치는 중에는 띄우지 않음
    const since = Date.now() - 3 * 864e5, ch = scoreChg().filter((x) => +x.at >= since); if (!ch.length) return;
    let seen = 0; try { seen = Math.max(+localStorage.getItem('naejeon:scpop') || 0, +localStorage.getItem('naejeon:scseen') || 0); localStorage.setItem('naejeon:scpop', String(ch[0].at)); } catch { return; }
    if (seen >= ch[0].at) return;
    const d = new Date(ch[0].at), row = (x) => `<li class="${x.to > x.from ? 'up' : 'dn'}"><b>${esc(pname(x.pid))}</b><span>${LANE_ICON[x.lane] || ''} ${LANE_NAME[x.lane]}</span><em class="mono">${x.from} → ${x.to} ${x.to > x.from ? '▲' : '▼'}</em></li>`;
    modal(`${mh('점수 변동 안내')}<div class="scpop"><p>${d.getMonth() + 1}/${d.getDate()} 라인 점수가 바뀌었어요.</p><ul>${ch.slice(0, 5).map(row).join('')}</ul>${ch.length > 5 ? `<p class="sm mut">외 ${ch.length - 5}건</p>` : ''}<a class="btn gold block" href="#/scores" data-a="close">${ic('scores')} 점수 변동 보기</a></div>`, 'scpop-w');
  }, 500);
}
// 내 페이지 개편 공지 창(2026-12-16 ~ 12-18, 2일): 접속(탭)마다 한 번. '다시 보지 않기'를 체크하고 닫으면 이 기기에서는 끝(localStorage). 저장·DB 쓰기 없음
// 로딩 창·다른 창(점수 변동 안내 등)이 닫힐 때까지 기다리고, 경매·관리 화면에서는 띄우지 않는다
const ME_POP = { k: 'naejeon:pop:me-1216', from: Date.parse('2026-12-16T00:00:00+09:00'), to: Date.parse('2026-12-18T18:00:00+09:00') };
function mePop() {
  const now = Date.now(); if (now < ME_POP.from || now > ME_POP.to) return;
  try { if (localStorage.getItem(ME_POP.k) || sessionStorage.getItem(ME_POP.k)) return; } catch { return; }
  let n = 0;
  const t = setInterval(() => {
    if (++n > 240) return clearInterval(t);
    if (document.getElementById('splash') || document.body.classList.contains('np-locked') || document.getElementById('np-closed') || document.getElementById('modal').classList.contains('on') || document.getElementById('pause')?.classList.contains('on')) return;
    if (S.page === 'auction' || S.page === 'admin') return;
    clearInterval(t);
    try { sessionStorage.setItem(ME_POP.k, '1'); } catch {}
    const li = [
      ['rank', '세부 등급', '승률·플레이 지표·핵심 스탯·주 라인 지표를 S~D로 매겨요. 판수가 적으면 리그 평균 쪽으로 보정해서, 몇 판 운 좋게 이긴 것만으로 S가 나오지 않아요.'],
      ['scale', '실력 대비 결과', '경기 전 팀 전력으로 본 기대 승수와 실제 승수를 비교해요. 운으로 설명되는 범위를 넘으면 실력이에요.'],
      ['search', '눌러서 자세히', '등급 줄이나 레이더 꼭짓점을 누르면 계산 방법·리그 평균·리그 최고·순위·최근 추세가 떠요.'],
      ['players', '맞라인 상대 수준', '강한·비슷한·약한 상대로 나눠 라인전과 승률을 보여 주고, 상대가 강했던 만큼 등급을 보정해요.'],
      ['champs', '챔피언 리포트', '챔피언마다 등급·승률·인분·최근 5판과 평소의 나와 비교한 한 줄 평을 보여 줘요.'],
      ['swap', '다른 선수와 겹쳐 보기', '친구를 골라 등급표·레이더에 겹쳐서 바로 비교할 수 있어요.'],
      ['mega', '분석 리포트', '강점·약점·처방전·승리 공식을 내전 기록으로 자동으로 써 주고, 내전이 끝날 때마다 새로 써요.'],
    ];
    modal(`<div class="mep"><div class="mep-glow" aria-hidden="true"></div><small class="mep-k mono">NOTICE · SCOUTING REPORT</small>
      <h2>내 페이지가 새로워졌어요</h2><p class="mep-lead">내전 기록으로 내 실력을 객관적으로 볼 수 있는 <b>스카우팅 리포트</b>로 바뀌었어요.</p>
      <ul>${li.map(([i, t, b], k) => `<li style="--i:${k}"><span>${ic(i)}</span><div><b>${t}</b><p>${b}</p></div></li>`).join('')}</ul>
      <label class="mep-no"><input type="checkbox" id="mep-no"> 다시 보지 않기</label>
      <div class="row mep-b"><button class="btn" data-a="mePopClose">닫기</button><button class="btn gold" data-a="mePopGo">${ic('user')} 내 페이지 보기</button></div></div>`, 'mep-w');
  }, 500);
}
const mePopDone = () => { try { if (document.getElementById('mep-no')?.checked) localStorage.setItem(ME_POP.k, '1'); } catch {} };
act('mePopClose', () => { mePopDone(); closeModal(); });
act('mePopGo', () => { mePopDone(); closeModal(); go('#/me'); });
function scoreNotice(add) {
  const ch = scoreChg();
  if (!ch.length) return;
  const one = (x) => `${esc(pname(x.pid))} ${LANE_NAME[x.lane]} ${x.from}→${x.to}${x.to > x.from ? '▲' : '▼'}`;
  const ppl = new Set(ch.map((x) => x.pid)).size, last = new Date(ch[0].at);
  const when = `${last.getMonth() + 1}/${last.getDate()}`;
  add('UPDATE', 'gold', ch.length === 1 ? `라인 점수 변경 — ${one(ch[0])}` : `라인 점수 변경 — ${ppl}명 · ${ch.length}건`,
    `${ch.length > 1 ? `${ch.slice(0, 6).map(one).join(', ')}${ch.length > 6 ? ` 외 ${ch.length - 6}건` : ''}. ` : ''}${when}에 바뀌었고, 예상 승률과 팀 밸런스에 바로 반영됩니다.`, '#/scores');
}
function notices() {
  const st = S.st, x = st.sum, out = [], P = st.P;
  const add = (tag, tone, title, body, href = '') => out.push({ tag, tone, title, body, href }); // href: 누르면 갈 화면(2026-11-30)
  const pl = (s) => (s?.id ? `#/me/${encodeURIComponent(s.id)}` : '#/players');
  if (settings().notice) add('공지', 'gold', esc(settings().notice.split('\n')[0]), esc(settings().notice.split('\n').slice(1).join(' ')));
  scoreNotice(add);
  if (!x.n) { add('안내', 'blue', '첫 경기를 기록해 보세요', '팀 구성하기에서 라인업을 짜고 결과를 저장하면 통계가 자동으로 쌓입니다.', '#/today'); return out; }
  const ws = x.winStreak, ls = x.loseStreak;
  if (ws?.cur >= 3) add('HOT', 'red', `${esc(ws.name)}, 파죽의 ${ws.cur}연승`, `막을 자가 없습니다. 현재 승률 ${ws.wr}% · MMR ${Math.round(ws.mmr)}. 다음 내전에서 이 기세를 꺾을 팀이 나올까요?`, pl(ws));
  if (ls?.cur <= -3) add('ALERT', 'purple', `${esc(ls.name)}, ${-ls.cur}연패의 늪`, `반등이 절실합니다. 최근 5판 ${ls.recent.filter(Boolean).length}승 ${ls.recent.length - ls.recent.filter(Boolean).length}패. 다음 판은 주라인 배정을 추천합니다.`, pl(ls));
  if (st.lastDay) {
    const mvp = [...st.list].filter((s) => s.today.g).sort((a, b) => b.today.w - a.today.w || a.today.g - b.today.g)[0];
    add('REPORT', 'blue', `${fmtDay(st.lastDay).slice(5)} 내전 결산 — ${x.lastDayN}경기`, mvp ? `최다 승리는 ${esc(mvp.name)} (${mvp.today.w}승 ${mvp.today.g - mvp.today.w}패). 누적 ${x.n}경기, 내전 ${x.days}일차입니다.` : '', '#/matches');
  }
  if (x.best10) add('RANK', 'gold', `승률 1위 ${esc(x.best10.name)} — ${x.best10.wr}%`, `10판 이상 출전자 기준. ${x.best10.g}판 ${x.best10.w}승 ${x.best10.g - x.best10.w}패로 리그 정상을 지키고 있습니다.`, pl(x.best10));
  const duo = duoRank(st, 5, 1).top[0];
  if (duo) { const [a, b] = duo.ids; duo.r = duo.w / duo.g; add('SYNERGY', 'teal', `최강 듀오 ${pname(a)} + ${pname(b)}`, `함께한 ${duo.g}판에서 승률 ${Math.round(duo.r * 100)}%. 같은 팀이 되면 경계 대상 1순위입니다.`, pl(P[a])); }
  const tc = st.champs[0];
  if (tc) { const safe = st.champs.filter((c) => c.g >= 3 && c.w === c.g)[0]; add('META', 'blue', `최다 픽 ${esc(tc.name)} (${tc.g}회)${safe ? ` · 불패 카드 ${esc(safe.name)}` : ''}`, safe ? `${esc(safe.name)}는 ${safe.g}전 전승. 피어리스에서 먼저 가져가는 팀이 유리합니다.` : `${esc(tc.name)}의 승률은 ${pct(tc.w, tc.g)}%입니다. 인기와 성적은 별개일 수 있습니다.`, '#/champs'); }
  const bw = pct(x.blueW, x.n);
  if (x.n >= 8 && (bw >= 60 || bw <= 40)) add('META', 'blue', `${bw >= 60 ? '블루' : '레드'} 진영 강세 — 승률 ${bw >= 60 ? bw : 100 - bw}%`, `${x.n}경기 중 블루 ${x.blueW}승, 레드 ${x.redW}승. 진영 선택이 승부에 영향을 주고 있습니다.`, '#/matches');
  if (x.hit !== null) add('DATA', 'teal', `승부 예측 적중률 ${x.hit}%`, `라인 점수 기반 예상과 실제 결과를 비교한 수치입니다. 팀 밸런스 지수 ${x.balance}%, 업셋 ${x.upsets}회.`, '#/matches');
  const topM = [...st.list].filter((s) => s.g >= 5).sort((a, b) => b.mmr - a.mmr)[0];
  if (topM) add('RANK', 'gold', `내전 MMR 1위 ${esc(topM.name)} — ${Math.round(topM.mmr).toLocaleString()}`, `5판 이상 출전자 기준입니다. 시작 MMR ${topM.mmrInit}에서 ${topM.mmr >= topM.mmrInit ? '+' : ''}${Math.round(topM.mmr - topM.mmrInit)}.`, pl(topM));
  const rookies = st.list.filter((s) => s.g >= 1 && s.g <= 4), ghosts = st.list.filter((s) => !s.g);
  if (rookies.length || ghosts.length) add('ROSTER', 'purple', `신예 ${rookies.length}명 · 미데뷔 ${ghosts.length}명`, `${rookies.length ? `${rookies.slice(0, 4).map((s) => esc(s.name)).join(', ')} — 표본이 쌓이는 중입니다. ` : ''}${ghosts.length ? '아직 한 판도 뛰지 않은 소환사가 데뷔를 기다립니다.' : ''}`, '#/players');
  return out;
}
// 홈 배너: 내전에 나온 챔피언(적으면 전체)의 일러스트를 순서를 섞어 차례로 보여 준다.
// 크리스마스 시즌(시즌 장식 ON)에는 겨울·크리스마스 스킨 일러스트로 바꾼다. 항목: { url, cap }
const HERO_KEY = 'naejeon:herofirst'; // 다음 접속 때 처음 보여 줄 배너 그림 { url, cap, xm } (index.html 이 미리 받는다)
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
// 크리스마스·겨울 스킨 목록(챔피언 id, 스킨 번호, 스킨 이름). 예전에는 시즌마다 후보 챔피언 50명의 패치 데이터를 하나씩 받아(요청 50번)
// 스킨 이름으로 찾았는데, 거의 바뀌지 않는 목록이라 미리 정리해 둔다(2026-11, 패치 16.23 기준. 크로마는 일러스트가 없어 뺌).
// 새 겨울 스킨이 나오면 여기에 한 줄 추가. 그림을 못 받는 항목은 구에서 자동으로 숨긴다(home.js)
const XMAS_SKINS = [['Braum', 10, '산타 브라움'], ['Corki', 2, '얼음 썰매 코르키'], ['Draven', 12, '산타 드레이븐'], ['Gragas', 3, '산타 그라가스'], ['Heimerdinger', 4, '눈사람 하이머딩거'],
  ['Karma', 6, '겨울 동화 카르마'], ['Lulu', 4, '겨울 동화 룰루'], ['MasterYi', 17, '눈사람 마스터 이'], ['Neeko', 1, '겨울 동화 니코'], ['Nidalee', 1, '눈토끼 니달리'],
  ['Nunu', 2, '산타작업실 누누와 윌럼프'], ['Orianna', 5, '겨울 동화 오리아나'], ['Poppy', 14, '눈꽃사슴 뽀삐'], ['Shaco', 3, '호두까기 샤코'], ['Sivir', 6, '눈꽃 시비르'],
  ['Sona', 3, '고요한 밤 소나'], ['Soraka', 9, '겨울 동화 소라카'], ['Veigar', 7, '나쁜 산타 베이가'], ['Zilean', 1, '산타 질리언'],
  ['Nami', 69, '겨울 동화 나미'], ['Volibear', 38, '눈싸움 대장 볼리베어'], ['Yorick', 59, '산타 요릭']]; // 16.24 추가
// 새로 나온 스킨(홈 구에서 먼저·'NEW SKIN' 표시, until까지). 패치마다 그림(centered)이 있는 스킨만 한 줄씩. 불멸의 영웅 등 그림 없는 스킨은 뺌
const NEW_SKINS = { until: Date.parse('2027-01-08T00:00:00+09:00'), list: [['Nami', 69, '겨울 동화 나미'], ['Volibear', 38, '눈싸움 대장 볼리베어'], ['Yorick', 59, '산타 요릭'], ['Riven', 73, '승리의 리븐'],
  ['Neeko', 50, '귀염둥이 카페 니코'], ['Zoe', 45, '귀염둥이 카페 조이'], ['Sona', 77, 'DJ 소나 얼티밋 리믹스']] };
const XM = { list: null, busy: false };
try { localStorage.removeItem('naejeon:xmasskins'); } catch {} // 예전 방식의 기기 저장 목록 정리
// 크리스마스 스킨 목록: 챔피언 목록(S.champs)에 있는 챔피언만 [챔피언 이름, id, 번호, 스킨 이름]으로. 받는 것 없음
async function xmasSkins() {
  if (XM.list || !S.champs.length) return XM.list;
  const byId = Object.fromEntries(S.champs.map((c) => [c.id, c.name]));
  const found = XMAS_SKINS.filter(([id]) => byId[id]).map(([id, num, name]) => [byId[id], id, num, name]);
  if (found.length >= 3) XM.list = found;
  return XM.list;
}
const xmasArt = (id, num) => `https://ddragon.leagueoflegends.com/cdn/img/champion/centered/${id === 'Fiddlesticks' ? 'FiddleSticks' : id}_${num}.jpg`;
// 배너 그림(장당 100~200KB)은 PC 20장(예전 40장 → 오래 켜 두면 수 MB), 휴대폰·가벼운 모드·데이터 절약 모드는 10장만 돌린다. 한 번 받은 그림은 브라우저에 남아 다시 받지 않는다.
// 라인별 챔피언 기록: 경기 기록의 챔피언 칸 순서(탑→서폿)로 라인을 나눈다
function laneChamps(st = S.st) {
  const by = Object.fromEntries(LANES.map((l) => [l, {}]));
  st.matches.forEach((m) => ['blue', 'red'].forEach((side) => (m.champs?.[side] || []).forEach((c, i) => {
    if (!c || !LANES[i]) return;
    const o = (by[LANES[i]][c] ||= { name: c, g: 0, w: 0 });
    o.g++; if (m.winner === side) o.w++;
  })));
  return by;
}
// 한 라인의 챔피언 목록에 티어와 표시(OP·꿀벌)를 붙인다.
//   OP  : 3픽 이상 + 1티어(보정 승률+선택 빈도 64점 이상) 중 점수 상위, 라인별 최대 3개
//   꿀벌: OP가 아닌 챔피언 중 2픽 이상 + 승률 50% 이상 + 3티어 이내, 점수 상위, 라인별 최대 5개 (무난하게 쓰기 좋은 픽)
// 같은 통계(st)·라인이면 한 번만 계산해 기억한다(챔피언 화면 '전체' 탭은 다섯 라인을 모두 훑어서, 열 때마다 경기 기록을 다섯 번 돌았다).
// 통계가 다시 계산되면 st가 새 객체라 저절로 새로 계산. 받은 목록은 읽기만 한다
const LTL = new WeakMap();
function laneTierList(lane, st = S.st) {
  let m = LTL.get(st); if (!m) LTL.set(st, (m = new Map()));
  if (!m.has(lane)) m.set(lane, laneTierList0(lane, st));
  return m.get(lane);
}
function laneTierList0(lane, st) {
  const list = Object.values(laneChamps(st)[lane]).sort((a, b) => b.g - a.g || b.w - a.w), maxG = Math.max(1, ...list.map((c) => c.g));
  list.forEach((c) => { c.tier = tierOf(c, maxG); c.v = tierVal(c, maxG); });
  const byV = [...list].sort((a, b) => b.v - a.v || b.g - a.g);
  byV.filter((c) => c.g >= 3 && c.tier === 1).slice(0, 3).forEach((c) => (c.mark = 'op'));
  byV.filter((c) => !c.mark && c.g >= 2 && c.w * 2 >= c.g && c.tier <= 3).slice(0, 5).forEach((c) => (c.mark = 'bee'));
  return list;
}
const BEE = '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="8" cy="8" rx="4.6" ry="3" transform="rotate(-28 8 8)" fill="#eaf6ff" opacity=".92"/><ellipse cx="16" cy="8" rx="4.6" ry="3" transform="rotate(28 16 8)" fill="#eaf6ff" opacity=".92"/><ellipse cx="12" cy="14" rx="5.2" ry="6.4" fill="#ffc531"/><path d="M7.4 11.6h9.2M6.9 14.6h10.2M8 17.6h8" stroke="#2a1a05" stroke-width="1.9" stroke-linecap="round"/><circle cx="10.2" cy="9.6" r=".9" fill="#2a1a05"/><circle cx="13.8" cy="9.6" r=".9" fill="#2a1a05"/></svg>';
const markHtml = (c) => (c.mark === 'op' ? '<i class="mk op" title="OP · 내전에서 성능이 검증된 픽"><u>OP</u></i>' : c.mark === 'bee' ? `<i class="mk bee" title="꿀픽 · 무난하게 쓰기 좋은 픽">${BEE}</i>` : '');
function tierRows(list, { all = false, pctOn = false } = {}) {
  const rows = [1, 2, 3, 4, 5].map((t) => [t, list.filter((c) => c.tier === t)]).filter(([, cs]) => all || cs.length);
  return rows.map(([t, cs]) => `<div class="trow t${t}"><b><span>${t}</span><small>TIER</small></b><div>${cs.map((c) => `<span class="tc ${c.mark || ''}" data-a="chPop" data-n="${esc(c.name)}" title="${esc(c.name)} · ${c.g}픽 ${c.w}승 · ${pct(c.w, c.g)}%${c.mark === 'op' ? ' · OP' : c.mark === 'bee' ? ' · 꿀픽' : ''}"><span class="tcp">${champIcon(c.name)}${markHtml(c)}</span><small>${esc(c.name)}</small>${pctOn ? `<em class="mono">${pct(c.w, c.g)}%</em>` : ''}</span>`).join('') || '<em class="mut sm">해당 없음</em>'}</div></div>`).join('');
}
const today = () => { const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
const laneSeg = (cur, a, withAll) => `<div class="seg full lseg">${withAll ? `<button class="${cur === 'all' ? 'on' : ''}" data-a="${a}" data-l="all"><span>전체</span></button>` : ''}${LANES.map((l) => `<button class="${cur === l ? 'on' : ''}" data-a="${a}" data-l="${l}" title="${LANE_NAME[l]}">${LANE_ICON[l]}<span>${LANE_NAME[l]}</span></button>`).join('')}</div>`;
// 홈 연말 결산 띠: 11/20 ~ 1/31, 그해 경기가 있을 때만(누르면 #/recap)
// 홈 시즌 띠: 이번 시즌 이름·남은 날·현재 1위. 시즌 마지막 7일은 '종료 n일 전', 새 시즌 첫 7일은 지난 시즌 1위를 알려 준다
// 새 시즌 첫날(시작부터 24시간): 시즌 띠 대신 지난 시즌 최종 결과(1~3위·MVP·최다 출전). 누르면 랭킹의 지난 시즌 순위
const FIN_MS = 864e5;
const szFin = () => { const list = szList(); if (!list[1]) return null; if (Date.now() - szStats(list[0]).a >= FIN_MS) return null; const pv = szStats(list[1]); return pv.ranked.length ? pv : null; };
act('szFin', (d) => { LB.sz = d.v; LB.view = 'all'; LB.sort = 'srk'; LB.dir = -1; });
// 시즌이 바뀌는 순간(1·4·7·10월 1일 새벽 6시) 열어 둔 화면도 새 시즌으로: 시즌 통계 기억을 비우고(끝난 시즌 표시·배지) 다시 그린다.
// 랭킹·챔피언의 '이번 시즌' 선택은 그대로 새 시즌을 가리킨다. 첫날 결과 칸이 끝날 때(24시간)도 홈을 다시 그림. 읽기·쓰기 없음
let szWas = szCur(), finWas = null;
setInterval(() => {
  if (!S.st) return;
  const k = szCur(), turned = k !== szWas;
  if (turned) { szWas = k; szReset(); }
  const fin = !!(S.st.matches.length && szFin()), finChanged = finWas !== null && fin !== finWas; finWas = fin;
  if ((turned && ['home', 'rank', 'champs', 'players'].includes(S.page)) || (finChanged && S.page === 'home')) refresh();
}, 30e3);
// 챔피언을 누르면 작은 창: 누가 몇 판 했고 각자 승률은 몇 %인지. 이미 계산된 통계(선수별 챔피언 기록)만 써서 읽기·쓰기 0
// 챔피언 화면에서 시즌을 골랐으면 그 시즌 기록으로. PC는 누른 자리 옆 작은 창, 휴대폰은 아래 창
function chPopHTML(name, full = false) { // full: 큰 챔피언 창(선수를 누르면 오른쪽에 그 선수 기록, 2026-12-17)
  const st = S.page === 'champs' && CH.sz !== 'all' ? szStats(CH.sz === 'cur' ? szCur() : CH.sz).st : S.st;
  const rows = st.list.map((s) => ({ s, v: s.champs?.[name] })).filter((x) => x.v?.g).sort((a, b) => b.v.g - a.v.g || b.v.w - a.v.w);
  const g = rows.reduce((a, x) => a + x.v.g, 0), w = rows.reduce((a, x) => a + x.v.w, 0);
  return `<div class="chp-h">${champIcon(name, 'sm')}<b>${esc(name)}</b><small>${g ? `${g}판 · 승률 ${pct(w, g)}%` : '기록 없음'}${S.page === 'champs' && CH.sz !== 'all' ? ` · ${szShort(CH.sz === 'cur' ? szCur() : CH.sz)}` : ''}</small>${S.page === 'home' ? `<button class="btn xs ghost chp-more" data-a="chFull" data-n="${esc(name)}">빌드·룬 자세히</button>` : ''}</div>
    ${rows.length ? `<ol class="chp-l">${rows.map(({ s, v }) => `<li>${full ? `<button class="chp-who" data-a="ciWho" data-id="${esc(s.id)}" title="${esc(s.name)}의 ${esc(name)} 빌드 보기">` : `<a href="#/me/${encodeURIComponent(s.id)}">`}${champIcon(sigChamp(s), 'face')}<span>${gname(s.id, s.name)}</span>${full ? '</button>' : '</a>'}<b class="mono">${v.g}판</b><em class="mono ${wrClass(Math.round((v.w / v.g) * 100))}">${pct(v.w, v.g)}%</em><small class="mono">${v.w}승 ${v.g - v.w}패</small></li>`).join('')}</ol>` : '<p class="mut sm">이 챔피언을 한 사람이 아직 없어요.</p>'}`;
}
function chPopClose() { document.getElementById('chpop')?.remove(); }
// 2026-12-17 챔피언 창(챔피언 화면 등): 왼쪽 '누가 썼나' + 오른쪽 챔피언 정보(내전 기록 빌드 · LOL.PS 추천 룬·스펠·듀오). 홈의 작은 창은 그대로 두고 '자세히'로 이 창을 연다
function chFull(n) {
  chPopClose(); ciReset();
  const ln = S.page === 'champs' && CH.lane !== 'all' ? CH.lane : '';
  modal(`${mh('챔피언 정보')}<div class="chp-m"><div class="chp">${chPopHTML(n, true)}</div><div class="chp-ci">${champInfo(n, ln)}</div></div>`, 'chp-sheet chp-wide');
}
act('chFull', (d) => chFull(d.n));
act('chPop', (d, el) => {
  if (!d.n) return;
  if (S.page !== 'home' || innerWidth <= 860) return chFull(d.n);
  const was = document.getElementById('chpop'); chPopClose(); if (was && was.dataset.n === d.n) return; // 같은 챔피언을 다시 누르면 닫기
  const box = document.createElement('div'); box.id = 'chpop'; box.className = 'chp'; box.dataset.n = d.n; box.dataset.y = scrollY; box.setAttribute('role', 'dialog'); box.innerHTML = chPopHTML(d.n);
  document.body.appendChild(box);
  const r = el.getBoundingClientRect(), bw = box.offsetWidth, bh = box.offsetHeight;
  box.style.left = Math.max(8, Math.min(r.left + r.width / 2 - bw / 2, innerWidth - bw - 8)) + 'px';
  box.style.top = (r.bottom + 6 + bh < innerHeight - 8 ? r.bottom + 6 : Math.max(8, r.top - bh - 6)) + 'px';
});
document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('#chpop,[data-a=chPop]')) chPopClose(); }, true);
addEventListener('keydown', (e) => { if (e.key === 'Escape') chPopClose(); });
addEventListener('hashchange', chPopClose); addEventListener('scroll', () => { const p = document.getElementById('chpop'); if (p && Math.abs(scrollY - +p.dataset.y) > 60) chPopClose(); }, { passive: true }); // 화면을 실제로 굴렸을 때만(부드러운 스크롤이 남아 있어도 바로 닫히지 않게)
// ---------- 홈(2026-12-11 개편) ----------
// 한 화면(스크롤 없음): 머리 줄(로고·시즌·접속) · 왼쪽 '오늘의 내전' · 가운데 스킨 구(js/home.js) · 오른쪽 '지난 경기' · '지금 할 일' 버튼 · 공지 한 줄.
// 칸마다 data-k를 달아 바뀐 칸만 다시 그린다(구·배경은 그대로 돌고, 참가·경기 저장 같은 실시간 변화는 그 칸만 바뀌며 연출).
// 예전 홈의 숫자 4칸·폼·챔피언 티어·명예의 전당·POWER RANKING·최근 경기 목록은 랭킹·챔피언·경기 기록 화면에 있어 홈에서 뺐다.
const HM = { items: null, ikey: '', bg0: null, cap: null, ntI: 0, ntT: 0, actK: '', rc: null, dots: null, last: null, onN: -1, onT: 0 };
const homeSmall = () => matchMedia('(max-width: 860px), (pointer: coarse)').matches || !!navigator.connection?.saveData;
// 구에 붙일 스킨: 선수들이 고른 대표 스킨 → 내전에 나온 챔피언(많이 쓴 순) → 나머지 챔피언. 크리스마스 시즌엔 겨울 스킨을 앞에.
// 한 번 정하면 화면이 바뀌어도 그대로(구가 다시 그려지지 않게). 휴대폰 22개 · 가벼운 모드 16개 · PC 32개(스킨 그림 한 장 약 40KB, 한 번 받으면 브라우저에 남음)
function orbList() {
  const lt = document.body.classList.contains('lite'), xm = xmasOn() && !!XM.list, key = `${xm}|${homeSmall()}|${lt}`;
  if (HM.items && HM.ikey === key) return HM.items;
  if (!S.champs.length) return [];
  const n = lt ? 16 : homeSmall() ? 22 : 32, out = [], seen = new Set();
  const add = (x) => { if (out.length < n && x.art && !seen.has(x.cap)) { seen.add(x.cap); out.push(x); } };
  if (Date.now() < NEW_SKINS.until) { const byId = Object.fromEntries(S.champs.map((c) => [c.id, c.name])); shuffle(NEW_SKINS.list).forEach(([id, num, cap]) => byId[id] && add({ art: xmasArt(id, num), cap, n: byId[id], sk: true, nw: true })); }
  if (xm) shuffle(XM.list).forEach(([name, id, num, cap]) => add({ art: xmasArt(id, num), cap, n: name, sk: true, xm: true }));
  const one = (name) => S.champBy[name] && add({ art: artUrl(name), cap: name, n: baseChamp(name), sk: !!S.champBy[name].base });
  shuffle(S.st.list.map((s) => sigChamp(s))).forEach(one);
  S.st.champs.filter((c) => c.g).forEach((c) => one(c.name));
  shuffle(S.champs.map((c) => c.name)).forEach(one);
  HM.ikey = key; HM.items = shuffle(out);
  return HM.items;
}
// 배경: 지난 접속 때 골라 둔 그림(index.html 이 미리 받음)으로 시작 → 구의 주인공 스킨이 바뀔 때마다 그 일러스트로
function homeBg0() {
  if (HM.bg0 !== null) return HM.bg0;
  try { const r = JSON.parse(localStorage.getItem(HERO_KEY) || 'null'); HM.bg0 = r?.url && /^https:\/\/ddragon\.leagueoflegends\.com\//.test(r.url) ? r.url : ''; } catch { HM.bg0 = ''; }
  return HM.bg0;
}
// 구의 주인공이 바뀌면(9초마다·누를 때) 이름표를 바꾸고, 다음 접속 첫 배경으로 기억
function homePick(it, user) {
  const c = document.querySelector('#main .hm-cap'); if (!c || !it) return;
  HM.cap = it;
  c.dataset.n = S.champBy[it.n] ? it.n : '';
  c.querySelector('small').textContent = it.nw ? 'NEW SKIN' : it.sk ? (xmasOn() ? 'HOLIDAY SKIN' : 'SKIN') : 'CHAMPION';
  c.classList.toggle('nw', !!it.nw);
  c.querySelector('b').textContent = it.cap;
  c.classList.remove('sw'); void c.offsetWidth; c.classList.add('sw');
  c.classList.toggle('go', !!c.dataset.n);
  sideFill(it);
  if (!user) try { localStorage.setItem(HERO_KEY, JSON.stringify({ url: it.art, cap: it.cap, xm: xmasOn() })); } catch {}
}
// ---- 머리 줄 ----
const szLeft = (ss) => Math.max(1, Math.ceil((ss.b - Date.now()) / 864e5));
function szChip() {
  if (!S.st.matches.length) return '';
  const fin = szFin(); if (fin) return `<a class="hm-sz sz-home sz-fin" href="#/rank" data-a="szFin" data-v="${fin.k}" title="지난 시즌 최종 순위 보기"><i>🏁</i><b>${szName(fin.k)}</b><em>최종 결과</em></a>`;
  const k = szCur(), ss = szStats(k), left = szLeft(ss);
  return `<a class="hm-sz sz-home${left <= 7 ? ' end' : ''}" href="#/rank" data-a="szHome" title="시즌 순위 보기"><i>${left <= 7 ? '⏳' : '🏆'}</i><b>${szName(k)}</b><em>${left <= 7 ? `종료 D-${left}` : `남은 ${left}일`}</em></a>`;
}
// 시즌·연말 결산 소식(예전 홈 띠)은 공지 한 줄 맨 앞으로
function homeNotes() {
  const out = [], st = S.st;
  if (st.matches.length) {
    const fin = szFin();
    if (fin) out.push({ tag: 'SEASON', tone: 'gold', href: '#/rank', title: `${szName(fin.k)} 최종 결과 — ${fin.ranked.slice(0, 3).map((s, i) => `${i + 1}위 ${esc(s.name)}`).join(' · ')}`, body: `${esc(szName(szCur()))} 시작! ${fin.mvp && fin.mvp.up > 0 ? `MVP ${esc(fin.mvp.s.name)} (MMR +${Math.round(fin.mvp.up)})` : ''}${fin.mvp && fin.mvp.up > 0 && fin.most ? ' · ' : ''}${fin.most ? `최다 출전 ${esc(fin.most.name)} ${fin.most.g}판` : ''}` });
    else {
      const k = szCur(), ss = szStats(k), left = szLeft(ss), top = ss.ranked[0];
      if (left <= 7) { const e = new Date(ss.b), nx = szName(szCur(ss.b + 3600e3)); out.push({ tag: 'SEASON', tone: 'red', href: '#/rank', title: `${szName(k)} 종료 D-${left} — ${e.getMonth() + 1}월 ${e.getDate()}일 새벽 ${e.getHours()}시에 끝나요`, body: `끝나면 ${esc(nx)}이 시작돼요 · 순위권 ${ss.need}판 이상${top ? ` · 현재 1위 ${esc(top.name)} ${top.wr}%` : ''}` }); }
      else {
        const pv = Date.now() - ss.a < 7 * 864e5 && szList()[1] ? szStats(szList()[1]) : null, pw = pv?.ranked[0]; // 새 시즌 첫 주: 지난 시즌 1위도 알려 준다
        if (pw) out.push({ tag: 'SEASON', tone: 'gold', href: '#/rank', title: `지난 시즌 1위 ${esc(pw.name)} — 승률 ${pw.wr}% (${pw.g}판)`, body: `${esc(szName(k))}이 시작됐어요 · 시즌 끝까지 ${left}일` });
        if (top) out.push({ tag: 'SEASON', tone: 'gold', href: '#/rank', title: `${szName(k)} 현재 1위 ${esc(top.name)} — 승률 ${top.wr}%`, body: `${top.g}판 · 시즌 끝까지 ${left}일 남았어요` });
      }
    }
  }
  if (recapSeason()) { const y = recapYear(); if (st.matches.some((m) => +dayKey(m.at).slice(0, 4) === y)) out.push({ tag: 'RECAP', tone: 'gold', href: '#/recap', title: `${y} 연말 결산이 열렸어요`, body: '올해의 MVP · 개근상 · 베스트 듀오 · 내 결산' }); }
  return [...out, ...notices()];
}
// ---- 오늘의 내전(왼쪽) ----
const STAGES = ['모집', '라인 지원', '추첨', '경기'];
function dayState() {
  const b = boardNow(), bl = boardLive(), now = S.store.serverNow?.() || Date.now();
  if (b && bl && b.status === 'play') return { i: 2, b };
  if (b && bl && b.status === 'open') { const ids = b.ids || []; return { i: 1, b, n: ids.length, done: ids.filter((id) => b.done?.[id] || b.fixed?.[id]).length }; }
  const rc = recruitInfo(); if (rc) return { i: 0, rc };
  const lastAt = S.st.matches.at(-1)?.at || 0, t0 = +b?.startAt || 0;
  if (b && b.status === 'done' && now - t0 < 3 * 3600e3 && lastAt < t0) return { i: 3, b };
  return { i: -1 };
}
const dotsHTML = (n, on, wait = 0) => `<div class="hm-dots" style="--n:${n}">${Array.from({ length: n }, (_, k) => `<i class="${k < on ? 'on' : ''}"></i>`).join('')}</div>`;
function dayCard(ds) {
  const steps = `<ol class="hm-steps">${STAGES.map((t, k) => `<li class="${k < ds.i ? 'ok' : k === ds.i ? 'on' : ''}">${t}</li>`).join('')}</ol>`;
  let body;
  if (ds.i === 0) {
    const r = ds.rc, n = r.main.length;
    body = `<p class="hm-big"><b class="mono">${n}</b><small>/${r.need}</small>${r.wait.length ? `<em class="hm-wt">대기 ${r.wait.length}</em>` : ''}</p>${dotsHTML(r.need, n)}<p class="hm-sub">${esc(r.label)} 시작 · ${n >= r.need ? '인원이 다 모였어요!' : `${r.need - n}명 더 필요해요`}</p>`;
  } else if (ds.i === 1) {
    body = `<p class="hm-big"><b class="mono">${ds.done}</b><small>/${ds.n}</small><em class="hm-live">LIVE</em></p>${dotsHTML(ds.n, ds.done)}<p class="hm-sub">라인 지원 중 · ${ds.done >= ds.n ? '곧 추첨이 시작돼요' : `${ds.n - ds.done}명이 아직 고르는 중`}</p>`;
  } else if (ds.i === 2) {
    body = `<p class="hm-big hm-drawing"><b>추첨 중</b><em class="hm-live">LIVE</em></p><div class="hm-spin" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><p class="hm-sub">라인 추첨이 진행되고 있어요</p>`;
  } else if (ds.i === 3) {
    body = `<p class="hm-big"><b>라인 확정</b></p><p class="hm-sub">추첨이 끝났어요 · 팀을 나누고 경기를 기록해 주세요</p>`;
  } else {
    const ld = S.st.lastDay;
    body = `<p class="hm-big hm-none"><b>예정 없음</b></p><p class="hm-sub">${ld ? `최근 내전 ${fmtDay(ld).slice(5)} · ${S.st.sum.lastDayN}경기` : '아직 내전 기록이 없어요'}</p><button class="btn ghost xs hm-rc" data-a="rcOpen">${ic('users')}모집 시작</button>`;
  }
  const href = ds.i === 0 ? '#/recruit' : '#/today';
  return `<section class="hm-card hm-day st${ds.i < 0 ? 'x' : ds.i}" data-k="day"><a class="hm-ch" href="${href}"><b>${ic('today')}오늘의 내전</b><span class="grow"></span><small>${ds.i >= 0 ? STAGES[ds.i] : '쉬는 날'} →</small></a>${steps}<div class="hm-cb">${body}</div></section>`;
}
// ---- 지난 경기(오른쪽) ----
const relT = (t) => { const m = Math.round((Date.now() - t) / 60e3); if (m < 1) return '방금'; if (m < 60) return `${m}분 전`; const h = Math.round(m / 60); if (h < 24) return `${h}시간 전`; const d = Math.round(h / 24); return d === 1 ? '어제' : d < 7 ? `${d}일 전` : fmtDay(dayKey(t)).slice(5); };
function lastCard() {
  const m = S.st.matches.at(-1);
  if (!m) return `<section class="hm-card hm-last" data-k="last"><a class="hm-ch" href="#/matches"><b>${ic('matches')}지난 경기</b></a><div class="hm-cb"><p class="hm-big hm-none"><b>기록 없음</b></p><p class="hm-sub">팀 구성하기에서 첫 경기를 저장해 보세요</p></div></section>`;
  const mi = S.st.MI[m.id] || {}, w = m.winner, l = w === 'blue' ? 'red' : 'blue', pw = w === 'blue' ? mi.pBlue : 1 - mi.pBlue;
  const face = (side, i) => { const c = m.champs?.[side]?.[i], id = m[side][i]; return `<span class="hm-f" title="${esc(pname(id))}${c ? ' · ' + esc(c) : ''}">${c ? champIcon(c, 'face') : `<i class="hm-nf">${esc((pname(id) || '?').slice(0, 1))}</i>`}</span>`; };
  return `<section class="hm-card hm-last" data-k="last"><a class="hm-ch" href="#/matches"><b>${ic('matches')}지난 경기</b><span class="grow"></span><small class="mono">#${mi.no || ''} · ${relT(m.at)}</small></a>
    <button class="hm-cb hm-mt" data-a="matchDetail" data-id="${m.id}" title="경기 상세 보기">
      <p class="hm-win ${w}"><b>${w === 'blue' ? 'BLUE' : 'RED'}</b><span>승리</span>${mi.upset ? '<em class="hm-up">UPSET</em>' : ''}</p>
      <span class="hm-team w">${m[w].map((_, i) => face(w, i)).join('')}</span>
      <span class="hm-team l">${m[l].map((_, i) => face(l, i)).join('')}</span>
      <p class="hm-sub">${Number.isFinite(pw) ? `예상 승률 ${Math.round(pw * 100)}%${mi.upset ? '의 반란' : ''}` : fmtDT(m.at)}${m.dur ? ` · ${Math.round(m.dur / 60000)}분` : ''}</p>
    </button></section>`;
}
// ---- 소환의 제단(2026-12-14): 구 뒤 큰 제목 · 양옆 패널(넓은 PC만) ----
// 큰 제목: 리그 이름을 구 뒤에 아주 크게(글자 길이에 맞춰 homeFit이 크기를 맞춤). 구가 가운데를 가리고 양끝 글자가 양옆을 채운다
const titleHTML = () => `<div class="hm-title" data-k="title" aria-hidden="true"><b>${esc(settings().leagueName || '친구 내전 리그')}</b></div>`;
// 왼쪽: 리그 계기판(누적 경기 · 시즌 · 출전 선수)
function sideL() {
  const x = S.st.sum, ps = S.st.list.filter((s) => s.g > 0).length;
  let sz = '';
  if (S.st.matches.length) { const k = szCur(), ss = szStats(k), left = szLeft(ss); sz = `<a class="hm-hud" href="#/rank" data-a="szHome"><small>SEASON</small><b>${esc(szName(k))}</b><span>${left <= 7 ? `종료 D-${left}` : `끝까지 ${left}일`} · ${ss.n}경기</span></a>`; }
  return `<aside class="hm-side l" data-k="sideL">
    <a class="hm-hud big" href="#/matches"><small>GAMES PLAYED</small><b class="mono">${x.n.toLocaleString()}</b><span>${x.n ? `블루 ${x.blueW}승 · 레드 ${x.redW}승` : '첫 경기를 기다리는 중'}</span></a>
    ${sz}
    <a class="hm-hud" href="#/rank"><small>PLAYERS</small><b class="mono">${ps}</b><span>내전에 나선 선수${x.days ? ` · ${x.days}일` : ''}</span></a>
  </aside>`;
}
// 오른쪽: 지금 구에 나온 챔피언(9초마다 바뀜, homePick이 글자만 채움 — 이 칸은 다시 그려지지 않음)
const sideR = () => `<aside class="hm-side r" data-k="sideR">
    <div class="hm-hud big hm-now"><small>NOW SUMMONED</small><b class="hm-nn"></b><span class="hm-ns"></span></div>
    <div class="hm-hud"><small>LEAGUE RECORD</small><b class="mono hm-ng">—</b><span class="hm-nw"></span></div>
    <div class="hm-hud"><small>TOP PLAYER</small><b class="hm-nm">—</b><span class="hm-nu"></span></div>
    <p class="hm-cnt mono" aria-hidden="true"><b></b><span></span></p>
  </aside>`;
function sideFill(it) {
  const r = document.querySelector('#main .hm-side.r'); if (!r || !it) return;
  const q = (c) => r.querySelector(c), c = S.st.champs.find((x) => x.name === it.n);
  q('.hm-nn').textContent = it.n || it.cap;
  q('.hm-ns').textContent = it.cap !== it.n ? it.cap : it.sk ? 'SKIN' : '기본 스킨';
  q('.hm-ng').textContent = `${c?.g || 0}판`;
  q('.hm-nw').textContent = c?.g ? `승률 ${Math.round((c.w / c.g) * 100)}%${c.ban ? ` · 밴 ${c.ban}회` : ''}` : '아직 내전 기록이 없어요';
  const top = c ? Object.entries(c.users).sort((a, b) => b[1] - a[1])[0] : null;
  q('.hm-nm').textContent = top ? pname(top[0]) : '없음';
  q('.hm-nu').textContent = top ? `${top[1]}판 플레이` : '첫 주인을 기다리는 중';
  const { i, n } = orbIdx();
  q('.hm-cnt b').textContent = i >= 0 ? String(i + 1).padStart(2, '0') : ''; q('.hm-cnt span').textContent = n ? '/ ' + String(n).padStart(2, '0') : '';
  r.classList.remove('sw'); void r.offsetWidth; r.classList.add('sw');
}
// ---- 아래 카드: 시즌 순위 Top 5 · 지금 뜨는 선수 ----
function topCard() {
  const has = S.st.matches.length, k = has ? szCur() : '', ss = has ? szStats(k) : null, top = ss ? ss.ranked.slice(0, 5) : [];
  const body = top.length ? `<ol class="hm-rk">${top.map((s, i) => `<li><a href="#/me/${encodeURIComponent(s.id)}"><em class="mono r${i + 1}">${i + 1}</em><b>${esc(s.name)}</b><span class="mono">${s.wr}%</span><small class="mono">${s.g}판</small></a></li>`).join('')}</ol>`
    : `<p class="hm-big hm-none"><b>순위 집계 전</b></p><p class="hm-sub">${has ? `시즌 경기를 ${ss.need || 1}판 이상 하면 순위에 올라요` : '경기를 기록하면 순위가 생겨요'}</p>`;
  return `<section class="hm-card hm-top5" data-k="top5"><a class="hm-ch" href="#/rank" data-a="szHome"><b>${ic('crown')}시즌 순위</b><span class="grow"></span><small>${has ? esc(szName(k)) + ' →' : '→'}</small></a><div class="hm-cb">${body}</div></section>`;
}
function hotCard() {
  const hot = S.st.list.filter((s) => s.cur >= 2).sort((a, b) => b.cur - a.cur || b.mmr - a.mmr).slice(0, 4);
  const list = hot.length ? hot : [...S.st.list].filter((s) => s.g > 0).sort((a, b) => b.mmr - a.mmr).slice(0, 4);
  const body = list.length ? `<ol class="hm-hot">${list.map((s) => `<li><a href="#/me/${encodeURIComponent(s.id)}"><b>${esc(s.name)}</b>${hot.length ? `<em class="mono">${s.cur}연승</em>` : `<em class="mono mm">MMR ${Math.round(s.mmr)}</em>`}<span class="hm-rf">${s.recent.map((w) => `<i class="${w ? 'w' : 'l'}"></i>`).join('')}</span></a></li>`).join('')}</ol>`
    : `<p class="hm-big hm-none"><b>기록 없음</b></p><p class="hm-sub">경기를 기록하면 선수들이 보여요</p>`;
  return `<section class="hm-card hm-hotc" data-k="hot"><a class="hm-ch" href="#/rank"><b>${ic(hot.length ? 'flame' : 'scores')}${hot.length ? '연승 중' : 'MMR 상위'}</b><span class="grow"></span><small>최근 5판 →</small></a><div class="hm-cb">${body}</div></section>`;
}
act('hmDown', () => { const d = document.querySelector('#main .hm-deck'); if (d) d.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' }); });
// ---- 지금 할 일(가운데 아래 큰 버튼) ----
function nowAct(ds) {
  const x = S.st.sum;
  if (ds.i === 2) return { k: 'draw', a: 'tBoard', ic: 'dice', t: '라인 추첨 보러 가기', s: '지금 추첨이 진행 중이에요', live: 1 };
  if (ds.i === 1) return { k: 'bd', a: 'tBoard', ic: 'users', t: '라인 지원하기', s: `${ds.done}/${ds.n}명 선택 완료`, live: 1 };
  if (ds.i === 0) return ds.rc.meIn ? { k: 'rcin', h: '#/recruit', ic: 'users', t: '모집 현황 보기', s: `참가 완료 · ${ds.rc.main.length}/${ds.rc.need}명` }
    : { k: 'rc', h: '#/recruit', ic: 'users', t: ds.rc.main.length >= ds.rc.need ? '대기 신청하기' : '내전 참가하기', s: `${ds.rc.label} 시작 · ${ds.rc.main.length}/${ds.rc.need}명` };
  if (ds.i === 3) return { k: 'lineup', h: '#/today', ic: 'today', t: '팀 구성하러 가기', s: '라인 추첨이 끝났어요' };
  return { k: 'make', h: '#/today', ic: 'today', t: '팀 구성하기', s: x.n ? `누적 ${x.n.toLocaleString()}경기 · 오늘도 한 판?` : '첫 경기를 기록해 보세요' };
}
function actBtn(a) {
  const inner = `<span class="hm-gi">${ic(a.ic)}</span><span class="hm-gt"><b>${a.t}</b><small>${a.s}</small></span>${a.live ? '<i class="hm-ld" aria-label="진행 중"></i>' : ''}<span class="hm-ga">→</span>`;
  return `<div class="hm-act" data-k="act">${a.h ? `<a class="hm-go k-${a.k}${a.live ? ' live' : ''}" href="${a.h}">${inner}</a>` : `<button class="hm-go k-${a.k}${a.live ? ' live' : ''}" data-a="${a.a}">${inner}</button>`}</div>`;
}
// ---- 공지 한 줄(5초마다 다음 소식, 누르면 그 화면 · '전체'는 목록 창) ----
function ntLine(list) {
  return `<div class="hm-nt" data-k="nt"><span class="hm-nti">${ic('mega')}</span><div class="hm-ntv" aria-live="polite">${list.map((n, i) => `<button class="hm-nt-i t-${n.tone}" data-a="ntGo" data-h="${esc(n.href || '')}" data-i="${i}"><span class="ntag">${n.tag}</span><b>${n.title}</b></button>`).join('')}</div><button class="hm-nta" data-a="hmNtAll" title="소식 전체 보기">전체 <b class="mono">${list.length}</b></button></div>`;
}
function ntShow(i, anim) {
  const v = document.querySelector('#main .hm-ntv'); if (!v) return;
  const its = v.children; if (!its.length) return;
  HM.ntI = ((i % its.length) + its.length) % its.length;
  [...its].forEach((e, k) => { const was = e.classList.contains('on'); e.classList.toggle('on', k === HM.ntI); e.classList.toggle('out', anim && was && k !== HM.ntI); e.tabIndex = k === HM.ntI ? 0 : -1; });
}
act('hmNtAll', () => {
  const list = homeNotes();
  modal(`${mh(`소식 ${list.length}`)}<section class="notice hm-ntm"><ol>${list.map((n, i) => `<li class="${n.tone}${n.href ? ' nt-go' : ''}" style="--d:${i}"${n.href ? ` data-a="ntGo" data-h="${esc(n.href)}" role="link" tabindex="0"` : ''}><span class="ntag">${n.tag}</span><div><b>${n.title}</b><p>${n.body || ''}</p></div></li>`).join('')}</ol></section>`, 'hm-ntsheet');
});
act('ntGo', (d) => { if (d.h) { closeModal(); go(d.h); } else document.querySelector('#main [data-a=hmNtAll]')?.click(); }); // 홈 공지: 누르면 그 내용의 화면으로(갈 곳이 없으면 소식 전체)
act('szHome', () => { LB.sz = 'cur'; LB.view = 'all'; LB.sort = 'srk'; LB.dir = -1; });
// ---- 접속 인원(머리 줄): 접속자 목록이 바뀔 때 숫자만 바꾸고 한 번 튀게 ----
export function homeOnline() {
  const el = document.querySelector('#main .hm-on b'); if (!el) return;
  const n = online().length; if (String(n) === el.textContent) return;
  el.textContent = n; if (HM.onN >= 0 && n !== HM.onN) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  HM.onN = n;
}
// ---- 화면 높이에 맞추기: 머리 줄·아래 탭을 뺀 높이를 홈이 꽉 채운다(스크롤 없음). 너무 낮은 창은 최소 높이만 지키고 스크롤 ----
function homeFit() {
  const hm = document.querySelector('#main .hm'), main = document.getElementById('main'); if (!hm || !main) return;
  const cs = getComputedStyle(main), tb = document.getElementById('tabbar'), tbh = tb && getComputedStyle(tb).display !== 'none' ? tb.offsetHeight : 0;
  const mob = innerWidth <= 860, pt = parseFloat(cs.paddingTop) || 0, top = main.offsetTop + pt, vh = window.visualViewport?.height || innerHeight, hb = tbh + (mob ? 20 : 18); // 휴대폰: 아래 탭 위 장식(눈 등)에 가리지 않게 여유
  const fd = document.querySelector('.fd-top'), fdw = !mob && fd && getComputedStyle(fd).display !== 'none' && getComputedStyle(fd).position === 'absolute' ? fd.offsetWidth + 14 : 0; // PC 오른쪽 위 '빠른 이동' 버튼 자리
  const v = { '--pt': pt + 'px', '--pl': cs.paddingLeft, '--pr': cs.paddingRight, '--hb': hb + 'px', '--fdw': fdw + 'px' };
  for (const k in v) hm.style.setProperty(k, v[k]);
  const hero = hm.querySelector('.hm-hero'); if (hero) hero.style.height = Math.max(mob ? 400 : 540, Math.floor(vh - top - hb)) + 'px'; // 첫 화면(소환의 제단)이 화면을 꽉 채우고, 아래 카드는 내려서 봄
  titleFit(hm);
  orbSize();
}
// 아래 카드: 처음 들어온 뒤 스크롤해서 보이는 순간 한 번 차례로 떠오른다(다시 그려진 카드는 연출 없이 바로). 움직임 줄이기면 바로 보임
const DK = { io: null };
function deckReveal(hm, entering) {
  const d = hm.querySelector('.hm-deck'); if (!d || !entering) return; // 기다림(wait)은 이 요소에만 붙는다: 통째로 다시 그려진 새 요소는 그냥 보임
  DK.io?.disconnect();
  if (calm() || !window.IntersectionObserver) return;
  d.classList.add('wait');
  DK.io = new IntersectionObserver((es) => { if (!es.some((e) => e.isIntersecting)) return; DK.io.disconnect(); d.classList.remove('wait'); d.classList.add('reveal'); setTimeout(() => d.classList.remove('reveal'), 1800); }, { threshold: 0.08 });
  DK.io.observe(d);
}
// 큰 제목: 한 줄로 무대 폭의 92%를 넘지 않게(리그 이름 길이에 따라). 글꼴을 다 받은 뒤 한 번 더 맞춘다
function titleFit(hm) {
  const t = hm.querySelector('.hm-title'), b = t?.firstElementChild; if (!t || !b) return;
  b.style.fontSize = ''; const w = t.clientWidth, bw = b.scrollWidth; if (!w || !bw) return;
  const fs = parseFloat(getComputedStyle(b).fontSize); if (bw > w * 0.92) b.style.fontSize = Math.max(28, Math.floor((fs * w * 0.92) / bw)) + 'px';
}
document.fonts?.ready.then(() => { if (S.page === 'home') { const hm = document.querySelector('#main .hm'); if (hm) titleFit(hm); } });
addEventListener('resize', () => { if (S.page === 'home') { clearTimeout(homeFit.t); homeFit.t = setTimeout(homeFit, 100); } }, { passive: true });
// ---- 실시간 연출: 지난번 그림과 비교해 달라진 것만(처음 열 때는 비교하지 않음) ----
function homeLive(entering, ds, a) {
  const hm = document.querySelector('#main .hm'); if (!hm) return;
  const quiet = entering || calm();
  // 지금 할 일이 바뀌면 버튼이 한 번 튐
  if (!quiet && HM.actK && HM.actK !== a.k) hm.querySelector('.hm-go')?.classList.add('nudge');
  HM.actK = a.k;
  // 점(참가·선택 완료)이 늘면 새 점이 '톡' + 모집이면 이름이 떠올랐다 사라짐
  const dk = ds.i === 0 ? 'rc' + ds.rc.at : ds.i === 1 ? 'bd' + ds.b.rid : '', on = hm.querySelectorAll('.hm-dots i.on').length;
  if (!quiet && HM.dots && HM.dots.k === dk && on > HM.dots.n) {
    const dots = hm.querySelectorAll('.hm-dots i'); for (let k = HM.dots.n; k < on; k++) dots[k]?.classList.add('pop');
    const names = ds.i === 0 ? ds.rc.main.filter((p) => !HM.rc?.has(p.id)).map((p) => p.n) : [];
    const card = hm.querySelector('.hm-day .hm-cb');
    (names.length ? names.slice(0, 3).map((n) => `${esc(n)} 참가!`) : [ds.i === 1 ? '선택 완료 +' + (on - HM.dots.n) : '']).filter(Boolean).forEach((t, k) => {
      card?.insertAdjacentHTML('beforeend', `<span class="hm-float" style="--k:${k}">${t}</span>`); });
    setTimeout(() => hm.querySelectorAll('.hm-float').forEach((e) => e.remove()), 2600);
  }
  HM.dots = { k: dk, n: on }; HM.rc = ds.i === 0 ? new Set(ds.rc.main.map((p) => p.id)) : null;
  // 새 경기가 저장되면: 오른쪽 칸이 뒤집히듯 바뀌고, 이긴 팀 색 빛이 구를 훑는다
  const m = S.st.matches.at(-1), lk = m ? m.id : '';
  if (!quiet && HM.last !== null && lk && lk !== HM.last && m.at >= (HM.lastAt || 0)) { hm.querySelector('.hm-last')?.classList.add('fresh'); orbSweep(m.winner); }
  HM.last = lk; HM.lastAt = m?.at || 0;
}
page('home', {
  keyed: true, // 칸(data-k)마다 바뀐 것만 다시 그림
  render() {
    const items = orbList(), ds = dayState(), a = nowAct(ds), bg = homeBg0();
    HM.ds = ds; HM.a = a;
    return `<div class="hm">
      <section class="hm-hero">
        <div class="hm-bg" data-k="bg" aria-hidden="true"><i class="on"${bg ? ` style="--img:url('${esc(bg)}')"` : ''}></i><i></i></div><div class="hm-sky" data-k="sky" aria-hidden="true"><i></i></div>
        <header class="hm-top" data-k="top"><h1 class="hm-brand"><b>${esc(settings().leagueName || '친구 내전 리그')}</b><small>IN-HOUSE LEAGUE${S.st.sum.n ? ` · ${S.st.sum.n.toLocaleString()} GAMES` : ''}</small></h1><span class="grow"></span>${scChip()}${szChip()}<span class="hm-on" title="지금 사이트에 접속한 사람"><i></i><b class="mono"></b><span>명 접속</span></span></header>
        <div class="hm-stage">${titleHTML()}${sideL()}${items.length ? orbHTML(items) : '<div class="hm-orb empty" data-k="orb"></div>'}${sideR()}</div>
        ${actBtn(a)}
        ${ntLine(homeNotes())}
        <button class="hm-cue" data-a="hmDown" aria-label="아래로: 오늘의 내전 · 지난 경기 · 시즌 순위"><span>LEAGUE PULSE</span><i></i></button>
      </section>
      <section class="hm-deck" aria-label="리그 소식">
        <h2 class="hm-dh"><small>LEAGUE PULSE</small><b>지금 리그는</b></h2>
        <div class="hm-grid">${dayCard(ds)}${lastCard()}${topCard()}${hotCard()}</div>
      </section>
    </div>`;
  },
  after(entering) {
    const hm = document.querySelector('#main .hm'); if (!hm) return;
    homeFit(); // 시즌 장식(맨 위 전구 줄) 등으로 위 여백이 바뀌어도 매번 다시 맞춤(가벼움)
    if (entering) {
      HM.onN = -1; setTimeout(homeFit, 700);
      let seen = true; try { seen = sessionStorage.getItem('naejeon:hmin') === '1'; sessionStorage.setItem('naejeon:hmin', '1'); } catch {}
      if (!seen && !calm()) { hm.classList.add('intro'); setTimeout(() => hm.classList.remove('intro'), 2800); }
    }
    const orb = hm.querySelector('.hm-orb:not(.empty)');
    if (orb) orbMount(orb, HM.items, homePick);
    if (HM.cap && !hm.querySelector('.hm-cap b')?.textContent) homePick(HM.cap, true);
    if (HM.cap && !hm.querySelector('.hm-nn')?.textContent) sideFill(HM.cap);
    deckReveal(hm, entering);
    homeOnline();
    ntShow(entering ? 0 : HM.ntI, false);
    clearInterval(HM.ntT);
    HM.ntT = setInterval(() => { if (S.page !== 'home') return clearInterval(HM.ntT); const v = document.querySelector('#main .hm-nt'); if (!v || v.matches(':hover,:focus-within') || document.hidden) return; ntShow(HM.ntI + 1, true); }, 5000);
    homeLive(entering, HM.ds, HM.a);
    // 크리스마스 시즌: 겨울 스킨 목록을 (처음 한 번) 찾으면 구를 겨울 스킨으로 다시 만든다
    if (xmasOn() && !XM.list) xmasSkins().then((l) => { if (l && S.page === 'home') refresh(); });
  },
});

// ---------- 랭킹(2026-12-16 개편: 내 페이지 같은 남색·금색 '리그 순위표', css/p-rank.css) ----------
// 머리(리그 한 줄 요약) · 시즌 고르기 · 시상대(2·1·3) · 순위표(순위 변동 ▲▼ · 주라인 · 최근 5판+연승/연패 · MMR 미니 그래프 · OVR · 대표 챔피언 초상화). 휴대폰은 카드형 줄
const LB = { view: 'all', sort: 'srk', dir: -1, sz: 'cur' }; // 기본: 이번 시즌 · 시즌 순위. sz: 'cur'(이번 시즌) | 시즌 키(예: 2026Q4) | 'all'(통산)
// MMR 미니 그래프: 최근 12판(+시작점) MMR. 오르면 초록·내리면 분홍, 끝점 빛
function spark(s, W = 84, H = 26) {
  const v = [s.hist.length > 12 ? s.hist[s.hist.length - 13].mmr : s.mmrInit, ...s.hist.slice(-12).map((h) => h.mmr)];
  if (v.length < 3) return '<span class="lb-spk none"></span>';
  const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1, X = (i) => 2 + (i / (v.length - 1)) * (W - 4), Y = (y) => H - 3 - ((y - lo) / r) * (H - 6);
  const pts = v.map((y, i) => `${X(i).toFixed(1)},${Y(y).toFixed(1)}`).join(' '), up = v[v.length - 1] >= v[0];
  return `<svg class="lb-spk ${up ? 'up' : 'dn'}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline class="g" points="${pts}"/><polyline points="${pts}"/><circle cx="${X(v.length - 1).toFixed(1)}" cy="${Y(v[v.length - 1]).toFixed(1)}" r="2.4"/></svg>`;
}
const mmrCell = (s) => `<span class="lb-mmr">${spark(s)}<span><b class="mono" data-live="mmr:${s.id}">${Math.round(s.mmr).toLocaleString()}</b>${s.g ? `<small class="mono ${s.mmrLast >= 0 ? 'good' : 'bad'}">${s.mmrLast >= 0 ? '▲' : '▼'}${Math.abs(Math.round(s.mmrLast))}</small>` : ''}</span></span>`;
const COLS = {
  all: [
    ['g', '판', (s) => s.g, (s) => `<span class="mono">${s.g}</span>`],
    ['wr', '승률', (s) => (s.rg ? s.wr : -1), (s) => wrBar(s.rw, s.rg) + (s.rg < s.g ? '<small class="wr-rs" title="승률 초기화권 사용 · 그 뒤 경기만 승률로 셈">초기화 후 ' + s.rg + '판</small>' : '')],
    ['recent', '최근 5판', (s) => s.recent.filter(Boolean).length * 100 + s.cur, (s) => `<span class="lb-rc">${dots(s.recent)}${streak(s.cur)}</span>`],
    ['mmr', 'MMR 추이', (s) => s.mmr, mmrCell],
    ['ovr', 'OVR', (s) => s.ovr, (s) => `<b class="ovr mono" data-live="ovr:${s.id}">${s.ovr}</b>`, 'key'],
  ],
  // 라인 점수(2026-12-18): 관리 화면 선수 점수표와 같은 흑금 칸 — 어두운 칸 + 숫자 아래 금빛 밑줄(점수/최대), 주라인은 금빛 테두리, 머리는 라인 색 밑줄
  score: [...LANES.map((l) => [l, `${LANE_ICON[l]}${LANE_NAME[l]}`, (s) => +s.p.scores?.[l] || 0, (s) => `<span class="lb-scd mono${s.mainLane === l ? ' main' : ''}" style="--vf:${Math.min(1, (+s.p.scores?.[l] || 0) / SC_MAX).toFixed(3)}"${s.mainLane === l ? ' title="주라인"' : ''}>${s.p.scores?.[l] ?? 0}</span>`, `lh l-${l}`]),
    ['avg', '평균', (s) => s.avg, (s) => `<b class="mono">${s.avg.toFixed(1)}</b>`, 'key']],
  lane: LANES.map((l) => [l, `${LANE_ICON[l]}${LANE_NAME[l]}`, (s) => (s.lanes[l].g ? s.lanes[l].w / s.lanes[l].g : -1), (s) => `<span class="mono ${wrClass(pct(s.lanes[l].w, s.lanes[l].g))}">${wr(s.lanes[l])}</span>`]),
};
// 순위 변동: 지난 내전 날 '전'의 순위와 비교. 시즌 순위면 그날 경기를 뺀 시즌 순위, 통산이면 그날 전 MMR로 본 OVR 순위
const PREV = new WeakMap();
function prevRank(st, ss) {
  const key = ss || st; if (PREV.has(key)) return PREV.get(key);
  let out = null;
  if (st.days.length >= 2 && st.lastDay) {
    if (ss) {
      const t0 = Math.min(...st.matches.filter((m) => dayKey(m.at) === st.lastDay).map((m) => m.at));
      const px = seasonCompute(S.st, col('players'), col('matches').filter((m) => m.at < t0), settings(), ss.k);
      out = Object.fromEntries(px.ranked.map((x) => [x.id, x.srk]));
    } else {
      const rows = [];
      for (const x of st.list) { let g = 0; while (g < x.hist.length && dayKey(x.hist[g].at) < st.lastDay) g++; if (g) rows.push([x.id, ovrOf(x.p, x.hist[g - 1].mmr)]); }
      rows.sort((a, b) => b[1] - a[1]); out = Object.fromEntries(rows.map((r, i) => [r[0], i + 1]));
    }
  }
  PREV.set(key, out); return out;
}
const chgHTML = (now, was) => (!now ? '' : !was ? '<i class="lb-chg nw" title="지난 내전 전에는 순위 밖">NEW</i>' : was > now ? `<i class="lb-chg up" title="지난 내전 전 ${was}위">▲${was - now}</i>` : was < now ? `<i class="lb-chg dn" title="지난 내전 전 ${was}위">▼${now - was}</i>` : '<i class="lb-chg eq" title="지난 내전 전과 같음">–</i>');
page('rank', {
  keyed: 'auto', // 바뀐 구역만 다시 그림(core.js autoKeys)
  css: ['rank'],
  render() {
    // 시즌: '라인 점수'(관리자가 정하는 값)는 시즌과 상관없어 늘 그대로, 종합·라인별 승률은 고른 시즌(기본 이번 시즌)의 경기로 계산
    const szk = LB.sz === 'cur' ? szCur() : LB.sz, ss = LB.view !== 'score' && LB.sz !== 'all' ? szStats(szk) : null;
    const st = ss ? ss.st : S.st, x = st.sum, srk = !!ss && LB.sort === 'srk';
    const cols = COLS[LB.view], sortCol = cols.find((c) => c[0] === LB.sort) || cols[0];
    const sig = cardChamp; // 선수가 고른 대표 챔피언
    const base = st.list.filter((s) => s.g >= 1 || LB.view === 'score');
    // 시즌 순위: 순위에 든 사람(20판 이상, 2026-12-17) 승률 순 → 아직 덜 뛴 사람은 판수 순으로 아래에
    const rows = srk ? [...ss.ranked, ...base.filter((s) => !s.srk).sort((a, b) => b.g - a.g || b.ovr - a.ovr)]
      : base.sort((a, b) => LB.dir * (sortCol[2](a) - sortCol[2](b)) || b.ovr - a.ovr);
    // 순위 변동은 기본 정렬(시즌 순위·통산 OVR 순)일 때만
    const defSort = srk || (!ss && LB.view === 'all' && LB.sort === 'ovr' && LB.dir < 0), pv = defSort ? prevRank(st, ss) : null;
    const rkOf = (s, i) => (srk ? s.srk : i + 1);
    // 시상대: 시즌 순위면 순위에 든 1~3위, 아니면 지금 정렬 기준의 1~3위. 큰 숫자는 늘 OVR(승률은 아랫줄)
    const medal = ['CHAMPION', 'RUNNER-UP', 'THIRD'], top = LB.view === 'all' ? (srk ? ss.ranked.slice(0, 3) : rows.slice(0, 3)) : [];
    const spot = top.map((s, i) => `<a class="spot s${i + 1}" href="#/me/${s.id}" style="--img:url('${artUrl(sig(s))}');--d:${i}">
      <i class="sp-art" aria-hidden="true"></i><i class="sp-rays" aria-hidden="true"></i><i class="sp-veil" aria-hidden="true"></i>
      <span class="sp-rk mono">${i + 1}</span>
      <div class="sp-body"><small class="mono">${medal[i]}${pv && pv[s.id] !== i + 1 ? ' ' + chgHTML(i + 1, pv[s.id]) : ''}</small><b>${gname(s.id, s.name)}</b>
      <span class="sp-meta">${LANE_ICON[s.mainLane]}${LANE_NAME[s.mainLane]}<i></i>${s.g ? `${s.rg ? s.wr + '%' : '—'} · ${s.g}판 ${s.w}승` : '출전 없음'}</span>
      <span class="sp-low">${spark(s, 120, 30)}<span class="mono">MMR <b>${Math.round(s.mmr).toLocaleString()}</b></span></span></div>
      <span class="sp-val"><em class="mono">${s.ovr}</em><small>OVR</small></span></a>`).join('');
    const rk = (s, i) => (srk ? (s.srk ? `<span class="rkb r${s.srk}">${s.srk}</span>` : '<span class="rkb unr" title="시즌 순위 기준 판수 미달">–</span>') : `<span class="rkb r${i + 1}">${i + 1}</span>`);
    const topCls = (s, i) => (srk ? (s.srk && s.srk <= 3 ? 'top t' + s.srk : s.srk ? '' : 'unr') : i < 3 ? 'top t' + (i + 1) : '');
    const sum = [ss ? `시즌 <b class="mono">${x.n}</b>경기` : `통산 <b class="mono">${x.n}</b>경기`, `내전 <b class="mono">${x.days}</b>일`, `참가 <b class="mono">${x.active}</b>명`, st.lastDay ? `최근 내전 <b class="mono">${fmtDay(st.lastDay).slice(5)}</b>` : ''].filter(Boolean).join('<i></i>');
    const head = cols.map((c) => `<th data-a="lbSort" data-k="${c[0]}" class="s ${c[4] || ''} ${!srk && sortCol[0] === c[0] ? 'on' : ''}">${c[1]}${!srk && sortCol[0] === c[0] ? (LB.dir < 0 ? ' ▾' : ' ▴') : ''}</th>`).join('');
    // 내 순위 강조: 로그인한 선수(없으면 내 페이지에서 고른 선수) 줄을 금색 테두리 + 머리에 '내 순위' 바로가기
    let me = loginId(); if (!me) try { me = localStorage.getItem('naejeon:me:' + S.key) || ''; } catch {}
    const mi = me ? rows.findIndex((s) => s.id === me) : -1, myRk = mi < 0 ? 0 : srk ? rows[mi].srk : mi + 1;
    const meBtn = mi < 0 ? '' : `<button class="lb-me" data-a="lbMe">${ic('user')}<span>내 순위</span><b class="mono">${myRk ? `${myRk}위` : '–'}</b></button>`;
    const nmCell = (s, i) => `<td class="l nm"><span class="lb-nm"><b class="gtint">${gname(s.id, s.name)}</b><small>${LANE_ICON[s.mainLane]}${LANE_NAME[s.mainLane]}</small></span></td>`;
    return `<div class="lbr">
    <header class="h2row lb-hd"><div class="lb-tt"><small class="mono">LEAGUE STANDINGS</small><h1>${ic('rank')}랭킹 <span class="tag gold">${ss ? `SEASON ${szNo(szk)}` : 'ALL-TIME'}</span></h1><p class="lb-sum">${sum}</p></div><span class="grow"></span>${meBtn}
      <div class="seg lb-seg">${[['all', '종합'], ['score', '라인 점수'], ['lane', '라인별 승률']].map(([k, t]) => `<button class="${LB.view === k ? 'on' : ''}" data-a="lbView" data-v="${k}">${t}</button>`).join('')}</div></header>
    ${LB.view !== 'score' ? szBar(szk, ss) : ''}
    ${top.length ? `<div class="spots${top.length < 3 ? ' few' : ''}">${spot}</div>` : ''}
    <div class="lbx"><div class="tw lbw"><table class="tbl lb v-${LB.view}">
      <thead><tr><th>#</th><th class="l">소환사</th>${head}<th class="art"></th></tr></thead>
      <tbody>${rows.map((s, i) => `<tr class="${topCls(s, i)}${i === mi ? ' me' : ''}" data-a="goPlayer" data-id="${s.id}" style="--d:${Math.min(i, 14)}"><td class="rk mono">${rk(s, i)}${pv ? chgHTML(rkOf(s, i), pv[s.id]) : ''}</td>${nmCell(s, i)}${cols.map((c) => `<td class="num ${c[4] || ''}" data-l="${esc(c[1].replace(/<[^>]+>/g, ''))}">${c[3](s)}</td>`).join('')}<td class="art"><u class="rowfx"></u><i data-art="${artUrl(sig(s))}" title="${esc(sig(s))}"></i></td></tr>`).join('') || `<tr><td colspan="20" class="empty">${ss && !ss.n ? '이 시즌 경기가 아직 없어요. 첫 내전을 기록하면 순위가 생겨요.' : '조건에 맞는 선수가 없습니다.'}</td></tr>`}</tbody>
    </table></div></div>
    <p class="hint lb-hint">머리글을 누르면 정렬돼요${srk ? '' : ss ? ' (<button class="lnk" data-a="lbSort" data-k="srk">시즌 순위로 되돌리기</button>)' : ''}. 줄을 누르면 그 선수의 리포트가 열려요. ▲▼ = 지난 내전 전 대비 순위 변동 · MMR 추이 = 최근 12판 · OVR = 내전 MMR 50% + 상위 3개 라인 점수 50%. MMR은 시즌이 바뀌어도 이어져요.</p></div>`;
  },
  after(entering) {
    if (!entering) return;
    countUp(document.getElementById('main'));
    // 등장 효과(줄이 차례로 서서히 나타남)는 처음 화면에 보이는 줄만(화면 밖 줄은 효과 끔, 휴대폰 성능)
    requestAnimationFrame(() => setTimeout(() => {
      const tw = document.querySelector('#main .tbl.lb')?.closest('.tw'), rows = document.querySelectorAll('#main .tbl.lb tbody tr'), bottom = innerHeight + 40;
      if (!tw) return;
      if (tw.getBoundingClientRect().top >= bottom) { rows.forEach((r) => r.classList.add('nofx')); return; }
      for (let i = rows.length - 1; i >= 0; i--) { if (rows[i].getBoundingClientRect().top < bottom) break; rows[i].classList.add('nofx'); }
    }, 0));
  },
});
const lbDef = () => (LB.view === 'all' ? (LB.sz === 'all' ? 'ovr' : 'srk') : LB.view === 'score' ? 'avg' : 'top');
act('lbView', (d) => { LB.view = d.v; LB.sort = lbDef(); LB.dir = -1; refresh(); });
act('lbSz', (d) => { LB.sz = d.v; LB.sort = lbDef(); LB.dir = -1; refresh(); });
// 시즌 고르기 + 기준(작게) + 시즌 기록(최다 출전·MMR 상승). 시즌이 늘어나도 한 줄(넘치면 옆으로 밀어 보기)
function szBar(k, ss) {
  const cur = szCur(), left = ss && !ss.done ? Math.max(1, Math.ceil((ss.b - Date.now()) / 864e5)) : 0;
  const seg = `<div class="sz-seg" role="tablist">${szList().map((q) => `<button class="${(LB.sz === 'cur' ? cur : LB.sz) === q ? 'on' : ''}" data-a="lbSz" data-v="${q === cur ? 'cur' : q}" role="tab">${szShort(q)}${q === cur ? '<i>진행 중</i>' : ''}</button>`).join('')}<button class="${LB.sz === 'all' ? 'on' : ''}" data-a="lbSz" data-v="all" role="tab">통산</button></div>`;
  if (!ss) return `<div class="sz-bar">${seg}<p class="sz-rule">통산: 지금까지의 모든 경기 · 기본 정렬 OVR</p></div>`;
  const nm = (s) => esc(s.name);
  const rec = [ss.ranked[0] && `<span>${ic('crown')}${ss.done ? '시즌 1위' : '현재 1위'} <b>${nm(ss.ranked[0])}</b> <em class="mono">${ss.ranked[0].wr}%</em></span>`, ss.mvp && ss.mvp.up > 0 && `<span>${ic('scores')}MMR 상승 <b>${nm(ss.mvp.s)}</b> <em class="mono">+${Math.round(ss.mvp.up)}</em></span>`, ss.most && `<span>${ic('flame')}최다 출전 <b>${nm(ss.most)}</b> <em class="mono">${ss.most.g}판</em></span>`].filter(Boolean).join('');
  // 휴대폰(600px 이하)에서는 순위 기준·시즌 기록을 접어 두고 '기준' 버튼으로 펼친다(순위표가 화면 아래로 밀리지 않게). PC는 늘 펼침
  return `<div class="sz-bar${LB.more ? ' more' : ''}">${seg}
    <div class="sz-info"><b>${szName(k)}</b><small>${szMonths(k)}${ss.done ? ' · 종료' : ` · 남은 ${left}일`}</small><button class="sz-tog" data-a="szMore" aria-expanded="${!!LB.more}">기준${rec ? '·기록' : ''}<i aria-hidden="true">▾</i></button></div>
    <p class="sz-rule">${ss.n ? `순위 기준: 이 시즌 <b>${ss.need}판 이상</b> 뛴 소환사 중 승률 순 (같으면 판수 → MMR)` : '아직 이 시즌 경기가 없어요 · 순위 기준: 이 시즌 최다 출전 판수의 절반 이상 뛴 소환사 중 승률 순'}</p>
    ${rec ? `<div class="sz-rec">${rec}</div>` : ''}</div>`;
}
act('szMore', (d, el) => { LB.more = !LB.more; el.closest('.sz-bar')?.classList.toggle('more', LB.more); el.setAttribute('aria-expanded', LB.more); }); // 다시 그리지 않고 칸만 펼침/접기
act('lbSort', (d) => { if (LB.sort === d.k) LB.dir *= -1; else { LB.sort = d.k; LB.dir = -1; } refresh(); });
act('lbMe', () => { const r = document.querySelector('#main .tbl.lb tr.me'); if (!r) return; r.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); r.classList.remove('ping'); void r.offsetWidth; r.classList.add('ping'); });
act('goPlayer', (d) => go('#/me/' + d.id));
act('copyLink', async () => {
  const url = location.origin + location.pathname + location.search;
  try { await navigator.clipboard.writeText(url); toast('초대 링크를 복사했습니다'); } catch { prompt('이 링크를 복사하세요', url); }
});

// ---------- 경기 기록 ----------
// 새로 들어온 경기(이 화면을 연 뒤 저장된 경기)는 카드에 광택이 한 번 스친다. 처음 그릴 때 한 번만, 2시간 안의 경기만(읽기·쓰기 없음)
const MSEEN = { ids: null, fresh: new Set() };
function noteMatches() {
  const all = S.store?.data?.matches || {}, ids = Object.keys(all);
  if (!MSEEN.ids) { MSEEN.ids = new Set(ids); return; }
  for (const id of ids) if (!MSEEN.ids.has(id)) {
    MSEEN.ids.add(id);
    if (Date.now() - (+all[id]?.at || 0) < 2 * 3600e3) { MSEEN.fresh.add(id); if (MF.open && !all[id].deleted) MF.open.add(dayKey(+all[id].at)); } // 새 경기의 날짜는 펼쳐서 보이게
  }
}
const takeFresh = (id) => (MSEEN.fresh.delete(id) ? ' fresh' : '');
export function matchCard(m, tools = true) {
  if (!MSEEN.ids) noteMatches();
  const mi = S.st.MI[m.id];
  const team = (side) => `<div class="team ${side} ${m.winner === side ? 'win' : 'lose'}">
    <div class="th"><b>${side === 'blue' ? 'BLUE' : 'RED'}</b><em>${m.winner === side ? 'VICTORY' : 'DEFEAT'}</em><small class="mono">${mi.bs !== undefined ? (side === 'blue' ? mi.bs : mi.rs) : ''}</small></div>
    ${m[side].map((id, i) => { const k = m.kda?.[id]; return `<div class="pl">${LANE_ICON[LANES[i]]}${champIcon(m.champs?.[side]?.[i], 'sm')}<a href="#/me/${id}">${gname(id)}</a>${k ? `<small class="mono">${k.join('/')}</small>` : ''}</div>`; }).join('')}
    ${(m.bans?.[side] || []).some(Boolean) ? `<div class="bans">BAN ${m.bans[side].filter(Boolean).map((b) => champIcon(b, 'sm')).join('')}</div>` : ''}
  </div>`;
  return `<div class="mcard${takeFresh(m.id)}">
    <div class="mhd"><b class="mono">#${mi.no}</b><span>${fmtDT(m.at)}</span><span class="mut"><em class="m-hide">예상 </em>블루 ${Math.round(mi.pBlue * 100)}%</span>${mi.upset ? '<span class="tag bad">UPSET</span>' : ''}
      ${m.stats ? '<span class="tag gold">REPLAY</span>' : ''}<span class="grow"></span><button class="btn xs" data-a="matchDetail" data-id="${m.id}">상세</button>${tools && !m.stats ? `<button class="btn xs gold" data-a="matchReplay" data-id="${m.id}" title="이 경기의 .rofl 파일을 넣으면 상세 기록이 채워집니다">리플레이</button>` : ''}
      ${tools ? ddMenu(`<button data-a="editMatch" data-id="${m.id}">${ic('edit')}수정</button><button class="danger" data-a="delMatch" data-id="${m.id}">${ic('trash')}삭제</button>`, 'xs') : ''}</div>
    <div class="vs">${team('blue')}${team('red')}</div></div>`;
}
// 경기 기록: 날짜별로 접어 두고(가장 최근 날짜만 펼침), 선수 필터와 검색으로 원하는 경기만 본다.
// 페이지에 들어올 때마다 필터·검색·펼침 상태는 처음 상태로 돌아간다.
const MF = { sel: [], q: '', mode: 'all', open: null, chips: false, lim: 30, key: '' };
const MF_STEP = 30; // '더 보기' 한 번에 펼친 경기 카드 30개 · 날짜 15개씩
const resetMF = () => { MF.sel = []; MF.q = ''; MF.mode = 'all'; MF.open = null; MF.chips = false; MF.lim = MF_STEP; };
addEventListener('hashchange', () => { if (/^#\/matches\/?$/.test(location.hash)) resetMF(); });
const squash = (s) => String(s || '').replace(/\s/g, '').toLowerCase();
function matchHit(m) {
  const all = [...m.blue, ...m.red];
  if (MF.sel.length) {
    if (!MF.sel.every((id) => all.includes(id))) return false;
    if (MF.sel.length > 1 && MF.mode !== 'all') {
      const sides = MF.sel.map((id) => (m.blue.includes(id) ? 'b' : 'r'));
      const same = sides.every((x) => x === sides[0]);
      if (MF.mode === 'with' && !same) return false;
      if (MF.mode === 'vs' && same) return false;
    }
  }
  if (MF.q) {
    const q = squash(MF.q), qc = cho(q);
    const words = [...all.map((id) => S.st.P[id]?.name || ''), ...(m.champs?.blue || []), ...(m.champs?.red || []), '#' + (S.st.MI[m.id]?.no ?? '')].filter(Boolean).map(squash);
    if (!words.some((w) => w.includes(q) || cho(w).includes(qc))) return false;
  }
  return true;
}
// 날짜 줄의 '그날 최다승'(2026-12-07): 그날 가장 많이 이긴 사람(같으면 판수 적은 쪽 → 이름순). 2승 이상일 때만
function dayMvp(list) {
  const w = {}, g = {};
  for (const m of list) for (const side of ['blue', 'red']) for (const id of m[side]) { if (!id) continue; g[id] = (g[id] || 0) + 1; if (m.winner === side) w[id] = (w[id] || 0) + 1; }
  const best = Object.keys(w).sort((a, b) => w[b] - w[a] || g[a] - g[b] || pname(a).localeCompare(pname(b), 'ko'))[0];
  return best && w[best] >= 2 ? `<em class="mf-mvp" title="그날 가장 많이 이긴 사람">${ic('crown', 'ie')}${esc(pname(best))}<b class="mono">${w[best]}승</b></em>` : '';
}
// 경기 기록 선수 칩 줄(휴대폰에서 옆으로 밀림): 오른쪽에 더 있으면 끝을 흐리게(.mfx.more, 2026-12-15). 흐림은 바깥 틀 덧칠(스크롤 칸에 mask는 아이폰에서 안 보이는 문제)
const mfFade = () => document.querySelectorAll('#main .mfx').forEach((x) => { const c = x.firstElementChild; if (c) x.classList.toggle('more', c.scrollWidth - c.clientWidth > 4 && c.scrollLeft + c.clientWidth < c.scrollWidth - 4); });
document.addEventListener('scroll', (e) => { if (e.target.classList?.contains('mf-chips')) mfFade(); }, { capture: true, passive: true });
addEventListener('resize', () => S.page === 'matches' && mfFade(), { passive: true });
page('matches', {
  css: ['matches'], // 화면 전용 스타일(css/p-matches.css): 검정·금 판 · 미드나잇·버건디 · 금빛 승리
  after() { mfFade(); },
  render() {
    const st = S.st, days = [...st.days].reverse();
    if (!st.matches.length) return `<h1>${ic('matches')}경기 기록</h1><div class="panel empty">아직 기록된 경기가 없습니다.<br><a class="btn pri" href="#/today">첫 경기 기록하기</a></div>`;
    const filtering = MF.sel.length > 0 || !!MF.q.trim();
    if (!MF.open) MF.open = new Set(days.slice(0, 1)); // 처음에는 가장 최근 날짜만 펼친다
    const hits = filtering ? st.matches.filter(matchHit) : st.matches;
    const played = st.list.filter((s) => s.g > 0).sort((a, b) => b.g - a.g || a.name.localeCompare(b.name, 'ko'));
    const chip = (s) => `<button class="mf-chip ${MF.sel.includes(s.id) ? 'on' : ''}" data-a="mfSel" data-id="${s.id}">${esc(s.name)}<small>${s.g}</small></button>`;
    const shown = MF.chips ? played : played.slice(0, 12);
    const filters = `<div class="panel mf">
      <div class="mf-top"><label class="mf-q">${ic('target')}<input id="mfq" class="inp" placeholder="선수·챔피언·경기 번호 (초성 OK)" value="${esc(MF.q)}" data-i="mfQ" autocomplete="off"></label>
        ${filtering ? `<span class="tag ok">${hits.length}경기 일치</span><button class="btn ghost xs" data-a="mfClear">${ic('x')}필터 해제</button>` : ''}</div>
      <div class="mfx"><div class="mf-chips">${shown.map(chip).join('')}${played.length > 12 ? `<button class="mf-more" data-a="mfChips">${MF.chips ? '접기' : `+${played.length - 12}명 더`}</button>` : ''}</div></div>
      ${MF.sel.length > 1 ? `<div class="seg mf-mode">${[['all', '모두 출전'], ['with', '같은 팀'], ['vs', '맞대결']].map(([k, t]) => `<button class="${MF.mode === k ? 'on' : ''}" data-a="mfMode" data-m="${k}">${t}</button>`).join('')}</div>` : ''}
    </div>`;
    const key = [MF.sel.join(','), MF.q.trim(), MF.mode].join('|');
    if (key !== MF.key) { MF.key = key; MF.lim = MF_STEP; } // 검색 조건이 바뀌면 처음 30개부터
    const byDay = {}; for (const m of hits) (byDay[st.MI[m.id].day] ||= []).push(m);
    // 한 번에 날짜 15개 · 펼친 경기 카드 30개까지만 그리고 맨 아래 '더 보기'를 단다(경기가 쌓여도 화면이 느려지지 않게)
    let left = MF.lim, dleft = MF.lim / 2, rest = 0, stop = false; const parts = [];
    for (const d of days) {
      const ms = byDay[d]; if (!ms) continue;
      const open = filtering || MF.open.has(d);
      if (stop || dleft <= 0 || (open && left <= 0)) { rest += ms.length; stop = true; continue; }
      const list = ms.slice().reverse(), cut = open ? list.slice(0, left) : [];
      dleft--;
      if (open) { left -= cut.length; if (cut.length < list.length) { rest += list.length - cut.length; stop = true; } }
      const bw = list.filter((m) => m.winner === 'blue').length;
      parts.push(`<h3 class="day mf-day ${open ? 'open' : ''}" data-a="mfDay" data-d="${d}"><span class="mono">${fmtDay(d)}</span><small>${list.length}경기 · 블루 ${bw}승 / 레드 ${list.length - bw}승</small>${dayMvp(list)}<span class="grow"></span>${filtering ? '' : `<i class="mf-tg">${open ? '접기' : '펼치기'}${ic('down')}</i>`}</h3>
        ${open ? `<div class="mlist">${cut.map((m) => matchCard(m)).join('')}</div>` : ''}`);
    }
    const body = parts.join('') + (rest > 0 ? `<button class="btn block mf-lim" data-a="mfMore">더 보기 · 남은 ${rest}경기</button>` : '');
    return `<div class="h2row"><h1>${ic('matches')}경기 기록</h1><span class="tag">${st.matches.length}경기</span><span class="grow"></span>
      ${filtering ? '' : `<button class="btn ghost" data-a="mfAll">${MF.open.size >= days.length ? '모두 접기' : '모두 펼치기'}</button>`}<button class="btn" data-a="exportCsv">${ic('down')}CSV 내보내기</button></div>
    ${filters}
    ${body || '<div class="panel empty">조건에 맞는 경기가 없습니다.</div>'}`;
  },
});
act('mfSel', (d) => { MF.sel = MF.sel.includes(d.id) ? MF.sel.filter((x) => x !== d.id) : [...MF.sel, d.id]; if (MF.sel.length < 2) MF.mode = 'all'; refresh(); });
// 검색: 한글 조합 중에는 다시 그리지 않고(글자가 깨진다), 조합이 끝나거나 입력이 멈추면 반영한다
let mfT = 0;
act('mfQ', (d, el, e) => { MF.q = el.value; clearTimeout(mfT); if (e?.isComposing) return; mfT = setTimeout(refresh, 200); });
document.addEventListener('compositionend', (e) => { if (e.target.id === 'mfq') { MF.q = e.target.value; clearTimeout(mfT); mfT = setTimeout(refresh, 120); } });
act('mfMode', (d) => { MF.mode = d.m; refresh(); });
act('mfClear', () => { MF.sel = []; MF.q = ''; MF.mode = 'all'; refresh(); });
act('mfChips', () => { MF.chips = !MF.chips; refresh(); });
act('mfMore', () => { MF.lim += MF_STEP; refresh(); });
act('mfDay', (d, el, e) => { if (e.target.closest('button,a') && !e.target.closest('.mf-day > button')) return; MF.open.has(d.d) ? MF.open.delete(d.d) : MF.open.add(d.d); refresh(); });
act('mfAll', () => { const days = S.st.days; MF.open = MF.open.size >= days.length ? new Set() : new Set(days); refresh(); });
// 경기 상세: 리플레이로 입력한 경기는 피해량·골드·CS·시야·아이템까지, 손으로 입력한 경기는 라인업과 KDA만 보여 준다
act('matchDetail', (d) => {
  const m = S.store.data.matches[d.id], st = S.st, mi = st.MI[d.id]; if (!m || !mi) return;
  const has = !!m.stats, min = (m.dur || 0) / 60000, n = (v) => (+v || 0).toLocaleString('ko-KR');
  const all = [...m.blue, ...m.red].map((id) => m.stats?.[id] || {}), maxD = Math.max(1, ...all.map((x) => +x.dmg || 0)), maxT = Math.max(1, ...all.map((x) => +x.taken || 0));
  const item = (id) => (id && S.ver ? `<img class="it" src="https://ddragon.leagueoflegends.com/cdn/${S.ver}/img/item/${id}.png" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : '<span class="it"></span>');
  const team = (side) => {
    const sum = (k) => m[side].reduce((a, id) => a + (+m.stats?.[id]?.[k] || 0), 0), ks = m[side].reduce((a, id) => a.map((v, j) => v + (+m.kda?.[id]?.[j] || 0)), [0, 0, 0]);
    return `<div class="rteam ${side} ${m.winner === side ? 'win' : ''}"><div class="rth"><b>${side === 'blue' ? 'BLUE' : 'RED'}</b><em>${m.winner === side ? 'VICTORY' : 'DEFEAT'}</em><span class="mono">${Object.keys(m.kda || {}).length ? ks.join(' / ') : ''}${has ? ` · ${n(sum('gold'))}G · 피해 ${n(sum('dmg'))}` : ''}</span></div>
    <div class="tw"><table class="tbl rtbl"><thead><tr><th></th><th class="l">선수</th><th>KDA</th>${has ? '<th>CS</th><th>골드</th><th class="l">가한 피해 / 받은 피해</th><th>시야</th><th class="l">아이템</th>' : ''}</tr></thead><tbody>
    ${m[side].map((id, i) => { const k = m.kda?.[id], x = m.stats?.[id] || {}, ch = m.champs?.[side]?.[i];
      return `<tr><td>${LANE_ICON[LANES[i]]}</td><td class="l"><span class="rch">${champIcon(ch)}${x.ru?.[0] ? `<span class="md-ru">${runeImg(x.ru[0], 'ru')}${x.ru[7] ? runeImg(x.ru[7], 'ru sub') : ''}</span>` : ''}<span><b>${pname(id)}</b><small>${esc(ch || '챔피언 기록 없음')}${x.lvl ? ` · Lv${x.lvl}` : ''}</small></span></span></td>
        <td class="mono">${k ? `${k.join('/')}<small> ${((k[0] + k[2]) / Math.max(1, k[1])).toFixed(1)}</small>` : '—'}</td>
        ${has ? `<td class="mono">${n(x.cs)}<small> ${min ? ((+x.cs || 0) / min).toFixed(1) : ''}</small></td><td class="mono">${n(x.gold)}</td>
        <td class="l"><div class="dbar"><i class="d" style="width:${((+x.dmg || 0) / maxD) * 100}%"></i><span class="mono">${n(x.dmg)}</span></div><div class="dbar"><i class="t" style="width:${((+x.taken || 0) / maxT) * 100}%"></i><span class="mono">${n(x.taken)}</span></div></td>
        <td class="mono">${n(x.vis)}</td><td class="l items">${(x.items || []).map(item).join('')}</td>` : ''}</tr>`; }).join('')}
    </tbody></table></div></div>`;
  };
  modal(`${mh(`경기 #${mi.no} 상세`)}
    <div class="sub mdsub"><span class="mono">${fmtDT(m.at)}</span>${min ? `<span class="mono">${Math.floor(min)}분 ${String(Math.round((min % 1) * 60)).padStart(2, '0')}초</span>` : ''}<span>예상 블루 ${Math.round(mi.pBlue * 100)}%</span><span>점수 ${mi.bs} : ${mi.rs}</span>${mi.upset ? '<span class="tag bad">UPSET</span>' : ''}</div>
    ${team('blue')}${team('red')}
    ${has ? mdAna(m, st) : ''}
    <div class="row md-act"><span class="mut sm grow">${has ? '리플레이 기록이 적용된 경기입니다.' : '직접 입력한 기록이라 라인업과 KDA만 있습니다. 이 경기의 리플레이(.rofl)를 넣으면 CS·골드·피해량·시야·아이템이 채워집니다.'}</span>${kakaoBtn('match', m.id)}<button class="btn ghost" data-a="matchSwap" data-id="${m.id}" title="블루와 레드를 거꾸로 기록했을 때: 두 팀의 진영만 맞바꿔요(선수·챔피언·KDA·승패는 그대로)">${ic('swap')}진영 바꾸기</button><button class="btn ${has ? '' : 'gold'}" data-a="matchReplay" data-id="${m.id}">${has ? '리플레이 교체' : '리플레이 넣기'}</button></div>`, 'xwide');
});
// 2026-12-16 경기 상세 분석(리플레이 경기): 팀 지표 비교(가운데로 모이는 막대) · 라인 맞대결(골드·CS·딜·인분) · 인분 순위(MVP·ACE)
function mdAna(m, st) {
  const rs = perf(st).byMatch[m.id]; if (!rs?.length) return '';
  const X = (id) => m.stats?.[id] || {}, min = (m.dur || 0) / 60000;
  const sum = (side, f) => m[side].reduce((a, id) => a + f(id), 0);
  const kOf = (id, j) => +m.kda?.[id]?.[j] || 0;
  const rows = [['킬', (id) => kOf(id, 0)], ['골드', (id) => +X(id).gold || 0], ['챔피언 피해', (id) => +X(id).dmg || 0], ['받은 피해', (id) => +X(id).taken || 0], ['CS', (id) => +X(id).cs || 0], ['시야 점수', (id) => +X(id).vis || 0], ['오브젝트 피해', (id) => +X(id).obj || 0], ['포탑 파괴', (id) => +X(id).tw || 0]];
  const k = (v) => (v >= 10000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v).toLocaleString('ko-KR'));
  const cmp = rows.map(([t, f]) => { const b = sum('blue', f), r = sum('red', f), tot = b + r; if (!tot) return '';
    return `<div class="md-cr"><span class="mono ${b > r ? 'lead' : ''}">${k(b)}</span><span class="md-cb"><i class="b" style="width:${((b / tot) * 100).toFixed(1)}%"></i><i class="r" style="width:${((r / tot) * 100).toFixed(1)}%"></i></span><span class="mono ${r > b ? 'lead' : ''}">${k(r)}</span><small>${t}</small></div>`; }).join('');
  const by = Object.fromEntries(rs.map((r) => [r.id, r]));
  const lanes = LANES.map((l, i) => { const a = by[m.blue[i]], b = by[m.red[i]]; if (!a || !b) return '';
    const g = a.laneG ?? 0.5, c = a.laneC ?? 0.5, dd = (+X(a.id).dmg || 0) - (+X(b.id).dmg || 0), lead = (g - 0.5) + (c - 0.5) * 0.5 + (a.inb - b.inb) * 0.2;
    return `<div class="md-ln ${lead > 0.02 ? 'bw' : lead < -0.02 ? 'rw' : ''}"><span class="md-lp b">${champIcon(a.champ)}<b>${pname(a.id)}</b><small class="mono">${a.inb.toFixed(1)}인분</small></span>
      <span class="md-lm"><em>${LANE_ICON[l]}</em><span class="md-gb" title="골드 ${Math.round(g * 100)} : ${100 - Math.round(g * 100)}"><i style="width:${(g * 100).toFixed(1)}%"></i></span><small class="mono">골드 ${Math.round(g * 100)}:${100 - Math.round(g * 100)} · CS ${Math.round(c * 100)}:${100 - Math.round(c * 100)} · 딜 ${dd >= 0 ? '+' : ''}${k(dd)}</small></span>
      <span class="md-lp r">${champIcon(b.champ)}<b>${pname(b.id)}</b><small class="mono">${b.inb.toFixed(1)}인분</small></span></div>`; }).join('');
  const rank = [...rs].sort((a, b) => a.rank - b.rank), mx = Math.max(...rank.map((r) => r.inb));
  const rk = rank.map((r) => `<div class="md-rk ${r.side}"><i class="mono">${r.rank}</i>${champIcon(r.champ)}<b>${pname(r.id)}</b>${r.mvp ? '<em class="bd mvp">MVP</em>' : r.ace ? '<em class="bd ace">ACE</em>' : ''}<span class="md-rb"><u style="width:${((r.inb / mx) * 100).toFixed(1)}%"></u></span><span class="mono">${r.inb.toFixed(2)}</span><small class="mono">킬관여 ${Math.round(r.kp * 100)}% · 딜 ${Math.round(r.dmgSh * 100)}%</small></div>`).join('');
  return `<div class="md-ana"><h3>${ic('target')}경기 분석</h3>
    <div class="md-ag"><section><h4>팀 지표 <small>블루 ↔ 레드</small></h4>${cmp}</section><section><h4>인분 순위 <small>팀 다섯 명 합 = 5인분</small></h4>${rk}</section></div>
    <section><h4>라인 맞대결 <small>골드·CS 비율 = 블루 : 레드${min ? ` · ${Math.round(min)}분 경기` : ''}</small></h4>${lanes}</section></div>`;
}
// 2026-12-16 리그 메타 대시보드(챔피언 화면 '리그 메타' 탭): 진영 승률·경기 시간·예측 적중률 추이·라인 영향력·라인별 자원 분배·아이템 메타
const wil = (w, g, z = 1.645) => { if (!g) return 0; const p = w / g, d = 1 + (z * z) / g; return Math.round(((z * Math.sqrt((p * (1 - p)) / g + (z * z) / (4 * g * g))) / d) * 100); };
function metaHTML(st) {
  const ms = st.matches, n = ms.length; if (!n) return '<div class="panel empty">경기 기록이 아직 없어요.</div>';
  const bw = ms.filter((m) => m.winner === 'blue').length, durs = ms.map((m) => (m.dur || 0) / 60000).filter((x) => x >= 5), avgD = durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : 0;
  const pred = ms.map((m) => { const p = st.MI[m.id]?.pBlue ?? 0.5; return Math.abs(p - 0.5) < 0.005 ? null : (p > 0.5) === (m.winner === 'blue'); }).filter((x) => x !== null);
  const acc = pred.length ? Math.round((pred.filter(Boolean).length / pred.length) * 100) : null, P = perf(st), rep = new Set(P.rows.map((r) => r.m.id)).size;
  const kpi = (t, v, sub, cls = '') => `<div class="mt-k ${cls}"><small>${t}</small><b class="mono">${v}</b><span>${sub}</span></div>`;
  // 예측 적중률 추이: 최근 30경기 이동 적중률
  const W = 30, roll = pred.length > W ? pred.map((_, i) => (i < W - 1 ? null : pred.slice(i - W + 1, i + 1).filter(Boolean).length / W)).filter((x) => x !== null) : [];
  const line = roll.length > 1 ? (() => { const w = 600, h = 120, X = (i) => (i / (roll.length - 1)) * w, Y = (v) => h - ((v - 0.3) / 0.5) * h;
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" class="mt-line"><line x1="0" x2="${w}" y1="${Y(0.5)}" y2="${Y(0.5)}" class="half"/><polyline points="${roll.map((v, i) => `${X(i).toFixed(1)},${Math.max(0, Math.min(h, Y(v))).toFixed(1)}`).join(' ')}"/></svg><p class="mut sm">최근 ${W}경기 이동 적중률 · 점선 = 50%(동전 던지기) · 지금 ${Math.round(roll[roll.length - 1] * 100)}%</p>`; })() : '<p class="mut sm">경기가 30판을 넘으면 추이를 그려요.</p>';
  // 경기 시간 분포 + 구간별 블루 승률
  const DB = [[0, 20, '~20분'], [20, 25, '20~25'], [25, 30, '25~30'], [30, 35, '30~35'], [35, 40, '35~40'], [40, 999, '40분~']];
  const dm = ms.filter((m) => (m.dur || 0) >= 5 * 60000), dbins = DB.map(([a, b, t]) => { const g = dm.filter((m) => m.dur / 60000 >= a && m.dur / 60000 < b); return { t, n: g.length, bw: g.filter((m) => m.winner === 'blue').length }; }), dmx = Math.max(1, ...dbins.map((x) => x.n));
  const dur = dm.length ? `<div class="mt-hist">${dbins.map((x) => `<span title="${x.t} · ${x.n}경기${x.n ? ` · 블루 승률 ${Math.round((x.bw / x.n) * 100)}%` : ''}"><i style="--h:${(x.n / dmx).toFixed(3)}"><u style="--b:${x.n ? (x.bw / x.n).toFixed(3) : 0.5}"></u></i><b class="mono">${x.n}</b><small>${x.t}</small></span>`).join('')}</div><p class="mut sm">막대 = 경기 수 · 안쪽 파랑 비율 = 그 시간대 블루 승률</p>` : '<p class="mut sm">경기 시간은 리플레이를 올린 경기부터 모여요.</p>';
  // 라인 영향력: 그 라인 라인전(골드 비율)을 이긴 팀의 승률. 높을수록 그 라인이 승패를 크게 좌우
  const inf = LANES.map((l) => { const rr = P.rows.filter((r) => r.side === 'blue' && r.lane === l && r.laneG !== null && Math.abs(r.laneG - 0.5) > 0.01); const won = rr.filter((r) => (r.laneG > 0.5) === r.win).length; return { l, n: rr.length, wr: rr.length ? won / rr.length : null }; });
  const shares = LANES.map((l) => { const rr = P.rows.filter((r) => r.lane === l); const av = (k) => (rr.length ? rr.reduce((a, r) => a + (r[k] || 0), 0) / rr.length : 0); return { l, gold: av('goldSh'), dmg: av('dmgSh'), tank: av('tankSh') }; });
  const infH = P.rows.length ? `<div class="mt-inf">${[...inf].sort((a, b) => (b.wr ?? 0) - (a.wr ?? 0)).map((x) => `<div style="--lc:${LANE_COLOR[x.l]}"><span>${LANE_ICON[x.l]}${LANE_NAME[x.l]}</span><span class="mt-bar"><i style="width:${x.wr === null ? 0 : Math.max(0, (x.wr - 0.4) / 0.6) * 100}%"></i></span><b class="mono">${x.wr === null ? '—' : Math.round(x.wr * 100) + '%'}</b><small class="mono">${x.n}경기 ±${wil(Math.round((x.wr || 0) * x.n), x.n)}</small></div>`).join('')}</div><p class="mut sm">그 라인에서 골드를 더 번 팀의 승률(리플레이 경기) · 높을수록 그 라인이 승패를 크게 좌우</p>` : '<p class="mut sm">리플레이 경기가 쌓이면 보여요.</p>';
  const shH = P.rows.length ? `<div class="mt-sh">${shares.map((x) => `<div style="--lc:${LANE_COLOR[x.l]}"><span>${LANE_ICON[x.l]}</span>${[['골드', x.gold, 'g'], ['딜', x.dmg, 'd'], ['탱킹', x.tank, 't']].map(([t, v, c]) => `<span class="mt-sv ${c}" title="${t} ${Math.round(v * 100)}%"><i style="--w:${Math.min(1, v / 0.4).toFixed(3)}"></i><small>${t}</small><b class="mono">${Math.round(v * 100)}%</b></span>`).join('')}</div>`).join('')}</div><p class="mut sm">라인별로 팀 안에서 가져가는 평균 비중(팀 합 100%)</p>` : '';
  // 아이템 메타: 리그에서 많이 간 완성 아이템 TOP 10
  const IT = {}; if (itemsReady()) for (const r of P.rows) for (const x of new Set(r.m.stats?.[r.id]?.items || [])) { if (!x || itemInfo(x)?.kind !== 'core') continue; const o = (IT[x] ||= { x, g: 0, w: 0 }); o.g++; if (r.win) o.w++; }
  const itL = Object.values(IT).sort((a, b) => b.g - a.g).slice(0, 10);
  const itH = itL.length ? `<div class="mt-it">${itL.map((o, i) => `<div><i class="mono">${i + 1}</i>${ddItem(o.x)}<b>${esc(itemInfo(o.x)?.name || '')}</b><span class="mono">${o.g}회</span><span class="mono ${wrClass(pct(o.w, o.g))}">${pct(o.w, o.g)}%</span></div>`).join('')}</div>` : `<p class="mut sm">${P.rows.length ? '아이템 정보를 불러오는 중…' : '리플레이 경기가 쌓이면 보여요.'}</p>`;
  return `<div class="mt-kpi">${kpi('경기', n.toLocaleString(), `리플레이 분석 ${rep}경기 (${Math.round((rep / n) * 100)}%)`)}${kpi('블루 승률', Math.round((bw / n) * 100) + '%', `±${wil(bw, n)}%p · 레드 ${n - bw}승`, Math.abs(bw / n - 0.5) > 0.06 ? 'hot' : '')}${kpi('평균 경기 시간', avgD ? `${Math.floor(avgD)}분 ${String(Math.round((avgD % 1) * 60)).padStart(2, '0')}초` : '—', durs.length ? `${durs.length}경기 기준` : '리플레이 경기부터')}${kpi('예측 적중률', acc === null ? '—' : acc + '%', `${pred.length}경기 · 라인 점수로 본 우세 팀이 이긴 비율`)}${kpi('이변', Math.round((ms.filter((m) => st.MI[m.id]?.upset).length / n) * 100) + '%', '열세 예상 팀이 이긴 경기')}</div>
  <div class="mt-g">
    <section class="panel"><div class="ph"><b>예측 적중률 추이</b></div>${line}</section>
    <section class="panel"><div class="ph"><b>경기 시간 분포</b></div>${dur}</section>
    <section class="panel"><div class="ph"><b>라인 영향력</b></div>${infH}</section>
    <section class="panel"><div class="ph"><b>라인별 자원 분배</b></div>${shH || '<p class="mut sm">리플레이 경기가 쌓이면 보여요.</p>'}</section>
    <section class="panel mt-wide"><div class="ph"><b>아이템 메타</b><small class="mut">리그에서 많이 간 완성 아이템 · 승률</small></div>${itH}</section>
  </div>`;
}
// 진영 바꾸기: 블루/레드를 거꾸로 적은 경기를 바로잡는다. 두 팀이 통째로 자리를 바꿀 뿐 누가 누구와 한 팀이었는지, 누가 이겼는지는 그대로다.
// 바꾸는 값: 선수 목록·챔피언·밴·승리 진영·저장 당시 점수(bs↔rs, 블루 예상 승률 → 1-값). KDA·리플레이 기록(stats)은 선수 id 기준이라 그대로.
// 바꾸기 전 경기는 되돌리기 기록(history 'match-edit')에 남긴다. 다시 누르면 원래대로 돌아간다.
act('matchSwap', async (d) => {
  const m = S.store.data.matches[d.id]; if (!m || m.deleted) return;
  if (!confirm(`#${S.st.MI[m.id]?.no ?? ''} 경기의 블루와 레드를 맞바꿀까요?\n같은 팀 구성·승패·KDA는 그대로이고, 진영만 바뀝니다. 다시 누르면 원래대로 돌아가요.`)) return;
  const patch = flipSides(m);
  try {
    await history('match-edit', m);
    await S.store.patch('matches', m.id, patch);
    toast('진영을 바꿨어요'); closeModal();
  } catch (e) { toast('바꾸기 실패: ' + (e.code || e.message)); }
});
act('editMatch', (d) => go('#/today/edit/' + d.id));
act('delMatch', (d) => needAdmin(async () => {
  const m = S.store.data.matches[d.id];
  if (!m || !confirm(`#${S.st.MI[m.id].no} 경기를 삭제할까요? (관리 > 삭제된 경기에서 복구할 수 있습니다)`)) return;
  await history('match-delete', m);
  await S.store.patch('matches', m.id, { deleted: true });
  toast('삭제했습니다');
}));
export function exportMatches() {
  const st = S.st, L = LANES.map((l) => LANE_NAME[l]);
  const head = ['번호', '일시', '시리즈', '승리팀', ...L.map((l) => '블루 ' + l), ...L.map((l) => '레드 ' + l), ...L.map((l) => '블루챔프 ' + l), ...L.map((l) => '레드챔프 ' + l), '블루 밴', '레드 밴', '블루 점수', '레드 점수', '블루 예상승률', ...L.map((l) => '블루KDA ' + l), ...L.map((l) => '레드KDA ' + l)];
  const nm = (id) => st.P[id]?.name || S.store.data.players[id]?.name || id;
  const rows = st.matches.map((m) => {
    const mi = st.MI[m.id], d = new Date(m.at);
    const dt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const ch = (s) => LANES.map((_, i) => m.champs?.[s]?.[i] || ''), kd = (s) => m[s].map((id) => (m.kda?.[id] || []).join('/'));
    return [mi.no, dt, m.seriesId || '', m.winner === 'blue' ? '블루' : '레드', ...m.blue.map(nm), ...m.red.map(nm), ...ch('blue'), ...ch('red'), (m.bans?.blue || []).filter(Boolean).join(' '), (m.bans?.red || []).filter(Boolean).join(' '), mi.bs, mi.rs, Math.round(mi.pBlue * 100) + '%', ...kd('blue'), ...kd('red')];
  });
  download(`내전_경기기록_${new Date().toISOString().slice(0, 10)}.csv`, csv([head, ...rows]));
}
act('exportCsv', exportMatches);

// ---------- 챔피언 ----------
const CH = { sort: 'tier', dir: 1, q: '', lane: 'all', sz: 'all', view: 'champ' }; // view: 'champ' 챔피언 · 'meta' 리그 메타(2026-12-16) // 처음엔 전체 챔피언 티어 · sz: 시즌 고르기('all' = 통산, 'cur' = 이번 시즌, 그 밖 = 시즌 키)
// 시즌 고르기(랭킹과 같은 모양): 시즌 통계는 시즌마다 한 번만 계산해 기억(core.js szStats)
const chSzSeg = () => { const cur = szCur(); return `<div class="sz-seg ch-sz" role="tablist">${szList().map((q) => `<button class="${(CH.sz === 'cur' ? cur : CH.sz) === q ? 'on' : ''}" data-a="chSz" data-v="${q === cur ? 'cur' : q}" role="tab">${szShort(q)}${q === cur ? '<i>진행 중</i>' : ''}</button>`).join('')}<button class="${CH.sz === 'all' ? 'on' : ''}" data-a="chSz" data-v="all" role="tab">통산</button></div>`; };
act('chSz', (d) => { CH.sz = d.v; refresh(); });
// 티어: 보정 승률(표본이 적을수록 50%에 가깝게) + 선택 빈도 가산점
const tierVal = (c, maxG) => ((c.w + 3) / (c.g + 6)) * 100 + (c.g / maxG) * 8;
function tierOf(c, maxG) {
  if (!c.g) return 0;
  const v = tierVal(c, maxG);
  return v >= 64 ? 1 : v >= 56 ? 2 : v >= 48 ? 3 : v >= 42 ? 4 : 5;
}
page('champs', {
  render() {
    const st = CH.sz === 'all' ? S.st : szStats(CH.sz === 'cur' ? szCur() : CH.sz).st, q = CH.q.replace(/\s/g, ''), maxG = Math.max(1, ...st.champs.map((c) => c.g));
    const all = st.champs.map((c) => ({ ...c, tier: tierOf(c, maxG) }));
    const picked = all.filter((c) => c.g), totalPicks = picked.reduce((a, c) => a + c.g, 0);
    if (!picked.length) return `<h1>${ic('champs')}챔피언 분석</h1>${chSzSeg()}<div class="panel empty">${CH.sz === 'all' ? '챔피언 기록이 없습니다. 경기 입력 때 챔피언을 고르면 이곳에 티어와 통계가 쌓입니다.' : '이 시즌에는 아직 챔피언 기록이 없어요.'}</div>`;
    const val = { tier: (c) => c.tier || 9, g: (c) => c.g, w: (c) => c.w, wr: (c) => (c.g ? c.w / c.g : -1) };
    CH.rows = all.map((c) => ({ name: c.name, key: c.name.replace(/\s/g, ''), tier: c.tier, g: c.g, w: c.w }));
    const rows = [...all].sort((a, b) => CH.dir * (val[CH.sort](a) - val[CH.sort](b)) || b.g - a.g || b.w - a.w);
    const th = (k, t) => `<th class="s ${CH.sort === k ? 'on' : ''}" data-a="chSort" data-k="${k}">${t}${CH.sort === k ? (CH.dir < 0 ? ' ▾' : ' ▴') : ''}</th>`;
    const topN = picked.slice(0, 7), topMax = topN[0].g;
    // "전체" 탭에서도 표시를 유지한다: 어느 한 라인에서라도 OP/꿀벌이면 붙인다(둘 다면 OP 우선)
    const marks = {};
    if (CH.lane === 'all') LANES.forEach((l) => laneTierList(l, st).forEach((c) => { if (c.mark && marks[c.name] !== 'op') marks[c.name] = c.mark; }));
    const tl = CH.lane === 'all' ? picked.map((c) => ({ ...c, mark: marks[c.name] })) : laneTierList(CH.lane, st);
    return `<div class="h2row"><h1>${ic('champs')}챔피언 분석</h1><span class="tag">${picked.length}종 · ${totalPicks}픽 · 다양성 ${Math.round((picked.length / totalPicks) * 100)}%</span><span class="grow"></span><a class="btn xs ghost ch-meta" href="#/meta">${ic('meta')}리그 분석</a><span class="chq-w"><input id="chq" class="inp" placeholder="챔피언 검색" value="${esc(CH.q)}" data-i="chQ" autocomplete="off" aria-controls="chq-r"><span class="chq-r" id="chq-r" hidden></span></span></div>
    ${chSzSeg()}
    <div class="chtop lean one">
      <div class="stat gold toprank"><small>MOST PICKED · 선택 순위 TOP ${topN.length}</small><div class="trk">${topN.map((c, i) => `<div class="trk-r r${i + 1}" style="--d:${i}"><i class="mono">${i + 1}</i>${champIcon(c.name, 'sm')}<span>${esc(c.name)}</span><u><s style="width:${(c.g / topMax) * 100}%"></s></u><b class="mono">${c.g}<small>픽</small></b><em class="mono ${wrClass(pct(c.w, c.g))}">${pct(c.w, c.g)}%</em></div>`).join('')}</div></div>
    </div>
    <div class="sec-h"><h2>티어 리스트</h2><span class="mut sm">보정 승률(표본 반영) + 선택 빈도 기준 · 내전 데이터 한정</span><span class="grow"></span><span class="asof mono">기준 ${today()}</span></div>
    ${laneSeg(CH.lane, 'chLane', true)}
    <div class="tiers">${tierRows(tl, { pctOn: true }) || `<p class="mut sm center">${CH.lane === 'all' ? '' : LANE_NAME[CH.lane] + ' '}챔피언 기록이 아직 없습니다.</p>`}</div>
    <div class="sec-h"><h2>전체 통계</h2></div>
    <div class="tw"><table class="tbl"><thead><tr>${th('tier', '티어')}<th class="l">챔피언</th>${th('g', '픽')}${th('w', '승')}${th('wr', '승률')}</tr></thead>
    <tbody id="chtb">${rows.map((c) => {
      const key = c.name.replace(/\s/g, '');
      return `<tr data-n="${esc(key)}" ${q && !key.includes(q) ? 'hidden' : ''}><td>${c.tier ? `<span class="tbadge t${c.tier}">${c.tier}</span>` : '<span class="mut">-</span>'}</td><td class="l nm chp" data-a="chPop" data-n="${esc(c.name)}">${champIcon(c.name, 'sm')} ${esc(c.name)}</td>${num(`<span class="mono">${c.g}</span>`)}${num(`<span class="mono">${c.w}</span>`)}${num(wrBar(c.w, c.g))}</tr>`;
    }).join('')}<tr class="ch-none" ${rows.some((c) => !q || c.name.replace(/\s/g, '').includes(q)) ? 'hidden' : ''}><td colspan="5" class="empty">검색 결과가 없습니다.</td></tr></tbody></table></div>`;
  },
});
act('chLane', (d) => { CH.lane = d.l; refresh(); });
// 2026-12-17 리그 분석(예전 챔피언 화면의 '리그 메타' 탭)을 따로 화면으로: 블루 승률·예측 적중률·경기 시간·라인 영향력·자원 분배·아이템 메타
page('meta', {
  render() {
    const st = CH.sz === 'all' ? S.st : szStats(CH.sz === 'cur' ? szCur() : CH.sz).st;
    return `<div class="h2row"><h1>${ic('meta')}리그 분석</h1><span class="tag">경기 ${st.matches.length}판</span><span class="grow"></span><a class="btn xs ghost" href="#/champs">${ic('champs')}챔피언</a></div>${chSzSeg()}${st.matches.length ? metaHTML(st) : '<div class="panel empty">경기 기록이 아직 없어요.</div>'}`;
  },
});
act('chSort', (d) => { if (CH.sort === d.k) CH.dir *= -1; else { CH.sort = d.k; CH.dir = d.k === 'tier' ? 1 : -1; } refresh(); });
// 검색: 화면 전체를 다시 그리지 않고 표의 줄만 숨김/보임(입력칸이 바뀌지 않아 한글 조합이 끊기지 않음)
// + 검색창 바로 아래에 결과(최대 8개: 아이콘·티어·픽·승률)를 작게 띄우고, 누르면 아래 전체 통계 표의 그 줄로 이동해 반짝
function chSuggest() {
  const box = document.getElementById('chq-r'); if (!box) return;
  const q = CH.q.replace(/\s/g, '');
  if (!q) { box.hidden = true; box.innerHTML = ''; return; }
  const hit = (CH.rows || []).filter((c) => c.key.includes(q)).sort((a, b) => (b.key.startsWith(q) - a.key.startsWith(q)) || b.g - a.g || a.name.localeCompare(b.name, 'ko'));
  box.innerHTML = hit.length ? hit.slice(0, 8).map((c) => `<button type="button" class="chq-i" data-a="chGo" data-n="${esc(c.key)}">${champIcon(c.name, 'sm')}<b>${esc(c.name)}</b>${c.tier ? `<span class="tbadge t${c.tier}">${c.tier}</span>` : ''}<small>${c.g ? `${c.g}픽 · 승률 ${pct(c.w, c.g)}%` : '기록 없음'}</small></button>`).join('') + (hit.length > 8 ? `<small class="chq-more">그 외 ${hit.length - 8}개는 아래 표에서</small>` : '')
    : '<small class="chq-more">검색 결과가 없어요</small>';
  box.hidden = false;
}
act('chQ', (d, el) => {
  CH.q = el.value; const q = CH.q.replace(/\s/g, ''), tb = document.getElementById('chtb'); if (!tb) return refresh();
  let any = false; tb.querySelectorAll('tr[data-n]').forEach((tr) => { const on = !q || tr.dataset.n.includes(q); tr.hidden = !on; any ||= on; });
  const none = tb.querySelector('.ch-none'); if (none) none.hidden = any;
  chSuggest();
});
act('chGo', (d) => {
  const box = document.getElementById('chq-r'); if (box) box.hidden = true;
  const tr = document.querySelector(`#chtb tr[data-n="${CSS.escape(d.n)}"]`); if (!tr) return;
  tr.hidden = false;
  tr.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  tr.classList.remove('ch-hit'); void tr.offsetWidth; tr.classList.add('ch-hit');
});
// 검색창을 다시 누르면 결과 다시 보이기, 바깥을 누르거나 Esc면 닫기(검색어·표 거르기는 그대로)
document.addEventListener('focusin', (e) => { if (e.target.id === 'chq' && CH.q.trim()) chSuggest(); });
document.addEventListener('pointerdown', (e) => { const box = document.getElementById('chq-r'); if (box && !box.hidden && !e.target.closest('.chq-w')) box.hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || e.isComposing) return; const box = document.getElementById('chq-r'); if (box && !box.hidden) { box.hidden = true; e.stopPropagation(); } }, true);

// ---------- 피어리스: 시리즈에서 이미 나온 챔피언(입력 화면에서 잠금에 씀) ----------
export function seriesUsed(seriesId, exceptMatchId) {
  const used = {};
  (S.st.series.find((s) => s.id === seriesId)?.ms || []).forEach((m) => {
    if (m.id === exceptMatchId) return;
    ['blue', 'red'].forEach((side) => (m.champs?.[side] || []).forEach((c, i) => { if (c) used[c] = `${S.st.P[m[side][i]]?.name || '?'} · ${S.st.MI[m.id].no}번 경기`; }));
  });
  return used;
}

// ---------- 부팅 ----------
// DB 변경 → 화면 갱신. 바뀐 내용과 지금 보고 있는 화면에 꼭 필요한 만큼만 다시 그린다.
//  · 통계 재계산(compute)은 선수·경기·설정이 바뀔 때만
//  · meta는 문서별로 무엇이 바뀌었는지 가려서 처리(라인업 초안은 오늘의 내전 화면에서만, 주사위·강퇴는 각자 처리)
const metaSig = {};
function metaDiff() {
  const m = S.store.data.meta || {}, ch = {};
  for (const k of new Set([...Object.keys(m), ...Object.keys(metaSig)])) { const v = JSON.stringify(m[k] ?? null); if (metaSig[k] !== v) { metaSig[k] = v; ch[k] = 1; } }
  return ch;
}
// 선수 문서 중 통계 계산에 쓰는 부분의 지문: 옛 문파 소속(guild·glog)·수정 시각(upd)·선물(xgift)만 바뀌었으면 같다 → 통계 재계산 없이 화면만(바뀐 칸만) 다시 그림
let pSig = '';
function playersSig() {
  const sig = JSON.stringify(Object.values(S.store.data.players || {}).map(({ guild, glog, upd, xgift, ...rest }) => rest).sort((a, b) => (a.id < b.id ? -1 : 1)));
  const changed = sig !== pSig; pSig = sig; return changed;
}
function onStore(c) {
  if (c === 'chat') return renderChat();
  if (c === 'presence') { renderPresence(); if (S.page === 'home') homeOnline(); return; }
  if (c === 'auctions') { if (S.page === 'auction') refresh(); return; }
  if (c === 'meta') {
    if (closedCheck()) return;
    const ch = metaDiff();
    if (ch.settings) ntSync();
    if (ch.dice) watchDice();
    if (ch.board || ch.luck) watchBoard(); // 1지망 보정이 바뀌면 열려 있는 라인 지원 화면의 확률도 다시 그린다
    if (ch.aivote) watchAiVote(); // AI 추천 투표 창(모두 같은 화면 · 확정되면 같이 팀 구성하기로)
    if (ch.board && S.page === 'home') refresh(); // 홈 '오늘의 내전' 칸·'지금 할 일' 버튼(바뀐 칸만)
    if ((ch.luck || ch.kicks) && S.page === 'admin') refresh(); // 강퇴 목록(관리 > 설정)도 다른 기기에서 바뀌면 다시 그림
    if (ch.settings || ch.kicks) onMeta();
    if (ch.settings) refresh(true); else if (ch.todayDraft && S.page === 'today') refresh();
    if (ch.scorelog && (S.page === 'home' || S.page === 'scores')) refresh();
    if (ch.lrank && S.page === 'lrank') refresh(); // 라인 등수: 참여자·시작·마감
    if (ch.pause) checkPause();
    if (ch.recruit) onRecruit();
    return;
  }
  if (c === 'posts') { watchPosts(); postsChanged(); if (S.page === 'talk') refresh(); return; }
  if (c === 'votes') return votesChanged();
  if (c === 'matches') noteMatches();
  if (c === 'players') { S.pv = (S.pv || 0) + 1; giftCheck(); return refresh(playersSig()); } // 선물 표시처럼 통계와 상관없는 변경이면 통계를 다시 계산하지 않음
  if (c === 'matches') refresh(true);
}
// ---------- 사용량 자동 쉬기 ----------
// 연동 서버(Worker)가 30분마다 사용량을 보고, 오늘 Firebase 무료 한도의 95%를 넘으면 meta/pause = { on, day(태평양 날짜), reason } 를 적는다.
// 사이트는 그날(구글 한도가 초기화되는 태평양 자정 = 한국 오후 4~5시 전까지) 화면을 덮고 meta 외 실시간 구독을 끊는다. 기록은 그대로.
// 관리자가 '지금 다시 열기'를 누르면 { on:false, resumeDay:오늘 } → 그날은 Worker가 다시 쉬게 하지 않는다.
const ptDay = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
export const pausedNow = () => { const x = S.store?.data?.meta?.pause; return !!(x && x.on && x.day === ptDay()); };
const PAUSE_KEY = () => 'naejeon:pause:' + S.key;
function nextReset() { // 다음 태평양 자정(한국 시각으로 보여 준다)
  const d0 = ptDay(); let t = Date.now() - (Date.now() % 60e3);
  while (ptDay(t) === d0 && t < Date.now() + 27 * 3600e3) t += 10 * 60e3;
  t -= 10 * 60e3; while (ptDay(t) === d0) t += 60e3;
  return t;
}
function pauseHTML() {
  const x = S.store.data.meta.pause, t = nextReset(), d = new Date(t), today = new Date().toDateString() === d.toDateString();
  return `<div class="pz-in">${logo(false, 64)}<b>잠시 쉬어요</b>
    <p>오늘 Firebase 무료 사용량이 95%를 넘어서, 요금이 나가지 않도록 사이트를 잠시 쉬게 했어요.<br>경기 기록·점수 같은 데이터는 모두 그대로예요.</p>
    ${x.reason ? `<p class="pz-why">${esc(x.reason)}</p>` : ''}
    <p class="pz-at">${today ? '오늘' : '내일'} <em>${d.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}</em>쯤 자동으로 다시 열려요</p>
    <button class="btn gold" data-a="pauseResume">관리자: 지금 다시 열기</button>
    <small>다시 열면 오늘 남은 시간은 쉬지 않고, 무료 한도를 넘은 만큼 요금이 붙을 수 있어요.</small></div>`;
}
function checkPause() {
  if (!S.store || document.getElementById('np-maint')) return; // 폐쇄 화면은 일부러 구독을 멈춘 것이라 '쉬기 끝 → 새로고침'을 하지 않는다(1분마다 새로고침되던 문제)
  const on = pausedNow();
  let el = document.getElementById('pause');
  if (on) {
    try { localStorage.setItem(PAUSE_KEY(), ptDay()); } catch {}
    if (!S.store.isPaused?.()) S.store.pause?.();
    if (!el) { el = document.createElement('div'); el.id = 'pause'; document.body.appendChild(el); }
    el.innerHTML = pauseHTML();
  } else {
    try { localStorage.removeItem(PAUSE_KEY()); } catch {}
    if (el) el.remove();
    if (S.store.isPaused?.()) location.reload(); // 쉬는 동안 끊은 구독을 처음부터 다시 시작
  }
}
setInterval(checkPause, 60e3); // 날짜가 바뀌면(한국 오후 4~5시) 자동으로 다시 연다
// 안 보는 탭 쉬기(2026-12-10, 읽기 줄이기): 탭을 3분 넘게 가려 두면(2026-12-16: 10분 → 3분, 롤 한 판 동안 숨겨 둔 탭의 읽기를 줄임) 실시간 구독(채팅·접속자·경기 등)을 끊고(store.doze), 다시 보면 바로 이어 받는다(store.wake —
// 바뀐 것만 읽음, 도착하면 평소처럼 다시 그림). 팀 경매 화면·꼭 끝내야 하는 창(.lock)이 열려 있으면 쉬지 않는다. 설정·라인 지원(meta)·내 알림은 계속 듣는다
const DOZE_MS = 3 * 60e3; let dozeT = 0;
const dozeOk = () => S.page !== 'auction' && !document.querySelector('#modal.on .lock') && !document.getElementById('np-maint');
document.addEventListener('visibilitychange', () => {
  clearTimeout(dozeT);
  if (!S.store) return;
  if (document.visibilityState === 'hidden') dozeT = setTimeout(() => { if (document.visibilityState === 'hidden' && dozeOk()) S.store.doze?.(); }, DOZE_MS);
  else S.store.wake?.();
});
act('pauseResume', () => needAdmin(async () => {
  try { await S.store.put('meta', 'pause', { on: false, resumeDay: ptDay(), by: 'admin', at: Date.now() }); toast('사이트를 다시 열어요'); }
  catch (e) { toast('실패: ' + (e.code || e.message)); }
}));

// 쓰기 안전장치가 작동하면(store.js guard: 한 화면에서 1분에 저장 100번 초과) 화면 위에 알림을 띄운다. 보기는 계속 되고 저장만 멈춘 상태
function showFuse() {
  if (document.getElementById('fuse')) return;
  const el = document.createElement('div'); el.id = 'fuse'; el.setAttribute('role', 'alert');
  el.innerHTML = `${ic('alert')}<p><b>저장을 잠시 멈췄어요</b><small>이 화면에서 저장이 너무 많이 반복돼서, 사용량이 늘지 않도록 멈췄어요. 새로고침하면 다시 정상으로 돌아와요.</small></p><button class="btn gold" data-a="fuseReload">새로고침</button>`;
  document.body.appendChild(el);
}
act('fuseReload', () => location.reload());

// 느린 연결 안내: 로딩창(첫 화면 즉시 로딩창)이 떠 있으면 그 아래에, 없으면(다시 들어온 경우) 본문의 '불러오는 중' 자리에 띄운다
function slowNote() {
  if (document.getElementById('np-slow')) return;
  const box = document.querySelector('#splash.on .sp-boot') || (document.getElementById('main').querySelector(':scope > p.pad') && document.getElementById('main'));
  if (!box) return;
  box.insertAdjacentHTML('beforeend', `<p id="np-slow" class="np-slow" role="status">${navigator.onLine === false ? '인터넷 연결이 끊겨 있어요. 연결되면 바로 열려요' : '연결이 조금 느려요. 잠시만 기다려 주세요…'}</p>`);
}
window.NP_OK = 1; // index.html의 시작 확인(이 줄까지 왔다면 모든 JS 파일이 문제없이 이어진 것)
(async () => {
  // 잠깐 배포됐던 웹앱 알림용 서비스 워커가 남아 있으면 지운다(웹앱 기능은 쓰지 않기로 함)
  try { navigator.serviceWorker?.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {}); } catch {}
  const qs = new URLSearchParams(location.search), key = qs.has('demo') ? 'local' : qs.get('k');
  const main = document.getElementById('main');
  if (FIREBASE_CONFIG && !key) {
    document.body.classList.add('bare');
    document.getElementById('splash').remove();
    main.innerHTML = `<div class="panel landing">${logo(true, 96)}<h1>NAEJEONPOT</h1><p>초대 링크로 접속해 주세요. 링크 끝의 <code>?k=…</code> 코드가 이 리그의 열쇠입니다.</p>
      <button class="btn pri" id="mk">새 리그 만들기</button><p class="hint">새 리그를 만들면 이 브라우저에서 임의의 코드가 생성됩니다. 만들어진 주소를 친구들에게 공유하세요.</p></div>`;
    main.classList.add('enter');
    document.getElementById('mk').onclick = () => {
      const a = crypto.getRandomValues(new Uint8Array(15));
      location.search = '?k=' + [...a].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
    };
    return;
  }
  S.key = key || 'local';
  let up = false;
  try {
    prefetchChamps().catch(() => {}); // 챔피언 목록(배너·챔피언 그림)은 DB 연결과 동시에 받기 시작한다
    S.store = await createStore(S.key, (c, err) => {
      if (c === 'error') return toast('DB 연결 오류: ' + (err?.code || err));
      if (c === 'fuse') return showFuse();
      if (!up) return;
      onStore(c);
    }, { chatOpen: chatStartsOpen() }); // 채팅창이 닫힌 채 시작하면 채팅은 최신 1개만 받는다
    const slow = setTimeout(slowNote, 3500); // 연결이 3.5초 넘게 걸리면 로딩창에 안내(멈춘 게 아니라는 걸 알 수 있게)
    await S.store.ready;
    clearTimeout(slow); document.getElementById('np-slow')?.remove();
  } catch (e) { document.getElementById('splash')?.remove(); main.innerHTML = `<div class="panel landing"><h1>연결 실패</h1><p>${esc(e.message || e)}</p><p class="hint">js/config.js 의 Firebase 설정과 Firestore 규칙을 확인하세요.</p></div>`; return; }
  if (MAINT && !maintPass()) { maintWatch(); return maintGate(); }
  await loginGate(); // 로그인(js/login.js): 등록된 선수 이름 + 본인 PIN. 어느 화면 주소로 들어와도 여기서 먼저 막는다
  maintWatch(); // 열어 둔 화면도 폐쇄(MAINT)가 켜지면 스스로 막힌다(옛 화면·저장된 옛 페이지로 들어온 경우 대비)
  await SEASON.ready; // 시즌이 아니면 바로 끝난다. 시즌이면 시작 화면 장식 전에 받아 둔다(DB 연결과 동시에 받으므로 보통 기다리지 않는다)
  metaDiff(); up = true; watchDice(true); watchBoard(true); watchAiVote(true); watchPosts(true); initShell(); mountRecruit(); initSocial(); SEASON.x?.initXmas(); SEASON.n?.initNewYear(); loadChamps();
  offPause(); preloadCss(); // 선수 카드·팀 구성·가챠 전용 스타일은 첫 화면이 뜬 뒤 한가할 때 미리 받는다
  checkPause(); closedCheck(); if (MAINT) maintBar(); giftCheck(); votePop(); scorePop(); mePop();
  ntSync(); setInterval(ntSync, 15e3); // 로그인·로그아웃은 화면을 다시 그리지 않을 수 있어 15초마다 확인(같으면 아무것도 안 함)
})();
// 화면 밖 애니메이션 쉬기: 본문(#main)의 구역이 화면에서 완전히 벗어나면 그 안의 '끝없이 반복되는' 애니메이션(배너 확대·통계 카드 빛·반짝이 등)만 멈추고,
// 다시 보이면 이어서 움직인다. 한 번만 도는 등장·숫자 애니메이션은 건드리지 않는다(끝을 기다리는 코드가 있을 수 있어서).
// 화면이 다시 그려져 구역이 바뀌면(MutationObserver, 한 프레임에 한 번만) 새 구역을 지켜보고, 화면 밖 구역에 새로 생긴 애니메이션도 멈춘다
function offPause() {
  const main = document.getElementById('main'); if (!main || !window.IntersectionObserver || !main.getAnimations) return;
  const off = new WeakSet(), seen = new WeakSet(), mine = new WeakSet(); // mine: 여기서 멈춘 애니메이션만 다시 움직인다(다른 이유로 멈춘 것은 건드리지 않음)
  const loops = (el) => el.getAnimations({ subtree: true }).filter((a) => a.effect?.getTiming?.().iterations === Infinity);
  const set = (el, hide) => { if (hide) off.add(el); else off.delete(el); loops(el).forEach((a) => { try { if (hide) { if (a.playState === 'running') { a.pause(); mine.add(a); } } else if (mine.has(a)) { mine.delete(a); a.play(); } } catch {} }); };
  const io = new IntersectionObserver((es) => es.forEach((e) => set(e.target, !e.isIntersecting)), { rootMargin: '120px 0px' });
  let q = 0;
  const scan = () => { q = 0; for (const el of main.children) { if (!seen.has(el)) { seen.add(el); io.observe(el); } else if (off.has(el)) set(el, true); } };
  // 글자만 바뀐 변화(숫자 올라가는 효과 등은 매 프레임 글자를 바꾼다)는 새 애니메이션이 생길 리 없어 건너뛴다 — 예전에는 그때마다 화면 밖 구역의 애니메이션을 다시 훑어 랭킹을 열 때 0.1초 넘게 걸렸다
  const grew = (ms) => ms.some((m) => { for (const n of m.addedNodes) if (n.nodeType === 1) return true; return false; });
  new MutationObserver((ms) => { if (!q && grew(ms)) q = requestAnimationFrame(scan); }).observe(main, { childList: true, subtree: true });
  scan();
}
// 초대 링크를 바꾼 뒤 옛 링크(meta/closed가 있는 리그)로 들어오면: 실시간 구독을 끊고 안내 화면만 보여 준다(새 링크는 알려 주지 않음)
// 링크를 바꾼 관리자 본인 화면은 결과 창을 보고 있어야 하므로 이번 접속에서는 띄우지 않는다(S.rotating)
function closedCheck() {
  const c = S.store?.data?.meta?.closed; if (!c?.at || S.rotating) return false;
  if (document.getElementById('np-closed')) return true;
  try { S.store.pause?.(); } catch {}
  document.body.insertAdjacentHTML('beforeend', `<div id="np-closed" class="np-closed" role="alertdialog" aria-modal="true"><div class="panel">${logo(true, 72)}<h1>이 초대 링크는 더 이상 쓰지 않아요</h1><p>관리자가 ${new Date(c.at).toLocaleDateString('ko-KR')}에 초대 링크를 새로 만들었어요.<br>단톡방이나 관리자에게 <b>새 초대 링크</b>를 받아 들어와 주세요.</p><p class="hint">기록은 모두 새 링크로 옮겨졌어요. 이 주소로는 더 이상 저장되지 않아요.</p></div></div>`);
  return true;
}
// 폐쇄 모드(config.js MAINT): 관리자 PIN을 넣은 기기만 들어온다. 다른 접속자는 실시간 구독을 멈추고(읽기 거의 0) '사이트 폐쇄' 화면만 본다.
// 한 번 통과한 기기는 PIN이 바뀌기 전까지 다시 묻지 않는다(localStorage에 PIN 해시)
const MAINT_K = () => 'naejeon:maint:' + S.key;
function maintPass() { const h = settings().pinHash; if (isAdmin()) return true; try { return !!h && localStorage.getItem(MAINT_K()) === h; } catch { return false; } }
function maintGate() {
  if (document.getElementById('np-maint')) return;
  document.getElementById('splash')?.remove();
  try { S.store.pause?.(); } catch {}
  try { closeModal(); } catch {}
  document.body.classList.add('bare');
  document.getElementById('main').innerHTML = '';
  document.getElementById('np-mbar')?.remove();
  document.title = '사이트 폐쇄 · NAEJEONPOT';
  document.body.insertAdjacentHTML('beforeend', `<div id="np-maint" class="np-closed np-maint" role="alertdialog" aria-modal="true" aria-labelledby="mt-h"><div class="panel">${logo(true, 72)}
    <span class="mt-tag">${ic('lock')}CLOSED</span><h1 id="mt-h">사이트가 폐쇄되었습니다</h1>
    <p>운영자의 사정으로 NAEJEONPOT 운영을 종료합니다.<br>그동안 이용해 주셔서 감사합니다.</p>
    <p class="hint">재개 여부는 운영자에게 문의해 주세요.</p>
    <details class="mt-adm"><summary>관리자 입장</summary><form id="mt-f" class="row"><input class="inp grow" id="mt-pin" type="password" inputmode="numeric" autocomplete="off" placeholder="관리자 PIN" aria-label="관리자 PIN"><button class="btn pri">입장</button></form></details></div></div>`);
  document.getElementById('mt-f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = document.getElementById('mt-pin').value.trim();
    if (v.length < 4) return toast('4자리 이상 입력하세요');
    const h = await sha(v), cur = settings().pinHash;
    if (!cur) await S.store.patch('meta', 'settings', { pinHash: h }); // PIN이 아직 없으면 관리 화면과 같이 지금 넣은 값이 관리자 PIN
    else if (h !== cur) return toast('PIN이 맞지 않습니다');
    try { localStorage.setItem(MAINT_K(), h); sessionStorage.setItem('naejeon:admin:' + S.key, h); } catch {}
    location.reload();
  });
}
// 열어 둔 화면 감시: 10분마다 + 다른 앱에 갔다가 돌아올 때(2분 넘게 지났으면) 최신 config.js를 받아(DB 읽기 아님, 작은 파일 하나)
// 폐쇄가 켜졌고 이 기기가 통과 기기가 아니면 바로 폐쇄 화면으로 바꾼다. 폐쇄 화면을 보는 중에 폐쇄가 풀리면 새로고침해서 다시 들어오게 한다
const MW = { at: Date.now(), busy: false };
async function maintCheck() {
  if (MW.busy || document.hidden) return;
  MW.busy = true; MW.at = Date.now();
  try {
    const t = await (await fetch('js/config.js?mc=' + Date.now(), { cache: 'no-store' })).text();
    const on = /export const MAINT = true/.test(t), off = /export const MAINT = false/.test(t);
    if (on && !maintPass()) maintGate();
    else if (off && document.getElementById('np-maint')) location.reload();
  } catch {} finally { MW.busy = false; }
}
function maintWatch() {
  if (MW.on) return; MW.on = 1;
  setInterval(maintCheck, 10 * 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - MW.at > 2 * 60e3) maintCheck(); });
}
// 관리자 화면에는 폐쇄 중이라는 작은 띠를 띄워 둔다(공개를 잊지 않게)
function maintBar() { if (document.getElementById('np-mbar')) return; document.body.insertAdjacentHTML('beforeend', '<div id="np-mbar" class="np-mbar" role="status">폐쇄 모드 · 관리자만 접속 중</div>'); }
// 선물 도착 알림(크리스마스 선물 상자): 내 선수(로그인한 선수, 없으면 내 페이지에서 고른 '나')의 players.xgift.n 이 본 수보다 크면 작은 창으로 알린다.
// 본 수 = 이 기기 기억(naejeon:xgift:리그:선수)과 선수 문서의 xgift.seen 중 큰 값. 창을 띄우면 둘 다 적어서 다른 기기·브라우저(카톡 안 브라우저 등)에서도 다시 안 뜬다(2026-12-16, 같은 선물이 접속할 때마다 뜬다는 제보).
// 들어올 때와 선수 문서가 바뀔 때 확인. 2일 지난 선물은 조용히 넘김(기록은 오른쪽 위 '내 알림'에 남음). 다른 창이 떠 있으면 닫힐 때까지 기다림
let giftT = 0;
const GIFT_K = (me) => 'naejeon:xgift:' + S.key + ':' + me;
const giftSeen = (me, x) => { let v = 0; try { v = +localStorage.getItem(GIFT_K(me)) || 0; } catch {} return Math.max(v, +x?.seen || 0); };
function giftMark(me, x) {
  try { localStorage.setItem(GIFT_K(me), String(x.n)); } catch {}
  if ((+x.seen || 0) < +x.n) S.store.patch('players', me, { xgift: { n: +x.n, from: x.from || '', at: +x.at || 0, seen: +x.n } }).catch(() => {});
}
function giftCheck() {
  let me = loginId(); if (!me) try { me = localStorage.getItem('naejeon:me:' + S.key) || ''; } catch { return; }
  const g = me && S.store.data.players?.[me]?.xgift; if (!g?.n) return;
  if (giftSeen(me, g) >= +g.n || giftT) return;
  if (Date.now() - +g.at > 2 * 864e5) { giftMark(me, g); return; } // 오래된 선물은 창 없이 본 것으로
  let tries = 0;
  giftT = setInterval(() => {
    if (++tries > 240) { clearInterval(giftT); giftT = 0; return; }
    if (document.getElementById('splash') || document.getElementById('modal').classList.contains('on') || document.getElementById('np-closed')) return;
    clearInterval(giftT); giftT = 0;
    const x = S.store.data.players?.[me]?.xgift; if (!x?.n) return;
    const s0 = giftSeen(me, x); if (s0 >= +x.n) return;
    giftMark(me, x);
    const n = Math.max(1, +x.n - s0);
    modal(`<div class="gift-pop"><img src="img/xmas/gift-g.webp${window.NP_V ? '?v=' + window.NP_V : ''}" alt="" width="120" height="109"><h2>🎁 선물 도착!</h2><p><b>${esc(x.from || '누군가')}</b>님이 크리스마스 가챠권을 보냈어요${n > 1 ? ` <small>(그동안 ${n}장)</small>` : ''}</p><div class="row"><button class="btn" data-a="close">닫기</button><a class="btn gold" href="#/xmas" data-a="close">뽑으러 가기</a></div></div>`, 'gift-popw');
  }, 500);
}
