// 코인 화면(2026-12-10 시장 개편): #/coin 마켓 · #/ctrade 트레이딩 · #/cwallet 내 자산 · #/cflow 투자 현황 · #/crich 부자 순위
// 돈·거래 계산은 js/market.js(이 파일은 화면과 버튼만). 거래소처럼: 한국식 색(오름 빨강 · 내림 파랑) · 숫자는 고정폭 · 표는 눌러서 정렬
// 옛 주소(#/market·#/mshop·#/mauc·#/mbank·#/mstock)는 코인 화면으로 옮겨 준다
import { S, page, act, esc, refresh, toast, ic, isAdmin, needAdmin, fmtDT, xnow, gname } from './core.js';
import { MK, SEND, money, wealth, wal, W, stkOf, px, histOf, volOf, hDoc, stockDoc, coinName, stockIds, pDel, fairOf, invested, divPend, attDone, backOf, spend, trade, unlocked,
  housekeep, stockTick, income, laneK, median, cfg, mkOpen, live, dayNo, hrNo, H_MS, D_MS, loading, needData, G, gtxt, nameOf, me, cutAt } from './market.js';
import { ntList, ntSeen, ntItem, ntRead, NT_MARKET } from './mknote.js';

const CPAGES = ['coin', 'ctrade', 'cwallet', 'cflow', 'crich'];
const onCoin = () => CPAGES.includes(S.page);
const n0 = (v) => Math.round(+v || 0).toLocaleString();
const sgn = (v) => (v > 0 ? 'up' : v < 0 ? 'dn' : 'eq');
const arrow = (v) => (v > 0 ? '▲' : v < 0 ? '▼' : '');
const pct = (v, d = 2) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(d)}%`;
const sgnN = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${n0(Math.abs(v))}`;
const kh = (h) => `${String((h + 9) % 24).padStart(2, '0')}:00`;
const kd = (h) => { const t = new Date(h * H_MS + 9 * H_MS); return `${t.getUTCMonth() + 1}/${t.getUTCDate()}`; };
const tick = (id) => esc((S.store.data.players?.[id]?.name || '?').slice(0, 4));

// ---------- 공통: 데이터·뒤처리 ----------
let TMR = 0;
function arm() {
  if (TMR) return;
  TMR = setInterval(() => { if (!onCoin()) { clearInterval(TMR); TMR = 0; if (S.store.loaded('mkh')) S.store.unneed?.('mkh'); return; } if (document.hidden) return; housekeep(); stockTick(); refresh(); }, 30e3); // 코인 화면을 떠나면 차트 구독을 끊는다
}
const ready = () => !loading() && S.store.loaded('mkh');
const closedFor = () => !mkOpen() && !isAdmin();
const closedHTML = () => `<div class="panel empty cx-closed" data-k="c"><span class="cx-cl-ic">${ic('coin')}</span><small class="cx-k">NAEJEONPOT COIN EXCHANGE</small><h2>코인 시장 준비 중</h2><p class="mut">곧 열려요. 선수마다 하나씩 있는 코인을 사고팔 수 있어요.</p><div class="row" style="justify-content:center;gap:6px"><button class="btn gold xs" data-a="cxPeek">${ic('lock')}관리자 번호로 미리 보기</button></div></div>`;
act('cxPeek', () => needAdmin(() => { toast('관리자 미리 보기 · 다른 사람에겐 아직 준비 중이에요'); refresh(); }));
const adminBar = () => (mkOpen() ? '' : `<div class="cx-adm" data-k="adm">${ic('shield')}<span><b>아직 비공개</b> · 관리자만 보고 있어요</span><span class="grow"></span><button class="btn gold xs" data-a="mkOpen" data-v="1">코인 시장 열기</button></div>`);

// 코인별 지표(화면을 그릴 때 한 번 계산): 값·등락(1시간·24시간·7일)·24시간 고가/저가·거래량·유통량(모든 지갑 보유 합)·보유자 수·시가총액
let RC = null;
function rows() {
  const key = [S.store.data.mkt?.stock, S.store.data.mkh?.stock, S.store.data.wallet, S.st];
  if (RC && RC.key.every((v, i) => v === key[i])) return RC.v;
  const H = hrNo(), hold = {}, holders = {};
  for (const w of Object.values(W())) if (w && !w.deleted) for (const [id, s] of Object.entries(stkOf(w))) { hold[id] = (hold[id] || 0) + +s.q; holders[id] = (holders[id] || 0) + 1; }
  const sd = stockDoc() || {};
  const v = stockIds().filter((id) => sd.px?.[id] || !live()).map((id) => {
    const a = histOf(id), p = px(id), at = (n) => a[Math.max(0, a.length - 1 - n)] ?? p, d24 = a.slice(-25), vo = volOf(id);
    let v24 = 0, t24 = 0; for (const [k, q] of Object.entries(vo)) if (+k > H - 24) { v24 += +q || 0; t24 += (+q || 0) * (a[a.length - 1 - (H - +k)] ?? p); }
    return { id, p, a, c1: p / at(1) - 1, c24: p / at(24) - 1, c7: p / at(168) - 1, hi: Math.max(...d24), lo: Math.min(...d24), v24, t24, q: hold[id] || 0, hn: holders[id] || 0, cap: p * (hold[id] || 0), fair: fairOf(id), dl: +sd.dl?.[id]?.n || 0, dps: +sd.dps?.[id] || 0 };
  });
  RC = { key, v }; return v;
}
// NJP 코인 지수: 모든 코인 값을 시작가 1,000 기준으로 평균(시간마다)
function idxHist(rs) {
  const L = Math.max(1, ...rs.map((r) => r.a.length)), out = [];
  for (let t = Math.min(L, MK.HIST) - 1; t >= 0; t--) { let s = 0; for (const r of rs) s += (r.a[r.a.length - 1 - t] ?? MK.BASE) / MK.BASE; out.push(rs.length ? (s / rs.length) * 1000 : 1000); }
  return out;
}
function spark(a, w = 90, h = 26) {
  if (a.length < 2) return `<svg class="cx-sp" viewBox="0 0 ${w} ${h}"></svg>`;
  const mn = Math.min(...a), mx = Math.max(...a), r = mx - mn || 1, pts = a.map((v, i) => `${((i / (a.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - mn) / r) * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg class="cx-sp ${sgn(a[a.length - 1] - a[0])}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
}
const limTag = (r) => (r.c1 > MK.LIM + 0.005 ? '<em class="cx-tag up">급등</em>' : r.c1 < -MK.LIM - 0.005 ? '<em class="cx-tag dn">급락</em>' : r.c1 >= MK.LIM - 0.0005 ? '<em class="cx-tag up">상한</em>' : r.c1 <= -MK.LIM + 0.0005 ? '<em class="cx-tag dn">하한</em>' : '');
const dlTag = (r) => (r.p < MK.DL * 1.5 ? `<em class="cx-tag warn" title="${MK.DL} G 아래로 떨어지면 상장폐지(가진 코인이 사라짐)">상폐 위험</em>` : '');
const coinIc = (id) => `<i class="cx-ci" style="--h:${[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 360}">${tick(id).slice(0, 1)}</i>`;

// 총재산 24시간 변동: 지금 총재산 − 24시간 전 총재산. 24시간 전 = 현금(지갑 기록 증감·경기 수입·지급을 되돌림) + 그때 가진 코인 × 그때 값
// (옛 자산 옮기기·옛 경매 정산처럼 이미 현금에 들어 있던 돈을 옮긴 기록은 빼고, 지갑 기록은 최근 100개까지라 거래가 아주 많으면 대략값)
const NAMEQ = /^(.+?) ?코인 (\d+)(?:개|주)/;
function delta24(pid) {
  const w = wal(pid) || {}, cur = wealth(pid), t0 = xnow() - D_MS, at = +cfg().openAt || 0, byName = {};
  for (const s of S.st?.list || []) byName[s.name] = s.id;
  let dc = 0; const dq = {};
  for (const l of w.log || []) {
    if (+l.at < t0) continue;
    if (l.x || l.k === 'asell' || l.k === 'abuy') continue;
    dc += +l.v || 0;
    if (l.k === 'sbuy' || l.k === 'ssell' || l.k === 'sdel') { let id = l.id, q = +l.q; if (!id) { const m = NAMEQ.exec(l.n || ''); id = m && byName[m[1]]; q = m ? +m[2] : 0; } if (id && q) dq[id] = (dq[id] || 0) + (l.k === 'sbuy' ? q : -q); }
  }
  let inc = 0; for (const m of S.st?.matches || []) if (m.winner && m.at >= t0 && m.at >= at) for (const side of ['blue', 'red']) if ((m[side] || []).includes(pid)) inc += m.winner === side ? MK.WIN : MK.LOSS;
  const cash0 = cur.cash - dc - inc, held = stkOf(w), ids = new Set([...Object.keys(held), ...Object.keys(dq)]);
  let coin0 = 0; for (const id of ids) { const q0 = Math.max(0, (+held[id]?.q || 0) - (dq[id] || 0)), a = histOf(id); coin0 += q0 * (a[Math.max(0, a.length - 25)] ?? px(id)); }
  const then = cash0 + coin0, d = cur.total - then;
  return { d, r: then > 0 ? d / then : 0 };
}

// 계정 띠(모든 탭 위): 쓸 수 있는 돈 · 총재산(24시간) · 출석 · 지갑 잠금
function acctBar() {
  const pid = me();
  if (!pid) return `<div class="cx-acct out" data-k="acct">${ic('lock')}<span>로그인한 선수만 거래할 수 있어요 · 시세·순위는 누구나 볼 수 있어요</span></div>`;
  if (!ready()) return '<div class="cx-acct" data-k="acct"><span class="mut">지갑을 불러오는 중…</span></div>';
  const w = wealth(pid), d = delta24(pid), un = unlocked();
  return `<div class="cx-acct" data-k="acct"><span class="cx-me">${gname(pid)}</span>
    <span class="cx-av${w.avail < 0 ? ' neg' : ''}"><small>주문 가능</small>${G(w.avail)}</span>
    <span class="cx-av sub"><small>총재산</small>${G(w.total)}<em class="mono ${sgn(d.d)}">${sgnN(d.d)} (${pct(d.r)})</em></span>
    <span class="grow"></span>
    ${live() ? `<button class="btn ${attDone(pid) ? 'ghost' : 'gold'} xs" data-a="mkAtt" ${attDone(pid) ? 'disabled' : ''}>${ic('cal')}${attDone(pid) ? '출석 완료' : `출석 +${MK.ATT}${backOf(wal(pid)?.att).back ? ` · 복귀 +${backOf(wal(pid)?.att).back}` : ''}`}</button><button class="btn xs" data-a="mkSend">🎁 보내기</button>` : ''}
    <button class="btn xs ${un ? 'cx-un' : ''}" data-a="${un ? 'mkLock' : 'mkUnlock'}" title="${un ? '누르면 지갑을 잠가요' : '거래하려면 PIN으로 지갑을 열어요(10분)'}">${ic(un ? 'unlock' : 'lock')}<span class="cx-lt">${un ? '지갑 열림' : '지갑 잠김'}</span></button></div>`;
}
function tape(rs) {
  if (!rs.length) return '';
  const t = rs.map((r) => `<a href="#/ctrade/${r.id}"><b>${esc(coinName(r.id))}</b><i class="mono">${n0(r.p)}</i><em class="mono ${sgn(r.c24)}">${arrow(r.c24)}${pct(Math.abs(r.c24))}</em></a>`).join('');
  return `<div class="cx-tape" data-k="tape" aria-hidden="true"><div>${t}${t}</div></div>`;
}
const shell = (body, withTape = false) => {
  needData(); S.store.need('mkh'); arm();
  if (closedFor()) return closedHTML();
  return adminBar() + acctBar() + (withTape && ready() ? tape(rows()) : '') + body + '<div class="cx-fabpad" data-k="fp" aria-hidden="true"></div>';
};
const loadingHTML = (t = '시세를 불러오는 중…') => `<div class="panel empty" data-k="ld">${t}</div>`;
const after = (entering) => {
  if (closedFor()) return;
  const go = () => { if (!onCoin() || closedFor()) return; housekeep(); stockTick(); };
  if (entering && S.store.clockSoon) S.store.clockSoon(2000).then(go, go); else go();
  chartMount();
};

// ---------- 마켓(#/coin) ----------
const MS = { sort: 'cap', dir: -1, q: '' };
act('cxSort', (d) => { if (MS.sort === d.s) MS.dir *= -1; else { MS.sort = d.s; MS.dir = d.s === 'name' ? 1 : -1; } refresh(); });
document.addEventListener('input', (e) => { if (e.target.id === 'cx-mq') { MS.q = e.target.value; refresh(); } });
const SORTF = { name: (r) => coinName(r.id), p: (r) => r.p, c1: (r) => r.c1, c24: (r) => r.c24, c7: (r) => r.c7, v: (r) => r.t24, cap: (r) => r.cap, hn: (r) => r.hn };
function sorted(rs) {
  const f = SORTF[MS.sort] || SORTF.cap, q = MS.q.trim();
  return rs.filter((r) => !q || coinName(r.id).includes(q)).sort((a, b) => { const x = f(a), y = f(b); return (typeof x === 'string' ? x.localeCompare(y, 'ko') : x - y || b.p - a.p) * MS.dir; });
}
const th = (s, t, cls = '') => `<th class="${cls}"><button data-a="cxSort" data-s="${s}" class="${MS.sort === s ? 'on' : ''}">${t}${MS.sort === s ? (MS.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`;
page('coin', {
  keyed: true, title: '코인 · 마켓', after,
  render() {
    if (closedFor()) return shell('');
    if (!ready()) return shell(loadingHTML());
    const rs = rows(), ix = idxHist(rs), ixv = ix[ix.length - 1], at = (n) => ix[Math.max(0, ix.length - 1 - n)];
    const i1 = ixv / at(1) - 1, i24 = ixv / at(24) - 1, i7 = ixv / at(168) - 1, cap = rs.reduce((t, r) => t + r.cap, 0), tv = rs.reduce((t, r) => t + r.t24, 0);
    const up = rs.filter((r) => r.c24 > 0).length, dn = rs.filter((r) => r.c24 < 0).length, nextMin = 60 - new Date(xnow()).getMinutes();
    const top = (f, n = 3) => [...rs].sort(f).slice(0, n), mv = (r, v) => `<a href="#/ctrade/${r.id}">${coinIc(r.id)}<b>${esc(coinName(r.id))}</b><span class="mono">${n0(r.p)}</span><em class="mono ${sgn(r.c24)}">${v}</em></a>`;
    const list = sorted(rs), pid = me(), mine = pid ? stkOf(wal(pid)) : {};
    return shell(`<section class="cx-hero" data-k="hero">
        <div class="cx-ix"><small>NJP COIN INDEX · 코인 지수</small><b class="mono">${ixv.toFixed(2)}</b><span class="mono ${sgn(i24)}">${arrow(i24)} ${Math.abs(ixv - at(24)).toFixed(2)} (${pct(i24)}) <small>24시간</small></span></div>
        <div class="cx-ixc">${spark(ix.slice(-168), 320, 64)}</div>
        <div class="cx-kpi"><span><small>1시간</small><b class="mono ${sgn(i1)}">${pct(i1)}</b></span><span><small>7일</small><b class="mono ${sgn(i7)}">${pct(i7)}</b></span><span><small>시가총액</small><b class="mono">${n0(cap)}</b></span><span><small>24시간 거래대금</small><b class="mono">${n0(tv)}</b></span><span><small>상승 · 하락</small><b class="mono"><em class="up">${up}</em> · <em class="dn">${dn}</em></b></span><span><small>다음 시세</small><b class="mono">${nextMin}분 뒤</b></span></div>
      </section>
      <section class="cx-movers" data-k="mv">
        <div class="panel"><div class="ph"><b>🚀 24시간 상승</b></div>${top((a, b) => b.c24 - a.c24).map((r) => mv(r, pct(r.c24))).join('')}</div>
        <div class="panel"><div class="ph"><b>📉 24시간 하락</b></div>${top((a, b) => a.c24 - b.c24).map((r) => mv(r, pct(r.c24))).join('')}</div>
        <div class="panel"><div class="ph"><b>🔥 거래 많은 코인</b></div>${top((a, b) => b.t24 - a.t24).map((r) => mv(r, `${n0(r.v24)}개`)).join('')}</div>
        <div class="panel"><div class="ph"><b>👥 보유자 많은 코인</b></div>${top((a, b) => b.hn - a.hn || b.cap - a.cap).map((r) => mv(r, `${r.hn}명`)).join('')}</div>
      </section>
      <section class="panel cx-mkt" data-k="mkt"><div class="ph"><b>${ic('coin')}전체 코인</b><span class="tag">${rs.length}</span><span class="grow"></span><input class="inp cx-q" id="cx-mq" placeholder="코인 검색" value="${esc(MS.q)}" autocomplete="off" aria-label="코인 검색"></div>
        <div class="tw cx-tw"><table class="cx-tbl"><thead><tr><th class="l">#</th>${th('name', '코인', 'l')}${th('p', '현재가')}${th('c1', '1시간', 'hm')}${th('c24', '24시간')}${th('c7', '7일', 'hm')}<th class="hm">24시간 고가 / 저가</th>${th('v', '거래대금(24h)', 'hm')}${th('cap', '시가총액', 'hs')}${th('hn', '보유자', 'hs')}<th class="hs">7일 차트</th></tr></thead><tbody>
        ${list.map((r, i) => `<tr data-a="cxGo" data-id="${r.id}" class="${pDel(r.id) ? 'del' : ''}"><td class="l mut mono">${i + 1}</td><td class="l"><span class="cx-nm">${coinIc(r.id)}<b>${esc(coinName(r.id))}</b>${mine[r.id] ? `<small class="cx-own">${n0(mine[r.id].q)}개 보유</small>` : ''}${limTag(r)}${dlTag(r)}</span></td>
          <td class="mono ${sgn(r.c1)}"><b>${n0(r.p)}</b></td><td class="mono hm ${sgn(r.c1)}">${pct(r.c1)}</td><td class="mono ${sgn(r.c24)}"><span class="cx-chg ${sgn(r.c24)}">${pct(r.c24)}</span></td><td class="mono hm ${sgn(r.c7)}">${pct(r.c7)}</td>
          <td class="mono hm"><span class="up">${n0(r.hi)}</span> / <span class="dn">${n0(r.lo)}</span></td><td class="mono hm">${n0(r.t24)}</td><td class="mono hs">${n0(r.cap)}</td><td class="mono hs">${r.hn}</td><td class="hs">${spark(r.a.slice(-168), 96, 26)}</td></tr>`).join('') || '<tr><td colspan="11" class="mut">맞는 코인이 없어요</td></tr>'}
        </tbody></table></div>
        <p class="hint">시가총액 = 지금 값 × 모든 사람이 가진 개수 · 거래대금 = 그 시간 값 × 거래 개수(24시간 합) · 값은 매시 정각에 바뀌어요. 줄을 누르면 트레이딩 화면으로 가요.</p></section>
      <section class="panel cx-heat" data-k="heat"><div class="ph"><b>${ic('scores')}24시간 등락 지도</b><small class="mut">칸 크기 = 시가총액</small></div><div class="cx-hm">${[...rs].sort((a, b) => b.cap - a.cap).map((r) => { const t = Math.min(1, Math.abs(r.c24) / 0.15); return `<a href="#/ctrade/${r.id}" class="${sgn(r.c24)}" style="--t:${(0.15 + t * 0.85).toFixed(2)};--g:${Math.max(1, Math.round(Math.sqrt(r.cap / Math.max(1, cap / rs.length)) * 2))}"><b>${esc(nameOf(r.id))}</b><span class="mono">${pct(r.c24, 1)}</span></a>`; }).join('')}</div></section>
      ${rulesHTML()}`, true);
  },
});
act('cxGo', (d, el, e) => { if (e?.target?.closest('a,button')) return; location.hash = '#/ctrade/' + d.id; });
const rulesHTML = () => `<details class="panel cx-rules" data-k="rules"><summary>${ic('scroll')}<b>코인 규칙</b><small class="mut">처음이면 한 번 읽어 보세요</small></summary><ul>
  <li>선수마다 코인이 하나씩(<b>○○ 코인</b>) 있고 처음 값은 ${MK.BASE.toLocaleString()} G예요. 값은 <b>매시 정각</b>에 바뀌어요.</li>
  <li><b>경기 결과가 값에 들어가요</b>: 지난 정각 뒤 끝난 경기에서 이긴 판마다 <b>+${MK.G_WIN * 100}%</b>, 진 판마다 <b>−${MK.G_LOSS * 100}%</b>. 값은 최근 ${MK.FORM_N}판 승률로 정한 기준값 쪽으로 천천히 끌려요.</li>
  <li>한 시간 움직임은 보통 ±1% 안팎이고 최대 <b>±${MK.LIM * 100}%</b>(상한·하한). 아주 가끔 한 코인이 <b>급등·급락 ±12~15%</b>해요.</li>
  <li><b>배당</b>: 그 선수가 이길 때마다 1개당 그때 값의 ${(MK.DIV_R * 100).toFixed(2)}%가 쌓이고, 코인 화면을 열면 들어와요.</li>
  <li><b>상장폐지</b>: ${MK.DL} G 아래로 떨어지면 가진 코인이 <b>모두 사라지고</b> ${MK.BASE.toLocaleString()} G로 새로 시작해요.</li>
  <li>수수료 살 때 ${(MK.BUY_FEE * 100).toFixed(1)}% · 팔 때 ${(MK.SELL_FEE * 100).toFixed(1)}% · 같은 코인은 <b>한 시간에 한 번</b> · 산 금액 합 <b>${MK.STK_CAP.toLocaleString()} G</b>까지 · <b>내 코인은 살 수 없어요</b>(가진 건 팔 수 있음).</li>
  <li>돈은 경기 수입(승 ${MK.WIN} · 패 ${MK.LOSS}) · 출석(${MK.ATT}, ${MK.STREAK}일 연속마다 +${MK.STREAK_BONUS}) · 배당으로 생기고, 친구에게 보낼 수 있어요(수수료 ${SEND.FEE * 100}% · 하루 ${SEND.DAY.toLocaleString()} G). 라인 지원 창에서 돈을 내면 추첨 확률이 올라가요.</li></ul></details>`;

// ---------- 차트(트레이딩) ----------
// 1시간 값 기록(mkh/stock.hist, 최근 720시간)으로 봉을 만든다: 4시간·1일 봉은 한국 시간 경계에 맞춤 · 시가 = 앞 봉 종가
// 캔들/선 · 이동평균 5·20 · 거래량 · 십자선(시·고·저·종) · 확대(휠·두 손가락)·이동(끌기) · 두 번 눌러 처음으로 · 보이는 구간 최고가·최저가 표시
const CH = { type: 'candle', tf: 1, rng: 24, ma: true, vol: true, n: 0, off: 0, w: 720, hover: -1 };
const TF = [[1, '1시간'], [4, '4시간'], [24, '1일']], RNG = [[24, '1일'], [168, '7일'], [720, '30일']];
function candles(id, g) {
  const a = histOf(id), n = a.length, H = +(hDoc() || stockDoc())?.h || hrNo(), v = volOf(id), out = [];
  if (!n) return out;
  const hrOf = (k) => H - (n - 1 - k), bk = (h) => Math.floor((h + 9) / g);
  let cur = null;
  for (let k = 0; k < n; k++) {
    const h = hrOf(k), b = bk(h), c = a[k], q = +v[h] || 0;
    if (!cur || cur.b !== b) { if (cur) out.push(cur); const o = k > 0 ? a[k - 1] : c; cur = { b, t: h, o, h: Math.max(o, c), l: Math.min(o, c), c, v: q }; }
    else { cur.h = Math.max(cur.h, c); cur.l = Math.min(cur.l, c); cur.c = c; cur.v += q; }
  }
  if (cur) out.push(cur);
  return out;
}
const maOf = (cs, n) => cs.map((_, i) => (i + 1 < n ? null : cs.slice(i + 1 - n, i + 1).reduce((t, c) => t + c.c, 0) / n));
function view(id) {
  const all = candles(id, CH.tf), def = Math.max(2, Math.ceil(CH.rng / CH.tf));
  const n = Math.max(2, Math.min(all.length, CH.n || def)), off = Math.max(0, Math.min(all.length - n, CH.off));
  const end = all.length - off, start = Math.max(0, end - n);
  return { all, cs: all.slice(start, end), start, m5: maOf(all, 5).slice(start, end), m20: maOf(all, 20).slice(start, end), n: end - start, def };
}
const PAD = { t: 16, r: 64, b: 22 };
function geo(vw) {
  const W2 = Math.max(300, CH.w), PH = W2 < 520 ? 210 : 260, VH = CH.vol ? (W2 < 520 ? 44 : 60) : 0, H2 = PAD.t + PH + (VH ? VH + 12 : 0) + PAD.b, CW = W2 - PAD.r;
  const vals = vw.cs.flatMap((c) => (CH.type === 'line' ? [c.c] : [c.h, c.l])).concat(CH.ma ? [...vw.m5, ...vw.m20].filter((x) => x != null) : []);
  let mn = Math.min(...vals), mx = Math.max(...vals); const pad = (mx - mn) * 0.1 || mx * 0.02 || 1; mn -= pad; mx += pad;
  const step = CW / vw.n;
  return { W2, PH, VH, H2, CW, mn, mx, step, y: (v) => PAD.t + (1 - (v - mn) / (mx - mn)) * PH, x: (i) => i * step + step / 2, VT: PAD.t + PH + 12 };
}
const tLabel = (t) => (CH.tf >= 24 ? kd(t) : CH.tf === 4 || CH.rng > 24 ? `${kd(t)} ${kh(t).slice(0, 2)}시` : kh(t));
function chartSVG(id) {
  const vw = view(id);
  if (vw.n < 2 || vw.cs.length < 2) return '<div class="cx-empty mut sm">한 시간 뒤부터 차트가 그려져요</div>';
  const g = geo(vw), { cs } = vw, bw = Math.max(1.2, Math.min(18, g.step * 0.64));
  const grid = [0, 0.25, 0.5, 0.75, 1].map((t) => { const yy = PAD.t + t * g.PH, v = g.mx - (g.mx - g.mn) * t; return `<line x1="0" x2="${g.CW}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/><text x="${g.W2 - 6}" y="${(yy + 4).toFixed(1)}" text-anchor="end">${n0(v)}</text>`; }).join('');
  const every = Math.max(1, Math.ceil(cs.length / Math.max(3, Math.floor(g.CW / 110))));
  const xl = cs.map((c, i) => ((cs.length - 1 - i) % every === 0 ? `<line class="vx" x1="${g.x(i).toFixed(1)}" x2="${g.x(i).toFixed(1)}" y1="${PAD.t}" y2="${g.H2 - PAD.b}"/><text x="${g.x(i).toFixed(1)}" y="${g.H2 - 6}" text-anchor="middle">${tLabel(c.t)}</text>` : '')).join('');
  const vmx = Math.max(1, ...cs.map((c) => c.v));
  const vols = g.VH ? cs.map((c, i) => `<rect class="v ${c.c >= c.o ? 'u' : 'd'}" x="${(g.x(i) - bw / 2).toFixed(1)}" y="${(g.VT + g.VH - (c.v / vmx) * g.VH).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(c.v ? 1.2 : 0, (c.v / vmx) * g.VH).toFixed(1)}"/>`).join('') : '';
  const body = CH.type === 'line'
    ? (() => { const pts = cs.map((c, i) => `${g.x(i).toFixed(1)},${g.y(c.c).toFixed(1)}`); const k = cs[cs.length - 1].c >= cs[0].o ? 'u' : 'd'; return `<path class="area ${k}" d="M${pts[0]} L${pts.join(' L')} L${g.x(cs.length - 1).toFixed(1)},${(PAD.t + g.PH).toFixed(1)} L${g.x(0).toFixed(1)},${(PAD.t + g.PH).toFixed(1)} Z"/><polyline class="ln ${k}" points="${pts.join(' ')}"/>`; })()
    : cs.map((c, i) => { const k = c.c > c.o ? 'u' : c.c < c.o ? 'd' : 'e', yo = g.y(c.o), yc = g.y(c.c), top = Math.min(yo, yc), hh = Math.max(1.2, Math.abs(yo - yc)), xx = g.x(i); return `<g class="${k}"><line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${g.y(c.h).toFixed(1)}" y2="${g.y(c.l).toFixed(1)}"/><rect x="${(xx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}"/></g>`; }).join('');
  const path = (m) => { let d = ''; m.forEach((v, i) => { if (v != null) d += `${d ? 'L' : 'M'}${g.x(i).toFixed(1)},${g.y(v).toFixed(1)}`; }); return d; };
  const last = cs[cs.length - 1], live0 = vw.start + cs.length === vw.all.length, ly = g.y(last.c), lk = last.c >= (cs[cs.length - 2]?.c ?? last.o) ? 'u' : 'd';
  const hiI = cs.reduce((b, c, i) => (c.h > cs[b].h ? i : b), 0), loI = cs.reduce((b, c, i) => (c.l < cs[b].l ? i : b), 0);
  const mark = (i, v, upM) => { const xx = g.x(i), anc = xx > g.CW * 0.8 ? 'end' : xx < g.CW * 0.2 ? 'start' : 'middle'; return `<text class="hl ${upM ? 'u' : 'd'}" x="${xx.toFixed(1)}" y="${(upM ? g.y(v) - 6 : g.y(v) + 13).toFixed(1)}" text-anchor="${anc}">${upM ? '최고' : '최저'} ${n0(v)}</text>`; };
  return `<svg class="cx-svg" width="${g.W2}" height="${g.H2}" viewBox="0 0 ${g.W2} ${g.H2}" role="img" aria-label="${esc(coinName(id))} 차트">
    <g class="gr">${grid}${xl}${g.VH ? `<line x1="0" x2="${g.CW}" y1="${g.VT - 6}" y2="${g.VT - 6}"/><text x="4" y="${g.VT + 6}">거래량</text>` : ''}</g>
    <g class="vo">${vols}</g><g class="cd">${body}</g>
    ${CH.ma ? `<path class="ma m5" d="${path(vw.m5)}"/><path class="ma m20" d="${path(vw.m20)}"/>` : ''}
    ${mark(hiI, CH.type === 'line' ? Math.max(...cs.map((c) => c.c)) : cs[hiI].h, true)}${mark(loI, CH.type === 'line' ? Math.min(...cs.map((c) => c.c)) : cs[loI].l, false)}
    ${live0 ? `<line class="lp ${lk}" x1="0" x2="${g.CW}" y1="${ly.toFixed(1)}" y2="${ly.toFixed(1)}"/><rect class="lpt ${lk}" x="${g.CW + 2}" y="${(ly - 9).toFixed(1)}" width="${PAD.r - 4}" height="18" rx="3"/><text class="lpv" x="${g.W2 - 6}" y="${(ly + 4).toFixed(1)}" text-anchor="end">${n0(last.c)}</text>` : ''}
    <g class="xh"></g><rect class="hit" x="0" y="0" width="${g.CW}" height="${g.H2 - PAD.b}" fill="transparent"/></svg>`;
}
// 십자선·OHLC 글자(차트를 다시 그리지 않고 겹친 부분만)
function ohlcTxt(c, prev) {
  if (!c) return '';
  const ch = prev ? c.c / prev.c - 1 : c.c / c.o - 1;
  return `<span class="t">${CH.tf >= 24 ? kd(c.t) : `${kd(c.t)} ${kh(c.t)}`}</span><span>시 <b class="mono">${n0(c.o)}</b></span><span>고 <b class="mono up">${n0(c.h)}</b></span><span>저 <b class="mono dn">${n0(c.l)}</b></span><span>종 <b class="mono ${sgn(ch)}">${n0(c.c)}</b></span><span class="mono ${sgn(ch)}">${pct(ch)}</span><span>거래량 <b class="mono">${n0(c.v)}</b></span>`;
}
function hover(box, i) {
  const id = box.dataset.id, vw = view(id), svg = box.querySelector('svg'), g = vw.n >= 2 && geo(vw), xh = svg?.querySelector('.xh'), ro = box.parentElement.querySelector('.cx-ohlc');
  if (!g || !xh) return;
  if (i < 0 || i >= vw.cs.length) { xh.innerHTML = ''; if (ro) ro.innerHTML = ohlcTxt(vw.cs[vw.cs.length - 1], vw.cs[vw.cs.length - 2]); return; }
  const c = vw.cs[i], xx = g.x(i), yy = g.y(c.c);
  xh.innerHTML = `<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${PAD.t}" y2="${g.H2 - PAD.b}"/><line x1="0" x2="${g.CW}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/><rect x="${g.CW + 2}" y="${(yy - 9).toFixed(1)}" width="${PAD.r - 4}" height="18" rx="3"/><text x="${g.W2 - 6}" y="${(yy + 4).toFixed(1)}" text-anchor="end">${n0(c.c)}</text><circle cx="${xx.toFixed(1)}" cy="${yy.toFixed(1)}" r="3.2"/>`;
  if (ro) ro.innerHTML = ohlcTxt(c, vw.cs[i - 1] || vw.all[vw.start + i - 1]);
}
const redraw = () => { const box = document.querySelector('.cx-chart[data-id]'); if (!box) return; box.innerHTML = chartSVG(box.dataset.id); hover(box, -1); const z = document.querySelector('.cx-zoom'); if (z) z.textContent = zoomTxt(box.dataset.id); };
const zoomTxt = (id) => { const vw = view(id); return vw.n === vw.def && !CH.off ? '' : `${vw.n}봉${CH.off ? ` · ${CH.off}봉 전` : ''}`; };
// 크기에 맞춰 다시 그리기(글자가 늘어나지 않게 실제 너비로 그림)
let RO = null;
function chartMount() {
  const box = document.querySelector('.cx-chart[data-id]'); if (!box) return;
  const w = Math.floor(box.clientWidth); if (w > 0 && Math.abs(w - CH.w) > 2) { CH.w = w; redraw(); }
  if (!RO && window.ResizeObserver) RO = new ResizeObserver(() => { const b = document.querySelector('.cx-chart[data-id]'); if (!b) return; const w2 = Math.floor(b.clientWidth); if (w2 > 0 && Math.abs(w2 - CH.w) > 2) { CH.w = w2; redraw(); } });
  if (RO && box.dataset.ro !== '1') { box.dataset.ro = '1'; RO.disconnect(); RO.observe(box); }
}
const idxAt = (box, cx) => { const vw = view(box.dataset.id), g = vw.n >= 2 && geo(vw); if (!g) return -1; const r = box.getBoundingClientRect(), x = cx - r.left; return x > g.CW ? -1 : Math.max(0, Math.min(vw.cs.length - 1, Math.floor(x / g.step))); };
const PT = new Map(); let DRAG = null, PINCH = null;
document.addEventListener('pointermove', (e) => {
  const box = e.target.closest?.('.cx-chart[data-id]'); if (!box) return;
  if (PT.has(e.pointerId)) PT.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (PINCH && PT.size >= 2) { const [a, b] = [...PT.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (d > 10) { const vw = view(box.dataset.id); CH.n = Math.max(8, Math.min(vw.all.length, Math.round(PINCH.n * (PINCH.d / d)))); redraw(); } return; }
  if (DRAG && DRAG.id === e.pointerId) { const vw = view(box.dataset.id), g = geo(vw), dx = e.clientX - DRAG.x, moved = Math.round(dx / g.step); if (moved !== 0) { CH.off = Math.max(0, Math.min(vw.all.length - vw.n, DRAG.off + moved)); DRAG.moved = true; redraw(); } return; }
  hover(box, idxAt(box, e.clientX));
});
document.addEventListener('pointerdown', (e) => {
  const box = e.target.closest?.('.cx-chart[data-id]'); if (!box) return;
  PT.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (PT.size === 2) { const [a, b] = [...PT.values()]; PINCH = { d: Math.hypot(a.x - b.x, a.y - b.y), n: view(box.dataset.id).n }; DRAG = null; return; }
  DRAG = { id: e.pointerId, x: e.clientX, off: CH.off, moved: false };
});
const ptEnd = (e) => { PT.delete(e.pointerId); if (PT.size < 2) PINCH = null; if (DRAG && DRAG.id === e.pointerId) DRAG = null; };
document.addEventListener('pointerup', ptEnd); document.addEventListener('pointercancel', ptEnd);
document.addEventListener('pointerleave', (e) => { const box = e.target.closest?.('.cx-chart[data-id]'); if (box && e.target === box) hover(box, -1); }, true);
document.addEventListener('wheel', (e) => {
  const box = e.target.closest?.('.cx-chart[data-id]'); if (!box) return;
  e.preventDefault();
  const vw = view(box.dataset.id); CH.n = Math.max(8, Math.min(vw.all.length, Math.round(vw.n * (e.deltaY > 0 ? 1.18 : 1 / 1.18)))); redraw();
}, { passive: false });
document.addEventListener('dblclick', (e) => { if (e.target.closest?.('.cx-chart[data-id]')) { CH.n = 0; CH.off = 0; redraw(); } });
act('cxCh', (d) => {
  if (d.k === 'type') CH.type = d.v; else if (d.k === 'tf') { CH.tf = +d.v; CH.n = 0; CH.off = 0; if (CH.tf === 24 && CH.rng < 168) CH.rng = 720; if (CH.tf === 4 && CH.rng < 72) CH.rng = 168; }
  else if (d.k === 'rng') { CH.rng = +d.v; CH.n = 0; CH.off = 0; if (CH.rng <= 24 && CH.tf > 1) CH.tf = 1; }
  else if (d.k === 'ma') CH.ma = !CH.ma; else if (d.k === 'vol') CH.vol = !CH.vol; else if (d.k === 'reset') { CH.n = 0; CH.off = 0; }
  refresh();
});
const seg = (k, list, cur) => `<div class="cx-seg">${list.map(([v, t]) => `<button class="${String(cur) === String(v) ? 'on' : ''}" data-a="cxCh" data-k="${k}" data-v="${v}">${t}</button>`).join('')}</div>`;

// ---------- 트레이딩(#/ctrade/코인) ----------
const TR = { side: 'buy', q: '', tab: 'tr', ls: '' };
act('cxSide', (d) => { TR.side = d.s === 'sell' ? 'sell' : 'buy'; refresh(); });
act('cxTab', (d) => { TR.tab = d.t; refresh(); });
document.addEventListener('input', (e) => { if (e.target.id === 'cx-q') { TR.q = e.target.value; ordPrev(); } else if (e.target.id === 'cx-ls') { TR.ls = e.target.value; refresh(); } });
const selId = () => { const ids = rows().map((r) => r.id), a = S.arg[0]; return ids.includes(a) ? a : TR.last && ids.includes(TR.last) ? TR.last : ids[0] || ''; };
function maxQ(pid, id) {
  const w = wal(pid) || {}, p = px(id), have = +stkOf(w)[id]?.q || 0;
  const buy = Math.max(0, Math.min(Math.floor(money(pid).avail / (p * (1 + MK.BUY_FEE))), Math.floor((MK.STK_CAP - invested(w)) / p)));
  return TR.side === 'sell' ? have : id === pid ? 0 : buy;
}
act('cxQ', (d) => {
  const pid = me(), id = selId(), inp = document.getElementById('cx-q'); if (!pid || !inp || !id) return;
  const mx = maxQ(pid, id), cur = Math.max(0, Math.floor(+inp.value || 0));
  inp.value = String(d.v === 'max' ? mx : /^p\d+$/.test(d.v) ? Math.floor((mx * +d.v.slice(1)) / 100) : cur + +d.v);
  TR.q = inp.value; ordPrev();
});
function ordPrev() {
  const el = document.querySelector('.cx-opv'), inp = document.getElementById('cx-q'), pid = me(), id = selId(); if (!el || !inp || !pid || !id) return;
  const q = Math.max(0, Math.floor(+inp.value || 0)), p = px(id), amt = q * p, buy = TR.side === 'buy', f = Math.ceil(amt * (buy ? MK.BUY_FEE : MK.SELL_FEE)), av = money(pid).avail, have = +stkOf(wal(pid))[id]?.q || 0;
  const tot = buy ? amt + f : amt - f, after = buy ? av - tot : av + tot, bad = buy ? tot > av || q > maxQ(pid, id) : q > have;
  el.classList.toggle('bad', bad && q > 0);
  el.innerHTML = `<span><small>주문 금액</small><b class="mono">${n0(amt)}</b></span><span><small>수수료 ${((buy ? MK.BUY_FEE : MK.SELL_FEE) * 100).toFixed(1)}%</small><b class="mono">${n0(f)}</b></span><span class="t"><small>${buy ? '총 내는 돈' : '총 받는 돈'}</small><b class="mono">${n0(tot)}</b></span><span><small>거래 뒤 현금</small><b class="mono ${after < 0 ? 'dn' : ''}">${n0(after)}</b></span><span><small>거래 뒤 보유</small><b class="mono">${n0(buy ? have + q : have - q)}개</b></span>`;
}
act('cxTrade', (d) => spend(async (pid) => {
  const id = d.id, q = Math.floor(+document.getElementById('cx-q')?.value || 0);
  const ok = await trade(pid, id, d.t === 'buy', q);
  if (ok) { TR.q = ''; const inp = document.getElementById('cx-q'); if (inp) inp.value = ''; }
}));
function coinList(rs, id) {
  const q = TR.ls.trim(), pid = me(), mine = pid ? stkOf(wal(pid)) : {};
  return `<section class="panel cx-ls" data-k="ls"><div class="ph"><b>코인</b><span class="tag">${rs.length}</span></div><input class="inp cx-q" id="cx-ls" placeholder="검색" value="${esc(TR.ls)}" autocomplete="off" aria-label="코인 검색">
    <div class="cx-lsh"><span>코인</span><span>현재가</span><span>24시간</span></div>
    <div class="cx-lsl">${rs.filter((r) => !q || coinName(r.id).includes(q)).sort((a, b) => b.cap - a.cap || b.p - a.p).map((r) => `<a href="#/ctrade/${r.id}" class="${r.id === id ? 'on' : ''}"><span class="cx-nm">${coinIc(r.id)}<b>${esc(nameOf(r.id))}</b>${mine[r.id] ? '<i class="cx-dot" title="보유 중"></i>' : ''}</span><span class="mono ${sgn(r.c1)}">${n0(r.p)}</span><span class="mono ${sgn(r.c24)}">${pct(r.c24)}</span></a>`).join('')}</div></section>`;
}
function infoHTML(r) {
  const s = S.st?.P?.[r.id], res = (s?.results || []).slice(-10), wr = res.length ? res.filter(Boolean).length / res.length : 0, gap = r.p / r.fair - 1;
  const top = Object.entries(W()).map(([pid, w]) => [pid, +stkOf(w)[r.id]?.q || 0]).filter(([, q]) => q > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return `<div class="cx-info"><ul class="cx-kv">
    <li><span>기준값(최근 ${MK.FORM_N}판 승률)</span><b class="mono">${n0(r.fair)}</b><em class="mono ${sgn(-gap)}">${Math.abs(gap) < 0.03 ? '적정' : gap > 0 ? `고평가 ${pct(gap, 1)}` : `저평가 ${pct(gap, 1)}`}</em></li>
    <li><span>최근 10판</span><b class="cx-form">${res.map((x) => `<i class="${x ? 'w' : 'l'}">${x ? '승' : '패'}</i>`).join('') || '<small class="mut">기록 없음</small>'}</b><em class="mono">${res.length ? `${Math.round(wr * 100)}%` : ''}</em></li>
    <li><span>1개당 누적 배당</span><b class="mono">${(+r.dps).toFixed(2)}</b><em class="mut">이길 때마다 ${(MK.DIV_R * 100).toFixed(2)}%</em></li>
    <li><span>유통량 · 보유자</span><b class="mono">${n0(r.q)}개</b><em class="mono">${r.hn}명</em></li>
    <li><span>상장폐지</span><b class="mono">${r.dl}번</b><em class="mut">${MK.DL} G 아래로 떨어지면</em></li></ul>
    <div class="cx-top"><small>많이 가진 사람</small>${top.length ? top.map(([pid, q], i) => `<span><i>${i + 1}</i>${gname(pid)}<b class="mono">${n0(q)}개</b><em class="mono">${r.q ? Math.round((q / r.q) * 100) : 0}%</em></span>`).join('') : '<p class="mut sm">아직 가진 사람이 없어요</p>'}</div></div>`;
}
function tradesHTML(id) {
  const all = (hDoc() || stockDoc() || {}).tr || [], list = TR.tab === 'all' ? all : all.filter((t) => t.id === id);
  if (TR.tab === 'mine') {
    const pid = me(), ls = pid ? (wal(pid)?.log || []).filter((l) => (l.k === 'sbuy' || l.k === 'ssell' || l.k === 'div' || l.k === 'sdl' || l.k === 'sdel') && (l.id ? l.id === id : (l.n || '').startsWith(nameOf(id)))) : [];
    return ls.length ? `<div class="cx-trl mine"><div class="h"><span>시각</span><span>종류</span><span>수량</span><span>가격</span><span>금액</span></div>${ls.slice(0, 30).map((l) => `<div class="${l.k === 'sbuy' ? 'up' : l.k === 'ssell' ? 'dn' : ''}"><span class="mono">${fmtDT(l.at)}</span><span>${{ sbuy: '매수', ssell: '매도', div: '배당', sdl: '상장폐지', sdel: '정리' }[l.k]}</span><span class="mono">${l.q ? n0(l.q) : '—'}</span><span class="mono">${l.p ? n0(l.p) : '—'}</span><span class="mono">${sgnN(+l.v || 0)}</span></div>`).join('')}</div>` : `<p class="mut sm">${pid ? '이 코인 거래 기록이 없어요' : '로그인하면 보여요'}</p>`;
  }
  return list.length ? `<div class="cx-trl"><div class="h"><span>시각</span><span>코인</span><span>가격</span><span>수량</span><span>거래한 사람</span></div>${list.slice(0, 30).map((t) => `<div class="${t.t === 'b' ? 'up' : 'dn'}"><span class="mono">${fmtDT(t.at).slice(-5)}</span><span>${esc(nameOf(t.id))}</span><span class="mono">${n0(t.p)}</span><span class="mono">${t.t === 'b' ? '+' : '−'}${n0(t.q)}</span><span>${esc(nameOf(t.by))}</span></div>`).join('')}</div>` : '<p class="mut sm">아직 체결이 없어요</p>';
}
page('ctrade', {
  keyed: true, title: '코인 · 트레이딩', after: (en) => { after(en); ordPrev(); },
  render() {
    if (closedFor()) return shell('');
    if (!ready()) return shell(loadingHTML());
    const rs = rows(), id = selId(), r = rs.find((x) => x.id === id);
    if (!r) return shell('<div class="panel empty" data-k="none">아직 코인이 없어요</div>');
    TR.last = id;
    const pid = me(), w = pid ? wal(pid) || {} : {}, pos = pid && stkOf(w)[id], H = hrNo(), lock = pid && +w.sth?.[id] === H, nextMin = 60 - new Date(xnow()).getMinutes(), vw = view(id);
    const buy = TR.side === 'buy', mineCoin = id === pid, prev = r.a.length > 1 ? r.a[r.a.length - 2] : r.p;
    const dis = !live() ? 'disabled title="코인 시장이 열린 뒤에"' : lock ? 'disabled title="이번 시간에 이미 거래했어요"' : '';
    return shell(`<section class="cx-th" data-k="th">
        <div class="cx-thn">${coinIc(id)}<div><b>${esc(coinName(id))}</b><small>NJP / G · ${esc(id.slice(0, 6).toUpperCase())}</small></div>${limTag(r)}${dlTag(r)}</div>
        <div class="cx-thp ${sgn(r.c1)}"><b class="mono">${n0(r.p)}</b><span class="mono">${arrow(r.c1)} ${n0(Math.abs(r.p - prev))} (${pct(r.c1)})</span></div>
        <div class="cx-ths"><span><small>24시간 변동</small><b class="mono ${sgn(r.c24)}">${pct(r.c24)}</b></span><span><small>24시간 고가</small><b class="mono up">${n0(r.hi)}</b></span><span><small>24시간 저가</small><b class="mono dn">${n0(r.lo)}</b></span><span><small>24시간 거래량</small><b class="mono">${n0(r.v24)}</b></span><span><small>시가총액</small><b class="mono">${n0(r.cap)}</b></span><span><small>7일</small><b class="mono ${sgn(r.c7)}">${pct(r.c7)}</b></span></div>
      </section>
      <div class="cx-tg">
        ${coinList(rs, id)}
        <section class="panel cx-cp" data-k="cp-${id}-${CH.type}-${CH.tf}-${CH.rng}-${CH.ma}-${CH.vol}">
          <div class="cx-tool">${seg('type', [['candle', '캔들'], ['line', '라인']], CH.type)}${seg('tf', TF, CH.tf)}${seg('rng', RNG, CH.rng)}
            <div class="cx-seg"><button class="${CH.ma ? 'on' : ''}" data-a="cxCh" data-k="ma"><i class="m5"></i>MA5 <i class="m20"></i>MA20</button><button class="${CH.vol ? 'on' : ''}" data-a="cxCh" data-k="vol">거래량</button></div>
            <span class="grow"></span><span class="cx-zoom mut sm">${zoomTxt(id)}</span><button class="btn ghost xs" data-a="cxCh" data-k="reset" title="확대·이동 처음으로">${ic('replay')}</button></div>
          <div class="cx-ohlc">${ohlcTxt(vw.cs[vw.cs.length - 1], vw.cs[vw.cs.length - 2])}</div>
          <div class="cx-chart" data-id="${id}">${chartSVG(id)}</div>
          <p class="hint">PC: 휠로 확대·축소, 끌어서 이동 · 휴대폰: 두 손가락으로 확대, 옆으로 끌어서 이동 · 두 번 누르면 처음으로 · 십자선에 시가·고가·저가·종가</p>
        </section>
        <section class="panel cx-ord" data-k="ord">${pid ? `<div class="cx-oseg"><button class="${buy ? 'on b' : ''}" data-a="cxSide" data-s="buy">매수</button><button class="${!buy ? 'on s' : ''}" data-a="cxSide" data-s="sell">매도</button></div>
          <div class="cx-orow"><span>주문 방식</span><b>시장가 <small class="mut">지금 값</small></b></div>
          <div class="cx-orow"><span>가격</span><b class="mono">${n0(r.p)} G</b></div>
          <div class="cx-orow"><span>${buy ? '주문 가능' : '팔 수 있는 수량'}</span><b class="mono">${buy ? gtxt(money(pid).avail) : `${n0(pos?.q || 0)}개`}</b></div>
          <label class="cx-oq"><span>수량</span><input class="inp mono" id="cx-q" type="number" min="1" step="1" value="${esc(TR.q)}" placeholder="0" inputmode="numeric" aria-label="수량"><em>개</em></label>
          <div class="cx-oqb">${[[1, '+1'], [10, '+10'], ['p25', '25%'], ['p50', '50%'], ['max', '최대']].map(([v, t]) => `<button class="btn ghost xs" data-a="cxQ" data-v="${v}">${t}</button>`).join('')}</div>
          <div class="cx-opv"></div>
          <button class="btn block cx-go ${buy ? 'b' : 's'}" data-a="cxTrade" data-t="${TR.side}" data-id="${id}" ${buy && mineCoin ? 'disabled title="내 코인은 살 수 없어요"' : dis}>${buy ? '매수' : '매도'} · ${esc(nameOf(id))}</button>
          <p class="hint">${buy && mineCoin ? `${ic('lock')} 내 코인은 살 수 없어요(내 경기 결과로 값이 움직여서). 가진 건 팔 수 있어요` : lock ? `${ic('clock')} 이 코인은 이번 시간에 거래했어요 · ${nextMin}분 뒤 다시` : `수수료 매수 ${(MK.BUY_FEE * 100).toFixed(1)}% · 매도 ${(MK.SELL_FEE * 100).toFixed(1)}% · 코인마다 한 시간에 한 번 · 산 금액 합 ${n0(invested(w))} / ${MK.STK_CAP.toLocaleString()} G`}</p>
          ${pos ? `<div class="cx-pos"><span><small>보유</small><b class="mono">${n0(pos.q)}개</b></span><span><small>평균 단가</small><b class="mono">${n0(pos.c / pos.q)}</b></span><span><small>평가 손익</small><b class="mono ${sgn(pos.q * r.p - pos.c)}">${sgnN(pos.q * r.p - pos.c)}</b><em class="mono ${sgn(pos.q * r.p - pos.c)}">${pct((pos.q * r.p - pos.c) / (pos.c || 1))}</em></span></div>` : ''}`
          : `<p class="mut sm">${ic('lock')} 로그인한 선수만 거래할 수 있어요</p>`}</section>
        <section class="panel cx-bt" data-k="bt"><div class="cx-tabs">${[['tr', '이 코인 체결'], ['all', '전체 체결'], ['mine', '내 거래']].map(([t, n]) => `<button class="${TR.tab === t ? 'on' : ''}" data-a="cxTab" data-t="${t}">${n}</button>`).join('')}</div>${tradesHTML(id)}</section>
        <section class="panel cx-in" data-k="in"><div class="ph"><b>${ic('user')}코인 정보</b><a class="btn ghost xs" href="#/players/${id}">선수 카드</a></div>${infoHTML(r)}</section>
      </div>`, true);
  },
});

// ---------- 내 자산(#/cwallet) ----------
const LOG_N = { att: '출석', back: '복귀 보상', div: '코인 배당', sbuy: '코인 매수', ssell: '코인 매도', sdl: '상장폐지', sdel: '코인 정리(선수 삭제)', send: 'G 보냄', rcv: 'G 받음', sendback: 'G 돌려받음',
  lbet: '라인 지원에 냄', lback: '라인 지원 돌려받음', lspent: '라인 지원에 쓰임', lpay: '라인 추첨 보상', adm: '관리자 조정', xconv: '크리스마스 아이템 환전', cvbank: '은행 → 현금(코인 개편)', cvfd: '정기예금 → 현금(코인 개편)', cvit: '아이템 → 현금(코인 개편)',
  buy: '상점 구매', use: '아이템 사용', refund: '아이템 돌려받음', bank: '은행 맡김', bankout: '은행 찾음', fd: '정기예금 가입', fdout: '정기예금 만기', fdcut: '정기예금 해지', asell: '경매 판매', abuy: '경매 낙찰', lbx: '상승권 뽑기', shsell: '가챠 조각 팖', shbuy: '가챠 조각 삼', lconv: '가산권 환불' };
const LOG_F = [['all', '전체'], ['coin', '코인', ['sbuy', 'ssell', 'div', 'sdl', 'sdel']], ['att', '출석', ['att', 'back']], ['send', '보내기', ['send', 'rcv', 'sendback']], ['lane', '라인 지원', ['lbet', 'lback', 'lspent', 'lpay']], ['etc', '그 밖']];
const WL = { f: 'all' };
act('cxLogF', (d) => { WL.f = d.f; refresh(); });
const palette = (i) => `hsl(${(i * 47 + 200) % 360} 70% 60%)`;
page('cwallet', {
  keyed: true, title: '코인 · 내 자산', after: (en) => { after(en); const un = me() ? ntList().filter((n) => +n.at > ntSeen()) : []; if (un.length && un.every((n) => NT_MARKET.has(n.k))) setTimeout(() => ntRead(), 1500); },
  render() {
    if (closedFor()) return shell('');
    const pid = me();
    if (!pid) return shell('<div class="panel empty" data-k="out">로그인하면 내 자산이 보여요</div>');
    if (!ready()) return shell(loadingHTML('지갑을 불러오는 중…'));
    const w = wealth(pid), wl = wal(pid) || {}, inc = income(pid), at = wl.att || {}, d24 = delta24(pid), held = stkOf(wl), sr = wl.sr || {};
    const hs = Object.entries(held).map(([id, s]) => ({ id, q: +s.q, c: +s.c, p: px(id), v: +s.q * px(id) })).sort((a, b) => b.v - a.v);
    const cost = hs.reduce((t, h) => t + h.c, 0), val = hs.reduce((t, h) => t + h.v, 0), pl = val - cost, dv = divPend(wl), tot = Math.max(1, w.total);
    const segs = [['현금', Math.max(0, w.cash), 'var(--cx-cash)'], ...hs.map((h, i) => [nameOf(h.id), h.v, palette(i)])];
    const nts = ntList().filter((n) => NT_MARKET.has(n.k)).slice(0, 6), s0 = ntSeen();
    const fset = LOG_F.find((f) => f[0] === WL.f), known = new Set(LOG_F.flatMap((f) => f[2] || []));
    const logs = (wl.log || []).filter((l) => WL.f === 'all' || (fset?.[2] ? fset[2].includes(l.k) : !known.has(l.k)));
    return shell(`<section class="cx-sum" data-k="sum">
        <div class="cx-tot"><small>총재산</small><b class="mono">${n0(w.total)}<small class="gu">G</small></b><span class="mono ${sgn(d24.d)}">${arrow(d24.d)} ${n0(Math.abs(d24.d))} (${pct(d24.r)}) <small>24시간</small></span>
          <div class="cx-comp" title="자산 구성">${segs.filter((s) => s[1] > 0).map(([n, v, c]) => `<i style="width:${((v / tot) * 100).toFixed(2)}%;background:${c}" title="${esc(n)} ${Math.round((v / tot) * 100)}%"></i>`).join('')}</div>
          <div class="cx-leg">${segs.filter((s) => s[1] > 0).slice(0, 8).map(([n, v, c]) => `<span><i style="background:${c}"></i>${esc(n)} <b class="mono">${((v / tot) * 100).toFixed(1)}%</b></span>`).join('')}</div></div>
        <div class="cx-cards">
          <span><small>주문 가능 현금</small>${G(w.avail)}${w.avail < 0 ? '<em class="dn cx-negwhy" title="이미 쓴 뒤 경기 기록이 지워지거나 승패가 바뀌면 마이너스가 될 수 있어요. 다음 경기 수입·출석으로 채워져요">마이너스 · 경기 기록이 지워지거나 승패가 바뀌면 생겨요(다음 수입으로 채워짐)</em>' : ''}</span>
          <span><small>코인 평가액</small>${G(val)}</span>
          <span><small>평가 손익</small><b class="mono ${sgn(pl)}">${sgnN(pl)}</b><em class="mono ${sgn(pl)}">${pct(pl / (cost || 1))}</em></span>
          <span><small>실현 손익(판 코인)</small><b class="mono ${sgn(+sr.p || 0)}">${sgnN(+sr.p || 0)}</b><em class="mono">${+sr.c ? pct((+sr.p || 0) / +sr.c) : ''}</em></span>
          <span><small>산 금액 / 한도</small><b class="mono">${n0(invested(wl))}</b><em class="mut">/ ${MK.STK_CAP.toLocaleString()}</em></span>
          <span><small>받을 배당</small><b class="mono">${dv.toFixed(2)}</b><em class="mut">화면을 열면 자동</em></span>
        </div></section>
      <section class="panel cx-hold" data-k="hold"><div class="ph"><b>${ic('coin')}보유 코인</b><span class="tag">${hs.length}</span><span class="grow"></span><a class="btn xs" href="#/coin">마켓</a></div>
        ${hs.length ? `<div class="tw cx-tw"><table class="cx-tbl"><thead><tr><th class="l">코인</th><th>보유</th><th class="hm">평균 단가</th><th>현재가</th><th>평가 금액</th><th>손익</th><th>수익률</th><th class="hm">비중</th><th></th></tr></thead><tbody>
          ${hs.map((h) => `<tr><td class="l"><span class="cx-nm">${coinIc(h.id)}<b>${esc(coinName(h.id))}</b></span></td><td class="mono">${n0(h.q)}</td><td class="mono hm">${n0(h.c / h.q)}</td><td class="mono">${n0(h.p)}</td><td class="mono"><b>${n0(h.v)}</b></td><td class="mono ${sgn(h.v - h.c)}">${sgnN(h.v - h.c)}</td><td class="mono ${sgn(h.v - h.c)}"><span class="cx-chg ${sgn(h.v - h.c)}">${pct((h.v - h.c) / (h.c || 1))}</span></td><td class="mono hm">${((h.v / tot) * 100).toFixed(1)}%</td><td><a class="btn ghost xs" href="#/ctrade/${h.id}">거래</a></td></tr>`).join('')}
          </tbody></table></div>` : '<p class="mut sm">가진 코인이 없어요. 마켓에서 골라 보세요.</p>'}</section>
      <div class="cx-2">
        <section class="panel cx-att" data-k="att"><div class="ph"><b>${ic('cal')}출석 · 수입</b></div>
          <div class="cx-attb"><span><small>연속 출석</small><b class="mono">${+at.d >= dayNo() - 1 ? +at.s || 0 : 0}일</b></span><span><small>누적 출석</small><b class="mono">${+at.n || 0}일</b></span>${live() ? `<button class="btn ${attDone(pid) ? 'ghost' : 'gold'}" data-a="mkAtt" ${attDone(pid) ? 'disabled' : ''}>${attDone(pid) ? '오늘 출석 완료' : `출석하고 +${MK.ATT} G`}</button>` : ''}</div>
          <ul class="cx-inc"><li><span>승리 ${inc.w}판 × ${MK.WIN}</span>${G(inc.w * MK.WIN)}</li><li><span>패배 ${inc.l}판 × ${MK.LOSS}</span>${G(inc.l * MK.LOSS)}</li>${w.gift ? `<li><span>운영 지급(12월 8일)</span>${G(w.gift)}</li>` : ''}<li><span>출석</span><small class="mut">하루 ${MK.ATT} · ${MK.STREAK}일 연속마다 +${MK.STREAK_BONUS}</small></li>${w.leg ? `<li><span>옛 은행·예금·아이템(곧 현금으로 옮겨짐)</span>${G(w.leg)}</li>` : ''}${w.pend ? `<li><span>옛 거래장 정산 대기</span>${G(w.pend)}</li>` : ''}</ul>
          ${live() ? '<button class="btn block" data-a="mkSend">🎁 친구에게 G 보내기</button>' : ''}</section>
        <section class="panel cx-nt" data-k="nt"><div class="ph"><b>${ic('bell')}알림</b></div>${nts.length ? `<ul class="mk-ntl">${nts.map((n) => ntItem(n, s0)).join('')}</ul>` : '<p class="mut sm">새 알림이 없어요</p>'}</section>
      </div>
      <section class="panel cx-log" data-k="log"><div class="ph"><b>${ic('scroll')}거래 기록</b><small class="mut">최근 100개</small><span class="grow"></span><div class="cx-seg">${LOG_F.map(([f, t]) => `<button class="${WL.f === f ? 'on' : ''}" data-a="cxLogF" data-f="${f}">${t}</button>`).join('')}</div></div>
        ${logs.length ? `<ul class="cx-lg">${logs.map((l) => `<li><small class="mono">${fmtDT(l.at)}</small><span>${LOG_N[l.k] || l.k}${l.n ? ` · ${esc(l.n)}` : ''}${l.s ? ` · ${l.s}일 연속` : ''}${l.why ? ` · ${esc(l.why)}` : ''}${l.k === 'sdl' ? ` · 산 돈 ${n0(+l.c || 0)} G 잃음` : ''}${l.k === 'lspent' && +l.g ? ` · 맡긴 ${n0(+l.g)} G 사용 확정(낼 때 이미 빠짐)` : ''}</span>${l.v ? `<b class="mono ${l.v > 0 ? 'up' : 'dn'}">${l.v > 0 ? '+' : ''}${n0(l.v)}</b>` : ''}</li>`).join('')}</ul>` : '<p class="mut sm">기록이 없어요</p>'}</section>`);
  },
});

// ---------- 투자 현황(#/cflow): 모든 회원이 어디에 투자했는지 ----------
const FL = { v: 'p' };
act('cxFlow', (d) => { FL.v = d.v === 'c' ? 'c' : 'p'; refresh(); });
page('cflow', {
  keyed: true, title: '코인 · 투자 현황', after,
  render() {
    if (closedFor()) return shell('');
    if (!ready()) return shell(loadingHTML());
    const rs = rows(), R = Object.fromEntries(rs.map((r) => [r.id, r])), pid = me();
    const ppl = (S.st?.list || []).map((s) => {
      const w = wal(s.id) || {}, h = Object.entries(stkOf(w)).map(([id, x]) => ({ id, q: +x.q, c: +x.c, v: +x.q * px(id) })).sort((a, b) => b.v - a.v);
      const v = h.reduce((t, x) => t + x.v, 0), c = h.reduce((t, x) => t + x.c, 0);
      return { id: s.id, h, v, c, roi: c ? (v - c) / c : 0, tot: wealth(s.id).total };
    });
    const inv = ppl.filter((p) => p.h.length).sort((a, b) => b.v - a.v), idle = ppl.filter((p) => !p.h.length);
    const totV = inv.reduce((t, p) => t + p.v, 0), maxV = Math.max(1, ...inv.map((p) => p.v));
    const byCoin = rs.map((r) => ({ r, hs: ppl.map((p) => ({ id: p.id, q: p.h.find((x) => x.id === r.id)?.q || 0 })).filter((x) => x.q > 0).sort((a, b) => b.q - a.q) })).filter((x) => x.hs.length).sort((a, b) => b.r.cap - a.r.cap);
    const myHolders = pid ? (byCoin.find((x) => x.r.id === pid)?.hs || []) : [];
    return shell(`<section class="cx-fk" data-k="fk"><span><small>투자한 사람</small><b class="mono">${inv.length}<small>/${ppl.length}명</small></b></span><span><small>코인에 들어간 돈(평가)</small><b class="mono">${n0(totV)}</b></span><span><small>평균 수익률</small><b class="mono ${sgn(inv.reduce((t, p) => t + p.v - p.c, 0))}">${pct(inv.reduce((t, p) => t + p.c, 0) ? inv.reduce((t, p) => t + p.v - p.c, 0) / inv.reduce((t, p) => t + p.c, 0) : 0)}</b></span><span><small>가장 인기</small><b>${byCoin.length ? esc(coinName([...byCoin].sort((a, b) => b.hs.length - a.hs.length)[0].r.id)) : '—'}</b></span>
        <div class="cx-seg"><button class="${FL.v === 'p' ? 'on' : ''}" data-a="cxFlow" data-v="p">사람별</button><button class="${FL.v === 'c' ? 'on' : ''}" data-a="cxFlow" data-v="c">코인별</button></div></section>
      ${pid && myHolders.length ? `<section class="panel cx-mine" data-k="mh"><div class="ph"><b>👀 내 코인을 가진 사람</b><span class="tag">${myHolders.length}명</span></div><div class="cx-chips">${myHolders.map((x) => `<span>${gname(x.id)}<b class="mono">${n0(x.q)}개</b></span>`).join('')}</div></section>` : ''}
      ${FL.v === 'p' ? `<section class="panel cx-flp" data-k="flp"><div class="ph"><b>${ic('users')}사람별 투자</b><small class="mut">코인 평가액 순 · 막대 = 평가액</small></div>
        <div class="cx-fl">${inv.map((p, i) => `<div class="cx-flr ${p.id === pid ? 'me' : ''}"><span class="cx-rk mono">${i + 1}</span><span class="cx-fn">${gname(p.id)}<small class="mono">${n0(p.v)} G · <em class="${sgn(p.roi)}">${pct(p.roi)}</em></small></span>
            <span class="cx-fbar"><i style="width:${((p.v / maxV) * 100).toFixed(1)}%"></i>${p.h.map((x, k) => `<u style="flex:${x.v};background:${palette(rs.findIndex((r) => r.id === x.id))}" title="${esc(coinName(x.id))} ${n0(x.q)}개"></u>`).join('')}</span>
            <span class="cx-fh">${p.h.map((x) => { const r = R[x.id], g = x.c ? (x.v - x.c) / x.c : 0; return `<a href="#/ctrade/${x.id}" class="cx-hc"><b>${esc(nameOf(x.id))}</b><span class="mono">${n0(x.q)}개</span><span class="mono">${n0(x.v)}</span><em class="mono ${sgn(g)}">${pct(g, 1)}</em>${r ? `<i class="mono ${sgn(r.c24)}">${arrow(r.c24)}</i>` : ''}</a>`; }).join('')}</span></div>`).join('') || '<p class="mut sm">아직 코인에 투자한 사람이 없어요</p>'}</div>
        ${idle.length ? `<p class="hint">코인 없음 ${idle.length}명: ${idle.map((p) => esc(nameOf(p.id))).join(', ')}</p>` : ''}</section>`
      : `<section class="panel cx-flc" data-k="flc"><div class="ph"><b>${ic('coin')}코인별 보유자</b><small class="mut">시가총액 순 · 막대 = 그 코인 유통량 중 비율</small></div>
        <div class="cx-fc">${byCoin.map(({ r, hs }) => `<div class="cx-fcr"><a href="#/ctrade/${r.id}" class="cx-fch">${coinIc(r.id)}<b>${esc(coinName(r.id))}</b><span class="mono">${n0(r.p)}</span><em class="mono ${sgn(r.c24)}">${pct(r.c24)}</em><small class="mut">${hs.length}명 · ${n0(r.q)}개 · 시총 ${n0(r.cap)}</small></a>
            <div class="cx-fcl">${hs.map((x) => `<span class="${x.id === pid ? 'me' : ''}"><em>${gname(x.id)}</em><i style="width:${((x.q / Math.max(1, r.q)) * 100).toFixed(1)}%"></i><b class="mono">${n0(x.q)}개 · ${Math.round((x.q / Math.max(1, r.q)) * 100)}%</b></span>`).join('')}</div></div>`).join('') || '<p class="mut sm">아직 누가 가진 코인이 없어요</p>'}</div></section>`}`);
  },
});

// ---------- 부자 순위(#/crich) ----------
const RK = { sort: 'tot' };
act('cxRk', (d) => { RK.sort = d.s; refresh(); });
page('crich', {
  keyed: true, title: '코인 · 부자 순위', after,
  render() {
    if (closedFor()) return shell('');
    if (!ready()) return shell(loadingHTML());
    const pid = me(), list = (S.st?.list || []).map((s) => { const w = wealth(s.id), d = delta24(s.id), n = Object.keys(stkOf(wal(s.id))).length; return { id: s.id, w, d, n }; });
    const key = { tot: (x) => x.w.total, d: (x) => x.d.d, r: (x) => x.d.r, coin: (x) => x.w.stock, cash: (x) => x.w.cash }[RK.sort] || ((x) => x.w.total);
    list.sort((a, b) => key(b) - key(a) || b.w.total - a.w.total);
    const pos = list.map((x) => x.w.total).filter((t) => t > 0), sum = pos.reduce((a, b) => a + b, 0), top3 = [...pos].sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0), maxT = Math.max(1, ...list.map((x) => x.w.total));
    const myRank = pid ? list.findIndex((x) => x.id === pid) + 1 : 0, k = laneK();
    const pod = list.slice(0, 3);
    const sb = (s, t) => `<button class="${RK.sort === s ? 'on' : ''}" data-a="cxRk" data-s="${s}">${t}</button>`;
    return shell(`<section class="cx-fk" data-k="rk0"><span><small>전체 재산</small><b class="mono">${n0(sum)}</b></span><span><small>중앙값</small><b class="mono">${n0(median(pos))}</b></span><span><small>상위 3명 비중</small><b class="mono">${sum ? Math.round((top3 / sum) * 100) : 0}%</b></span><span title="라인 지원 돈 지원 가격이 이 비율로 움직여요"><small>라인 지원 시장가</small><b class="mono">×${k.toFixed(2)}</b></span>${myRank ? `<span><small>내 순위</small><b class="mono">${myRank}<small>/${list.length}</small></b></span>` : ''}</section>
      <section class="cx-pod" data-k="pod">${[1, 0, 2].map((i) => pod[i] ? `<div class="cx-pd p${i + 1} ${pod[i].id === pid ? 'me' : ''}"><span class="cx-pm">${['👑', '🥈', '🥉'][i]}</span><b class="cx-pn">${gname(pod[i].id)}</b><b class="mono cx-pv">${n0(pod[i].w.total)}<small class="gu">G</small></b><em class="mono ${sgn(pod[i].d.d)}">${sgnN(pod[i].d.d)} (${pct(pod[i].d.r)})</em><i class="cx-pb">${i + 1}</i></div>` : '').join('')}</section>
      <section class="panel cx-rk" data-k="rk"><div class="ph"><b>${ic('crich')}부자 순위</b><span class="grow"></span><div class="cx-seg">${sb('tot', '총재산')}${sb('d', '24시간 증가')}${sb('r', '24시간 %')}${sb('coin', '코인')}${sb('cash', '현금')}</div></div>
        <div class="tw cx-tw"><table class="cx-tbl cx-rkt"><thead><tr><th class="l">#</th><th class="l">선수</th><th>총재산</th><th>24시간</th><th class="hm">현금</th><th class="hm">코인</th><th class="hs">구성</th><th class="hs">보유 코인</th></tr></thead><tbody>
          ${list.map((x, i) => { const t = Math.max(1, x.w.total), cp = Math.max(0, x.w.cash) / Math.max(1, Math.max(0, x.w.cash) + x.w.stock); return `<tr class="${x.id === pid ? 'me' : ''}"><td class="l mono"><span class="cx-rkn r${i + 1}">${i + 1}</span></td><td class="l">${gname(x.id)}</td><td class="mono"><b>${n0(x.w.total)}</b><span class="cx-rbar"><i style="width:${((Math.max(0, x.w.total) / maxT) * 100).toFixed(1)}%"></i></span></td><td class="mono ${sgn(x.d.d)}">${sgnN(x.d.d)}<small>${pct(x.d.r)}</small></td><td class="mono hm">${n0(x.w.cash)}</td><td class="mono hm">${n0(x.w.stock)}</td><td class="hs"><span class="cx-mix" title="현금 ${Math.round(cp * 100)}% · 코인 ${Math.round((1 - cp) * 100)}%"><i style="width:${(cp * 100).toFixed(1)}%"></i></span></td><td class="mono hs">${x.n}개</td></tr>`; }).join('')}
        </tbody></table></div>
        <p class="hint">총재산 = 현금 + 코인 평가액(지금 값). 24시간 변동은 지갑 기록·경기 수입·코인 값으로 계산해요(옛 자산을 현금으로 옮긴 것처럼 돈의 자리만 바뀐 건 빼요). 구성 막대: <i class="cx-lg1"></i>현금 <i class="cx-lg2"></i>코인</p></section>`);
  },
});

// 옛 주소 → 코인 화면
for (const [p, to] of [['market', 'cwallet'], ['mshop', 'coin'], ['mauc', 'coin'], ['mbank', 'cwallet'], ['mstock', 'ctrade']]) page(p, { title: '코인', render: () => { setTimeout(() => location.replace('#/' + to), 0); return '<div class="panel empty">코인 화면으로 옮겨요…</div>'; } });
document.addEventListener('mknote', () => { if (S.page === 'cwallet') refresh(); });
export { cutAt };
