// 관리 > 시장(2026-12-10 js/market.js 에서 나눔): 공개·열기 · 경제 현황판 · 가격 조정/판매 중지 · 잔액 고치기 · 이름 아이콘 만들기
// 시장 규칙·계산은 market.js 그대로(여기는 관리자 화면과 그 버튼만). admin.js 가 불러온다
import { S, act, esc, refresh, toast, ic, settings, needAdmin, uid, fmtDT } from './core.js';
import { CAT_N, FEE_TXT, LST, W, allShop, bankVal, cfg, dayNo, feeOf, holderOf, idx, loading, logPush, lstate, me, median, mkOpen, nameOf, needData, perm, priceOf, saleCat, shopBy, soldOut, wealth, MK, SALE_CATS, D_MS } from './market.js';

// ---------- 관리 > 시장 ----------
const AD = { img: '', busy: false };
export function marketAdminHTML() {
  needData();
  const c = cfg(), icons = S.store.data.meta?.mkicons?.list || [], ready = !loading();
  const rows = ready ? (S.st?.list || []).map((s) => ({ s, w: wealth(s.id) })).sort((a, b) => b.w.total - a.w.total) : [];
  return `<div class="adm-2"><div class="adm-col">
    <div class="panel mk-adp"><div class="ph"><b>${ic('coin')}시장</b><span class="tag ${c.open ? 'ok' : ''}">${c.open ? '공개 중' : '비공개(준비 중)'}</span><span class="grow"></span><button class="btn ${c.open ? 'ghost' : 'gold'} xs" data-a="mkOpen" data-v="${c.open ? 0 : 1}">${c.open ? '비공개로' : '시장 열기'}</button><a class="btn xs" href="#/market">시장 보기</a></div>
      <p class="sm">${c.openAt ? `수입 계산 시작: <b>${fmtDT(+c.openAt)}</b>(처음 연 시각, 다시 열어도 그대로)` : '아직 한 번도 열지 않았어요. 열면 그 순간부터 경기 승패·출석으로 돈이 쌓여요(모두 0 G에서 시작).'}</p>
      <p class="sm">${ic('shield')} <b>시즌 정책</b>: 시즌이 바뀌어도 돈·물건·은행·정기예금·주식은 <b>그대로 이어져요</b>(초기화·회수 없음).</p>
      <p class="hint">규칙: 승 ${MK.WIN} · 패 ${MK.LOSS} · 출석 ${MK.ATT}(7일 연속 +${MK.STREAK_BONUS}) · 상점 기준가 약 20일치 × 시세 지수(지금 ${ready ? idx().toFixed(2) : '…'}) · 경매 수수료 ${FEE_TXT} · 한정판 ×${MK.UNIQ_X} · 복귀 보상 ${MK.BACK[0]}일 이상 비우면 하루 ${MK.BACK[1]}(최대 ${MK.BACK[2]}) · 은행 하루 ${(MK.BANK_R * 100).toFixed(1)}% · 주식 한 시간 ±${MK.LIM * 100}% · 승 +${MK.G_WIN * 100}% · 패 −${MK.G_LOSS * 100}% · 상장폐지 ${MK.DL}. 숫자는 js/market.js 맨 위 MK.</p></div>
    <div class="panel mk-adp"><div class="ph"><b>${ic('star')}이름 아이콘 만들기</b><small class="mut">그림을 올리면 상점에 아이콘 아이템이 생겨요</small></div>
      <form id="mkicf" class="fgrid">
        <label class="fld wide"><span>그림 <small class="mut">(PNG·JPG·WEBP·GIF, 정사각형이 좋아요. 64×64로 줄여 저장)</small></span><input class="inp" type="file" id="mkic-file" accept="image/*"></label>
        <div class="fld"><span>미리 보기</span><span class="mk-icprev">${AD.img ? `<img src="${AD.img}" alt="" width="64" height="64"><span class="mk-demo">${esc(nameOf(me()) || '이름')} <img class="mki" src="${AD.img}" alt=""></span>` : '<span class="mut sm">그림을 고르면 보여요</span>'}</span></div>
        <label class="fld"><span>이름</span><input class="inp" name="n" maxlength="12" placeholder="예: 황금 용" required></label>
        <label class="fld"><span>기준 가격 <small class="mut">(시세 지수가 곱해짐)</small></span><input class="inp" name="p" type="number" min="100" step="100" value="4000" required></label>
        <label class="fld"><span>&nbsp;</span><button class="btn pri">아이콘 만들기</button></label></form>
      ${icons.length ? `<div class="mk-iclist">${icons.map((x) => `<div class="${x.off ? 'off' : ''}"><img src="${esc(x.img)}" alt="" width="32" height="32"><b>${esc(x.n)}</b><span class="mono">${(+x.p).toLocaleString()}</span><button class="btn ghost xs" data-a="mkIcOff" data-id="${x.id}">${x.off ? '다시 팔기' : '판매 중지'}</button></div>`).join('')}</div><p class="hint">판매 중지해도 이미 산 사람은 계속 쓸 수 있어요. 지우지는 않아요.</p>` : ''}</div>
    ${ready ? priceToolHTML() : ''}
  </div><div class="adm-col">
    ${ready ? econHTML(rows) : ''}
    <div class="panel mk-adp"><div class="ph"><b>${ic('users')}선수별 자산</b><small class="mut">시장 화면을 열 때 받는 지갑 기준</small></div>
      ${ready ? `<div class="tw"><table class="tbl mk-adt"><thead><tr><th class="l">선수</th><th>현금</th><th>은행</th><th>주식</th><th>예금</th><th>총재산</th></tr></thead><tbody>${rows.map(({ s, w }) => `<tr><td class="l">${esc(s.name)}</td><td class="mono">${Math.floor(w.cash).toLocaleString()}</td><td class="mono">${Math.floor(w.bank).toLocaleString()}</td><td class="mono">${Math.floor(w.stock).toLocaleString()}</td><td class="mono">${Math.floor(w.fd).toLocaleString()}</td><td class="mono"><b>${Math.floor(w.total).toLocaleString()}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="mut sm">불러오는 중…</p>'}
      <form id="mkadj" class="fgrid"><label class="fld"><span>선수</span><select class="inp" name="pid">${(S.st?.list || []).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
        <label class="fld"><span>더하거나 뺄 돈 <small class="mut">(빼려면 −)</small></span><input class="inp" name="v" type="number" step="1" required></label>
        <label class="fld wide"><span>사유 <small class="mut">(그 선수 기록에 남음)</small></span><input class="inp" name="why" maxlength="30" placeholder="예: 오류 보상"></label>
        <label class="fld"><span>&nbsp;</span><button class="btn">잔액 조정</button></label></form></div>
  </div></div>`;
}
// 경제 현황판(관리 > 시장): 돈의 양 · 쏠림 · 한정판 남은 수 · 최근 7일 들어온 돈/나간 돈
function econHTML(rows) {
  const sum = (f) => rows.reduce((a, r) => a + f(r.w), 0), tot = sum((w) => w.total), pos = rows.map((r) => r.w.total).filter((t) => t > 0).sort((a, b) => b - a);
  const top3 = pos.slice(0, 3).reduce((a, b) => a + b, 0), U = allShop().filter((x) => perm(x.k)), sold = U.filter((x) => soldOut(x.k)).length;
  const d0 = dayNo(), days = Array.from({ length: 7 }, (_, i) => d0 - i), at = +cfg().openAt || 0, F = {};
  for (const d of days) F[d] = { inc: 0, att: 0, div: 0, adm: 0, buy: 0, afee: 0, sfee: 0 };
  for (const m of S.st?.matches || []) { if (!m.winner || m.at < at) continue; const f = F[dayNo(m.at)]; if (!f) continue; for (const side of ['blue', 'red']) f.inc += (m[side] || []).length * (m.winner === side ? MK.WIN : MK.LOSS); }
  for (const w of Object.values(W())) for (const l of w?.log || []) { const f = F[dayNo(l.at)]; if (!f) continue; if (l.k === 'att' || l.k === 'back') f.att += +l.v || 0; else if (l.k === 'div') f.div += +l.v || 0; else if (l.k === 'adm') f.adm += +l.v || 0; else if (l.k === 'buy') f.buy -= +l.v || 0; else if (l.k === 'sbuy' || l.k === 'ssell') f.sfee += +l.f || 0; }
  for (const l of LST()) { const st = lstate(l); if (st.k !== 'sold') continue; const f = F[dayNo(l.bought?.at || +l.end)]; if (f) f.afee += feeOf(l, st.v); }
  const interest = Object.values(W()).reduce((a, w) => a + Math.min(bankVal(w?.bank), MK.BANK_CAP) * MK.BANK_R, 0);
  const n = (v) => Math.round(v).toLocaleString();
  return `<div class="panel mk-adp mk-econ"><div class="ph"><b>${ic('scores')}경제 현황판</b><small class="mut">시장 화면을 열 때 받는 지갑 기준</small></div>
    <div class="mk-ekpi"><span><small>총 통화량</small><b class="mono">${n(tot)}</b></span><span><small>현금</small><b class="mono">${n(sum((w) => w.cash))}</b></span><span><small>은행</small><b class="mono">${n(sum((w) => w.bank))}</b></span><span><small>정기예금</small><b class="mono">${n(sum((w) => w.fd))}</b></span><span><small>주식</small><b class="mono">${n(sum((w) => w.stock))}</b></span>
      <span><small>총재산 중앙값</small><b class="mono">${n(median(pos))}</b></span><span><small>평균</small><b class="mono">${n(pos.length ? pos.reduce((a, b) => a + b, 0) / pos.length : 0)}</b></span><span title="돈이 있는 사람 중 상위 3명이 가진 몫"><small>상위 3명 비중</small><b class="mono ${tot > 0 && top3 / tot > 0.6 ? 'dn' : ''}">${tot > 0 ? Math.round((top3 / tot) * 100) : 0}%</b></span><span><small>한정판 팔림</small><b class="mono">${sold}/${U.length}</b></span><span><small>시세 지수</small><b class="mono">×${idx().toFixed(2)}</b></span><span><small>은행 이자(하루)</small><b class="mono">+${n(interest)}</b></span></div>
    <div class="tw"><table class="tbl mk-etb"><thead><tr><th class="l">날짜</th><th>경기 수입</th><th>출석</th><th>배당</th><th>관리자</th><th>상점 구매</th><th>경매 수수료</th><th>주식 수수료</th><th>순증감</th></tr></thead><tbody>
      ${days.map((d) => { const f = F[d], net = f.inc + f.att + f.div + f.adm - f.buy - f.afee - f.sfee; return `<tr><td class="l">${(() => { const t = new Date(d * D_MS); return `${t.getUTCMonth() + 1}/${t.getUTCDate()}${d === d0 ? ' 오늘' : ''}`; })()}</td><td class="mono up">${n(f.inc)}</td><td class="mono up">${n(f.att)}</td><td class="mono up">${n(f.div)}</td><td class="mono">${n(f.adm)}</td><td class="mono dn">${n(f.buy)}</td><td class="mono dn">${n(f.afee)}</td><td class="mono dn">${n(f.sfee)}</td><td class="mono ${net > 0 ? 'up' : net < 0 ? 'dn' : ''}"><b>${net > 0 ? '+' : ''}${n(net)}</b></td></tr>`; }).join('')}</tbody></table></div>
    <p class="hint">들어온 돈: 경기 승패·출석·배당·관리자 지급(은행 이자·정기예금 이자는 따로) · 나간 돈: 상점 구매·경매 수수료·주식 수수료. 출석·구매·배당은 선수마다 최근 40개 기록에서 세서 오래된 날은 빠질 수 있어요. 상위 3명 비중이 60%를 넘으면 빨갛게 보여요.</p></div>`;
}
// 상점 가격·판매 관리: 기준가를 바꾸거나 판매를 멈춘다(settings.market.ov). 주간 할인 분류도 고를 수 있다
function priceToolHTML() {
  const c = cfg(), ov = c.ov || {}, all = allShop(), k = idx(), nOv = Object.values(ov).filter((o) => o && (+o.p > 0 || o.off)).length;
  return `<div class="panel mk-adp"><div class="ph"><b>${ic('mshop')}상점 가격·판매 관리</b><small class="mut">${nOv ? `${nOv}개 바꿈` : '바꾼 것 없음'}</small></div>
    <div class="row mk-salectl"><label class="fld grow"><span>주간 할인(20%)</span><select class="inp" id="mksale"><option value="" ${!c.sale ? 'selected' : ''}>자동 · 매주 월요일에 바뀜</option>${SALE_CATS.map((x) => `<option value="${x}" ${c.sale === x ? 'selected' : ''}>${esc(CAT_N[x] || x)}</option>`).join('')}<option value="off" ${c.sale === 'off' ? 'selected' : ''}>할인 끄기</option></select></label><button class="btn xs" data-a="mkSaleSet">저장</button></div>
    <p class="hint">지금 할인 중: <b>${saleCat() ? esc(CAT_N[saleCat()]) : '없음'}</b></p>
    <details class="mk-ovd"><summary>물건별 기준가 · 판매 중지 (${all.length}개)</summary>
      <div class="tw"><table class="tbl mk-ovt"><thead><tr><th class="l">물건</th><th>기본</th><th>바꾼 기준가</th><th>중지</th><th>지금 판매가</th><th></th></tr></thead><tbody>
      ${all.map((x) => { const o = ov[x.k] || {}; return `<tr class="${x.off ? 'off' : ''}"><td class="l">${esc(x.n)}${perm(x.k) ? ` <small class="mut">${soldOut(x.k) ? `팔림 · ${esc(nameOf(holderOf(x.k)))}` : '한정 1'}</small>` : ''}</td><td class="mono">${x.p.toLocaleString()}</td><td><input class="inp mono sm" type="number" min="0" step="100" data-ovp="${x.k}" value="${+o.p > 0 ? +o.p : ''}" placeholder="그대로" aria-label="기준가"></td><td><input type="checkbox" data-ovo="${x.k}" ${o.off ? 'checked' : ''} aria-label="판매 중지"></td><td class="mono">${priceOf(x, k).toLocaleString()}</td><td><button class="btn ghost xs" data-a="mkOvSave" data-k="${x.k}">저장</button></td></tr>`; }).join('')}</tbody></table></div>
      <p class="hint">기준가를 비우면 원래 값. 판매가 = 기준가 × 한정판 ${MK.UNIQ_X}배(꾸미기) × 할인 × 시세 지수. 판매를 멈춰도 이미 산 사람은 그대로 써요.</p></details></div>`;
}
act('mkOvSave', (d) => needAdmin(async () => {
  const k = d.k, inp = document.querySelector(`[data-ovp="${CSS.escape(k)}"]`), ck = document.querySelector(`[data-ovo="${CSS.escape(k)}"]`);
  const p = Math.max(0, Math.floor(+inp?.value || 0)), off = !!ck?.checked, c = cfg();
  await S.store.patch('meta', 'settings', { market: { ...c, ov: { ...(c.ov || {}), [k]: { p, off } } } });
  toast(`'${shopBy(k)?.n || k}' ${p ? `기준가 ${p.toLocaleString()}` : '기준가 그대로'}${off ? ' · 판매 중지' : ''} 저장했어요`); refresh();
}));
act('mkSaleSet', () => needAdmin(async () => {
  const v = document.getElementById('mksale')?.value || '';
  await S.store.patch('meta', 'settings', { market: { ...cfg(), sale: v } });
  toast(v === 'off' ? '주간 할인을 껐어요' : v ? `이번 할인: ${CAT_N[v]}` : '주간 할인을 자동으로 돌렸어요'); refresh();
}));
document.addEventListener('change', (e) => {
  if (e.target.id !== 'mkic-file') return;
  const f = e.target.files?.[0]; if (!f) return;
  if (f.size > 5e6) return toast('5MB 이하 그림만 올릴 수 있어요');
  const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const s = Math.min(img.width, img.height), sx = (img.width - s) / 2, sy = (img.height - s) / 2;
    x.imageSmoothingQuality = 'high'; x.drawImage(img, sx, sy, s, s, 0, 0, 64, 64);
    AD.img = c.toDataURL('image/png'); URL.revokeObjectURL(url);
    if (AD.img.length > 60000) { AD.img = c.toDataURL('image/webp', 0.9); }
    refresh();
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast('그림을 읽지 못했어요'); };
  img.src = url;
});
document.addEventListener('submit', (e) => {
  if (e.target.id === 'mkicf') {
    e.preventDefault(); const f = new FormData(e.target), n = String(f.get('n') || '').trim().slice(0, 12), p = Math.max(100, Math.floor(+f.get('p') || 0));
    if (!AD.img) return toast('그림을 먼저 골라 주세요');
    if (!n) return toast('이름을 넣어 주세요');
    needAdmin(async () => {
      const id = uid(), img = AD.img;
      try { await S.store.tx('meta', 'mkicons', (d) => ({ ...(d || {}), list: [...(d?.list || []), { id, n, img, p, off: false, at: Date.now() }] })); } catch (er) { return toast('저장 실패: ' + (er.code || er.message)); }
      AD.img = ''; toast(`'${n} 아이콘'을 상점에 올렸어요`); refresh();
    });
  } else if (e.target.id === 'mkadj') {
    e.preventDefault(); const f = new FormData(e.target), pid = String(f.get('pid')), v = Math.trunc(+f.get('v') || 0), why = String(f.get('why') || '').trim().slice(0, 30);
    if (!pid || !v) return toast('선수와 금액을 넣어 주세요');
    needAdmin(async () => {
      if (!confirm(`${nameOf(pid)}님의 지갑에 ${v > 0 ? '+' : ''}${v.toLocaleString()} G를 할까요?`)) return;
      try { await S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; return { ...w, adj: (+w.adj || 0) + v, log: logPush(w, { k: 'adm', v, why }) }; }); } catch (er) { return toast('실패: ' + (er.code || er.message)); }
      toast('조정했어요'); refresh();
    });
  }
});
act('mkIcOff', (d) => needAdmin(async () => {
  await S.store.tx('meta', 'mkicons', (x) => (x ? { ...x, list: (x.list || []).map((i) => (i.id === d.id ? { ...i, off: !i.off } : i)) } : null));
  refresh();
}));
