// 시장 접속 창(2026-12-10 js/market.js 에서 나눔): 시장 안내 창 · 1,000 G 지급 공지 · 출석 바로가기 창
// app.js 가 필요할 때만 불러온다(이 파일이 market.js 를 함께 불러옴). 숫자는 market.js MK·core.js LBT·LBX 에서 바로 읽는다
import { S, MKGUIDE_V, MKGIFT, LBT, LBX } from './core.js';
import { FEE_TXT, G, MK, backOf, dayNo, fairWr, idx, live, me, priceOf, shopBy } from './market.js';

// ---------- 시장 안내 창(2026-12-09) ----------
// 시장이 열려 있으면 접속할 때 띄운다. 맨 아래 '모두 확인했어요'에 체크해야 닫히고, 체크한 사람(이 기기 + 로그인했으면 players.mkg)에게는 다시 안 뜬다.
// 내용(규칙)을 크게 바꾸면 GUIDE_V 를 올려 모두에게 다시 보여 준다. 숫자는 MK·LBT·LBX 에서 바로 읽는다
export const GUIDE_V = MKGUIDE_V; // core.js(app.js 가 시장 코드 없이 확인)
const GKEY = 'naejeon:mkguide';
export function guideSeen() {
  try { if (+localStorage.getItem(GKEY) >= GUIDE_V) return true; } catch {}
  const pid = me(); return !!pid && +S.store.data.players?.[pid]?.mkg >= GUIDE_V;
}
export function guideDone() {
  try { localStorage.setItem(GKEY, String(GUIDE_V)); } catch {}
  const pid = me(); if (pid) S.store.patch('players', pid, { mkg: GUIDE_V }).catch(() => {});
}
export function guideHTML() {
  const pc = (v) => `${+(v * 100).toFixed(2)}%`, g = (v) => `${Math.round(v).toLocaleString()} G`;
  const lane = shopBy('lane'), k = idx();
  return `<div class="np-pop mk-pop mk-guide lock"><div class="mkp-top"><span class="mkp-coin">G</span></div><small class="npp-k">NOTICE · 시장 안내</small>
    <h2>NAEJEONPOT 시장 · 라인 지원 안내</h2>
    <p class="mkg-lead">내전으로 <b>돈(G)</b>을 모아 꾸미기·아이템을 사고, 주식·은행으로 불리고, <b>라인 추첨</b>에도 쓸 수 있어요. 끝까지 읽고 맨 아래에 체크해 주세요.</p>
    <div class="mkg-body">
      <h3>💰 돈 버는 법</h3><ul>
        <li>내전 <b>승리 ${MK.WIN} G · 패배 ${MK.LOSS} G</b>(사이트에 안 들어와도 자동으로 쌓여요)</li>
        <li>매일 <b>출석 ${MK.ATT} G</b>, ${MK.STREAK}일 연속마다 +${MK.STREAK_BONUS} G</li>
        <li><b>복귀 보상</b>: ${MK.BACK[0]}일 이상 안 들어왔다가 출석하면 지난 날 × ${MK.BACK[1]} G(최대 ${MK.BACK[2]} G)</li>
        <li>주식 배당·은행 이자·정기예금·경매 판매로도 늘어요</li></ul>
      <h3>🔒 지갑 · PIN</h3><ul>
        <li>돈을 쓸 때(구매·입찰·은행·주식·라인 추첨)는 <b>가챠 PIN</b>으로 지갑을 열어요. ${MK.UNLOCK / 60e3}분 동안 아무것도 안 하면 다시 잠겨요</li>
        <li>'쓸 수 있는 돈' = 가진 돈 − 지금 최고가로 입찰 중인 돈</li></ul>
      <h3>🛍️ 상점</h3><ul>
        <li>이름 아이콘 · 브랜드 아이콘 · 이름 색 · 카드 테두리(영구, 언제든 바꿔 달기) · 칭호권 · 라이벌권 · 승률 초기화권 · 확성기 · 라인 우선 고정권</li>
        <li>가격 = 기준가 × <b>시세 지수</b>(모두의 재산 중앙값에 따라 ${MK.IDX_MIN}~${MK.IDX_MAX}, 지금 ${k.toFixed(2)})</li>
        <li><b>한정판</b>: 아이콘·이름 색·테두리는 사이트에 <b>딱 1개</b>만 있어요(기준가 ×${MK.UNIQ_X}). 팔리면 SOLD OUT — 주인이 경매에 올릴 때만 살 수 있어요</li>
        <li><b>주간 할인</b>: 매주 월요일 한 분류가 ${Math.round((1 - MK.SALE) * 100)}% 할인 · <b>찜(♡)</b>하면 지갑 띠에 모은 비율이 보여요 · 모으면 <b>수집 배지</b>가 선수 카드에 붙어요</li></ul>
      <h3>🔨 거래장</h3><ul>
        <li>아이템 · 챔피언 · 스킨 · 가챠 조각을 사고팔아요. 동시에 ${MK.LIST_MAX}개, 기간 ${MK.DURS.join('/')}시간</li>
        <li>입찰은 +5%씩, 마감 2분 안에 입찰하면 2분 연장 · 즉시 구매가를 정할 수 있어요</li>
        <li>판매 수수료 ${FEE_TXT} · 한정판이 오르면 채팅에 🔔, 마감 10분 전 ⏰ 알림</li></ul>
      <h3>🏦 은행 · 정기예금</h3><ul>
        <li>은행: 하루 ${pc(MK.BANK_R)} 복리, ${g(MK.BANK_CAP)}까지만 이자 · 언제든 넣고 빼기</li>
        <li>정기예금: ${MK.FD.map(([d, r]) => `${d}일 +${pc(r)}`).join(' · ')}(만기에 한 번) · 원금 합 ${g(MK.FD_CAP)}·동시에 ${MK.FD_MAX}개 · <b>중도 해지는 원금만</b></li></ul>
      <h3>📈 주식</h3><ul>
        <li>선수마다 'ㅇㅇ코인'(처음 ${g(MK.BASE)}). 값은 <b>매시 정각</b>에 바뀌고 보통 ±1% 안팎, 한 시간 최대 ±${MK.LIM * 100}%</li>
        <li><b>경기 연동</b>: 이긴 판 +${MK.G_WIN * 100}% · <b>진 판 −${MK.G_LOSS * 100}%</b>. 값은 기준값(최근 ${MK.FORM_N}판 승률: 30% ${fairWr(0.3).toLocaleString()} · 50% 1,000 · 70% ${fairWr(0.7).toLocaleString()}) 쪽으로 천천히 끌려가요. ${MK.IDLE}일 넘게 경기가 없으면 기준값 1,000</li>
        <li>가끔 악재 −5~10% · 호재 +3~6%, 아주 가끔 <b>🚀 급등 / 💥 급락 ±12~15%</b>(채팅 알림)</li>
        <li><b>배당</b>: 선수가 이길 때마다 1주당 값의 ${pc(MK.DIV_R)} · <b>내 종목은 살 수 없어요</b>(가진 건 팔 수 있음)</li>
        <li><b>상장폐지</b>: ${g(MK.DL)} 아래로 떨어지면 <b>가진 주식이 모두 사라져요</b>(종목은 ${g(MK.BASE)}로 새로 시작)</li>
        <li>수수료 살 때 ${pc(MK.BUY_FEE)} · 팔 때 ${pc(MK.SELL_FEE)} · 같은 종목은 한 시간에 한 번 · 산 금액 합 ${g(MK.STK_CAP)}까지</li></ul>
      <h3>🎲 라인 지원 · 추첨 확률 상승권</h3><ul>
        <li>상점의 <b>추첨 상승권 뽑기</b>: 한 번 ${g(LBX.P)} · 꽝 ${Math.round(LBX.MISS * 100)}% · ${LBT.map((t) => `${t.g}(×${t.w}) ${+(t.r * 100).toFixed(1)}%`).join(' · ')}</li>
        <li>상승권은 상점에서 팔지 않아요 — <b>뽑기로 얻거나 거래장에서 사고팔아요</b></li>
        <li>라인 지원 창에서 한 장 쓰면 지망 라인이 몰려 추첨할 때 <b>내 추첨 가중치 ×(등급)</b> — 2명이 한 자리면 50% → ${LBT.map((t) => `${Math.round((t.w / (t.w + 1)) * 100)}%`).join(' · ')}. 추첨이 없으면 돌려받아요 · 모두에게 🎲로 보여요</li>
        <li><b>1지망 보정</b>: 1지망 추첨에서 떨어질 때마다 다음 1지망 가중치 +50%(최대 ×2.5), 상승권과 곱해져요</li>
        <li><b>라인 우선 고정권</b>(상점, 지금 ${lane ? g(priceOf(lane, k)) : '—'}): 추첨 없이 그 라인에 바로 들어가요(1장 소모)</li></ul>
      <h3>📅 시즌</h3><ul><li>시즌이 바뀌어도 돈·물건·은행·예금·주식은 <b>그대로 이어져요</b>(초기화 없음)</li></ul>
    </div>
    <label class="mkg-ok"><input type="checkbox" id="mkg-ck"> <span>위 내용을 <b>모두 확인했어요</b></span></label>
    <div class="row npp-b"><button class="btn" data-a="mkgClose" disabled>닫기</button><button class="btn pri" data-a="mkgGo" disabled>시장 가 보기</button></div></div>`;
}
// ---------- 접속할 때 뜨는 창(app.js): 1,000 G 지급 공지 · 출석 바로가기 ----------
const GIFT = MKGIFT[MKGIFT.length - 1];
export function giftSeen() {
  try { if (localStorage.getItem('naejeon:gift:' + GIFT.id)) return true; } catch {}
  const pid = me(); return !!pid && S.store.data.players?.[pid]?.gft === GIFT.id;
}
export function giftDone() {
  try { localStorage.setItem('naejeon:gift:' + GIFT.id, '1'); } catch {}
  const pid = me(); if (pid) S.store.patch('players', pid, { gft: GIFT.id }).catch(() => {});
}
export const giftHTML = () => `<div class="np-pop mk-pop mk-gift lock"><div class="mkp-top"><span class="mkp-coin">G</span></div><small class="npp-k">NOTICE · 운영 공지</small>
  <h2>개인 돈 <b class="mono">${GIFT.v.toLocaleString()} G</b> 지급</h2>
  <p class="mkgf-lead">모든 선수에게 <b>${GIFT.v.toLocaleString()} G</b>를 드렸어요. 시장 <b>내 지갑</b>의 보유 현금에 이미 들어가 있어요.</p>
  <ul class="mkgf-list">
    <li><span>📅</span><div><b>출석 보상 ${MK.ATT} G</b><small>하루 한 번 · ${MK.STREAK}일 연속마다 +${MK.STREAK_BONUS} G</small></div></li>
    <li><span>🎲</span><div><b>추첨 확률 상승권 뽑기</b><small>시장 상점 · 한 번 ${LBX.P.toLocaleString()} G · 꽝 ${Math.round(LBX.MISS * 100)}% · 하·중·상·극 4등급</small></div></li>
    <li><span>🔨</span><div><b>상승권은 거래장에서 사고팔아요</b><small>상점에선 안 팔아요 · 라인 지원 창에서 한 장 쓰면 몰려서 추첨할 때 가중치가 올라가요</small></div></li>
    <li><span>✋</span><div><b>라인 지원 '돈 걸기'는 끝났어요</b><small>이미 걸어 둔 돈은 그 판에만 쓰이고, 추첨이 없으면 돌려받아요</small></div></li>
  </ul>
  <div class="row npp-b"><button class="btn pri" data-a="giftOk">확인</button></div></div>`;
// 오늘 아직 출석 안 했으면 { s(이어지는 연속 일수) } · 했거나 알 수 없으면 null(지갑 문서 한 번만 읽음)
export async function attPending(pid) {
  if (!live() || !pid) return null;
  const w = await S.store.get('wallet', pid).catch(() => undefined); if (w === undefined) return null;
  const a = w?.att || {}, d = dayNo(); if (+a.d === d) return null;
  return { s: +a.d === d - 1 ? (+a.s || 0) + 1 : 1, back: backOf(a).back };
}
export const attHTML = (o) => { const got = MK.ATT + (o.s % MK.STREAK === 0 ? MK.STREAK_BONUS : 0);
  return `<div class="np-pop mk-pop mk-attp"><div class="mkp-top"><span class="mkp-coin">✓</span></div><small class="npp-k">DAILY · 출석 체크</small>
  <h2>오늘 출석하고 <b class="mono">${got.toLocaleString()} G</b> 받기</h2>
  <p class="mkgf-lead">${o.s > 1 ? `<b>${o.s}일 연속</b> 출석이에요. ` : ''}${MK.STREAK}일 연속마다 +${MK.STREAK_BONUS} G${o.back ? ` · 오랜만이라 <b>복귀 보상 +${o.back} G</b>` : ''}</p>
  <div class="row npp-b"><button class="btn ghost" data-a="close">나중에</button><button class="btn pri" data-a="attPopGo">✓ 출석하기</button></div></div>`; };
