// 단계 연출 WebGL 시험판(접전): 분홍·보라 기운이 양쪽에서 밀려와 번개를 튀기며 부딪히고 폭발 → 연기와 불티가 흩어짐
// mtgl({ x, y, a, b, onHit, onEnd }) → 화면 전체를 덮는 캔버스(누르는 것을 막지 않음)를 띄우고, 끝나면 캔버스와 그래픽 메모리를 모두 놓는다. WebGL2를 못 쓰면 null(부른 쪽에서 CSS 연출을 쓴다)
export const GL_HIT = 1.25, GL_LEN = 5.2;
const HEAD = `#version 300 es
precision highp float;
const float HIT=${GL_HIT.toFixed(3)},LEN=${GL_LEN.toFixed(3)};
uniform float T,U,EX;uniform vec2 R,C;uniform vec3 A,B;`;
const VS = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
// 배경 층: 기운(연기 노이즈) · 번개 · 섬광 · 충격파 · 빛살
const FS = HEAD + `
out vec4 o;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return v;}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f)-.5;}
float jag(float x,float s){return n1(x*3.+s)+.5*n1(x*8.+s*1.7)+.28*n1(x*21.+s*2.3)+.14*n1(x*47.+s*3.1);}
void main(){
  vec2 p=(gl_FragCoord.xy-C)/U;float t=T,q=t-HIT,r=length(p);
  float side=smoothstep(-.12,.12,p.x+jag(p.y*.8,3.)*.16);vec3 cs=mix(A,B,side),col=vec3(0);float veil=0.;
  float pre=clamp(t/HIT,0.,1.);
  if(q<0.){ // ① 밀려옴: 안쪽 경계가 빛나는 두 기운
    float e=pre*pre*pre*.75+pre*.25,f=EX*1.25*(1.-e);
    vec2 w=vec2(abs(p.x)*1.5-t*-2.2,p.y*2.6);float a=fbm(w+vec2(fbm(w*1.3+t),p.x*1.4)),b=fbm(w*2.3+a*2.6+vec2(t*1.6,-t*.7));
    float tight=1.+p.y*p.y*mix(.5,2.6,pre),d=abs(p.x)-f-(a-.5)*.55-abs(p.y)*pre*.35;
    float body=smoothstep(-.02,.5,d)*pow(b,1.5)*2.4/tight,edge=exp(-abs(d)*11.)*(.35+b*1.5)/tight;
    col+=cs*(body*.75+edge*1.35)*smoothstep(0.,.25,t);col+=vec3(1)*pow(edge,2.6)*.55;
    float sd2=floor(t*17.);for(int i=0;i<4;i++){float s=float(i)*13.7+sd2*3.1,on=step(1.-pre*.85,h1(s)),am=.10+.26*h1(s+2.);
      float y=(h1(s+5.)-.5)*.5*(1.-pre*.6)+jag(p.x*1.4,s)*am,g=.0045/(abs(p.y-y)+.0016)*smoothstep(f+.25,f-.05,abs(p.x));
      col+=(mix(cs,vec3(1),.45)*g)*on*pre;}
    col+=mix(A,B,.5)*exp(-r*mix(9.,5.,pre))*pre*pre*1.1+vec3(1)*exp(-r*22.)*pre*pre*1.4;
    veil=.72*smoothstep(0.,.55,t);
  }else{ // ② 폭발
    float fl=exp(-q*5.),R0=1.9*(1.-exp(-q*2.1));vec2 dir=p/(r+.001);
    veil=.72*exp(-q*2.2)+.16*exp(-q*.9);
    float side2=smoothstep(-.75,.75,p.x+jag(p.y*.8,3.)*.2);cs=mix(A,B,mix(side,side2,.6));
    col+=vec3(1)*exp(-q*9.)*2.6*exp(-r*1.3)+mix(cs,vec3(1),.18)*fl*(2.6*exp(-r*1.1)+.5)+mix(cs,vec3(1),.5)*exp(-r*6.5)*exp(-q*1.3)*1.6;
    col+=vec3(1)*.16*exp(-q*3.2)/(abs(p.y)*9.+.12)*exp(-abs(p.x)*.9)*.55; // 가로 빛줄기
    float wr=R0*1.15+(fbm(dir*1.8+q*1.2)-.5)*.16,sw=exp(-abs(r-wr)*mix(26.,7.,clamp(q,0.,1.)))*exp(-q*2.1);col+=mix(cs,vec3(1),.5)*sw*1.5; // 충격파
    // 연기: 바깥으로 퍼지며 식는다
    vec2 w=p*2.3/(.55+1.1*(1.-exp(-q*1.6))+q*.12)+vec2(0.,-q*.16);float a=fbm(w+vec2(3.,q*.25)),b=fbm(w*1.9+a*3.+q*.3),k=smoothstep(R0*1.15,R0*.25,r+(a-.5)*.7);
    float sm=pow(b,2.1)*3.*k*exp(-q*.85);col+=cs*sm*1.15+vec3(1)*pow(b,6.)*k*fl*9.;
    // 빛살
    float ca=cos(q*.13),sa=sin(q*.13);vec2 d1=mat2(ca,sa,-sa,ca)*dir,d2=mat2(ca,-sa,sa,ca)*dir;float ra=ns(d1*6.5+20.)*ns(d2*15.+50.);ra=pow(ra,1.7)*3.4*smoothstep(0.,.22,r);col+=mix(cs,vec3(1),.3)*ra*exp(-r*1.15)*(1.-exp(-q*9.))*exp(-q*1.05)*1.25;
    // 사방으로 뻗는 번개
    float st=floor(q*19.),lf=exp(-q*2.3);if(lf>.03)for(int i=0;i<7;i++){float s=float(i)*7.3+st*1.9,on=step(.32+q*.35,h1(s+1.)),th=float(i)*.8976+h1(float(i)*3.+floor(q*7.))*.8;
      vec2 v=vec2(cos(th),sin(th));float x=dot(p,v),y=dot(p,vec2(-v.y,v.x))-jag(x*1.15,s)*.27*smoothstep(0.,.35,x),l=.55+1.1*h1(s+4.);
      float g=(.0042*(1.-x/l)+.0006)/(abs(y)+.0014)*step(0.,x)*smoothstep(l,l*.4,x);col+=mix(vec3(1),x>0.&&v.x<0.?A:B,.45)*g*on*lf*1.5;}
    // 두 색이 맞닿은 자리의 전기 이음매
    float sx=jag(p.y*1.5,floor(q*15.)*2.7)*.17,se=.0045/(abs(p.x-sx)+.002)*exp(-abs(p.y)*1.1)*exp(-q*1.7);col+=mix(cs,vec3(1),.6)*se*step(.18,h1(floor(q*23.)));
  }
  float out_=smoothstep(LEN,LEN-1.4,t);col*=out_;veil*=out_;
  col=1.-exp(-col*1.25);col+=(h2(gl_FragCoord.xy+fract(t))-.5)/255.; // 띠 무늬 방지
  float a=clamp(veil+max(col.r,max(col.g,col.b))*.62,0.,1.);o=vec4(max(col,0.),a);
}`;
// 불티 층: 움직이는 방향으로 늘어나는 입자(위치는 전부 그래픽카드에서 계산)
const PV = HEAD + `
in vec2 p;in vec4 s;in vec2 z;out vec2 v;out vec4 c;
vec2 at(float t){
  if(z.x<.5){float side=s.x<.5?-1.:1.,d=s.y*.5,k=clamp((t-d)/(HIT-d),0.,1.);k=k*k*k;vec2 a=vec2(side*EX*(1.05+s.z*.5),(s.w-.5)*2.6);a=mix(a,vec2(0),k);float w=(1.-k)*k*2.2*(s.z-.5);return a+vec2(-a.y,a.x)*w+(vec2(s.z,s.w)-.5)*.16*k;}
  float q=max(t-HIT,0.),th=s.x*6.2832,sp=(.35+pow(s.y,2.2)*4.6),dr=1.6+s.z*1.8;vec2 a=vec2(cos(th),sin(th))*sp*(1.-exp(-q*dr))/dr;
  a+=vec2(sin(q*(1.+s.w*2.)+s.x*40.),cos(q*(1.2+s.z)+s.w*30.))*.045*q;a.y+=(s.w-.62)*.10*q*q;return a;}
void main(){
  float q=T-HIT;bool pr=z.x<.5;float life=pr?smoothstep(s.y*.5,s.y*.5+.2,T)*step(q,0.)*smoothstep(HIT,HIT-.22-s.x*.12,T):step(0.,q)*exp(-q*(.55+s.z*1.1))*(.65+.35*sin(T*(9.+s.w*22.)+s.x*50.));
  vec2 a=at(T),b=at(T-.028),d=a-b;float l=length(d);vec2 u=l>1e-5?d/l:vec2(1,0),n=vec2(-u.y,u.x);float w=z.y*(pr?.8:1.);
  vec2 g=a+u*(p.x*(l*.5+w))-u*l*.5+n*p.y*w;if(life<.01)g=vec2(99);
  v=p;vec3 h=pr?(s.x<.5?A:B):(a.x<0.?A:B);c=vec4(mix(h,vec3(1),pr?.35:.25+.6*exp(-max(q,0.)*2.4)),life*smoothstep(LEN,LEN-1.2,T));
  gl_Position=vec4((g*U+C)/R*2.-1.,0.,1.);}`;
const PF = `#version 300 es
precision highp float;in vec2 v;in vec4 c;out vec4 o;void main(){float d=length(v),g=pow(max(0.,1.-d),2.2)+.9*smoothstep(.35,0.,d);o=vec4(c.rgb*g*c.a,g*c.a*.25);}`;
const rgb = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 1.6); // 겹쳐도 색이 하얗게 뜨지 않게 조금 진하게

function build(cv, colA, colB) {
  const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance' }); if (!gl) return null;
  const prog = (vs, fs) => { const P = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(P, s); }
    gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getAttachedShaders(P).map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(P)); return { P, u: (n) => gl.getUniformLocation(P, n), a: (n) => gl.getAttribLocation(P, n) }; };
  const bg = prog(VS, FS), pt = prog(PV, PF), quad = gl.createBuffer(), inst = gl.createBuffer(), N = innerWidth < 760 ? 1100 : 2600, D = new Float32Array(N * 6);
  for (let i = 0; i < N; i++) { const pre = i < N * 0.3; D.set([Math.random(), Math.random(), Math.random(), Math.random(), pre ? 0 : 1, (0.004 + Math.random() ** 4 * 0.011) * (innerWidth < 760 ? 1.6 : 1)], i * 6); }
  gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, D, gl.STATIC_DRAW);
  const vao = (pr, ins) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(pr.a('p')); gl.vertexAttribPointer(pr.a('p'), 2, gl.FLOAT, false, 0, 0);
    if (ins) { gl.bindBuffer(gl.ARRAY_BUFFER, inst); [['s', 4, 0], ['z', 2, 16]].forEach(([n, c, o]) => { const l = pr.a(n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 24, o); gl.vertexAttribDivisor(l, 1); }); } return v; };
  const v1 = vao(bg), v2 = vao(pt, true), A = rgb(colA), B = rgb(colB);
  const U = [bg, pt].map((x) => Object.fromEntries(['T', 'U', 'EX', 'R', 'C', 'A', 'B'].map((n) => [n, x.u(n)])));
  return { gl, draw(t, x, y) {
    const w = cv.width, h = cv.height, k = w / cv.clientWidth, un = Math.max(w * 0.5, h * 0.42), cx = x * k, cy = h - y * k;
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    [bg, pt].forEach((pr, i) => { const u = U[i]; gl.useProgram(pr.P); gl.uniform1f(u.T, t); gl.uniform1f(u.U, un); gl.uniform1f(u.EX, (w * 0.5) / un); gl.uniform2f(u.R, w, h); gl.uniform2f(u.C, cx, cy); gl.uniform3fv(u.A, A); gl.uniform3fv(u.B, B);
      if (i) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(v2); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N); } else { gl.disable(gl.BLEND); gl.bindVertexArray(v1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } });
  } };
}
export function mtgl({ x, y, a = '#ff62ae', b = '#8b45ff', onHit, onEnd, at = null }) {
  const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:40;pointer-events:none'; cv.setAttribute('aria-hidden', 'true');
  let g; try { g = build(cv, a, b); } catch (e) { console.warn('[mtgl]', e); } if (!g) return null;
  document.body.appendChild(cv);
  let sc = Math.min(1, Math.sqrt(1.5e6 / (innerWidth * innerHeight))) * Math.min(devicePixelRatio || 1, 1.25); // 그리는 점 수 상한(2K·4K에서도 비슷한 부담)
  const size = () => { cv.width = Math.round(innerWidth * sc); cv.height = Math.round(innerHeight * sc); }; size();
  const S = { fps: 0, n: 0, slow: 0, scale: sc }; let t0 = 0, last = 0, hit = false, raf = 0, done = false;
  const stop = () => { if (done) return; done = true; cancelAnimationFrame(raf); cv.remove(); g.gl.getExtension('WEBGL_lose_context')?.loseContext(); if (!hit) onHit?.(); onEnd?.(S); };
  if (at !== null) { g.draw(at, x, y); return { stop, draw: (t) => g.draw(t, x, y), S }; } // 한 장면만(시험용)
  g.draw(0, x, y);
  const loop = (now) => {
    if (!t0) { t0 = last = now; } const t = (now - t0) / 1000, dt = now - last; last = now;
    if (dt > 0) { S.n++; S.fps = S.n / Math.max(t, 0.001); S.slow = dt > 24 ? S.slow + 1 : Math.max(0, S.slow - 0.5); if (S.slow >= 5 && sc > 0.4) { sc *= 0.72; S.scale = sc; S.slow = 0; size(); } } // 느리면 해상도를 낮춰 부드럽게
    if (!hit && t >= GL_HIT) { hit = true; onHit?.(); }
    if (t >= GL_LEN) return stop();
    g.draw(t, x, y); raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop); return { stop, S };
}
