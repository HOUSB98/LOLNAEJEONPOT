// 관리 > 코인(2026-12-10 코인 개편): 공개·열기 · 경제 현황판(총재산·현금·코인·중앙값·라인 지원 시장가) · 선수별 자산 · 잔액 고치기
// 계산은 market.js 그대로(여기는 관리자 화면과 그 버튼만). admin.js 가 불러온다
import { S, ic, esc, refresh, toast, needAdmin, fmtDT } from './core.js';
import { LMON } from './core.js';
import { W, cfg, dayNo, loading, logPush, blankW, median, nameOf, needData, wealth, laneK, laneG, MK, D_MS, SEND, cutAt } from './market.js';

const n0 = (v) => Math.round(+v || 0).toLocaleString();
export function marketAdminHTML() {
  needData();
  const c = cfg(), ready = !loading();
  const rows = ready ? (S.st?.list || []).map((s) => ({ s, w: wealth(s.id) })).sort((a, b) => b.w.total - a.w.total) : [];
  return `<div class="adm-2"><div class="adm-col">
    <div class="panel mk-adp"><div class="ph"><b>${ic('coin')}코인 시장</b><span class="tag ${c.open ? 'ok' : ''}">${c.open ? '공개 중' : '비공개(준비 중)'}</span><span class="grow"></span><button class="btn ${c.open ? 'ghost' : 'gold'} xs" data-a="mkOpen" data-v="${c.open ? 0 : 1}">${c.open ? '비공개로' : '코인 시장 열기'}</button><a class="btn xs" href="#/coin">코인 보기</a></div>
      <p class="sm">${c.openAt ? `수입 계산 시작: <b>${fmtDT(+c.openAt)}</b>(처음 연 시각, 다시 열어도 그대로)` : '아직 한 번도 열지 않았어요. 열면 그 순간부터 경기 승패·출석으로 돈이 쌓여요(모두 0 G에서 시작).'}</p>
      ${S.store.data.mkt?.coin ? `<p class="sm">코인 개편 시각: <b>${fmtDT(cutAt())}</b> · 그날 총재산 중앙값 <b class="mono">${n0(S.store.data.mkt.coin.m0)}</b> G(라인 지원 시장가 기준)</p>` : ''}
      <p class="sm">${ic('shield')} <b>시즌 정책</b>: 시즌이 바뀌어도 돈·코인은 <b>그대로 이어져요</b>(초기화·회수 없음).</p>
      <p class="hint">규칙: 승 ${MK.WIN} · 패 ${MK.LOSS} · 출석 ${MK.ATT}(7일 연속 +${MK.STREAK_BONUS}) · 복귀 보상 ${MK.BACK[0]}일 이상 비우면 하루 ${MK.BACK[1]}(최대 ${MK.BACK[2]}) · 코인 수수료 매수 ${(MK.BUY_FEE * 100).toFixed(1)}%·매도 ${(MK.SELL_FEE * 100).toFixed(1)}% · 보내기 수수료 ${SEND.FEE * 100}%(하루 ${SEND.DAY.toLocaleString()} G)</p></div>
    ${ready ? laneHTML() : ''}
  </div><div class="adm-col">
    ${ready ? econHTML(rows) : ''}
    <div class="panel mk-adp"><div class="ph"><b>${ic('users')}선수별 자산</b><small class="mut">총재산 = 현금 + 코인(지금 값)</small></div>
      ${ready ? `<div class="tw"><table class="tbl mk-adt"><thead><tr><th class="l">선수</th><th>현금</th><th>코인</th><th>총재산</th></tr></thead><tbody>${rows.map(({ s, w }) => `<tr><td class="l">${esc(s.name)}</td><td class="mono">${n0(Math.floor(w.cash))}</td><td class="mono">${n0(w.stock)}</td><td class="mono"><b>${n0(w.total)}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="mut sm">지갑을 불러오는 중…</p>'}
      <form id="mkadj" class="fgrid"><label class="fld"><span>선수</span><select class="inp" name="pid">${(S.st?.list || []).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
        <label class="fld"><span>더하거나 뺄 돈 <small class="mut">(빼려면 −)</small></span><input class="inp" name="v" type="number" step="1" required></label>
        <label class="fld wide"><span>사유 <small class="mut">(그 선수 기록에 남음)</small></span><input class="inp" name="why" maxlength="30" placeholder="예: 오류 보상"></label>
        <label class="fld"><span>&nbsp;</span><button class="btn">잔액 조정</button></label></form></div>
  </div></div>`;
}
// 라인 지원 돈 지원 시장가: 기준(×1.25 600 · ×1.5 1,000 · ×2 1,800 · ×3 3,400) × k(지금 중앙값 ÷ 개편 날 중앙값)
function laneHTML() {
  const k = laneK();
  return `<div class="panel mk-adp"><div class="ph"><b>${ic('dice')}라인 지원 돈 지원 시장가</b><span class="tag">×${k.toFixed(2)}</span></div>
    <div class="mk-adlp">${LMON.PRE.map((w) => `<span>확률 ×${w} · <b class="mono">${n0(laneG(w, 1))}</b> → <b class="mono">${n0(laneG(w, k))}</b> G</span>`).join('')}</div>
    <p class="hint">배율 = 1 + (낸 돈 ÷ k − ${LMON.B}) ÷ ${LMON.K.toLocaleString()} (최대 ×${LMON.WMAX}, 낸 만큼 이어지는 값). k = 지금 총재산 중앙값 ÷ 개편 날 중앙값(${LMON.KMIN}~${LMON.KMAX} 안에서만 움직임). 몰려서 추첨에 들어가면 뽑히든 떨어지든 쓰이고, 추첨에 안 들어가면 돌려받아요.</p></div>`;
}
// 경제 현황판: 돈의 양 · 쏠림 · 최근 7일 들어온 돈/나간 돈
function econHTML(rows) {
  const sum = (f) => rows.reduce((a, r) => a + f(r.w), 0), tot = sum((w) => w.total), pos = rows.map((r) => r.w.total).filter((t) => t > 0).sort((a, b) => b - a);
  const top3 = pos.slice(0, 3).reduce((a, b) => a + b, 0);
  const d0 = dayNo(), days = Array.from({ length: 7 }, (_, i) => d0 - i), at = +cfg().openAt || 0, F = {};
  for (const d of days) F[d] = { inc: 0, att: 0, div: 0, adm: 0, sfee: 0, send: 0, lane: 0 };
  for (const m of S.st?.matches || []) { if (!m.winner || m.at < at) continue; const f = F[dayNo(m.at)]; if (!f) continue; for (const side of ['blue', 'red']) f.inc += (m[side] || []).length * (m.winner === side ? MK.WIN : MK.LOSS); }
  for (const w of Object.values(W())) for (const l of w?.log || []) {
    const f = F[dayNo(l.at)]; if (!f) continue;
    if (l.k === 'att' || l.k === 'back') f.att += +l.v || 0; else if (l.k === 'div') f.div += +l.v || 0; else if (l.k === 'adm') f.adm += +l.v || 0;
    else if (l.k === 'sbuy' || l.k === 'ssell') f.sfee += +l.f || 0; else if (l.k === 'send') f.send += +l.f || 0; else if (l.k === 'lspent') f.lane += +l.g || 0;
  }
  return `<div class="panel mk-adp mk-econ"><div class="ph"><b>${ic('scores')}경제 현황판</b></div>
    <div class="cx-fk"><span><small>총재산 합</small><b class="mono">${n0(tot)}</b></span><span><small>현금</small><b class="mono">${n0(sum((w) => w.cash))}</b></span><span><small>코인</small><b class="mono">${n0(sum((w) => w.stock))}</b></span>
      <span><small>중앙값</small><b class="mono">${n0(median(pos))}</b></span><span title="돈이 있는 사람 중 상위 3명이 가진 몫"><small>상위 3명 비중</small><b class="mono ${tot > 0 && top3 / tot > 0.6 ? 'dn' : ''}">${tot > 0 ? Math.round((top3 / tot) * 100) : 0}%</b></span></div>
    <div class="tw"><table class="tbl mk-etb"><thead><tr><th class="l">날짜</th><th>경기 수입</th><th>출석</th><th>배당</th><th>관리자</th><th>코인 수수료</th><th>보내기 수수료</th><th>라인 지원</th></tr></thead><tbody>
      ${days.map((d) => { const f = F[d], t = new Date(d * D_MS); return `<tr><td class="l">${t.getUTCMonth() + 1}/${t.getUTCDate()}${d === d0 ? ' 오늘' : ''}</td><td class="mono up">${n0(f.inc)}</td><td class="mono up">${n0(f.att)}</td><td class="mono up">${n0(f.div)}</td><td class="mono">${n0(f.adm)}</td><td class="mono dn">${n0(f.sfee)}</td><td class="mono dn">${n0(f.send)}</td><td class="mono dn">${n0(f.lane)}</td></tr>`; }).join('')}
    </tbody></table></div>
    <p class="hint">들어온 돈: 경기 승패·출석·배당·관리자 지급 · 나간 돈: 코인 수수료·보내기 수수료·라인 지원에 쓰인 돈. 선수마다 최근 기록에서 세서 오래된 날은 빠질 수 있어요. 상위 3명 비중이 60%를 넘으면 파랗게 보여요.</p></div>`;
}
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'mkadj') return;
  e.preventDefault(); const f = new FormData(e.target), pid = String(f.get('pid')), v = Math.trunc(+f.get('v') || 0), why = String(f.get('why') || '').trim().slice(0, 30);
  if (!pid || !v) return toast('선수와 금액을 넣어 주세요');
  needAdmin(async () => {
    if (!confirm(`${nameOf(pid)}님의 지갑에 ${v > 0 ? '+' : ''}${v.toLocaleString()} G를 할까요?`)) return;
    try { await S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; return { ...w, adj: (+w.adj || 0) + v, log: logPush(w, { k: 'adm', v, why }) }; }); } catch (er) { return toast('실패: ' + (er.code || er.message)); }
    toast('조정했어요'); refresh();
  });
});
