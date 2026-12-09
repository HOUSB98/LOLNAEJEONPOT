// 내전 기록실 연동 서버 (Cloudflare Worker, 무료 플랜)
// 하는 일: ① 디스코드 알림(라인 지원 열림·경기 결과) ② Firebase 사용량 조회 ③ 라이엇 솔랭 티어·전적 자동 갱신(하루 한 번)
//          ④ 진행 중인 내전 게임의 챔피언·밴 불러오기(라이엇 관전 API, /live) ⑤ 사이트 오류를 디스코드로 알리기(/report)
//          ⑥ 시장 거래장 마감 정리(30분 예약 실행: 끝난 경매의 채팅 알림 + 산 사람·판 사람 알림, mkSettle)
// 설치·설정 방법은 같은 폴더의 README.md 참고. 이 파일을 Cloudflare 대시보드의 Worker 편집기에 통째로 붙여 넣으면 된다.
//
// 비밀값(Settings > Variables and Secrets 에서 "Secret"으로 추가):
//   LEAGUE_KEY       초대 링크의 ?k= 뒤 코드 (사이트가 보내는 값과 같아야 요청을 받는다)
//   DISCORD_WEBHOOK  디스코드 채널 웹후크 URL
//   RIOT_KEY         라이엇 개발자 API 키 (RGAPI-...)
//   GCP_SA           구글 클라우드 서비스 계정 키(JSON 전체). 'Monitoring 뷰어' 권한만 주면 된다
// 일반 변수(Text):
//   SITE_URL         디스코드 메시지의 바로가기 주소 (예: 초대 링크 전체)
//   DISCORD_MENTION  (선택) 라인 지원 알림에 붙일 멘션. 예: @everyone 또는 <@&역할ID>
//   ALLOWED_ORIGINS  (선택) 사이트 주소. 기본값 https://housb98.github.io
//   RATE_READ / RATE_WRITE / RATE_DELETE  (선택) 무료 한도를 넘었을 때 10만 건당 요금(달러). 기본값은 서울 리전 추정치
//   USD_KRW          (선택) 원화 환산 환율. 기본값 1400
// 예약 실행(Cron) 두 개: '0,10,20 19 * * *' = 라이엇 갱신(매일 새벽 4시), '*/30 * * * *' = 사용량 감시(무료 한도 근접·요금 디스코드 알림)
//   + 주간 결산(매주 금요일 저녁 8시)도 30분 예약 실행에서 시간이 됐는지 확인해 보낸다(Cron 추가 설정 필요 없음)

// 버전: 이 파일을 고칠 때마다 올리고, 사이트 js/hook.js 의 WORKER_VER 도 같은 값으로 바꾼다(관리 화면이 비교해 '옛 버전' 경고를 띄움)
const WORKER_VER = '2026-12-10b';
const PROJECT = 'lolnaejeonpot';
const API_KEY = 'AIzaSyBx9DdwpagQTZqFqkISJLPpRe7zHYKOgC0'; // Firebase 웹 API 키(공개값). 접근 권한은 LEAGUE_KEY와 Firestore 규칙이 정한다
const LANES = ['top', 'jg', 'mid', 'adc', 'sup'];
const LANE_NAME = { top: '탑', jg: '정글', mid: '미드', adc: '원딜', sup: '서폿' };
const LIMITS = { read: 50000, write: 20000, delete: 20000 }; // Firestore 무료 할당량(하루, 미국 태평양 시간 자정에 초기화)
// 무료 한도를 넘은 만큼의 요금(10만 건당 달러). 서울(asia-northeast3) 추정치라, 정확한 값은 Firestore 가격 페이지에서 확인해 Worker 변수로 덮어쓴다
const RATES = { read: 0.038, write: 0.115, delete: 0.013 };
const RIOT_CRON = '0,10,20 19 * * *';
const NEAR = 0.8; // 하루 무료 한도의 80%를 넘으면 디스코드로 미리 알린다
const PAUSE_AT = 0.95; // 하루 무료 한도의 95%를 넘으면 그날은 사이트를 쉬게 한다(meta/pause, 다음 날 자동으로 풀림)
const REPORT_HOUR = 9; // 요금 누적 알림은 한국 시간 오전 9시 이후 하루 한 번

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), origin = req.headers.get('Origin') || '';
    const cors = corsHeaders(origin, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method === 'GET' && url.pathname === '/') {
      // 설정 확인용: 어떤 값이 들어 있는지만 알려 준다(값 자체는 절대 내보내지 않음)
      return json({ ok: true, ver: WORKER_VER, set: { LEAGUE_KEY: !!env.LEAGUE_KEY, DISCORD_WEBHOOK: !!env.DISCORD_WEBHOOK, RIOT_KEY: !!env.RIOT_KEY, GCP_SA: !!env.GCP_SA, SITE_URL: !!env.SITE_URL } }, 200, cors);
    }
    if (req.method !== 'POST') return json({ error: 'not found' }, 404, cors);
    if (!cors['Access-Control-Allow-Origin']) return json({ error: '허용되지 않은 사이트에서 온 요청입니다' }, 403, cors);
    let body = {};
    try { body = JSON.parse(await req.text() || '{}'); } catch { return json({ error: '잘못된 요청' }, 400, cors); }
    if (!env.LEAGUE_KEY || body.key !== env.LEAGUE_KEY) return json({ error: '리그 키가 맞지 않습니다 (Worker의 LEAGUE_KEY 확인)' }, 403, cors);
    try {
      if (url.pathname === '/notify') return json(await notify(env, body), 200, cors);
      if (url.pathname === '/test') return json(await testMessage(env), 200, cors);
      if (url.pathname === '/usage') return json(await usage(env), 200, cors);
      if (url.pathname === '/watch') return json(await watchUsage(env), 200, cors); // 사용량 감시를 지금 한 번 실행(설정 확인용)
      if (url.pathname === '/weekly') { // 관리 화면의 "주간 결산 지금 보내기"(확인용, 1분에 한 번)
        if (Date.now() - (MEM.weeklyAt || 0) < 60e3) return json({ error: '1분 뒤에 다시 눌러 주세요' }, 429, cors);
        MEM.weeklyAt = Date.now();
        return json(await weeklyReport(env), 200, cors);
      }
      if (url.pathname === '/mksettle') { // 거래장 마감 정리를 지금 한 번(확인용, 1분에 한 번)
        if (Date.now() - (MEM.mkAt || 0) < 60e3) return json({ error: '1분 뒤에 다시 눌러 주세요' }, 429, cors);
        MEM.mkAt = Date.now();
        return json(await mkSettle(env), 200, cors);
      }
      if (url.pathname === '/report') return json(await errorReport(env, body), 200, cors); // 사이트 오류 보고(같은 오류는 하루 한 번만 디스코드로)
      if (url.pathname === '/live') { // 오늘의 내전 '밴픽 시작'(진행 중인 게임에서 챔피언·밴 불러오기)(라이엇 관전 API, Firestore는 읽지 않음)
        if (Date.now() - (MEM.liveAt || 0) < 2000) return json({ error: '방금 다른 사람이 불러오는 중이에요. 잠시 뒤 다시 눌러 주세요' }, 429, cors);
        MEM.liveAt = Date.now();
        return json(await liveGame(env, body), 200, cors);
      }
      if (url.pathname === '/riot') {
        if (Date.now() - (MEM.riotAt || 0) < 60e3) return json({ error: '1분 뒤에 다시 눌러 주세요' }, 429, cors);
        MEM.riotAt = Date.now();
        return json(await riotUpdate(env, true), 200, cors);
      }
    } catch (e) {
      return json({ error: String(e.message || e) }, 500, cors);
    }
    return json({ error: 'not found' }, 404, cors);
  },
  // 예약 실행(Settings > Triggers > Cron). 라이엇 갱신은 한 번에 처리할 수 있는 양이 정해져 있어(무료 플랜 요청 50회)
  // 새벽에 10분 간격으로 몇 번 돌리면, 그날 아직 안 된 사람만 이어서 처리한다.
  async scheduled(event, env, ctx) {
    if (event.cron === RIOT_CRON) ctx.waitUntil(riotUpdate(env, false).catch((e) => console.error('[riot]', e)));
    else {
      ctx.waitUntil(watchUsage(env).catch((e) => console.error('[usage]', e)));
      ctx.waitUntil(reports(env).catch((e) => console.error('[report]', e)));
      ctx.waitUntil(mkSettle(env).catch((e) => console.error('[market]', e)));
      ctx.waitUntil(mkStockTick(env).catch((e) => console.error('[stock]', e)));
      { const [h, m] = kstHM(Date.now()); if (h === 0 && m < 30) ctx.waitUntil(mkPayout(env).catch((e) => console.error('[payout]', e))); } // 한국 시간 0시 첫 실행만
    }
  },
};

const MEM = { sent: new Map(), token: null, usage: null }; // 같은 서버 인스턴스 안에서만 유지되는 임시 기억(중복 전송·잦은 조회 방지)

function corsHeaders(origin, env) {
  const list = (env.ALLOWED_ORIGINS || 'https://housb98.github.io').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
  const ok = list.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return ok ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' } : { Vary: 'Origin' };
}
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });

// ---------- Firestore (REST + 웹 API 키, 규칙은 사이트와 동일하게 적용됨) ----------
const ROOT = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const docBase = (env) => `${ROOT}/leagues/${env.LEAGUE_KEY}`;
const docName = (env, col, id) => `projects/${PROJECT}/databases/(default)/documents/leagues/${env.LEAGUE_KEY}/${col}/${id}`;
function dec(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(dec);
  if ('mapValue' in v) return decFields(v.mapValue.fields);
  return null;
}
const decFields = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, dec(v)]));
function enc(x) {
  if (x === null || x === undefined) return { nullValue: null };
  if (typeof x === 'boolean') return { booleanValue: x };
  if (typeof x === 'number') return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (typeof x === 'string') return { stringValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).map(([k, v]) => [k, enc(v)])) } };
}
async function getDoc(env, col, id) {
  const r = await fetch(`${docBase(env)}/${col}/${encodeURIComponent(id)}?key=${API_KEY}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Firestore 읽기 실패 (${r.status})`);
  const j = await r.json();
  return { ...decFields(j.fields), id };
}
// fields: 필요한 필드만 받기(경기 기록의 리플레이 상세처럼 큰 필드를 빼서 빠르게), max: 최대 몇 쪽(300개씩)
async function listDocs(env, col, { fields, max = 5 } = {}) {
  const out = []; let token = '', calls = 0;
  const mask = fields ? fields.map((f) => '&mask.fieldPaths=' + encodeURIComponent(f)).join('') : '';
  do {
    const r = await fetch(`${docBase(env)}/${col}?pageSize=300&key=${API_KEY}${mask}${token ? '&pageToken=' + encodeURIComponent(token) : ''}`); calls++;
    if (!r.ok) throw new Error(`Firestore 목록 읽기 실패 (${r.status})`);
    const j = await r.json();
    for (const d of j.documents || []) out.push({ ...decFields(d.fields), id: d.name.split('/').pop() });
    token = j.nextPageToken || '';
  } while (token && calls < max);
  return { docs: out, calls };
}
async function commit(env, writes) {
  const r = await fetch(`${ROOT}:commit?key=${API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ writes }) });
  if (!r.ok) throw new Error(`Firestore 저장 실패 (${r.status}) ${(await r.text()).slice(0, 200)}`);
}
// 문서 일부만 고친다: fields 는 { 'soloTier': '골드 2', 'solo.record': '...' } 처럼 점(.) 경로
function patchWrite(env, col, id, fields) {
  const tree = {};
  for (const [path, v] of Object.entries(fields)) {
    const ks = path.split('.'); let o = tree;
    ks.slice(0, -1).forEach((k) => (o = o[k] ||= {}));
    o[ks[ks.length - 1]] = v;
  }
  // 선수 문서는 고칠 때 서버 시각으로 upd 를 붙인다(사이트가 '바뀐 선수만' 받는 기준, js/store.js INC)
  return { update: { name: docName(env, col, id), fields: enc(tree).mapValue.fields }, updateMask: { fieldPaths: Object.keys(fields) }, currentDocument: { exists: true }, ...(col === 'players' ? { updateTransforms: [{ fieldPath: 'upd', setToServerValue: 'REQUEST_TIME' }] } : {}) };
}

// ---------- 디스코드 ----------
async function discord(env, payload) {
  if (!env.DISCORD_WEBHOOK) throw new Error('DISCORD_WEBHOOK 이 설정되지 않았어요');
  const r = await fetch(env.DISCORD_WEBHOOK + (env.DISCORD_WEBHOOK.includes('?') ? '&' : '?') + 'wait=true', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: '내전 기록실', allowed_mentions: { parse: [] }, ...payload }),
  });
  if (!r.ok) throw new Error(`디스코드 전송 실패 (${r.status}) ${(await r.text()).slice(0, 200)}`);
  return { ok: true };
}
const once = (k) => { // 같은 알림을 두 번 보내지 않는다(6시간 기억)
  const now = Date.now();
  for (const [x, t] of MEM.sent) if (now - t > 6 * 3600e3) MEM.sent.delete(x);
  if (MEM.sent.has(k)) return false;
  MEM.sent.set(k, now); return true;
};
const mentionPayload = (env) => {
  const m = (env.DISCORD_MENTION || '').trim();
  if (!m) return {};
  return { content: m, allowed_mentions: { parse: m.includes('@everyone') || m.includes('@here') ? ['everyone'] : [], roles: [...m.matchAll(/<@&(\d+)>/g)].map((x) => x[1]), users: [...m.matchAll(/<@!?(\d+)>/g)].map((x) => x[1]) } };
};

async function notify(env, { type, id }) {
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) throw new Error('잘못된 id');
  if (!once(type + ':' + id)) return { ok: true, skipped: '이미 보낸 알림' };
  if (type === 'board') return boardMessage(env, id);
  if (type === 'match') return matchMessage(env, id);
  if (type === 'gacha') return gachaMessage(env, id);
  if (type === 'post') return postMessage(env, id);
  if (type === 'guild') return guildMessage(env, id);
  throw new Error('알 수 없는 알림 종류');
}

// 라인 지원 열림: meta/board 문서를 직접 읽어 정말 열렸는지 확인하고 보낸다
async function boardMessage(env, rid) {
  const d = await getDoc(env, 'meta', 'board');
  if (!d || d.rid !== rid || d.status !== 'open') return { ok: true, skipped: '열린 라인 지원이 없음' };
  const { docs } = await listDocs(env, 'players');
  const nm = Object.fromEntries(docs.map((p) => [p.id, p.name]));
  const names = (d.ids || []).map((x) => nm[x] || '?');
  return discord(env, {
    ...mentionPayload(env),
    embeds: [{
      title: '📣 라인 지원이 열렸어요!', url: env.SITE_URL || undefined, color: 0xd9a441,
      description: `사이트에서 원하는 라인을 **1~3지망**으로 골라 주세요.\n마감하면 몰린 라인은 추첨합니다.${env.SITE_URL ? `\n\n👉 [지금 지원하러 가기](${env.SITE_URL})` : ''}`,
      fields: [{ name: `참가자 ${names.length}명`, value: names.join(', ').slice(0, 1000) || '-' }],
      footer: { text: `연 사람 ${d.by || '익명'} · 2시간 동안 움직임이 없으면 자동으로 닫혀요` },
      timestamp: new Date(d.at || Date.now()).toISOString(),
    }],
  });
}

// 가챠 전설 이상 스킨: id = "선수id-뽑은시각". gacha/{선수id} 의 기록에 정말 있는지(30분 이내) 확인하고 보낸다
const GACHA_TIER = { legendary: ['전설', 0xffb347, '1820 RP'], ultimate: ['궁극', 0xff5d8f, '3250 RP'], mythic: ['신화', 0xff4fd8, '신화 정수'], transcendent: ['초월', 0x7ff3ff, '한정·최고가'] };
async function gachaMessage(env, id) {
  const m = id.match(/^(.+)-(\d{12,14})$/); if (!m) throw new Error('잘못된 id');
  const [, pid, at] = m, d = await getDoc(env, 'gacha', pid);
  const l = (d?.log || []).find((x) => +x.at === +at && x.k === 'skin' && GACHA_TIER[x.t]);
  if (!l || Date.now() - +at > 30 * 60e3) return { ok: true, skipped: '해당 기록 없음' };
  const p = await getDoc(env, 'players', pid), [tn, color, price] = GACHA_TIER[l.t];
  const img = l.c ? `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${l.c === 'Fiddlesticks' ? 'FiddleSticks' : l.c}_${+l.num || 0}.jpg` : undefined;
  return discord(env, {
    embeds: [{
      title: `🎉 ${p?.name || '누군가'}님이 [${tn}] 스킨을 뽑았어요!`, url: env.SITE_URL || undefined, color,
      description: `**${l.n}**\n${tn} · ${price}${env.SITE_URL ? `\n\n👉 [나도 뽑으러 가기](${env.SITE_URL}#/gacha)` : ''}`,
      image: img ? { url: img } : undefined,
      timestamp: new Date(+at).toISOString(),
    }],
  });
}

// 익명 게시판 새 글: posts/{id} 를 읽어 30분 이내의 지워지지 않은 글만 보낸다. 글쓴이 정보는 원래 저장되지 않는다
async function postMessage(env, id) {
  const p = await getDoc(env, 'posts', id);
  if (!p || p.deleted || Date.now() - (+p.at || 0) > 30 * 60e3) return { ok: true, skipped: '글 없음' };
  const cut = (t, n) => { t = String(t || '').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
  return discord(env, {
    embeds: [{
      title: '📝 익명 게시판에 새 글이 올라왔어요', url: env.SITE_URL ? env.SITE_URL + '#/talk' : undefined, color: 0x9b8cff,
      description: `${p.title ? `**${cut(p.title, 80)}**\n` : ''}${cut(p.body, 200) || '-'}${env.SITE_URL ? `\n\n👉 [게시판에서 보기](${env.SITE_URL}#/talk)` : ''}`,
      footer: { text: '글쓴이는 누구도 알 수 없어요' },
      timestamp: new Date(+p.at || Date.now()).toISOString(),
    }],
  });
}

// 길드 합류: players 문서의 소속 기록(glog) 마지막 값이 30분 안이면 보낸다(창설 때 한꺼번에 배정된 것은 보내지 않음)
async function guildMessage(env, id) {
  const p = await getDoc(env, 'players', id);
  const last = Array.isArray(p?.glog) ? p.glog[p.glog.length - 1] : null;
  if (!p || p.deleted || !last || last.by === 'init' || Date.now() - (+last.at || 0) > 30 * 60e3 || !['j', 'm'].includes(p.guild)) return { ok: true, skipped: '합류 기록 없음' };
  const G = p.guild === 'j' ? { n: '정파', e: '🌸', c: 0xf59ac2 } : { n: '마교', e: '🔥', c: 0x4fe08f };
  return discord(env, { embeds: [{ title: `${G.e} ${p.name}님이 ${G.n}에 합류했어요`, url: env.SITE_URL ? env.SITE_URL + '#/guild/' + p.guild : undefined, color: G.c, description: env.SITE_URL ? `👉 [${G.n} 문파 보기](${env.SITE_URL}#/guild/${p.guild})` : undefined, timestamp: new Date(+last.at).toISOString() }] });
}

// 경기 결과: matches 문서를 읽어서 보낸다
async function matchMessage(env, id) {
  const m = await getDoc(env, 'matches', id);
  if (!m || m.deleted || !m.winner) return { ok: true, skipped: '경기 없음' };
  const { docs } = await listDocs(env, 'players');
  const nm = Object.fromEntries(docs.map((p) => [p.id, p.name]));
  const bw = m.winner === 'blue', pb = m.snap?.pBlue ?? 0.5, pWin = bw ? pb : 1 - pb;
  const side = (s) => (m[s] || []).map((pid, i) => {
    const ch = m.champs?.[s]?.[i], k = m.kda?.[pid];
    return `\`${LANE_NAME[LANES[i]]}\` **${nm[pid] || '?'}**${ch ? ` · ${ch}` : ''}${Array.isArray(k) ? ` · ${k.join('/')}` : ''}`;
  }).join('\n') || '-';
  const score = (s) => (typeof m.snap?.[s] === 'number' ? ` · ${m.snap[s].toFixed(1)}점` : '');
  return discord(env, {
    embeds: [{
      title: `${bw ? '🔵 블루' : '🔴 레드'} 승리!${pWin < 0.4 ? ' 🐶 업셋!' : ''}`, url: env.SITE_URL || undefined, color: bw ? 0x3b82f6 : 0xef4444,
      fields: [
        { name: `🔵 BLUE${bw ? ' 🏆' : ''}${score('bs')}`, value: side('blue'), inline: true },
        { name: `🔴 RED${bw ? '' : ' 🏆'}${score('rs')}`, value: side('red'), inline: true },
      ],
      footer: { text: `경기 전 예상 승률 블루 ${Math.round(pb * 100)}% : 레드 ${100 - Math.round(pb * 100)}%` },
      timestamp: new Date(m.at || Date.now()).toISOString(),
    }],
  });
}

async function testMessage(env) {
  return discord(env, { embeds: [{ title: '✅ 연동 테스트', description: '내전 기록실과 디스코드가 연결됐어요. 앞으로 라인 지원·경기 결과 알림이 이 채널에 올라옵니다.', color: 0x4fd08b, url: env.SITE_URL || undefined }] });
}

// ---------- Firebase 사용량 (Cloud Monitoring) ----------
// 서비스 계정 키로 접근 토큰을 받는다(RS256 서명, 1시간 유효)
async function googleToken(env) {
  if (MEM.token && MEM.token.exp > Date.now() + 60e3) return MEM.token.v;
  if (!env.GCP_SA) throw new Error('서비스 계정 키(GCP_SA)가 설정되지 않았어요');
  let sa;
  try { sa = JSON.parse(env.GCP_SA); } catch { throw new Error('GCP_SA 값이 JSON 형식이 아니에요(키 파일 내용 전체를 붙여 넣어 주세요)'); }
  const b64 = (o) => btoa(typeof o === 'string' ? o : String.fromCharCode(...new Uint8Array(o))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64(unescape(encodeURIComponent(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/monitoring.read', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }))));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${unsigned}.${b64(sig)}` });
  const j = await r.json();
  if (!r.ok) throw new Error('구글 인증 실패: ' + (j.error_description || j.error || r.status));
  MEM.token = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return MEM.token.v;
}
// 미국 태평양 시간 기준 날짜(할당량이 그 자정에 초기화된다)
const ptDate = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
async function points(tok, metric, start, end, period) {
  const u = new URL(`https://monitoring.googleapis.com/v3/projects/${PROJECT}/timeSeries`);
  u.searchParams.set('filter', `metric.type="firestore.googleapis.com/document/${metric}_count"`);
  u.searchParams.set('interval.startTime', new Date(start).toISOString());
  u.searchParams.set('interval.endTime', new Date(end).toISOString());
  u.searchParams.set('aggregation.alignmentPeriod', period + 's');
  u.searchParams.set('aggregation.perSeriesAligner', 'ALIGN_SUM');
  u.searchParams.set('aggregation.crossSeriesReducer', 'REDUCE_SUM');
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + tok } });
  const j = await r.json();
  if (!r.ok) throw new Error('사용량 조회 실패: ' + (j.error?.message || r.status));
  return (j.timeSeries?.[0]?.points || []).map((p) => ({ end: Date.parse(p.interval.endTime), v: Number(p.value.int64Value ?? p.value.doubleValue ?? 0) }));
}
const rates = (env) => ({ read: +env.RATE_READ || RATES.read, write: +env.RATE_WRITE || RATES.write, delete: +env.RATE_DELETE || RATES.delete });
// 하루 무료 한도는 날마다 따로 적용된다: 그날 넘은 만큼만 요금
const dayCost = (d, r) => ['read', 'write', 'delete'].reduce((s, k) => s + (Math.max(0, d[k] - LIMITS[k]) / 1e5) * r[k], 0);
async function usage(env, fresh = false) {
  if (!fresh && MEM.usage && Date.now() - MEM.usage.at < 5 * 60e3) return { ...MEM.usage, cached: true };
  const tok = await googleToken(env);
  const now = Date.now(), hour = now - (now % 3600e3), min = now - (now % 60e3);
  const days = {};
  for (let i = 31; i >= 0; i--) days[ptDate(now - i * 864e5)] = { read: 0, write: 0, delete: 0 };
  await Promise.all(['read', 'write', 'delete'].map(async (k) => {
    // 지난 31일(이번 달 누적용)은 1시간 단위로 받아 태평양 시간 날짜별로 묶고, 이번 시간의 앞부분은 따로 받아 오늘에 더한다
    const hrs = await points(tok, k, hour - 31 * 864e5, hour, 3600);
    hrs.forEach((p) => { const d = days[ptDate(p.end - 1)]; if (d) d[k] += p.v; });
    if (min - hour >= 60e3) (await points(tok, k, hour, min, (min - hour) / 1000)).forEach((p) => { const d = days[ptDate(p.end - 1)]; if (d) d[k] += p.v; });
  }));
  const r = rates(env), krw = +env.USD_KRW || 1400;
  const list = Object.entries(days).map(([date, v]) => ({ date, ...v, usd: +dayCost(v, r).toFixed(4) }));
  const today = list[list.length - 1], month = today.date.slice(0, 7);
  const mUsd = list.filter((x) => x.date.startsWith(month)).reduce((s, x) => s + x.usd, 0);
  const out = { at: now, today, days: list.slice(-8), month: { key: month, usd: +mUsd.toFixed(4) }, limits: LIMITS, rates: r, krw, note: '구글 집계는 보통 몇 분 늦게 반영됩니다' };
  MEM.usage = out;
  return out;
}

// ---------- 사용량 감시 (예약 실행, 30분마다) ----------
// 알림 기록은 ops/alerts 문서에 둔다(사이트가 구독하지 않는 컬렉션이라 접속자 화면에 읽기가 퍼지지 않는다)
const won = (usd, krw) => '₩' + Math.round(usd * krw).toLocaleString('ko-KR');
const money = (usd, krw) => `${won(usd, krw)} ($${usd.toFixed(2)})`;
const NAME3 = { read: '읽기', write: '쓰기', delete: '삭제' };
async function watchUsage(env) {
  if (!env.GCP_SA || !env.DISCORD_WEBHOOK) return { skipped: true };
  const u = await usage(env, true), t = u.today, krw = u.krw;
  const st = (await getDoc(env, 'ops', 'alerts')) || {};
  const prev = { date: st.date || '', near: st.near || {}, charged: !!st.charged, reportDay: st.reportDay || '', reportedUsd: +st.reportedUsd || 0, reportedMonth: st.reportedMonth || '' };
  const next = JSON.parse(JSON.stringify(prev));
  if (next.date !== t.date) { next.date = t.date; next.near = {}; next.charged = false; } // 태평양 시간 자정이 지나면 하루 기록 초기화
  if (next.reportedMonth !== u.month.key) { next.reportedMonth = u.month.key; next.reportedUsd = 0; }
  const msgs = [];
  // ① 무료 한도 근접 (항목마다 하루 한 번)
  const near = ['read', 'write', 'delete'].filter((k) => t[k] >= LIMITS[k] * NEAR && t[k] < LIMITS[k] && !next.near[k]); // 이미 넘었으면 아래 요금 알림이 대신한다
  if (near.length) {
    near.forEach((k) => (next.near[k] = true));
    msgs.push({ title: '⚠️ 오늘 무료 사용량이 거의 다 찼어요', color: 0xf2c14e,
      description: near.map((k) => `**${NAME3[k]}** ${t[k].toLocaleString('ko-KR')} / ${LIMITS[k].toLocaleString('ko-KR')} (${Math.round((t[k] / LIMITS[k]) * 100)}%)`).join('\n') + '\n\n한도를 넘으면 넘은 만큼 요금이 붙어요. 한국 시간 오후 4~5시에 0으로 초기화됩니다.' });
  }
  // ② 오늘 처음 요금 발생 (하루 한 번)
  let chargedNow = false;
  if (t.usd > 0 && !next.charged) {
    next.charged = chargedNow = true;
    msgs.push({ title: '💸 오늘 무료 한도를 넘어 요금이 붙기 시작했어요', color: 0xef4444,
      description: `오늘 지금까지 **${money(t.usd, krw)}**\n이번 달 누적 **${money(u.month.usd, krw)}**\n\n` + ['read', 'write', 'delete'].map((k) => `${NAME3[k]} ${t[k].toLocaleString('ko-KR')} / ${LIMITS[k].toLocaleString('ko-KR')}`).join(' · ') });
  }
  // ③ 요금 누적: 이번 달 금액이 지난 알림 때보다 늘었으면 하루 한 번(한국 시간 오전 9시 이후)
  const kst = new Date(Date.now() + 9 * 3600e3), kstDay = kst.toISOString().slice(0, 10);
  if (!chargedNow && kst.getUTCHours() >= REPORT_HOUR && next.reportDay !== kstDay && u.month.usd > next.reportedUsd + 0.00005) {
    const y = u.days[u.days.length - 2];
    next.reportDay = kstDay; next.reportedUsd = u.month.usd;
    msgs.push({ title: '🧾 Firebase 요금이 늘었어요', color: 0x9b8cff,
      description: `이번 달 누적 **${money(u.month.usd, krw)}**\n어제(${y.date.slice(5).replace('-', '/')}) ${money(y.usd, krw)} · 오늘 지금까지 ${money(t.usd, krw)}`,
      footer: { text: '사용량으로 계산한 예상 금액이라 실제 청구서와 조금 다를 수 있어요' } });
  }
  // ④ 자동 쉬기: 읽기·쓰기·삭제 중 하나라도 오늘 무료 한도의 95%를 넘으면 meta/pause 를 켠다(그날 한 번).
  //    사이트는 태평양 날짜(day)가 오늘일 때만 쉬므로 다음 날(한국 오후 4~5시)엔 저절로 풀린다. 관리자가 오늘 다시 열었으면(resumeDay) 그날은 다시 켜지 않는다.
  const over = ['read', 'write', 'delete'].filter((k) => t[k] >= LIMITS[k] * PAUSE_AT);
  if (over.length) {
    const pz = (await getDoc(env, 'meta', 'pause')) || {};
    if (!(pz.on && pz.day === t.date) && pz.resumeDay !== t.date) {
      const reason = over.map((k) => `${NAME3[k]} ${t[k].toLocaleString('ko-KR')} / ${LIMITS[k].toLocaleString('ko-KR')} (${Math.round((t[k] / LIMITS[k]) * 100)}%)`).join(' · ');
      await commit(env, [{ update: { name: docName(env, 'meta', 'pause'), fields: enc({ on: true, day: t.date, at: Date.now(), by: 'auto', reason }).mapValue.fields } }]);
      msgs.push({ title: '⏸️ 오늘 무료 사용량이 95%를 넘어 사이트를 잠시 쉬게 했어요', color: 0x5b8cff,
        description: `${reason}\n\n데이터는 그대로예요. 한국 시간 오후 4~5시(구글 한도 초기화)에 자동으로 다시 열려요.\n바로 열려면 사이트 화면의 **관리자: 지금 다시 열기**를 눌러 주세요(그날은 다시 쉬지 않아요).` });
    }
  }
  if (msgs.length) await discord(env, { embeds: msgs.map((e) => ({ url: env.SITE_URL || undefined, timestamp: new Date().toISOString(), ...e })) });
  if (JSON.stringify(next) !== JSON.stringify(prev)) await commit(env, [{ update: { name: docName(env, 'ops', 'alerts'), fields: enc(next).mapValue.fields } }]);
  return { sent: msgs.length };
}

// ---------- 주간 결산 ----------
// 지난 7일 경기만 골라 읽어(at 범위 질의) 가볍게 계산한다. 보낸 기록은 ops/reports 문서에 둔다(같은 주를 두 번 보내지 않게).
const WEEKLY_DAY = 5, WEEKLY_HOUR = 20; // 금요일 20시(한국 시간)
const GACHA_RANK = ['transcendent', 'mythic', 'ultimate', 'legendary', 'epic', 'common'];
const GACHA_NAME = { transcendent: '초월', mythic: '신화', ultimate: '궁극', legendary: '전설', epic: '에픽', common: '일반' };
async function reports(env) {
  if (!env.DISCORD_WEBHOOK) return { skipped: true };
  const kst = new Date(Date.now() + 9 * 3600e3), day = kst.toISOString().slice(0, 10);
  if (kst.getUTCDay() !== WEEKLY_DAY || kst.getUTCHours() < WEEKLY_HOUR) return { skipped: 'not time' }; // 시간이 아닐 때는 아무것도 읽지 않는다
  const st = (await getDoc(env, 'ops', 'reports')) || {};
  if (st.week === day) return { skipped: 'sent' };
  const out = await weeklyReport(env);
  await commit(env, [{ update: { name: docName(env, 'ops', 'reports'), fields: enc({ week: day }).mapValue.fields }, updateMask: { fieldPaths: ['week'] } }]);
  return out;
}
// ---------- 시장 거래장 마감 정리(2026-12-09) ----------
// 마감으로 끝난 경매(입찰 있음)는 지금까지 누군가 시장 화면을 열어야 채팅 알림·낙찰/팔림 알림이 갔다(밤에 끝나면 아침까지 조용함).
// 30분 예약 실행마다: 마감 시각이 최근 6시간 안에 지난 경매만 질의(end 단일 필드 색인, 없으면 읽기 1건) →
//   입찰이 있고 · 즉시 구매(bought)가 아니고 · 알림 표시(ann)가 없고 · 이름(nm, 2026-12-09부터 올린 경매에 저장)이 있는 것만
//   ann:true 를 '읽은 뒤 아무도 안 고쳤을 때만'(updateTime 전제) 저장 → 성공한 것만 채팅 🏷️ 알림 + mknt/{산 사람} 'won' · mknt/{판 사람} 'sold'.
//   사이트가 같은 순간 정리해도(시장 화면의 settle) 둘 중 하나만 성공하므로 알림은 한 번. 돈·물건은 지금처럼 각자 시장 화면을 열 때(돈은 계산으로 이미 잡혀 있음)
const MK_WIN = 6 * 3600e3; // 끝난 지 6시간 안의 물건만 본다(2026-12-10 3일 → 6시간: 30분마다 이미 알린 물건까지 다시 읽던 낭비를 없앰. 더 지난 건 사이트가 열릴 때 정리)
const mkMoney = (v) => `${String(Math.floor(+v || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} G`;
async function mkEnded(env, from, to) {
  const r = await fetch(`${docBase(env)}:runQuery?key=${API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: {
    from: [{ collectionId: 'mlist' }],
    where: { compositeFilter: { op: 'AND', filters: [
      { fieldFilter: { field: { fieldPath: 'end' }, op: 'GREATER_THAN', value: { integerValue: String(Math.floor(from)) } } },
      { fieldFilter: { field: { fieldPath: 'end' }, op: 'LESS_THAN_OR_EQUAL', value: { integerValue: String(Math.floor(to)) } } },
    ] } }, limit: 200,
  } }) });
  if (!r.ok) throw new Error(`Firestore 질의 실패 (${r.status}) ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).filter((x) => x.document).map((x) => ({ ...decFields(x.document.fields), id: x.document.name.split('/').pop(), _ut: x.document.updateTime }));
}
// 문서를 읽은 그대로일 때만 쓴다(없던 문서면 '없을 때만'). 실패하면 false(누가 먼저 고침)
// mask: 고칠 필드 이름 목록(주면 그 필드만, 안 주면 문서 전체를 data로)
async function commitIf(env, col, id, data, ut, mask) {
  const r = await fetch(`${ROOT}:commit?key=${API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [
    { update: { name: docName(env, col, id), fields: enc(data).mapValue.fields }, ...(mask ? { updateMask: { fieldPaths: mask } } : {}), currentDocument: ut ? { updateTime: ut } : { exists: false } },
  ] }) });
  if (r.ok) return true;
  const txt = await r.text();
  if (r.status === 409 || r.status === 412 || /FAILED_PRECONDITION|ABORTED|ALREADY_EXISTS/.test(txt)) return false; // 누가 먼저 고침(전제 조건 실패)
  throw new Error(`Firestore 저장 실패 (${r.status}) ${txt.slice(0, 200)}`);
}
async function getDocUt(env, col, id) {
  const r = await fetch(`${docBase(env)}/${col}/${encodeURIComponent(id)}?key=${API_KEY}`);
  if (r.status === 404) return { d: null, ut: '' };
  if (!r.ok) throw new Error(`Firestore 읽기 실패 (${r.status})`);
  const j = await r.json();
  return { d: decFields(j.fields), ut: j.updateTime };
}
// 사이트 js/mknote.js ntPush 와 같은 모양(최근 30개). 동시에 쓰면 다시 읽어 3번까지
async function mkNote(env, pid, k, t, h) {
  if (!pid) return false;
  for (let i = 0; i < 3; i++) {
    const { d, ut } = await getDocUt(env, 'mknt', pid);
    const n = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), k, t: String(t).slice(0, 120), at: Date.now(), h };
    if (await commitIf(env, 'mknt', pid, { pid, deleted: false, n: [n, ...((d && Array.isArray(d.n)) ? d.n : [])].slice(0, 30) }, ut)) return true;
  }
  return false;
}
async function mkSettle(env, now = Date.now()) {
  const ended = await mkEnded(env, now - MK_WIN, now);
  const due = ended.filter((l) => !l.deleted && !l.fin && !l.ann && !l.bought && l.st !== 'cancel' && l.bid && l.bid.p && +l.bid.v > 0 && l.by && l.nm);
  if (!due.length) return { checked: ended.length, done: 0 };
  const st = (await getDoc(env, 'meta', 'settings')) || {};
  if (!st.market?.open) return { checked: ended.length, done: 0, skipped: 'market closed' };
  const ps = (await listDocs(env, 'players', { fields: ['name', 'deleted'] })).docs;
  const nm = (id) => ps.find((p) => p.id === id)?.name || '?';
  let done = 0, lastAt = 0;
  for (const l of due) {
    if (!(await commitIf(env, 'mlist', l.id, { ann: true }, l._ut, ['ann']))) continue; // 사이트가 먼저 정리함(ann 만 고침)
    done++;
    const v = +l.bid.v, buyer = l.bid.p;
    const at = Math.max(now, lastAt + 1); lastAt = at;
    await commit(env, [{ update: { name: docName(env, 'chat', at.toString(36) + Math.random().toString(36).slice(2, 6)), fields: enc({ at, cid: 'worker', nick: '거래장', k: 'sys', t: `🏷️ 거래장 · ${nm(l.by)}님의 '${l.nm}' → ${nm(buyer)}님이 ${mkMoney(v)}에 낙찰했어요`.slice(0, 200) }).mapValue.fields }, currentDocument: { exists: false } }]);
    await mkNote(env, buyer, 'won', `'${l.nm}' 낙찰! ${mkMoney(v)} · 시장 화면을 열면 보관함에 들어와요`, '#/mauc');
    await mkNote(env, l.by, 'sold', `'${l.nm}'이(가) ${nm(buyer)}님에게 ${mkMoney(v)}에 낙찰됐어요`, '#/mauc');
  }
  return { checked: ended.length, done };
}
// ---------- 시장 시간 작업(2026-12-10): 아무도 접속하지 않아도 주가가 움직이고 정기예금 만기가 들어온다 ----------
// 사이트 js/market.js 와 같은 규칙(값을 바꾸면 양쪽 다). 사이트가 이번 정각을 이미 처리했으면 아무것도 안 함(읽기 1번)
const MKS = { BASE: 1000, LIM: 0.1, HIST: 168, G_WIN: 0.04, G_LOSS: 0.05, DIV_R: 0.0015, DL: 300, SHOCK_P: 1 / 1440, SHOCK: [0.12, 0.15], LOG_MAX: 100 };
const H_MS = 3600e3, D_MS = 864e5;
const r2 = (v) => Math.round(v * 100) / 100;
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
function stepPrice(p, bias = 0, base = MKS.BASE, R = Math.random, N = gauss) { // 사이트 stepPrice 와 같음
  let r = -0.02 * Math.log(p / base) + 0.009 * N() - 0.0003 + bias;
  if (R() < 0.02) r += R() < 0.5 ? -(0.05 + R() * 0.05) : 0.03 + R() * 0.03;
  r = Math.max(-MKS.LIM, Math.min(MKS.LIM, r));
  return Math.max(10, Math.min(Math.floor(p * (1 + MKS.LIM)), Math.max(Math.ceil(p * (1 - MKS.LIM)), Math.round(p * (1 + r)))));
}
async function sysChatW(env, items) { // items: [문구] → 채팅 시스템 글(사이트 sysChat 과 같은 모양)
  let lastAt = 0;
  for (const t of items) { const at = Math.max(Date.now(), lastAt + 1); lastAt = at;
    await commit(env, [{ update: { name: docName(env, 'chat', at.toString(36) + Math.random().toString(36).slice(2, 6)), fields: enc({ at, cid: 'worker', nick: '시장', k: 'sys', t: String(t).slice(0, 200) }).mapValue.fields } }]); }
}
// 주가 한 시간씩: mkt/stock.fair(사이트가 정각마다 적어 둔 기준값)에 있는 종목만 움직인다(fair 에 없는 = 지운 선수 → 그 값에서 멈춤)
// 경기 결과(이긴 판 +4% · 진 판 −5% · 배당)는 마지막 갱신 6시간 전부터 끝난 경기만 본다(그보다 늦게 적힌 경기는 사이트가 나중에 반영 — ap 에 없으므로)
async function mkStockTick(env, now = Date.now(), rnd = {}) {
  const H = Math.floor(now / H_MS);
  const { d: r, ut } = await getDocUt(env, 'mkt', 'stock');
  if (!r || +r.h >= H || !r.fair || !Object.keys(r.fair).length) return { skip: !r ? 'no stock' : +r.h >= H ? 'fresh' : 'no fair' };
  const st = (await getDoc(env, 'meta', 'settings')) || {};
  const openAt = +st.market?.openAt || 0;
  if (!st.market?.open || !openAt) return { skip: 'market closed' };
  const R = rnd.R || Math.random, N = rnd.N || gauss;
  const steps = Math.min(MKS.HIST, Math.max(0, H - +r.h)), cut = now - 7 * D_MS;
  const ap0 = r.ap || {}, ap = {}, bias = {}, wins = {};
  for (const [k, v] of Object.entries(ap0)) if (+v * H_MS >= cut) ap[k] = +v;
  const ms = await docsSince(env, 'matches', Math.max(openAt, cut, (+r.at || now) - 6 * H_MS), ['at', 'winner', 'blue', 'red', 'deleted']);
  for (const m of ms) {
    if (m.deleted || !m.winner || ap0[m.id] || +m.at < openAt || +m.at < cut || +m.at > now) continue;
    ap[m.id] = H;
    for (const side of ['blue', 'red']) for (const id of m[side] || []) { const win = m.winner === side; bias[id] = (bias[id] || 0) + (win ? MKS.G_WIN : -MKS.G_LOSS); if (win) wins[id] = (wins[id] || 0) + 1; }
  }
  const P = { ...(r.px || {}) }, dps = { ...(r.dps || {}) }, dl = { ...(r.dl || {}) }, fair = r.fair, add = {}, rs = [], sx = [];
  const live = (id) => fair[id] !== undefined && P[id];
  for (const [id, n] of Object.entries(wins)) if (live(id)) dps[id] = r2((+dps[id] || 0) + n * +P[id] * MKS.DIV_R);
  for (let i = 0; i < steps; i++) for (const id of Object.keys(P)) {
    if (!live(id)) continue;
    const p0 = +P[id], hh = H - (steps - 1 - i);
    if (R() < MKS.SHOCK_P) { const x = (R() < 0.5 ? 1 : -1) * (MKS.SHOCK[0] + R() * (MKS.SHOCK[1] - MKS.SHOCK[0])); P[id] = Math.max(10, Math.round(p0 * (1 + x))); sx.push({ id, h: hh, r: Math.round((P[id] / p0 - 1) * 10000) / 10000, a: p0, b: P[id] }); }
    else P[id] = stepPrice(p0, i === steps - 1 ? bias[id] || 0 : 0, +fair[id] || MKS.BASE, R, N);
    if (P[id] < MKS.DL) { dl[id] = { n: (+dl[id]?.n || 0) + 1, h: hh, p: P[id], dps: +dps[id] || 0 }; P[id] = MKS.BASE; add[id] = []; if (!rs.includes(id)) rs.push(id); }
    (add[id] ||= []).push(P[id]);
  }
  const { hist, vol, tr, ...rest } = r;
  const low = Object.fromEntries(rs.map((id) => [id, dl[id].p]));
  const doc = { ...rest, h: H, px: P, dps, dl, ap, sx: [...sx.map(({ id, h, r: x }) => ({ id, h, r: x })), ...(r.sx || [])].slice(0, 10), fair, at: now, wk: H }; // wk = Worker가 움직인 시각(정각 번호)
  if (!(await commitIf(env, 'mkt', 'stock', doc, ut))) return { skip: 'site first' }; // 그사이 사이트가 먼저 처리함
  // 차트 기록(mkh/stock): 사이트 histPush 와 같음. 실패해도 가격은 그대로
  try {
    for (let i = 0; i < 3; i++) {
      const { d: hd, ut: hut } = await getDocUt(env, 'mkh', 'stock');
      const b = hd || { h: H - 1, hist: {}, vol: {}, tr: [] };
      if (+b.h >= H) break;
      const hs = {}; for (const [k, a] of Object.entries(b.hist || {})) hs[k] = [...a];
      for (const id of rs) hs[id] = [];
      for (const [id, a] of Object.entries(add)) hs[id] = [...(hs[id] || []), ...a].slice(-MKS.HIST);
      if (await commitIf(env, 'mkh', 'stock', hd ? { h: H, hist: hs } : { ...b, h: H, hist: hs }, hut, hd ? ['h', 'hist'] : undefined)) break;
    }
  } catch (e) { console.error('[market] 차트 기록', e); }
  if (sx.length || rs.length) {
    const ps = (await listDocs(env, 'players', { fields: ['name'] })).docs, coin = (id) => `${ps.find((p) => p.id === id)?.name || '?'}코인`;
    await sysChatW(env, [...sx.map((x) => `${x.r > 0 ? '🚀 급등' : '💥 급락'} · ${coin(x.id)} ${x.r > 0 ? '+' : ''}${(x.r * 100).toFixed(1)}% (${x.a.toLocaleString('en-US')} → ${x.b.toLocaleString('en-US')} G)`),
      ...rs.map((id) => `📉 상장폐지 · ${coin(id)}이(가) ${mkMoney(low[id])}까지 떨어져 상장폐지됐어요. 가진 주식은 사라지고 ${mkMoney(MKS.BASE)}로 새로 시작해요`)]);
  }
  return { steps, games: Object.keys(ap).length - Object.keys(ap0).filter((k) => ap[k]).length, sx: sx.length, rs: rs.length };
}
// 문서 목록 + 각 문서의 updateTime(조건부 저장용)
async function listUt(env, col, fields) {
  const out = []; let token = '', calls = 0;
  const mask = fields.map((f) => '&mask.fieldPaths=' + encodeURIComponent(f)).join('');
  do {
    const r = await fetch(`${docBase(env)}/${col}?pageSize=300&key=${API_KEY}${mask}${token ? '&pageToken=' + encodeURIComponent(token) : ''}`); calls++;
    if (!r.ok) throw new Error(`Firestore 목록 읽기 실패 (${r.status})`);
    const j = await r.json();
    for (const d of j.documents || []) out.push({ ...decFields(d.fields), id: d.name.split('/').pop(), _ut: d.updateTime });
    token = j.nextPageToken || '';
  } while (token && calls < 5);
  return out;
}
// 하루 한 번(한국 시간 0시 첫 실행): 만기된 정기예금을 지갑에 넣고(알림), 쌓인 배당을 지갑에 넣는다. 사이트 fdOut·divClaim 과 같은 계산.
// 이미 받은 것은 지갑에서 빠져 있으므로 두 번 받지 않음. 그사이 사이트가 지갑을 고쳤으면(updateTime 다름) 그 사람은 건너뜀(시장 화면을 열면 사이트가 처리)
async function mkPayout(env, now = Date.now()) {
  const st = (await getDoc(env, 'meta', 'settings')) || {};
  if (!st.market?.open || !+st.market?.openAt) return { skip: 'market closed' };
  const sd = (await getDoc(env, 'mkt', 'stock')) || {};
  const ws = await listUt(env, 'wallet', ['pid', 'adj', 'fd', 'stk', 'log', 'deleted']);
  let paid = 0;
  for (const w of ws) {
    if (w.deleted) continue;
    const pid = w.pid || w.id, fd = { ...(w.fd || {}) }, stk = { ...(w.stk || {}) }, notes = [];
    let adj = +w.adj || 0, log = Array.isArray(w.log) ? w.log : [];
    const push = (e) => { log = [{ at: now, ...e }, ...log].slice(0, MKS.LOG_MAX); };
    for (const [id, x] of Object.entries(w.fd || {})) {
      if (!(+x?.a > 0) || now < +x.at + +x.days * D_MS) continue;
      const v = r2(+x.a * (1 + +x.r)); delete fd[id]; adj = r2(adj + v); push({ k: 'fdout', v, n: `${x.days}일` }); notes.push([x.days, v]);
    }
    let dv = 0;
    for (const [id, x] of Object.entries(w.stk || {})) {
      if (!(+x?.q > 0) || (+x.e || 0) !== (+sd.dl?.[id]?.n || 0)) continue; // 상장폐지된 회차는 사이트가 정리(dlClaim)
      const cur = +sd.dps?.[id] || 0, g = r2(Math.max(0, +x.q * (cur - (+x.d || 0))));
      if (g > 0) { dv = r2(dv + g); stk[id] = { ...x, d: cur }; }
    }
    if (dv >= 0.01) { adj = r2(adj + dv); push({ k: 'div', v: dv }); }
    if (!notes.length && dv < 0.01) continue;
    if (!(await commitIf(env, 'wallet', w.id, { adj, fd, stk, log }, w._ut, ['adj', 'fd', 'stk', 'log']))) continue;
    paid++;
    for (const [days, v] of notes) await mkNote(env, pid, 'fd', `정기예금 만기 · ${days}일 예금 ${mkMoney(v)}가 지갑에 들어왔어요`, '#/mbank');
  }
  return { wallets: ws.length, paid };
}
const kstHM = (t) => { const d = new Date(t + 9 * H_MS); return [d.getUTCHours(), d.getUTCMinutes()]; };
// at >= from 인 문서만 필요한 필드로 읽는다(단일 필드 색인으로 되는 질의)
async function docsSince(env, col, from, fields) {
  const r = await fetch(`${docBase(env)}:runQuery?key=${API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: {
    from: [{ collectionId: col }], select: { fields: fields.map((f) => ({ fieldPath: f })) },
    where: { fieldFilter: { field: { fieldPath: 'at' }, op: 'GREATER_THAN_OR_EQUAL', value: { integerValue: String(Math.floor(from)) } } }, limit: 500,
  } }) });
  if (!r.ok) throw new Error(`Firestore 질의 실패 (${r.status}) ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).filter((x) => x.document).map((x) => ({ ...decFields(x.document.fields), id: x.document.name.split('/').pop() }));
}
async function weeklyReport(env) {
  const now = Date.now(), from = now - 7 * 86400e3;
  const [{ docs: players }, raw] = await Promise.all([listDocs(env, 'players', { fields: ['name', 'deleted'] }), docsSince(env, 'matches', from, ['at', 'winner', 'blue', 'red', 'deleted', 'champs'])]);
  const NM = Object.fromEntries(players.filter((p) => !p.deleted).map((p) => [p.id, p.name || '?']));
  const ms = raw.filter((m) => !m.deleted && m.winner && Array.isArray(m.blue) && Array.isArray(m.red) && m.at <= now);
  const md = (t) => { const d = new Date(t + 9 * 3600e3); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
  const fields = [];
  if (ms.length) {
    const bw = ms.filter((m) => m.winner === 'blue').length, days = new Set(ms.map((m) => new Date(m.at + 3 * 3600e3).toISOString().slice(0, 10))).size;
    fields.push({ name: '🎮 이번 주 내전', value: `**${ms.length}경기** · 내전 ${days}일\n🔵 블루 ${bw}승 / 🔴 레드 ${ms.length - bw}승`, inline: true });
    const per = {}; for (const m of ms) for (const side of ['blue', 'red']) m[side].forEach((id) => { if (!NM[id]) return; const o = (per[id] ||= { g: 0, w: 0 }); o.g++; if (m.winner === side) o.w++; });
    const mw = Object.entries(per).sort((a, b) => b[1].w - a[1].w || a[1].g - b[1].g)[0];
    if (mw?.[1].w) fields.push({ name: '🏅 주간 최다승', value: `**${NM[mw[0]]}** ${mw[1].w}승 ${mw[1].g - mw[1].w}패`, inline: true });
    const duo = {}; for (const m of ms) for (const side of ['blue', 'red']) { const ids = m[side].filter((id) => NM[id]); for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const key = [ids[i], ids[j]].sort().join('|'), o = (duo[key] ||= { g: 0, w: 0 }); o.g++; if (m.winner === side) o.w++; } }
    const bd = Object.entries(duo).filter(([, o]) => o.g >= 2).sort((a, b) => b[1].w / b[1].g - a[1].w / a[1].g || b[1].w - a[1].w)[0];
    if (bd) { const [a, b] = bd[0].split('|'); fields.push({ name: '🤝 베스트 듀오', value: `**${NM[a]} & ${NM[b]}**\n함께 ${bd[1].g}판 ${bd[1].w}승 (${Math.round((bd[1].w / bd[1].g) * 100)}%)`, inline: true }); }
    const ch = {}; for (const m of ms) for (const side of ['blue', 'red']) (m.champs?.[side] || []).forEach((c) => { if (c) ch[c] = (ch[c] || 0) + 1; });
    const tc = Object.entries(ch).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (tc.length) fields.push({ name: '⚔️ 많이 쓴 챔피언', value: tc.map(([c, n], i) => `${i + 1}. ${c} (${n}회)`).join('\n'), inline: true });
  }
  // 가챠: 이번 주에 뽑은 가장 높은 등급 스킨
  try {
    const { docs } = await listDocs(env, 'gacha', { fields: ['log'] });
    let best = null;
    for (const d of docs) for (const l of d.log || []) {
      if (l.k !== 'skin' || !GACHA_NAME[l.t] || +l.at < from) continue;
      const r = GACHA_RANK.indexOf(l.t);
      if (!best || r < best.r || (r === best.r && +l.at > best.at)) best = { r, at: +l.at, t: l.t, n: l.n, pid: d.id };
    }
    if (best) fields.push({ name: '🎰 이번 주 최고 뽑기', value: `**${NM[best.pid] || '누군가'}** · [${GACHA_NAME[best.t]}] ${best.n}`, inline: true });
  } catch (e) { console.warn('[weekly gacha]', e); }
  await discord(env, { embeds: [{
    title: `📅 주간 내전 결산 (${md(from)} ~ ${md(now)})`, url: env.SITE_URL ? env.SITE_URL + '#/matches' : undefined, color: 0xd9a441,
    description: ms.length ? '' : '이번 주에는 내전이 없었어요. 다음 주에 만나요!', fields, timestamp: new Date(now).toISOString(),
  }] });
  return { ok: true, games: ms.length, fields: fields.length };
}

// ---------- 라이엇 솔랭 자동 갱신 ----------
const TIER_KO = { IRON: '아이언', BRONZE: '브론즈', SILVER: '실버', GOLD: '골드', PLATINUM: '플래티넘', EMERALD: '에메랄드', DIAMOND: '다이아몬드', MASTER: '마스터', GRANDMASTER: '그랜드마스터', CHALLENGER: '챌린저' };
const DIV = { I: 1, II: 2, III: 3, IV: 4 };
const tierText = (e) => (['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(e.tier) ? `${TIER_KO[e.tier]} · ${e.leaguePoints}LP` : `${TIER_KO[e.tier] || e.tier} ${DIV[e.rank] || e.rank} · ${e.leaguePoints}LP`);
// 사이트(js/stats.js)의 initMmr 과 같은 계산. 솔랭 티어가 바뀌어도 내전 MMR 시작값이 흔들리지 않게, 처음 갱신할 때 지금 값으로 고정한다
const TIER_BASE = { 아이언: 800, 브론즈: 900, 실버: 1000, 골드: 1100, 플래티넘: 1200, 에메랄드: 1300, 다이아몬드: 1400 };
function tierToMmr(t) {
  if (!t) return null;
  const lp = +(t.match(/(\d+)\s*LP/) || [0, 0])[1];
  if (/마스터|챌린저/.test(t)) return Math.round(1500 + lp * 0.1);
  const name = Object.keys(TIER_BASE).find((n) => t.includes(n));
  if (!name) return null;
  const div = +(t.match(/\s([1-4])(\s|$)/) || [0, 4])[1];
  return Math.round(TIER_BASE[name] + (4 - div) * 25 + lp * 0.25);
}
const initMmr = (p) => +p.mmrInit || tierToMmr(p.soloTier) || Math.round(900 + 40 * (LANES.reduce((s, l) => s + (+p.scores?.[l] || 0), 0) / 5));
const mainRiotId = (p) => String(p.riotId || '').split(',')[0].trim();
const kstDate = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t)).replace(/-/g, '.');
async function riotGet(env, url) {
  const r = await fetch(url, { headers: { 'X-Riot-Token': env.RIOT_KEY } });
  if (!r.ok) { const e = new Error(`라이엇 API ${r.status}`); e.status = r.status; throw e; }
  return r.json();
}
async function riotUpdate(env, manual) {
  if (!env.RIOT_KEY) throw new Error('RIOT_KEY 가 설정되지 않았어요');
  let budget = 45; // 무료 플랜은 한 번 실행에 외부 요청 50회까지. 여유를 두고 45회
  const { docs, calls } = await listDocs(env, 'players'); budget -= calls;
  const now = Date.now(), FRESH = 20 * 3600e3;
  const todo = docs.filter((p) => !p.deleted && mainRiotId(p).includes('#'))
    .filter((p) => !(p.riot?.at && now - p.riot.at < FRESH) && (manual || !(p.riot?.errAt && now - p.riot.errAt < FRESH)))
    .sort((a, b) => (a.riot?.at || 0) - (b.riot?.at || 0));
  const writes = [], out = { updated: [], failed: [], left: 0, total: docs.filter((p) => !p.deleted && mainRiotId(p).includes('#')).length };
  for (let i = 0; i < todo.length; i++) {
    const p = todo[i], rid = mainRiotId(p), cached = p.riot?.puuid && p.riot.id === rid;
    if (budget - 1 < (cached ? 1 : 2)) { out.left = todo.length - i; break; } // 마지막 1회는 저장용으로 남긴다
    try {
      let puuid = cached ? p.riot.puuid : null;
      if (!puuid) {
        const at = rid.lastIndexOf('#');
        budget--; puuid = (await riotGet(env, `https://asia.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(rid.slice(0, at).trim())}/${encodeURIComponent(rid.slice(at + 1).trim())}`)).puuid;
      }
      budget--;
      const solo = (await riotGet(env, `https://kr.api.riotgames.com/lol/league/v4/entries/by-puuid/${puuid}`)).find((e) => e.queueType === 'RANKED_SOLO_5x5');
      const f = { riot: { id: rid, puuid, at: now, ...(solo ? { tier: solo.tier, rank: solo.rank, lp: solo.leaguePoints, w: solo.wins, l: solo.losses } : { unranked: true }) } };
      if (solo) {
        const t = tierText(solo);
        if (t !== p.soloTier) { f.soloTier = t; if (!+p.mmrInit) f.mmrInit = initMmr(p); }
        const g = solo.wins + solo.losses;
        f['solo.record'] = `${solo.wins}승 ${solo.losses}패${g ? ` (${Math.round((solo.wins / g) * 100)}%)` : ''}`;
        f['solo.asOf'] = kstDate(now);
      }
      writes.push(patchWrite(env, 'players', p.id, f));
      out.updated.push(`${p.name} ${solo ? tierText(solo) : '언랭'}`);
    } catch (e) {
      if (e.status === 401 || e.status === 403) { if (writes.length) await commit(env, writes); throw new Error('라이엇 API 키가 만료됐거나 잘못됐어요 (개발 키는 24시간마다 다시 받아야 해요)'); }
      if (e.status === 429) { out.left = todo.length - i; break; } // 호출 한도: 다음 실행에서 이어서
      const msg = e.status === 404 ? '라이엇 ID를 찾을 수 없음' : String(e.message || e);
      writes.push(patchWrite(env, 'players', p.id, { riot: { ...(p.riot || {}), err: msg, errAt: now } }));
      out.failed.push(`${p.name} (${rid}): ${msg}`);
    }
  }
  if (writes.length) await commit(env, writes);
  return out;
}

// ---------- 진행 중인 게임 불러오기(오늘의 내전 '밴픽 시작'(진행 중인 게임에서 챔피언·밴 불러오기)) ----------
// 사이트가 라인업 10명의 롤 닉네임(쉼표로 적은 부계정·리플레이로 배운 닉네임 포함)과 저장된 puuid 를 보낸다.
// 한 명씩 라이엇 관전 API(진행 중인 게임)를 확인하다가, 보낸 계정이 6명 이상 들어 있는 게임을 찾으면 그 게임의 참가자·챔피언·밴을 돌려준다.
// (한 명이 솔랭 같은 다른 게임 중이면 건너뛰고 계속 찾는다.) 선수와 자리 맞추기·진영 판단·저장은 사이트(js/live.js)가 한다.
// 밴픽 단계는 라이엇 API에 없어서, 로딩 화면이 뜬 뒤(게임 시작)부터 찾을 수 있다.
// quick: 기다리는 동안 30초마다 다시 확인할 때는 주계정 몇 명(start 부터 돌아가며)만 본다(라이엇 호출 한도 절약).
const nid = (s) => String(s || '').replace(/[\u200e\u200f\u2066-\u2069\s]/g, '').toLowerCase();
async function liveGame(env, body) {
  if (!env.RIOT_KEY) throw new Error('RIOT_KEY 가 설정되지 않았어요');
  const list = (Array.isArray(body.players) ? body.players : []).slice(0, 10).map((p) => ({
    pid: String(p?.pid || '').slice(0, 40),
    ids: [...new Set((Array.isArray(p?.ids) ? p.ids : []).map((x) => String(x).trim().slice(0, 60)).filter((x) => x.includes('#')))].slice(0, 4),
    puuid: /^[\w-]{20,100}$/.test(String(p?.puuid || '')) ? p.puuid : '',
  })).filter((p) => p.pid && (p.ids.length || p.puuid));
  if (list.length < 6) throw new Error('라인업 선수들의 롤 닉네임(이름#태그)이 6명 이상 등록돼 있어야 찾을 수 있어요');
  const knownId = new Set(list.flatMap((p) => p.ids.map(nid))), knownPu = new Set(list.map((p) => p.puuid).filter(Boolean));
  const hits = (g) => (g.participants || []).filter((x) => (x.puuid && knownPu.has(x.puuid)) || knownId.has(nid(x.riotId))).length;
  // 확인 순서: 각 선수의 주계정(저장된 puuid 가 있는 사람 먼저) → 부계정
  const mains = list.map((p) => ({ p, id: p.ids[0] || '', puuid: p.puuid })).sort((a, b) => !!b.puuid - !!a.puuid);
  const alts = list.flatMap((p) => p.ids.slice(1).map((id) => ({ p, id, puuid: '' })));
  const quick = Math.max(0, Math.min(4, +body.quick || 0));
  let order = mains.concat(alts);
  if (quick) { const st = Math.max(0, +body.start || 0) % mains.length; order = mains.slice(st).concat(mains.slice(0, st)).slice(0, quick); }
  let budget = quick ? quick * 2 : 40; // 무료 플랜은 한 번 실행에 외부 요청 50회까지
  const skip = new Set(); // 이미 본 '내전이 아닌 게임'에 있던 계정
  const out = { found: false, checked: 0 };
  MEM.pu ||= new Map(); // 롤 닉네임 → puuid (같은 서버 인스턴스 안에서만 기억)
  for (const c of order) {
    if (budget <= 0) { out.partial = true; break; }
    try {
      let puuid = c.puuid || MEM.pu.get(nid(c.id)) || '';
      if (!puuid) {
        if (!c.id) continue;
        const at = c.id.lastIndexOf('#');
        budget--; puuid = (await riotGet(env, `https://asia.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(c.id.slice(0, at).trim())}/${encodeURIComponent(c.id.slice(at + 1).trim())}`)).puuid;
        MEM.pu.set(nid(c.id), puuid);
      }
      if (skip.has(puuid)) continue;
      budget--; out.checked++;
      const g = await riotGet(env, `https://kr.api.riotgames.com/lol/spectator/v5/active-games/by-summoner/${puuid}`);
      if (hits(g) < 6) { (g.participants || []).forEach((x) => x.puuid && skip.add(x.puuid)); continue; }
      return {
        found: true, via: c.p.pid,
        game: { id: g.gameId, type: g.gameType || '', mode: g.gameMode || '', queue: g.gameQueueConfigId ?? null, map: g.mapId ?? null, start: g.gameStartTime || 0, length: g.gameLength || 0 },
        participants: (g.participants || []).map((x) => ({ teamId: x.teamId, championId: x.championId, riotId: x.riotId || '', puuid: x.puuid || '' })),
        bans: (g.bannedChampions || []).map((b) => ({ teamId: b.teamId, championId: b.championId, pickTurn: b.pickTurn })),
      };
    } catch (e) {
      if (e.status === 401 || e.status === 403) throw new Error('라이엇 API 키가 만료됐거나 잘못됐어요');
      if (e.status === 429) { out.limited = true; break; } // 호출 한도: 사이트가 잠시 뒤 다시 확인
      if (e.status === 404) continue; // 게임 중이 아님 · 없는 닉네임
      throw e;
    }
  }
  return out;
}

// ---------- 사이트 오류 보고(/report) ----------
// 사이트(js/hook.js)가 자기 코드에서 난 오류만 보낸다: 오류 문구·파일·줄·화면 이름·사이트 버전·기기 종류(휴대폰/PC·브라우저). 닉네임 같은 개인 정보는 없음.
// 여러 친구에게서 같은 오류가 와도 디스코드에는 하루(한국 날짜) 한 번만 보내고, 나머지는 횟수만 센다(ops/errlog 문서 1개, 읽기 1·쓰기 1).
// 하루에 서로 다른 오류는 20개까지만 알린다(폭주 방지).
const ERR_MAX_DAY = 20;
const djb = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
const PAGE_KO = { home: '홈', me: '내 페이지', rank: '랭킹', matches: '경기 기록', players: '선수 카드', champs: '챔피언', chem: '케미', today: '오늘의 내전', gacha: '가챠', auction: '팀 경매', replay: '리플레이 분석', admin: '관리', talk: '익명 게시판', maker: '제작자' };
async function errorReport(env, body) {
  const t = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  const e = { msg: t(body.msg, 240), file: t(body.file, 40), line: Math.max(0, +body.line || 0) | 0, col: Math.max(0, +body.col || 0) | 0, page: t(body.page, 20), v: t(body.v, 20), dev: t(body.dev, 40), kind: body.kind === 'promise' ? 'promise' : 'error' };
  if (!e.msg || !/^(js\/[\w-]+\.js|index\.html)$/.test(e.file)) return { ok: false, skip: 'invalid' };
  const now = Date.now();
  MEM.rep = (MEM.rep || []).filter((x) => now - x < 60e3);
  if (MEM.rep.length >= 30) return { ok: false, skip: 'busy' }; // 같은 서버 인스턴스에 1분 30건 넘게 오면 버림
  MEM.rep.push(now);
  const day = kstDate(now), sig = djb(`${e.file}:${e.line}:${e.msg.slice(0, 80)}`);
  const doc = (await getDoc(env, 'ops', 'errlog')) || {};
  const log = doc.day === day ? { day, sigs: { ...(doc.sigs || {}) }, sent: +doc.sent || 0 } : { day, sigs: {}, sent: 0 };
  const first = !log.sigs[sig];
  log.sigs[sig] = (+log.sigs[sig] || 0) + 1;
  let notified = false;
  if (first && log.sent < ERR_MAX_DAY) {
    log.sent++;
    await discord(env, { embeds: [{
      title: '🐞 사이트 오류', color: 0xf0506e, description: '```' + e.msg.replace(/`/g, "'") + '```',
      fields: [
        { name: '위치', value: `${e.file}${e.line ? ':' + e.line + (e.col ? ':' + e.col : '') : ''}${e.kind === 'promise' ? ' (비동기)' : ''}`, inline: true },
        { name: '화면', value: e.page ? `${PAGE_KO[e.page] || e.page} (#/${e.page})` : '알 수 없음', inline: true },
        { name: '기기', value: e.dev || '알 수 없음', inline: true },
        { name: '사이트 버전', value: e.v || '알 수 없음', inline: true },
      ],
      footer: { text: `같은 오류는 오늘(${day}) 다시 알리지 않고 횟수만 셉니다 · Worker ${WORKER_VER}` }, timestamp: new Date(now).toISOString(),
    }] }).then(() => (notified = true)).catch((x) => console.warn('[report]', x));
  }
  await commit(env, [{ update: { name: docName(env, 'ops', 'errlog'), fields: enc(log).mapValue.fields } }]);
  return { ok: true, first, notified, count: log.sigs[sig] };
}
