// 2026-12-16 아이템·룬 정보(라이엇 데이터 드래곤, 한국어): 이름·가격·종류(완성 아이템/신발/소모품)와 룬 이름·아이콘.
// 처음 필요할 때 한 번만 받아 기억하고, 다 받으면 화면을 다시 그린다(받기 전에는 아이템 번호 그림만). DB 쓰기 없음
import { S, refresh } from './core.js';

const D = { ver: '', items: null, runes: null, spells: null, busy: false };
function load() {
  if (!S.ver || D.busy || (D.ver === S.ver && D.items)) return;
  D.busy = true; D.ver = S.ver;
  const u = (f) => fetch(`https://ddragon.leagueoflegends.com/cdn/${S.ver}/data/ko_KR/${f}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  Promise.all([u('item'), u('runesReforged'), u('summoner')]).then(([it, ru, sm]) => {
    D.spells = {}; for (const x of Object.values(sm?.data || {})) D.spells[x.key] = { name: x.name, img: x.image?.full || '' }; // 소환사 주문(2026-12-17): 번호(key) → 이름·그림
    D.items = it?.data || {};
    D.runes = {};
    for (const tree of ru || []) {
      D.runes[tree.id] = { name: tree.name, icon: tree.icon, tree: true };
      tree.slots.forEach((sl, i) => sl.runes.forEach((r) => (D.runes[r.id] = { name: r.name, icon: r.icon, key: i === 0, tree: tree.id })));
    }
    D.busy = false; refresh();
  });
}
// 아이템 하나: { name, gold, kind: 'core' 완성 · 'boots' 신발 · 'minor' 그 밖(부품·소모품·장신구) }
export function item(id) {
  load();
  const x = D.items?.[id];
  if (!x) return id ? { id: +id, name: `아이템 ${id}`, gold: 0, kind: D.items ? 'minor' : 'unk' } : null;
  const tags = x.tags || [], g = x.gold?.total || 0;
  const kind = tags.includes('Boots') && (x.depth || 1) >= 2 ? 'boots' : tags.includes('Consumable') || tags.includes('Trinket') || tags.includes('Jungle') && g < 1000 ? 'minor' : !(x.into || []).length && g >= 2000 ? 'core' : 'minor';
  return { id: +id, name: x.name, gold: g, kind };
}
export const itemsReady = () => (load(), !!D.items);
export const itemImg = (id, cls = 'it') => (id && S.ver ? `<img class="${cls}" src="https://ddragon.leagueoflegends.com/cdn/${S.ver}/img/item/${id}.png" alt="" title="${(item(id)?.name || '').replace(/"/g, '&quot;')}" loading="lazy" onerror="this.style.visibility='hidden'">` : `<span class="${cls}"></span>`);
export function rune(id) { load(); return D.runes?.[id] || (id ? { name: `룬 ${id}`, icon: '' } : null); }
export const runeImg = (id, cls = 'ru') => { const r = rune(id); return r?.icon ? `<img class="${cls}" src="https://ddragon.leagueoflegends.com/cdn/img/${r.icon}" alt="" title="${r.name.replace(/"/g, '&quot;')}" loading="lazy" onerror="this.style.visibility='hidden'">` : `<span class="${cls}"></span>`; };
// 소환사 주문(2026-12-17, LOL.PS 추천 스펠 표시용): 번호 → { name, img }
export function spell(id) { load(); return D.spells?.[id] || (id ? { name: `주문 ${id}`, img: '' } : null); }
export const spellImg = (id, cls = 'sp') => { const x = spell(id); return x?.img && S.ver ? `<img class="${cls}" src="https://ddragon.leagueoflegends.com/cdn/${S.ver}/img/spell/${x.img}" alt="" title="${x.name.replace(/"/g, '&quot;')}" loading="lazy" onerror="this.style.visibility='hidden'">` : `<span class="${cls}"></span>`; };
