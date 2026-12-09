// 시장(#/market 내 지갑 · #/mshop 상점 · #/mauc 거래장 · #/mbank 은행 · #/mstock 주식). 관리자가 열기 전에는 '준비 중'(관리자는 미리 보기)
// ── 돈(골드, G) ──────────────────────────────────────────────────────────────────────────────────────────
//  · 보유 현금 = 경기 수입(시장을 처음 연 시각 openAt 이후 경기: 승 WIN · 패 LOSS, 저장 안 함 — 경기 기록에서 계산)
//               + 지갑 증감 wallet/{선수}.adj(출석·구매·은행·주식·관리자 조정, 거래로 바뀜)
//               + 거래장 정산 대기(끝난 경매 중 아직 지갑에 반영하지 않은 판매 대금 + / 낙찰 대금 −)
//  · 쓸 수 있는 돈 = 보유 현금 − 지금 최고가로 입찰 중인 금액(다른 사람이 더 높게 부르면 바로 풀림)
//  · 돈을 쓰는 일(구매·입찰·등록·은행·주식·아이템 사용)은 본인 PIN(가챠와 같은 PIN)으로 지갑을 연 뒤에만. 10분 동안 아무것도 안 하면 다시 잠김
//  · 친구끼리 쓰는 잠금 수준(브라우저가 직접 저장)이라 개발자 도구로는 우회할 수 있다. 관리 > 시장에서 잔액을 고칠 수 있다
// ── 데이터 ─────────────────────────────────────────────────────────────────────────────────────────────
//  wallet/{선수} = { pid, adj, att{d(마지막 출석 날 번호), s(연속), n(누적)}, inv{아이템키:개수}, bank{a(원금+이자), d(정산한 날 번호)},
//                   stk{선수:{q(주), c(산 금액 합)}}, sth{선수: 마지막으로 사고판 시(時) 번호}, done{경매id:날}(정산 반영), rcv{경매id:날}(물건 받음),
//                   esc{경매id:{it,at}}(등록하려고 꺼낸 물건 — 경매 문서가 생기면 지움, 안 생기면 3분 뒤 되돌림), log[최근 100],
//                   sr{p(주식 실현 손익 합), c(판 주식의 산 금액 합)}(2026-12-09부터), snd{d(날 번호), v(그날 보낸 G 합)}, gin{보내기id: 날}(받은 G 두 번 안 받기) }
//  mkt/ord = { o{주문id: {by, k(상승권 키), p(1장당 최대 가격), n(남은 장 수), q(처음 장 수), f(산 장 수), fv(쓴 돈), at, st('open'|'done'|'cancel'), end}} } — 상승권 구매 주문(2026-12-09)
//  mknt/{선수} = 시장 알림(js/mknote.js)
//  mlist/{경매id} = { at, by(판매자), it{k:item|champ|skin|shard, id, n, name, c, num, tier, e, img}, start, buy(0 = 즉시 구매 없음), end,
//                    bid{p,v,at}|null, nb(입찰 수), bh[최근 10], st('open'|'cancel'), bought{p,v,at}|null, ann(채팅 알림 했음), got(물건 전달함),
//                    fin(양쪽 정산·전달 끝), upto(끝난 뒤 7일까지만 구독: 진행 중은 아주 큰 수), deleted:false }
//  가챠 물건(챔피언·스킨·조각)은 gacha/{선수}에서 꺼내고 넣는다(mkEsc·mkRcv 표시로 두 번 넣지 않음)
//  mkt/stock = { h(마지막으로 값을 정한 시 번호), px{선수:값}, dps{선수: 1주당 누적 배당}, ap{경기id: 반영한 시 번호}(최근 7일), dl{선수:{n(상장폐지 횟수), h, p(폐지 때 값), dps}}, at }
//              sx[최근 급등·급락 10{id,h,r}]
//              wallet.stk[선수].e = 산 때의 상장폐지 횟수 — dl.n 과 다르면 폐지 전 주식(가치 0, 시장 화면에서 지움) — 그 시각 이후 처음 시장을 연 사람이 한 시간씩 정한다
//  mkh/stock = { h, hist{선수:[최근 168시간]}, vol{선수:{시번호:주}}, tr[최근 체결 30{id,t:b|s,q,p,at,by}] } — 차트용(주식 화면에서만 구독, 2026-12-08 mkt/stock에서 나눔)
//  mkt/uniq = { sold{아이템: 산 선수} } · mkt/shop = { d, sold{} } · wallet.fd{id:{a,at,days,r}}(정기예금) · wallet.wish(목표 상품) · players.mk.bd[](수집 배지)
//  meta/settings.market.ov{아이템:{p(바꾼 기준가), off}} · .sale(''=자동 · 분류 · 'off')
//  라인 추첨에 돈 걸기(board.js, 2026-12-09 끝 — 걸려 있던 판의 정산·환불만 남음): meta/board.bid{선수: G} · wallet.lbh(판 id)·lbv(맡긴 G) · wallet.lpd{판 id: 날}
//  추첨 상승권(core.js LBT): wallet.inv.{lb1,lb,lb2,lb3} · 뽑기 mkLbx(LBX.P G, 꽝 90%) · 쓰면 meta/board.boost{선수: 키} + wallet.lbh(판)·lbk(키)
//  1,000 G 지급(core.js MKGIFT): 저장하지 않고 money()에서 더함 · 공지 확인은 localStorage naejeon:gift:id · players.gft
//  meta/mkicons = { list[{id, n, img(64px PNG data URL), p, off, at}] } — 관리자가 올린 이름 아이콘(사이트 어디서나 이름 옆에 보여서 meta에 둔다)
//  players/{선수}.mk = { ic(이름 아이콘), nc(이름 색), fr(카드 테두리), t·tu(칭호·끝), rv·ru(라이벌·끝) } — 모두에게 보이는 꾸미기
//  meta/settings.market = { open, at, openAt(처음 연 시각 = 수입 계산 시작), by }
import { loginId, S, page, act, esc, refresh, toast, ic, modal, closeModal, mh, settings, needAdmin, isAdmin, uid, fmtDT, xnow, loadChamps, pickPlayer, gname, burst, MKBD, MKGUIDE_V, LBT, LBX, lbtOf, lbtName, MKGIFT, MKINC, SHARD_G, xevG, XEV } from './core.js';
import { pinHash } from './gacha.js';
import { sysChat } from './social.js';
import { ntPush, ntList, ntRead, ntUnread, NT_KIND } from './mknote.js';

// ---------- 규칙(숫자) ----------
export const MK = {
  WIN: MKINC.WIN, LOSS: MKINC.LOSS, ATT: 100, STREAK: 7, STREAK_BONUS: 25, // 승 50 · 패 15 · 출석 100(7일 연속마다 +25) — 2026-12-09 출석 10 → 100
  REF: 1500, IDX_MIN: 0.9, IDX_MAX: 1.8, // 시세 지수 = 0.9 + 0.1 × (평균 총재산 ÷ 1,500), 0.9~1.8
  FEE: 0.05, LIST_MAX: 5, DURS: [12, 24, 48], SNIPE: 2 * 60e3, MIN_START: 10, // 경매: 판매 수수료 5% · 동시에 5개 · 마감 2분 안 입찰은 2분 연장
  BANK_R: 0.002, BANK_CAP: 20000, // 은행: 하루 0.2%(복리), 이자는 2만 G까지만
  BASE: 1000, LIM: 0.1, BUY_FEE: 0.005, SELL_FEE: 0.007, STK_CAP: 10000, HIST: 168, // 주식: 시작 1,000 · 한 시간 ±10% 상한·하한(보통 ±1% 안팎) · 수수료 0.5%/0.7% · 산 금액 합 1만 G까지
  G_WIN: 0.04, G_LOSS: 0.05, FORM: 2, FORM_UP: 1.5, FAIR: [400, 1600], FORM_N: 20, IDLE: 30, DIV_R: 0.0015, DL: 300, // 주가-경기 연동(2026-12-09 위험 키움): 이긴 판 +4% · 진 판 −5%(다음 정각에) · 기준값 = 1,000 × (1 + k × (최근 20판 승률 − 0.5)), k = 50% 아래 2 · 위 1.5(30% → 600 · 70% → 1,300), 400~1,600, 마지막 경기 30일 넘으면 1,000 · 이기면 1주당 값의 0.15% 배당 · 300 G 아래로 떨어지면 상장폐지
  SHOCK_P: 1 / 1440, SHOCK: [0.12, 0.15], // 급등·급락: 종목마다 한 시간에 1/1,440 확률(24종목이면 평균 2.5일에 한 번) · 그 시간만 ±10% 상한 없이 ±12~15%(반반) · 채팅 알림
  BACK: [7, 5, 150], // 복귀 보상: 마지막 출석(처음이면 시장 연 날) 뒤 7일 이상 지나 출석하면 지난 날 × 5 G(최대 150 G)
  FD: [[7, 0.02], [30, 0.1]], FD_CAP: 10000, FD_MAX: 3, // 정기예금: 7일 +2% · 30일 +10%(만기에 한 번) · 합계 1만 G · 동시에 3개 · 중도 해지는 원금만
  UNIQ_X: 1.5, SALE: 0.8, FEE_T: [[10000, 0.05], [30000, 0.07], [Infinity, 0.1]], // 한정판 기준가 ×1.5 · 주간 할인 20% · 경매 수수료 구간별(1만까지 5% · 1만~3만 7% · 3만 넘는 부분 10%)
  UNLOCK: 10 * 60e3,
};
const H_MS = 3600e3, D_MS = 864e5;
const dayNo = (t = xnow()) => Math.floor((t + 9 * H_MS) / D_MS); // 한국 날짜 번호
const hrNo = (t = xnow()) => Math.floor(t / H_MS);
const G = (v) => `<b class="mono">${Math.floor(+v || 0).toLocaleString()}</b><small class="gu">G</small>`;
const gtxt = (v) => `${Math.floor(+v || 0).toLocaleString()} G`;
const nameOf = (pid) => S.st?.P[pid]?.name || S.store.data.players?.[pid]?.name || '?';
const cfg = () => settings().market || {};
export const mkOpen = () => !!cfg().open;
const live = () => mkOpen() && !!+cfg().openAt;
const me = () => loginId();
const W = () => S.store.data.wallet || {};
const wal = (pid) => W()[pid] || null;
const blankW = (pid) => ({ pid, adj: 0, att: {}, inv: {}, bank: { a: 0, d: 0 }, stk: {}, sth: {}, done: {}, rcv: {}, esc: {}, log: [], deleted: false });
const LST = () => Object.values(S.store.data.mlist || {}).filter((l) => l && !l.deleted && l.it);
const LOG_MAX = 100; // 지갑 기록은 최근 100개(2026-12-09 40 → 100: 이번 주 요약·이번 주 번 돈 순위가 이 기록으로 계산)
const logPush = (w, e) => [{ at: Date.now(), ...e }, ...(w.log || [])].slice(0, LOG_MAX);
const prune = (m, keep = 60) => { const d = dayNo(), o = {}; for (const [k, v] of Object.entries(m || {})) if (d - (+v || 0) <= keep) o[k] = v; return o; };

// ---------- 상점 물건 ----------
const ICONS = [['crown', '👑', '왕관'], ['fire', '🔥', '불꽃'], ['sword', '⚔️', '쌍검'], ['dragon', '🐉', '용'], ['gem', '💎', '보석'], ['moon', '🌙', '초승달'], ['star', '⭐', '별'], ['clover', '🍀', '행운']];
const COLORS = [['gold', '금빛'], ['ice', '서리'], ['blood', '핏빛'], ['jade', '비취'], ['aurora', '오로라']];
const FRAMES = [['ink', '묵향', '먹으로 그린 듯한 검은 테두리와 붓 자국'], ['gold', '황금', '두꺼운 금박 테두리와 은은한 광택'], ['jade', '청룡', '비취빛 테두리와 흐르는 빛'], ['blaze', '적염', '붉은 불꽃이 일렁이는 테두리'], ['frost', '빙결', '서리가 내려앉은 하늘빛 테두리']];
// 브랜드 아이콘(사용자가 준 로고 그림을 잘라 img/mk/b/{id}.webp, 96px): [id, 이름, 작은 분류]. 값은 분류별(BR_P), 명품은 LUXURY
const BRANDS = [["mcd","맥도날드","food"],["sbux","스타벅스","food"],["kfc","KFC","food"],["bk","버거킹","food"],["dom","도미노피자","food"],["ph","피자헛","food"],["coke","코카콜라","food"],["pepsi","펩시","food"],["rb","레드불","food"],["mon","몬스터","food"],["nike","나이키","fash"],["adi","아디다스","fash"],["puma","퓨마","fash"],["uq","유니클로","fash"],["zara","자라","fash"],["hm","H&M","fash"],["tnf","노스페이스","fash"],["apple","애플","tech"],["goog","구글","tech"],["ms","마이크로소프트","tech"],["sam","삼성","tech"],["tsla","테슬라","tech"],["bmw","BMW","tech"],["benz","벤츠","tech"],["audi","아우디","tech"],["hd","할리데이비슨","tech"],["yt","유튜브","app"],["dc","디스코드","app"],["twch","트위치","app"],["nflx","넷플릭스","app"],["spot","스포티파이","app"],["amus","애플 뮤직","app"],["steam","스팀","app"],["epic","에픽게임즈","app"],["ps","플레이스테이션","game"],["xbox","엑스박스","game"],["nsw","닌텐도 스위치","game"],["razer","레이저","game"],["lol","리그 오브 레전드","game"],["val","발로란트","game"],["mc","마인크래프트","game"],["rblx","로블록스","game"],["nasa","NASA","fun"],["spx","스페이스X","fun"],["planet","행성","fun"],["amog","어몽어스","fun"],["rocket","로켓","fun"],["cat","하얀 고양이","fun"],["doge","도지","fun"],["pepe","페페","fun"],["gucci","구찌","lux"],["lv","루이비통","lux"],["chanel","샤넬","lux"],["prada","프라다","lux"],["dior","디올","lux"],["rolex","롤렉스","lux"]];
const BR_P = { food: 6000, fash: 7000, app: 7500, game: 8000, fun: 6500, tech: 9000, lux: 15000 };
const BSHOP = BRANDS.map(([id, n, c]) => ({ k: 'ic:b_' + id, cat: 'b_' + c, n: `${n} 아이콘`, img: `img/mk/b/${id}.webp`, p: id === 'rolex' ? 20000 : BR_P[c], lux: c === 'lux', d: `이름 옆에 ${n} 로고가 붙어요(영구 · 언제든 바꿔 달기)` }));
export const SHOP = [
  ...ICONS.map(([k, e, n]) => ({ k: 'ic:' + k, cat: 'icon', n: `${n} 아이콘`, e, p: 3500, d: `이름 옆에 ${e} 가 붙어요(영구 · 언제든 바꿔 달기)` })),
  ...COLORS.map(([k, n]) => ({ k: 'nc:' + k, cat: 'color', n: `이름 색 · ${n}`, e: '🖋️', p: 4500, d: `사이트 곳곳의 내 이름이 ${n} 색으로 보여요(영구 · 바꿔 달기)` })),
  ...FRAMES.map(([k, n, d]) => ({ k: 'fr:' + k, cat: 'frame', n: `카드 테두리 · ${n}`, e: '🖼️', p: 5000, d: `내 선수 카드에 ${d}(영구 · 바꿔 달기)` })),
  { k: 'lane', cat: 'battle', n: '라인 우선 고정권', e: '📌', p: 40000, d: "라인 지원 창의 '📌 우선 고정권'으로 써요. 그 라인에 이미 2명이 고정했어도 추첨 없이 들어가요(1장 소모 · 되돌릴 수 없음)" },
  ...LBT.map((t) => ({ k: t.k, cat: 'battle', off: true, gx: true, n: lbtName(t), e: '🎲', p: Math.round(LBX.P / t.r / 100) * 100, d: `상점 '추첨 상승권 뽑기'에서만 나와요(거래장에서 사고팔 수 있음). 라인 지원 창에서 쓰면 지망 라인이 몰려 추첨할 때 뽑힐 가중치 ×${t.w}(1지망 보정과 곱함 · 모두에게 🎲로 보임). 추첨이 없으면 돌려받아요` })),
  { k: 'rival', cat: 'battle', n: '라이벌권', e: '⚔️', p: 4000, d: '라이벌 한 명을 14일 동안 지정해요. 상대 팀으로 만나면 팀 구성 화면에 라이벌 매치 연출이 나와요' },
  { k: 'wr', cat: 'battle', n: '승률 초기화권', e: '♻️', p: 6000, d: '내 승률만 0판부터 다시 계산해요(경기 기록·판수·MMR·라인 점수는 그대로)' },
  { k: 'title', cat: 'chat', n: '칭호권', e: '🏷️', p: 4000, d: '원하는 칭호(8자까지)를 30일 동안 선수 카드와 채팅 이름 옆에 달아요' },
  { k: 'mega', cat: 'chat', n: '확성기', e: '📣', p: 1200, d: '채팅에 금빛 확성기 메시지를 한 번 띄워요(60자까지)' },
];
// 상점 분류(앞으로 물건이 늘면 여기에 칸만 추가): [큰 분류, 이름, [[작은 분류(cat), 이름]]]
const TREE = [['name', '이름 꾸미기', [['icon', '기본 아이콘'], ['special', '특별 아이콘'], ['color', '이름 색']]], ['brand', '브랜드 아이콘', [['b_lux', '명품'], ['b_tech', '테크·자동차'], ['b_game', '게임'], ['b_app', '앱·플랫폼'], ['b_fash', '패션'], ['b_food', '음식·음료'], ['b_fun', '우주·밈']]], ['card', '카드 꾸미기', [['frame', '카드 테두리']]], ['battle', '내전 아이템', [['battle', '라인·라이벌·기록']]], ['chat', '채팅·칭호', [['chat', '확성기·칭호']]]];
const CAT_N = Object.fromEntries(TREE.flatMap(([, , subs]) => subs));
const GRP_OF = Object.fromEntries(TREE.flatMap(([g, , subs]) => subs.map(([c]) => [c, g])));
const tierOf = (x) => (x.lux ? 'lux' : x.p >= 7000 ? 'epic' : x.p >= 4500 ? 'rare' : 'com');
const TIER_LB = { lux: 'LUXURY', epic: '영웅', rare: '희귀', com: '일반' };
const customIcons = () => (S.store.data.meta?.mkicons?.list || []).filter((x) => x && x.id && x.img);
const ovOf = (k) => cfg().ov?.[k] || null; // 관리자가 바꾼 기준가·판매 중지(관리 > 시장)
const allShop = () => [...SHOP.slice(0, ICONS.length), ...BSHOP, ...customIcons().map((x) => ({ k: 'ic:c_' + x.id, cat: 'special', n: `${x.n} 아이콘`, img: x.img, p: +x.p || 4000, d: '관리자가 만든 특별 아이콘 · 이름 옆에 붙어요(영구 · 바꿔 달기)', off: !!x.off, custom: true })), ...SHOP.slice(ICONS.length)].map((x) => (ovOf(x.k)?.off ? { ...x, off: true } : x));
const shopBy = (k) => allShop().find((x) => x.k === k);
const perm = (k) => /^(ic|nc|fr):/.test(k);
const slotOf = (k) => k.slice(0, 2); // ic · nc · fr
const smImg = (u) => (/^img\/mk\/b\/[a-z0-9]+\.webp$/.test(u) ? u.replace('img/mk/b/', 'img/mk/b/s/') : u); // 브랜드 로고 작은 판(40px, 이름 옆·미리 보기용)
const artItem = (x, cls = '') => `<span class="mk-art ${cls}">${x?.img ? `<img src="${esc(cls === 'xs' ? smImg(x.img) : x.img)}" alt="" width="40" height="40" loading="lazy" decoding="async">` : `<i>${x?.e || '📦'}</i>`}</span>`;

// ---------- 시세 지수(돈이 있는 사람들의 총재산 중앙값) ----------
// 2026-12-08: 평균 → 중앙값. 몇 명이 부자가 돼도 모두의 가격이 같이 오르지 않게. 돈이 0인 사람(시장을 안 쓰는 사람)은 빼고 센다
export const median = (a) => { const v = [...a].sort((x, y) => x - y), n = v.length; return !n ? 0 : n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2; };
export function idx() {
  const v = (S.st?.list || []).map((s) => wealth(s.id).total).filter((t) => t > 0);
  return Math.min(MK.IDX_MAX, Math.max(MK.IDX_MIN, 0.9 + 0.1 * median(v) / MK.REF));
}
// 주간 할인(한국 시간 월요일 0시마다 바뀜): 작은 분류 하나 20% 할인. 관리자가 분류를 고르거나 끌 수 있다(settings.market.sale)
const SALE_CATS = ['color', 'icon', 'frame', 'battle', 'b_food', 'b_fash', 'b_app', 'b_game', 'b_tech', 'b_fun', 'chat', 'b_lux'];
const weekNo = () => Math.floor((dayNo() + 3) / 7); // 1970-01-01은 목요일 → +3 하면 월요일마다 바뀜
export const saleCat = () => { const v = cfg().sale; if (v === 'off') return ''; return v && SALE_CATS.includes(v) ? v : SALE_CATS[weekNo() % SALE_CATS.length]; };
const saleLeft = () => (weekNo() + 1) * 7 - 3 - dayNo(); // 다음 월요일까지 남은 날(1~7)
// 하루 판매 한도(접속자 통틀어, 한국 날짜): mkt/shop = { d(날 번호), sold{아이템:개수} }
const soldToday = (k) => { const s = S.store.data.mkt?.shop; return s && +s.d === dayNo() ? +s.sold?.[k] || 0 : 0; };
const capLeft = (x) => (x.cap ? Math.max(0, x.cap - soldToday(x.k)) : Infinity);
const capTake = (k, cap) => S.store.tx('mkt', 'shop', (r) => { const d = dayNo(), sold = r && +r.d === d ? { ...(r.sold || {}) } : {}; if ((+sold[k] || 0) >= cap) throw new Error('오늘 판매 수량이 모두 팔렸어요. 내일(한국 자정) 다시 들어와요'); sold[k] = (+sold[k] || 0) + 1; return { ...(r || {}), d, sold }; });
const capBack = (k) => S.store.tx('mkt', 'shop', (r) => (r && +r.d === dayNo() && +r.sold?.[k] > 0 ? { ...r, sold: { ...r.sold, [k]: +r.sold[k] - 1 } } : null)).catch(() => {});
const baseP = (x) => { const o = ovOf(x.k); return o && +o.p > 0 ? +o.p : x.p; };
const onSale = (x) => !!saleCat() && x.cat === saleCat();
// 가격 = 기준가(관리자가 바꿨으면 그 값) × 한정판 1.5 × 주간 할인 0.8 × 시세 지수, 10 G 단위
const priceOf = (x, k = idx(), sale = true) => Math.max(10, Math.round((baseP(x) * (perm(x.k) ? MK.UNIQ_X : 1) * (sale && onSale(x) ? MK.SALE : 1) * k) / 10) * 10);

// ---------- 돈 계산 ----------
export const giftSum = () => (live() ? MKGIFT.reduce((a, g) => a + (xnow() >= g.at ? g.v : 0), 0) : 0); // 모두에게 준 돈(저장 안 함)
let INC = { st: null, at: 0, m: {} };
export function income(pid) {
  const at = +cfg().openAt || 0;
  if (INC.st !== S.st || INC.at !== at) {
    INC = { st: S.st, at, m: {} };
    if (at) for (const m of S.st.matches) {
      if (m.at < at || !m.winner) continue;
      for (const side of ['blue', 'red']) for (const id of m[side]) { const r = (INC.m[id] ||= { w: 0, l: 0 }); m.winner === side ? r.w++ : r.l++; }
    }
  }
  const r = INC.m[pid] || { w: 0, l: 0 };
  return { ...r, v: r.w * MK.WIN + r.l * MK.LOSS };
}
// 경매 상태: open(진행 중) · sold(팔림, p = 산 사람, v = 값) · back(유찰·취소, 물건은 판매자에게)
export function lstate(l, now = xnow()) {
  if (l.bought) return { k: 'sold', p: l.bought.p, v: +l.bought.v, now: true };
  if (l.st === 'cancel') return { k: 'back' };
  if (now >= +l.end) return l.bid ? { k: 'sold', p: l.bid.p, v: +l.bid.v } : { k: 'back' };
  return { k: 'open' };
}
// 경매 수수료: 2026-12-08부터 올린 경매(fv 2)는 구간별(1만까지 5% · 1만~3만 7% · 3만 넘는 부분 10%), 그 전 경매는 5% 그대로
export const progFee = (v) => { let f = 0, lo = 0; for (const [hi, r] of MK.FEE_T) { if (v > lo) f += (Math.min(v, hi) - lo) * r; lo = hi; } return Math.floor(f); };
const FEE_TXT = '1만 G까지 5% · 1만~3만 7% · 3만 넘는 부분 10%';
const feeOf = (l, v) => (+l.fv >= 2 ? progFee(v) : Math.floor(v * MK.FEE));
// 구매 주문(mkt/ord): 열린 주문은 1장당 가격 × 남은 장 수만큼 돈을 묶는다(입찰처럼 쓸 수 있는 돈에서 빠짐)
const ordDoc = () => S.store.data.mkt?.ord?.o || {};
const ORDS = () => Object.entries(ordDoc()).map(([id, o]) => ({ id, ...o })).filter((o) => o.st === 'open' && +o.n > 0 && o.by && lbtOf(o.k));
const ordHold = (pid) => ORDS().filter((o) => o.by === pid).reduce((a, o) => a + +o.p * +o.n, 0);
export function money(pid) {
  const w = wal(pid) || {}, done = w.done || {}, now = xnow();
  let pend = 0, hold = 0;
  for (const l of LST()) {
    const s = lstate(l, now);
    if (s.k === 'open') { if (l.bid?.p === pid) hold += +l.bid.v; continue; }
    if (s.k === 'sold' && !done[l.id]) { if (l.by === pid) pend += s.v - feeOf(l, s.v); if (s.p === pid) pend -= s.v; }
  }
  const ordH = ordHold(pid); hold += ordH;
  const inc = income(pid).v, gift = giftSum(), cash = inc + gift + (+w.adj || 0) + pend;
  return { inc, gift, adj: +w.adj || 0, pend, hold, ordH, cash, avail: cash - hold };
}
export function bankVal(b, d = dayNo()) {
  let a = +b?.a || 0; if (a <= 0) return 0;
  const n = Math.min(3650, Math.max(0, d - (+b.d || d)));
  for (let i = 0; i < n; i++) a += Math.min(a, MK.BANK_CAP) * MK.BANK_R;
  return Math.floor(a * 100) / 100;
}
const stockDoc = () => S.store.data.mkt?.stock || null;
const px = (id) => +stockDoc()?.px?.[id] || MK.BASE;
// 상장폐지: dl[선수].n 이 늘면 그 전에 산 주식(stk.e 가 다름)은 가치 0. 보유 계산은 모두 stkOf 를 거친다
const epOf = (id) => +stockDoc()?.dl?.[id]?.n || 0;
const aliveS = (id, s) => (+s?.e || 0) === epOf(id);
const stkOf = (w) => Object.fromEntries(Object.entries(w?.stk || {}).filter(([id, s]) => +s?.q > 0 && aliveS(id, s)));
// 정기예금: wallet.fd{id:{a(원금), at(넣은 시각), days, r(만기 이율)}} — 만기가 되면 원금+이자를 현금으로(시장 화면에서 자동), 중도 해지는 원금만
const fdDue = (x) => +x.at + +x.days * D_MS;
const fdVal = (x, now = xnow()) => (now >= fdDue(x) ? r2(+x.a * (1 + +x.r)) : +x.a);
const fdList = (w) => Object.entries(w?.fd || {}).map(([id, x]) => ({ id, ...x })).filter((x) => +x.a > 0);
export function wealth(pid) {
  const w = wal(pid) || {}, m = money(pid), bank = bankVal(w.bank);
  const stock = Object.entries(stkOf(w)).reduce((a, [id, s]) => a + (+s.q || 0) * px(id), 0);
  const fd = fdList(w).reduce((a, x) => a + fdVal(x), 0);
  return { ...m, bank, stock, fd, total: m.cash + bank + stock + fd };
}

// ---------- 지갑 잠금(PIN) ----------
const U = { until: 0, pid: '' };
const unlocked = () => U.pid === me() && U.until > Date.now();
async function unlock() {
  const pid = me(); if (!pid) { toast('로그인한 선수만 쓸 수 있어요'); return false; }
  if (unlocked()) { U.until = Date.now() + MK.UNLOCK; return true; }
  const g = await S.store.get('gacha', pid).catch(() => null);
  if (!g?.pinHash) { toast('본인 PIN이 아직 없어요. 다시 로그인해 PIN을 정해 주세요'); return false; }
  return new Promise((res) => {
    let help = true; try { help = !localStorage.getItem('naejeon:mkpinhelp'); } catch {}
    const el = modal(`${mh('지갑 열기')}${help ? `<div class="mk-pinhelp">${ic('lock')}<div><b>왜 PIN을 물어보나요?</b><p>돈을 쓰는 일(구매·입찰·은행·주식)은 본인만 할 수 있게 한 번 더 확인해요. 한 번 열면 <b>10분 동안</b>은 다시 묻지 않고, 그냥 둘러보기·출석·찜은 PIN 없이 돼요.</p></div></div>` : ''}<p class="mut"><b>${esc(nameOf(pid))}</b>님의 PIN(로그인·가챠와 같은 PIN)을 넣으면 10분 동안 지갑을 쓸 수 있어요.</p><form class="row" id="mkpin"><input class="inp grow" id="mkpin-i" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="본인 PIN" aria-label="본인 PIN"><button class="btn pri">열기</button></form>`, 'mk-sheet');
    el.querySelector('#mkpin-i').focus();
    let done = false; const fin = (v) => { if (!done) { done = true; res(v); } };
    new MutationObserver((_, ob) => { if (!document.getElementById('mkpin')) { ob.disconnect(); fin(false); } }).observe(document.getElementById('modal'), { childList: true });
    el.querySelector('#mkpin').addEventListener('submit', async (e) => {
      e.preventDefault();
      const h = await pinHash(pid, el.querySelector('#mkpin-i').value.trim());
      if (h !== g.pinHash) return toast('PIN이 맞지 않아요');
      U.pid = pid; U.until = Date.now() + MK.UNLOCK; try { localStorage.setItem('naejeon:mkpinhelp', '1'); } catch {} fin(true); closeModal(); refresh();
    });
  });
}
// 돈을 쓰는 버튼: 시장이 열렸는지 · 로그인 · PIN 확인 뒤 fn
const B = { busy: false };
async function spend(fn) {
  if (!live()) return toast('시장이 열린 뒤에 할 수 있어요');
  if (!me()) return toast('로그인한 선수만 쓸 수 있어요');
  if (B.busy) return;
  if (!(await unlock())) return;
  B.busy = true;
  try { await fn(me()); } catch (e) { toast(e?.message || '실패했어요'); } finally { B.busy = false; refresh(); }
}
act('mkLock', () => { U.until = 0; refresh(); toast('지갑을 잠갔어요'); });
act('mkUnlock', async () => { if (await unlock()) toast('지갑을 열었어요 (10분)'); });
// 지갑 거래: 지금 쓸 수 있는 돈(지갑 밖 수입·정산·입찰은 지금 화면 값, adj는 거래 안의 최신 값)으로 확인한다
async function wtx(pid, fn) {
  const m = money(pid); let out = null;
  await S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; const base = m.avail - m.adj; out = fn(w, (need) => base + (+w.adj || 0) >= need); return out; });
  return out;
}

// ---------- 출석 ----------
export async function attend() {
  if (!live()) return toast('시장이 열린 뒤에 할 수 있어요');
  const pid = me(); if (!pid) return toast('로그인한 선수만 출석할 수 있어요');
  let got = 0, s = 0, back = 0, away = 0;
  try {
    await S.store.tx('wallet', pid, (w0) => {
      const w = { ...blankW(pid), ...(w0 || {}) }, d = dayNo(), a = w.att || {};
      got = 0; back = 0; if (+a.d === d) return null;
      s = +a.d === d - 1 ? (+a.s || 0) + 1 : 1; got = MK.ATT + (s % MK.STREAK === 0 ? MK.STREAK_BONUS : 0);
      ({ back, away } = backOf(a));
      let log = logPush(w, { k: 'att', v: got, s }); if (back) log = logPush({ log }, { k: 'back', v: back, n: `${away}일 만에` });
      return { ...w, adj: (+w.adj || 0) + got + back, att: { d, s, n: (+a.n || 0) + 1 }, log };
    });
  } catch (e) { return toast('실패: ' + (e.code || e.message)); }
  if (!got) return toast('오늘은 이미 출석했어요');
  toast(back ? `${away}일 만이에요! 출석 +${got} G · 복귀 보상 +${back} G` : `출석 +${got} G · ${s}일 연속${s % MK.STREAK === 0 ? ' (연속 보너스!)' : ''}`);
  const b = document.querySelector('[data-a=mkAtt],[data-a=attPopGo]')?.getBoundingClientRect(); if (b) burst(b.left + b.width / 2, b.top, 40, ['#f6e3a8', '#d9a441', '#fff']);
  return true;
}
act('mkAtt', attend);
const attDone = (pid) => +wal(pid)?.att?.d === dayNo();
// 복귀 보상: 마지막 출석(한 번도 안 했으면 시장을 처음 연 날) 뒤 BACK[0]일 이상 지났으면 지난 날 × BACK[1] G, 최대 BACK[2] G
export function backOf(a, open = +cfg().openAt || xnow()) { const d = dayNo(), away = d - Math.max(+a?.d || 0, dayNo(open)); return { away, back: away >= MK.BACK[0] ? Math.min(MK.BACK[2], away * MK.BACK[1]) : 0 }; }

// ---------- G 보내기(2026-12-09) ----------
// 보내는 사람이 금액 + 수수료 5%를 내고, 받는 사람은 금액을 그대로 받는다(수수료는 사라짐 — 돈이 너무 쌓이지 않게). 한 사람이 하루(한국 날짜)에 보낼 수 있는 합 5,000 G.
// PIN 필요. 보내는 쪽 지갑에서 먼저 빼고(snd: 오늘 보낸 합) 받는 쪽 지갑에 넣는다(gin{보내기id}로 두 번 안 넣음). 넣지 못하면 보낸 쪽에 돌려준다
export const SEND = { FEE: 0.05, DAY: 5000, MIN: 10, MEMO: 30 };
const sentToday = (w) => (+w?.snd?.d === dayNo() ? +w.snd.v || 0 : 0);
export const sendFee = (v) => Math.ceil(v * SEND.FEE);
function sendHTML(pid, to = '') {
  const left = Math.max(0, SEND.DAY - sentToday(wal(pid))), av = Math.floor(money(pid).avail);
  const ps = (S.st?.list || []).filter((p) => p.id !== pid).map((p) => ({ id: p.id, n: nameOf(p.id) })).sort((a, b) => a.n.localeCompare(b.n, 'ko'));
  return `${mh('🎁 G 보내기')}<form id="mksend" class="mk-sendf">
    <label class="fld"><span>받는 사람</span><select class="inp" name="to" required><option value="">선수 고르기</option>${ps.map((p) => `<option value="${esc(p.id)}" ${p.id === to ? 'selected' : ''}>${esc(p.n)}</option>`).join('')}</select></label>
    <label class="fld"><span>보낼 금액 <small class="mut">(${SEND.MIN} G 이상 · 오늘 남은 한도 ${left.toLocaleString()} G)</small></span><input class="inp" name="v" type="number" min="${SEND.MIN}" max="${left}" step="10" inputmode="numeric" placeholder="예: 500" required></label>
    <div class="mk-sendq">${[100, 500, 1000, 3000].filter((v) => v <= left).map((v) => `<button type="button" class="btn ghost xs" data-a="mkSendQ" data-v="${v}">${v.toLocaleString()}</button>`).join('')}</div>
    <label class="fld"><span>한마디 <small class="mut">(선택 · ${SEND.MEMO}자)</small></span><input class="inp" name="memo" maxlength="${SEND.MEMO}" placeholder="예: 어제 캐리 고마워" autocomplete="off"></label>
    <div class="mk-sendpv" id="mksend-pv">${sendPv(0, left, av)}</div>
    <p class="hint">수수료 ${Math.round(SEND.FEE * 100)}%는 보내는 사람이 내고 사라져요. 하루(한국 자정 기준)에 보낼 수 있는 합은 ${SEND.DAY.toLocaleString()} G예요. 보낸 돈은 되돌릴 수 없어요.</p>
    <button class="btn pri block">보내기</button></form>`;
}
const sendPv = (v, left, av) => { const f = v > 0 ? sendFee(v) : 0, over = v > left, poor = v + f > av; return `<span><small>받는 금액</small><b class="mono">${(v || 0).toLocaleString()}</b></span><span><small>수수료 ${Math.round(SEND.FEE * 100)}%</small><b class="mono">${f.toLocaleString()}</b></span><span class="${poor ? 'bad' : ''}"><small>내가 내는 돈</small><b class="mono">${(v + f || 0).toLocaleString()}</b></span><span class="${over ? 'bad' : ''}"><small>보낸 뒤 오늘 한도</small><b class="mono">${Math.max(0, left - v).toLocaleString()}</b></span>${over ? '<em class="bad">오늘 한도를 넘어요</em>' : poor ? '<em class="bad">쓸 수 있는 돈이 모자라요</em>' : ''}`; };
const sendRe = () => { const f = document.getElementById('mksend'), pid = me(); if (!f || !pid) return; const v = Math.floor(+f.elements.v.value || 0), pv = document.getElementById('mksend-pv'); if (pv) pv.innerHTML = sendPv(v, Math.max(0, SEND.DAY - sentToday(wal(pid))), Math.floor(money(pid).avail)); };
act('mkSend', (d) => { const pid = me(); if (!pid) return toast('로그인한 선수만 보낼 수 있어요'); if (!live()) return toast('시장이 열린 뒤에 할 수 있어요'); modal(sendHTML(pid, d.to || ''), 'mk-sheet mk-sendw'); });
act('mkSendQ', (d) => { const f = document.getElementById('mksend'); if (!f) return; f.elements.v.value = d.v; sendRe(); });
document.addEventListener('input', (e) => { if (e.target.closest?.('#mksend')) sendRe(); });
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'mksend') return;
  e.preventDefault();
  const f = new FormData(e.target), to = String(f.get('to') || ''), v = Math.floor(+f.get('v') || 0), memo = String(f.get('memo') || '').replace(/\s+/g, ' ').trim().slice(0, SEND.MEMO);
  spend(async (pid) => {
    if (!to || !S.st?.P?.[to]) throw new Error('받는 사람을 골라 주세요');
    if (to === pid) throw new Error('나에게는 보낼 수 없어요');
    if (v < SEND.MIN) throw new Error(`${SEND.MIN} G 이상 보낼 수 있어요`);
    const fee = sendFee(v), tid = uid(), mt = memo ? ` · “${memo}”` : '';
    if (sentToday(wal(pid)) + v > SEND.DAY) throw new Error(`오늘 보낼 수 있는 돈은 ${gtxt(Math.max(0, SEND.DAY - sentToday(wal(pid))))} 남았어요`);
    if (!confirm(`${nameOf(to)}님에게 ${gtxt(v)}을(를) 보낼까요?\n수수료 ${gtxt(fee)} · 내가 내는 돈 ${gtxt(v + fee)}${memo ? `\n한마디: ${memo}` : ''}`)) return;
    await wtx(pid, (w, can) => {
      const today = sentToday(w);
      if (today + v > SEND.DAY) throw new Error(`오늘 보낼 수 있는 돈은 ${gtxt(Math.max(0, SEND.DAY - today))} 남았어요`);
      if (!can(v + fee)) throw new Error('쓸 수 있는 돈이 모자라요');
      return { ...w, adj: r2((+w.adj || 0) - v - fee), snd: { d: dayNo(), v: today + v }, log: logPush(w, { k: 'send', v: -(v + fee), f: fee, n: `${nameOf(to)}님에게 ${gtxt(v)}${mt}` }) };
    });
    try {
      await S.store.tx('wallet', to, (w0) => { const w = { ...blankW(to), ...(w0 || {}) }; if (w.gin?.[tid]) return null; return { ...w, adj: r2((+w.adj || 0) + v), gin: { ...prune(w.gin, 30), [tid]: dayNo() }, log: logPush(w, { k: 'rcv', v, n: `${nameOf(pid)}님이 보냄${mt}` }) }; });
    } catch (er) {
      await wtx(pid, (w) => ({ ...w, adj: r2((+w.adj || 0) + v + fee), snd: { d: dayNo(), v: Math.max(0, sentToday(w) - v) }, log: logPush(w, { k: 'sendback', v: v + fee, n: `${nameOf(to)}님에게 못 보내 돌려받음` }) })).catch(() => {});
      throw new Error('보내지 못해 돌려드렸어요: ' + (er.code || er.message));
    }
    ntPush(to, 'gift', `${nameOf(pid)}님이 ${gtxt(v)}을(를) 보냈어요${mt}`);
    closeModal(); toast(`${nameOf(to)}님에게 ${gtxt(v)}을(를) 보냈어요 (수수료 ${gtxt(fee)})`);
    const b = document.querySelector('[data-a=mkSend]')?.getBoundingClientRect(); if (b) burst(b.left + b.width / 2, b.top, 30, ['#f6e3a8', '#d9a441', '#fff']);
  });
});

// ---------- 상점 ----------
const owned = (pid, k) => (+wal(pid)?.inv?.[k] || 0) > 0;
const mkOf = (pid) => S.store.data.players?.[pid]?.mk || {};
// 한정판(2026-12-08): 꾸미기(이름 아이콘·브랜드 아이콘·관리자 아이콘·이름 색·카드 테두리)는 사이트에 단 1개.
// 상점은 한 번만 판다 — mkt/uniq.sold{아이템: 산 선수}(거래로 정함, 동시에 눌러도 한 명만). 그 뒤로는 거래장에서만 사고판다.
// 이 규칙 전에 이미 팔린 것(누군가 보관함·달고 있음·경매에 올림)도 판매 완료로 본다
const uniq = (k) => perm(k);
const uniqDoc = () => S.store.data.mkt?.uniq?.sold || {};
// 한정판 주인 표: 화면을 그릴 때 한 번만 만든다(지갑·선수·경매·판매 기록 문서가 바뀌거나 30초가 지나면 다시). 우선순위: 보관함 > 달고 있음 > 경매 > 판매 기록
let UQ = null;
function uniqMap() {
  const d = S.store.data, key = [d.wallet, d.players, d.mlist, d.mkt?.uniq, Math.floor(Date.now() / 30e3)];
  if (UQ && UQ.key.every((v, i) => v === key[i])) return UQ.m;
  const m = { ...uniqDoc() };
  for (const l of LST()) if (l.it.k === 'item' && perm(l.it.id) && l.st !== 'cancel' && !l.fin) { const st = lstate(l); m[l.it.id] = st.k === 'sold' ? st.p : l.by; }
  for (const [pid, p] of Object.entries(d.players || {})) if (p && !p.deleted && p.mk) for (const sl of ['ic', 'nc', 'fr']) if (p.mk[sl]) m[`${sl}:${p.mk[sl]}`] = pid;
  for (const [pid, w] of Object.entries(W())) if (w && !w.deleted) for (const [k, n] of Object.entries(w.inv || {})) if (perm(k) && +n > 0) m[k] = pid;
  UQ = { key, m }; return m;
}
const holderOf = (k) => uniqMap()[k] || '';
const soldOut = (k) => uniq(k) && !!holderOf(k);
const equipped = (pid, k) => perm(k) && mkOf(pid)[slotOf(k)] === k.slice(3);
act('mkBuy', (d) => spend(async (pid) => {
  const x = shopBy(d.k); if (!x || x.off) throw new Error('지금은 팔지 않는 물건이에요');
  if (perm(x.k) && (owned(pid, x.k) || equipped(pid, x.k))) throw new Error('이미 가지고 있어요');
  if (soldOut(x.k)) throw new Error('사이트에 단 하나뿐인 한정판이라 이미 팔렸어요. 거래장에 올라오면 살 수 있어요');
  const p = priceOf(x);
  if (money(pid).avail < p) throw new Error(`돈이 모자라요 (${gtxt(p)} 필요)`);
  if (x.cap && capLeft(x) < 1) throw new Error('오늘 판매 수량이 모두 팔렸어요. 내일(한국 자정) 다시 들어와요');
  if (uniq(x.k) ? !(await askBuy(x, p, pid)) : !confirm(`'${x.n}'을(를) ${gtxt(p)}에 살까요?\n(지금 시세 지수 ${idx().toFixed(2)}${onSale(x) ? ' · 이번 주 20% 할인' : ''})${x.cap ? `\n오늘 남은 수량 ${capLeft(x)}/${x.cap} (모두 합쳐)` : ''}`)) return;
  if (x.cap) await capTake(x.k, x.cap);
  if (uniq(x.k)) await S.store.tx('mkt', 'uniq', (r) => { if (r?.sold?.[x.k] || holderOf(x.k)) throw new Error('방금 다른 사람이 샀어요. 사이트에 단 하나뿐인 한정판이에요'); return { ...(r || {}), sold: { ...(r?.sold || {}), [x.k]: pid } }; });
  const uBack = () => (uniq(x.k) ? S.store.tx('mkt', 'uniq', (r) => (r?.sold?.[x.k] === pid ? (() => { const sold = { ...r.sold }; delete sold[x.k]; return { ...r, sold }; })() : null)).catch(() => {}) : null);
  let ok = false;
  try { ok = await wtx(pid, (w, can) => { if (!can(p)) throw new Error('돈이 모자라요'); if (perm(x.k) && (+w.inv?.[x.k] || 0) > 0) throw new Error('이미 가지고 있어요'); const inv = { ...w.inv, [x.k]: (+w.inv?.[x.k] || 0) + 1 }; return { ...w, adj: (+w.adj || 0) - p, inv, log: logPush(w, { k: 'buy', v: -p, n: x.n }) }; }); } catch (e) { if (x.cap) await capBack(x.k); await uBack(); throw e; }
  if (!ok) { if (x.cap) await capBack(x.k); await uBack(); }
  if (ok && uniq(x.k)) sysChat(`💎 ${nameOf(pid)}님이 사이트에 단 하나뿐인 '${x.n}'을(를) 손에 넣었어요!`);
  if (ok) { toast(`'${x.n}' 구매 완료!${perm(x.k) ? ' 내 지갑 > 보관함에서 달아 보세요' : ' 내 지갑 > 보관함에서 써요'}`); burst(innerWidth / 2, innerHeight / 3, 50, ['#f6e3a8', '#d9a441', '#fff']); }
}));
// ---------- 추첨 확률 상승권 뽑기(2026-12-09) ----------
// 한 번 LBX.P G(시세 지수·할인 없음), 꽝 90% · 하 6% · 중 2.8% · 상 1% · 극 0.2%(core.js LBT). 결과는 이 기기에서 뽑아 지갑 거래 한 번에 돈·물건을 함께 바꾼다
export function lbRoll(rnd = Math.random) { let x = rnd(); for (const t of [...LBT].reverse()) { if (x < t.r) return t.k; x -= t.r; } return ''; }
act('mkLbx', (d) => spend(async (pid) => {
  const n = +d.n === 10 ? 10 : 1, cost = LBX.P * n;
  if (money(pid).avail < cost) throw new Error(`돈이 모자라요 (${gtxt(cost)} 필요)`);
  if (!confirm(`추첨 상승권 뽑기 ${n}번 · ${gtxt(cost)}\n꽝 ${Math.round(LBX.MISS * 100)}% · ${LBT.map((t) => `${t.g}(×${t.w}) ${+(t.r * 100).toFixed(1)}%`).join(' · ')}\n뽑을까요?`)) return;
  const got = Array.from({ length: n }, () => lbRoll());
  const ok = await wtx(pid, (w, can) => {
    if (!can(cost)) throw new Error('돈이 모자라요');
    const inv = { ...w.inv }; for (const k of got) if (k) inv[k] = (+inv[k] || 0) + 1;
    const hit = got.filter(Boolean).length;
    return { ...w, adj: (+w.adj || 0) - cost, inv, lbx: lbxAdd(w, got, cost), log: logPush(w, { k: 'lbx', v: -cost, n: `추첨 상승권 뽑기 ×${n}${hit ? ` · ${hit}장` : ' · 꽝'}` }) };
  });
  if (!ok) return;
  const best = LBT.filter((t) => got.includes(t.k)).pop();
  if (best && best.w >= 2) sysChat(`🎲 ${nameOf(pid)}님이 '${lbtName(best)}'을(를) 뽑았어요! 거래장에 올라올까요?`);
  if (best) burst(innerWidth / 2, innerHeight / 3, best.w >= 2 ? 70 : 36, [best.c, '#f6e3a8', '#fff']);
  modal(`${mh('🎲 뽑기 결과')}<div class="mk-lbr ${n > 1 ? 'ten' : ''}">${got.map((k, i) => { const t = lbtOf(k); return `<div class="mk-lbc ${t ? 'hit' : ''}" style="--c:${t?.c || '#4a5568'};--i:${i}">${t ? `<b>${t.g}</b><small>×${t.w}</small>` : '<b>꽝</b>'}</div>`; }).join('')}</div>
    <p class="mut sm center">${best ? '내 지갑 > 보관함에 들어갔어요 · 라인 지원 창에서 쓰거나 거래장에 올릴 수 있어요' : '이번엔 모두 꽝이에요'}</p>
    <div class="row" style="justify-content:center;gap:8px"><button class="btn ghost" data-a="close">닫기</button><button class="btn ghost" data-a="mkLbxLog">내 뽑기 기록</button>${best ? '<a class="btn gold" href="#/mauc">거래장 가기</a>' : ''}</div>`, 'mk-lbw');
}));
// 뽑기 기록(2026-12-09): wallet.lbx = { n(총 뽑은 수), m(꽝), c{등급키:장}, old(기록 전 당첨 — 등급 모름), g(쓴 돈), s(지금 연속 꽝), ms(최장 연속 꽝), h[최근 20번{at, r:'lb3,-,lb1'}] }
// 처음 기록할 때 그 전 뽑기는 지갑 기록(log, 최근 40)의 '추첨 상승권 뽑기 ×n · k장/꽝'에서 횟수·당첨 수만 되살린다(등급·순서는 모름)
const lbxBase = (w) => {
  if (w.lbx) return { n: +w.lbx.n || 0, m: +w.lbx.m || 0, c: { ...(w.lbx.c || {}) }, old: +w.lbx.old || 0, g: +w.lbx.g || 0, s: +w.lbx.s || 0, ms: +w.lbx.ms || 0, h: [...(w.lbx.h || [])] };
  let n = 0, hit = 0;
  for (const e of w.log || []) if (e?.k === 'lbx') { const k = +(/×(\d+)/.exec(e.n || '') || [])[1] || 1, h = +(/· (\d+)장/.exec(e.n || '') || [])[1] || 0; n += k; hit += h; }
  return { n, m: n - hit, c: {}, old: hit, g: n * LBX.P, s: 0, ms: 0, h: [] };
};
function lbxAdd(w, got, cost, at = Date.now()) {
  const x = lbxBase(w);
  for (const k of got) { x.n++; if (k) { x.c[k] = (+x.c[k] || 0) + 1; x.s = 0; } else { x.m++; x.s++; x.ms = Math.max(x.ms, x.s); } }
  x.g += cost; x.h = [{ at, r: got.map((k) => k || '-').join(',') }, ...x.h].slice(0, 20);
  return x;
}
export const lbxStat = (pid) => { const w = wal(pid); return w ? lbxBase(w) : null; };
function lbxLogHTML(pid) {
  const x = lbxStat(pid) || lbxBase({}), hit = x.n - x.m, pct = (a, b) => (b ? `${(a / b * 100).toFixed(1)}%` : '—');
  return `${mh('🎲 내 뽑기 기록')}<div class="mk-lbl">
    <div class="mk-lbls"><span><small>총 뽑기</small><b class="mono">${x.n.toLocaleString()}</b><em>번</em></span><span><small>쓴 돈</small><b class="mono">${x.g.toLocaleString()}</b><em>G</em></span><span><small>당첨</small><b class="mono">${hit}</b><em>장 · ${pct(hit, x.n)}</em></span><span><small>꽝</small><b class="mono">${x.m}</b><em>번 · ${pct(x.m, x.n)}</em></span><span><small>지금 연속 꽝</small><b class="mono">${x.s}</b><em>번</em></span><span><small>최장 연속 꽝</small><b class="mono">${x.ms}</b><em>번</em></span></div>
    <table class="mk-lblt"><thead><tr><th>등급</th><th>확률</th><th>내가 뽑은 수</th><th>내 비율</th></tr></thead><tbody>
      ${LBT.slice().reverse().map((t) => `<tr style="--c:${t.c}"><td><b class="mk-lblg">${t.g}</b> ×${t.w}</td><td class="mono">${+(t.r * 100).toFixed(1)}%</td><td class="mono">${+x.c[t.k] || 0}장</td><td class="mono">${pct(+x.c[t.k] || 0, x.n)}</td></tr>`).join('')}
      <tr class="miss"><td><b class="mk-lblg">꽝</b></td><td class="mono">${Math.round(LBX.MISS * 100)}%</td><td class="mono">${x.m}번</td><td class="mono">${pct(x.m, x.n)}</td></tr>
      ${x.old ? `<tr class="old"><td colspan="2">등급 기록 전 당첨</td><td class="mono">${x.old}장</td><td class="mut">기록 기능 전</td></tr>` : ''}</tbody></table>
    ${x.n ? `<p class="hint">확률대로라면 ${x.n}번 중 평균 ${(x.n * (1 - LBX.MISS)).toFixed(1)}장이 당첨돼요. 뽑을 때마다 확률은 같고, 앞에서 꽝이 많았다고 다음 확률이 바뀌지는 않아요.</p>` : '<p class="mut sm center">아직 뽑은 기록이 없어요</p>'}
    ${x.h.length ? `<div class="mk-lblh"><b>최근 뽑기 ${x.h.length}번</b><ol>${x.h.map((e) => { const r = String(e.r || '').split(','); return `<li><small>${fmtDT(e.at)} · ${r.length}번</small><span>${r.map((k) => { const t = lbtOf(k); return t ? `<i class="hit" style="--c:${t.c}">${t.g}</i>` : '<i>·</i>'; }).join('')}</span></li>`; }).join('')}</ol></div>` : ''}
    ${x.old && !x.h.length ? '<p class="hint">이 기록은 오늘 기능이 생기기 전 지갑 기록에서 횟수만 되살린 거예요. 다음 뽑기부터 등급까지 모두 기록돼요.</p>' : ''}
    <div class="row" style="justify-content:center"><button class="btn ghost" data-a="close">닫기</button></div></div>`;
}
act('mkLbxLog', () => { const pid = me(); if (!pid) return toast('로그인하면 내 뽑기 기록을 볼 수 있어요'); modal(lbxLogHTML(pid), 'mk-lblw'); });
const lbxHTML = (pid) => { const own = pid ? LBT.map((t) => [t, +wal(pid)?.inv?.[t.k] || 0]).filter(([, c]) => c > 0) : [];
  return `<section class="panel mk-lbx" data-k="lbx"><div class="mk-lbxh"><span class="mk-lbxi">🎲</span><div><b>추첨 확률 상승권 뽑기</b><small>라인 지원에서 지망 라인이 몰려 추첨할 때 내 가중치를 올려요 · 상점에선 안 팔고 <b>뽑기·거래장</b>으로만 구해요</small></div></div>
    <div class="mk-lbxt">${LBT.map((t) => `<span style="--c:${t.c}"><b>${t.g}</b> ×${t.w}<em>${+(t.r * 100).toFixed(1)}%</em></span>`).join('')}<span class="miss"><b>꽝</b><em>${Math.round(LBX.MISS * 100)}%</em></span></div>
    <div class="mk-lbxb"><button class="btn gold" data-a="mkLbx" data-n="1">1번 뽑기 · ${G(LBX.P)}</button><button class="btn" data-a="mkLbx" data-n="10">10번 뽑기 · ${G(LBX.P * 10)}</button>${pid ? '<button class="btn ghost" data-a="mkLbxLog">내 뽑기 기록</button>' : ''}${own.length ? `<small class="mut">내 상승권: ${own.map(([t, c]) => `${t.g} ${c}장`).join(' · ')}</small>` : ''}</div>
    ${(() => { const st = pid && lbxStat(pid), mk = lbMarket(pid); return `<div class="mk-lbxf">${st && st.n ? `<span>내 뽑기 <b class="mono">${st.n}</b>번 · 꽝 <b class="mono">${st.m}</b>번${st.s ? ` · 지금 연속 꽝 <b class="mono">${st.s}</b>` : ''}</span>` : ''}<a href="#/mauc" class="mk-lbxm">거래장 즉시 구매 최저가 ${mk.map((r) => `<em style="--c:${r.t.c}">${r.t.g} ${r.bestP ? r.bestP.toLocaleString() : '—'}</em>`).join('')} →</a></div>`; })()}</section>`; };
// 한정판 구매 확인 창: 그림·이름 옆 미리 보기·가격·산 뒤 남는 돈. 확인을 눌러야 산다
function askBuy(x, p, pid) {
  return new Promise((res) => {
    const av = money(pid).avail;
    const el = modal(`${mh('한정판 구매')}<div class="mk-buyc">${artItem(x, 'lg')}<div><small class="mk-one">ONLY 1</small><b>${esc(x.n)}</b><span class="mut sm">${esc(x.d)}</span></div></div>
      <div class="mk-buyd"><small>내 이름에 붙으면</small>${demoOf(x, pid) || `<span class="mk-demo">${esc(nameOf(pid))}</span>`}</div>
      <ul class="mk-buyl"><li><span>가격</span><b class="mono">${gtxt(p)}</b>${onSale(x) ? '<em class="mk-salet">이번 주 −20%</em>' : ''}</li><li><span>쓸 수 있는 돈</span><b class="mono">${gtxt(av)}</b></li><li><span>산 뒤 남는 돈</span><b class="mono">${gtxt(av - p)}</b></li></ul>
      <p class="hint">사이트에 단 하나뿐이에요. 사면 상점에서는 더 팔지 않고, 그 뒤로는 거래장에서만 주인이 바뀌어요. 되돌릴 수 없어요.</p>
      <div class="row mk-buyb"><button type="button" class="btn ghost grow" id="mkbuy-no">취소</button><button type="button" class="btn gold grow" id="mkbuy-ok">${gtxt(p)}에 사기</button></div>`, 'mk-sheet');
    let done = false; const fin = (v) => { if (!done) { done = true; res(v); } };
    new MutationObserver((_, ob) => { if (!document.getElementById('mkbuy-ok')) { ob.disconnect(); fin(false); } }).observe(document.getElementById('modal'), { childList: true, subtree: true });
    el.querySelector('#mkbuy-ok').addEventListener('click', () => { fin(true); closeModal(); });
    el.querySelector('#mkbuy-no').addEventListener('click', () => { fin(false); closeModal(); });
  });
}
// 찜(다음 목표): wallet.wish = 아이템 키 하나. 지갑 띠에 '목표까지 남은 돈'을 보여 준다(PIN 없이)
act('mkWish', async (d) => {
  const pid = me(); if (!pid) return toast('로그인한 선수만 찜할 수 있어요');
  const on = wal(pid)?.wish !== d.k;
  try { await S.store.tx('wallet', pid, (w0) => ({ ...blankW(pid), ...(w0 || {}), wish: on ? d.k : '' })); } catch (e) { return toast('실패: ' + (e.code || e.message)); }
  toast(on ? `'${shopBy(d.k)?.n || ''}'을(를) 다음 목표로 찜했어요 ♥` : '찜을 풀었어요');
});
act('mkGoal', (d) => { const x = shopBy(d.k); if (!x) return; SH.g = 'all'; SH.c = ''; SH.q = x.n; const q = document.getElementById('mksh-q'); if (q) q.value = x.n; if (S.page === 'mshop') refresh(); else location.hash = '#/mshop'; });
// 수집 배지(지금 가진 것 기준, 시장 화면에서 계산해 players.mk.bd 에 적어 둔다 → 선수 카드에 보임)
const BD_RULE = {
  lux3: ['명품 3종', (c) => c.lux, 3], brand10: ['브랜드 10종', (c) => c.brand, 10], uq5: ['한정판 5개', (c) => c.uq, 5], uq10: ['한정판 10개', (c) => c.uq, 10],
  color3: ['이름 색 3종', (c) => c.nc, 3], frame3: ['카드 테두리 3종', (c) => c.fr, 3], rich: ['총재산 50,000 G', (c) => c.total, 50000],
  att30: ['출석 30일', (c) => c.att, 30], att100: ['출석 100일', (c) => c.att, 100], inv5: ['주식 5종목', (c) => c.stk, 5],
};
function bdCount(pid) {
  const w = wal(pid) || {}, ks = Object.entries(w.inv || {}).filter(([k, n]) => perm(k) && +n > 0).map(([k]) => k);
  return { lux: ks.filter((k) => shopBy(k)?.lux).length, brand: ks.filter((k) => k.startsWith('ic:b_')).length, uq: ks.length, nc: ks.filter((k) => k.startsWith('nc:')).length, fr: ks.filter((k) => k.startsWith('fr:')).length, total: wealth(pid).total, att: +w.att?.n || 0, stk: Object.keys(stkOf(w)).length };
}
const badgesOf = (pid) => { const c = bdCount(pid); return Object.keys(BD_RULE).filter((k) => BD_RULE[k][1](c) >= BD_RULE[k][2]); };
let BDW = '';
function bdSync(pid) {
  if (!pid || loading() || !live()) return;
  const b = badgesOf(pid), cur = mkOf(pid).bd || [], key = pid + b.join();
  if (BDW === key || (b.length === cur.length && b.every((k, i) => cur[i] === k))) return;
  BDW = key; S.store.patch('players', pid, { mk: { ...mkOf(pid), bd: b } }).catch(() => { BDW = ''; });
}
// 꾸미기 달기·떼기(영구 아이템): players/{선수}.mk 에 적는다(모두에게 보임)
act('mkEquip', (d) => spend(async (pid) => {
  const k = d.k, slot = slotOf(k), cur = mkOf(pid);
  if (d.off) { await S.store.patch('players', pid, { mk: { ...cur, [slot]: '' } }); return toast('뗐어요'); }
  if (!owned(pid, k)) throw new Error('가지고 있지 않아요');
  await S.store.patch('players', pid, { mk: { ...cur, [slot]: k.slice(3) } });
  toast(`'${shopBy(k)?.n || k}'을(를) 달았어요`);
}));
// 사용 아이템
const take = (pid, k) => wtx(pid, (w) => { if ((+w.inv?.[k] || 0) < 1) throw new Error('아이템이 없어요'); return { ...w, inv: { ...w.inv, [k]: +w.inv[k] - 1 }, log: logPush(w, { k: 'use', n: shopBy(k)?.n || k }) }; });
const giveBack = (pid, k) => S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; return { ...w, inv: { ...w.inv, [k]: (+w.inv?.[k] || 0) + 1 }, log: logPush(w, { k: 'refund', n: shopBy(k)?.n || k }) }; }).catch(() => {});
act('mkUse', (d) => spend(async (pid) => {
  const k = d.k, cur = mkOf(pid); if (!owned(pid, k)) throw new Error('아이템이 없어요');
  const run = async (fn) => { await take(pid, k); try { await fn(); } catch (e) { await giveBack(pid, k); throw new Error('실패해서 아이템을 돌려드렸어요: ' + (e.code || e.message)); } };
  if (k === 'title') {
    const t = (prompt('칭호를 적어 주세요 (8자까지, 30일 동안 표시)', '') || '').replace(/[<>&"'`\n\r]/g, '').trim().slice(0, 8);
    if (!t) return;
    await run(() => S.store.patch('players', pid, { mk: { ...cur, t, tu: Date.now() + 30 * D_MS } }));
    sysChat(`🏷️ ${nameOf(pid)}님이 칭호 「${t}」을(를) 달았어요`);
    toast(`칭호 「${t}」을(를) 달았어요 (30일)`);
  } else if (k === 'rival') {
    const to = await new Promise((r) => pickPlayer({ title: '라이벌 고르기 (14일)', exclude: [pid], onPick: (id) => r(id) }));
    if (!to) return;
    if (!confirm(`${nameOf(to)}님을 14일 동안 라이벌로 지정할까요?`)) return;
    await run(() => S.store.patch('players', pid, { mk: { ...cur, rv: to, ru: Date.now() + 14 * D_MS } }));
    sysChat(`⚔️ ${nameOf(pid)}님이 ${nameOf(to)}님을 라이벌로 지목했어요!`);
    toast(`${nameOf(to)}님을 라이벌로 지정했어요`);
  } else if (k === 'wr') {
    const s = S.st.P[pid];
    if (!confirm(`승률을 초기화할까요?\n지금 승률 ${s?.wr ?? '—'}% (${s?.rg || 0}판) → 쓴 뒤의 경기만 승률로 계산해요.\n되돌릴 수 없어요.`)) return;
    await run(() => S.store.patch('players', pid, { wrAt: Date.now() }));
    toast('승률을 초기화했어요. 다음 경기부터 새로 쌓여요');
  } else if (k === 'mega') {
    const t = (prompt('확성기로 외칠 말 (60자까지)', '') || '').replace(/[\n\r]/g, ' ').trim().slice(0, 60);
    if (!t) return;
    await run(async () => sysChat(`📣 ${nameOf(pid)} · ${t}`, { mega: 1 }));
    toast('확성기로 외쳤어요');
  }
}));

// ---------- 은행 ----------
// bank.p = 넣은 원금(맡길 때 +, 찾을 때 −, 0 밑으로는 안 감) → 받은 이자 = a − p
const BK = { t: 'in' };
act('mkBankT', (d) => { BK.t = d.t === 'out' ? 'out' : 'in'; refresh(); });
act('mkBank', (d) => spend(async (pid) => {
  const inp = document.getElementById('mkbank-v'), v = Math.floor(+inp?.value || 0);
  if (v <= 0) throw new Error('금액을 넣어 주세요');
  const dep = (d.t || BK.t) === 'in', today = dayNo();
  if (dep && money(pid).avail < v) throw new Error('쓸 수 있는 돈이 모자라요');
  await wtx(pid, (w, can) => {
    const a = bankVal(w.bank, today), p0 = w.bank?.p ?? a;
    if (dep) { if (!can(v)) throw new Error('쓸 수 있는 돈이 모자라요'); return { ...w, adj: (+w.adj || 0) - v, bank: { a: a + v, d: today, p: p0 + v }, log: logPush(w, { k: 'bank', v: -v }) }; }
    if (v > Math.floor(a)) throw new Error('은행에 그만큼 없어요');
    return { ...w, adj: (+w.adj || 0) + v, bank: { a: Math.round((a - v) * 100) / 100, d: today, p: Math.max(0, p0 - v) }, log: logPush(w, { k: 'bankout', v }) };
  });
  if (inp) inp.value = '';
  toast(dep ? `${gtxt(v)} 맡겼어요` : `${gtxt(v)} 찾았어요`);
  const card = document.querySelector('.mk-bcard'); if (card) { card.classList.remove('pulse'); void card.offsetWidth; card.classList.add('pulse'); const r = card.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, dep ? 60 : 30, ['#f6e3a8', '#d9a441', '#fff']); }
}));
const bkMax = (pid) => (BK.t === 'in' ? Math.max(0, Math.floor(money(pid).avail)) : Math.floor(bankVal(wal(pid)?.bank)));
act('mkBankQ', (d) => {
  const pid = me(), inp = document.getElementById('mkbank-v'); if (!pid || !inp) return;
  const mx = bkMax(pid), cur = Math.floor(+inp.value || 0);
  inp.value = d.v === 'all' ? mx : d.v === 'half' ? Math.floor(mx / 2) : Math.min(mx, cur + (+d.v || 0));
  bkPrev();
});
act('mkBankAll', (d) => { BK.t = d.t === 'out' ? 'out' : 'in'; const pid = me(), inp = document.getElementById('mkbank-v'); if (pid && inp) { inp.value = bkMax(pid); bkPrev(); } });
// 입력하는 동안 결과 미리 보기(다시 그리지 않고 글자만)
function bkPrev() {
  const pid = me(), el = document.querySelector('.mk-bkpv'), inp = document.getElementById('mkbank-v'); if (!pid || !el || !inp) return;
  const v = Math.max(0, Math.floor(+inp.value || 0)), a = bankVal(wal(pid)?.bank), cash = money(pid).avail;
  const na = BK.t === 'in' ? a + v : Math.max(0, a - v), nc = BK.t === 'in' ? cash - v : cash + v, over = BK.t === 'in' ? v > cash : v > Math.floor(a);
  el.innerHTML = `<span><small>처리 후 은행</small><b class="mono">${Math.floor(na).toLocaleString()}</b></span><i>${ic('swap')}</i><span><small>처리 후 현금</small><b class="mono ${nc < 0 ? 'dn' : ''}">${Math.floor(nc).toLocaleString()}</b></span><span><small>내일 이자</small><b class="mono up">+${(Math.min(na, MK.BANK_CAP) * MK.BANK_R).toFixed(1)}</b></span>`;
  el.classList.toggle('bad', over);
}
document.addEventListener('input', (e) => { if (e.target.id === 'mkbank-v') bkPrev(); });
act('mkFd', (d) => spend(async (pid) => {
  const prod = MK.FD.find(([days]) => days === +d.d); if (!prod) throw new Error('없는 상품이에요');
  const inp = document.getElementById('mkfd-v'), v = Math.floor(+inp?.value || 0), [days, r] = prod;
  if (v < 100) throw new Error('100 G 이상 넣어 주세요');
  const w0 = wal(pid), cur = fdList(w0);
  if (cur.length >= MK.FD_MAX) throw new Error(`정기예금은 동시에 ${MK.FD_MAX}개까지예요`);
  if (cur.reduce((a, x) => a + +x.a, 0) + v > MK.FD_CAP) throw new Error(`정기예금은 원금 합 ${gtxt(MK.FD_CAP)}까지예요`);
  if (money(pid).avail < v) throw new Error('쓸 수 있는 돈이 모자라요');
  if (!confirm(`${days}일 정기예금에 ${gtxt(v)}를 넣을까요?\n만기(${fmtDT(xnow() + days * D_MS)})에 ${gtxt(Math.floor(v * (1 + r)))}를 받아요(+${Math.round(r * 100)}%).\n중간에 깨면 원금만 돌려받아요.`)) return;
  const id = uid();
  await wtx(pid, (w, can) => {
    const l = fdList(w); if (l.length >= MK.FD_MAX) throw new Error(`정기예금은 동시에 ${MK.FD_MAX}개까지예요`);
    if (l.reduce((a, x) => a + +x.a, 0) + v > MK.FD_CAP) throw new Error(`정기예금은 원금 합 ${gtxt(MK.FD_CAP)}까지예요`);
    if (!can(v)) throw new Error('쓸 수 있는 돈이 모자라요');
    return { ...w, adj: (+w.adj || 0) - v, fd: { ...(w.fd || {}), [id]: { a: v, at: xnow(), days, r } }, log: logPush(w, { k: 'fd', v: -v, n: `${days}일` }) };
  });
  if (inp) inp.value = '';
  toast(`${days}일 정기예금에 ${gtxt(v)}를 넣었어요`);
}));
act('mkFdOut', (d) => spend(async (pid) => {
  const x = wal(pid)?.fd?.[d.id]; if (!x) throw new Error('없는 예금이에요');
  const due = xnow() >= fdDue(x);
  if (!due && !confirm(`만기 전에 깨면 이자 없이 원금 ${gtxt(x.a)}만 돌려받아요. 깰까요?`)) return;
  await fdOut(pid, d.id, !due);
  toast(due ? '만기 예금을 받았어요' : '정기예금을 깼어요(원금만)');
}));
async function fdOut(pid, id, early) {
  return S.store.tx('wallet', pid, (w0) => {
    const x = w0?.fd?.[id]; if (!x) return null;
    const due = xnow() >= fdDue(x); if (!early && !due) return null;
    const v = due ? fdVal(x) : +x.a, fd = { ...w0.fd }; delete fd[id];
    return { ...w0, adj: r2((+w0.adj || 0) + v), fd, log: logPush(w0, { k: due ? 'fdout' : 'fdcut', v, n: `${x.days}일` }) };
  });
}

// ---------- 주식(사람마다 한 종목 '○○코인', 한 시간마다 값이 바뀜) ----------
const stockIds = () => (S.st?.list || []).map((s) => s.id);
// 지운(숨긴) 선수의 코인: 그 순간 값에서 멈추고(stockTick 이 안 움직임), 가진 사람은 시장 화면을 열 때 그 값 그대로 돌려받는다(dlClaim, 2026-12-09)
const pDel = (id) => !!S.store.data.players?.[id]?.deleted;
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
// 한 시간 등락: 기준값 쪽으로 끌리는 힘 + 작은 흔들림(보통 ±1% 안팎) + 가끔(2%) 크게(악재 −5~10% · 호재 +3~6%, 2026-12-09 악재를 더 크게) + 경기 결과(bias), ±10%에서 멈춤(상한가·하한가)
// base = 기준값(fairOf, 400~1,600), bias = 지난 정각 뒤 끝난 경기(이긴 판 +4% · 진 판 −5%)
export function stepPrice(p, R = Math.random, N = gauss, bias = 0, base = MK.BASE) {
  let r = -0.02 * Math.log(p / base) + 0.009 * N() - 0.0003 + bias;
  if (R() < 0.02) r += R() < 0.5 ? -(0.05 + R() * 0.05) : 0.03 + R() * 0.03;
  r = Math.max(-MK.LIM, Math.min(MK.LIM, r));
  return Math.max(10, Math.min(Math.floor(p * (1 + MK.LIM)), Math.max(Math.ceil(p * (1 - MK.LIM)), Math.round(p * (1 + r))))); // 반올림해도 상·하한을 넘지 않게
}
// 기준값: 최근 FORM_N판 승률(5판 미만이면 50%로 봄). 50% 아래는 더 가파르게(FORM), 위는 완만하게(FORM_UP) — 잃을 때가 더 아프게. 마지막 경기가 IDLE일 넘으면 1,000
export const fairWr = (wr) => Math.round(Math.max(MK.FAIR[0], Math.min(MK.FAIR[1], MK.BASE * (1 + (wr > 0.5 ? MK.FORM_UP : MK.FORM) * (wr - 0.5)))));
export const fairOf = (id) => { const s = S.st?.P?.[id]; if (!s || xnow() - (+s.lastAt || 0) > MK.IDLE * D_MS) return MK.BASE; const r = (s.results || []).slice(-MK.FORM_N); return fairWr(r.length >= 5 ? r.filter(Boolean).length / r.length : 0.5); };
// 아직 주가에 반영하지 않은 경기(시장을 연 뒤 · 최근 7일 · ap에 없음) → 선수별 bias·이긴 판 수. 이 기능을 처음 켤 때(ap 없음)는 지난 경기를 반영하지 않고 표시만 한다
function gameEvents(r, H) {
  const ap0 = r?.ap || {}, ap = {}, cut = Date.now() - 7 * D_MS, openAt = +cfg().openAt || 0, bias = {}, wins = {};
  for (const [k, v] of Object.entries(ap0)) if (+v * H_MS >= cut) ap[k] = +v;
  for (const m of S.st?.matches || []) {
    if (!m.winner || !m.id || m.at < openAt || m.at < cut || ap0[m.id]) continue;
    ap[m.id] = H; if (!r?.ap) continue;
    for (const side of ['blue', 'red']) for (const id of m[side] || []) { const win = m.winner === side; bias[id] = (bias[id] || 0) + (win ? MK.G_WIN : -MK.G_LOSS); if (win) wins[id] = (wins[id] || 0) + 1; }
  }
  return { ap, bias, wins };
}
const TICK = { busy: false, at: 0 };
async function stockTick() {
  if (!live() || TICK.busy || !S.store.loaded('mkt')) return;
  const H = hrNo(), d = stockDoc(), ids = stockIds();
  if (d && +d.h >= H && ids.every((id) => d.px?.[id])) return;
  if (Date.now() - TICK.at < 5000) return;
  TICK.busy = true; TICK.at = Date.now();
  let out = null;
  try {
    await S.store.tx('mkt', 'stock', (r) => {
      out = null;
      if (r && +r.h >= H && ids.every((id) => r.px?.[id])) return null;
      const P = { ...(r?.px || {}) }, add = {}, dps = { ...(r?.dps || {}) }, dl = { ...(r?.dl || {}) }, rs = [], sx = [];
      const steps = r ? Math.min(MK.HIST, Math.max(0, H - +r.h)) : 0, ev = steps || !r?.ap ? gameEvents(r, H) : { ap: r.ap, bias: {}, wins: {} }; // ap가 없으면(처음) 지난 경기는 표시만
      for (const [id, n] of Object.entries(ev.wins)) if (P[id] && !pDel(id)) dps[id] = Math.round(((+dps[id] || 0) + n * +P[id] * MK.DIV_R) * 100) / 100; // 배당은 오르기 전 값 기준
      for (let i = 0; i < steps; i++) for (const id of Object.keys(P)) {
        if (pDel(id)) continue; // 지운 선수 코인은 그때 값 그대로
        const p0 = +P[id], hh = H - (steps - 1 - i);
        if (Math.random() < MK.SHOCK_P) { const x = (Math.random() < 0.5 ? 1 : -1) * (MK.SHOCK[0] + Math.random() * (MK.SHOCK[1] - MK.SHOCK[0])); P[id] = Math.max(10, Math.round(p0 * (1 + x))); sx.push({ id, h: hh, r: Math.round((P[id] / p0 - 1) * 10000) / 10000, a: p0, b: P[id] }); } // 급등·급락(그 시간은 이것만)
        else P[id] = stepPrice(p0, Math.random, gauss, i === steps - 1 ? ev.bias[id] || 0 : 0, fairOf(id));
        if (P[id] < MK.DL) { dl[id] = { n: (+dl[id]?.n || 0) + 1, h: H - (steps - 1 - i), p: P[id], dps: +dps[id] || 0 }; P[id] = MK.BASE; add[id] = []; if (!rs.includes(id)) rs.push(id); } // 상장폐지: 1,000 G로 새로 시작(차트도 새로)
        (add[id] ||= []).push(P[id]);
      }
      for (const id of ids) if (!P[id]) { P[id] = MK.BASE; add[id] = [MK.BASE]; }
      out = { H, add, rs, sx, low: Object.fromEntries(rs.map((id) => [id, dl[id].p])), old: r?.hist ? { hist: r.hist, vol: r.vol || {}, tr: r.tr || [] } : null };
      const { hist, vol, tr, ...rest } = r || {}; // 차트 기록은 mkh/stock 으로 옮김
      return { ...rest, h: H, px: P, dps, dl, ap: ev.ap, sx: [...sx.map(({ id, h, r }) => ({ id, h, r })), ...(r?.sx || [])].slice(0, 10), at: Date.now() };
    });
    if (out) { await histPush(out); for (const x of out.sx) sysChat(`${x.r > 0 ? '🚀 급등' : '💥 급락'} · ${coinName(x.id)} ${x.r > 0 ? '+' : ''}${(x.r * 100).toFixed(1)}% (${x.a.toLocaleString()} → ${x.b.toLocaleString()} G)`); for (const id of out.rs) sysChat(`📉 상장폐지 · ${coinName(id)}이(가) ${gtxt(out.low[id])}까지 떨어져 상장폐지됐어요. 가진 주식은 사라지고 ${gtxt(MK.BASE)}로 새로 시작해요`); }
  } catch (e) { console.warn('[market] 주가 갱신 실패', e); } finally { TICK.busy = false; }
}
// 차트 기록(mkh/stock): 정한 값을 시간 순서대로 붙인다. 처음이면 옛 mkt/stock 의 기록을 옮겨 온다. 실패해도 가격은 그대로
async function histPush({ H, add, rs = [], old }) {
  await S.store.tx('mkh', 'stock', (r) => {
    const b = r || (old ? { h: H - 1, ...old } : { h: H - 1, hist: {}, vol: {}, tr: [] });
    if (+b.h >= H) return r ? null : b;
    const hist = {}; for (const [k, a] of Object.entries(b.hist || {})) hist[k] = [...a];
    for (const id of rs) hist[id] = [];
    for (const [id, a] of Object.entries(add)) hist[id] = [...(hist[id] || []), ...a].slice(-MK.HIST);
    return { ...b, h: H, hist };
  }).catch((e) => console.warn('[market] 차트 기록 실패', e));
}
const hDoc = () => S.store.data.mkh?.stock || null;
const histOf = (id) => hDoc()?.hist?.[id] || stockDoc()?.hist?.[id] || [px(id)];
const chg = (a, n) => { if (a.length < 2) return 0; const b = a[Math.max(0, a.length - 1 - n)]; return b ? (a[a.length - 1] - b) / b : 0; };
const pctTxt = (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`;
const limTag = (a) => { const c = chg(a, 1); return c > MK.LIM + 0.005 ? '<em class="mk-lim up">🚀 급등</em>' : c < -MK.LIM - 0.005 ? '<em class="mk-lim dn">💥 급락</em>' : c >= MK.LIM - 0.0005 ? '<em class="mk-lim up">상한가</em>' : c <= -MK.LIM + 0.0005 ? '<em class="mk-lim dn">하한가</em>' : ''; };
const dlTag = (id) => (px(id) < MK.DL * 1.5 ? `<em class="mk-lim dn" title="${gtxt(MK.DL)} 아래로 떨어지면 상장폐지(가진 주식이 사라짐)">상폐 위험</em>` : '');
const coinName = (id) => `${nameOf(id)}코인`;
const invested = (w) => Object.values(stkOf(w)).reduce((a, s) => a + (+s.c || 0), 0);
// 배당: mkt/stock.dps[선수] = 1주당 누적 배당. 내 몫 = 주 × (지금 dps − 내가 마지막으로 받은 때의 dps(stk.d))
const r2 = (v) => Math.round(v * 100) / 100;
const divOne = (s, dv) => r2(Math.max(0, (+s?.q || 0) * (dv - (+s?.d || 0))));
export const divPend = (w) => r2(Object.entries(stkOf(w)).reduce((a, [id, s]) => a + divOne(s, +stockDoc()?.dps?.[id] || 0), 0));
async function divClaim(pid) {
  const w = wal(pid); if (!w || divPend(w) < 0.01) return;
  const dps = stockDoc()?.dps || {};
  await S.store.tx('wallet', pid, (w0) => {
    if (!w0?.stk) return null; let t = 0; const stk = {};
    for (const [id, x] of Object.entries(w0.stk)) { const dv = +dps[id] || 0, g = aliveS(id, x) ? divOne(x, dv) : 0; t += g; stk[id] = g ? { ...x, d: dv } : x; }
    t = r2(t); if (t < 0.01) return null;
    return { ...w0, adj: r2((+w0.adj || 0) + t), stk, log: logPush(w0, { k: 'div', v: t }) };
  }).catch((e) => console.warn('[market] 배당 받기 실패', e));
}
// 상장폐지된 주식 정리: 폐지 직전까지 쌓인 배당은 주고(바로 전 회차만), 주식은 지운다(산 돈은 잃음)
async function dlClaim(pid) {
  const w = wal(pid), sd = stockDoc(); if (!w?.stk || !sd) return;
  if (Object.entries(w.stk).every(([id, s]) => aliveS(id, s) && !(pDel(id) && +s?.q > 0))) return;
  const lost = [], paid = [];
  await S.store.tx('wallet', pid, (w0) => {
    if (!w0?.stk) return null; lost.length = 0; paid.length = 0; const stk = { ...w0.stk }, sr = { p: +w0.sr?.p || 0, c: +w0.sr?.c || 0 }; let log = w0.log, pay = 0;
    for (const [id, s] of Object.entries(w0.stk)) {
      if (aliveS(id, s)) {
        if (!pDel(id) || !(+s.q > 0)) continue;
        const p = px(id), q = +s.q, c = +s.c || 0, v = r2(q * p), g = divOne(s, +sd.dps?.[id] || 0); // 지운 선수: 멈춘 값 × 주식 수 + 못 받은 배당, 수수료 없음
        delete stk[id]; pay = r2(pay + v + g); paid.push({ id, q, p, v: r2(v + g) }); sr.p = r2(sr.p + v - c); sr.c += c;
        log = logPush({ log }, { k: 'sdel', v: r2(v + g), c, n: `${coinName(id)} ${q}주 × ${p.toLocaleString()} G` });
        continue;
      }
      const dl = sd.dl?.[id] || {}, g = (+s.e || 0) === (+dl.n || 0) - 1 ? divOne(s, +dl.dps || 0) : 0;
      delete stk[id]; pay = r2(pay + g); lost.push({ id, q: +s.q || 0, c: +s.c || 0 }); sr.p = r2(sr.p - (+s.c || 0)); sr.c += +s.c || 0;
      log = logPush({ log }, { k: 'sdl', v: g, c: +s.c || 0, n: `${coinName(id)} ${+s.q || 0}주` });
    }
    return lost.length || paid.length ? { ...w0, adj: r2((+w0.adj || 0) + pay), stk, sr, log } : null;
  }).catch((e) => console.warn('[market] 상장폐지 정리 실패', e));
  for (const x of paid) toast(`💱 ${coinName(x.id)} 정리 · 선수가 명단에서 빠져 가진 ${x.q}주를 1주 ${gtxt(x.p)}로 돌려받았어요(${gtxt(x.v)})`);
  for (const x of lost) toast(`📉 ${coinName(x.id)} 상장폐지 · 가진 ${x.q}주(산 돈 ${gtxt(x.c)})가 사라졌어요`);
}
// ---------- 환전소(2026-12-09): 가챠 조각 ↔ G, 크리스마스 아이템 → G ----------
// 두 문서(gacha·xev ↔ wallet)를 한 번에 바꿀 수 없어서, 먼저 바꾼 쪽에 '진행 중' 표시를 남기고 다른 쪽은 같은 id를 한 번만 처리한다(중간에 끊겨도 다음에 이어서 마무리)
//  · 조각 팔기: gacha.shards −n, gacha.gs{id:{n,v}} → wallet.adj +v, wallet.gxd{id} → gacha.gs[id] 지움
//  · 조각 사기: wallet.adj −v, wallet.gxb{id:{n,v}} → gacha.shards +n, gacha.gbd{id} → wallet.gxb[id] 지움
//  · 아이템 환전: xev.inv 를 0으로, xev.cv{id,g,n,inv} → wallet.adj +g, wallet.xcv=id → xev.cv.paid
const GX = { pid: '', d: null, loading: false };
async function gxLoad(pid, force) {
  if (!pid || GX.loading || (!force && GX.pid === pid)) return GX.d;
  GX.loading = true;
  try { const d = await S.store.get('gacha', pid).catch(() => null); GX.pid = pid; GX.d = d; } finally { GX.loading = false; }
  for (const [id, x] of Object.entries(GX.d?.gs || {})) await gsPay(pid, id, +x.n || 0, +x.v || 0).catch((e) => console.warn('[market] 조각 판 돈 마무리 실패', e));
  if (onMk()) refresh();
  return GX.d;
}
async function gsPay(pid, id, n, v) {
  await S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; if (w.gxd?.[id]) return null; return { ...w, adj: r2((+w.adj || 0) + v), gxd: { ...prune(w.gxd, 30), [id]: dayNo() }, log: logPush(w, { k: 'shsell', v, n: `가챠 조각 ${n}개` }) }; });
  await S.store.tx('gacha', pid, (g) => { if (!g?.gs?.[id]) return null; const gs = { ...g.gs }; delete gs[id]; return { ...g, gs }; });
}
async function gbGive(pid, id, n) {
  let ok = false;
  await S.store.tx('gacha', pid, (g) => { if (!g) return null; ok = true; if (g.gbd?.[id]) return null; const d = dayNo(), gbd = {}; for (const [k, v] of Object.entries(g.gbd || {})) if (d - (+v || 0) <= 30) gbd[k] = v; gbd[id] = d; return { ...g, shards: (+g.shards || 0) + n, gbd }; });
  if (!ok) return;
  await S.store.tx('wallet', pid, (w) => { if (!w?.gxb?.[id]) return null; const gxb = { ...w.gxb }; delete gxb[id]; return { ...w, gxb }; });
}
export async function shardTrade(pid, t, n) {
  n = Math.floor(+n || 0); if (n <= 0) throw new Error('개수를 넣어 주세요');
  if (n > 1000) throw new Error('한 번에 1,000개까지만 돼요');
  const id = uid(), at = Date.now();
  if (t === 'sell') {
    const v = n * SHARD_G.SELL; let ok = false;
    await S.store.tx('gacha', pid, (g) => { ok = false; if (!g || (+g.shards || 0) < n) return null; ok = true; return { ...g, shards: (+g.shards || 0) - n, gs: { ...(g.gs || {}), [id]: { n, v, at } } }; });
    if (!ok) throw new Error('조각이 모자라요');
    await gsPay(pid, id, n, v);
    return v;
  }
  const v = n * SHARD_G.BUY;
  if (!(await S.store.get('gacha', pid).catch(() => null))) throw new Error('가챠 화면에서 기본 챔피언을 먼저 골라 주세요');
  const out = await wtx(pid, (w, can) => { if (!can(v)) throw new Error('쓸 수 있는 돈이 모자라요'); return { ...w, adj: r2((+w.adj || 0) - v), gxb: { ...(w.gxb || {}), [id]: { n, v, at } }, log: logPush(w, { k: 'shbuy', v: -v, n: `가챠 조각 ${n}개` }) }; });
  if (out) await gbGive(pid, id, n);
  return v;
}
// 크리스마스 아이템 → G: 이벤트가 끝난 뒤(12/27 0시~) 내 시장 화면을 열면 남은 아이템을 한 번에 바꾼다(세션마다 한 번 확인)
const XC = { pid: '' };
export async function xmasConv(pid, force) {
  if (!pid || xnow() < XEV.end || (!force && XC.pid === pid)) return 0;
  XC.pid = pid;
  const d = await S.store.get('xev', pid).catch(() => null); if (!d) return 0;
  let cv = d.cv || null;
  if (!cv) {
    const { xevItems } = await import('./xevent.js'), P = Object.fromEntries(xevItems().map((x) => [x.k, xevG(x.p, x.shard)]));
    await S.store.tx('xev', pid, (x) => {
      cv = null; if (!x || x.cv) { cv = x?.cv || null; return null; }
      const items = Object.entries(x.inv || {}).filter(([k, n]) => +n > 0 && P[k]); if (!items.length) return null;
      const inv = { ...x.inv }, keep = {}; let g = 0, n = 0;
      for (const [k, c] of items) { g += P[k] * +c; n += +c; keep[k] = +c; inv[k] = 0; }
      cv = { id: uid(), at: Date.now(), g, n, inv: keep, paid: false };
      return { ...x, inv, cv };
    });
  }
  if (!cv || cv.paid) return 0;
  let got = 0;
  await S.store.tx('wallet', pid, (w0) => { got = 0; const w = { ...blankW(pid), ...(w0 || {}) }; if (w.xcv === cv.id) return null; got = cv.g; return { ...w, adj: r2((+w.adj || 0) + cv.g), xcv: cv.id, log: logPush(w, { k: 'xconv', v: cv.g, n: `크리스마스 아이템 ${cv.n}개` }) }; });
  await S.store.patch('xev', pid, { cv: { ...cv, paid: true } }).catch(() => {});
  if (got) toast(`🎄 크리스마스 아이템 ${cv.n}개를 ${gtxt(got)}로 바꿨어요`);
  return got;
}
act('mkShard', (d) => spend(async (pid) => {
  const n = Math.floor(+document.getElementById('mkx-n')?.value || 0), sell = d.t === 'sell';
  if (n <= 0) throw new Error('개수를 넣어 주세요');
  const v = n * (sell ? SHARD_G.SELL : SHARD_G.BUY);
  if (!confirm(sell ? `가챠 조각 ${n}개를 팔고 ${gtxt(v)}를 받을까요? (1개 ${SHARD_G.SELL} G)` : `${gtxt(v)}로 가챠 조각 ${n}개를 살까요? (1개 ${SHARD_G.BUY} G)`)) return;
  await shardTrade(pid, sell ? 'sell' : 'buy', n);
  await gxLoad(pid, true);
  toast(sell ? `조각 ${n}개를 팔았어요 · +${gtxt(v)}` : `조각 ${n}개를 샀어요 · 가챠 화면에서 뽑기권으로 바꿀 수 있어요`);
}));
function xcHTML(pid) {
  if (!pid) return '';
  if (GX.pid !== pid && !GX.loading) setTimeout(() => gxLoad(pid), 0);
  const sh = GX.pid === pid ? +GX.d?.shards || 0 : null, ended = xnow() >= XEV.end;
  return `<section class="panel mk-xc" data-k="xc"><div class="ph"><b>${ic('coin')}환전소</b><small class="mut">가챠 조각 ↔ G</small></div>
    <div class="mk-xcr"><span class="mk-xcv"><small>내 가챠 조각</small><b class="mono">${sh == null ? '…' : `${sh.toLocaleString()}개`}</b></span>
      <span class="mk-xcp"><small>팔 때 1개</small><b class="mono up">+${SHARD_G.SELL} G</b></span><span class="mk-xcp"><small>살 때 1개</small><b class="mono dn">${SHARD_G.BUY} G</b></span></div>
    ${live() ? `<div class="mk-xcf"><input class="inp" id="mkx-n" type="number" inputmode="numeric" min="1" max="1000" value="5" aria-label="조각 개수"><button class="btn xs" data-a="mkShard" data-t="sell" ${sh ? '' : 'disabled'}>팔기</button><button class="btn gold xs" data-a="mkShard" data-t="buy">사기</button></div>` : ''}
    <p class="hint">가챠 화면에서 조각 5개 = 챔피언 뽑기권, 15개 = 스킨 뽑기권. 사는 값이 파는 값보다 비싸요.${ended ? '' : ' 🎄 크리스마스 이벤트가 끝나면(12/27) 안 쓴 아이템은 시장 화면을 열 때 자동으로 G로 바뀌어요(희귀할수록 비싸게 100~1,500 G).'}</p></section>`;
}
// ---------- 라인 추첨에 돈 걸기(2026-12-09, 라인 지원 창 board.js) ----------
// 가중치 = 1 + √(건 돈 ÷ 6,400), 최대 ×3 (1,600 G ×1.5 · 6,400 G ×2 · 25,600 G ×3) — 많이 걸수록 1%p당 값이 비싸진다(고정권 40,000 G가 상한)
// 걸면 지갑에서 빠져 wallet.lbh(판)·lbv(G)로 맡김. 추첨이 끝나면: 몰려서 추첨(roll)에 안 들어감 → 돌려받음 · 추첨에서 뽑힘 → 그 추첨에서 떨어진 사람들에게 똑같이 나눔 · 추첨에서 떨어짐 → 사라짐
export const laneBetBack = (pid, rid) => S.store.tx('wallet', pid, (w) => (w && w.lbh === rid ? { ...w, adj: r2((+w.adj || 0) + (+w.lbv || 0)), lbh: '', lbv: 0, ...(+w.lbv ? { log: logPush(w, { k: 'lback', v: +w.lbv }) } : {}) } : null)).catch(() => {});
export const laneBetSpend = (pid, rid, n) => S.store.tx('wallet', pid, (w) => (w && w.lbh === rid ? { ...w, lbh: '', lbv: 0, log: logPush(w, { k: 'lspent', v: 0, n }) } : null)).catch(() => {});
export const lanePay = (pid, rid, v, n) => S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; if (w.lpd?.[rid] || !(v > 0)) return null; return { ...w, adj: r2((+w.adj || 0) + v), lpd: { ...prune(w.lpd, 30), [rid]: dayNo() }, log: logPush(w, { k: 'lpay', v, n }) }; }).catch(() => {});
act('mkStk', (d) => spend(async (pid) => {
  await stockTick();
  const id = d.id, buy = d.t === 'buy', q = Math.floor(+document.getElementById('mkstk-q')?.value || 0), H = hrNo(), sd = stockDoc();
  if (!sd || +sd.h !== H) throw new Error('주가를 새로 받는 중이에요. 잠시 뒤 다시 눌러 주세요');
  if (q <= 0) throw new Error('수량을 넣어 주세요');
  if (pDel(id)) throw new Error('명단에서 빠진 선수의 코인은 사고팔 수 없어요(가진 주식은 그때 값으로 돌려받아요)');
  const p = +sd.px[id]; if (!p) throw new Error('없는 종목이에요');
  if (buy && id === pid) throw new Error('내 종목은 살 수 없어요(내 경기 결과로 값이 움직여서). 이미 가진 건 팔 수 있어요');
  const amt = q * p, f = Math.ceil(amt * (buy ? MK.BUY_FEE : MK.SELL_FEE));
  if (!confirm(`${coinName(id)} ${q}주를 ${buy ? '살까요' : '팔까요'}?\n1주 ${gtxt(p)} × ${q} = ${gtxt(amt)} · 수수료 ${gtxt(f)}\n${buy ? '내는 돈' : '받는 돈'} ${gtxt(buy ? amt + f : amt - f)}`)) return;
  await wtx(pid, (w, can) => {
    if (+w.sth?.[id] === H) throw new Error('같은 종목은 한 시간에 한 번만 사고팔 수 있어요');
    const e = +sd.dl?.[id]?.n || 0, s0 = w.stk?.[id], s = s0 && (+s0.e || 0) === e ? s0 : { q: 0, c: 0 }; // 상장폐지 전 주식은 없는 것으로
    const stk = { ...w.stk }, sth = { ...w.sth, [id]: H }, dv = +sd.dps?.[id] || 0, pd = divOne(s, dv); // 사고팔기 전에 쌓인 배당을 먼저 받는다
    let log = pd ? logPush(w, { k: 'div', v: pd, n: coinName(id) }) : w.log;
    if (buy) {
      if (!can(amt + f)) throw new Error('쓸 수 있는 돈이 모자라요');
      if (invested(w) + amt > MK.STK_CAP) throw new Error(`주식은 산 금액 합 ${gtxt(MK.STK_CAP)}까지만 가질 수 있어요`);
      stk[id] = { q: +s.q + q, c: +s.c + amt, d: dv, e };
      return { ...w, adj: r2((+w.adj || 0) - amt - f + pd), stk, sth, log: logPush({ log }, { k: 'sbuy', v: -(amt + f), f, n: `${coinName(id)} ${q}주` }) };
    }
    if (q > +s.q) throw new Error('가진 주식보다 많이 팔 수 없어요');
    const left = +s.q - q, c2 = left ? Math.round(+s.c * left / +s.q) : 0, cp = +s.c - c2; if (left) stk[id] = { q: left, c: c2, d: dv, e }; else delete stk[id];
    const sr = { p: r2((+w.sr?.p || 0) + (amt - f) - cp), c: (+w.sr?.c || 0) + cp }; // 실현 손익(주식 수익률 순위)
    return { ...w, adj: r2((+w.adj || 0) + amt - f + pd), stk, sth, sr, log: logPush({ log }, { k: 'ssell', v: amt - f, f, n: `${coinName(id)} ${q}주` }) };
  });
  // 거래량(시간별)·체결 내역(최근 30건): 모두가 보는 주식 문서에. 실패해도 거래는 그대로
  S.store.tx('mkh', 'stock', (r) => { if (!r) return null; const vol = { ...(r.vol || {}) }, v = { ...(vol[id] || {}) }; v[H] = (+v[H] || 0) + q; for (const k of Object.keys(v)) if (+k < H - MK.HIST) delete v[k]; vol[id] = v; return { ...r, vol, tr: [{ id, t: buy ? 'b' : 's', q, p, at: Date.now(), by: pid }, ...(r.tr || [])].slice(0, 30) }; }).catch(() => {});
  toast(buy ? `${coinName(id)} ${q}주를 샀어요` : `${coinName(id)} ${q}주를 팔았어요`);
}));

// ---------- 거래장 ----------
// 물건: item(상점 물건, wallet.inv) · champ(챔피언) · skin(스킨) · shard(가챠 조각) — 가챠 물건은 gacha/{선수}
const champs = () => Object.fromEntries((S.champs || []).map((c) => [c.id, c]));
const tile = (id, num = 0) => `https://ddragon.leagueoflegends.com/cdn/img/champion/tiles/${id === 'Fiddlesticks' ? 'FiddleSticks' : id}_${num}.jpg`;
const TIER_N = { common: '일반', epic: '에픽', legendary: '전설', ultimate: '궁극', mythic: '신화', transcendent: '초월' };
export const itName = (it) => it.k === 'item' ? (shopBy(it.id)?.n || it.name || it.id) + (it.n > 1 ? ` ×${it.n}` : '') : it.k === 'champ' ? `${champs()[it.id]?.name || it.name || it.id} (챔피언)` : it.k === 'skin' ? (it.name || '스킨') : `가챠 조각 ×${it.n}`;
const itArt = (it, cls = '') => it.k === 'item' ? artItem(shopBy(it.id) || { e: it.e, img: it.img }, cls) : it.k === 'shard' ? `<span class="mk-art ${cls}"><i>💠</i><b>${it.n}</b></span>` : `<span class="mk-art img ${cls}"><img src="${tile(it.k === 'skin' ? it.c : it.id, it.k === 'skin' ? +it.num : 0)}" alt="" loading="lazy" decoding="async" width="56" height="56"></span>`;
const itKey = (it) => it.k === 'item' ? 'i:' + it.id : it.k === 'champ' ? 'c:' + it.id : it.k === 'skin' ? 's:' + it.id : 'sh';
const itKind = (it) => it.k === 'item' ? (perm(it.id) ? 'deco' : 'use') : it.k;
const KIND_N = { all: '전체', deco: '꾸미기', use: '사용 아이템', champ: '챔피언', skin: '스킨', shard: '조각' };
const minBid = (l) => (l.bid ? +l.bid.v + Math.max(10, Math.ceil(+l.bid.v * 0.05)) : +l.start);
const leftTxt = (ms) => { if (ms <= 0) return '마감'; const m = Math.ceil(ms / 60e3); return m < 60 ? `${m}분` : m < 1440 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${Math.floor(m / 1440)}일 ${Math.floor((m % 1440) / 60)}시간`; };
// 가챠 문서에서 꺼내기·넣기
function gTake(d, it) {
  const n = { ...d, champs: { ...(d.champs || {}) }, skins: { ...(d.skins || {}) }, shards: +d.shards || 0 };
  if (it.k === 'champ') { if ((+n.champs[it.id] || 0) < 1) return null; n.champs[it.id] -= 1; if (!n.champs[it.id]) delete n.champs[it.id]; }
  else if (it.k === 'skin') { const x = n.skins[it.id]; if (!x || (+x.n || 0) < 1) return null; if (x.n > 1) n.skins[it.id] = { ...x, n: x.n - 1 }; else delete n.skins[it.id]; }
  else if (it.k === 'shard') { if (n.shards < it.n) return null; n.shards -= it.n; }
  return n;
}
function gGive(d, it) {
  const n = { ...d, champs: { ...(d.champs || {}) }, skins: { ...(d.skins || {}) }, shards: +d.shards || 0 };
  if (it.k === 'champ') n.champs[it.id] = (+n.champs[it.id] || 0) + 1;
  else if (it.k === 'skin') { const x = n.skins[it.id]; n.skins[it.id] = x ? { ...x, n: (+x.n || 0) + 1 } : { n: 1, c: it.c, num: +it.num, name: it.name, tier: it.tier || '' }; }
  else if (it.k === 'shard') n.shards += it.n;
  return n;
}
// 물건 꺼내기(등록) · 넣기(낙찰·되돌림). 표시(esc·rcv)로 두 번 하지 않는다
async function escrow(pid, lid, it) {
  if (it.k === 'item') return wtx(pid, (w) => { if ((+w.inv?.[it.id] || 0) < it.n) throw new Error('물건이 모자라요'); if (equipped(pid, it.id) && +w.inv[it.id] <= it.n) throw new Error('달고 있는 꾸미기는 먼저 떼어 주세요'); return { ...w, inv: { ...w.inv, [it.id]: +w.inv[it.id] - it.n }, esc: { ...w.esc, [lid]: { it, at: Date.now() } } }; });
  return S.store.tx('gacha', pid, (d) => { if (!d) throw new Error('가챠 보관함이 없어요'); const n = gTake(d, it); if (!n) throw new Error('물건이 모자라요'); return { ...n, mkEsc: { ...(d.mkEsc || {}), [lid]: { it, at: Date.now() } } }; });
}
async function receive(pid, lid, it) {
  if (it.k === 'item') return S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; if (w.rcv?.[lid]) return null; return { ...w, inv: { ...w.inv, [it.id]: (+w.inv?.[it.id] || 0) + it.n }, rcv: { ...prune(w.rcv), [lid]: dayNo() } }; });
  return S.store.tx('gacha', pid, (d0) => { const d = d0 || { pid, used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] }; if (d.mkRcv?.[lid]) return null; return { ...gGive(d, it), mkRcv: { ...prune(d.mkRcv), [lid]: dayNo() } }; });
}
// 내가 낼 수 있는 물건 목록(보관함 + 가챠)
async function sources(pid) {
  await loadChamps().catch(() => {});
  const w = wal(pid) || {}, out = [], C = champs(), p = S.store.data.players?.[pid] || {};
  for (const [k, n] of Object.entries(w.inv || {})) { const x = shopBy(k); if (!x || (+n || 0) < 1) continue; const lock = equipped(pid, k) && +n <= 1; out.push({ it: { k: 'item', id: k, n: 1, name: x.n }, max: perm(k) ? 1 : +n, why: lock ? '달고 있어요 (먼저 떼기)' : '' }); }
  const g = await S.store.get('gacha', pid).catch(() => null);
  if (g) {
    for (const [id, n] of Object.entries(g.champs || {})) { const c = C[id]; if (!c || (+n || 0) < 1) continue; const lock = +n <= 1 && p.champ === c.name; out.push({ it: { k: 'champ', id, n: 1, name: c.name }, max: 1, why: lock ? '선수 카드에 쓰는 중' : '' }); }
    for (const [sid, x] of Object.entries(g.skins || {})) { if (!x || (+x.n || 0) < 1) continue; const c = C[x.c]; const lock = +x.n <= 1 && p.skin?.champ === c?.name && +p.skin?.num === +x.num; out.push({ it: { k: 'skin', id: sid, c: x.c, num: +x.num, name: x.name || '스킨', tier: x.tier || '', n: 1 }, max: 1, why: lock ? '선수 카드에 쓰는 중' : '' }); }
    if ((+g.shards || 0) > 0) out.push({ it: { k: 'shard', n: 1 }, max: +g.shards, why: '' });
  }
  return out;
}
const myOpen = (pid) => LST().filter((l) => l.by === pid && lstate(l).k === 'open').length;
act('mkSell', () => spend(async (pid) => {
  if (myOpen(pid) >= MK.LIST_MAX) throw new Error(`동시에 ${MK.LIST_MAX}개까지만 올릴 수 있어요`);
  const list = await sources(pid);
  if (!list.length) throw new Error('올릴 물건이 없어요. 상점에서 사거나 가챠에서 뽑아 보세요');
  SELL.list = list; SELL.i = list.findIndex((x) => !x.why);
  modal(sellHTML(), 'mk-sheet mk-sellw');
}));
const SELL = { list: [], i: -1, q: '' };
// 팔 때 추천 가격(2026-12-09): 같은 물건의 최근 거래가(1개당) · 남이 올린 즉시 구매 최저가(1개당) · 상승권이면 가장 비싼 구매 주문
//  추천 즉시 구매가(1개당) = 최저가가 있으면 최저가 − 10 G(최근 거래가가 더 낮으면 최근 거래가), 없으면 최근 거래가 · 추천 시작가 = 그 70%(10 G 단위)
const lowBuy = (key, pid) => { const xs = LST().filter((l) => itKey(l.it) === key && l.by !== pid && +l.buy && lstate(l).k === 'open').map((l) => +l.buy / Math.max(1, +l.it.n || 1)); return xs.length ? Math.round(Math.min(...xs)) : 0; };
const r10 = (v) => Math.max(MK.MIN_START, Math.round(v / 10) * 10);
function sellRec(it, pid = me()) {
  const key = itKey(it), avg = recentPrice(key), low = lowBuy(key, pid), ob = it.k === 'item' ? ordBest(it.id, pid) : null;
  const unit = low ? Math.min(low - 10, avg || Infinity) : avg;
  return { avg, low, ob, unit: unit > 0 ? r10(unit) : 0, start: unit > 0 ? r10(unit * 0.7) : avg || 1000 };
}
function sellTip(it, n, start, buy) {
  const r = sellRec(it), per = (v) => (v ? v / n : 0), rows = [];
  rows.push(`<span><small>최근 거래가</small><b class="mono">${r.avg ? r.avg.toLocaleString() : '—'}</b></span>`);
  rows.push(`<span><small>지금 즉시 구매 최저가</small><b class="mono">${r.low ? r.low.toLocaleString() : '—'}</b></span>`);
  if (r.ob) rows.push(`<span class="ob"><small>구매 주문 최고가</small><b class="mono">${(+r.ob.p).toLocaleString()}</b></span>`);
  const warn = [], ref = r.avg || r.low;
  if (ref && buy && per(buy) < ref * 0.5) warn.push(`즉시 구매가가 시세의 절반도 안 돼요(1개당 ${Math.round(per(buy)).toLocaleString()} G)`);
  if (ref && start && per(start) > ref * 2) warn.push('시작가가 시세의 2배가 넘어서 안 팔릴 수 있어요');
  if (r.ob && buy && per(buy) <= +r.ob.p && n <= +r.ob.n) warn.push(`올리면 ${nameOf(r.ob.by)}님의 구매 주문에 <b>바로 팔려요</b>(즉시 구매가 ${gtxt(buy)})`);
  return `<div class="mk-stipv"><small class="mut">1개당</small>${rows.join('')}</div>
    ${r.unit || r.ob ? `<div class="mk-stipb">${r.unit ? `<button type="button" class="btn ghost xs" data-a="mkSellRec">추천가 넣기 · 즉시 ${(r.unit * n).toLocaleString()} / 시작 ${r10(r.unit * n * 0.7).toLocaleString()}</button>` : ''}${r.ob && n <= +r.ob.n ? `<button type="button" class="btn gold xs" data-a="mkSellOrd">주문가로 바로 팔기 · ${(+r.ob.p * n).toLocaleString()} G</button>` : ''}</div>` : '<p class="mut sm">아직 거래 기록이 없어요. 시작가를 낮게 두면 입찰이 붙기 쉬워요</p>'}
    ${warn.map((x) => `<p class="mk-stipw">${x}</p>`).join('')}`;
}
const sellForm = () => document.getElementById('mksell');
const sellN = (f) => Math.max(1, Math.floor(+(f.elements.n?.value) || 1));
const tipRe = () => { const f = sellForm(), cur = SELL.list[SELL.i], el = document.getElementById('mksell-tip'); if (!f || !cur || !el) return; el.innerHTML = sellTip(cur.it, sellN(f), Math.floor(+f.elements.start.value || 0), Math.floor(+f.elements.buy.value || 0)); };
act('mkSellRec', () => { const f = sellForm(), cur = SELL.list[SELL.i]; if (!f || !cur) return; const r = sellRec(cur.it), n = sellN(f); if (!r.unit) return; f.elements.buy.value = r.unit * n; f.elements.start.value = r10(r.unit * n * 0.7); tipRe(); });
act('mkSellOrd', () => { const f = sellForm(), cur = SELL.list[SELL.i]; if (!f || !cur) return; const r = sellRec(cur.it), n = sellN(f); if (!r.ob) return; f.elements.buy.value = +r.ob.p * n; f.elements.start.value = +r.ob.p * n; tipRe(); });
document.addEventListener('input', (e) => { if (e.target.closest?.('#mksell')) tipRe(); });
function sellHTML() {
  const f = SELL.q.trim(), rows = SELL.list.map((x, i) => ({ x, i })).filter(({ x }) => !f || itName(x.it).includes(f));
  const cur = SELL.list[SELL.i];
  return `${mh('경매 올리기')}<input class="inp" id="mksell-q" placeholder="물건 찾기" value="${esc(SELL.q)}" autocomplete="off">
    <div class="mk-src">${rows.map(({ x, i }) => `<button class="mk-srcit ${i === SELL.i ? 'on' : ''}" data-a="mkSellPick" data-i="${i}" ${x.why ? `disabled title="${esc(x.why)}"` : ''}>${itArt(x.it, 'sm')}<span><b>${esc(itName({ ...x.it, n: 1 }))}</b><small>${x.why ? esc(x.why) : x.max > 1 ? `${x.max}개 보유` : KIND_N[itKind(x.it)]}</small></span></button>`).join('') || '<p class="mut sm">찾는 물건이 없어요</p>'}</div>
    ${cur ? `<form id="mksell" class="mk-sellf">
      ${cur.max > 1 ? `<label class="fld"><span>수량 <small class="mut">(최대 ${cur.max})</small></span><input class="inp" name="n" type="number" min="1" max="${cur.max}" value="1"></label>` : ''}
      <div class="mk-stip" id="mksell-tip">${sellTip(cur.it, 1, 0, 0)}</div>
      <label class="fld"><span>시작가</span><input class="inp" name="start" type="number" min="${MK.MIN_START}" step="10" value="${sellRec(cur.it).start}" required></label>
      <label class="fld"><span>즉시 구매가 <small class="mut">(비우면 없음)</small></span><input class="inp" name="buy" type="number" min="${MK.MIN_START}" step="10" placeholder="없음"></label>
      <label class="fld"><span>기간</span><select class="inp" name="dur">${MK.DURS.map((h) => `<option value="${h}" ${h === 24 ? 'selected' : ''}>${h}시간</option>`).join('')}</select></label>
      <p class="hint">팔리면 판매 수수료(${FEE_TXT})를 떼고 받아요. 입찰이 없으면 언제든 취소할 수 있고, 안 팔리면 물건이 그대로 돌아와요.</p>
      <button class="btn pri block">경매 올리기</button></form>` : '<p class="mut sm">올릴 물건을 골라 주세요</p>'}`;
}
const resell = () => { const el = document.querySelector('#modal.on .mk-sellw'); if (!el) return; const q = document.getElementById('mksell-q'), pos = q?.selectionStart; el.innerHTML = sellHTML(); const nq = document.getElementById('mksell-q'); if (q && document.activeElement !== nq && SELL.focus) { nq.focus(); try { nq.setSelectionRange(pos, pos); } catch {} } };
act('mkSellPick', (d) => { SELL.i = +d.i; SELL.focus = false; resell(); });
document.addEventListener('input', (e) => { if (e.target.id === 'mksell-q') { SELL.q = e.target.value; SELL.focus = true; resell(); } });
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'mksell') return;
  e.preventDefault();
  const f = new FormData(e.target), cur = SELL.list[SELL.i]; if (!cur) return;
  const n = Math.max(1, Math.min(cur.max, Math.floor(+f.get('n') || 1))), start = Math.floor(+f.get('start') || 0), buy = Math.floor(+f.get('buy') || 0), dur = MK.DURS.includes(+f.get('dur')) ? +f.get('dur') : 24;
  if (start < MK.MIN_START) return toast(`시작가는 ${MK.MIN_START} G 이상이어야 해요`);
  if (buy && buy < start) return toast('즉시 구매가는 시작가보다 커야 해요');
  spend(async (pid) => {
    if (myOpen(pid) >= MK.LIST_MAX) throw new Error(`동시에 ${MK.LIST_MAX}개까지만 올릴 수 있어요`);
    const it = { ...cur.it, n }, lid = uid(), now = xnow();
    await escrow(pid, lid, it);
    const fill = await ordFill(pid, it, buy); // 맞는 구매 주문이 있으면 올리자마자 그 주문에 팔림
    try { await S.store.put('mlist', lid, { at: now, fv: 2, by: pid, it, nm: itName(it), start, buy, end: now + dur * H_MS, bid: null, nb: 0, bh: [], st: 'open', bought: fill ? { p: fill.by, v: buy, at: now, ord: fill.oid } : null, ann: !!fill, got: false, fin: false, upto: 9e15, deleted: false }); }
    catch (er) { if (fill) await ordUndo(fill.oid, n, buy); await receive(pid, 'x' + lid, it).catch(() => {}); throw new Error('올리지 못해 물건을 돌려드렸어요: ' + (er.code || er.message)); }
    closeModal();
    if (fill) {
      announce({ by: pid, it, bought: { p: fill.by, v: buy } }, true);
      ntPush(fill.by, 'ord', `구매 주문 체결 · '${itName(it)}'을(를) ${nameOf(pid)}님에게서 ${gtxt(buy)}에 샀어요 (시장 화면을 열면 보관함에 들어와요)`, '#/mauc');
      toast(`'${itName(it)}'이(가) ${nameOf(fill.by)}님의 구매 주문에 바로 팔렸어요 · ${gtxt(buy)}`); burst(innerWidth / 2, innerHeight / 3, 50, ['#f6e3a8', '#d9a441', '#fff']); settle();
      return;
    }
    toast(`'${itName(it)}' 경매를 올렸어요 (${dur}시간)`);
    if (it.k === 'item' && perm(it.id)) sysChat(`🔔 거래장 · 사이트에 단 하나뿐인 '${itName(it)}'이(가) 올라왔어요! 시작가 ${gtxt(start)}${buy ? ` · 즉시 구매 ${gtxt(buy)}` : ''}`);
  });
});
act('mkBid', (d) => spend(async (pid) => {
  const l = S.store.data.mlist?.[d.id]; if (!l) throw new Error('없는 경매예요');
  if (l.by === pid) throw new Error('내 경매에는 입찰할 수 없어요');
  if (l.bid?.p === pid) throw new Error('이미 최고 입찰자예요');
  const min = minBid(l), v = d.v ? Math.max(min, Math.floor(+d.v)) : Math.floor(+prompt(`입찰 금액 (최소 ${gtxt(min)}${+l.buy ? ` · 즉시 구매가 ${gtxt(l.buy)}` : ''})`, String(min)) || 0);
  if (!v) return;
  if (d.v && !confirm(`'${itName(l.it)}'에 ${gtxt(v)}로 입찰할까요?`)) return;
  if (v < min) throw new Error(`최소 ${gtxt(min)} 이상 불러야 해요`);
  if (+l.buy && v >= +l.buy) return buyNow(pid, l.id);
  if (money(pid).avail < v) throw new Error('쓸 수 있는 돈이 모자라요');
  let prev = null;
  await S.store.tx('mlist', l.id, (x) => {
    const now = xnow(); if (!x || lstate(x, now).k !== 'open') throw new Error('이미 끝난 경매예요');
    if (x.bid?.p === pid) throw new Error('이미 최고 입찰자예요');
    prev = x.bid ? { ...x.bid } : null;
    if (v < minBid(x)) throw new Error(`그사이 더 높은 입찰이 있었어요 (최소 ${gtxt(minBid(x))})`);
    return { ...x, bid: { p: pid, v, at: now }, nb: (+x.nb || 0) + 1, bh: [{ p: pid, v, at: now }, ...(x.bh || [])].slice(0, 10), end: +x.end - now < MK.SNIPE ? now + MK.SNIPE : +x.end };
  });
  toast(`${gtxt(v)}에 입찰했어요. 더 높은 입찰이 나오면 돈은 바로 풀려요`);
  if (prev && prev.p !== pid) ntPush(prev.p, 'outbid', `'${itName(l.it)}' 입찰이 밀렸어요 · ${nameOf(pid)}님 ${gtxt(v)} (내 입찰 ${gtxt(prev.v)}, 돈은 풀렸어요)`, '#/mauc');
}));
act('mkBuyNow', (d) => spend(async (pid) => { const l = S.store.data.mlist?.[d.id]; if (!l) throw new Error('없는 경매예요'); if (!confirm(`'${itName(l.it)}'을(를) ${gtxt(l.buy)}에 바로 살까요?`)) return; await buyNow(pid, l.id); }));
async function buyNow(pid, id) {
  const l = S.store.data.mlist?.[id]; if (!l || !+l.buy) throw new Error('즉시 구매가 없는 경매예요');
  if (l.by === pid) throw new Error('내 경매는 살 수 없어요');
  const holdHere = l.bid?.p === pid ? +l.bid.v : 0;
  if (money(pid).avail + holdHere < +l.buy) throw new Error('쓸 수 있는 돈이 모자라요');
  let prev = null;
  await S.store.tx('mlist', id, (x) => { const now = xnow(); if (!x || lstate(x, now).k !== 'open') throw new Error('이미 끝난 경매예요'); prev = x.bid ? { ...x.bid } : null; return { ...x, bought: { p: pid, v: +x.buy, at: now }, ann: true }; });
  announce({ ...l, bought: { p: pid, v: +l.buy } }, true);
  ntPush(l.by, 'sold', `'${itName(l.it)}'이(가) ${nameOf(pid)}님에게 즉시 구매로 팔렸어요 · ${gtxt(+l.buy)} (수수료 뗀 돈은 시장 화면을 열면 들어와요)`, '#/mauc');
  if (prev && prev.p !== pid) ntPush(prev.p, 'outbid', `'${itName(l.it)}'을(를) ${nameOf(pid)}님이 즉시 구매했어요 · 내 입찰 ${gtxt(prev.v)}은 풀렸어요`, '#/mauc');
  toast(`'${itName(l.it)}'을(를) 샀어요!`); burst(innerWidth / 2, innerHeight / 3, 60, ['#f6e3a8', '#d9a441', '#fff']);
  settle();
}
act('mkCancel', (d) => spend(async (pid) => {
  const l = S.store.data.mlist?.[d.id]; if (!l || l.by !== pid) throw new Error('내 경매가 아니에요');
  if (l.bid) throw new Error('입찰이 있으면 취소할 수 없어요');
  if (!confirm(`'${itName(l.it)}' 경매를 내릴까요? 물건은 보관함으로 돌아와요`)) return;
  await S.store.tx('mlist', l.id, (x) => { if (!x || lstate(x).k !== 'open' || x.bid) throw new Error('이미 입찰이 있거나 끝난 경매예요'); return { ...x, st: 'cancel', end: xnow() }; });
  toast('경매를 내렸어요'); settle();
}));
// 채팅 알림(팔렸을 때 한 번): 즉시 구매는 산 사람이, 마감 낙찰은 그 뒤 처음 본 사람이 ann 표시와 함께 올린다
function announce(l, now) { const s = lstate(l); if (s.k !== 'sold') return; sysChat(`🏷️ 거래장 · ${nameOf(l.by)}님의 '${itName(l.it)}' → ${nameOf(s.p)}님이 ${gtxt(s.v)}에 ${now ? '즉시 구매' : '낙찰'}했어요`); }
// 정산: 내 몫(돈 반영·물건 받기), 끝난 경매 알림·마무리(fin), 등록하다 멈춘 물건 되돌리기. 시장 화면을 볼 때 한 번씩
const ST = { busy: false, at: 0 };
export async function settle() {
  if (!live() || ST.busy || !S.store.loaded('mlist') || !S.store.loaded('wallet')) return;
  ST.busy = true; ST.at = Date.now();
  const pid = me(), now = xnow();
  try {
    for (const l of LST()) {
      if (l.fin) continue;
      const s = lstate(l, now); if (s.k === 'open') continue;
      // 알림
      if (s.k === 'sold' && !l.ann) { let ok = false; await S.store.tx('mlist', l.id, (x) => { if (!x || x.ann) return null; ok = true; return { ...x, ann: true }; }).catch(() => {}); if (ok) { announce(l, false); if (!l.bought) { ntPush(s.p, 'won', `'${itName(l.it)}' 낙찰! ${gtxt(s.v)} · 시장 화면을 열면 보관함에 들어와요`, '#/mauc'); ntPush(l.by, 'sold', `'${itName(l.it)}'이(가) ${nameOf(s.p)}님에게 ${gtxt(s.v)}에 낙찰됐어요`, '#/mauc'); } } }
      // 내 돈
      if (pid && s.k === 'sold' && (l.by === pid || s.p === pid) && !wal(pid)?.done?.[l.id]) {
        const delta = (l.by === pid ? s.v - feeOf(l, s.v) : 0) - (s.p === pid ? s.v : 0);
        await S.store.tx('wallet', pid, (w0) => { const w = { ...blankW(pid), ...(w0 || {}) }; if (w.done?.[l.id]) return null; const esc2 = { ...(w.esc || {}) }; delete esc2[l.id]; return { ...w, adj: (+w.adj || 0) + delta, done: { ...prune(w.done, 120), [l.id]: dayNo() }, esc: esc2, log: logPush(w, { k: l.by === pid ? 'asell' : 'abuy', v: delta, n: itName(l.it) }) }; }).catch((e) => console.warn(e));
      }
      // 내 물건(낙찰자 또는 되돌려 받는 판매자)
      const to = s.k === 'sold' ? s.p : l.by;
      if (pid && to === pid && !l.got) { try { await receive(pid, l.id, l.it); await S.store.patch('mlist', l.id, { got: true }); if (s.k === 'sold') toast(`경매로 산 '${itName(l.it)}'이(가) 보관함에 들어왔어요`); } catch (e) { console.warn(e); } }
    }
    // 마무리: 양쪽 정산·물건 전달이 끝난 경매는 fin(7일 뒤부터 구독에서 빠짐)
    for (const l of LST()) {
      if (l.fin) continue; const s = lstate(l, now); if (s.k === 'open') continue;
      const ok = s.k === 'sold' ? l.got && !!wal(l.by)?.done?.[l.id] && !!wal(s.p)?.done?.[l.id] : l.got;
      if (ok) await S.store.tx('mlist', l.id, (x) => (x && !x.fin ? { ...x, fin: true, upto: Date.now() } : null)).catch(() => {});
    }
    // 등록하다 멈춘 물건(경매 문서가 안 생김): 3분 지나면 되돌림. 경매 문서가 있으면 표시만 지움(3일 넘은 표시는 되돌리지 않고 지움)
    if (pid) {
      const w = wal(pid), ids = new Set(Object.keys(S.store.data.mlist || {}));
      const es0 = Object.entries(w?.esc || {}).filter(([lid, e]) => ids.has(lid) || Date.now() - +e.at > 180e3);
      if (es0.length) await S.store.tx('wallet', pid, (w0) => {
        if (!w0?.esc) return null; const es = { ...w0.esc }, inv = { ...(w0.inv || {}) }; let ch = false;
        for (const [lid, e] of es0) { if (!es[lid]) continue; if (!ids.has(lid) && Date.now() - +e.at < 3 * D_MS) inv[e.it.id] = (+inv[e.it.id] || 0) + e.it.n; delete es[lid]; ch = true; }
        return ch ? { ...w0, inv, esc: es } : null;
      }).catch(() => {});
      await gEscCheck(pid, ids);
      await dlClaim(pid);
      { const bw = wal(pid), bd = S.store.data.meta?.board; if (bw?.lbh && bd && (bd.rid !== bw.lbh || bd.status === 'closed')) { if (+bw.lbv) await laneBetBack(pid, bw.lbh); else await S.store.tx('wallet', pid, (w) => { if (!w || w.lbh !== bw.lbh) return null; const k = lbtOf(w.lbk) ? w.lbk : 'lb'; return { ...w, lbh: '', lbk: '', inv: { ...w.inv, [k]: (+w.inv?.[k] || 0) + 1 }, log: logPush(w, { k: 'refund', n: lbtName(lbtOf(k)) }) }; }).catch(() => {}); } } // 추첨 없이 닫힌 판에 건 돈·쓴 상승권은 돌려준다
      await divClaim(pid);
      for (const [id, x] of Object.entries(wal(pid)?.gxb || {})) await gbGive(pid, id, +x.n || 0).catch(() => {}); // 조각 사기가 중간에 끊긴 것 마무리
      await xmasConv(pid).catch((e) => console.warn('[market] 크리스마스 아이템 환전 실패', e));
      for (const x of fdList(wal(pid))) if (xnow() >= fdDue(x)) { await fdOut(pid, x.id, false).catch(() => {}); toast(`정기예금 만기 · ${gtxt(fdVal(x))}가 들어왔어요`); }
    }
    // 화제 알림: 한정판 경매 마감 10분 전(한 번, 처음 본 사람이)
    for (const l of LST()) {
      if (l.a10 || l.it.k !== 'item' || !perm(l.it.id) || lstate(l, now).k !== 'open' || +l.end - now > 10 * 60e3) continue;
      let ok = false; await S.store.tx('mlist', l.id, (x) => { if (!x || x.a10 || lstate(x).k !== 'open') return null; ok = true; return { ...x, a10: true }; }).catch(() => {});
      if (ok) sysChat(`⏰ 거래장 · 한정판 '${itName(l.it)}' 마감 10분 전! ${l.bid ? `현재가 ${gtxt(l.bid.v)}` : `시작가 ${gtxt(l.start)} · 아직 입찰 없음`}`);
    }
  } finally { ST.busy = false; }
}
// 가챠 물건 등록이 멈췄을 때: gacha.mkEsc 에 남아 있고 경매 문서가 없으면 3분 뒤 되돌림(가챠 문서는 30분에 한 번만 확인)
const GE = {};
async function gEscCheck(pid, ids) {
  if (GE[pid] && Date.now() - GE[pid] < 30 * 60e3) return;
  GE[pid] = Date.now();
  const d = await S.store.get('gacha', pid).catch(() => null); if (!d?.mkEsc) return;
  const stale = Object.entries(d.mkEsc).filter(([lid, e]) => ids.has(lid) || Date.now() - +e.at > 180e3);
  if (!stale.length) return;
  await S.store.tx('gacha', pid, (x) => { if (!x) return null; let n = { ...x }; const es = { ...(x.mkEsc || {}) }; let ch = false; for (const [lid, e] of stale) { if (!es[lid]) continue; if (!ids.has(lid) && Date.now() - +e.at < 3 * D_MS) n = gGive(n, e.it); delete es[lid]; ch = true; } return ch ? { ...n, mkEsc: es } : null; }).catch(() => {});
}
// 팔린 시각(즉시 구매면 산 때, 아니면 마감) · 최근 거래가 = 같은 물건의 가장 최근 5건(팔린 시각 순) 1개당 평균, 10 G 단위
const soldAt = (l) => +l.bought?.at || +l.end;
const recentPrice = (key) => { const xs = LST().filter((l) => itKey(l.it) === key && lstate(l).k === 'sold').sort((a, b) => soldAt(a) - soldAt(b)).map((l) => lstate(l).v / Math.max(1, l.it.n || 1)); return xs.length ? Math.round(xs.slice(-5).reduce((a, b) => a + b, 0) / Math.min(5, xs.length) / 10) * 10 : 0; };
// ---------- 상승권 구매 주문(2026-12-09) ----------
// 사고 싶은 등급·1장당 최대 가격·장 수를 걸어 두면 그 돈(가격 × 남은 장 수)이 묶인다(money().hold).
// 걸 때: 이미 그 값 이하로 즉시 구매가가 있는 남의 경매는 싼 것부터 바로 산다. 남은 장 수만 주문으로 남음
// 그 뒤: 누가 그 등급을 즉시 구매가(1장당) ≤ 주문가로 올리면, 가장 비싼 주문(같으면 먼저 건 주문)에 바로 팔린다 — 올린 사람 화면에서
//        주문 장 수를 먼저 줄이고(mkt/ord 거래) 경매를 '즉시 구매됨'(bought.ord = 주문id)으로 만든다. 값은 판 사람이 정한 즉시 구매가(주문가보다 같거나 쌈)
// 취소하면 묶인 돈이 바로 풀림. 한 사람 동시에 3개 · 한 주문 10장까지. 끝난 주문은 14일 뒤 문서에서 정리
export const ORD = { MAX: 3, N: 10, PMAX: 100000 };
export function ordBest(k, pid) { return ORDS().filter((o) => o.k === k && o.by !== pid).sort((a, b) => +b.p - +a.p || +a.at - +b.at)[0] || null; }
const ordMine = (pid) => ORDS().filter((o) => o.by === pid).sort((a, b) => +b.at - +a.at);
async function ordTx(fn) {
  let out = null;
  await S.store.tx('mkt', 'ord', (r) => {
    const o = {}, now = Date.now();
    for (const [id, x] of Object.entries(r?.o || {})) if (x && (x.st === 'open' || now - (+x.end || +x.at || 0) < 14 * D_MS)) o[id] = { ...x };
    out = fn(o); return out ? { ...(r || {}), o, deleted: false } : null;
  });
  return out;
}
function ordFormHTML(pid, k) {
  const t = lbtOf(k) || LBT[0], r = lbMarket(pid).find((x) => x.t.k === t.k), def = r.avg || r.bestP || r.low || 1000;
  return `${mh('🛒 상승권 구매 주문')}<form id="mkord" class="mk-ordf">
    <label class="fld"><span>등급</span><select class="inp" name="k">${LBT.map((x) => `<option value="${x.k}" ${x.k === t.k ? 'selected' : ''}>${esc(lbtName(x))}</option>`).join('')}</select></label>
    <div class="row" style="gap:8px"><label class="fld grow"><span>1장당 최대 가격</span><input class="inp" name="p" type="number" min="${MK.MIN_START}" max="${ORD.PMAX}" step="10" value="${r10(def)}" required></label>
    <label class="fld" style="width:96px"><span>장 수</span><input class="inp" name="n" type="number" min="1" max="${ORD.N}" value="1" required></label></div>
    <div class="mk-ordpv" id="mkord-pv"></div>
    <p class="hint">걸어 둔 동안 <b>가격 × 장 수</b>만큼 돈이 묶여요(취소하면 바로 풀림). 지금 그 값 이하로 즉시 구매가가 있는 경매는 바로 사고, 나머지는 누가 그 값 이하로 올리면 자동으로 사져요. 실제로 내는 돈은 판 사람이 정한 즉시 구매가예요(주문가보다 같거나 싸요). 산 상승권은 시장 화면을 열면 보관함에 들어와요.</p>
    <button class="btn pri block">주문 걸기</button></form>`;
}
// 걸면 바로 살 수 있는 경매(남의 것 · 즉시 구매가 1장당 ≤ 주문가 · 장 수 안에서 싼 것부터)
function ordNow(pid, k, p, n) {
  const xs = LST().filter((l) => l.it.k === 'item' && l.it.id === k && l.by !== pid && +l.buy && lstate(l).k === 'open' && +l.buy / Math.max(1, +l.it.n || 1) <= p).sort((a, b) => +a.buy / (+a.it.n || 1) - +b.buy / (+b.it.n || 1));
  const out = []; let left = n;
  for (const l of xs) { const m = Math.max(1, +l.it.n || 1); if (m <= left) { out.push(l); left -= m; } if (!left) break; }
  return { now: out, left, cost: out.reduce((a, l) => a + +l.buy, 0) };
}
const ordVals = (f) => ({ k: String(f.elements.k.value), p: Math.floor(+f.elements.p.value || 0), n: Math.max(1, Math.min(ORD.N, Math.floor(+f.elements.n.value || 1))) });
function ordPv() {
  const f = document.getElementById('mkord'), el = document.getElementById('mkord-pv'), pid = me(); if (!f || !el || !pid) return;
  const v = ordVals(f), x = ordNow(pid, v.k, v.p, v.n), hold = v.p * x.left, need = x.cost + hold, av = Math.floor(money(pid).avail);
  el.innerHTML = `<span><small>지금 바로 사기</small><b class="mono">${v.n - x.left}장 · ${x.cost.toLocaleString()} G</b></span><span><small>주문으로 남김(묶이는 돈)</small><b class="mono">${x.left}장 · ${hold.toLocaleString()} G</b></span><span class="${need > av ? 'bad' : ''}"><small>쓸 수 있는 돈</small><b class="mono">${av.toLocaleString()}</b></span>${need > av ? '<em class="bad">쓸 수 있는 돈이 모자라요</em>' : ''}`;
}
act('mkOrd', (d) => { const pid = me(); if (!pid) return toast('로그인한 선수만 주문할 수 있어요'); if (!live()) return toast('시장이 열린 뒤에 할 수 있어요'); modal(ordFormHTML(pid, d.k), 'mk-sheet mk-ordw'); ordPv(); });
document.addEventListener('input', (e) => { if (e.target.closest?.('#mkord')) ordPv(); });
document.addEventListener('change', (e) => { if (e.target.closest?.('#mkord')) ordPv(); });
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'mkord') return;
  e.preventDefault();
  const v = ordVals(e.target), t = lbtOf(v.k);
  spend(async (pid) => {
    if (!t) throw new Error('등급을 골라 주세요');
    if (v.p < MK.MIN_START || v.p > ORD.PMAX) throw new Error(`1장당 가격은 ${MK.MIN_START}~${ORD.PMAX.toLocaleString()} G예요`);
    const x = ordNow(pid, v.k, v.p, v.n);
    if (x.left && ordMine(pid).length >= ORD.MAX) throw new Error(`구매 주문은 동시에 ${ORD.MAX}개까지 걸 수 있어요`);
    const av0 = money(pid).avail;
    if (av0 < x.cost + v.p * x.left) throw new Error('쓸 수 있는 돈이 모자라요');
    if (!confirm(`'${lbtName(t)}' 구매 주문\n1장당 최대 ${gtxt(v.p)} × ${v.n}장${x.now.length ? `\n· 지금 바로 사기: ${v.n - x.left}장 ${gtxt(x.cost)}` : ''}${x.left ? `\n· 주문으로 남김: ${x.left}장(묶이는 돈 ${gtxt(v.p * x.left)})` : ''}\n걸까요?`)) return;
    let got = 0, spent = 0;
    for (const l of x.now) { try { await buyNow(pid, l.id); got += Math.max(1, +l.it.n || 1); spent += +l.buy; } catch (er) { console.warn(er); } }
    const left = v.n - got;
    if (left > 0) {
      if (av0 - spent < v.p * left) { toast(got ? `${got}장을 샀어요. 남은 ${left}장은 돈이 모자라 주문하지 않았어요` : '쓸 수 있는 돈이 모자라요'); return; }
      if (ordMine(pid).length >= ORD.MAX) { toast(`${got}장을 샀어요. 주문은 동시에 ${ORD.MAX}개까지라 남은 ${left}장은 걸지 않았어요`); return; }
      const oid = uid();
      await ordTx((o) => { if (Object.values(o).filter((z) => z.by === pid && z.st === 'open' && +z.n > 0).length >= ORD.MAX) throw new Error(`구매 주문은 동시에 ${ORD.MAX}개까지 걸 수 있어요`); o[oid] = { by: pid, k: v.k, p: v.p, n: left, q: left, f: 0, fv: 0, at: Date.now(), st: 'open', end: 0 }; return true; });
    }
    closeModal();
    toast(left > 0 ? `${got ? `${got}장을 바로 샀고, ` : ''}${left}장 구매 주문을 걸었어요 (1장당 최대 ${gtxt(v.p)})` : `${got}장을 바로 샀어요`);
  });
});
act('mkOrdX', (d) => spend(async (pid) => {
  const o = ordDoc()[d.id]; if (!o || o.by !== pid) throw new Error('내 주문이 아니에요');
  if (!confirm(`'${lbtName(lbtOf(o.k))}' 구매 주문(남은 ${o.n}장)을 취소할까요? 묶인 ${gtxt(+o.p * +o.n)}이 풀려요`)) return;
  await ordTx((m) => { const z = m[d.id]; if (!z || z.by !== pid || z.st !== 'open') throw new Error('이미 끝난 주문이에요'); m[d.id] = { ...z, st: 'cancel', end: Date.now() }; return true; });
  toast('구매 주문을 취소했어요');
}));
// 경매를 올릴 때: 상승권 · 즉시 구매가가 있으면 맞는 주문을 찾아 그 주문의 장 수를 줄이고 산 사람(주문자)을 돌려준다(없으면 null)
async function ordFill(pid, it, buy) {
  if (it.k !== 'item' || !lbtOf(it.id) || !buy) return null;
  const n = Math.max(1, +it.n || 1), per = buy / n;
  for (let i = 0; i < 3; i++) {
    const o = ORDS().filter((z) => z.k === it.id && z.by !== pid && +z.p >= per && +z.n >= n).sort((a, b) => +b.p - +a.p || +a.at - +b.at)[0];
    if (!o) return null;
    const ok = await ordTx((m) => { const z = m[o.id]; if (!z || z.st !== 'open' || +z.n < n || +z.p < per) return null; const left = +z.n - n; m[o.id] = { ...z, n: left, f: (+z.f || 0) + n, fv: (+z.fv || 0) + buy, st: left ? 'open' : 'done', end: left ? 0 : Date.now() }; return true; }).catch(() => null);
    if (ok) return { oid: o.id, by: o.by };
  }
  return null;
}
const ordUndo = (oid, n, buy) => ordTx((m) => { const z = m[oid]; if (!z) return null; m[oid] = { ...z, n: +z.n + n, f: Math.max(0, (+z.f || 0) - n), fv: Math.max(0, (+z.fv || 0) - buy), st: z.st === 'cancel' ? 'cancel' : 'open', end: z.st === 'cancel' ? z.end : 0 }; return true; }).catch(() => {});

// 추첨 상승권 시세(거래장 위 띠·상점 뽑기 칸): 등급마다 최근 거래가(1개당)·마지막 거래·7일 거래 수·판매 중 수·남이 올린 즉시 구매 최저가(1개당) 경매
export function lbMarket(pid, now = xnow()) {
  const all = LST();
  return LBT.map((t) => {
    const key = 'i:' + t.k, mine = all.filter((l) => itKey(l.it) === key), per = (v, l) => v / Math.max(1, +l.it.n || 1);
    const sold = mine.filter((l) => lstate(l, now).k === 'sold').sort((a, b) => soldAt(b) - soldAt(a));
    const open = mine.filter((l) => lstate(l, now).k === 'open');
    const buyable = open.filter((l) => +l.buy && l.by !== pid).sort((a, b) => per(+a.buy, a) - per(+b.buy, b) || +a.end - +b.end);
    const bidOnly = open.filter((l) => l.by !== pid).sort((a, b) => per(a.bid ? +a.bid.v : +a.start, a) - per(b.bid ? +b.bid.v : +b.start, b));
    return { t, avg: recentPrice(key), last: sold[0] ? { v: Math.round(per(lstate(sold[0], now).v, sold[0])), at: soldAt(sold[0]) } : null,
      n7: sold.filter((l) => now - soldAt(l) < 7 * D_MS).length, open: open.length, best: buyable[0] || null, bestP: buyable[0] ? Math.round(per(+buyable[0].buy, buyable[0])) : 0,
      low: bidOnly[0] ? Math.round(per(bidOnly[0].bid ? +bidOnly[0].bid.v : +bidOnly[0].start, bidOnly[0])) : 0,
      ob: ordBest(t.k, ''), on: ORDS().filter((o) => o.k === t.k).reduce((a, o) => a + +o.n, 0) };
  });
}
function lbMarketHTML(pid) {
  const rows = lbMarket(pid);
  return `<section class="panel mk-lbm" data-k="lbm"><div class="ph"><b>🎲 추첨 상승권 시세</b><small class="mut">최근 거래가 = 최근 5건 평균(1장당) · 뽑기 한 번 ${gtxt(LBX.P)}</small><span class="grow"></span><a class="btn ghost xs" href="#/mshop">뽑기 하러 가기</a></div>
    <div class="mk-lbmg">${rows.map((r) => `<div class="mk-lbmc" style="--c:${r.t.c}"><div class="mk-lbmh"><b>${r.t.g}</b><span>×${r.t.w}</span><small>${+(r.t.r * 100).toFixed(1)}%</small></div>
      <dl><div><dt>최근 거래가</dt><dd>${r.avg ? G(r.avg) : '<span class="mut">거래 없음</span>'}</dd></div><div><dt>마지막 거래</dt><dd>${r.last ? `<span class="mono">${r.last.v.toLocaleString()}</span><small> · ${fmtDT(r.last.at)}</small>` : '<span class="mut">—</span>'}</dd></div><div><dt>7일 거래 · 판매 중</dt><dd class="mono">${r.n7}건 · ${r.open}개</dd></div><div class="ob"><dt>구매 주문</dt><dd>${r.ob ? `<span class="mono">${(+r.ob.p).toLocaleString()}</span><small> · ${r.on}장</small>` : '<span class="mut">없음</span>'}</dd></div></dl>
      ${r.best ? `<button class="btn gold xs block" data-a="mkLbBuy" data-k="${r.t.k}">최저가 바로 사기 · <b class="mono">${(+r.best.buy).toLocaleString()}</b> G${(+r.best.it.n || 1) > 1 ? ` <small>(${r.best.it.n}장)</small>` : ''}</button>` : r.low ? `<button class="btn ghost xs block" data-a="mkLbFind" data-k="${r.t.k}">입찰만 가능 · 최저 ${r.low.toLocaleString()} G</button>` : '<button class="btn ghost xs block" disabled>매물 없음</button>'}${pid ? `<button class="btn ghost xs block mk-lbo" data-a="mkOrd" data-k="${r.t.k}">🛒 구매 주문 걸기</button>` : ''}</div>`).join('')}</div>
    ${pid && ordMine(pid).length ? `<div class="mk-myord"><b>내 구매 주문</b><ul>${ordMine(pid).map((o) => { const t = lbtOf(o.k); return `<li style="--c:${t.c}"><b class="mk-lblg">${t.g}</b><span>1장당 최대 <b class="mono">${(+o.p).toLocaleString()}</b> G · 남은 ${o.n}장${+o.f ? ` · 산 ${o.f}장` : ''}</span><small class="mut">묶인 돈 ${(+o.p * +o.n).toLocaleString()} G</small><button class="btn ghost xs" data-a="mkOrdX" data-id="${o.id}">취소</button></li>`; }).join('')}</ul></div>` : ''}
    <p class="hint">보관함의 상승권은 위 '경매 올리기'로 팔 수 있어요. '최저가 바로 사기'는 다른 사람이 올린 즉시 구매가 중 1장당 가장 싼 경매를 사요(내 경매는 빼고). '구매 주문'은 사고 싶은 값을 걸어 두면, 누가 그 값 이하로 올릴 때 자동으로 사져요(그동안 돈이 묶임).</p></section>`;
}
// 최저가 바로 사기: 누른 순간 다시 계산(그사이 팔렸으면 다음 최저가) → 확인 → 즉시 구매
act('mkLbBuy', (d) => spend(async (pid) => {
  const r = lbMarket(pid).find((x) => x.t.k === d.k), l = r?.best;
  if (!l) throw new Error('지금 즉시 구매로 살 수 있는 매물이 없어요');
  const n = +l.it.n || 1;
  if (!confirm(`'${itName(l.it)}' 최저가 매물\n${gtxt(+l.buy)}${n > 1 ? ` (${n}장 · 1장당 ${gtxt(r.bestP)})` : ''} · 판매자 ${nameOf(l.by)}${r.avg ? `\n최근 거래가 ${gtxt(r.avg)}` : ''}\n바로 살까요?`)) return;
  await buyNow(pid, l.id);
}));
act('mkLbFind', (d) => { const t = lbtOf(d.k); AU.tab = 'all'; AU.kind = 'all'; AU.bo = false; AU.sort = 'low'; AU.q = t ? lbtName(t) : ''; refresh(); const q = document.getElementById('mkau-q'); if (q) q.value = AU.q; });

// ---------- 화면 공통 ----------
const PAGES = ['market', 'mshop', 'mauc', 'mbank', 'mstock'];
const onMk = () => PAGES.includes(S.page);
function needData() { S.store.need('wallet'); S.store.need('mlist'); S.store.need('mkt'); }
let TMR = 0;
function arm() {
  if (TMR) return;
  TMR = setInterval(() => { if (S.page !== 'mstock' && S.store.loaded('mkh')) S.store.unneed?.('mkh'); /* 주식 화면을 떠나면 차트 구독을 끊는다(다시 오면 바뀐 것만 받음) */ if (!onMk()) { clearInterval(TMR); TMR = 0; return; } if (document.hidden) return; settle(); stockTick(); refresh(); }, 30e3);
}
const closedFor = () => !mkOpen() && !isAdmin();
const closedHTML = () => `<div class="panel empty mk-closed" data-k="c"><span class="mk-cl-ic">${ic('coin')}</span><small class="mk-k">NAEJEONPOT MARKET</small><h2>시장 준비 중</h2><p class="mut">상점 · 거래장 · 은행 · 주식이 곧 열려요.<br>내전에서 이기고 출석해서 모은 돈으로 꾸미기와 특별한 아이템을 살 수 있어요.</p><div class="row" style="justify-content:center;gap:6px"><button class="btn gold xs" data-a="mkPeek">${ic('lock')}관리자 번호로 미리 보기</button><button class="btn ghost xs" data-a="mkOpen" data-v="1">${ic('shield')}관리자 열기</button></div></div>`;
// 관리자 PIN을 넣으면 열기 전에도 시장 전체를 미리 본다(다른 사람에겐 계속 '준비 중')
act('mkPeek', () => needAdmin(() => { toast('관리자 미리 보기 · 다른 사람에겐 아직 준비 중이에요'); refresh(); }));
const adminBar = () => mkOpen()
  ? (isAdmin() ? `<div class="mk-adm on" data-k="adm">${ic('shield')}<span><b>시장 공개 중</b> · ${cfg().openAt ? `${fmtDT(+cfg().openAt)}부터 수입 계산` : ''}</span><span class="grow"></span><button class="btn ghost xs" data-a="mkOpen" data-v="0">비공개로 돌리기</button></div>` : '')
  : `<div class="mk-adm" data-k="adm">${ic('shield')}<span><b>아직 비공개</b> · 관리자만 미리 보고 있어요(다른 사람에겐 '준비 중'). 열기 전에는 돈이 생기거나 쓰이지 않아요</span><span class="grow"></span><button class="btn gold xs" data-a="mkOpen" data-v="1">시장 열기</button></div>`;
act('mkOpen', (d) => needAdmin(async () => {
  const on = d.v === '1', c = cfg();
  if (!confirm(on ? `시장을 열까요?\n${c.openAt ? '처음 연 시각 이후의 경기 수입은 그대로 이어져요.' : '지금부터 경기 승패·출석으로 돈이 쌓이기 시작해요(모두 0 G에서 시작).'}\n2일 동안 접속하면 시장 안내 공지가 떠요.` : '시장을 다시 비공개로 돌릴까요?\n가진 돈·물건은 그대로고, 다시 열면 이어져요.')) return;
  const now = Date.now();
  await S.store.patch('meta', 'settings', { market: { ...c, open: on, at: now, ...(on && !c.openAt ? { openAt: now } : {}), ...(on ? { popAt: now } : {}) } });
  if (on) sysChat('🪙 시장이 열렸어요! 메뉴 즐길 거리 > 시장에서 출석 체크하고, 상점·거래장·은행·주식을 둘러보세요');
  toast(on ? '시장을 열었어요' : '비공개로 돌렸어요'); refresh();
}));
// 다음 목표(찜한 상품): 모은 비율 막대 · 남은 돈. 누르면 상점에서 그 상품을 찾아 준다
function goalChip(pid, avail) {
  const k = wal(pid)?.wish, x = k && shopBy(k); if (!x) return '';
  const p = priceOf(x), have = perm(k) && (owned(pid, k) || equipped(pid, k)), so = !have && soldOut(k), pct = Math.max(0, Math.min(100, (avail / p) * 100)), left = Math.max(0, Math.ceil(p - avail));
  const st = have ? '이미 가졌어요' : so ? '다른 사람이 샀어요 · 거래장 확인' : left ? `${left.toLocaleString()} G 남음` : '모았어요! 지금 살 수 있어요';
  return `<button class="mk-goal${!left && !so && !have ? ' ok' : ''}${so ? ' so' : ''}" data-a="${so ? 'mkFindAuc' : 'mkGoal'}" data-k="${k}" data-q="${esc(x.n)}" title="다음 목표 · 누르면 상점에서 찾아요">${artItem(x, 'xs')}<span><small>다음 목표 · ${esc(x.n)}</small><span class="mk-capb"><i style="width:${(so || have ? 100 : pct).toFixed(1)}%"></i></span><em>${st}</em></span></button>`;
}
function walletBar() {
  const pid = me();
  if (!pid) return `<div class="mk-bar out" data-k="bar">${ic('lock')}<span>로그인한 선수만 지갑을 쓸 수 있어요(관리자 입장은 보기만)</span></div>`;
  const w = wealth(pid), un = unlocked();
  return `<div class="mk-bar" data-k="bar"><span class="mk-me">${gname(pid)}</span>
    <span class="mk-bv${w.avail < 0 ? ' neg' : ''}"${w.avail < 0 ? ' title="경기 기록이 지워지거나 승패가 바뀌어 이미 쓴 수입이 빠졌어요 · 내 지갑에서 자세히"' : ''}><small>쓸 수 있는 돈</small>${G(w.avail)}</span>${w.hold ? `<span class="mk-bv sub"><small>${w.ordH ? (w.hold > w.ordH ? '입찰·주문으로 묶임' : '주문으로 묶임') : '입찰로 묶임'}</small>${G(w.hold)}</span>` : ''}
    <span class="mk-bv sub"><small>총재산</small>${G(w.total)}</span>${goalChip(pid, w.avail)}<span class="grow"></span>
    ${live() ? `<button class="btn ${attDone(pid) ? 'ghost' : 'gold'} xs" data-a="mkAtt" ${attDone(pid) ? 'disabled' : ''}>${ic('cal')}${attDone(pid) ? '출석 완료' : `출석 +${MK.ATT}${backOf(wal(pid)?.att).back ? ` · 복귀 +${backOf(wal(pid)?.att).back}` : ''}`}</button>` : ''}
    <button class="btn xs ${un ? 'mk-un' : ''}" data-a="${un ? 'mkLock' : 'mkUnlock'}" title="${un ? '누르면 지갑을 잠가요' : '돈을 쓰려면 PIN으로 지갑을 열어요(10분)'}">${ic(un ? 'unlock' : 'lock')}<span class="mk-lt">${un ? '지갑 열림' : '지갑 잠김'}</span></button></div>`;
}
const shell = (body, tool = '') => { needData(); arm(); return closedFor() ? closedHTML() : adminBar() + walletBar() + tool + body + '<div class="mk-fabpad" data-k="fp" aria-hidden="true"></div>'; }; // 맨 아래 여백: 떠 있는 채팅 버튼이 마지막 줄 버튼을 가리지 않게
const after = (entering) => { if (closedFor()) return; settle(); stockTick(); bdSync(me()); if (entering) loadChamps().then(() => onMk() && refresh()).catch(() => {}); };
const loading = () => !S.store.loaded('wallet') || !S.store.loaded('mlist') || !S.store.loaded('mkt');
const LOG_N = { send: 'G 보냄', rcv: 'G 받음', sendback: 'G 돌려받음', lbx: '상승권 뽑기', lbet: '라인 추첨에 걸기', lback: '라인 추첨 돌려받음', lspent: '라인 추첨에 씀', lpay: '라인 추첨 보상', lconv: '가산권 환불', sdl: '상장폐지', sdel: '코인 정리(선수 삭제)', xconv: '크리스마스 아이템 환전', shsell: '가챠 조각 팖', shbuy: '가챠 조각 삼', back: '복귀 보상', div: '주식 배당', fd: '정기예금 가입', fdout: '정기예금 만기', fdcut: '정기예금 해지', att: '출석', buy: '상점 구매', use: '아이템 사용', refund: '아이템 돌려받음', bank: '은행 맡김', bankout: '은행 찾음', sbuy: '주식 매수', ssell: '주식 매도', asell: '경매 판매', abuy: '경매 낙찰', adm: '관리자 조정' };

// ---------- 내 지갑 ----------
page('market', {
  keyed: true, title: '시장 · 내 지갑',
  after: (en) => { after(en); if (me() && ntUnread()) setTimeout(() => ntRead(), 1500); }, // 알림 목록을 본 뒤 읽음(이 기기)
  render() {
    if (closedFor()) return shell('');
    const pid = me();
    if (!pid) return shell(rankHTML());
    if (loading()) return shell('<div class="panel empty" data-k="ld">지갑을 불러오는 중…</div>');
    const w = wealth(pid), inc = income(pid), wl = wal(pid) || {}, at = wl.att || {}, inv = Object.entries(wl.inv || {}).filter(([k, n]) => +n > 0 && shopBy(k)), mk = mkOf(pid);
    const permI = inv.filter(([k]) => perm(k)), useI = inv.filter(([k]) => !perm(k));
    return shell(`<div class="mk-grid" data-k="g">
      ${ntHTML()}
      <section class="panel mk-sum" data-k="sum"><div class="ph"><b>${ic('coin')}내 자산</b><small class="mut">시세 지수 ${idx().toFixed(2)}</small><span class="grow"></span>${live() ? '<button class="btn gold xs" data-a="mkSend">🎁 G 보내기</button>' : ''}</div>
        <div class="mk-kv">
          <div class="mk-big"><small>보유 현금</small>${G(w.cash)}</div>
          <div${w.avail < 0 ? ' class="neg"' : ''}><small>쓸 수 있는 돈</small>${G(w.avail)}</div><div><small>은행</small>${G(w.bank)}</div><div><small>주식 평가</small>${G(w.stock)}</div>${w.fd ? `<div><small>정기예금</small>${G(w.fd)}</div>` : ''}<div class="tot"><small>총재산</small>${G(w.total)}</div>
        </div>
        ${w.avail < 0 ? `<p class="mk-negwhy" data-k="neg">⚠️ 쓸 수 있는 돈이 마이너스예요. 경기 수입은 경기 기록에서 매번 다시 계산해서, 기록이 지워지거나 승패가 바뀌면 이미 쓴 수입이 빠질 수 있어요${(w.adj || 0) < 0 ? '(관리자 조정도 포함)' : ''}. 다음 경기·출석 수입으로 채워지고, 그동안은 사기·입찰·보내기가 막혀요.</p>` : ''}
        <ul class="mk-inc"><li><span>승리 ${inc.w}판 × ${MK.WIN}</span>${G(inc.w * MK.WIN)}</li><li><span>패배 ${inc.l}판 × ${MK.LOSS}</span>${G(inc.l * MK.LOSS)}</li>${w.gift ? `<li><span>운영 지급(12월 8일)</span>${G(w.gift)}</li>` : ''}<li><span>출석 ${+at.n || 0}일 · ${+at.d >= dayNo() - 1 ? +at.s || 0 : 0}일 연속</span><small class="mut">7일 연속마다 +${MK.STREAK_BONUS}</small></li>${w.pend ? `<li><span>경매 정산 대기</span>${G(w.pend)}</li>` : ''}${w.hold - (w.ordH || 0) ? `<li><span>입찰로 묶인 돈</span>${G(-(w.hold - (w.ordH || 0)))}</li>` : ''}${w.ordH ? `<li><span>구매 주문으로 묶인 돈</span>${G(-w.ordH)}</li>` : ''}</ul>
      </section>
      ${xcHTML(pid)}
      <section class="panel mk-deco" data-k="deco"><div class="ph"><b>${ic('star')}내 꾸미기</b><small class="mut">모두에게 보여요</small></div>
        <div class="mk-prev">${gname(pid)}${mk.t && +mk.tu > Date.now() ? `<em class="mk-ttl">${esc(mk.t)}</em>` : ''}</div>
        <ul class="mk-eq">${[['ic', '이름 아이콘'], ['nc', '이름 색'], ['fr', '카드 테두리']].map(([sl, n]) => { const k = mk[sl] ? `${sl}:${mk[sl]}` : '', x = k && shopBy(k); return `<li><small>${n}</small><span>${x ? esc(x.n) : '<span class="mut">없음</span>'}</span>${x ? `<button class="btn ghost xs" data-a="mkEquip" data-k="${k}" data-off="1">떼기</button>` : ''}</li>`; }).join('')}
          <li><small>칭호</small><span>${mk.t && +mk.tu > Date.now() ? `「${esc(mk.t)}」 <small class="mut">~${fmtDT(+mk.tu)}</small>` : '<span class="mut">없음</span>'}</span></li>
          <li><small>라이벌</small><span>${mk.rv && +mk.ru > Date.now() ? `${gname(mk.rv)} <small class="mut">~${fmtDT(+mk.ru)}</small>` : '<span class="mut">없음</span>'}</span></li></ul>
      </section>
      <section class="panel mk-inv" data-k="inv"><div class="ph"><b>${ic('gacha')}보관함</b><span class="tag">${inv.length}종</span><span class="grow"></span><a class="btn xs" href="#/mshop">상점 가기</a></div>
        ${inv.length ? `<div class="mk-items">${[...permI, ...useI].map(([k, n]) => { const x = shopBy(k), eq = equipped(pid, k); return `<div class="mk-it">${artItem(x)}<div><b>${esc(x.n)}${perm(k) ? '' : ` <em class="mono">×${n}</em>`}</b><p>${esc(x.d)}</p></div>${perm(k) ? (eq ? '<span class="tag ok">달고 있음</span>' : `<button class="btn gold xs" data-a="mkEquip" data-k="${k}">달기</button>`) : k === 'lane' || lbtOf(k) ? '<span class="tag">라인 지원 창에서 써요</span>' : `<button class="btn gold xs" data-a="mkUse" data-k="${k}">쓰기</button>`}</div>`; }).join('')}</div>` : '<p class="mut sm">아직 산 물건이 없어요.</p>'}
      </section>
      <section class="panel mk-log" data-k="log"><div class="ph"><b>${ic('scroll')}최근 기록</b><small class="mut">최근 ${LOG_MAX}개 · 경기 수입은 위 표에서</small></div>
        ${(wl.log || []).length ? `<ul class="mk-lg">${wl.log.map((l) => `<li><small>${fmtDT(l.at)}</small><span>${LOG_N[l.k] || l.k}${l.n ? ` · ${esc(l.n)}` : ''}${l.s ? ` · ${l.s}일 연속` : ''}${l.why ? ` · ${esc(l.why)}` : ''}${l.k === 'sdl' ? ` · 산 돈 ${Math.round(+l.c || 0).toLocaleString()} G 잃음` : ''}</span>${l.v ? `<b class="mono ${l.v > 0 ? 'up' : 'dn'}">${l.v > 0 ? '+' : ''}${Math.round(l.v).toLocaleString()}</b>` : ''}</li>`).join('')}</ul>` : '<p class="mut sm">아직 기록이 없어요. 오늘 출석부터 해 보세요!</p>'}
      </section>
      ${wkHTML(pid)}
      ${bdHTML(pid)}
      ${rankHTML()}
    </div>`);
  },
});
function bdHTML(pid) {
  const c = bdCount(pid), got = badgesOf(pid);
  return `<section class="panel mk-bds" data-k="bd"><div class="ph"><b>${ic('crown')}수집 배지</b><small class="mut">지금 가진 것 기준 · 선수 카드에 보여요</small><span class="grow"></span><span class="tag">${got.length}/${Object.keys(BD_RULE).length}</span></div>
    <div class="mk-bdl">${Object.entries(BD_RULE).map(([k, [n, f, goal]]) => { const v = f(c), ok = v >= goal, b = MKBD[k] || ['🏅', n, '']; return `<div class="mk-bd${ok ? ' ok' : ''}" title="${esc(b[2])}"><i>${b[0]}</i><b>${esc(b[1])}</b><small>${esc(n)}</small><span class="mk-capb"><i style="width:${Math.min(100, (v / goal) * 100).toFixed(1)}%"></i></span><em class="mono">${ok ? '달성' : `${Math.floor(v).toLocaleString()}/${goal.toLocaleString()}`}</em></div>`; }).join('')}</div></section>`;
}
// ---------- 순위(2026-12-09: 총재산 · 이번 주 번 돈 · 주식 수익률 · 거래장 큰손) ----------
// 이번 주 = 한국 시간 월요일 0시부터. 번 돈 = 경기 수입 + 출석·복귀 보상 + 배당 + 거래장 판매 대금(수수료 뺀 것, 정산될 때) — 받은 G·주식 매도·은행 찾기는 빼고(옮긴 돈이라서)
// 주식 수익률 = (가진 주식 평가 − 가진 주식 산 돈 + 판 주식 실현 손익) ÷ (가진 주식 산 돈 + 판 주식 산 돈), 넣은 돈 합 1,000 G 이상만(실현 손익은 2026-12-09부터 기록)
// 거래장 큰손 = 이번 주 거래장에서 팔리거나 산 금액 합(산 쪽·판 쪽 각자)
export const weekStart = () => (weekNo() * 7 - 3) * D_MS - 9 * H_MS;
const EARN = ['att', 'back', 'div', 'asell', 'lpay'];
let WKM = { st: null, ws: 0, m: {} };
function wkMatch(pid, ws = weekStart()) {
  const at = +cfg().openAt || 0;
  if (WKM.st !== S.st || WKM.ws !== ws || WKM.at !== at) {
    WKM = { st: S.st, ws, at, m: {} };
    if (at) for (const m of S.st?.matches || []) { if (m.at < Math.max(ws, at) || !m.winner) continue; for (const side of ['blue', 'red']) for (const id of m[side]) { const r = (WKM.m[id] ||= { v: 0, d: {} }); const v = m.winner === side ? MK.WIN : MK.LOSS, dd = dayNo(m.at); r.v += v; r.d[dd] = (r.d[dd] || 0) + v; } }
  }
  return WKM.m[pid] || { v: 0, d: {} };
}
export function wkEarn(pid, ws = weekStart()) { const w = wal(pid) || {}; return wkMatch(pid, ws).v + (w.log || []).filter((l) => +l.at >= ws && EARN.includes(l.k) && +l.v > 0).reduce((a, l) => a + +l.v, 0); }
export function stkRoi(pid) {
  const w = wal(pid) || {}, val = Object.entries(stkOf(w)).reduce((a, [id, s]) => a + (+s.q || 0) * px(id), 0), cost = invested(w), sp = +w.sr?.p || 0, sc = +w.sr?.c || 0, base = cost + sc;
  return { base, pl: val - cost + sp, roi: base > 0 ? (val - cost + sp) / base : 0 };
}
export function aucVol(pid, ws = weekStart()) { let v = 0, n = 0; for (const l of LST()) { const s = lstate(l); if (s.k !== 'sold' || soldAt(l) < ws) continue; if (l.by === pid || s.p === pid) { v += s.v; n++; } } return { v, n }; }
const RK = { t: 'all' };
try { RK.t = localStorage.getItem('naejeon:mkrk') || 'all'; } catch {}
act('mkRk', (d) => { RK.t = d.t; try { localStorage.setItem('naejeon:mkrk', d.t); } catch {} refresh(); });
const RK_T = [['all', '총재산', '현금 + 은행 + 주식 + 예금'], ['wk', '이번 주 번 돈', '월요일 0시부터 · 경기·출석·배당·거래장 판매'], ['stk', '주식 수익률', '실현 손익 포함 · 넣은 돈 1,000 G 이상'], ['auc', '거래장 큰손', '이번 주 사고판 금액 합']];
function rankRows(t) {
  const ids = (S.st?.list || []).map((x) => x.id);
  if (t === 'wk') return ids.map((id) => ({ id, v: wkEarn(id) })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v).map((r) => ({ ...r, h: G(r.v) }));
  if (t === 'stk') return ids.map((id) => ({ id, ...stkRoi(id) })).filter((r) => r.base >= 1000).sort((a, b) => b.roi - a.roi).map((r) => ({ ...r, h: `<b class="mono ${r.roi > 0 ? 'up' : r.roi < 0 ? 'dn' : ''}">${pctTxt(r.roi)}</b><small class="mut">${r.pl > 0 ? '+' : ''}${Math.round(r.pl).toLocaleString()} G</small>` }));
  if (t === 'auc') return ids.map((id) => ({ id, ...aucVol(id) })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v).map((r) => ({ ...r, h: `${G(r.v)}<small class="mut">${r.n}건</small>` }));
  return ids.map((id) => ({ id, v: wealth(id).total })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v).map((r) => ({ ...r, h: G(r.v) }));
}
function rankHTML() {
  if (loading()) return '';
  const t = RK_T.some((x) => x[0] === RK.t) ? RK.t : 'all', all = rankRows(t), rows = all.slice(0, 10), mi = all.findIndex((r) => r.id === me());
  return `<section class="panel mk-rank" data-k="rk"><div class="ph"><b>${ic('crown')}순위</b><small class="mut">${RK_T.find((x) => x[0] === t)[2]}</small></div>
    <div class="mk-rkt">${RK_T.map(([k, n]) => `<button class="${k === t ? 'on' : ''}" data-a="mkRk" data-t="${k}">${n}</button>`).join('')}</div>
    ${rows.length ? `<ol class="mk-rl">${rows.map((r, i) => `<li class="${r.id === me() ? 'me' : ''}"><i class="mono">${i + 1}</i><span>${gname(r.id)}</span><span class="mk-rv">${r.h}</span></li>`).join('')}</ol>${mi >= 10 ? `<p class="mk-rme">내 순위 <b class="mono">${mi + 1}</b>위 · <span class="mk-rv">${all[mi].h}</span></p>` : ''}` : `<p class="mut sm">${t === 'stk' ? '주식에 1,000 G 이상 넣은 사람이 아직 없어요.' : t === 'auc' ? '이번 주 거래장 거래가 아직 없어요.' : t === 'wk' ? '이번 주 번 돈이 아직 없어요.' : '아직 아무도 돈이 없어요.'}</p>`}</section>`;
}
// ---------- 이번 주 요약(내 지갑, 2026-12-09) ----------
// 지갑 기록(최근 100개) + 경기 수입으로 이번 주(월요일 0시부터) 들어온 돈·나간 돈을 분류하고 요일별 막대로. 은행 이자·주식 평가 변화는 현금 흐름이 아니라 뺀다
const WK_IN = [['경기 수입', []], ['출석·보상', ['att', 'back', 'lpay', 'lback', 'lconv', 'refund']], ['배당', ['div']], ['거래장 판매', ['asell']], ['받은 G', ['rcv', 'sendback']], ['주식 매도', ['ssell']], ['은행·예금 찾음', ['bankout', 'fdout', 'fdcut']]];
const WK_OUT = [['상점', ['buy']], ['상승권 뽑기', ['lbx']], ['거래장 구매', ['abuy']], ['주식 매수', ['sbuy']], ['보낸 G', ['send']], ['은행·예금 넣음', ['bank', 'fd']], ['라인 추첨', ['lbet']]];
export function wkSum(pid, ws = weekStart()) {
  const w = wal(pid) || {}, mt = wkMatch(pid, ws), d0 = dayNo(ws), days = Array.from({ length: 7 }, (_, i) => ({ d: d0 + i, i: 0, o: 0 }));
  const gi = Object.fromEntries(WK_IN.map(([n]) => [n, 0])), go = Object.fromEntries(WK_OUT.map(([n]) => [n, 0])); gi['기타'] = 0; go['기타'] = 0;
  gi['경기 수입'] = mt.v; for (const [dd, v] of Object.entries(mt.d)) { const x = days[+dd - d0]; if (x) x.i += v; }
  for (const l of w.log || []) {
    const v = +l.v || 0; if (+l.at < ws || !v) continue;
    const x = days[dayNo(+l.at) - d0];
    if (v > 0) { const g = WK_IN.find(([, ks]) => ks.includes(l.k)); gi[g ? g[0] : '기타'] += v; if (x) x.i += v; }
    else { const g = WK_OUT.find(([, ks]) => ks.includes(l.k)); go[g ? g[0] : '기타'] += -v; if (x) x.o += -v; }
  }
  const tin = Object.values(gi).reduce((a, b) => a + b, 0), tout = Object.values(go).reduce((a, b) => a + b, 0);
  return { gi, go, tin, tout, days, earn: wkEarn(pid, ws), today: dayNo() - d0 };
}
function wkHTML(pid) {
  const x = wkSum(pid), mx = Math.max(1, ...x.days.map((d) => Math.max(d.i, d.o))), DN = ['월', '화', '수', '목', '금', '토', '일'];
  const chips = (g, cls) => Object.entries(g).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]).map(([n, v]) => `<li class="${cls}"><span>${esc(n)}</span><b class="mono">${Math.round(v).toLocaleString()}</b></li>`).join('') || '<li class="mut">없음</li>';
  const net = x.tin - x.tout;
  return `<section class="panel mk-wk" data-k="wk"><div class="ph"><b>${ic('mstock')}이번 주 요약</b><small class="mut">월요일 0시부터 · 현금이 들고 난 기록</small></div>
    <div class="mk-wkt"><span><small>들어온 돈</small><b class="mono up">+${Math.round(x.tin).toLocaleString()}</b></span><span><small>나간 돈</small><b class="mono dn">−${Math.round(x.tout).toLocaleString()}</b></span><span><small>현금 증감</small><b class="mono ${net >= 0 ? 'up' : 'dn'}">${net >= 0 ? '+' : '−'}${Math.abs(Math.round(net)).toLocaleString()}</b></span><span class="hl"><small>이번 주 번 돈</small><b class="mono">${Math.round(x.earn).toLocaleString()}</b></span></div>
    <div class="mk-wkb" role="img" aria-label="요일별 들어온 돈·나간 돈">${x.days.map((d, i) => `<div class="${i === x.today ? 'td' : ''}${i > x.today ? ' fu' : ''}"><span class="wb"><i class="in" style="height:${(d.i / mx * 100).toFixed(1)}%" title="들어옴 ${Math.round(d.i).toLocaleString()} G"></i><i class="out" style="height:${(d.o / mx * 100).toFixed(1)}%" title="나감 ${Math.round(d.o).toLocaleString()} G"></i></span><small>${DN[i]}</small></div>`).join('')}</div>
    <div class="mk-wkg"><div><b>들어온 곳</b><ul>${chips(x.gi, 'in')}</ul></div><div><b>나간 곳</b><ul>${chips(x.go, 'out')}</ul></div></div>
    <p class="hint">지갑 기록 최근 ${LOG_MAX}개와 경기 기록으로 계산해요. 은행 이자·주식 값 변화는 현금이 움직인 게 아니라 빠져요. '번 돈'은 경기·출석·배당·거래장 판매만 더해요(받은 G·주식 매도 제외).</p></section>`;
}
// ---------- 시장 알림 목록(내 지갑) ----------
function ntHTML() {
  const l = ntList(); if (!me()) return '';
  let s0 = 0; try { s0 = +localStorage.getItem('naejeon:ntseen:' + me()) || 0; } catch {}
  if (!l.length) return `<section class="panel mk-nt none" data-k="nt">${ic('bell')}<b>시장 알림</b><span class="mut">아직 없어요 · 입찰이 밀리거나 물건이 팔리면 어느 화면에서든 알려 드려요</span></section>`; // 비어 있으면 한 줄만(2026-12-09)
  return `<section class="panel mk-nt" data-k="nt"><div class="ph"><b>${ic('bell')}시장 알림</b><small class="mut">입찰 밀림 · 낙찰 · 팔림 · 주문 체결 · 받은 G</small>${ntUnread() ? `<span class="tag">${ntUnread()} 새 알림</span>` : ''}</div>
    ${l.length ? `<ul class="mk-ntl">${l.slice(0, 12).map((n) => `<li class="${+n.at > s0 ? 'new' : ''}"><i>${NT_KIND[n.k] || '🔔'}</i><a href="${esc(n.h || '#/market')}">${esc(n.t)}</a><small>${fmtDT(+n.at)}</small></li>`).join('')}</ul>` : '<p class="mut sm">아직 알림이 없어요. 내 입찰이 밀리거나 물건이 팔리면 어느 화면에 있어도 알려 드려요.</p>'}</section>`;
}
document.addEventListener('mknote', () => { if (S.page === 'market') refresh(); });

// ---------- 상점 ----------
const SH = { g: 'all', c: '', q: '', sort: 'rec', mine: false };
act('mkCat', (d) => { SH.g = d.g || 'all'; SH.c = d.c || ''; refresh(); });
act('mkShMine', () => { SH.mine = !SH.mine; refresh(); });
document.addEventListener('input', (e) => { if (e.target.id === 'mksh-q') { SH.q = e.target.value; refresh(); } });
document.addEventListener('change', (e) => { if (e.target.id === 'mksh-sort') { SH.sort = e.target.value; refresh(); } });
// 가진 사람 수(지갑 보관함 기준, 시장 화면에서 받은 지갑들)
const ownersOf = (k) => Object.values(W()).filter((w) => w && !w.deleted && (+w.inv?.[k] || 0) > 0).length;
const demoOf = (x, pid) => {
  const nm = esc(pid ? nameOf(pid) : '이름');
  if (x.cat === 'icon' || x.cat === 'special' || x.cat.startsWith('b_')) return `<span class="mk-demo">${nm}${x.img ? `<img class="mki${x.lux ? ' mkb' : ''}" src="${esc(smImg(x.img))}" alt="">` : `<i class="mki e">${x.e}</i>`}</span>`;
  if (x.cat === 'color') return `<span class="mk-demo"><span class="mkn nc-${x.k.slice(3)}">${nm}</span></span>`;
  if (x.cat === 'frame') return `<span class="mk-demo fr mkf-${x.k.slice(3)}"><i></i>${nm}</span>`;
  return '';
};
function shopCard(x, k, pid) {
  const p = priceOf(x, k), have = pid && perm(x.k) && (owned(pid, x.k) || equipped(pid, x.k)), n = !perm(x.k) && pid ? +wal(pid)?.inv?.[x.k] || 0 : 0, t = tierOf(x), own = ownersOf(x.k);
  const short = pid ? Math.max(0, p - money(pid).avail) : 0, u = uniq(x.k), so = u && soldOut(x.k), hd = so ? holderOf(x.k) : '', sale = onSale(x), wish = pid && wal(pid)?.wish === x.k;
  const meta = u ? (so ? `<span class="mk-own">${ic('crown')}소유 ${hd ? gname(hd) : '—'}</span>` : '<span class="mk-left1">단 1개 · 아직 주인 없음</span>') : own ? `<span>${ic('users')}${own}명 보유</span>` : '<span class="mut">아직 아무도 없어요</span>';
  const btn = have ? '<span class="tag ok">보유 중</span>' : so ? `<button class="btn ghost xs" data-a="mkFindAuc" data-q="${esc(x.n)}">${ic('auction')}거래장</button>` : x.cap && !capLeft(x) ? '<button class="btn xs" disabled>오늘 품절</button>' : `<button class="btn gold xs" data-a="mkBuy" data-k="${x.k}" ${short ? `title="${short.toLocaleString()} G 모자라요"` : ''}>${short ? `${ic('lock')}구매` : '구매'}</button>`;
  return `<div class="mk-sc t-${t} c-${x.cat}${have ? ' have' : ''}${u ? ' only' : ''}${so ? ' sold' : ''}${sale && !so ? ' sale' : ''}"><em class="mk-tier">${TIER_LB[t]}</em>${u ? `<em class="mk-one">${so ? 'SOLD OUT' : 'ONLY 1'}</em>` : ''}${sale && !so ? '<em class="mk-salet">−20%</em>' : ''}${pid && !have && !so ? `<button class="mk-wish${wish ? ' on' : ''}" data-a="mkWish" data-k="${x.k}" title="${wish ? '찜 풀기' : '다음 목표로 찜하기'}" aria-label="찜">${wish ? '♥' : '♡'}</button>` : ''}${artItem(x, 'lg')}<b>${esc(x.n)}</b><p>${esc(x.d)}</p>${demoOf(x, pid)}
    <div class="mk-scm">${meta}${n ? `<span class="mk-hv">내 보관함 ${n}개</span>` : ''}${x.cap ? `<span class="mk-cap ${capLeft(x) ? '' : 'out'}">오늘 남은 ${capLeft(x)}/${x.cap}</span>` : ''}</div>
    <div class="mk-pr">${so && !have ? `<span class="mk-soldp">${G(p)}</span>` : sale ? `<span class="mk-salep"><s class="mono">${priceOf(x, k, false).toLocaleString()}</s>${G(p)}</span>` : G(p)}${btn}</div></div>`;
}
act('mkFindAuc', (d) => { AU.tab = 'all'; AU.kind = 'all'; AU.q = (d.q || '').replace(/ 아이콘$/, ''); location.hash = '#/mauc'; });
page('mshop', {
  keyed: true, title: '시장 · 상점',
  after: (en) => { after(en); const q = document.getElementById('mksh-q'); if (q && !q.value && SH.q) q.value = SH.q; const so = document.getElementById('mksh-sort'); if (so) so.value = SH.sort; },
  render() {
    if (closedFor()) return shell('');
    if (loading()) return shell('<div class="panel empty" data-k="ld">상점을 불러오는 중…</div>');
    const k = idx(), pid = me(), all = allShop().filter((x) => !x.off), q = SH.q.trim().toLowerCase();
    const inCat = (x) => (SH.g === 'all' || GRP_OF[x.cat] === SH.g) && (!SH.c || x.cat === SH.c);
    let items = all.filter((x) => inCat(x) && (!q || (x.n + x.d).toLowerCase().includes(q)) && (!SH.mine || !(pid && perm(x.k) && (owned(pid, x.k) || equipped(pid, x.k)))));
    const so = { rec: (a, b) => (soldOut(a.k) ? 1 : 0) - (soldOut(b.k) ? 1 : 0) || (b.lux ? 1 : 0) - (a.lux ? 1 : 0) || b.p - a.p, low: (a, b) => a.p - b.p, high: (a, b) => b.p - a.p, pop: (a, b) => ownersOf(b.k) - ownersOf(a.k) }[SH.sort];
    if (so) items = [...items].sort(so);
    const lux = all.filter((x) => x.lux).sort((a, b) => b.p - a.p), showLux = SH.g === 'all' && !SH.c && !q && lux.length > 0; // 명품관
    const cnt = (g, c) => all.filter((x) => (g === 'all' || GRP_OF[x.cat] === g) && (!c || x.cat === c)).length;
    return shell(`<div class="mk-shopw" data-k="sw">
      <aside class="panel mk-tree"><div class="ph"><b>${ic('mshop')}분류</b></div>
        <button class="mk-tg ${SH.g === 'all' ? 'on' : ''}" data-a="mkCat" data-g="all">전체<em>${cnt('all')}</em></button>
        ${TREE.map(([g, gn, subs]) => `<button class="mk-tg ${SH.g === g && !SH.c ? 'on' : SH.g === g ? 'open' : ''}" data-a="mkCat" data-g="${g}">${gn}<em>${cnt(g)}</em></button>${subs.length > 1 ? `<div class="mk-ts ${SH.g === g ? 'open' : ''}">${subs.map(([c, cn]) => `<button class="${SH.c === c ? 'on' : ''}" data-a="mkCat" data-g="${g}" data-c="${c}">${cn}<em>${cnt(g, c)}</em></button>`).join('')}</div>` : ''}`).join('')}
      </aside>
      <div class="mk-shopr">
        ${(() => { const sub = TREE.find((t) => t[0] === SH.g)?.[2] || []; return sub.length > 1 ? `<div class="mk-tsm">${sub.map(([c, cn]) => `<button class="${SH.c === c ? 'on' : ''}" data-a="mkCat" data-g="${SH.g}" data-c="${c}">${cn}<em>${cnt(SH.g, c)}</em></button>`).join('')}</div>` : ''; })()}
        ${(SH.g === 'all' && !SH.c && !q) || SH.g === GRP_OF.battle ? lbxHTML(pid) : ''}
        ${saleCat() ? `<button class="mk-sale" data-a="mkCat" data-g="${GRP_OF[saleCat()]}" data-c="${saleCat()}"><b>이번 주 할인</b><span>${esc(CAT_N[saleCat()] || '')} 전부 <em>20%</em></span><small>${saleLeft()}일 남음 · 월요일 0시에 다음 분류로 바뀌어요</small></button>` : ''}
        ${showLux ? `<section class="mk-lux"><div class="mk-luxh"><small>NAEJEONPOT</small><b>명품관</b><span>사이트 어디서나 이름 옆에 붙는 한정 브랜드 아이콘</span></div><div class="mk-luxl">${lux.map((x) => `<button class="mk-luxi" data-a="mkCat" data-g="brand" data-c="b_lux"><img src="${esc(x.img)}" alt="" width="56" height="56" loading="lazy"><b>${esc(x.n.replace(' 아이콘', ''))}</b>${G(priceOf(x, k))}</button>`).join('')}</div></section>` : ''}
        <section class="panel mk-shop"><div class="ph"><b>${SH.g === 'all' ? '전체 상품' : esc(SH.c ? CAT_N[SH.c] : TREE.find((t) => t[0] === SH.g)?.[1] || '')}</b><span class="tag">${items.length}</span><span class="grow"></span><small class="mut">시세 지수 <b class="mono ${k > 1 ? 'up' : ''}">×${k.toFixed(2)}</b></small></div>
          ${items.length ? `<div class="mk-shopg">${items.map((x) => shopCard(x, k, pid)).join('')}</div>` : '<p class="mut mk-none">조건에 맞는 상품이 없어요</p>'}
          <p class="hint">가격 = 기준가 × 한정판 ${MK.UNIQ_X}배(꾸미기) × 이번 주 할인 × 시세 지수(0.9 + 0.1 × 돈이 있는 사람들의 총재산 중앙값 ÷ ${MK.REF.toLocaleString()}, ${MK.IDX_MIN}~${MK.IDX_MAX}). 수입: 승 ${MK.WIN} · 패 ${MK.LOSS} · 출석 ${MK.ATT}. 산 물건은 거래장에서 되팔 수 있어요. ♡를 누르면 지갑 띠에 '다음 목표'로 보여요. 시즌이 바뀌어도 돈·물건·은행·주식은 그대로 이어져요.</p></section>
      </div></div>`, `<div class="mk-tool" data-k="tool"><label class="mk-srch">${ic('search')}<input class="inp" id="mksh-q" placeholder="상품 찾기" autocomplete="off"></label><select class="inp" id="mksh-sort" aria-label="정렬"><option value="rec">추천순</option><option value="pop">인기순</option><option value="low">낮은 가격</option><option value="high">높은 가격</option></select><button class="btn xs ${SH.mine ? 'gold' : 'ghost'}" data-a="mkShMine" title="보유 숨기기">${ic('eye')}<span class="mk-tt">보유 숨기기</span></button></div>`);
  },
});

// ---------- 경매장(게임 경매장식: 분류 트리 · 검색·정렬 · 표 · 상세 창 · 관심 목록) ----------
const AU = { tab: 'all', kind: 'all', sort: 'end', q: '', bo: false, sel: '' };
const WKEY = 'naejeon:mkwatch';
const watch = () => { try { return JSON.parse(localStorage.getItem(WKEY) || '[]'); } catch { return []; } };
act('mkAuTab', (d) => { AU.tab = d.t; AU.sel = ''; refresh(); });
act('mkAuKind', (d) => { AU.kind = d.k; refresh(); });
act('mkAuBo', () => { AU.bo = !AU.bo; refresh(); });
act('mkAuSel', (d, el, e) => { if (e?.target?.closest('button,a,summary') && e.target.closest('button,a,summary') !== el) return; AU.sel = AU.sel === d.id ? '' : d.id; refresh(); if (AU.sel && matchMedia('(max-width:900px)').matches) setTimeout(() => document.querySelector('.mk-adt')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60); });
act('mkWatch', (d) => { const w = watch(), i = w.indexOf(d.id); if (i >= 0) w.splice(i, 1); else w.unshift(d.id); try { localStorage.setItem(WKEY, JSON.stringify(w.slice(0, 50))); } catch {} toast(i >= 0 ? '관심 목록에서 뺐어요' : '관심 목록에 담았어요 ★'); refresh(); });
document.addEventListener('input', (e) => { if (e.target.id === 'mkau-q') { AU.q = e.target.value; refresh(); } });
document.addEventListener('change', (e) => { if (e.target.id === 'mkau-sort') { AU.sort = e.target.value; refresh(); } });
// 남은 시간 등급(게임 경매장처럼): 짧음 < 30분 · 보통 < 2시간 · 김 < 12시간 · 매우 김
const leftLv = (ms) => (ms < 30 * 60e3 ? ['s', '짧음'] : ms < 2 * H_MS ? ['m', '보통'] : ms < 12 * H_MS ? ['l', '김'] : ['xl', '매우 김']);
const KIND_IC = { all: '🗂️', deco: '✨', use: '🎒', champ: '⚔️', skin: '🎨', shard: '💠' };
function aucRow(l, now, pid, wl) {
  const s = lstate(l, now), cur = l.bid ? +l.bid.v : +l.start, mine = l.by === pid, top = l.bid?.p === pid, left = +l.end - now, [lv, lvn] = leftLv(left);
  const rp = recentPrice(itKey(l.it)), per = cur / Math.max(1, l.it.n || 1), cmp = rp && s.k === 'open' ? (per - rp) / rp : null;
  return `<div class="mk-ar k-${itKind(l.it)} ${s.k}${top ? ' top' : ''}${mine ? ' mine' : ''}${AU.sel === l.id ? ' on' : ''}" data-a="mkAuSel" data-id="${l.id}">
    <div class="mk-arn">${itArt(l.it, 'sm')}<span><b>${esc(itName(l.it))}</b><small>${gname(l.by)}${l.it.k === 'skin' && TIER_N[l.it.tier] ? ` · <span class="tier t-${esc(l.it.tier)}">${TIER_N[l.it.tier]}</span>` : ''}${wl.includes(l.id) ? ' · <em class="mk-star">★</em>' : ''}</small></span></div>
    <div class="mk-arl">${s.k === 'open' ? `<em class="mk-lv ${lv}">${lvn}</em><small class="mk-left ${left < 10 * 60e3 ? 'soon' : ''}">${leftTxt(left)}</small>` : s.k === 'sold' ? `<em class="mk-lv done">${l.bought ? '즉시 구매' : '낙찰'}</em><small>${fmtDT(l.bought?.at || +l.end)}</small>` : `<em class="mk-lv off">${l.st === 'cancel' ? '취소' : '유찰'}</em><small>${fmtDT(+l.end)}</small>`}</div>
    <div class="mk-arb mono">${+l.nb || 0}</div>
    <div class="mk-arp"><small>${s.k === 'sold' ? '거래가' : l.bid ? '현재가' : '시작가'}</small>${G(s.k === 'sold' ? s.v : cur)}${cmp != null ? `<em class="mk-cmp ${cmp > 0.05 ? 'hi' : cmp < -0.05 ? 'lo' : ''}">시세 ${cmp > 0 ? '+' : ''}${Math.round(cmp * 100)}%</em>` : ''}</div>
    <div class="mk-arp bo"><small>즉시 구매</small>${+l.buy ? G(l.buy) : '<span class="mut">—</span>'}</div>
    <div class="mk-ara">${s.k !== 'open' ? (s.k === 'sold' ? `<span class="mut sm">${gname(s.p)}</span>` : '') : mine ? (l.bid ? '<span class="tag">입찰 있음</span>' : `<button class="btn ghost xs" data-a="mkCancel" data-id="${l.id}">내리기</button>`) : `${top ? '<span class="tag ok">최고 입찰</span>' : `<button class="btn xs" data-a="mkBid" data-id="${l.id}">입찰</button>`}${+l.buy ? `<button class="btn gold xs" data-a="mkBuyNow" data-id="${l.id}">즉시 구매</button>` : ''}`}</div>
  </div>`;
}
function aucDetail(l, now, pid, wl) {
  const s = lstate(l, now), cur = l.bid ? +l.bid.v : +l.start, mine = l.by === pid, top = l.bid?.p === pid, left = +l.end - now, min = minBid(l), rp = recentPrice(itKey(l.it));
  const sameN = LST().filter((x) => itKey(x.it) === itKey(l.it) && lstate(x, now).k === 'sold').length;
  const q = [min, Math.ceil(cur * 1.1 / 10) * 10, Math.ceil(cur * 1.25 / 10) * 10].filter((v, i, a) => v >= min && a.indexOf(v) === i && (!+l.buy || v < +l.buy));
  return `<section class="panel mk-adt k-${itKind(l.it)} ${s.k}"><div class="mk-adh">${itArt(l.it, 'lg')}<div><small>${KIND_N[itKind(l.it)]}${l.it.k === 'skin' && TIER_N[l.it.tier] ? ` · ${TIER_N[l.it.tier]}` : ''}</small><b>${esc(itName(l.it))}</b><span>판매자 ${gname(l.by)}</span></div>
      <button class="mk-wbtn ${wl.includes(l.id) ? 'on' : ''}" data-a="mkWatch" data-id="${l.id}" title="관심 목록">${wl.includes(l.id) ? '★' : '☆'}</button></div>
    <div class="mk-adp2"><span><small>${s.k === 'sold' ? '거래가' : l.bid ? `현재가 · 입찰 ${+l.nb || 0}회` : '시작가'}</small>${G(s.k === 'sold' ? s.v : cur)}</span>${+l.buy ? `<span><small>즉시 구매가</small>${G(l.buy)}</span>` : ''}<span><small>${s.k === 'open' ? '남은 시간' : '끝난 시각'}</small><b class="mono">${s.k === 'open' ? leftTxt(left) : fmtDT(l.bought?.at || +l.end)}</b></span><span><small>최근 시세${sameN ? ` (${sameN}건)` : ''}</small><b class="mono">${rp ? rp.toLocaleString() : '—'}</b></span></div>
    ${s.k === 'open' && !mine ? top ? '<p class="mk-adtop">👑 지금 최고 입찰자예요. 더 높은 입찰이 나오면 돈이 바로 풀려요.</p>' : `<div class="mk-qb"><small>빠른 입찰 (최소 ${min.toLocaleString()})</small><div>${q.map((v, i) => `<button class="btn xs ${i ? 'ghost' : ''}" data-a="mkBid" data-id="${l.id}" data-v="${v}">${i ? `+${i === 1 ? 10 : 25}%` : '최소'} <b class="mono">${v.toLocaleString()}</b></button>`).join('')}<button class="btn ghost xs" data-a="mkBid" data-id="${l.id}">직접 입력</button></div></div>${+l.buy ? `<button class="btn gold mk-adbuy" data-a="mkBuyNow" data-id="${l.id}">즉시 구매 · ${(+l.buy).toLocaleString()} G</button>` : ''}` : ''}
    ${s.k === 'open' && mine && !l.bid ? `<button class="btn ghost" data-a="mkCancel" data-id="${l.id}">경매 내리기</button>` : ''}
    <div class="mk-adh2"><b>입찰 기록</b>${(l.bh || []).length ? `<ol class="mk-bhl2">${l.bh.map((b, i) => `<li class="${i ? '' : 'top'}"><span>${gname(b.p)}</span><b class="mono">${(+b.v).toLocaleString()}</b><small>${fmtDT(b.at)}</small></li>`).join('')}</ol>` : '<p class="mut sm">아직 입찰이 없어요</p>'}</div></section>`;
}
page('mauc', {
  keyed: true, title: '시장 · 거래장',
  after: (en) => { after(en); const q = document.getElementById('mkau-q'); if (q && !q.value && AU.q) q.value = AU.q; const so = document.getElementById('mkau-sort'); if (so) so.value = AU.sort; },
  render() {
    if (closedFor()) return shell('');
    if (loading()) return shell('<div class="panel empty" data-k="ld">거래장을 불러오는 중…</div>');
    const now = xnow(), pid = me(), all = LST(), wl = watch(), q = AU.q.trim();
    const inTab = (l) => {
      const s = lstate(l, now);
      if (AU.tab === 'all') return s.k === 'open';
      if (AU.tab === 'watch') return wl.includes(l.id);
      if (AU.tab === 'mine') return l.by === pid;
      if (AU.tab === 'bids') return (l.bh || []).some((b) => b.p === pid) || (s.k === 'sold' && s.p === pid);
      return s.k === 'sold';
    };
    const base = all.filter(inTab), cnt = (k) => base.filter((l) => k === 'all' || itKind(l.it) === k).length;
    let rows = base.filter((l) => (AU.kind === 'all' || itKind(l.it) === AU.kind) && (!q || itName(l.it).includes(q)) && (!AU.bo || +l.buy));
    const cur = (l) => (l.bid ? +l.bid.v : +l.start);
    rows.sort(AU.tab === 'done' ? (a, b) => (b.bought?.at || +b.end) - (a.bought?.at || +a.end) : AU.sort === 'new' ? (a, b) => b.at - a.at : AU.sort === 'low' ? (a, b) => cur(a) - cur(b) : AU.sort === 'high' ? (a, b) => cur(b) - cur(a) : AU.sort === 'bids' ? (a, b) => (+b.nb || 0) - (+a.nb || 0) : (a, b) => { const x = lstate(a, now).k === 'open', y = lstate(b, now).k === 'open'; return x !== y ? (x ? -1 : 1) : x ? a.end - b.end : b.end - a.end; });
    const openN = all.filter((l) => lstate(l, now).k === 'open').length, sold24 = all.filter((l) => { const s = lstate(l, now); return s.k === 'sold' && now - (l.bought?.at || +l.end) < 864e5; });
    const myBids = pid ? all.filter((l) => lstate(l, now).k === 'open' && l.bid?.p === pid) : [], held = myBids.reduce((t, l) => t + +l.bid.v, 0);
    const sel = AU.sel && all.find((l) => l.id === AU.sel);
    const tabs = [['all', '구매', openN], ['watch', '관심', wl.filter((id) => all.some((l) => l.id === id)).length], ['mine', '내 판매', pid ? myOpen(pid) : 0], ['bids', '내 입찰', myBids.length], ['done', '거래 내역', 0]];
    return shell(`<div class="mk-ah" data-k="ah">
        <section class="mk-ahero"><div class="mk-aht"><small>NAEJEON TRADING HALL</small><b>${ic('auction')}거래장</b><span>모두가 사고파는 거래소 · 마감 2분 전 입찰 시 2분 연장</span></div>
          <div class="mk-ahs"><span><small>진행 중</small><b class="mono">${openN}</b></span><span><small>24시간 거래</small><b class="mono">${sold24.length}건</b></span><span><small>24시간 거래액</small><b class="mono">${sold24.reduce((t, l) => t + lstate(l, now).v, 0).toLocaleString()}</b></span>${pid ? `<span><small>내 입찰 · 묶인 돈</small><b class="mono">${myBids.length} · ${held.toLocaleString()}</b></span>` : ''}</div>
          ${pid ? `<button class="btn gold mk-asell" data-a="mkSell">${ic('plus')}경매 올리기 <small>${myOpen(pid)}/${MK.LIST_MAX}</small></button>` : ''}</section>
        <div class="mk-atabs">${tabs.map(([t, n, c]) => `<button class="${AU.tab === t ? 'on' : ''}" data-a="mkAuTab" data-t="${t}">${n}${c ? `<em>${c}</em>` : ''}</button>`).join('')}</div>
        ${AU.tab === 'all' ? lbMarketHTML(pid) : ''}
        <div class="mk-aw${sel ? ' has' : ''}">
          <aside class="panel mk-tree mk-atree"><div class="ph"><b>${ic('mshop')}분류</b></div>${Object.entries(KIND_N).map(([k, n]) => `<button class="mk-tg ${AU.kind === k ? 'on' : ''}" data-a="mkAuKind" data-k="${k}"><i>${KIND_IC[k]}</i>${n}<em>${cnt(k)}</em></button>`).join('')}
            <button class="mk-tg mk-bo ${AU.bo ? 'on' : ''}" data-a="mkAuBo"><i>${AU.bo ? '☑' : '☐'}</i>즉시 구매 가능만</button></aside>
          <section class="panel mk-alist"><div class="ph"><b>${AU.tab === 'all' ? '판매 중인 물건' : tabs.find((t) => t[0] === AU.tab)[1]}</b><span class="tag">${rows.length}</span></div>
            ${rows.length ? `<div class="mk-ath"><span>물건</span><span>남은 시간</span><span>입찰</span><span>현재가</span><span>즉시 구매</span><span></span></div><div class="mk-acg">${rows.map((l) => aucRow(l, now, pid, wl)).join('')}</div>` : `<p class="mut mk-none">${AU.tab === 'all' ? (q || AU.kind !== 'all' || AU.bo ? '조건에 맞는 물건이 없어요' : '진행 중인 경매가 없어요. 첫 경매를 올려 보세요!') : AU.tab === 'watch' ? '물건을 누른 뒤 ☆를 눌러 관심 목록에 담아 보세요' : '해당하는 경매가 없어요.'}</p>`}</section>
          ${sel ? aucDetail(sel, now, pid, wl) : ''}
        </div></div>
    <section class="panel mk-rules" data-k="ru"><div class="ph"><b>${ic('scroll')}거래장 규칙</b></div><ul class="mk-ul">
      <li><b>올릴 수 있는 것</b> 상점 물건(꾸미기는 떼어 둔 것만) · 가챠 챔피언 · 스킨 · 조각. 선수 카드에 쓰고 있는 하나뿐인 챔피언·스킨은 못 올려요.</li>
      <li><b>올리기</b> 시작가 · 즉시 구매가(선택) · 기간 ${MK.DURS.join('/')}시간. 한 사람이 동시에 ${MK.LIST_MAX}개까지. 올리면 물건은 거래장에 맡겨져요.</li>
      <li><b>입찰</b> 지금 값보다 5%(최소 10 G) 이상 높게. 입찰한 돈은 묶이고, 누가 더 높게 부르면 바로 풀려요. 마감 2분 안에 입찰이 들어오면 2분 늘어나요.</li>
      <li><b>끝나면</b> 가장 높게 부른 사람이 사요. 판매자는 수수료(${FEE_TXT})를 떼고 받아요. 안 팔리면 물건이 돌아와요. 팔리면 채팅창에 알려요.</li>
      <li><b>시세</b> '시세 ±%'는 같은 물건의 최근 거래가(최대 5건 평균, 1개당)와 비교한 값이에요. 관심 목록(☆)은 이 기기에만 저장돼요.</li>
      <li><b>정산</b> 시장 화면을 열면 돈과 물건이 자동으로 들어와요(가챠 물건은 가챠 보관함으로).</li></ul></section>`,
      `<div class="mk-tool" data-k="tool"><label class="mk-srch">${ic('search')}<input class="inp" id="mkau-q" placeholder="물건 이름 찾기" autocomplete="off"></label>${AU.tab === 'done' ? '' : `<select class="inp" id="mkau-sort" aria-label="정렬">${[['end', '마감 임박'], ['new', '최신 등록'], ['low', '낮은 가격'], ['high', '높은 가격'], ['bids', '입찰 많은']].map(([s, n]) => `<option value="${s}">${n}</option>`).join('')}</select>`}</div>`);
  },
});

// ---------- 은행 ----------
// 30일 예상 잔액(지금 금액 그대로 두면) 그래프
function bankProj(a) {
  const W2 = 520, H2 = 120, n = 31, pts = []; let v = a;
  for (let i = 0; i < n; i++) { pts.push(v); v += Math.min(v, MK.BANK_CAP) * MK.BANK_R; }
  const mn = pts[0], mx = pts[n - 1], r = mx - mn || 1, x = (i) => (i / (n - 1)) * W2, y = (v) => 12 + (1 - (v - mn) / r) * (H2 - 30);
  const line = pts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg class="mk-bkch" viewBox="0 0 ${W2} ${H2}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="bkg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0cc7a" stop-opacity=".35"/><stop offset="1" stop-color="#f0cc7a" stop-opacity="0"/></linearGradient></defs>
    <polygon points="0,${H2 - 18} ${line} ${W2},${H2 - 18}" fill="url(#bkg)"/><polyline points="${line}" fill="none" stroke="#f0cc7a" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
    ${[0, 7, 14, 21, 30].map((i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(pts[i]).toFixed(1)}" r="3" fill="#f6e3a8"/><text x="${Math.min(W2 - 4, Math.max(4, x(i))).toFixed(1)}" y="${H2 - 3}" text-anchor="${i === 0 ? 'start' : i === 30 ? 'end' : 'middle'}">${i ? i + '일' : '오늘'}</text>`).join('')}</svg>`;
}
page('mbank', {
  keyed: true, title: '시장 · 은행',
  after: (en) => { after(en); bkPrev(); },
  render() {
    if (closedFor()) return shell('');
    if (loading()) return shell('<div class="panel empty" data-k="ld">은행을 불러오는 중…</div>');
    const pid = me(), w = pid ? wal(pid) || {} : {}, a = bankVal(w.bank), d = dayNo(), cash = pid ? money(pid).avail : 0;
    const tomorrow = Math.min(a, MK.BANK_CAP) * MK.BANK_R, earned = w.bank?.p != null ? Math.max(0, a - w.bank.p) : null;
    let m30 = a; for (let i = 0; i < 30; i++) m30 += Math.min(m30, MK.BANK_CAP) * MK.BANK_R;
    const capPct = Math.min(100, (a / MK.BANK_CAP) * 100), hist = (w.log || []).filter((l) => ['bank', 'bankout', 'fd', 'fdout', 'fdcut'].includes(l.k)).slice(0, 8);
    const holders = Object.values(W()).filter((x) => bankVal(x?.bank) > 0).length;
    const total = Object.values(W()).reduce((t, x) => t + bankVal(x?.bank), 0);
    return shell(`<div class="mk-bank2" data-k="bk">
      <section class="mk-bhero">
        <div class="mk-vault" aria-hidden="true"><i class="v1"></i><i class="v2"></i><i class="v3"></i></div>
        <div class="mk-bcard"><div class="mk-bct"><span class="mk-bclogo">${ic('mbank')}<b>NAEJEON<i>BANK</i></b></span><em>PREMIUM SAVINGS</em></div>
          <i class="mk-chip" aria-hidden="true"></i>
          <div class="mk-bcb"><small>예금 잔액</small><b class="mono" data-live="bka">${Math.floor(a).toLocaleString()}<span class="gu">G</span></b></div>
          <div class="mk-bcf"><span>${pid ? esc(nameOf(pid)) : 'GUEST'}</span><span class="mono">일 ${(MK.BANK_R * 100).toFixed(1)}% · 복리</span></div></div>
        <div class="mk-bkpi">
          <div><small>내일 붙을 이자</small><b class="mono up">+${tomorrow.toFixed(1)}</b></div>
          <div><small>30일 뒤 예상</small><b class="mono">${Math.floor(m30).toLocaleString()}</b></div>
          <div><small>지금까지 받은 이자</small><b class="mono">${earned == null ? '—' : '+' + earned.toFixed(1)}</b></div>
          <div class="cap"><small>이자 한도 ${MK.BANK_CAP.toLocaleString()} G</small><span class="mk-capb"><i style="width:${capPct.toFixed(1)}%"></i></span><b class="mono">${capPct.toFixed(0)}%</b></div>
        </div>
      </section>
      <div class="mk-bgrid">
        <section class="panel mk-bact">${pid ? `<div class="mk-bseg"><button class="${BK.t === 'in' ? 'on' : ''}" data-a="mkBankT" data-t="in">${ic('down')}맡기기</button><button class="${BK.t === 'out' ? 'on out' : ''}" data-a="mkBankT" data-t="out">${ic('coin')}찾기</button></div>
          <div class="mk-bsrc"><span>${BK.t === 'in' ? '쓸 수 있는 현금' : '찾을 수 있는 돈'}</span>${G(BK.t === 'in' ? cash : Math.floor(a))}</div>
          <label class="mk-bamt"><input class="inp mono" id="mkbank-v" type="number" min="1" step="1" placeholder="0" inputmode="numeric" aria-label="금액"><span>G</span></label>
          <div class="mk-bq">${[[100, '+100'], [1000, '+1,000'], [5000, '+5,000'], ['half', '절반'], ['all', '전부']].map(([v, n]) => `<button class="btn ghost xs" data-a="mkBankQ" data-v="${v}">${n}</button>`).join('')}</div>
          <div class="mk-bkpv"></div>
          <button class="btn ${BK.t === 'in' ? 'gold' : 'pri'} mk-bgo" data-a="mkBank" data-t="${BK.t}">${BK.t === 'in' ? '은행에 맡기기' : '은행에서 찾기'}</button>
          <p class="hint">${ic('lock')} 처리할 때 지갑 PIN을 확인해요 · 수수료 없음</p>` : `<p class="mut">로그인한 선수만 은행을 쓸 수 있어요.</p>`}</section>
        <section class="panel mk-bproj"><div class="ph"><b>${ic('scores')}30일 예상 잔액</b><small class="mut">지금 금액을 그대로 두면</small></div>${a > 0 ? bankProj(a) : '<p class="mut sm mk-none">맡긴 돈이 생기면 그래프가 그려져요</p>'}
          <div class="mk-bstat"><span><small>은행 이용자</small><b class="mono">${holders}명</b></span><span><small>은행 총 예금</small><b class="mono">${Math.floor(total).toLocaleString()}</b></span><span><small>맡긴 지</small><b class="mono">${w.bank?.d && a > 0 ? `${d - +w.bank.d}일째` : '—'}</b></span></div></section>
        ${fdHTML(pid, w, cash)}
        <section class="panel mk-bhist"><div class="ph"><b>${ic('scroll')}입출금 내역</b></div>${hist.length ? `<ul class="mk-bhl">${hist.map((l) => { const inn = l.k === 'bank' || l.k === 'fd'; return `<li class="${inn ? 'in' : 'out'}"><i>${ic(inn ? 'down' : 'coin')}</i><span>${{ bank: '입금', bankout: '출금', fd: `정기예금 ${esc(l.n || '')}`, fdout: `정기예금 만기 ${esc(l.n || '')}`, fdcut: `정기예금 해지 ${esc(l.n || '')}` }[l.k]}<small>${fmtDT(l.at)}</small></span><b class="mono">${inn ? '+' : '−'}${Math.abs(Math.round(l.v)).toLocaleString()}</b></li>`; }).join('')}</ul>` : '<p class="mut sm">아직 내역이 없어요</p>'}</section>
        <section class="panel mk-bguide"><div class="ph"><b>${ic('shield')}이용 안내</b></div><ul class="mk-ul"><li>이자는 <b>한국 시간 자정마다</b> 하루치가 붙어요(맡긴 다음 날부터, 복리).</li><li>이자는 <b>${MK.BANK_CAP.toLocaleString()} G</b>까지만 붙어요. 그 위로 맡긴 돈에는 이자가 없어요.</li><li>언제든 찾을 수 있고 수수료가 없어요. 은행에 맡긴 돈은 구매·입찰에 바로 쓸 수 없어요(찾은 뒤에 써요).</li></ul></section>
      </div></div>`);
  },
});

// 정기예금 칸(은행 화면)
function fdHTML(pid, w, cash) {
  const l = fdList(w).sort((a, b) => fdDue(a) - fdDue(b)), sum = l.reduce((a, x) => a + +x.a, 0), now = xnow();
  return `<section class="panel mk-bfd"><div class="ph"><b>${ic('lock')}정기예금</b><small class="mut">정해진 날까지 묶어 두고 이자를 더 받아요</small><span class="grow"></span><span class="tag">${l.length}/${MK.FD_MAX}</span></div>
    <div class="mk-fdp">${MK.FD.map(([days, r]) => `<div class="mk-fdc"><small>${days}일 만기</small><b class="mono up">+${Math.round(r * 100)}%</b><span>1,000 G → ${Math.floor(1000 * (1 + r)).toLocaleString()} G</span>${pid ? `<button class="btn gold xs" data-a="mkFd" data-d="${days}">${days}일 넣기</button>` : ''}</div>`).join('')}</div>
    ${pid ? `<label class="mk-bamt sm"><input class="inp mono" id="mkfd-v" type="number" min="100" step="100" placeholder="넣을 금액" inputmode="numeric" aria-label="정기예금 금액"><span>G</span></label>
    <p class="hint">원금 합 ${MK.FD_CAP.toLocaleString()} G까지(지금 ${sum.toLocaleString()}) · 동시에 ${MK.FD_MAX}개 · 만기가 되면 시장 화면을 열 때 원금+이자가 현금으로 들어와요 · 중간에 깨면 원금만 · 쓸 수 있는 현금 ${Math.floor(cash).toLocaleString()} G</p>
    ${l.length ? `<ul class="mk-fdl">${l.map((x) => { const due = fdDue(x), pct = Math.min(100, ((now - +x.at) / (due - +x.at)) * 100), left = Math.max(0, Math.ceil((due - now) / D_MS)); return `<li><span><b>${x.days}일 · ${(+x.a).toLocaleString()} G</b><small>만기 ${fmtDT(due)} · 받을 돈 ${Math.floor(+x.a * (1 + +x.r)).toLocaleString()} G</small></span><span class="mk-capb"><i style="width:${pct.toFixed(1)}%"></i></span><em class="mono">${now >= due ? '만기' : `D-${left}`}</em><button class="btn ghost xs" data-a="mkFdOut" data-id="${x.id}">${now >= due ? '받기' : '깨기'}</button></li>`; }).join('')}</ul>` : '<p class="mut sm">아직 넣은 정기예금이 없어요</p>'}` : '<p class="mut sm">로그인한 선수만 쓸 수 있어요</p>'}</section>`;
}

// ---------- 주식(HTS 화면: 지수·호가판·캔들·이동평균·거래량·체결·보유) ----------
// 한국식 색: 오름 빨강 · 내림 파랑
const SK = { id: '', range: 24, sort: 'px', side: 'buy' };
act('mkStkPick', (d) => { SK.id = d.id; refresh(); if (matchMedia('(max-width:900px)').matches) setTimeout(() => document.querySelector('.mk-hc')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60); });
act('mkStkRange', (d) => { SK.range = +d.r; refresh(); });
act('mkStkSort', (d) => { SK.sort = d.s; refresh(); });
act('mkStkSide', (d) => { SK.side = d.s === 'sell' ? 'sell' : 'buy'; refresh(); });
act('mkStkQ', (d) => {
  const pid = me(), inp = document.getElementById('mkstk-q'); if (!pid || !inp) return;
  const p = px(SK.id), w = wal(pid) || {}, have = +stkOf(w)[SK.id]?.q || 0;
  const maxBuy = Math.max(0, Math.min(Math.floor(money(pid).avail / (p * (1 + MK.BUY_FEE))), Math.floor((MK.STK_CAP - invested(w)) / p)));
  const mx = SK.side === 'sell' ? have : maxBuy, cur = Math.max(0, Math.floor(+inp.value || 0));
  inp.value = d.v === 'max' ? mx : d.v === 'half' ? Math.max(1, Math.floor(mx / 2)) : cur + +d.v;
  stkPrev();
});
// 주문 미리 보기(다시 그리지 않고 글자만)
function stkPrev() {
  const el = document.querySelector('.mk-opv'), inp = document.getElementById('mkstk-q'); if (!el || !inp) return;
  const q = Math.max(0, Math.floor(+inp.value || 0)), p = px(SK.id), amt = q * p, buy = SK.side === 'buy', f = Math.ceil(amt * (buy ? MK.BUY_FEE : MK.SELL_FEE));
  el.innerHTML = `<span><small>주문 금액</small><b class="mono">${amt.toLocaleString()}</b></span><span><small>수수료</small><b class="mono">${f.toLocaleString()}</b></span><span class="t"><small>${buy ? '내는 돈' : '받는 돈'}</small><b class="mono">${(buy ? amt + f : amt - f).toLocaleString()}</b></span>`;
}
document.addEventListener('input', (e) => { if (e.target.id === 'mkstk-q') stkPrev(); });
const kh = (hNo) => `${String((hNo + 9) % 24).padStart(2, '0')}시`;
const volOf = (id) => (hDoc() || stockDoc())?.vol?.[id] || {};
const vol24 = (id, H) => { const v = volOf(id); let t = 0; for (const [k, q] of Object.entries(v)) if (+k > H - 24) t += +q || 0; return t; };
const sgn = (v) => (v > 0 ? 'up' : v < 0 ? 'dn' : 'eq');
const arrow = (v) => (v > 0 ? '▲' : v < 0 ? '▼' : '—');
// 종합지수: 모든 종목 값을 시작가 1,000 기준으로 평균(시간마다)
function idxHist(ids) {
  const L = Math.max(1, ...ids.map((id) => histOf(id).length)), out = [];
  for (let t = L - 1; t >= 0; t--) { let s = 0; for (const id of ids) { const a = histOf(id); s += (a[a.length - 1 - t] ?? MK.BASE) / MK.BASE; } out.push(ids.length ? (s / ids.length) * 1000 : 1000); }
  return out;
}
function spark(a, w = 90, h = 26) {
  if (a.length < 2) return `<svg class="mk-sp" viewBox="0 0 ${w} ${h}"></svg>`;
  const mn = Math.min(...a), mx = Math.max(...a), r = mx - mn || 1, pts = a.map((v, i) => `${(i / (a.length - 1) * w).toFixed(1)},${(h - 2 - (v - mn) / r * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg class="mk-sp ${sgn(a[a.length - 1] - a[0])}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}
// 캔들(봉): 1시간 봉(24시간) · 3시간 봉(3일) · 6시간 봉(7일). 시가 = 앞 봉 종가
function candles(id, g) {
  const a = histOf(id), n = a.length, H = +(hDoc() || stockDoc())?.h || hrNo(), v = volOf(id), out = [];
  for (let e = n - 1; e >= 0; e -= g) {
    const s = Math.max(0, e - g + 1), seg = a.slice(s, e + 1), o = s > 0 ? a[s - 1] : a[s];
    let vq = 0; for (let k = s; k <= e; k++) vq += +v[H - (n - 1 - k)] || 0;
    out.unshift({ o, c: a[e], h: Math.max(o, ...seg), l: Math.min(o, ...seg), v: vq, hr: H - (n - 1 - e) });
  }
  return out;
}
const maOf = (cs, n) => cs.map((_, i) => (i + 1 < n ? null : cs.slice(i + 1 - n, i + 1).reduce((t, c) => t + c.c, 0) / n));
function chart(id) {
  const g = SK.range === 168 ? 6 : SK.range === 72 ? 3 : 1, all = candles(id, g), N = Math.round(SK.range / g);
  const m5 = maOf(all, 5).slice(-N), m20 = maOf(all, 20).slice(-N), cs = all.slice(-N), n = cs.length;
  if (n < 2) return `<div class="mk-chart empty"><p class="mut sm">한 시간 뒤부터 차트가 그려져요</p></div>`;
  const W2 = 720, PT = 14, PH = 200, VT = 232, VH = 56, H2 = 306, RW = 58, CW = W2 - RW, step = CW / N;
  const vals = cs.flatMap((c) => [c.h, c.l]).concat(m5.filter(Boolean), m20.filter(Boolean));
  let mn = Math.min(...vals), mx = Math.max(...vals); const pad = (mx - mn) * 0.08 || mx * 0.02; mn -= pad; mx += pad;
  const y = (v) => PT + (1 - (v - mn) / (mx - mn)) * PH, x = (i) => (N - n + i) * step + step / 2, bw = Math.max(1.5, step * 0.62);
  const vmx = Math.max(1, ...cs.map((c) => c.v));
  const grid = [0, 0.25, 0.5, 0.75, 1].map((t) => { const yy = PT + t * PH, v = mx - (mx - mn) * t; return `<line x1="0" x2="${CW}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/><text x="${W2 - 4}" y="${(yy + 4).toFixed(1)}" text-anchor="end">${Math.round(v).toLocaleString()}</text>`; }).join('');
  const every = Math.max(1, Math.ceil(n / 6)), xl = cs.map((c, i) => (i % every === (n - 1) % every ? `<line class="vx" x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${PT}" y2="${VT + VH}"/><text x="${x(i).toFixed(1)}" y="${H2 - 2}" text-anchor="middle">${g === 1 ? kh(c.hr) : `${new Date((c.hr) * H_MS + 9 * H_MS).getUTCDate()}일 ${kh(c.hr)}`}</text>` : '')).join('');
  const body = cs.map((c, i) => { const k = c.c > c.o ? 'u' : c.c < c.o ? 'd' : 'e', yo = y(c.o), yc = y(c.c), top = Math.min(yo, yc), hh = Math.max(1.2, Math.abs(yo - yc)), xx = x(i);
    return `<g class="${k}"><line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${y(c.h).toFixed(1)}" y2="${y(c.l).toFixed(1)}"/><rect x="${(xx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}"/><rect class="v" x="${(xx - bw / 2).toFixed(1)}" y="${(VT + VH - (c.v / vmx) * VH).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(c.v ? 1.5 : 0, (c.v / vmx) * VH).toFixed(1)}"/></g>`; }).join('');
  const path = (m) => { let d = ''; m.forEach((v, i) => { if (v != null) d += `${d ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; }); return d; };
  const last = cs[n - 1], ly = y(last.c), lk = last.c >= cs[0].o ? 'u' : 'd';
  const hiI = cs.reduce((b, c, i) => (c.h > cs[b].h ? i : b), 0), loI = cs.reduce((b, c, i) => (c.l < cs[b].l ? i : b), 0);
  const mark = (i, v, up) => `<text class="mk-hl" x="${Math.min(CW - 4, Math.max(4, x(i))).toFixed(1)}" y="${(up ? y(v) - 5 : y(v) + 12).toFixed(1)}" text-anchor="${x(i) > CW * 0.8 ? 'end' : x(i) < CW * 0.2 ? 'start' : 'middle'}">${up ? '최고' : '최저'} ${v.toLocaleString()}</text>`;
  return `<svg class="mk-chart" viewBox="0 0 ${W2} ${H2}" preserveAspectRatio="none" role="img" aria-label="캔들 차트">
    <g class="gr">${grid}${xl}<line x1="0" x2="${CW}" y1="${VT - 6}" y2="${VT - 6}"/><text x="4" y="${VT + 6}" text-anchor="start">거래량</text><text x="${W2 - 4}" y="${VT + 8}" text-anchor="end">${vmx.toLocaleString()}</text></g>
    <g class="cd">${body}</g>
    <path class="ma m5" d="${path(m5)}"/><path class="ma m20" d="${path(m20)}"/>
    ${mark(hiI, cs[hiI].h, true)}${mark(loI, cs[loI].l, false)}
    <line class="lp ${lk}" x1="0" x2="${CW}" y1="${ly.toFixed(1)}" y2="${ly.toFixed(1)}"/><rect class="lpt ${lk}" x="${CW + 2}" y="${(ly - 9).toFixed(1)}" width="${RW - 4}" height="18" rx="3"/><text class="lpv" x="${W2 - 4}" y="${(ly + 4).toFixed(1)}" text-anchor="end">${last.c.toLocaleString()}</text></svg>`;
}
// 주식 첫 안내(2026-12-09): 처음 들어오면 규칙 카드(이 기기에서 '알겠어요'를 누를 때까지), 그 뒤엔 '규칙' 버튼으로 창
const STK_RULES = () => [
  ['🏟️', '경기 결과로 움직여요', `선수마다 'ㅇㅇ코인'. 그 선수가 이기면 다음 정각에 +${Math.round(MK.G_WIN * 100)}%, 지면 −${Math.round(MK.G_LOSS * 100)}%. 경기가 없어도 매시간 조금씩 흔들려요`],
  ['⏰', '값은 매시 정각에', `한 시간에 ±${Math.round(MK.LIM * 100)}%까지(가끔 급등·급락 ±12~15%). 같은 종목은 한 시간에 한 번만 사고팔 수 있어요`],
  ['💸', '수수료 · 한도', `살 때 ${+(MK.BUY_FEE * 100).toFixed(1)}% · 팔 때 ${+(MK.SELL_FEE * 100).toFixed(1)}%. 산 금액 합 ${MK.STK_CAP.toLocaleString()} G까지. 내 종목은 살 수 없어요`],
  ['🎁', '배당', `가진 종목의 선수가 이길 때마다 1주당 그때 값의 ${+(MK.DIV_R * 100).toFixed(2)}%가 쌓이고, 시장 화면을 열면 받아요`],
  ['📉', '상장폐지 주의', `${MK.DL.toLocaleString()} G 아래로 떨어지면 상장폐지 — 가진 주식이 사라져요. ${Math.round(MK.DL * 1.5).toLocaleString()} G 아래면 '상폐 위험' 표시`],
];
const stkRulesHTML = () => `<ul class="mk-sgl">${STK_RULES().map(([e, t, d]) => `<li><i>${e}</i><div><b>${esc(t)}</b><small>${esc(d)}</small></div></li>`).join('')}</ul>`;
const stkHelpSeen = () => { try { return !!localStorage.getItem('naejeon:stkhelp'); } catch { return true; } };
const stkGuide = () => (stkHelpSeen() ? '' : `<section class="panel mk-sg" data-k="sg"><div class="ph"><b>📈 주식, 처음이세요?</b><small class="mut">다섯 가지만 알면 돼요</small><span class="grow"></span><button class="btn gold xs" data-a="mkStkHelp">알겠어요</button></div>${stkRulesHTML()}</section>`);
act('mkStkHelp', () => { try { localStorage.setItem('naejeon:stkhelp', '1'); } catch {} refresh(); });
act('mkStkRules', () => modal(`${mh('📈 주식 규칙')}${stkRulesHTML()}<div class="row" style="justify-content:center"><button class="btn ghost" data-a="close">닫기</button></div>`, 'mk-sheet mk-sgw'));
page('mstock', {
  keyed: true, title: '시장 · 주식',
  after: (en) => { after(en); stkPrev(); },
  render() {
    if (closedFor()) return shell('');
    S.store.need('mkh'); // 차트 기록(시간별 값·거래량·체결)은 주식 화면에서만 받는다
    if (loading() || !S.store.loaded('mkh')) return shell('<div class="panel empty" data-k="ld">주식 시장을 불러오는 중…</div>');
    const pid = me(), w = pid ? wal(pid) || {} : {}, ids = stockIds().filter((id) => stockDoc()?.px?.[id] || !live());
    if (!SK.id || !ids.includes(SK.id)) SK.id = ids[0] || '';
    const H = hrNo(), nextMin = 60 - new Date(xnow()).getMinutes(), sd = stockDoc() || {};
    const myVal = Object.entries(stkOf(w)).reduce((a, [id, s]) => a + s.q * px(id), 0), myCost = invested(w), pl = myVal - myCost;
    const rows = ids.map((id) => { const a = histOf(id); return { id, a, p: px(id), c1: chg(a, 1), c24: chg(a, 24), v: vol24(id, H), q: +stkOf(w)[id]?.q || 0 }; });
    const so = { px: (a, b) => b.p - a.p, up: (a, b) => b.c24 - a.c24, dn: (a, b) => a.c24 - b.c24, vol: (a, b) => b.v - a.v, name: (a, b) => coinName(a.id).localeCompare(coinName(b.id), 'ko') }[SK.sort] || ((a, b) => b.p - a.p);
    rows.sort(so);
    const ix = idxHist(ids), ixv = ix[ix.length - 1], ix1 = chg(ix, 1), ix24 = chg(ix, 24);
    const upN = rows.filter((r) => r.c1 > 0).length, dnN = rows.filter((r) => r.c1 < 0).length, limU = rows.filter((r) => r.c1 >= MK.LIM - 0.0005).length, limD = rows.filter((r) => r.c1 <= -MK.LIM + 0.0005).length;
    const totV = rows.reduce((t, r) => t + r.v, 0), cap = rows.reduce((t, r) => t + r.p, 0);
    const sel = rows.find((r) => r.id === SK.id), sa = sel ? histOf(sel.id) : [], seg = sa.slice(-SK.range), pos = sel && stkOf(w)[sel.id];
    const lock = sel && +w.sth?.[sel.id] === H, prev = sa.length > 1 ? sa[sa.length - 2] : sel?.p;
    const tape = rows.map((r) => `<span><b>${esc(coinName(r.id))}</b><i class="mono">${r.p.toLocaleString()}</i><em class="${sgn(r.c1)}">${arrow(r.c1)} ${pctTxt(Math.abs(r.c1))}</em></span>`).join('');
    const trs = ((hDoc() || sd).tr || []).slice(0, 12);
    const holds = Object.entries(stkOf(w)).map(([id, s]) => ({ id, q: +s.q, c: +s.c, v: +s.q * px(id) }));
    const sortB = (s, n) => `<button class="${SK.sort === s ? 'on' : ''}" data-a="mkStkSort" data-s="${s}">${n}</button>`;
    return shell(stkGuide() + `<div class="mk-hts" data-k="stk">
      <div class="mk-tape" aria-hidden="true"><div>${tape}${tape}</div></div>
      <section class="mk-ixb">
        <div class="mk-ix"><small>NJP 종합지수</small><b class="mono">${ixv.toFixed(2)}</b><span class="mono ${sgn(ix1)}">${arrow(ix1)} ${Math.abs(ixv - (ix[ix.length - 2] ?? ixv)).toFixed(2)} (${pctTxt(ix1)})</span>${spark(ix.slice(-48), 140, 34)}</div>
        <div class="mk-ixs"><span><small>24시간</small><b class="mono ${sgn(ix24)}">${pctTxt(ix24)}</b></span><span><small>상승 · 하락</small><b class="mono"><em class="up">${upN}</em> · <em class="dn">${dnN}</em></b></span><span><small>상한 · 하한</small><b class="mono"><em class="up">${limU}</em> · <em class="dn">${limD}</em></b></span><span><small>24시간 거래량</small><b class="mono">${totV.toLocaleString()}주</b></span><span><small>시가총액(1주씩)</small><b class="mono">${cap.toLocaleString()}</b></span><span><small>다음 체결가</small><b class="mono">${nextMin}분 뒤</b></span></div>
        <button class="btn ghost xs mk-sgb" data-a="mkStkRules">📈 주식 규칙</button>
      </section>
      <div class="mk-hg">
        <section class="panel mk-sl"><div class="ph"><b>${ic('scores')}종목</b><span class="tag">${ids.length}</span></div>
          <div class="mk-sorts seg">${sortB('px', '가격')}${sortB('up', '상승률')}${sortB('dn', '하락률')}${sortB('vol', '거래량')}${sortB('name', '이름')}</div>
          <div class="mk-sth"><span>종목</span><span>현재가</span><span>등락</span><span>거래량</span></div>
          <div class="mk-st">${rows.map((r) => `<button class="mk-sr ${r.id === SK.id ? 'on' : ''}" data-a="mkStkPick" data-id="${r.id}"><span class="mk-sn"><b>${esc(coinName(r.id))}</b>${r.q ? `<small>${r.q}주 보유</small>` : `<small class="mut">${spark(r.a.slice(-24), 54, 14)}</small>`}</span><span class="mk-spx mono ${sgn(r.c1)}">${r.p.toLocaleString()}${limTag(r.a)}${dlTag(r.id)}</span><span class="mk-sc1 mono ${sgn(r.c1)}">${arrow(r.c1)}${(Math.abs(r.c1) * 100).toFixed(2)}%</span><span class="mk-sv mono">${r.v.toLocaleString()}</span></button>`).join('')}</div></section>
        ${sel ? `<section class="panel mk-hc"><div class="mk-hch"><div class="mk-hn"><b>${esc(coinName(sel.id))}</b><small>NJP · ${esc(sel.id.slice(0, 6).toUpperCase())}</small>${limTag(sa)}${dlTag(sel.id)}</div>
            <div class="mk-hp ${sgn(sel.c1)}"><b class="mono">${sel.p.toLocaleString()}</b><span class="mono">${arrow(sel.c1)} ${Math.abs(sel.p - prev).toLocaleString()} (${pctTxt(sel.c1)})</span></div>
            <div class="mk-hst"><span><small>고가</small><b class="mono up">${Math.max(...seg).toLocaleString()}</b></span><span><small>저가</small><b class="mono dn">${Math.min(...seg).toLocaleString()}</b></span><span><small>24시간</small><b class="mono ${sgn(sel.c24)}">${pctTxt(sel.c24)}</b></span><span><small>거래량(24h)</small><b class="mono">${sel.v.toLocaleString()}</b></span><span><small>상한가</small><b class="mono up">${Math.floor(sel.p * (1 + MK.LIM)).toLocaleString()}</b></span><span><small>하한가</small><b class="mono dn">${Math.ceil(sel.p * (1 - MK.LIM)).toLocaleString()}</b></span><span title="최근 ${MK.FORM_N}판 승률로 정하는 값(마지막 경기 ${MK.IDLE}일 넘으면 1,000). 주가는 이 값 쪽으로 천천히 끌려가요"><small>기준값(폼)</small><b class="mono">${fairOf(sel.id).toLocaleString()}</b></span><span title="이길 때마다 1주당 그때 값의 ${(MK.DIV_R * 100).toFixed(2)}%"><small>누적 배당/주</small><b class="mono">${(+sd.dps?.[sel.id] || 0).toFixed(2)}</b></span></div></div>
          <div class="mk-cht"><div class="seg">${[[24, '1시간봉'], [72, '3시간봉'], [168, '6시간봉']].map(([r, n]) => `<button class="${SK.range === r ? 'on' : ''}" data-a="mkStkRange" data-r="${r}">${n}</button>`).join('')}</div><span class="mk-mal"><i class="m5"></i>MA5<i class="m20"></i>MA20</span></div>
          ${chart(sel.id)}
        </section>
        <section class="panel mk-ord">${pid ? `<div class="mk-oseg"><button class="${SK.side === 'buy' ? 'on b' : ''}" data-a="mkStkSide" data-s="buy">매수</button><button class="${SK.side === 'sell' ? 'on s' : ''}" data-a="mkStkSide" data-s="sell">매도</button></div>
          <div class="mk-orow"><span>종목</span><b>${esc(coinName(sel.id))}</b></div>
          <div class="mk-orow"><span>주문 가격</span><b class="mono">${sel.p.toLocaleString()} G <small class="mut">시장가</small></b></div>
          <div class="mk-orow"><span>${SK.side === 'buy' ? '쓸 수 있는 돈' : '팔 수 있는 수량'}</span><b class="mono">${SK.side === 'buy' ? gtxt(money(pid).avail) : `${pos?.q || 0}주`}</b></div>
          <label class="mk-oq"><span>수량</span><input class="inp mono" id="mkstk-q" type="number" min="1" step="1" value="1" inputmode="numeric" aria-label="수량"><em>주</em></label>
          <div class="mk-oqb">${[[1, '+1'], [5, '+5'], [10, '+10'], ['half', '절반'], ['max', '최대']].map(([v, n]) => `<button class="btn ghost xs" data-a="mkStkQ" data-v="${v}">${n}</button>`).join('')}</div>
          <div class="mk-opv"></div>
          <div class="mk-obtn"><button class="btn mk-buy ${SK.side === 'buy' ? '' : 'sub'}" data-a="mkStk" data-t="buy" data-id="${sel.id}" ${sel.id === pid ? 'disabled title="내 종목은 살 수 없어요"' : lock ? 'disabled title="이번 시간에는 이미 거래했어요"' : ''}>매수</button><button class="btn mk-sell ${SK.side === 'sell' ? '' : 'sub'}" data-a="mkStk" data-t="sell" data-id="${sel.id}" ${!pos || lock ? 'disabled' : ''}>매도</button></div>
          <p class="hint">${sel.id === pid ? `${ic('lock')} 내 종목은 살 수 없어요(내 경기 결과로 값이 움직여서) · 가진 건 팔 수 있어요` : lock ? `${ic('clock')} 이 종목은 이번 시간에 거래했어요 · ${nextMin}분 뒤 다시` : `${ic('lock')} 수수료 매수 ${(MK.BUY_FEE * 100).toFixed(1)}% · 매도 ${(MK.SELL_FEE * 100).toFixed(1)}% · 종목당 한 시간 1번`}</p>
          ${pos ? `<div class="mk-opos"><span><small>보유</small><b class="mono">${pos.q}주</b></span><span><small>평균 단가</small><b class="mono">${Math.round(pos.c / pos.q).toLocaleString()}</b></span><span><small>평가 손익</small><b class="mono ${sgn(pos.q * sel.p - pos.c)}">${pos.q * sel.p - pos.c >= 0 ? '+' : ''}${Math.round(pos.q * sel.p - pos.c).toLocaleString()} (${pctTxt((pos.q * sel.p - pos.c) / pos.c)})</b></span></div>` : ''}` : '<p class="mut">로그인한 선수만 사고팔 수 있어요.</p>'}</section>` : ''}
        <section class="panel mk-tr"><div class="ph"><b>${ic('swap')}실시간 체결</b></div>${trs.length ? `<div class="mk-trl"><div class="h"><span>시각</span><span>종목</span><span>가격</span><span>수량</span></div>${trs.map((t) => `<div class="${t.t === 'b' ? 'up' : 'dn'}"><span class="mono">${fmtDT(t.at).slice(-5)}</span><span>${esc(coinName(t.id))}</span><span class="mono">${(+t.p).toLocaleString()}</span><span class="mono">${t.t === 'b' ? '매수' : '매도'} ${t.q}</span></div>`).join('')}</div>` : '<p class="mut sm">아직 체결이 없어요</p>'}</section>
        <section class="panel mk-pf"><div class="ph"><b>${ic('coin')}내 보유 종목</b></div>${pid ? `<div class="mk-pfs"><span><small>평가 금액</small>${G(myVal)}</span><span><small>매입 금액</small>${G(myCost)}<small class="mut"> / ${MK.STK_CAP.toLocaleString()}</small></span><span><small>평가 손익</small><b class="mono ${sgn(pl)}">${pl >= 0 ? '+' : ''}${Math.round(pl).toLocaleString()}${myCost ? ` (${pctTxt(pl / myCost)})` : ''}</b></span><span><small>받은 배당</small><b class="mono up">+${Math.floor((w.log || []).filter((l) => l.k === 'div').reduce((a, l) => a + +l.v, 0)).toLocaleString()}</b>${divPend(w) >= 0.01 ? `<small class="mut"> · 대기 ${divPend(w).toFixed(2)}</small>` : ''}</span></div>
          <span class="mk-capb"><i style="width:${Math.min(100, (myCost / MK.STK_CAP) * 100).toFixed(1)}%"></i></span>
          ${holds.length ? `<div class="mk-pfl">${holds.map((h) => `<button data-a="mkStkPick" data-id="${h.id}"><b>${esc(coinName(h.id))}</b><span class="mono">${h.q}주</span><span class="mono ${sgn(h.v - h.c)}">${pctTxt((h.v - h.c) / (h.c || 1))}</span></button>`).join('')}</div>` : '<p class="mut sm">보유한 종목이 없어요</p>'}` : '<p class="mut sm">로그인하면 보여요</p>'}</section>
        <section class="panel mk-heat"><div class="ph"><b>${ic('scores')}24시간 등락 지도</b></div><div class="mk-hm">${rows.map((r) => { const t = Math.min(1, Math.abs(r.c24) / 0.15); return `<button data-a="mkStkPick" data-id="${r.id}" class="${sgn(r.c24)}" style="--t:${(0.15 + t * 0.85).toFixed(2)}"><b>${esc(nameOf(r.id))}</b><span class="mono">${pctTxt(r.c24)}</span></button>`; }).join('')}</div></section>
      </div>
      <section class="panel mk-rules"><div class="ph"><b>${ic('scroll')}주식 규칙</b></div><ul class="mk-ul">
        <li>선수마다 한 종목(<b>○○코인</b>)이 있고, 처음 값은 ${MK.BASE.toLocaleString()} G예요. 값은 <b>매시 정각</b>에 바뀌어요. 지수는 모든 종목을 시작가 1,000 기준으로 평균낸 값이에요.</li>
        <li><b>경기 결과가 값에 들어가요</b>: 지난 정각 뒤 끝난 경기에서 <b>이긴 판마다 +${MK.G_WIN * 100}%</b>, <b>진 판마다 −${MK.G_LOSS * 100}%</b>가 다음 정각에 더해져요(지는 쪽이 더 커요). 그리고 값은 <b>기준값</b>(최근 ${MK.FORM_N}판 승률 50%면 1,000 · 70%면 ${fairWr(0.7).toLocaleString()} · 30%면 ${fairWr(0.3).toLocaleString()} · ${fairWr(0).toLocaleString()}~${fairWr(1).toLocaleString()}) 쪽으로 천천히 끌려가요. 마지막 경기가 ${MK.IDLE}일 넘게 지난 선수는 기준값 1,000이에요. 경기가 없어도 값은 매시간 조금씩 오르내려요.</li>
        <li><b>상장폐지</b>: 값이 <b>${MK.DL.toLocaleString()} G 아래</b>로 떨어지면 상장폐지돼요. 가진 주식은 <b>모두 사라지고</b>(폐지 전까지 쌓인 배당은 받아요) 종목은 ${MK.BASE.toLocaleString()} G로 새로 시작해요. ${Math.round(MK.DL * 1.5).toLocaleString()} G 아래면 '상폐 위험'이 붙어요.</li>
        <li><b>배당</b>: 선수가 이길 때마다 그 주식 1주당 그때 값의 ${(MK.DIV_R * 100).toFixed(2)}%를 받아요(시장 화면을 열면 자동으로 들어옴, 기록 '주식 배당').</li>
        <li><b>내 종목은 살 수 없어요</b>(일부러 이기고 지는 일을 막으려고). 이미 가진 건 팔 수 있어요.</li>
        <li>한 시간 움직임은 보통 <b>±1% 안팎</b>이고, 가끔 크게 움직여요 — <b>악재는 −5~10%</b>, 호재는 +3~6%. <b>최대 ±${MK.LIM * 100}%</b>에서 멈춰요(상한가·하한가). 단 아주 가끔(모든 종목 합쳐 평균 2~3일에 한 번) 무작위로 한 종목이 <b>🚀 급등 +12~15%</b> 또는 <b>💥 급락 −12~15%</b>해요(반반, 채팅 알림).</li>
        <li>살 때 수수료 ${(MK.BUY_FEE * 100).toFixed(1)}% · 팔 때 ${(MK.SELL_FEE * 100).toFixed(1)}%. 같은 종목은 <b>한 시간에 한 번</b>만 사고팔 수 있어요. 차트의 MA5·MA20은 최근 5·20개 봉의 평균선이에요.</li>
        <li>주식에 넣을 수 있는 돈은 산 금액 합 <b>${MK.STK_CAP.toLocaleString()} G</b>까지예요.</li></ul></section>
    </div>`);
  },
});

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
// 라인 지원 창에 보여 줄 우선 고정권 지금 값(상점에서 팔 때만, 아직 데이터가 없으면 null)
export function lanePrice() {
  const x = shopBy('lane'); if (!live() || !x || x.off) return null;
  S.store.need('wallet');
  return S.store.loaded('wallet') ? priceOf(x) : null;
}
// 라인 지원 창에 보여 줄 '쓸 수 있는 돈'(지갑·경매 데이터가 아직이면 받기 시작하고 null)
export function availOf(pid) {
  if (!pid || !live()) return null;
  S.store.need('wallet'); S.store.need('mlist');
  return S.store.loaded('wallet') && S.store.loaded('mlist') ? Math.floor(money(pid).avail) : null;
}
