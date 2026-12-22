// 팀 구성하기 단계 연출(WebGL, 2026-12-22). 모두 1.25초에 절정(이때 팀 색이 바뀜), 5.2초에 끝
//  접전: 분홍·보라 기운이 양쪽에서 밀려와 번개를 튀기며 부딪히고 폭발 / 균형: 흰·먹빛 안개가 소용돌이치다 태극으로 맞물리고 물결이 번짐
//  우세: 금빛 햇살이 비스듬히 쏟아지고 빛 가루가 내려앉음 / 도전: 초록·호박색 불길이 아래에서 치솟아 폭발하고 불티가 날아오름
// mtgl({ k, x, y, onHit, onEnd }) → 화면 전체를 덮는 캔버스(누르는 것을 막지 않음)를 띄우고, 끝나면 캔버스와 그래픽 메모리를 모두 놓는다. WebGL2를 못 쓰면 null(부른 쪽에서 CSS 연출을 쓴다)
export const GL_HIT = 1.25, GL_LEN = 5.2;
const HEAD = `#version 300 es
precision highp float;
const float HIT=${GL_HIT.toFixed(3)},LEN=${GL_LEN.toFixed(3)};
uniform float T,U,EX,YB;uniform vec2 R,C;uniform vec3 A,B;`;
const VS = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
// 배경 층: 기운(연기 노이즈) · 번개 · 섬광 · 충격파 · 빛살
const FS1 = HEAD + `
out vec4 o;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return v;}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f)-.5;}
float jag(float x,float s){return n1(x*3.+s)+.5*n1(x*8.+s*1.7)+.28*n1(x*21.+s*2.3)+.14*n1(x*47.+s*3.1);}
void main(){
  vec2 p=(gl_FragCoord.xy-C)/U;float t=T,q=t-HIT,r=length(p);
  vec2 dir=p/(r+.001);float side=smoothstep(-.12,.12,p.x+jag(p.y*.8,3.)*.16);vec3 cs=mix(A,B,side),col=vec3(0);float veil=0.;
  float pre=clamp(t/HIT,0.,1.);`;
const FS2 = `
  float out_=smoothstep(LEN,LEN-1.4,t);col*=out_;veil*=out_;
  col=1.-exp(-col*1.25);col+=(h2(gl_FragCoord.xy+fract(t))-.5)/255.; // 띠 무늬 방지
  float a=clamp(veil+max(col.r,max(col.g,col.b))*.62,0.,1.);o=vec4(max(col,0.),a);
}`;
// 방사형 빛살(두 겹의 잡음을 반대로 돌려 겹침)
const RAY = `float ray(vec2 d,float q){float c=cos(q*.13),s=sin(q*.13);return pow(ns(mat2(c,s,-s,c)*d*6.5+20.)*ns(mat2(c,-s,s,c)*d*15.+50.),1.7)*3.4;}
float ln(float d,float w){return w/(abs(d)+w*.45);}
vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c)*p;}
`;
const BODY = {
close: `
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
    float fl=exp(-q*5.),R0=1.9*(1.-exp(-q*2.1));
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
`,
// 균형: 소리 없이 맞물리는 두 기운. 번쩍임 없이 은은한 빛과 물결만
even: `
  float a0=-1.5*exp(-t*1.1)-t*.42,tw=1.15/(r+.42),g=pre*pre*(3.-2.*pre);
  vec2 w=rot(p,a0+tw*(.35+g*1.25));float s2=smoothstep(-.16,.16,w.x+(fbm(w*2.2+3.)-.5)*.5);
  float a=fbm(w*2.1+vec2(0.,t*.12)),b=fbm(w*3.6+a*2.4-t*.1),m=pow(b,1.9)*2.4;
  float R1=q<0.?mix(2.4,.55,g):.55+q*.75,dn=q<0.?smoothstep(R1-.9,R1+.2,r)+smoothstep(.95,.1,r)*g*.7:exp(-q*.75)*smoothstep(R1+.8,R1-.5,r);
  vec3 li=mix(A,B*.75,s2);col+=li*m*dn*mix(1.15,.5,s2);veil=(q<0.?.74*smoothstep(0.,.6,t):.74*exp(-q*1.15))+.35*s2*dn*step(q,0.);
  // 태극: 바깥 원과 S자 선이 그려지며 천천히 돈다
  float on=smoothstep(.45,1.,pre)*exp(-max(q,0.)*.85),R=.36+.05*(1.-exp(-max(q,0.)*1.5));vec2 z=rot(p,-t*.55);
  float up=step(0.,z.y),c1=length(z-vec2(0.,R*.5)),c2=length(z+vec2(0.,R*.5)),ss=min(abs(c1-R*.5)+step(z.x,0.)*9.,abs(c2-R*.5)+step(0.,z.x)*9.);
  float L=ln(r-R,.0045)*.34+ln(ss,.004)*.28;L*=smoothstep(R*1.6,R*.98,r);
  float inb=step(r,R)*(c1<R*.11?0.:c2<R*.11?1.:c1<R*.5?1.:c2<R*.5?0.:step(z.x,0.));
  col+=vec3(.92,.96,1.)*L*on+A*smoothstep(R,R*.96,r)*inb*on*.34;veil+=step(r,R)*(1.-inb)*on*.3;
  if(q>0.){
    col+=vec3(1)*exp(-q*3.6)*(1.5*exp(-r*1.7)+.05)+A*exp(-r*4.5)*exp(-q*1.1)*.7;
    for(int i=0;i<4;i++){float d=q-float(i)*.26;if(d>0.){float R2=2.1*(1.-exp(-d*.95)),e=r-R2+(fbm(dir*1.4+d*.6)-.5)*.05;col+=vec3(.86,.92,1.)*(exp(-abs(e)*34.)*.75+exp(-abs(e)*7.)*.16)*exp(-d*1.25)*(1.-float(i)*.17);}}
    col+=vec3(1)*exp(-abs(p.y)*95.)*exp(-abs(p.x)*1.3)*exp(-q*1.5)*.8; // 수평선
    col+=A*ray(dir,q)*smoothstep(.05,.45,r)*exp(-r*1.5)*exp(-q*1.2)*(1.-exp(-q*5.))*.35;
  }`,
// 우세: 해가 떠오르고 왼쪽 위에서 비스듬한 햇살이 쏟아짐
lead: `
  float g=pre*pre,qq=max(q,0.);vec2 w=p*1.7+vec2(-t*.10,t*.05);float a=fbm(w+fbm(w*1.6+t*.12)),b=fbm(w*2.3+a*2.2);
  float lit=exp(-r*mix(4.5,1.15,smoothstep(0.,1.,pre)))*pre,cl=pow(b,2.)*2.6;
  veil=q<0.?.66*smoothstep(0.,.6,t):.66*exp(-q*1.5);
  col+=cs*cl*lit*1.25*(q<0.?1.:exp(-q*.75)*1.3);
  float sr=.05+.09*g; // 해
  col+=vec3(1.,.93,.72)*(exp(-r*r/(sr*sr*1.3))*g*2.2+exp(-r*mix(12.,7.,g))*g*1.0+exp(-r*2.6)*g*.4)*(q<0.?1.:exp(-q*1.25)*1.3);
  float ry=ray(dir,t*2.2);col+=mix(cs,vec3(1.,.95,.8),.45)*ry*smoothstep(.04,.3,r)*exp(-r*mix(2.6,.85,g))*g*(q<0.?.75:exp(-q*1.1)*1.7);
  if(q>0.){
    col+=vec3(1.,.96,.84)*exp(-q*6.5)*(2.3*exp(-r*1.2)+.35)+cs*exp(-q*3.6)*(1.5*exp(-r*.9)+.25);
    // 비스듬한 빛기둥
    vec2 sl=vec2(.86,.51);float u=dot(p,sl),v=dot(p,vec2(sl.y,-sl.x)),bm=ns(vec2(u*3.1+q*.16,1.))*ns(vec2(u*7.7-q*.22,6.));bm=smoothstep(.16,.62,bm)*(.65+.7*fbm(vec2(u*5.,v*1.3-q*.5)));
    col+=mix(vec3(1.,.86,.5),cs,.45)*bm*1.35*(1.-exp(-q*4.))*exp(-q*.72)*smoothstep(-2.4,.4,-v+.6);
    float R2=2.3*(1.-exp(-q*1.5)),e=r-R2;col+=vec3(1.,.88,.6)*(exp(-abs(e)*18.)*.8+exp(-max(-e,0.)*3.)*step(e,0.)*.16)*exp(-q*2.);
    // 렌즈에 맺힌 빛 방울
    vec2 ax=vec2(-.62,-.78);for(int i=0;i<5;i++){float f=float(i),k=.32+f*.33,z=.045+.05*h1(f+3.);float d=length(p-ax*k*(1.+q*.10));col+=mix(A,B,h1(f))*(smoothstep(z,z*.86,d)*.13+exp(-abs(d-z)*90.)*.2)*exp(-q*1.5);}
    float hl=exp(-abs(p.y)*30.)*exp(-abs(p.x)*1.5)*exp(-q*2.6);col+=vec3(1.,.9,.65)*hl*.9;
  }`,
// 도전: 화면 아래에서 치솟는 불길 → 불기둥 폭발 → 잦아듦
chal: `
  float qq=max(q,0.),y=p.y-YB,full=-YB+.9;
  float H=q<0.?mix(.1,1.,pre*pre)*full*(.62+.5*smoothstep(0.,EX,abs(p.x))):full*(.12+1.0*exp(-q*1.15));
  float sp=t*2.1;vec2 w=vec2(p.x*3.6,y*1.05-sp);float wa=fbm(w*.7+vec2(0.,-sp*.3)),n=fbm(w+vec2(wa*1.7-.8,0.)),n2=fbm(vec2(p.x*9.+n*2.6-1.3,y*2.3-sp*2.1));n2=1.-abs(n2*2.-1.);
  float hy=y/H,f=n*1.0+n2*.42-hy*.92-.10,heat=smoothstep(.06,.95,f)*smoothstep(0.,.3,t);
  float lick=smoothstep(.03,.30,f)-smoothstep(.18,.55,f);lick*=smoothstep(0.,.3,t)*(.35+1.0*n2*n);
  vec3 hot=mix(vec3(1.,.66,.16),cs*1.2+vec3(.18,.14,0.),.45);
  float die=q<0.?1.:exp(-q*.9);
  col+=(cs*lick*.62+cs*heat*.95*(.45+n2)+hot*pow(heat,2.2)*1.25*(.35+n2)+vec3(1.,.85,.5)*pow(heat,5.)*.8)*die;
  veil=q<0.?.74*smoothstep(0.,.5,t):.74*exp(-q*1.5);
  col+=vec3(1.,.72,.3)*exp(-r*mix(9.,4.,pre))*pre*pre*(q<0.?1.1:exp(-q*1.6)*1.5);
  if(q>0.){
    col+=vec3(1.,.93,.74)*exp(-q*10.)*(2.3*exp(-r*1.6)+.12)+mix(cs,vec3(1.,.6,.18),.5)*exp(-q*4.4)*(1.7*exp(-r*1.4)+.12);
    // 불덩이: 겉은 찢어지고 속은 식어 연기가 됨
    float R0=1.55*(1.-exp(-q*2.4));vec2 w2=p*3./(.6+q*.8)+vec2(0.,-q*1.1);float a=fbm(w2+fbm(w2*1.4-q)),b=fbm(w2*2.1+a*2.8);
    float d=r-R0+(a-.5)*.75,sh=smoothstep(.12,-.05,d)*smoothstep(-.95,-.05,d+q*.25),fr=sh*pow(b,1.4)*2.6*exp(-q*1.9);
    col+=cs*fr*1.1+vec3(1.,.75,.35)*pow(fr,1.8)*.9;
    // 불기둥
    float px=p.x+(fbm(vec2(p.y*2.2-q*5.,3.))-.5)*.34,pw=.10+.16*exp(-q*2.);float pl=exp(-pow(abs(px)/pw,1.6))*(.45+1.1*fbm(vec2(px*9.,p.y*2.6-q*7.)))*exp(-q*1.9)*(1.-exp(-q*22.));
    col+=mix(vec3(1.,.82,.45),cs,.3)*pl*1.5;
    col+=mix(cs,vec3(1.,.85,.5),.5)*ray(dir,q)*smoothstep(.05,.3,r)*exp(-r*1.3)*exp(-q*1.6)*(1.-exp(-q*9.));
    float e=r-2.*(1.-exp(-q*2.6))+(fbm(dir*2.2+q*2.)-.5)*.22;col+=vec3(1.,.84,.5)*exp(-abs(e)*20.)*exp(-q*2.8)*1.3;
  }`,
};
const FS = (k) => FS1.replace('void main(){', RAY + 'void main(){') + '{' + BODY[k] + '}' + FS2;
// 불티 층: 움직이는 방향으로 늘어나는 입자(위치는 전부 그래픽카드에서 계산)
const PV = HEAD + `
in vec2 p;in vec4 s;in vec2 z;out vec2 v;out vec4 c;
#define KIND KINDNO
vec2 at(float t){
  if(z.x<.5){
    if(KIND==3){float y=fract(s.y+t*(.35+s.z*.55));return vec2((s.x*2.-1.)*EX*1.1+sin(t*(2.+s.w*3.)+s.y*30.)*.05,YB+y*(.4-YB)*1.1*clamp(t/HIT+.25,0.,1.));}
    if(KIND==1){float k=clamp(t/HIT,0.,1.),R=mix(EX*(.6+s.y*1.2),.10+s.y*.5,k*k*(3.-2.*k)),th=s.x*6.2832+t*(1.2+.6*s.z)+k*2.2;return vec2(cos(th),sin(th))*R;}
    float side=s.x<.5?-1.:1.,d=s.y*.5,k=clamp((t-d)/(HIT-d),0.,1.);k=k*k*k;vec2 a=vec2(side*EX*(1.05+s.z*.5),(s.w-.5)*2.6);a=mix(a,vec2(0),k);float w=(1.-k)*k*2.2*(s.z-.5);return a+vec2(-a.y,a.x)*w+(vec2(s.z,s.w)-.5)*.16*k;}
  float q=max(t-HIT,0.),th=s.x*6.2832;
  if(KIND==1){float R=.10+s.y*.5+(.25+s.z*1.1)*(1.-exp(-q*.9)),a=th+HIT*(1.2+.6*s.z)+2.2+(.9+.5*s.z)*(1.-exp(-q*.8));return vec2(cos(a),sin(a))*R+vec2(0.,(s.w-.4)*.10*q);}
  float sp=(.35+pow(s.y,2.2)*4.6),dr=1.6+s.z*1.8;vec2 a=vec2(cos(th),sin(th))*sp*(1.-exp(-q*dr))/dr;
  a+=vec2(sin(q*(1.+s.w*2.)+s.x*40.),cos(q*(1.2+s.z)+s.w*30.))*.045*q;
  if(KIND==2){a.y-=(.05+s.w*.10)*q*q*.8;a.x+=.05*q*q*s.z;}else if(KIND==3){a.y+=(.10+s.w*.34)*q*q*.55+.12*q;a.x+=sin(q*(3.+s.z*4.)+s.w*40.)*.05*q;}else a.y+=(s.w-.62)*.10*q*q;return a;}
void main(){
  float q=T-HIT;bool pr=z.x<.5;float life=pr?smoothstep(s.y*.5,s.y*.5+.2,T)*step(q,0.)*smoothstep(HIT,HIT-.22-s.x*.12,T):step(0.,q)*exp(-q*(.55+s.z*1.1))*(.65+.35*sin(T*(9.+s.w*22.)+s.x*50.));
  vec2 a=at(T),b=at(T-.028),d=a-b;float l=length(d);vec2 u=l>1e-5?d/l:vec2(1,0),n=vec2(-u.y,u.x);float w=z.y*(pr?.8:1.);
  vec2 g=a+u*(p.x*(l*.5+w))-u*l*.5+n*p.y*w;if(life<.01||l>.3)g=vec2(99);
  v=p;vec3 h=pr&&KIND!=3?(s.x<.5?A:B):(a.x<0.?A:B);if(KIND==3)h=mix(h,vec3(1.,.72,.3),.45);if(KIND==2)h=mix(h,vec3(1.,.9,.62),.35);if(KIND==1)h=mix(h,vec3(.8,.86,1.),.6);c=vec4(mix(h,vec3(1),pr?.35:.25+.6*exp(-max(q,0.)*2.4)),life*smoothstep(LEN,LEN-1.2,T));
  gl_Position=vec4((g*U+C)/R*2.-1.,0.,1.);}`;
const PF = `#version 300 es
precision highp float;in vec2 v;in vec4 c;out vec4 o;void main(){float d=length(v),g=pow(max(0.,1.-d),2.2)+.9*smoothstep(.35,0.,d);o=vec4(c.rgb*g*c.a,g*c.a*.25);}`;
const rgb = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 1.6); // 겹쳐도 색이 하얗게 뜨지 않게 조금 진하게

function build(cv, k) {
  const [kn, colA, colB] = KIND[k];
  const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance' }); if (!gl) return null;
  const prog = (vs, fs) => { const P = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(P, s); }
    gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getAttachedShaders(P).map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(P)); return { P, u: (n) => gl.getUniformLocation(P, n), a: (n) => gl.getAttribLocation(P, n) }; };
  const bg = prog(VS, FS(k)), pt = prog(PV.replace('KINDNO', kn), PF), quad = gl.createBuffer(), inst = gl.createBuffer(), N = innerWidth < 760 ? 1100 : 2600, D = new Float32Array(N * 6);
  for (let i = 0; i < N; i++) { const pre = i < N * 0.3; D.set([Math.random(), Math.random(), Math.random(), Math.random(), pre ? 0 : 1, (0.004 + Math.random() ** 4 * 0.011) * (innerWidth < 760 ? 1.6 : 1)], i * 6); }
  gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, D, gl.STATIC_DRAW);
  const vao = (pr, ins) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(pr.a('p')); gl.vertexAttribPointer(pr.a('p'), 2, gl.FLOAT, false, 0, 0);
    if (ins) { gl.bindBuffer(gl.ARRAY_BUFFER, inst); [['s', 4, 0], ['z', 2, 16]].forEach(([n, c, o]) => { const l = pr.a(n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 24, o); gl.vertexAttribDivisor(l, 1); }); } return v; };
  const v1 = vao(bg), v2 = vao(pt, true), A = rgb(colA), B = rgb(colB);
  const U = [bg, pt].map((x) => Object.fromEntries(['T', 'U', 'EX', 'YB', 'R', 'C', 'A', 'B'].map((n) => [n, x.u(n)])));
  return { gl, draw(t, x, y) {
    const w = cv.width, h = cv.height, k = w / cv.clientWidth, un = Math.max(w * 0.5, h * 0.42), cx = x * k, cy = h - y * k;
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    [bg, pt].forEach((pr, i) => { const u = U[i]; gl.useProgram(pr.P); gl.uniform1f(u.T, t); gl.uniform1f(u.U, un); gl.uniform1f(u.EX, (w * 0.5) / un); gl.uniform1f(u.YB, -cy / un); gl.uniform2f(u.R, w, h); gl.uniform2f(u.C, cx, cy); gl.uniform3fv(u.A, A); gl.uniform3fv(u.B, B);
      if (i) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(v2); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N); } else { gl.disable(gl.BLEND); gl.bindVertexArray(v1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } });
  } };
}
const KIND = { close: [0, '#ff62ae', '#8b45ff'], even: [1, '#eef3ff', '#5f6b86'], lead: [2, '#ffb84d', '#ff9048'], chal: [3, '#4fdc7c', '#ff8a3c'] }; // 단계: [입자 움직임, 블루 쪽 색, 레드 쪽 색]
export function mtgl({ k = 'close', x, y, onHit, onEnd, at = null }) {
  const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:40;pointer-events:none'; cv.setAttribute('aria-hidden', 'true');
  let g; try { g = build(cv, k); } catch (e) { console.warn('[mtgl]', e); } if (!g) return null;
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
