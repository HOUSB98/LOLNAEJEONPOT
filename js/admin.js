// 관리: 내보내기/백업, 선수 관리, 시트 데이터 가져오기, 설정, 삭제 복구, 칭호 도감
import { S, page, act, esc, uid, col, settings, pname, refresh, fmtDT, toast, download, csv, modal, closeModal, mh, sha, needAdmin, isAdmin, history, ic, LANES, LANE_NAME, LANE_ICON } from './core.js';
import { xevOn, xevOpen } from './core.js';
import { TITLES, DEFAULTS, initMmr, calibrate, CAL_MIN, winProb, sk, mtLimits, AI_SPLIT_OPTS, MASTER_G, MASTER_WR, SC_MAX, setScMax, normP, normScores, normLog } from './stats.js';
import { exportMatches } from './app.js';
import { callWorker, hookOn, USAGE, loadUsage, won, WORKER_VER, workerVer } from './hook.js';
import { WORKER_URL } from './config.js';
import { gachaAdminHTML } from './gacha.js';
import { nick } from './social.js';
import { missOf, weightOf, LUCK_MAX, TALK } from './board.js';

// ---------- 예측 보정: 지금까지 경기 결과로 예상승률 스케일 다시 맞추기 ----------
const pc1 = (v) => (v == null ? '-' : (v * 100).toFixed(1) + '%');
function calHTML(st, cfg) {
  const c = calibrate(st, cfg.scale), enough = c.n >= CAL_MIN;
  const gain = c.cur.loss - c.rec.loss, worth = enough && !c.capped && Math.abs(c.best - c.scale) >= 1 && gain >= 0.002;
  const ten = (sc) => Math.round(winProb(sk(10), sc) * 100); // 10점 차(20점 만점 기준) = 최대 점수의 절반 차
  const table = (b) => `<table class="tbl cal-t"><thead><tr><th>예상(유리한 팀)</th><th>경기</th><th>예상 평균</th><th>실제 승률</th></tr></thead><tbody>${b.map((x) => `<tr><td class="l">${x.hi > 1 ? `${Math.round(x.lo * 100)}% 이상` : `${Math.round(x.lo * 100)}~${Math.round(x.hi * 100)}%`}</td><td class="mono">${x.n}</td><td class="mono">${pc1(x.pred)}</td><td class="mono ${x.n >= 5 ? (Math.abs(x.real - x.pred) <= Math.max(0.05, 2 * Math.sqrt((x.pred * (1 - x.pred)) / x.n)) ? 'good' : 'bad') : ''}">${pc1(x.real)}</td></tr>`).join('')}</tbody></table>`;
  const msg = !enough ? `점수 차가 있었던 경기가 ${c.n}판이에요. ${CAL_MIN}판 이상 쌓이면 추천값을 계산해요(적으면 우연에 크게 흔들려요).`
    : c.capped ? '라인 점수 차와 실제 결과의 관계가 아주 약해요. 스케일을 바꾸기보다 선수 라인 점수를 다시 점검해 보는 게 좋아요.'
    : worth ? `추천 스케일 <b class="mono">${c.best}</b> (지금 ${c.scale}) · ${sk(10)}점 차 예상 ${ten(c.scale)}% → <b>${ten(c.best)}%</b>`
    : `지금 스케일 <b class="mono">${c.scale}</b>이 실제 결과와 잘 맞아요(추천 ${c.best}, 차이가 작아 바꿀 필요 없음).`;
  return `<div class="panel cal"><div class="ph"><b>${ic('target')}예측 보정</b><small class="mut">지금까지 ${c.total}판의 실제 결과로 예상승률 맞추기</small></div>
    <div class="cal-k"><span><small>라인 점수 예측 적중률</small><b class="mono">${c.hitScore.pct ?? '-'}%</b><em>${c.hitScore.n}판</em></span><span><small>MMR 예측 적중률(참고)</small><b class="mono">${c.hitMmr.pct ?? '-'}%</b><em>${c.hitMmr.n}판</em></span><span><small>블루 진영 승률</small><b class="mono">${c.blue ?? '-'}%</b><em>${c.total}판</em></span></div>
    <p class="cal-msg">${msg}</p>
    <div class="cal-2"><div><b class="sm">지금 스케일 ${c.scale}</b>${table(c.cur.bins)}<small class="mut">로그 손실 ${c.cur.loss.toFixed(4)} · 브라이어 ${c.cur.brier.toFixed(4)}</small></div>${worth ? `<div><b class="sm">추천 스케일 ${c.best}</b>${table(c.rec.bins)}<small class="mut">로그 손실 ${c.rec.loss.toFixed(4)} · 브라이어 ${c.rec.brier.toFixed(4)} (낮을수록 정확)</small></div>` : ''}</div>
    ${worth ? `<div class="row wrapr"><button class="btn pri" data-a="calApply" data-v="${c.best}">${ic('target')}추천 스케일 ${c.best} 적용</button></div>` : ''}
    <p class="hint">스케일은 '누가 유리한가'는 바꾸지 않고 '몇 % 유리한가'만 바꿔요. 그래서 적중률은 그대로이고, 예상 60%인 경기에서 실제로 10판 중 6판쯤 이기도록 맞춰져요(표의 실제 승률이 예상 평균에 가까울수록 정확, 판수를 감안해 우연한 차이 안이면 초록·벗어나면 빨강). 적용하면 오늘의 내전 예상승률과 앞으로 저장하는 경기에 쓰여요. 이미 저장된 경기는 기록 당시 예상승률을 그대로 쓰고${c.noSnap ? `, 기록 당시 값이 없는 옛 경기 ${c.noSnap}판만 새 값으로 다시 계산돼 업셋 수가 조금 바뀔 수 있어요` : ''}. 언제든 위 설정에서 되돌릴 수 있어요.</p></div>`;
}
// ---------- 초대 링크 새로 만들기: 모든 기록을 새 코드로 복사하고 옛 코드는 닫는다(meta/closed, 문서는 지우지 않음) ----------
const ROT_COLS = ['players', 'matches', 'meta', 'chat', 'posts', 'comments', 'votes', 'ballots', 'auctions', 'history', 'reveals', 'gacha', 'ops', 'gchat_j', 'gchat_m', 'gboard_j', 'gboard_m', 'gshop', 'glotto']; // presence(접속 표시)는 옮기지 않음. gchat_*·gboard_*·gshop·glotto 는 없앤 문파 기능의 옛 기록(쓰지 않지만 지우지 않고 함께 옮김)
const newKey = () => { const a = crypto.getRandomValues(new Uint8Array(20)); return [...a].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join(''); };
const rotHTML = () => `<div class="panel rot"><div class="ph"><b>${ic('lock')}초대 링크 새로 만들기</b><small class="mut">링크가 밖으로 퍼졌을 때</small></div>
  <p class="sm">모든 기록(선수·경기·설정·채팅·게시판·경매·가챠)을 새 초대 코드로 옮기고, 지금 링크로 들어오는 사람에게는 "이 초대 링크는 더 이상 쓰지 않아요" 안내만 보여 줘요. 옛 기록은 지우지 않아요.</p>
  <p class="hint">내전·경매가 진행 중이지 않을 때 해 주세요(옮기는 동안 저장된 내용은 빠질 수 있어요). 기록이 많을수록 한 번에 읽기·쓰기가 문서 수만큼 들어요.</p>
  <div class="row wrapr"><button class="btn ghost" data-a="keyRotate">${ic('lock')}새 초대 링크 만들기</button></div></div>`;
// ---------- 강퇴 목록: 지금 막혀 있는 기기(10분·영구)와 해제 버튼. 해제는 해제 시각을 0으로 적는다(문서·칸은 지우지 않음) ----------
const PERM = 4102444800000;
function banHTML() {
  const k = S.store.data.meta?.kicks || {}, now = Date.now();
  const rows = Object.entries(k).filter(([id, t]) => id !== 'id' && !id.startsWith('n_') && +t > now).sort((a, b) => b[1] - a[1]);
  return `<div class="panel ban"><div class="ph"><b>${ic('kick')}강퇴 목록</b><small class="mut">접속자 목록에서 우클릭으로 강퇴</small></div>
  ${rows.length ? rows.map(([id, t]) => `<div class="kv"><span>${esc(k['n_' + id] || '이름 모름')} <small class="mut">${+t >= PERM ? '영구' : `약 ${Math.ceil((t - now) / 60e3)}분 남음`}</small></span><button class="btn ghost sm" data-a="unkick" data-id="${esc(id)}" data-nick="${esc(k['n_' + id] || '')}">풀기</button></div>`).join('') : '<p class="mut sm">강퇴된 사람이 없어요.</p>'}
  <p class="hint">기기 표시 기준이라 브라우저 저장소를 지우면 다시 들어올 수 있어요. 확실히 막으려면 아래 '초대 링크 새로 만들기'를 함께 써 주세요.</p></div>`;
}
act('unkick', (d) => needAdmin(async () => {
  if (!confirm(`${d.nick || '이 기기'} 강퇴를 풀까요?`)) return;
  try { await S.store.patch('meta', 'kicks', { [d.id]: 0 }); toast('강퇴를 풀었어요'); refresh(); } catch (e) { toast('해제 실패: ' + (e.code || e.message)); }
}));
act('keyRotate', () => needAdmin(async () => {
  if (S.store.mode !== 'firebase' && S.store.mode !== 'local') return;
  if (!confirm('초대 링크를 새로 만들까요?\n\n· 모든 기록을 새 링크로 옮겨요\n· 지금 링크는 닫혀서 "새 링크를 받아 주세요" 안내만 보여요\n· 끝나면 새 링크를 단톡방에 다시 공유해야 해요')) return;
  const nk = newKey(), old = S.key;
  modal(`${mh('초대 링크 옮기는 중')}<p class="mut" id="rot-p">준비 중…</p><p class="hint">창을 닫거나 새로고침하지 마세요.</p>`);
  try {
    const n = await S.store.copyTo(nk, ROT_COLS, (c, k) => { const el = document.getElementById('rot-p'); if (el) el.textContent = `옮기는 중… ${c} (지금까지 ${k}개)`; });
    S.rotating = true; // 내 화면에는 '닫힌 링크' 안내를 띄우지 않음(결과 창을 봐야 하므로)
    await S.store.put('meta', 'closed', { at: Date.now(), by: nick() || '' });
    const url = location.origin + location.pathname + '?k=' + nk;
    const rule = `match /leagues/{key}/{col}/{id} {\n  allow read: if key.size() >= 15 && key != '${old}';\n  allow create, update: if key.size() >= 15 && key != '${old}';\n  allow delete: if false;\n}`;
    modal(`${mh('새 초대 링크가 만들어졌어요')}<div class="rot-done">
      <p>기록 <b>${n.toLocaleString('ko-KR')}개</b>를 옮겼어요. 지금 링크는 닫혔어요.</p>
      <div class="rot-url"><input class="inp mono" aria-label="새 초대 링크" readonly value="${esc(url)}" id="rot-url"><button class="btn pri" data-a="rotCopy">복사</button></div>
      <ol class="rot-todo"><li><b>새 링크를 단톡방에 공유</b>하고, 예전 링크는 쓰지 말라고 알려 주세요.</li>
        <li><b>연동 서버(Cloudflare Worker)</b>: 대시보드 → Worker → 설정 → 변수의 <code>LEAGUE_KEY</code>를 새 코드 <code class="mono">${nk}</code>로 바꾸고 저장해 주세요(디스코드 알림·라이엇 갱신용).</li>
        <li><b>옛 링크 완전 차단(권장)</b>: Firebase 콘솔 → Firestore → 규칙에서 아래처럼 바꾸고 게시하면, 옛 코드로는 DB를 직접 읽는 것도 막혀요.<pre class="rot-rule">${esc(rule)}</pre></li>
        <li>새 링크에서는 관리자 PIN을 한 번 다시 입력해야 해요(PIN은 그대로).</li></ol>
      <div class="row"><span class="grow"></span><a class="btn gold" href="${esc(url)}">새 링크로 이동</a></div></div>`, 'rot-sheet');
  } catch (e) { closeModal(); toast('옮기지 못했어요(옛 링크는 그대로예요): ' + (e.message || e)); }
}));
act('rotCopy', async () => { const v = document.getElementById('rot-url')?.value || ''; try { await navigator.clipboard.writeText(v); toast('새 링크를 복사했어요'); } catch { prompt('아래 링크를 복사해 주세요', v); } });

act('calApply', (d) => { const v = +d.v; if (!(v >= 1)) return; if (!confirm(`예상승률 스케일을 ${S.st.cfg.scale} → ${v}(으)로 바꿀까요?`)) return; needAdmin(async () => { await S.store.patch('meta', 'settings', { scale: v, scaleSm: SC_MAX }); toast(`스케일을 ${v}(으)로 바꿨어요`); }); });

// ---------- 연동 서버: Firebase 사용량 · 디스코드 테스트 · 라이엇 갱신 ----------
const UZ = { riot: null };
const fmtN = (v) => Math.round(+v || 0).toLocaleString('ko-KR');
function usageHTML() {
  if (!WORKER_URL) return `<p class="hint">연동 서버가 아직 설정되지 않았어요. <code>worker/README.md</code> 순서대로 Cloudflare Worker를 만들고, 주소를 <code>js/config.js</code>의 <code>WORKER_URL</code>에 넣으면 디스코드 알림·사용량·라이엇 자동 갱신이 켜집니다.</p>`;
  if (S.store.mode !== 'firebase') return '<p class="hint">체험 모드에서는 연동 기능을 쓰지 않습니다.</p>';
  const d = USAGE.d;
  const meter = (k, label) => { const v = +d.today[k] || 0, lim = d.limits[k], p = Math.min(100, (v / lim) * 100); return `<div class="uz-m ${p >= 90 ? 'bad' : p >= 60 ? 'warn' : ''}"><div class="uz-t"><b>${label}</b><span class="mono">${fmtN(v)} <small>/ ${fmtN(lim)}</small></span></div><div class="uz-bar"><i style="width:${p.toFixed(1)}%"></i></div><small class="mono">${p.toFixed(1)}% 사용</small></div>`; };
  const maxR = d ? Math.max(d.limits.read, ...d.days.map((x) => x.read)) : 1;
  const CONSOLE = 'https://console.firebase.google.com/project/lolnaejeonpot/firestore/usage';
  // Spark(무료) 요금제는 구글 사용량 API를 쓸 수 없다. 이 경우 콘솔 바로가기만 보여 준다(Blaze로 바꾸면 코드 수정 없이 아래 게이지가 나온다)
  if (!d && /billing/i.test(USAGE.err)) return `<p class="sm">무료(Spark) 요금제에서는 사이트 안에서 사용량을 불러올 수 없어요. 정확한 숫자는 Firebase 콘솔에서 확인해 주세요.</p>
    <div class="row wrapr"><a class="btn gold" href="${CONSOLE}" target="_blank" rel="noopener">${ic('bolt')}Firebase 콘솔에서 사용량 보기</a></div>
    <p class="hint">하루 무료 한도: 읽기 5만 · 쓰기 2만 · 삭제 2만 (미국 태평양 시간 자정, 한국 시간 오후 4~5시에 초기화). 나중에 Blaze 요금제로 바꾸면 이 칸에 게이지가 자동으로 나옵니다.</p>`;
  const cost = d && d.month ? `<div class="uz-cost">
      <div class="${d.today.usd > 0 ? 'bad' : ''}"><small>오늘 요금</small><b class="mono">${won(d.today.usd, d.krw)}</b><span class="mono">$${(+d.today.usd).toFixed(4)}</span></div>
      <div class="${d.month.usd > 0 ? 'warn' : ''}"><small>이번 달 누적 (${+d.month.key.slice(5)}월)</small><b class="mono">${won(d.month.usd, d.krw)}</b><span class="mono">$${(+d.month.usd).toFixed(4)}</span></div>
      <div><small>넘은 만큼 요금 (10만 건당)</small><span class="mono">읽기 $${d.rates.read} · 쓰기 $${d.rates.write} · 삭제 $${d.rates.delete}</span><span class="mono">환율 ₩${d.krw.toLocaleString('ko-KR')}/$</span></div></div>` : '';
  return `${USAGE.err ? `<p class="bad sm">${ic('alert')}${esc(USAGE.err)}</p>` : ''}
    ${d ? `<div class="uz">${meter('read', '읽기')}${meter('write', '쓰기')}${meter('delete', '삭제')}</div>${cost}
      <div class="uz-days" title="최근 8일 읽기 (점선 = 무료 한도 5만)"><div class="uz-in"><i class="uz-lim" style="bottom:${((d.limits.read / maxR) * 100).toFixed(1)}%"></i>${d.days.map((x, i) => `<div class="uz-day ${i === d.days.length - 1 ? 'now' : ''} ${x.read > d.limits.read ? 'over' : ''}" title="${x.date} · 읽기 ${fmtN(x.read)} · 쓰기 ${fmtN(x.write)} · 삭제 ${fmtN(x.delete)}${x.usd ? ` · ${won(x.usd, d.krw)}` : ''}"><i style="height:${Math.max(1, (x.read / maxR) * 100).toFixed(1)}%"></i><small class="mono">${x.date.slice(5).replace('-', '/')}</small><span class="mono">${x.read >= 1000 ? (x.read / 1000).toFixed(1) + 'k' : x.read}</span></div>`).join('')}</div></div>
      <p class="hint">오늘 = 미국 태평양 시간 기준(한국 시간 오후 4~5시에 0으로 초기화). 구글 집계라 몇 분 늦게 반영되고, 5분 동안은 같은 값을 보여 줍니다 · ${fmtDT(d.at)} 기준. 요금은 하루마다 무료 한도를 넘은 건수로 계산한 <b>예상 금액</b>이라 실제 청구서와 조금 다를 수 있어요. 단가·환율은 Worker 변수 <code>RATE_READ</code>·<code>RATE_WRITE</code>·<code>RATE_DELETE</code>·<code>USD_KRW</code>로 바꿀 수 있어요 · <a class="lnk" href="https://cloud.google.com/firestore/pricing" target="_blank" rel="noopener">가격표</a> · <a class="lnk" href="https://console.cloud.google.com/billing?project=lolnaejeonpot" target="_blank" rel="noopener">실제 청구 내역</a></p>` : `<p class="mut sm">${USAGE.busy ? '불러오는 중…' : '아직 불러오지 않았어요'}</p>`}`;
}
// 연동 서버 버전 확인(관리 화면을 열 때, 10분에 한 번): 사이트가 기대하는 버전(WORKER_VER)과 배포된 Worker 버전을 비교
const WV = { r: null, busy: false };
function verHTML() {
  if (!hookOn()) return '';
  if (!WV.r) { if (!WV.busy) { WV.busy = true; workerVer().then((r) => { WV.r = r; WV.busy = false; const el = document.getElementById('wkver'); if (el) el.innerHTML = verHTML(); admTabsRefresh(); }); } return '<p class="sm mut wk-ver">연동 서버 버전 확인 중…</p>'; }
  if (WV.r.error) return `<p class="sm bad wk-ver">${ic('alert')}${esc(WV.r.error)}</p>`;
  if (WV.r.ver === WORKER_VER) return `<p class="sm mut wk-ver">${ic('shield')}연동 서버 최신 버전 (${esc(WV.r.ver)})</p>`;
  return `<p class="sm bad wk-ver">${ic('alert')}<span><b>연동 서버(Worker)가 옛 버전이에요</b> · 배포된 버전 ${esc(WV.r.ver || '알 수 없음(아주 옛 버전)')} / 필요한 버전 ${WORKER_VER}<br>저장소의 <code>worker/worker.js</code> 내용을 Cloudflare Worker 편집기에 통째로 붙여 넣고 Deploy를 눌러 주세요. 그 전까지는 새 기능(밴픽 시작·오류 알림 등)이 동작하지 않아요.</span> <button class="btn xs" data-a="wkVer">다시 확인</button></p>`;
}
act('wkVer', async () => { WV.r = await workerVer(true); const el = document.getElementById('wkver'); if (el) el.innerHTML = verHTML(); admTabsRefresh(); toast(WV.r.ver === WORKER_VER ? '연동 서버가 최신이에요' : '아직 옛 버전이에요'); });
addEventListener('usage', () => { const el = document.getElementById('uzbox'); if (el) el.innerHTML = usageHTML(); admTabsRefresh(); });


// ---------- 관리 화면 탭(선수 · 내전 · 서버 · 설정 · 칭호): 고른 탭만 그린다. 마지막에 본 탭을 기억(naejeon:admtab), 주소 #/admin/<탭> 으로 바로 열 수도 있음 ----------
const ATABS = [['players', 'users', '선수', '점수 · 주라인'], ['play', 'target', '내전', '규칙 · 보정'], ['event', 'xmas', '이벤트', '이벤트 · 가챠'], ['server', 'bolt', '서버', '사용량 · 연동'], ['config', 'save', '운영', '리그 · 백업'], ['titles', 'scroll', '칭호', '칭호 도감']]; // 2026-12-16 관리 개편: 설정을 '내전 규칙'(내전 탭)과 '리그 기본·보안·백업'(운영 탭)으로 나누고 가챠는 이벤트 탭으로
const AT_KEY = 'naejeon:admtab';
function admTab() {
  const ok = (t) => ATABS.some((x) => x[0] === t);
  if (ok(S.arg[0])) return S.arg[0];
  try { const t = localStorage.getItem(AT_KEY); if (ok(t)) return t; } catch {}
  return 'players';
}
// 서버 탭의 빨간 점: 연동 서버가 옛 버전이거나 오늘 사용량이 무료 한도의 80%를 넘었을 때(탭을 열지 않아도 알 수 있게)
const serverWarn = () => (!!WV.r && !WV.r.error && WV.r.ver !== WORKER_VER) || (!!USAGE.d?.today && ['read', 'write', 'delete'].some((k) => (+USAGE.d.today[k] || 0) >= USAGE.d.limits[k] * 0.8));
function admTabsHTML(tab, nDel) {
  return `<div class="adm-tabs" role="tablist">${ATABS.map(([k, i, a, b]) => `<button role="tab" aria-selected="${k === tab}" class="${k === tab ? 'on' : ''}" data-a="admTab" data-t="${k}"><i class="at-i">${ic(i)}</i><span class="at-t"><b>${a}</b><small>${b}</small></span>${k === 'server' && serverWarn() ? '<i class="adm-dot" title="확인이 필요해요"></i>' : k === 'config' && nDel ? `<i class="adm-n" title="삭제된 경기 ${nDel}개">${nDel}</i>` : ''}</button>`).join('')}</div>`;
}
// 관리 머리: 제목 · 요약(선수·경기) · 관리자 모드(모든 탭 공통 잠금/해제)
function admHeroHTML(adm, np, nm) {
  return `<div class="ad-hero"><div class="ad-hl"><span class="ad-eb">ADMIN CONSOLE</span><h1 class="ad-h1"><i class="ad-hi">${ic('admin')}</i>관리</h1>
    <div class="ad-hs"><span><b class="mono">${np}</b>선수</span><span><b class="mono">${nm}</b>경기</span>${serverWarn() ? `<button class="ad-warn" data-a="admTab" data-t="server">${ic('alert')}서버 확인 필요</button>` : ''}</div></div>
    <div class="ad-lock ${adm ? 'on' : ''}"><i>${ic(adm ? 'shield' : 'lock')}</i><div><b>${adm ? '관리자 모드' : '잠겨 있음'}</b><small>${adm ? '칸에서 바로 고치면 즉시 저장 · 이 창을 닫으면 잠겨요' : 'PIN을 한 번 넣으면 모든 탭에서 바로 고칠 수 있어요'}</small></div>${adm ? '<button class="btn xs" data-a="admLock">잠그기</button>' : '<button class="btn gold xs" data-a="admUnlock">PIN 입력</button>'}</div></div>`;
}
act('admTab', (d) => {
  try { localStorage.setItem(AT_KEY, d.t); } catch {}
  if (S.arg[0]) location.hash = '#/admin'; else refresh();
});
const admTabsRefresh = () => { const el = document.querySelector('.adm-tabs'); if (el && S.page === 'admin') el.outerHTML = admTabsHTML(admTab(), col('matches').filter((m) => m.deleted).length); };

page('admin', {
  render() {
    const st = S.st, cfg = { ...DEFAULTS, ...settings(), scale: st.cfg.scale }; // 스케일은 지금 최대 점수 기준 값(compute가 맞춤)
    const del = col('matches').filter((m) => m.deleted).sort((a, b) => b.at - a.at);
    const gone = col('players').filter((p) => p.deleted), adm = isAdmin();
    const tab = admTab(), nm = col('matches').filter((m) => !m.deleted).length, V = {
      // ① 선수: 오늘 정돈한 점수표 그대로 + 위쪽 도구 줄만 묶음
      players: () => `<div class="panel ad-pl"><div class="ph"><b>${ic('users')}선수 라인 점수</b><span class="tag">${st.list.length}명</span><span class="grow"></span>
        <div class="ad-acts"><div class="ad-grp" role="group" aria-label="점수표 파일"><button class="btn xs" data-a="scOut" title="점수 조정을 맡길 사람에게 줄 파일(이름·라인 점수만 들어 있음)">⬇ 점수표 파일</button><button class="btn xs" data-a="scIn" title="조정자가 고친 점수표 파일을 올려 반영(관리자 PIN 필요)">⬆ 올리기</button></div><button class="btn xs" data-a="slOpen" title="최근 라인 점수 변경을 익명 게시판 댓글·단톡방에 붙여 넣을 글로 정리">${ic('copy')}변경 내역 복사</button><button class="btn pri xs" data-a="plEdit" data-id="">＋ 선수 추가</button></div></div>
      <div class="scmax"><label for="scmax">${ic('target')}라인 점수 최대</label><input id="scmax" class="inp mono" type="number" min="1" max="1000" step="0.5" value="${SC_MAX}" inputmode="decimal"><span>점</span><button class="btn xs gold" data-a="scMaxSet">적용</button><small class="mut">적용하면 모든 접속자 화면에 바로 반영돼요(점수 입력 한도·막대 길이·'○점 만점' 문구)${(() => { const n = st.list.filter((x) => LANES.some((l) => (+x.p.scores?.[l] || 0) > SC_MAX)).length; return n ? ` · <b class="bad">최대보다 높은 점수를 가진 선수 ${n}명</b>` : ''; })()}</small></div>
      <div class="tw scw"><table class="tbl edit score ${adm ? '' : 'locked'}"><thead><tr><th class="no">#</th><th class="l">이름</th>${LANES.map((l) => `<th class="lh l-${l}">${LANE_ICON[l]}${LANE_NAME[l]}</th>`).join('')}<th>평균</th><th>주라인</th><th title="누구나 바꿀 수 있어요 · 라인 지원에서 기본으로 적용, 그날만 바꿀 수도 있음">소통</th><th class="l">솔랭 티어</th><th>시작 MMR</th><th></th></tr></thead>
      <tbody>${st.list.map((s, i) => `<tr><td class="no mono">${i + 1}</td><td class="l nm"><span class="nmc">${LANE_ICON[s.mainLane]}${esc(s.name)}</span></td>${LANES.map((l) => `<td class="scd l-${l} ${s.mainLane === l ? 'main' : ''}" data-lab="${LANE_NAME[l]}" style="--vf:${Math.min(1, (+s.p.scores?.[l] || 0) / SC_MAX).toFixed(3)}"><input id="sc-${s.id}-${l}" class="inp cell mono" type="number" min="0" max="${SC_MAX}" step="0.5" value="${s.p.scores?.[l] ?? 0}" data-c="plScore" data-id="${s.id}" data-l="${l}" aria-label="${esc(s.name)} ${LANE_NAME[l]} 점수" ${adm ? '' : 'disabled'}></td>`).join('')}<td class="num mono avg" data-lab="평균"><b>${s.avg.toFixed(1)}</b></td><td class="mn" data-lab="주라인"><select class="inp cell" data-c="plMain" data-id="${s.id}" aria-label="${esc(s.name)} 주라인" ${adm ? '' : 'disabled'}>${LANES.map((l) => `<option value="${l}" ${s.mainLane === l ? 'selected' : ''}>${LANE_NAME[l]}</option>`).join('')}</select></td><td class="tkc" data-lab="소통"><select class="inp cell tk-cell" data-c="plTalk" data-id="${s.id}" title="누구나 바꿀 수 있어요" aria-label="${esc(s.name)} 소통"><option value="0">—</option>${TALK.map((t, k) => `<option value="${k + 1}" ${+s.p.talk === k + 1 ? 'selected' : ''}>${t}</option>`).join('')}</select></td><td class="l tier" data-lab="솔랭">${esc(s.p.soloTier || '-')}</td><td class="num mono mi" data-lab="시작 MMR">${s.mmrInit}</td><td class="ed"><button class="btn xs" data-a="plEdit" data-id="${s.id}">상세</button></td></tr>`).join('') || '<tr><td colspan="12" class="empty">선수가 없습니다.</td></tr>'}</tbody></table></div>
      ${gone.length ? `<div class="ad-gone"><span>${ic('trash')}숨긴 선수 ${gone.length}명</span>${gone.map((p) => `<span class="ad-chip">${esc(p.name)}<button class="lnk" data-a="plRestore" data-id="${p.id}">복구</button></span>`).join('')}</div>` : ''}</div>`,
      // ② 내전: 팀 구성 규칙(저장 한 번) | 1지망 보정 · 아래 예측 보정
      play: () => `<div class="ad-2"><div class="ad-col"><div class="panel ad-rule"><div class="ph"><b>${ic('target')}내전 규칙</b><small class="mut">팀 구성 · 예상승률 · MMR</small></div>
      <form id="cfgf" class="ad-form">
        <div class="ad-fs"><h4>팀 구성 단계 <small>팀 점수 차 기준</small></h4>
          <div class="ad-f2"><label class="fld"><span>접전 <small>○점 이하</small></span><input class="inp mono" name="mtClose" type="number" min="0.5" step="0.5" value="${mtLimits(settings()).close}"></label>
          <label class="fld"><span>도전 <small>○점 이상 · 사이는 우세</small></span><input class="inp mono" name="mtChal" type="number" min="1" step="0.5" value="${mtLimits(settings()).chal}"></label></div>
          <label class="fld"><span>AI 팀 나누기 기준 <small>한 팀은 앞 묶음, 다른 팀은 뒤 묶음이 강하게</small></span><select class="inp" name="aiSplit">${AI_SPLIT_OPTS.map(([v, t]) => `<option value="${v}" ${(settings().aiSplit || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
        <div class="ad-fs"><h4>예상승률 · MMR</h4>
          <div class="ad-f2"><label class="fld"><span>예상승률 스케일 <small>작을수록 민감</small></span><input class="inp mono" name="scale" type="number" step="0.5" value="${cfg.scale}"></label>
          <label class="fld"><span>MMR 변동폭 K</span><input class="inp mono" name="k" type="number" value="${cfg.k}"></label></div>
          <p class="hint">예상승률 = 1 / (1 + 10^(−점수차/스케일)). ${SC_MAX}점 만점 기준 지금 ${sk(10)}점 차 = <b>${Math.round(winProb(sk(10), cfg.scale) * 100)}%</b>. MMR은 솔랭 티어를 시작값으로 경기마다 Elo 방식으로 변해요.</p></div>
        <div class="ad-save"><button class="btn pri">내전 규칙 저장</button><small class="mut">관리자 PIN 필요 · 바로 모두에게 적용</small></div>
      </form></div></div>
      <div class="ad-col">${luckAdminHTML(st)}</div></div>${calHTML(st, cfg)}`,
      // ③ 이벤트: 크리스마스 + 가챠 확률·지급
      event: () => `${xevAdminHTML() || `<div class="panel ad-quiet"><div class="ph"><b>${ic('xmas')}진행 중인 시즌 이벤트 없음</b></div><p class="hint">크리스마스 같은 시즌 이벤트 기간에는 여기서 공개 상태를 확인할 수 있어요.</p></div>`}${gachaAdminHTML()}`,
      // ④ 서버: 사용량 · 연동 도구(타일) · 버전 · 자동 쉬기
      server: () => `<div class="panel ad-uz"><div class="ph"><b>${ic('bolt')}Firebase 사용량</b><small class="mut">무료 한도 대비 오늘</small><span class="grow"></span>${hookOn() && !/billing/i.test(USAGE.err) ? '<button class="btn xs" data-a="uzLoad">새로고침</button>' : ''}</div>
      <div id="uzbox">${usageHTML()}</div></div>
      ${hookOn() ? `<div class="panel ad-hk"><div class="ph"><b>${ic('send')}연동 서버</b><small class="mut">디스코드 알림 · 라이엇 솔랭 자동 갱신(매일 새벽 4시)</small></div>
      <div id="wkver">${verHTML()}</div>
      <div class="ad-tiles"><button class="ad-tile" data-a="hkTest"><b>디스코드 테스트 알림</b><small>채널에 알림이 잘 오는지 확인</small></button><button class="ad-tile" data-a="hkRiot"><b>라이엇 전적 지금 갱신</b><small>솔랭 티어·전적 채우기 · 한 사람 하루 한 번</small></button><button class="ad-tile" data-a="hkWeekly" title="매주 금요일 저녁 8시에 자동으로 올라가는 결산을 지금 미리 보내 봅니다"><b>주간 결산 지금 보내기</b><small>금요일 저녁 8시 자동 결산을 미리</small></button></div>
      ${UZ.riot ? `<p class="sm ad-res">${esc(UZ.riot)}</p>` : ''}
      <div class="ad-note"><p>${ic('shield')}<span><b>자동 쉬기</b> · 오늘 Firebase 무료 한도(읽기·쓰기·삭제 중 하나)의 95%를 넘으면 연동 서버가 그날 사이트를 쉬게 해요(30분마다 확인). 한국 시간 오후 4~5시에 자동으로 다시 열리고, 쉬기 화면의 '관리자: 지금 다시 열기'로 바로 열 수 있어요(그날은 다시 쉬지 않음).${S.store.data.meta?.pause?.resumeDay ? ` 최근 관리자가 다시 연 날: ${esc(S.store.data.meta.pause.resumeDay)}(태평양 날짜)` : ''}</span></p><p>${ic('bell')}<span>라인 지원이 열릴 때와 경기 결과를 저장할 때 디스코드 채널에 알림이 올라가요. 라이엇 갱신은 선수의 라이엇 ID(이름#태그)로 솔랭 티어·전적을 채워요.</span></p></div></div>` : ''}`,
      // ⑤ 운영: 리그 기본 · 보안 | 백업 · 삭제된 경기
      config: () => `<div class="ad-2"><div class="ad-col"><div class="panel"><div class="ph"><b>${ic('home')}리그 기본</b><small class="mut">이름 · 홈 고정 공지</small></div>
      <form id="cfgg" class="ad-form">
        <label class="fld"><span>리그 이름</span><input class="inp" name="leagueName" maxlength="30" value="${esc(cfg.leagueName)}"></label>
        <label class="fld"><span>홈 고정 공지 <small>첫 줄은 제목, 비우면 표시 안 함 · 300자</small></span><textarea class="inp" name="notice" rows="4" maxlength="300" placeholder="예: 이번 주 토요일 밤 9시 내전&#10;참가 가능한 사람은 채팅에 남겨 주세요.">${esc(cfg.notice || '')}</textarea></label>
        <div class="ad-save"><button class="btn pri">저장</button><small class="mut">관리자 PIN 필요</small></div>
      </form></div>
      <div class="panel ad-sec"><div class="ph"><b>${ic('lock')}보안</b><small class="mut">관리자 PIN · 리그 코드</small></div>
        <div class="ad-kv"><span><small>관리자 PIN</small><b>${settings().pinHash ? '설정됨' : '아직 없음'}</b></span><button class="btn ghost sm" data-a="pinChange">${ic('lock')}PIN 변경</button></div>
        <div class="ad-kv"><span><small>리그 코드</small><b class="mono">${esc(S.key)}</b></span></div></div>
      ${rotHTML()}</div>
      <div class="ad-col"><div class="panel ad-bk"><div class="ph"><b>${ic('save')}내보내기 · 백업</b></div>
        <div class="ad-tiles two"><button class="ad-tile" data-a="backup"><b>⬇ 전체 백업 (JSON)</b><small>모든 기록 · 가끔 받아 두세요</small></button><button class="ad-tile ghost" data-a="restore"><b>⬆ 백업 복원</b><small>JSON 파일에서 되돌리기</small></button><button class="ad-tile" data-a="exportCsv"><b>⬇ 경기 기록 CSV</b><small>엑셀에서 열기</small></button><button class="ad-tile" data-a="exportPlayers"><b>⬇ 선수 CSV</b><small>점수·전적·MMR</small></button></div>
        <p class="hint">${S.store.mode === 'local' ? `${ic('alert')}` + ' 지금은 체험 모드라 데이터가 이 브라우저에만 저장됩니다. Firebase를 연결하면 친구들과 실시간으로 공유됩니다(README 참고).' : '데이터는 Firebase에 저장돼요. 오래 안 써도 일시정지되지 않지만, 가끔 전체 백업을 내려받아 두세요.'}</p>
        <div class="ad-logo"><span class="mut sm">로고 내려받기</span><a class="btn xs" href="brand/naejeonpot-logo-1024.png" download>PNG 1024</a><a class="btn xs" href="brand/naejeonpot-logo-512.png" download>PNG 512</a><a class="btn xs" href="brand/naejeonpot-icon-512.png" download title="아래 MAISON 글씨 없는 아이콘">아이콘</a><a class="btn xs ghost" href="brand/naejeonpot-logo.svg" download title="확대해도 깨지지 않는 벡터 파일">SVG</a></div></div>
        <div class="panel ad-del"><div class="ph"><b>${ic('trash')}삭제된 경기</b>${del.length ? `<span class="tag">${del.length}</span>` : ''}</div>${del.length ? del.map((m) => `<div class="ad-dm"><div><small class="mono">${fmtDT(m.at)}</small><span><b class="t-b">${m.blue.map(pname).join(' · ')}</b><i>vs</i><b class="t-r">${m.red.map(pname).join(' · ')}</b></span></div><button class="btn xs" data-a="mRestore" data-id="${m.id}">복구</button></div>`).join('') : '<p class="mut sm">삭제된 경기가 없어요.</p>'}</div>${banHTML()}</div></div>`,
      titles: () => `<div class="panel"><div class="ph"><b>${ic('scroll')}칭호 도감</b><small class="mut">${TITLES.length + 1}종</small></div>
      <div class="dogam">${TITLES.map((t) => { const own = st.list.filter((s) => s.titles.includes(t)); return `<div><b>${t.e} ${t.n}</b><span>${esc(t.d)}</span><small title="${own.length ? `${own.length}명: ${own.map((s) => esc(s.name)).join(', ')}` : ''}">${own.length ? own.map((s) => esc(s.name)).join(', ') : '—'}</small></div>`; }).join('')}${(() => { const own = st.list.filter((s) => s.masters?.length); return `<div><b>🛠️ ○○ 장인</b><span>한 챔피언 ${MASTER_G}판 이상 · 승률 ${MASTER_WR * 100}% 이상(가장 좋은 챔피언 이름이 붙음, 칭호 맨 앞)</span><small>${own.length ? own.map((s) => `${esc(s.name)}(${esc(s.masters[0].c)})`).join(', ') : '—'}</small></div>`; })()}</div></div>`,
    };
    return `${admHeroHTML(adm, st.list.length, nm)}${admTabsHTML(tab, del.length)}<div class="adm-body" data-t="${tab}">${V[tab]()}</div>`;
  },
  after() {
    loadUsage(false);
    if (hookOn() && !WV.r && !WV.busy) { WV.busy = true; workerVer().then((r) => { WV.r = r; WV.busy = false; const el = document.getElementById('wkver'); if (el) el.innerHTML = verHTML(); admTabsRefresh(); }); }
    const f = document.getElementById('cfgf'); // 내전 규칙
    if (f) f.onsubmit = (e) => { e.preventDefault(); const d = new FormData(f), mc = Math.round(+d.get('mtClose') * 2) / 2, mh2 = Math.round(+d.get('mtChal') * 2) / 2;
      if (!(mc > 0 && mh2 > mc)) return toast('팀 구성 단계: 도전 점수가 접전 점수보다 커야 해요');
      needAdmin(async () => { await S.store.patch('meta', 'settings', { mtClose: mc, mtChal: mh2, mtSm: SC_MAX, aiSplit: AI_SPLIT_OPTS.some(([v]) => v === d.get('aiSplit')) ? d.get('aiSplit') : '', scale: Math.max(1, +d.get('scale') || cfg.scale), scaleSm: SC_MAX, k: Math.max(0, +d.get('k') || DEFAULTS.k) }); toast('내전 규칙을 저장했어요'); }); };
    const g = document.getElementById('cfgg'); // 리그 기본
    if (g) g.onsubmit = (e) => { e.preventDefault(); const d = new FormData(g);
      needAdmin(async () => { await S.store.patch('meta', 'settings', { leagueName: d.get('leagueName').trim() || DEFAULTS.leagueName, notice: String(d.get('notice') || '').trim().slice(0, 300) }); toast('리그 기본 설정을 저장했어요'); }); };
  },
});

act('uzLoad', () => { loadUsage(true); const el = document.getElementById('uzbox'); if (el) el.innerHTML = usageHTML(); });
act('hkTest', async (d, btn) => { btn.disabled = true; const r = await callWorker('/test'); btn.disabled = false; toast(r.error ? '실패: ' + r.error : '디스코드에 테스트 알림을 보냈어요'); });
act('hkWeekly', (d, btn) => needAdmin(async () => { btn.disabled = true; const r = await callWorker('/weekly'); btn.disabled = false; toast(r.error ? '실패: ' + r.error : '디스코드에 주간 결산을 보냈어요'); }));
act('hkRiot', (d, btn) => needAdmin(async () => {
  btn.disabled = true; toast('라이엇 전적을 불러오는 중…');
  const r = await callWorker('/riot'); btn.disabled = false;
  if (r.error) { UZ.riot = '실패: ' + r.error; return refresh(); }
  UZ.riot = `갱신 ${r.updated.length}명${r.failed.length ? ` · 실패 ${r.failed.length}명 (${r.failed.join(' / ')})` : ''}${r.left ? ` · 남은 ${r.left}명은 다음 실행에서 이어서` : ''}${!r.updated.length && !r.failed.length && !r.left ? ' · 오늘 이미 모두 갱신됐어요(한 사람은 하루 한 번)' : ''}`;
  toast(`라이엇 갱신 ${r.updated.length}명 완료`); refresh();
}));
act('exportPlayers', () => {
  const rows = S.st.list.map((s) => [s.name, ...LANES.map((l) => s.p.scores?.[l] ?? 0), LANE_NAME[s.mainLane], s.p.soloTier || '', s.p.riotId || '', s.g, s.w, s.g - s.w, s.rg ? s.wr + '%' : '', s.mmrInit, Math.round(s.mmr), s.ovr, s.titles.map((t) => t.n).join(' ')]);
  download(`내전_선수_${new Date().toISOString().slice(0, 10)}.csv`, csv([['이름', ...LANES.map((l) => LANE_NAME[l]), '주라인', '솔랭 티어', '롤 닉네임', '판', '승', '패', '승률', '시작 MMR', '현재 MMR', 'OVR', '칭호'], ...rows]));
});
// ---------- 라인 지원 1지망 보정 (관리자가 직접 고치기) ----------
function luckAdminHTML(st) {
  const L = S.store.data.meta?.luck || {}, on = st.list.filter((s) => missOf(s.id, L));
  return `<div class="panel"><div class="ph"><b>${ic('target')}라인 지원 1지망 보정</b><small class="mut">1지망 추첨에서 떨어진 횟수 · 떨어질 때마다 가중치 +50% (최대 ${LUCK_MAX}번 · ×${weightOf(LUCK_MAX)}) · 1지망에 들어가면 0</small><span class="grow"></span>${on.length ? '<button class="btn xs ghost" data-a="lkReset">모두 0으로</button>' : ''}</div>
    <div class="lk-grid">${st.list.map((s) => { const m = missOf(s.id, L); return `<label class="lk-it ${m ? 'on' : ''}"><span>${esc(s.name)}</span><select class="inp xs" data-c="lkSet" data-id="${s.id}">${Array.from({ length: LUCK_MAX + 1 }, (_, i) => `<option value="${i}" ${i === m ? 'selected' : ''}>${i}번 · ×${weightOf(i)}</option>`).join('')}</select></label>`; }).join('')}</div>
    <p class="hint">라인 지원 추첨이 끝나면 자동으로 바뀝니다. 잘못 반영됐을 때만 고쳐 주세요(관리자 PIN 필요).</p></div>`;
}
act('lkSet', (d, el) => needAdmin(async () => {
  const v = Math.max(0, Math.min(LUCK_MAX, +el.value || 0));
  try {
    await S.store.tx('meta', 'luck', (x) => { const miss = { ...(x?.miss || {}) }; if (v) miss[d.id] = v; else delete miss[d.id]; return { ...(x || {}), miss }; });
    toast(`${S.st.P[d.id]?.name || ''} 1지망 보정 ${v}번(×${weightOf(v)})으로 저장`);
  } catch (e) { toast('저장 실패: ' + (e.code || e.message)); }
  refresh();
}));
act('lkReset', () => needAdmin(async () => {
  if (!confirm('모든 선수의 1지망 보정을 0으로 되돌릴까요?')) return;
  try { await S.store.tx('meta', 'luck', (x) => ({ ...(x || {}), miss: {} })); toast('1지망 보정을 모두 초기화했어요'); } catch (e) { toast('실패: ' + (e.code || e.message)); }
  refresh();
}));

// ---------- 라인 점수 최대(2026-12-15) ----------
// meta/settings.scMax 에 저장 → 모든 접속자의 compute()가 setScMax로 맞춤. 이미 저장된 점수는 건드리지 않는다(최대보다 높으면 경고만)
act('scMaxSet', () => {
  const el = document.getElementById('scmax'), v = Math.round(+el?.value * 2) / 2;
  if (!(v >= 1 && v <= 1000)) { toast('1~1000 사이 숫자를 넣어 주세요(0.5 단위)'); return; }
  if (v === SC_MAX) { toast(`이미 ${v}점이에요`); return; }
  const over = S.st.list.filter((x) => LANES.some((l) => (+x.p.scores?.[l] || 0) > v));
  if (!confirm(`라인 점수 최대를 ${SC_MAX}점 → ${v}점으로 바꿀까요?${over.length ? `\n\n지금 ${v}점보다 높은 점수를 가진 선수가 ${over.length}명 있어요(${over.slice(0, 5).map((x) => x.name).join(', ')}${over.length > 5 ? ' 등' : ''}). 점수는 그대로 두고, 막대만 가득 찬 것으로 보여요.` : ''}`)) return;
  needAdmin(async () => { await S.store.patch('meta', 'settings', { scMax: v }); setScMax(v); toast(`라인 점수 최대를 ${v}점으로 바꿨어요`); refresh(true); });
});

// ---------- 점수표 파일 (조정자에게 맡기기) ----------
// 내려받기: 번호·이름·라인 점수만 든 CSV(엑셀·구글 시트에서 열림). 올리기: 바뀐 점수만 미리 보여 주고 '적용'하면 저장 + 점수 변경 기록.
// 번호(선수 id)로 맞추고, 번호가 없거나 못 찾으면 이름으로 맞춘다. 점수는 0~SC_MAX(기본 50, 관리 화면에서 설정 · 2026-12-14 30, 예전 20), 0.5 단위만 받는다.
const SC_HEAD = ['번호', '이름', ...LANES.map((l) => LANE_NAME[l])];
act('scOut', () => {
  const list = S.st.list;
  download(`내전_점수표_${new Date().toISOString().slice(0, 10)}.csv`, csv([
    [`※ 라인 점수만 고쳐 주세요(0~${SC_MAX}점, 0.5점 단위). 번호·이름 칸과 이 줄은 그대로 두고, 저장할 때 CSV 형식을 유지해 주세요.`],
    SC_HEAD, ...list.map((s) => [s.id, s.name, ...LANES.map((l) => s.p.scores?.[l] ?? 0)]),
  ]));
  toast(`점수표 파일을 내려받았어요 (${list.length}명)`);
});
// 따옴표·쉼표·줄바꿈을 지원하는 간단한 CSV 읽기
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',' || c === '\t' || c === ';') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((v) => v.trim()));
}
// 엑셀이 한글을 EUC-KR(ANSI)로 저장하는 경우가 많아 UTF-8 이 아니면 EUC-KR 로 다시 읽는다
function decodeText(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, ''); } catch { return new TextDecoder('euc-kr').decode(buf); }
}
function scorePlan(rows) {
  const hi = rows.findIndex((r) => r.includes('이름') && LANES.every((l) => r.includes(LANE_NAME[l])));
  if (hi < 0) throw new Error('점수표 머리줄(이름·탑·정글·미드·원딜·서폿)을 찾지 못했어요. 내려받은 파일 형식 그대로 저장했는지 확인해 주세요.');
  const H = rows[hi], ci = (n) => H.indexOf(n), players = S.store.data.players || {};
  const live = Object.values(players).filter((p) => !p.deleted), byName = {};
  for (const p of live) (byName[p.name] ||= []).push(p);
  const changes = [], bad = [], unknown = [], seen = new Set();
  for (const r of rows.slice(hi + 1)) {
    const name = r[ci('이름')] || '', id = ci('번호') >= 0 ? r[ci('번호')] : '';
    if (!name && !id) continue;
    let p = id && players[id] && !players[id].deleted ? players[id] : null;
    if (!p && byName[name]?.length === 1) p = byName[name][0];
    if (!p) { unknown.push(name || id); continue; }
    if (seen.has(p.id)) continue; seen.add(p.id);
    for (const l of LANES) {
      const raw = (r[ci(LANE_NAME[l])] ?? '').replace(/점$/, '').trim();
      if (raw === '') continue;
      const v = Number(raw), from = +normScores(p)[l] || 0;
      if (!Number.isFinite(v) || v < 0 || v > SC_MAX || Math.round(v * 2) !== v * 2) { bad.push({ name: p.name, lane: l, raw }); continue; }
      if (v !== from) changes.push({ pid: p.id, name: p.name, lane: l, from, to: v });
    }
  }
  return { changes, bad, unknown, matched: seen.size };
}
act('scIn', () => needAdmin(() => {
  const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.csv,text/csv' });
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    let plan;
    try { plan = scorePlan(parseCsv(decodeText(await f.arrayBuffer()))); } catch (e) { return toast(e.message || '파일을 읽지 못했어요'); }
    const { changes, bad, unknown, matched } = plan;
    const by = {}; for (const c of changes) (by[c.pid] ||= []).push(c);
    const el = modal(`${mh(`${ic('users')}점수표 반영 미리보기`)}
      <p class="mut sm">${esc(f.name)} · 선수 ${matched}명 확인 · 바뀌는 점수 <b>${changes.length}칸</b></p>
      ${changes.length ? `<div class="sc-plan">${Object.values(by).map((cs) => `<div class="sc-pr"><b>${esc(cs[0].name)}</b>${cs.map((c) => `<span class="sc-ch">${LANE_ICON[c.lane]}${LANE_NAME[c.lane]} <s class="mono">${c.from}</s> → <em class="mono ${c.to > c.from ? 'good' : 'bad'}">${c.to}</em></span>`).join('')}</div>`).join('')}</div>` : '<p class="panel empty">바뀌는 점수가 없어요.</p>'}
      ${bad.length ? `<p class="sm sc-bad">${ic('alert')}잘못된 값이라 반영하지 않는 칸 ${bad.length}개: ${bad.map((b) => `${esc(b.name)} ${LANE_NAME[b.lane]} "${esc(b.raw)}"`).join(', ')} <small>(0~${SC_MAX}점, 0.5점 단위만)</small></p>` : ''}
      ${unknown.length ? `<p class="sm mut">사이트에 없는 선수라 건너뜀: ${unknown.map(esc).join(', ')}</p>` : ''}
      <div class="row"><span class="grow"></span><button class="btn ghost" data-a="close">취소</button>${changes.length ? `<button class="btn pri" id="scApply">적용 (${changes.length}칸)</button>` : ''}</div>`);
    el.querySelector('#scApply')?.addEventListener('click', async (e) => {
      e.target.disabled = true;
      try {
        await S.store.bulk(async () => { // 한 번에 여러 명을 고치므로 쓰기 안전장치 횟수에 넣지 않는다
          for (const [pid, cs] of Object.entries(by)) {
            const p = S.store.data.players[pid]; if (!p) continue;
            const scores = normScores(p); cs.forEach((c) => (scores[c.lane] = c.to));
            await S.store.patch('players', pid, { scores, ...(p.sc100 ? { sc100: false } : {}) }); // sc100: 잠깐 100점 기준으로 저장됐던 문서 → 예전 기준으로 되돌림
          }
        });
        await logScores(changes);
        closeModal(); toast(`점수 ${changes.length}칸을 반영했어요`);
      } catch (err) { e.target.disabled = false; toast('반영 실패: ' + (err.code || err.message)); }
    });
  };
  inp.click();
}));
// 경매 기록은 경매 화면에서만 구독하므로, 백업할 때는 한 번 받아서 넣는다(경매 화면이 아니면 1분 뒤 구독 해제)
act('backup', async () => { if (S.store.allLoaded?.('auctions') === false || S.store.loaded?.('auctions') === false) { toast('경매 기록을 받는 중…'); await S.store.need('auctions', true); if (S.page !== 'auction') setTimeout(() => S.page !== 'auction' && S.store.unneed?.('auctions'), 60e3); } download(`내전_백업_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ at: Date.now(), players: col('players'), matches: col('matches'), auctions: col('auctions'), meta: col('meta') }), 'application/json'); });
act('restore', () => needAdmin(() => {
  const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.json' });
  inp.onchange = async () => {
    try {
      const o = JSON.parse((await inp.files[0].text()).replace(/^﻿/, ''));
      const n = (o.players?.length || 0) + (o.matches?.length || 0);
      if (!n || !confirm(`선수 ${o.players?.length || 0}명, 경기 ${o.matches?.length || 0}판을 복원합니다. 같은 항목은 덮어씁니다. 계속할까요?`)) return;
      await S.store.bulk(async () => { for (const c of ['players', 'matches', 'auctions', 'meta']) for (const d of o[c] || []) await S.store.put(c, d.id, d); });
      toast('복원했습니다');
    } catch (e) { toast('복원 실패: ' + e.message); }
  };
  inp.click();
}));

act('plEdit', (d) => needAdmin(() => {
  const p = normP(S.store.data.players[d.id]) || { scores: {}, solo: {} }, o = p.solo || {};
  const el = modal(`<div class="mh"><b>${p.id ? '선수 수정' : '선수 추가'}</b><button class="btn ghost" data-a="close">닫기</button></div>
  <form id="plf">
    <label class="fld"><span>이름</span><input class="inp" name="name" required value="${esc(p.name || '')}"></label>
    <div class="ph"><b>라인 점수 (0~${SC_MAX})</b></div>
    <div class="fgrid five">${LANES.map((l) => `<label class="fld"><span>${LANE_ICON[l]} ${LANE_NAME[l]}</span><input class="inp" name="s_${l}" type="number" min="0" max="${SC_MAX}" step="0.5" value="${p.scores?.[l] ?? 10}"></label>`).join('')}</div>
    <div class="fgrid">
      <label class="fld"><span>주라인</span><select class="inp" name="mainLane">${LANES.map((l) => `<option value="${l}" ${p.mainLane === l ? 'selected' : ''}>${LANE_NAME[l]}</option>`).join('')}</select></label>
      <label class="fld"><span>소통 <small class="mut">라인 지원 기본값</small></span><select class="inp" name="talk"><option value="0">—</option>${TALK.map((t, k) => `<option value="${k + 1}" ${+p.talk === k + 1 ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="fld"><span>솔랭 티어 <small class="mut">예: 에메랄드 2 · 33LP</small></span><input class="inp" name="soloTier" value="${esc(p.soloTier || '')}"></label>
      <label class="fld"><span>롤 닉네임 (이름#태그)</span><input class="inp" name="riotId" value="${esc(p.riotId || '')}"></label>
      <label class="fld"><span>시작 MMR 수동 보정 <small class="mut">비우면 자동</small></span><input class="inp" name="mmrInit" type="number" value="${p.mmrInit || ''}" placeholder="${p.id ? initMmr({ ...p, mmrInit: 0 }) : '자동'}"></label>
      <label class="fld"><span>솔랭 전적</span><input class="inp" name="record" value="${esc(o.record || '')}"></label>
      <label class="fld"><span>최고 티어</span><input class="inp" name="peak" value="${esc(o.peak || '')}"></label>
      <label class="fld"><span>솔랭 주 포지션</span><input class="inp" name="pos" value="${esc(o.pos || '')}"></label>
      <label class="fld"><span>모스트 3</span><input class="inp" name="most" value="${esc(o.most || '')}"></label>
    </div>
    <label class="fld"><span>솔랭 한줄평</span><textarea class="inp" name="comment" rows="3">${esc(o.comment || '')}</textarea></label>
    <div class="row">${p.id ? '<button type="button" class="btn ghost" id="plHide">명단에서 숨기기</button>' : ''}<span class="grow"></span><button class="btn pri">저장</button></div>
  </form>`, 'tall');
  el.querySelector('#plf').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), g = (k) => String(f.get(k) || '').trim(), id = p.id || 'p_' + uid();
    if (!p.id && col('players').some((x) => !x.deleted && x.name === g('name'))) return toast('같은 이름의 선수가 이미 있습니다');
    if (p.id) await history('player-edit', p);
    const scores = Object.fromEntries(LANES.map((l) => [l, Math.max(0, Math.min(SC_MAX, +f.get('s_' + l) || 0))]));
    if (p.id) await logScores(LANES.filter((l) => (+p.scores?.[l] || 0) !== scores[l]).map((l) => ({ pid: id, name: g('name'), lane: l, from: +p.scores?.[l] || 0, to: scores[l] })));
    await S.store.put('players', id, { ...p, id, name: g('name'), scores, mainLane: g('mainLane'), soloTier: g('soloTier'), riotId: g('riotId'), mmrInit: +g('mmrInit') || 0, talk: Math.max(0, Math.min(TALK.length, +g('talk') || 0)), solo: { ...o, record: g('record'), peak: g('peak'), pos: g('pos'), most: g('most'), comment: g('comment') }, deleted: false });
    closeModal(); toast('저장했습니다');
  };
  const hide = el.querySelector('#plHide');
  if (hide) hide.onclick = async () => {
    if (!confirm(`${p.name} 선수를 명단에서 숨길까요? 과거 경기 기록은 그대로 남고, 언제든 복구할 수 있습니다.`)) return;
    await S.store.patch('players', p.id, { deleted: true }); closeModal(); toast('숨겼습니다');
  };
}));
// ---------- 라인 점수 변경 내역 → 붙여 넣을 글 ----------
// meta/scorelog 기록을 선수·라인별로 묶는다. 같은 라인을 여러 번 바꿨으면 처음 값 → 지금 값 하나로, 결국 그대로면 뺀다.
// 지금 값은 선수 문서의 실제 점수. 익명 게시판 댓글은 500자까지라 넘으면 여러 개로 나눈다.
const SL = { range: 7 };
const SL_MAX = 500;
const fmtSc = (v) => String(Math.round(v * 10) / 10);
function scoreChanges(days) {
  const now = Date.now(), since = days ? now - days * 864e5 : 0, P = S.st.P;
  const items = normLog(S.store.data.meta?.scorelog?.items).filter((x) => x && +x.at >= since && P[x.pid] && LANES.includes(x.lane)).sort((a, b) => a.at - b.at);
  const by = new Map();
  for (const x of items) if (!by.has(x.pid + '|' + x.lane)) by.set(x.pid + '|' + x.lane, { pid: x.pid, lane: x.lane, from: +x.from || 0 });
  const rows = [...by.values()].map((r) => ({ ...r, to: +P[r.pid].p.scores?.[r.lane] || 0 })).filter((r) => r.to !== r.from);
  const per = new Map();
  for (const r of rows) (per.get(r.pid) || per.set(r.pid, []).get(r.pid)).push(r);
  const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const first = items[0]?.at;
  const lines = [...per.entries()].sort((a, b) => P[a[0]].name.localeCompare(P[b[0]].name, 'ko', { numeric: true })).map(([pid, rs]) =>
    `${P[pid].name} — ` + rs.sort((a, b) => LANES.indexOf(a.lane) - LANES.indexOf(b.lane)).map((r) => `${LANE_NAME[r.lane]} ${fmtSc(r.from)}→${fmtSc(r.to)}${r.to > r.from ? '▲' : '▼'}`).join(', '));
  const all = S.store.data.meta?.scorelog?.items || [];
  return { lines, n: rows.length, up: rows.filter((r) => r.to > r.from).length, period: first ? `${md(first)} ~ ${md(now)}` : '', full: all.length >= 300 && +all[0]?.at >= since, oldest: +all[0]?.at };
}
function scoreText(days) {
  const c = scoreChanges(days);
  if (!c.lines.length) return { c, parts: [] };
  const head = (i, n) => `📊 라인 점수 변경 (${c.period})${n > 1 ? ` ${i}/${n}` : ''}`;
  const foot = `총 ${c.lines.length}명 · ${c.n}건 (▲${c.up} ▼${c.n - c.up})`;
  const chunks = []; let cur = [];
  const fits = (arr, last) => [head(9, 9), ...arr, ...(last ? ['', foot] : [])].join('\n').length <= SL_MAX;
  for (const l of c.lines) { if (cur.length && !fits([...cur, l], false)) { chunks.push(cur); cur = []; } cur.push(l); }
  if (cur.length) { if (!fits(cur, true) && cur.length > 1) { const last = cur.pop(); chunks.push(cur); cur = [last]; } chunks.push(cur); }
  return { c, parts: chunks.map((ls, i) => [head(i + 1, chunks.length), ...ls, ...(i === chunks.length - 1 ? ['', foot] : [])].join('\n')) };
}
function slDraw() {
  const { c, parts } = scoreText(SL.range);
  const old = c.full ? `<p class="hint">점수 변경 기록은 최근 300건까지만 남아서, ${fmtDT(c.oldest)} 이전 변경은 빠져 있을 수 있어요.</p>` : '';
  return `${mh('라인 점수 변경 내역 복사')}
    <div class="seg sl-seg">${[[7, '최근 7일'], [30, '최근 30일'], [0, '남은 기록 전체']].map(([v, t]) => `<button class="${SL.range === v ? 'on' : ''}" data-a="slRange" data-v="${v}">${t}</button>`).join('')}</div>
    ${parts.length ? parts.map((t, i) => `<div class="sl-part"><div class="sl-ph"><b>${parts.length > 1 ? `댓글 ${i + 1}/${parts.length}` : '붙여 넣을 글'}</b><small class="mono">${t.length}/${SL_MAX}자</small><span class="grow"></span><button class="btn xs pri" data-a="slCopy" data-i="${i}">복사</button></div><textarea class="inp sl-ta" readonly rows="${Math.min(12, t.split('\n').length + 1)}">${esc(t)}</textarea></div>`).join('')
      : '<div class="panel empty">이 기간에는 바뀐 라인 점수가 없어요.</div>'}
    <p class="hint">같은 라인을 여러 번 바꿨으면 처음 점수 → 지금 점수로 한 번만 적고, 결국 그대로인 라인은 뺐어요. 익명 게시판 댓글은 ${SL_MAX}자까지라 길면 여러 개로 나눠요.</p>${old}`;
}
act('slOpen', () => modal(`<div class="sl-in">${slDraw()}</div>`, 'tall'));
act('slRange', (d) => { SL.range = +d.v; const el = document.querySelector('#modal.on .sl-in'); if (el) el.innerHTML = slDraw(); });
act('slCopy', async (d) => {
  const t = scoreText(SL.range).parts[+d.i]; if (!t) return;
  try { await navigator.clipboard.writeText(t); toast('복사했어요. 익명 게시판 댓글에 붙여 넣으세요'); }
  catch { const ta = document.querySelectorAll('#modal.on .sl-ta')[+d.i]; ta?.select(); toast('글을 길게 눌러 복사해 주세요'); }
});

// 라인 점수 변경 기록(홈 공지·점수 변동 화면에 쓴다): meta/scorelog.items 에 최근 300건만 남긴다(scores.js 의 LOG_MAX 와 같게)
async function logScores(list) {
  if (!list.length) return;
  const at = S.store.serverNow?.() || Date.now();
  try { await S.store.tx('meta', 'scorelog', (r) => ({ items: [...(r?.items || []), ...list.map((x) => ({ ...x, at }))].slice(-300) })); } catch (e) { console.warn('[scorelog]', e); }
}
// 저장한 칸이 금빛으로 한 번 반짝: 저장 뒤 표가 다시 그려져도(새 칸) 1.2초 안이면 다시 붙인다
let SC_OK = null;
function scOk(id) {
  SC_OK = { id, t: Date.now() };
  const on = () => { const td = document.getElementById(SC_OK?.id)?.closest('td'); if (td && !td.classList.contains('ok')) { td.classList.add('ok'); td.addEventListener('animationend', () => td.classList.remove('ok'), { once: true }); } };
  on(); [120, 400].forEach((ms) => setTimeout(() => { if (SC_OK && Date.now() - SC_OK.t < 1200) on(); }, ms));
}
// 표에서 바로 수정: 값이 바뀌면 즉시 저장
act('plScore', async (d, el) => {
  const p = S.store.data.players[d.id]; if (!p || !isAdmin()) return refresh();
  const v = Math.max(0, Math.min(SC_MAX, Math.round((+el.value || 0) * 2) / 2)), cur = normScores(p);
  const from = +cur[d.l] || 0;
  await S.store.patch('players', d.id, { scores: { ...cur, [d.l]: v }, ...(p.sc100 ? { sc100: false } : {}) }); toast(`${p.name} ${LANE_NAME[d.l]} ${v}점 저장`);
  scOk(`sc-${d.id}-${d.l}`);
  if (from !== v) logScores([{ pid: d.id, name: p.name, lane: d.l, from, to: v }]);
});
act('plMain', async (d, el) => {
  const p = S.store.data.players[d.id]; if (!p || !isAdmin()) return refresh();
  await S.store.patch('players', d.id, { mainLane: el.value }); toast(`${p.name} 주라인 ${LANE_NAME[el.value]} 저장`);
});
act('plTalk', async (d, el) => {
  const p = S.store.data.players[d.id]; if (!p) return refresh(); // 소통은 관리자가 아니어도 누구나 바꿀 수 있다
  const n = Math.max(0, Math.min(TALK.length, +el.value || 0));
  await S.store.patch('players', d.id, { talk: n }); toast(`${p.name} 소통 ${n ? TALK[n - 1] : '없음'} 저장`);
});
act('admUnlock', () => needAdmin(() => { toast('관리자 모드가 켜졌습니다'); refresh(); }));
act('admLock', () => { S.admin = false; sessionStorage.removeItem('naejeon:admin:' + S.key); toast('잠갔습니다'); refresh(); });
act('plRestore',(d) => needAdmin(() => S.store.patch('players', d.id, { deleted: false })));
act('mRestore', (d) => needAdmin(() => {
  return S.store.patch('matches', d.id, { deleted: false }).then(() => toast('복구했습니다'));
}));
// 관리자 PIN 변경: 이미 관리자 상태여도 현재 PIN을 다시 적어야 하고, 새 PIN은 두 번 입력받는다. 바꾼 사람의 브라우저는 관리자 상태가 유지된다.
act('pinChange', () => {
  const has = !!settings().pinHash;
  const el = modal(`${mh('관리자 PIN 변경')}
    <p class="mut">${has ? '현재 PIN을 입력한 뒤 새 PIN을 두 번 입력해 주세요.' : '아직 관리자 PIN이 없습니다. 새 PIN을 두 번 입력해 주세요.'} (4자리 이상) 바꾼 뒤에는 다른 기기에서 새 PIN으로 다시 확인해야 합니다.</p>
    <form id="pinc" class="col">${has ? '<input class="inp" id="pin0" type="password" inputmode="numeric" autocomplete="off" placeholder="현재 PIN">' : ''}
      <input class="inp" id="pin1" type="password" inputmode="numeric" autocomplete="off" placeholder="새 PIN">
      <input class="inp" id="pin2" type="password" inputmode="numeric" autocomplete="off" placeholder="새 PIN 다시 입력">
      <div class="row"><span class="grow"></span><button type="button" class="btn ghost" data-a="close">취소</button><button class="btn pri">변경</button></div></form>`);
  el.querySelector(has ? '#pin0' : '#pin1').focus();
  el.querySelector('#pinc').addEventListener('submit', async (e) => {
    e.preventDefault();
    const cur = has ? el.querySelector('#pin0').value.trim() : '', a = el.querySelector('#pin1').value.trim(), b = el.querySelector('#pin2').value.trim();
    try {
      if (has && (!cur || (await sha(cur)) !== settings().pinHash)) return toast('현재 PIN이 맞지 않습니다');
      if (a.length < 4) return toast('새 PIN은 4자리 이상 입력하세요');
      if (a !== b) return toast('두 번 입력한 새 PIN이 서로 다릅니다');
      const h = await sha(a);
      if (h === settings().pinHash) return toast('지금 쓰는 PIN과 같습니다');
      await S.store.patch('meta', 'settings', { pinHash: h });
      S.admin = true; sessionStorage.setItem('naejeon:admin:' + S.key, h);
      closeModal(); toast('관리자 PIN을 변경했습니다');
    } catch (err) { toast('변경 실패: ' + (err.code || err.message)); }
  });
});

act('seed', () => needAdmin(async () => {
  if (!confirm('구글 시트 데이터를 가져올까요? (선수 27명, 경기 17판)')) return;
  const { SEED_PLAYERS, SEED_MATCHES } = await import('../data/seed.js');
  const ids = {};
  toast('가져오는 중…');
  try {
    await S.store.bulk(async () => {
      for (const [i, r] of SEED_PLAYERS.entries()) {
        const [name, top, jg, mid, adc, sup, mainLane, soloTier, riotId, record, peak, most, pos, comment] = r;
        const id = (ids[name] = 'p' + String(i + 1).padStart(2, '0'));
        await S.store.put('players', id, { id, name, scores: { top, jg, mid, adc, sup }, mainLane, soloTier, riotId, mmrInit: 0, solo: { record, peak, most, pos, comment, asOf: '2026.11.03' }, order: i, deleted: false });
      }
      let prev = null, sid = '';
      for (const [i, r] of SEED_MATCHES.entries()) {
        const [dt, line, bs, rs, p, winner, bc, rc] = r, id = 'm' + String(i + 1).padStart(3, '0');
        const [blue, red] = line.split('|').map((t) => t.split(',').map((n) => ids[n]));
        const day = dt.slice(0, 10);
        if (!prev || prev.line !== line || new Date(dt) - new Date(prev.dt) > 8 * 3600e3) sid = id;
        prev = { line, dt, day };
        const ch = (s) => (s ? s.split(',') : ['', '', '', '', '']);
        await S.store.put('matches', id, { id, at: new Date(dt).getTime(), seq: i + 1, seriesId: sid, blue, red, winner, champs: { blue: ch(bc), red: ch(rc) }, bans: { blue: [], red: [] }, kda: {}, snap: { bs, rs, pBlue: p / 100 }, deleted: false });
      }
    });
    toast('가져오기 완료!');
  } catch (e) { toast('가져오기 실패: ' + (e.code || e.message)); }
}));

// 크리스마스 이벤트 공개 스위치(기간 12/1~12/26 동안만 보임). 오픈 버튼은 이벤트 화면 위쪽 띠에 있다(미리 본 뒤 열기)
function xevAdminHTML() {
  if (!xevOn()) return '';
  const on = xevOpen();
  return `<div class="panel"><div class="ph"><b>🎄 크리스마스 이벤트</b><span class="tag ${on ? 'good' : ''}">${on ? '공개 중' : '비공개'}</span><span class="grow"></span><a class="btn ${on ? 'ghost' : 'gold'} xs" href="#/xmas">${on ? '이벤트 화면' : '미리 보고 오픈하기'}</a></div><p class="hint">${on ? '모두에게 메뉴가 보이고 뽑기·아이템을 쓸 수 있어요. 비공개로 돌리기는 이벤트 화면 위쪽 띠에서.' : '메뉴에는 보이지만 누르면 다른 사람에게는 \'준비 중\'으로 보여요. 이벤트 화면 위쪽 띠의 \'이벤트 오픈\'을 누르면 열려요. ' + '확률은 \'확률 설정\' 탭에서 먼저 정해 두세요.'}</p></div>`;
}
