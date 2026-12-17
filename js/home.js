// 홈 가운데 '소환의 제단' 구(2026-12-14 개편, 예전 '스킨 구'): 챔피언 스킨 일러스트 한 장이 유리 구슬 안을 꽉 채우고 천천히 돈다.
// 그림 파일·3D 라이브러리 없이 CSS·SVG + 한 개의 requestAnimationFrame 루프로 움직인다.
//   · 유리 구슬: 금속 금테(보석 4개) · 왼쪽 위 반사광 · 아래쪽 맺힌 빛 · 가장자리 굴절(지구본 선은 없앰)
//   · 룬 고리 3겹(눈금·끊긴 호·보석 고리)이 서로 반대로 돌고, 비스듬한 궤도 고리가 구 뒤→앞으로 감싼다(빛 한 점이 궤도를 돎)
//   · 구 아래 마법진 받침(납작한 원판, 동심원이 돎)과 위로 솟는 옅은 빛 기둥
//   · 돌기: 챔피언을 가운데 둔 채 회전각에 따라 그림이 좌우로 조금 흔들림(배경 위치)
//   · 끌면 돌고(놓으면 관성), PC 마우스를 따라 살짝 기울고(궤도 고리·배경·큰 제목이 층마다 다르게 따라 움직임 = 깊이), 누르면 다음 스킨으로
//   · 9초마다 다음 스킨으로(그림을 다 받은 뒤 두 장을 엇갈려 바꿔 깜빡임 없음) → 페이지 배경·이름표·오른쪽 챔피언 패널도 같이
//   · 주변 금빛 불씨(캔버스 하나, 26개)도 같은 루프에서 움직인다
// 가볍게: 탭이 가려지거나 창이 비활성(body.idle)이거나 구가 화면 밖(아래 카드까지 내림)이면 멈춤 · 가벼운 모드는 30fps에 불씨·기울기 없음 · '움직임 줄이기'는 멈춘 구(누르면 바뀜)
// 화면을 떠나면(요소가 문서에서 빠지면) 루프가 스스로 끝난다. DB 읽기·쓰기 없음
const TAU = Math.PI * 2, SPIN = TAU / 70; // 한 바퀴 70초
const O = { root: null, raf: 0, items: [], rotY: 0.4, rotX: -0.2, vel: SPIN, tx: 0, ty: 0, tiltX: 0, tiltY: 0, R: 100,
  drag: null, feat: -1, featT: 0, flip: 0, last: 0, parts: [], cv: null, ctx: null, dpr: 1, onPick: null, kick: 0, frame: 0, faces: [], orbits: [], hero: null, vis: true, io: null, px: 9, py: 9 };
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const lite = () => document.body.classList.contains('lite');
const paused = () => document.hidden || document.body.classList.contains('idle') || !O.vis;

// 구 마크업(문자열이 같으면 홈을 다시 그려도 이 구역은 그대로 남아 움직임이 끊기지 않는다)
// 룬 고리(SVG, 구 지름 = 200 단위): 금빛 눈금 · 끊긴 호 · 보석 4개가 박힌 바깥 고리
const GEMS = [0, 90, 180, 270].map((d) => `<path class="hm-gem" d="M0 -120.5 L2.2 -117.5 L0 -114.5 L-2.2 -117.5Z" transform="rotate(${d})"/>`).join('');
// 궤도 고리(구를 비스듬히 감싸는 납작한 타원): 뒤쪽 절반은 구 뒤, 앞쪽 절반은 구 앞에 그려 구를 감싸 도는 것처럼
const orbit = (side) => `<svg class="hm-orbit ${side}" viewBox="-160 -44 320 88" aria-hidden="true"><ellipse class="hm-ob" rx="150" ry="34"/><ellipse class="hm-ol" rx="150" ry="34" pathLength="100"/></svg>`;
export function orbHTML(items) {
  return `<div class="hm-orb" data-k="orb">
    <canvas class="hm-fx" aria-hidden="true"></canvas>
    <div class="hm-sph" role="button" tabindex="0" aria-label="챔피언 스킨 ${items.length}종 · 끌어서 돌리고 눌러서 다음 스킨">
      <div class="hm-beam" aria-hidden="true"></div>
      <div class="hm-ped" aria-hidden="true"><svg viewBox="-100 -100 200 200"><circle class="hm-pc a" r="96"/><circle class="hm-pc b" r="84"/><circle class="hm-pc c" r="62"/><g class="hm-pr"><circle class="hm-pc t" r="90"/><path class="hm-pc s" d="M0 -84L73 42L-73 42Z"/><path class="hm-pc s" d="M0 84L-73 -42L73 -42Z"/></g></svg></div>
      ${orbit('bk')}
      <div class="hm-glow" aria-hidden="true"></div>
      <div class="hm-face" aria-hidden="true"><i></i><i></i></div>
      <svg class="hm-ring" viewBox="-130 -130 260 260" aria-hidden="true">
        <circle class="hm-rim" r="100"/>
        <g class="hm-r1"><circle class="hm-tick" r="106"/></g>
        <g class="hm-r2"><circle class="hm-arc" r="112.5" pathLength="360"/></g>
        <g class="hm-r3"><circle class="hm-dash" r="117.5"/>${GEMS}</g></svg>
      ${orbit('fr')}
      <div class="hm-sweep" aria-hidden="true"></div>
    </div>
    <button class="hm-cap" data-a="chPop" data-n="" title="이 챔피언을 누가 몇 판 했는지 보기"><small></small><b></b></button>
  </div>`;
}
// 홈이 그려질 때마다 부른다(같은 구 요소면 이어서 돌고, 새 요소면 새로 시작)
// 첫 그림: 크리스마스 스킨이 있으면 그중에서(구 배치는 섞여 있어도 첫인상은 겨울 스킨)
const pick0 = (items) => { const nw = items.flatMap((t, i) => (t.nw ? [i] : [])), x = nw.length ? nw : items.flatMap((t, i) => (t.xm ? [i] : [])); return x.length ? x[Math.floor(Math.random() * x.length)] : Math.floor(Math.random() * items.length); }; // 첫 그림: 새 스킨 → 크리스마스 스킨 → 아무거나
export function orbMount(root, items, onPick) {
  O.onPick = onPick;
  if (O.root === root && O.raf) { if (O.items !== items) { O.items = items; feature(pick0(items)); } return; } // 같은 자리에 목록만 바뀜(크리스마스 스킨 목록이 늦게 준비됨) → 새 목록으로
  O.root = root; O.items = items; O.faces = [...root.querySelectorAll('.hm-face i')];
  O.orbits = [...root.querySelectorAll('.hm-orbit')];
  O.hero = root.closest('.hm-hero'); O.px = O.py = 9;
  // 아래 카드까지 내려 구가 화면 밖이면 루프를 쉰다(다시 보이면 이어서)
  O.io?.disconnect(); O.vis = true;
  if (window.IntersectionObserver) { O.io = new IntersectionObserver((es) => { O.vis = es[es.length - 1].isIntersecting; O.last = performance.now(); }); O.io.observe(root); }
  O.cv = root.querySelector('.hm-fx'); O.ctx = O.cv?.getContext('2d') || null; O.parts = [];
  O.drag = null; O.feat = -1; O.flip = 0;
  bind(root); size(); feature(pick0(items));
  if (window.ResizeObserver) { O.ro ||= new ResizeObserver(() => size()); O.ro.disconnect(); O.ro.observe(root); } // 채팅창을 열고 닫아 폭이 바뀌어도 맞춤
  cancelAnimationFrame(O.raf); O.last = performance.now(); O.raf = requestAnimationFrame(loop);
}
export const orbStop = () => { cancelAnimationFrame(O.raf); O.raf = 0; O.root = null; O.io?.disconnect(); };
// 크기: 구 칸의 작은 변에 맞춘다(창 크기·채팅창 열고 닫기에 따라)
export function size() {
  const r = O.root; if (!r) return;
  const w = r.clientWidth, h = r.clientHeight, tight = h < 300; // 낮은 화면: 이름표를 구 아래쪽에 겹쳐 구를 더 크게
  r.classList.toggle('tight', tight);
  const ch = tight ? 0 : (r.querySelector('.hm-cap')?.offsetHeight || 40) + 8, d = Math.floor(Math.max(120, Math.min(w, h - ch)));
  O.R = d * 0.4; r.style.setProperty('--d', d + 'px');
  if (O.cv) { O.dpr = Math.min(1.5, devicePixelRatio || 1); O.cv.width = Math.round(w * O.dpr); O.cv.height = Math.round(h * O.dpr); O.W = w; O.H = h; }
  if (still() || !O.raf) draw(0);
}
addEventListener('resize', () => { clearTimeout(size.t); size.t = setTimeout(size, 120); }, { passive: true });

// ---------- 손·마우스 ----------
function bind(root) {
  const sph = root.querySelector('.hm-sph');
  sph.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    O.drag = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false, id: e.pointerId, vx: 0 };
  });
  sph.addEventListener('pointermove', (e) => {
    const d = O.drag; if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) > 6) { d.moved = true; sph.setPointerCapture?.(e.pointerId); root.classList.add('grab'); }
    if (!d.moved) return;
    const now = performance.now(), dt = Math.max(8, now - d.t), k = 1 / Math.max(80, O.R * 1.6);
    O.rotY += dx * k; O.rotX = Math.max(-1.1, Math.min(1.1, O.rotX + dy * k));
    d.vx = (dx * k) / (dt / 1000); d.x = e.clientX; d.y = e.clientY; d.t = now;
    if (still()) draw(0);
  });
  const up = (e) => {
    const d = O.drag; if (!d || d.id !== e.pointerId) return; O.drag = null; root.classList.remove('grab');
    if (d.moved) { O.vel = Math.max(-6, Math.min(6, d.vx)) || SPIN; return; }
    if (e.type === 'pointerup') next(true);
  };
  sph.addEventListener('pointerup', up); sph.addEventListener('pointercancel', up);
  sph.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); next(true); } });
  // 마우스를 따라 살짝 기울기(홈 전체 영역 기준)
  const hm = root.closest('.hm') || root;
  hm.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const b = hm.getBoundingClientRect(); O.tx = ((e.clientX - b.left) / b.width) * 2 - 1; O.ty = ((e.clientY - b.top) / b.height) * 2 - 1; O.mx = e.clientX; O.my = e.clientY; });
  hm.addEventListener('pointerleave', () => { O.tx = 0; O.ty = 0; O.mx = null; });
}
// 다음 스킨(누르면 바로, 아니면 9초마다)
function next(user) { if (O.items.length) feature((O.feat + 1) % O.items.length, user); }
// 스킨 바꾸기: 그림을 다 받은 뒤 두 장을 엇갈려 부드럽게 바꾼다(구 안 · 페이지 배경 · 이름표 함께)
function feature(i, user) {
  const it = O.items[i]; if (!it) return;
  O.feat = i; O.featT = performance.now();
  const show = () => {
    if (O.feat !== i || !O.root) return;
    O.flip ^= 1; const a = O.faces[O.flip], b = O.faces[O.flip ^ 1];
    if (a) { a.style.setProperty('--img', `url('${it.art}')`); a.classList.add('on'); b?.classList.remove('on'); }
    const hm = O.root.closest('.hm'), bgs = hm ? hm.querySelectorAll('.hm-bg i') : [];
    if (bgs.length >= 2) { bgs[O.flip].style.setProperty('--img', `url('${it.art}')`); bgs[O.flip].classList.add('on'); bgs[O.flip ^ 1].classList.remove('on'); }
    O.onPick?.(it, !!user);
  };
  if (!it.art) return show();
  const img = new Image(); img.onload = show; img.onerror = () => { if (O.feat === i) O.onPick?.(it, !!user); }; img.src = it.art;
}
// 실시간 사건 연출: 이긴 팀 색 빛이 구를 훑고 지나가며 잠깐 빨리 돈다
export function orbSweep(side) {
  const r = O.root; if (!r) return;
  const sw = r.querySelector('.hm-sweep'); if (!sw) return;
  sw.className = 'hm-sweep ' + (side === 'red' ? 'red' : 'blue'); void sw.offsetWidth; sw.classList.add('go');
  O.kick = performance.now() + 1600;
}

// ---------- 그리기 ----------
function draw(dt) {
  const yaw = O.rotY + O.tiltY, pit = O.rotX + O.tiltX;
  // 챔피언이 늘 잘 보이게: 스킨 일러스트(centered)는 챔피언이 가운데라 가운데를 기준으로 잡고, 회전에 따라 좌우로 조금만(±7%) 흔들려 구 표면이 도는 느낌만 낸다
  // (구는 정사각형이라 그림 높이에 맞춰 꽉 채우면 챔피언 전신이 들어오고 양옆 배경만 잘린다) · 위아래 기울기는 살짝 위아래로
  // 2026-12-17 버벅임 줄이기: 예전엔 배경 위치(background-position)를 매 프레임 바꿔 큰 그림을 계속 다시 그렸다 → 그림 칸을 양옆으로 넓혀 두고 transform으로만 옮김(그래픽 카드가 처리, 다시 그리기 없음)
  const px = (4.4 * Math.sin(yaw)).toFixed(2) + '%', py = (Math.max(-1, Math.min(1, (pit + 0.2) * 1.6)) * 2).toFixed(2) + '%';
  const tf = `translate3d(${px},${py},0)`;
  for (const f of O.faces) if (f._tf !== tf) { f._tf = tf; f.style.transform = tf; }
  // 궤도 고리: 좌우로 돌리면 기울기가 조금씩 바뀌고, 마우스 기울기를 따라 살짝 더 눕는다
  const tilt = (-13 + 6 * Math.sin(yaw * 0.5) + O.tiltY * 10).toFixed(2), sq = (1 + Math.max(-0.35, Math.min(0.35, pit * 0.35))).toFixed(3);
  for (const e of O.orbits) e.style.transform = `translate(-50%,-50%) rotate(${tilt}deg) scaleY(${sq})`;
  // 깊이: 배경·큰 제목·양옆 패널이 층마다 다른 만큼 마우스를 따라 움직인다(값이 바뀔 때만 적음)
  const h = O.hero; if (h) { const px = Math.round(O.tiltY * 300) / 100, py = Math.round(O.tiltX * 500) / 100; if (px !== O.px || py !== O.py) { O.px = px; O.py = py; h.style.setProperty('--mx', px); h.style.setProperty('--my', py); } }
  if (dt) fx(dt);
}
// 금빛 불씨: 아래에서 천천히 떠오르고 마우스 가까이 오면 살짝 밀려난다
function fx(dt) {
  const c = O.ctx; if (!c) return;
  const W = O.W, H = O.H; c.setTransform(O.dpr, 0, 0, O.dpr, 0, 0); c.clearRect(0, 0, W, H);
  if (lite()) return;
  const n = W < 420 ? 16 : 26;
  while (O.parts.length < n) O.parts.push({ x: Math.random() * W, y: H * (0.3 + Math.random() * 0.8), r: 0.6 + Math.random() * 1.6, v: 8 + Math.random() * 22, a: Math.random() * TAU, w: 0.4 + Math.random() * 1.2, h: Math.random() < 0.22 });
  const b = O.cv.getBoundingClientRect(), mx = O.mx == null ? -1e4 : O.mx - b.left, my = O.my == null ? -1e4 : O.my - b.top;
  for (const p of O.parts) {
    p.y -= p.v * dt; p.a += p.w * dt; p.x += Math.sin(p.a) * 6 * dt;
    const dx = p.x - mx, dy = p.y - my, d2 = dx * dx + dy * dy; if (d2 < 6400) { const f = (1 - d2 / 6400) * 60 * dt; p.x += (dx / 80) * f; p.y += (dy / 80) * f; }
    if (p.y < -10 || p.x < -10 || p.x > W + 10) { p.y = H + 5; p.x = Math.random() * W; }
    const fl = 0.45 + 0.4 * Math.sin(p.a * 2.3), life = Math.min(1, (H - p.y) / 60, p.y / 80);
    c.globalAlpha = Math.max(0, fl * life); c.fillStyle = p.h ? '#ffd27a' : '#f6e3a8';
    c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill();
  }
  c.globalAlpha = 1;
}
function loop(now) {
  if (!O.root || !O.root.isConnected) { O.raf = 0; O.root = null; return; }
  O.raf = requestAnimationFrame(loop);
  if (paused() || still()) { O.last = now; return; }
  if (lite() && (O.frame++ & 1)) return; // 가벼운 모드: 30fps
  const dt = Math.min(0.05, (now - O.last) / 1000); O.last = now;
  // 회전: 끌고 놓으면 관성 → 기본 속도로 되돌아옴(새 경기 연출 중엔 잠깐 빠르게)
  if (!O.drag) {
    const want = now < O.kick ? SPIN * 9 : SPIN;
    O.vel += (want - O.vel) * (1 - Math.pow(0.25, dt)); O.rotY += O.vel * dt;
    O.rotX += (-0.2 - O.rotX) * (1 - Math.pow(0.5, dt)); // 살짝 위에서 내려다보는 각도로 천천히 복귀
  }
  if (!lite()) { const k = 1 - Math.pow(0.02, dt); O.tiltY += (O.tx * 0.32 - O.tiltY) * k; O.tiltX += (O.ty * 0.2 - O.tiltX) * k; }
  if (!O.drag && now - O.featT > 9000) next(false); // 9초마다 다음 스킨
  draw(dt);
}
document.addEventListener('visibilitychange', () => { O.last = performance.now(); });
export const orbOn = () => !!O.raf;
export const orbFeat = () => O.items[O.feat] || null;
export const orbIdx = () => ({ i: O.feat, n: O.items.length }); // 지금 몇 번째 스킨인지(오른쪽 패널 07 / 32)
export const orbState = () => ({ rotY: O.rotY, rotX: O.rotX, feat: O.feat, n: O.items.length, img: O.faces.find((f) => f.classList.contains('on'))?.style.getPropertyValue('--img') || '' }); // 시험용
