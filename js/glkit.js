// WebGL 연출 공통 도구(2026-12-22): mtgl.js(팀 구성 단계 연출) · lggl.js(로그인 화면)가 같이 쓴다
// 끊기지 않게 하는 네 가지: 노이즈를 그림에서 읽기 · 셰이더를 뒤에서 미리 만들기 · 시작 전에 이 기기의 속도를 재서 해상도 정하기 · 화면이 한가해진 뒤 시작하기
export const coarse = () => matchMedia('(pointer:coarse)').matches || innerWidth < 700; // 휴대폰·태블릿
// 부드러운 노이즈: 계산 대신 256칸 난수 그림을 읽는다(그래픽카드가 보간까지 해 줘 몇 배 가볍다)
export const NOISE = `uniform highp sampler2D NZ;
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return textureLod(NZ,(i+f+.5)/256.,0.).r;}`;
export function noise(gl) { // 늘 같은 난수라 하늘·연기 모양이 매번 같다
  let r = 20261222;
  const d = new Uint8Array(65536), t = gl.createTexture(); for (let i = 0; i < d.length; i++) d[i] = (r = (r * 48271) % 2147483647) >> 12 & 255;
  gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, d);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.activeTexture(gl.TEXTURE0);
}
// 셰이더 만들기: program()은 시키기만 하고, linked()가 다 될 때까지 화면을 막지 않고 기다린다. need()는 급할 때 바로(막고) 확인
export function program(gl, vs, fs) {
  gl.getExtension('KHR_parallel_shader_compile');
  const P = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(P, s); } gl.linkProgram(P);
  const u = {}; return { gl, P, ok: false, u: (n) => (n in u ? u[n] : (u[n] = gl.getUniformLocation(P, n))), a: (n) => gl.getAttribLocation(P, n) };
}
export function need(p) {
  if (p.ok) return p; const { gl, P } = p;
  if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error((gl.getAttachedShaders(P) || []).map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(P));
  p.ok = true; gl.useProgram(P); const n = gl.getUniformLocation(P, 'NZ'); if (n) gl.uniform1i(n, 7); return p;
}
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export async function linked(list, live = () => true) {
  for (const p of list) { const x = p.gl.getExtension('KHR_parallel_shader_compile'); if (x) while (live() && !p.gl.isContextLost() && !p.gl.getProgramParameter(p.P, x.COMPLETION_STATUS_KHR)) await nap(24); else await nap(24); if (!live()) return false; need(p); }
  return true;
}
// 한 장면을 그리는 데 걸리는 시간(ms): 그린 뒤 점 하나를 읽어 그래픽카드가 끝낼 때까지 기다린다. 여러 번 중 가장 빠른 값
export function cost(gl, draw, n = 3) { const b = new Uint8Array(4); let m = 1e9; for (let i = 0; i < n; i++) { const t = performance.now(); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); if (i) m = Math.min(m, performance.now() - t); } return m; }
// 화면이 한가해질 때까지(연속 세 장면이 제때 나올 때까지) 기다린다. 길어도 max(ms)까지만
export const calmDown = (max) => new Promise((res) => {
  const t0 = performance.now(); let last = 0, n = 0, done = false; const end = () => { if (!done) { done = true; res(); } };
  setTimeout(end, max + 100); // 숨은 탭에서는 장면이 안 나오므로
  const f = (t) => { if (done) return; if (last) n = t - last < 34 ? n + 1 : 0; last = t; if (n >= 3 || performance.now() - t0 > max) return end(); requestAnimationFrame(f); }; setTimeout(() => requestAnimationFrame(f), 0);
});
