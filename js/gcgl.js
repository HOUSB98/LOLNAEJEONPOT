// 가챠 개봉 WebGL 연출(2026-12-22): 캡슐이 빛을 모음(2초, 결과와 상관없이 모두 같음) → 터짐(등급별) → 빛으로 된 카드가 타들어 가며 진짜 카드가 드러남
// 부드럽게(2026-12-22 2차): ① 번지는 빛(빛줄기·성운·기운·연기)과 타는 무늬는 작은 그림(SF)에 먼저 그려 늘려 쓴다 — 노이즈 계산이 1/6
//   ② 시계는 화면 갱신 시각으로만 가고 한 장면에 최대 0.08초 → 잠깐 끊겨도 장면을 건너뛰지 않는다. 카드·버튼 순서(at)도 같은 시계
//   ③ 끊기면 작은 그림의 크기부터 줄인다(캔버스를 다시 만들지 않아 티가 안 남) → 그래도 안 되면 전체 해상도 → CSS 연출 ④ 연출 중 뒤 화면은 그리지 않음(gacha.js gx-cover)
// 카드의 그림·글자·버튼은 HTML 그대로(js/gacha.js play)이고, 캔버스는 그 위에 빛만 얹는다(누르기를 막지 않음)
// 가벼운 모드 · 움직임 줄이기 · WebGL2 없음 · 느린 기기는 null → gacha.js가 예전 CSS 연출을 쓴다. 시험: tests/gacha_gl.js (window.NP_GCMAX = 한 장면 허용 ms)
import { glWhy } from './core.js';
import { NOISE, noise, program, linked, need, cost, coarse } from './glkit.js';

const QV = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`;
// 좌표: 가운데(화면 50%·44%) 기준, 1 = 화면 100px. O = 터진 뒤 지난 시간(음수면 아직), IM = 터지기 전 암전(0~1), D = 카드가 드러난 정도(0~1)
const HEAD = `#version 300 es
precision highp float;out vec4 o;uniform vec2 C;uniform float PX,T,O,IM,D,LV,RB,MISS,Q;uniform vec2 HB,SS;uniform vec3 A,B,K;
${NOISE}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.7;a*=.5;}return s;}
vec3 hue(float h){return .55+.45*cos(6.2832*(h+vec3(0.,.67,.33)));}
mat2 rot(float a){float s=sin(a),c=cos(a);return mat2(c,-s,s,c);}
`;
// 작은 그림: rgb = 번지는 빛(어두운 곳이 층지지 않게 제곱근으로 담음), a = 카드가 타들어 가는 무늬(꽝은 연기의 짙기)
const SF = HEAD + `void main(){vec2 p=(gl_FragCoord.xy-C)/PX;float d=length(p);vec2 dir=p/max(d,1e-3);vec3 c=vec3(0.),W=vec3(1.,.86,.58);float al=0.;
  if(O<0.){float ch=smoothstep(.2,1.95,T),lt=1.-IM;
    float sw=fb(vec2(log(d+.05)*2.4+T*(1.1+ch*1.6),0.)+dir*1.3*rot(log(d+.05)*1.5));c+=mix(W,K,.55)*pow(sw,3.)*3.*ch*exp(-abs(d-1.2)*.95)*lt;
    float ry=pow(ns(dir*5.+T*.25)*.65+ns(dir*13.-T*.5)*.45,5.);c+=W*ry*ch*ch*ch*2.6*exp(-d*.62)*smoothstep(.55,.9,d)*lt;
  }else if(MISS>.5){float t=O;vec2 s=p/(1.+t*1.5);float sm=fb(s*1.7+vec2(0.,-t*.35))*fb(s*3.1-vec2(t*.2,t*.5)+5.);al=smoothstep(.07,.34,sm)*exp(-pow(d/(1.3+t*1.8),2.)*1.4)*smoothstep(0.,.25,t)*exp(-t*.8)*.95;c=vec3(.52,.55,.62)*(.45+1.5*sm);
  }else{float t=O,fl=exp(-t*(6.5-LV*.45));vec3 rc=mix(A,hue(atan(p.y,p.x)/6.2832+T*.12+d*.10),RB*.75);
    float r1=ns(dir*3.4+T*.13)*.6+ns(dir*8.-T*.17)*.5;float ry=pow(r1,3.2)*(1.+1.6*fl);float amt=smoothstep(.0,.5,t)*(.10+.17*LV)*(LV<1.5?.5:1.);c+=rc*ry*amt*exp(-d*(.46-.035*LV))*2.4;
    vec2 q=abs(p)-HB;float ic=max(q.x,q.y);
    if(LV>3.5&&ic>-.22){vec2 s=p*.42;float n=fb(s+vec2(T*.03,-T*.05)+fb(s*1.7-T*.04));vec3 nc=mix(B,mix(A,.25+.75*hue(n*.9+d*.06+T*.05),RB*.8),smoothstep(.35,.7,n));c+=nc*pow(n,2.4)*1.5*smoothstep(.2,1.4,t)*exp(-d*.17)*(.45+.18*(LV-4.));}
    if(ic<.06&&D<1.){float n=fb(p*1.35+vec2(2.,T*.05))*.72+fb(p*4.6+9.)*.28;al=clamp((n-.2)*1.55,0.,1.);}
  }
  o=vec4(sqrt(1.-exp(-c))+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.,al);}`;
const FS = HEAD + `uniform sampler2D SX;
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
// 금속에 비치는 가짜 조명: 위쪽 큰 조명 · 옆 띠 조명 · 바닥 반사
vec3 env(vec3 r){float t=smoothstep(.35,.95,r.y)*1.5+smoothstep(.1,.0,abs(r.x+.55+r.y*.25))*1.3*smoothstep(-.5,.3,r.y)+smoothstep(.16,.0,abs(r.x-.72))*.7;return vec3(1.,.97,.9)*t+vec3(.10,.13,.22)*(1.+r.y)+vec3(.35,.2,.08)*smoothstep(-.2,-1.,r.y);}
void main(){
  vec2 p=(gl_FragCoord.xy-C)/PX;float d=length(p);vec2 dir=p/max(d,1e-3);vec3 c=vec3(0.);float al=0.;
  vec4 sf=texture(SX,gl_FragCoord.xy*SS);vec3 S=-log(1.-min(sf.rgb*sf.rgb,vec3(.997)));
  float ch=O<0.?smoothstep(.2,1.95,T):0.,in1=smoothstep(0.,.6,T);vec3 W=vec3(1.,.86,.58);
  if(O<0.){
    float lt=1.-IM;float rad=.78*(.72+.28*in1)*(1.-.985*IM*IM*(3.-2.*IM));
    float sh=smoothstep(.75,1.9,T)*lt;vec2 q=p-vec2(sin(T*47.)*.03+sin(T*31.)*.02,cos(T*53.)*.02)*sh-vec2(0.,(1.-in1)*-.7+sin(T*2.)*.04);float e=length(q);
    // 바닥 마법진
    vec2 g=(p+vec2(0.,1.22))*vec2(1.,3.3);float gr=length(g),ga=atan(g.y,g.x),aa=.02+.008*fwidth(gr)*PX*.02;float ln=smoothstep(aa,0.,abs(gr-1.62))+.6*smoothstep(aa,0.,abs(gr-1.46))+.5*smoothstep(aa,0.,abs(gr-1.02));
    ln+=smoothstep(.1,.0,abs(gr-1.54))*step(.55,fract((ga+T*.35)*36./6.2832))*.45+smoothstep(.16,.0,abs(gr-1.24))*step(.82,fract((ga-T*.5)*12./6.2832))*.8;
    c+=mix(W,K,.45)*(ln*.7+exp(-gr*1.5)*.35+exp(-abs(gr-1.54)*7.)*.22)*(.25+.9*ch)*in1*lt;
    c+=S; // 빨려 드는 기운(나선) · 새어 나오는 빛줄기
    c+=W*(ch*ch*.95+.12)*exp(-max(e-rad,0.)*3.)*lt*in1;
    // 캡슐
    float w=1.5/PX;float cov=smoothstep(rad+w,rad-w,e)*in1;
    if(cov>0.&&lt>.02){
      vec2 u=q/rad;float z=sqrt(max(0.,1.-dot(u,u)));vec3 n=vec3(u,z),m=n;m.xy=rot(-.16+sin(T*41.)*.07*sh)*m.xy;m.yz=rot(.22)*m.yz;float a=T*.9+T*T*.25;vec3 s=m;s.xz=rot(a)*s.xz;
      float lon=atan(s.x,s.z),lat=m.y;vec3 r=reflect(vec3(0.,0.,-1.),n);float fr=pow(1.-z,3.);
      float fil=smoothstep(.05,.0,abs(fract(lon*8./6.2832+.12*sin(lat*9.))-.5)*.5*sqrt(max(0.,1.-lat*lat)))*smoothstep(.12,.3,abs(lat))*smoothstep(.97,.8,abs(lat));
      float rib=smoothstep(.025,.0,abs(abs(lat)-.62))+smoothstep(.018,.0,abs(abs(lat)-.70));
      vec3 gold=vec3(1.,.70,.30),dk=mix(vec3(.10,.12,.2),K*.5,.55);float up=step(0.,lat);
      vec3 e0=env(r);vec3 mt=mix(dk*(.35+.8*max(0.,dot(n,normalize(vec3(-.4,.8,.6)))))+e0*(.16+.5*fr),gold*(e0*.85+.14),up);
      mt=mix(mt,gold*(e0*1.05+.2),clamp(fil*.75+rib,0.,1.)*(1.-up));mt*=1.-.45*clamp(fil+rib,0.,1.)*up;
      float bd=smoothstep(.115,.10,abs(lat));mt=mix(mt,vec3(.05,.045,.05)+gold*e0*.55,bd);float sm=smoothstep(.03,.012,abs(lat));
      vec2 bt=m.xy;float bl=length(bt);if(m.z>0.){mt=mix(mt,gold*(e0+.25),smoothstep(.215,.20,bl));mt=mix(mt,mix(K,vec3(1.),.25+.75*ch)*(.35+1.6*ch+.5*smoothstep(.12,.0,length(bt-vec2(-.05,.06)))),smoothstep(.15,.13,bl));}
      // 갈라진 틈으로 새는 빛: 시간이 갈수록 넓어짐
      float ck=abs(ns(s.xy*3.1+s.z*2.3+7.)-.5)+.35*abs(ns(s.yz*7.+s.x*5.)-.5);float cw=max(0.,ch-.35)*.13;float cr=smoothstep(cw,cw*.25,ck)*step(.001,cw);
      mt+=W*(sm*(.25+2.6*ch)+cr*(1.2+3.2*ch))+W*fr*ch*1.4;mt=mix(mt,vec3(3.4,3.,2.2),smoothstep(.93,1.,ch)*.45+IM*.9);
      c=mix(c,mt,cov);al=max(al,cov);
    }
    // 암전: 모든 빛이 한 점으로
    if(IM>0.){al=max(al,.82*IM);c*=1.-.3*IM;c+=W*(.012/(d*d+.004)*smoothstep(.55,1.,IM)+exp(-abs(p.y)*38.)*exp(-abs(p.x)*1.6)*smoothstep(.7,1.,IM)*.9);}
  }else if(MISS>.5){
    // 꽝: 빛이 꺼지고 캡슐이 재로 흩어짐
    float t=O;float e=length(p-vec2(0.,-.05*t)),n=e<.8?fb(p*2.2+3.):1.,k=smoothstep(.08,.85,t);float cov=smoothstep(.79,.77,e)*smoothstep(k*1.1-.1,k*1.1,n*1.15);vec3 g=mix(vec3(.75,.62,.42),vec3(.34,.36,.40),smoothstep(0.,.3,t))*(.3+1.1*max(0.,dot(vec3(p/.78,sqrt(max(0.,1.-e*e/.61))),vec3(-.4,.7,.55))));
    float ed=smoothstep(.10,.0,abs(n*1.15-k*1.1))*smoothstep(.79,.7,e)*(1.-k);c=g*cov+vec3(.9,.5,.25)*ed*.7;al=cov;
    c=mix(c,S,sf.a);al=max(al,sf.a);
    c+=vec3(.8,.75,.65)*exp(-t*9.)*exp(-d*1.4);
  }else{
    float t=O,I=.45+LV*.16,fl=exp(-t*(6.5-LV*.45));
    float gw=1.-pow(1.-clamp(t/.34,0.,1.),3.);vec2 hb=mix(vec2(.3),HB,gw);float sd=box(p,hb,mix(.3,.18,gw)),ins=smoothstep(.012,-.012,sd),outs=1.-ins;
    vec3 rc=mix(A,hue(atan(p.y,p.x)/6.2832+T*.12+d*.10),RB*.75);
    c+=S; // 빛줄기 · 성운(전설부터)
    // 충격파(등급이 높을수록 여러 겹)
    for(int i=0;i<3;i++){float ti=t-float(i)*.17;if(ti<0.||ti>2.2||float(i)>LV*.5)continue;float rr=9.5*(1.-exp(-ti*1.75)),w=.05+ti*.42;float q=(d-rr)/w;float s=exp(-q*q)*(q<0.?1.:.8);c+=mix(rc,vec3(1.),.45*exp(-ti*4.))*s*exp(-ti*2.7)*(1.15+.2*LV)*(1.-.28*float(i))*(.75+.5*ns(dir*6.+float(i)*4.));}
    // 가운데 섬광 + 옆으로 번지는 렌즈 빛
    c+=mix(rc,vec3(1.),.6)*fl*I*(2.2*exp(-d*.85)+.55*exp(-d*.2));c+=mix(rc,vec3(1.),.5)*fl*I*1.6*exp(-abs(p.y)*(9.+t*30.))*exp(-abs(p.x)*.28);
    c*=outs;
    // 카드 둘레의 빛: 처음엔 세고, 나중엔 숨 쉬듯
    float br=.75+.25*sin(T*1.9);c+=mix(rc,vec3(1.),.25*exp(-t*2.))*outs*(exp(-max(sd,0.)*5.)*(.16+.13*LV)*(br+2.2*exp(-t*2.2))+exp(-max(sd,0.)*26.)*(.25+.09*LV));
    // 빛으로 된 카드가 타들어 감: 노이즈가 D보다 낮은 곳부터 진짜 카드가 보인다. 가장자리는 뜨거운 테
    if(D<1.&&ins>0.){float n=sf.a*.72+.28*clamp(length(p/HB)*.72,0.,1.);float q=n-D*1.12+.06;float cv=smoothstep(-.012,.012,q)*ins;
      vec3 h=mix(vec3(3.6,3.4,3.1),rc*1.5+.42,smoothstep(.25,.95,length(p/HB)*.8+.35*(ns(p*2.6-vec2(0.,T*.9))-.45)));float ed=exp(-abs(q)*30.)*ins*step(.001,D),eo=exp(-max(-q,0.)*11.)*ins*(1.-cv)*step(.001,D);
      c=mix(c,h*(1.+.25*sin(T*9.)*(1.-smoothstep(0.,.1,D))),cv);c+=mix(rc,vec3(1.,.95,.85),.45)*(ed*2.2+eo*.9)*(1.-D*D);al=max(al,cv);}
    // 드러난 카드를 훑는 광택(에픽부터 되풀이, 신화·초월은 무지개)
    float dt=t-1.9;float pr=LV>2.5?mod(dt,4.2):dt;if(D>=1.&&dt>0.){float x=(p.x+p.y*.45)/(HB.x*2.)+.5-(pr*1.5-.5);float s=exp(-x*x*46.)*ins;c+=mix(mix(A,vec3(1.),.6),hue(p.x*.35+p.y*.25+T*.2),RB*.7)*s*(.16+.035*LV);}
  }
  c=1.-exp(-c*1.12);c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.*step(.004,c.r+c.g+c.b);
  o=vec4(max(c,0.)*Q,al*Q);
}`;
// 불티: 앞쪽 M개는 모으기(안으로)·터짐(밖으로), 나머지는 카드 둘레를 떠다니는 가루. 움직이는 방향으로 길게 늘어난다
const PV = `#version 300 es
precision highp float;uniform vec2 C,R,HB;uniform float PX,T,O,IM,LV,RB,MISS;uniform vec3 A,B,K;uniform float N,M;out vec2 uv;out vec4 co;out float amb;out vec2 wp;
float h(float n){return fract(sin(n*91.3458+n*n*.0137)*47453.5453);}
vec3 hue(float x){return .55+.45*cos(6.2832*(x+vec3(0.,.67,.33)));}
void main(){float i=float(gl_InstanceID);float a=h(i+1.)*6.2832,r1=h(i+17.3),r2=h(i+31.7),r3=h(i+53.1);vec2 p=vec2(0.),v=vec2(0.,1.);float sz=.02,al=0.;vec3 c=vec3(1.);amb=0.;
  if(O<0.){float ch=smoothstep(.2,1.95,T);float lf=.55+r1*.6,ph=fract(T/lf+r2);float cy=floor(T/lf+r2);a+=h(i+cy*7.7)*6.2832;float r=mix(2.2+r3*3.4,.62,ph*ph);float an=a+ph*1.5;p=vec2(cos(an),sin(an))*r;v=-vec2(cos(an-.6),sin(an-.6))*(.5+ph*3.4);sz=.012+.016*r1;al=smoothstep(0.,.25,ph)*(1.-smoothstep(.88,1.,ph))*ch*(1.-IM)*step(r3,.25+ch);c=mix(vec3(1.,.86,.58),K,r2*.7);}
  else if(i<M){float L=(MISS>.5?1.1:.9)+r1*(.7+LV*.22);float t=O,u=t/L;float sp=(MISS>.5?1.4:2.6+LV*1.15)*(.25+1.1*r2*r2+.35*r3);float k=2.1;vec2 d=vec2(cos(a),sin(a));p=d*(.25+sp*(1.-exp(-k*t))/k*1.9);v=d*sp*exp(-k*t)*1.9;float gv=MISS>.5?-.45:-.55*step(.35,r3);p.y+=gv*t*t;v.y+=2.*gv*t;
    sz=(.014+.03*r1*r1)*(1.+LV*.06);al=(1.-smoothstep(.45,1.,u))*step(u,1.)*(.65+.35*sin(T*(18.+r1*30.)+a*9.));c=MISS>.5?vec3(.45,.42,.4):mix(mix(A,vec3(1.),.55*exp(-t*2.5)),B,r3*.45);c=mix(c,hue(r1+T*.1),RB*.8);}
  else if(MISS<.5&&LV>1.5){amb=1.;float lf=3.2+r1*3.,ph=fract(T/lf+r2);float cy=floor(T/lf+r2);float s=h(i+cy*3.1),s2=h(i+cy*5.3);p=vec2((s-.5)*(HB.x*2.+5.5),-HB.y-1.6+s2*2.6+ph*(2.4+r3*2.6));p.x+=sin(T*.8+a)*.18;v=vec2(cos(T*.8+a)*.12,.8);sz=.010+.020*r1*r1;al=smoothstep(0.,.2,ph)*(1.-smoothstep(.6,1.,ph))*smoothstep(.5,1.6,O)*(.35+.65*pow(.5+.5*sin(T*(2.+r2*3.)+a),2.))*min(1.,.25+LV*.15);c=mix(mix(A,vec3(1.),.35),B,r3*.5);c=mix(c,hue(r1+T*.07),RB*.8);}
  vec2 q=vec2(gl_VertexID%2==0?-1.:1.,gl_VertexID/2==0?-1.:1.);uv=q;float sl=length(v);vec2 dv=sl>.001?v/sl:vec2(0.,1.);float st=1.+min(sl*2.2,9.);vec2 w=p+dv*q.y*sz*st*2.2+vec2(-dv.y,dv.x)*q.x*sz*2.2;co=vec4(c,al);wp=p;
  vec2 f=(w*PX+C)/R*2.-1.;gl_Position=al<.004?vec4(2.,2.,0.,1.):vec4(f,0.,1.);}`;
const PF = `#version 300 es
precision highp float;in vec2 uv;in vec4 co;in float amb;in vec2 wp;out vec4 o;uniform vec2 HB;uniform float Q;
void main(){float d=dot(uv,uv);float a=exp(-d*5.)*(1.-smoothstep(.6,1.,d));a+=exp(-d*40.)*.9;if(amb>.5){vec2 q=abs(wp)-HB;if(max(q.x,q.y)<0.)a=0.;}vec3 c=co.rgb*a*co.a*1.5+vec3(1.)*exp(-d*40.)*co.a*.6;o=vec4(c*Q,0.);}`;

const hex = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 1.35); // 빛으로 더해지므로 조금 진하게
// 등급별 색(A 주색 · B 곁들임 색) · RB = 무지개 정도
const LOOK = { miss: ['#7d8799', '#555c68', 0], common: ['#a9c8ea', '#e6f1ff', 0], champ: ['#35cfe4', '#a6f5ff', 0], epic: ['#8f62ff', '#e08bff', 0], legendary: ['#ffa62e', '#ffe08a', 0], ultimate: ['#ff3f78', '#ffb060', 0], mythic: ['#ff3fd0', '#7a5bff', 0.45], transcendent: ['#4fe8ff', '#ffe36b', 1] };
const KIND = { champ: '#3fb9e8', skin: '#b06bff' };
export const GC_HOLD = 0.45; // 전설부터: 터지기 직전 암전(초)

let E = null, busy = null, live = false;
export const gcOk = () => !glWhy() && !document.hidden;
const SLOW = 'naejeon:gcslow2', note = (s) => { window.NP_GCI = s; }; // 이 기기에서 끊겼던 때(3시간 동안은 CSS 연출. 새 버전이 나오면 바로 다시 시도). note = 진단 복사에 적을 상태
const slow = () => { try { const [v, t] = (localStorage.getItem(SLOW) || '').split('|'); return v === String(window.NP_V) && Date.now() - t < 108e5; } catch { return false; } };
const free = () => { const e = E; E = null; try { e?.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {} };
export function gcDrop() { if (!live) free(); }
// 가챠 화면에 들어오면 미리 준비(셰이더 만들기 · 이 기기 속도 재기) → 첫 뽑기부터 끊기지 않게
export function gcWarm() {
  if (E || busy || !gcOk() || slow()) return busy || Promise.resolve(!!E);
  return (busy = (async () => {
    const cv = document.createElement('canvas'); cv.className = 'gx-cv'; cv.setAttribute('aria-hidden', 'true');
    let gl = null; try { gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance' }); } catch {}
    if (!gl) { note('WebGL2 없음'); return false; }
    const e = { cv, gl, q: 1, k: 1 };
    try {
      gl.bindVertexArray(gl.createVertexArray()); noise(gl); soft(e); e.s = program(gl, QV, SF); e.f = program(gl, QV, FS); e.p = program(gl, PV, PF);
      if (!(await linked([e.s, e.f, e.p]))) return false; need(e.s); need(e.f); need(e.p); gl.useProgram(e.f.P); gl.uniform1i(e.f.u('SX'), 0);
      cv.addEventListener('webglcontextlost', () => { e.lost = true; if (E === e) E = null; });
      const L = { ...look('transcendent', 'skin'), lv: 6 }; size(e, 1);
      const ms = cost(gl, () => { draw(e, L, { t: 2.8, o: 0.5, im: 0, d: 0.3, q: 1, hb: [1.7, 1.4] }); }), lim = window.NP_GCMAX ?? 40; // 가장 무거운 장면
      note(`준비됨(한 장면 ${ms.toFixed(1)}ms)`);
      // 가장 작은 해상도(0.55배 = 약 1/3)로도 벅찰 때만 포기
      if (ms * 0.35 > lim) { note(`느려서 예전 연출(한 장면 ${ms.toFixed(0)}ms)`); gl.getExtension('WEBGL_lose_context')?.loseContext(); return false; }
      e.q = window.NP_GCMAX ? 1 : ms > 8 ? Math.max(0.55, Math.sqrt(8 / ms)) : 1; E = e; return true;
    } catch (x) { note('준비 실패: ' + String(x?.message || x).slice(0, 160)); console.warn('[가챠] WebGL 연출을 쓸 수 없어 기본 연출로', x); return false; }
  })().finally(() => { busy = null; }));
}
const look = (t, k) => { const [a, b, rb] = LOOK[t] || LOOK.common; return { A: hex(a), B: hex(b), K: hex(KIND[k] || KIND.champ), rb, miss: t === 'miss' ? 1 : 0 }; };
const SM = 0.4; // 작은 그림의 크기(가로·세로 각각)
function soft(e) { const { gl } = e, t = (e.tex = gl.createTexture()); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[v]); e.fb = gl.createFramebuffer(); }
function size(e, q) {
  const W = innerWidth, H = innerHeight, s = Math.min(devicePixelRatio || 1, 1.6, Math.sqrt((coarse() ? 8e5 : 2e6) / (W * H))) * q;
  const { gl } = e, w = Math.max(1, Math.round(W * s)), h = Math.max(1, Math.round(H * s)); if (e.w === w && e.h === h) return; e.cv.width = w; e.cv.height = h; e.w = w; e.h = h; e.px = (w / W) * 100;
  e.tw = Math.ceil(w * SM); e.th = Math.ceil(h * SM); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, e.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, e.tw, e.th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, e.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, e.tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
function draw(e, L, s) { // 터지기 전에는 등급에 따라 달라지는 것이 하나도 없어야 한다(결과가 미리 보이지 않게, 시험함)
  const { gl } = e, few = coarse(), M = Math.round((L.miss ? 60 : 110 + L.lv * 95) * (few ? 0.6 : 1)), N = M + (L.miss ? 0 : Math.round((20 + L.lv * 16) * (few ? 0.6 : 1)));
  const sw = Math.max(1, Math.floor(e.tw * e.k)), sh = Math.max(1, Math.floor(e.th * e.k)), z = sw / e.w; gl.disable(gl.BLEND); // e.k: 끊길 때 작은 그림을 더 작게(그림은 그대로 두고 한쪽만 씀)
  for (const P of [e.s, e.f, e.p]) {
    const S0 = P === e.s, g = S0 ? z : 1; if (!(P === e.p)) { gl.bindFramebuffer(gl.FRAMEBUFFER, S0 ? e.fb : null); gl.viewport(0, 0, S0 ? sw : e.w, S0 ? sh : e.h); }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S0 ? null : e.tex); gl.useProgram(P.P); const f = (n, ...v) => { const u = P.u(n); if (u) gl[`uniform${v.length}f`](u, ...v); };
    f('C', (e.w / 2) * g, e.h * 0.56 * g); f('R', e.w, e.h); f('PX', e.px * g); f('SS', z / e.tw, sh / e.h / e.th); f('T', s.t); f('O', s.o); f('IM', s.im); f('D', s.d); f('LV', L.lv); f('RB', L.rb); f('MISS', L.miss); f('Q', s.q); f('HB', ...s.hb); f('A', ...L.A); f('B', ...L.B); f('K', ...L.K); f('N', N); f('M', M);
    if (P !== e.p) gl.drawArrays(gl.TRIANGLES, 0, 3); else { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.o < 0 ? (few ? 90 : 170) : N); }
  }
}
// 연출 시작. el = #gx(캔버스를 넣을 곳), t = 등급, k = champ·skin, lv = 0~6. 쓸 수 없으면 null
// 돌려주는 값: at(ms 뒤에, 할 일) = 연출 시계로 예약 · burst(초 뒤에 터짐) · melt(카드가 드러나기 시작) · stop
// onLost(남은 예약 [[ms, 할 일]]): 그리다가 못 그리게 되면(느림·그래픽 끊김) 한 번 불림
export function gcGL(el, { t, k, lv, onLost }) {
  const e = E; if (!e || e.lost || live || !gcOk()) return null;
  const L = { ...look(t, k), lv }, card = el.querySelector('.gx-card'), free0 = window.NP_GCMAX > 1e6; let raf = 0, on = true, T = 0, tb = Infinity, hold = 0, tm = Infinity, last = 0, n = 0, bad = 0, sum = 0, hb = [1.7, 1.4], jobs = [];
  const fit = () => { size(e, e.q); if (card.offsetWidth) hb = [card.offsetWidth / 200, card.offsetHeight / 200]; };
  const stop = () => { if (!on) return; on = false; live = false; jobs = []; cancelAnimationFrame(raf); removeEventListener('resize', fit); e.cv.remove(); };
  const lost = (mark) => { if (!on) return; const rest = jobs.map((j) => [Math.max(0, (j.t - T) * 1000), j.f]); stop(); if (mark) { try { localStorage.setItem(SLOW, window.NP_V + '|' + Date.now()); note('도중에 끊겨 예전 연출로'); } catch {} free(); } onLost?.(rest); };
  const now = () => { const o = T - tb; return { t: T, o: o >= 0 ? o : -1, im: hold && o < 0 && o > -hold ? Math.min(1, 1 + o / hold) : 0, d: Math.min(1, Math.max(0, (T - tm) / 0.95)), q: 1, hb }; };
  const pace = (ms) => { // 20장마다: 늦은 장이 많으면 한 단계씩 가볍게
    n++; sum += ms; if (ms > 26) bad++; if (n < 20) return; const slow = bad > 7, avg = sum / n; n = bad = sum = 0; if (!slow) return;
    if (e.k > 0.6) e.k = Math.max(0.6, e.k - 0.2); else if (e.q > 0.55) { e.q = Math.max(0.55, e.q * 0.75); fit(); } else if (avg > 60) lost(true);
  };
  const step = (ts) => {
    if (!on) return; if (e.lost) return lost(false); raf = requestAnimationFrame(step);
    const ms = last ? ts - last : 16; if (T - tb > 5 && ms < 30) return; // 다 드러난 뒤에는 초당 30장으로 쉬엄쉬엄
    last = ts; T += Math.min(ms, 80) / 1000; if (!free0 && T > 0.3 && T - tb < 5 && ms < 400) pace(ms); if (!on) return;
    for (const j of jobs.filter((x) => x.t <= T)) { jobs.splice(jobs.indexOf(j), 1); j.f(); if (!on) return; }
    try { draw(e, L, now()); } catch { lost(true); }
  };
  live = true; el.insertBefore(e.cv, el.querySelector('.gx-banner')); fit(); addEventListener('resize', fit); draw(e, L, now()); raf = requestAnimationFrame(step);
  return { at(ms, f) { jobs.push({ t: T + ms / 1000, f }); }, burst(sec) { hold = sec; tb = T + sec; }, melt() { fit(); tm = T; }, stop, get on() { return on; }, peek: (s) => { cancelAnimationFrame(raf); draw(e, L, { q: 1, im: 0, d: 0, hb, ...s }); } };
}
