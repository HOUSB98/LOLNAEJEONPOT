// 코인 접속 창: 출석 바로가기 창(2026-12-10 코인 개편 — 시장 안내 창·1,000 G 지급 공지는 없앰)
// app.js 가 필요할 때만 불러온다(이 파일이 market.js 를 함께 불러옴)
import { S } from './core.js';
import { MK, backOf, dayNo, live } from './market.js';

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
