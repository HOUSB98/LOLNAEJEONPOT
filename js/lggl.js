// 로그인 화면 WebGL(2026-12-22): 노을 진 호수와 산 → (PIN이 맞으면) 창이 빛 가루로 흩어지고 구름을 뚫고 올라 → 지구 가장자리와 은하수가 보이는 우주
// 화면에 고정된 캔버스(.lg-cv): ① 풍경(절반 해상도 그림으로) ② 풍경 + 또렷한 별 ④ 빛 가루
// 로그인 창 안의 캔버스(.lg-gv): ③ 유리 조각(창·이름 칸·아이콘·입력 칸·버튼: 뒤 풍경이 비치고 굴절됨). 창과 한 몸이라 스크롤해도 글자와 어긋나지 않는다
//   비치는 풍경은 ①을 작게(256칸) 그려 비동기로 읽어 온 것을 쓴다(그래픽 문맥 두 개가 그림을 바로 나눠 쓸 수 없음). 스크롤하는 동안은 두 캔버스 모두 쉰다
// 글자·입력·버튼 동작은 전부 원래 화면 요소(js/login.js) 그대로이고, 여기서는 그 요소들의 위치를 읽어 뒤에 유리만 그린다. WebGL2를 못 쓰거나 느리면 null/자동 종료 → 예전 CSS 하늘
import { LANE_COLOR } from './core.js';
export const LG_RISE = [1.15, 3.75], LG_REVEAL = 3.95, LG_END = 4.8; // 초: 상승 시작·끝, 홈이 드러나기 시작, 끝
const N = `
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return v;}
float hor(float x,float H){return mix(.205,.30,smoothstep(.3,1.,H))-.30*smoothstep(.25,1.,H)*x*x;}`;
const TOP = `#version 300 es
precision highp float;
uniform float T,H,W;uniform vec2 R;`; // YS: 비칠 풍경을 가로세로가 다른 작은 그림에 담을 때의 세로 배율
const VS = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
// ① 풍경. 알파 = 별이 보일 정도
const SCENE = TOP + N + `
uniform float YS;out vec4 o;
float ridge(float x,float s,float f){float v=0.,a=.55;x=x*f+s;for(int i=0;i<4;i++){float n=1.-abs(ns(vec2(x,s))*2.-1.);v+=a*n*n;x=x*2.07+3.1;a*=.46;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy*vec2(1.,YS)/R;float asp=R.x/R.y,x=(uv.x-.5)*asp,y=uv.y,m=H*2.1,sx=.21*asp;
  float lk=.098-m*1.25,wet=0.,dd=0.;
  if(y<lk){dd=lk-y;float z=dd*7.+.10;y=lk+dd*.92+(fbm(vec2(x*5./z,1.6/z+T*.10))-.5)*(.012+dd*.30);wet=1.;}
  float cur=smoothstep(.25,1.,H),yh=hor(x,H),th=mix(1.,.10,smoothstep(.06,.92,H)),e=(y-yh)/th;
  // 하늘 색: 지평선의 금빛 → 장미 → 보라 → 남색 → 검정
  vec3 c=vec3(1.,.66,.33);c=mix(c,vec3(.95,.41,.27),smoothstep(0.,.13,e));c=mix(c,vec3(.62,.24,.35),smoothstep(.09,.30,e));c=mix(c,vec3(.27,.16,.37),smoothstep(.24,.50,e));c=mix(c,vec3(.075,.095,.225),smoothstep(.42,.86,e));c=mix(c,vec3(.010,.014,.040),smoothstep(.8,1.9,e));
  c=mix(c,c*vec3(.72,.80,1.),smoothstep(0.,asp,abs(x-sx))*.6);
  vec2 sv=vec2(x-sx,(y-yh)*mix(1.5,3.2,cur));float ds=length(sv);
  c+=vec3(1.,.50,.18)*exp(-ds*mix(3.2,5.,cur))*.42+vec3(1.,.80,.48)*exp(-ds*mix(11.,16.,cur))*.6;
  c+=vec3(.16,.42,1.)*exp(-pow((e-.95)/.62,2.))*cur*.75*exp(-abs(x-sx)*.55); // 대기의 푸른 띠
  float vis=smoothstep(.42,1.05,e);
  // 노을 구름: 머리 위로 펼쳐진 면을 원근으로, 해 쪽을 한 번 더 재서 가장자리를 밝힘
  float cf=1.-smoothstep(.16,.34,H);
  if(cf>0.&&y>yh-.02){
    float q=y-yh+.115;vec2 cu=vec2(x*.62/q,.55/q+H*5.)+vec2(T*.010,0.);float w=fbm(cu*1.3+T*.006);
    float a=fbm(cu*vec2(1.1,2.5)+w*1.2),b=fbm((cu+vec2((sx-x)*.22,.13))*vec2(1.1,2.5)+w*1.2);
    float d=smoothstep(.44,.80,a),li=clamp((a-b)*3.4+.42,0.,1.),far=exp(-e*2.3);
    vec3 cc=mix(vec3(.17,.11,.24),mix(vec3(.93,.44,.46),vec3(1.,.70,.40),far),li*(.30+.75*far));cc+=vec3(1.,.55,.25)*exp(-ds*3.4)*.38*li;
    float al=d*(.92-.38*smoothstep(.3,1.,e))*smoothstep(-.02,.05,y-yh)*cf;c=mix(c,cc,al);vis*=1.-al;
  }
  // 산 다섯 겹: 멀수록 노을빛 안개에 잠긴다
  if(H<.42){for(int i=0;i<5;i++){float f=float(i),k=f/4.,b=.212-f*.021-m*(.62+f*.17)+ridge(x+f*3.7+(sx*.05),f*11.3+2.,mix(1.5,2.5,k))*mix(.085,.115,k)*(.55+.45*smoothstep(.0,.75,abs(x-sx*.7)));
    float in_=smoothstep(b+.0016,b-.0016,y);if(in_>0.){float dp=clamp((b-y)/.10,0.,1.);vec3 hz=mix(vec3(.80,.36,.30),vec3(.42,.20,.34),clamp(abs(x-sx)*1.1,0.,1.));
      vec3 mc=mix(hz,vec3(.020,.020,.045),mix(.30,1.,pow(k,.62)));mc=mix(mc,hz,dp*(1.-k)*.55);mc+=vec3(1.,.55,.28)*exp(-abs(b-y)*260.)*(1.-k)*.30*exp(-abs(x-sx)*1.5);c=mix(c,mc,in_);vis*=1.-in_;}}
    if(wet>.5){float fr=mix(.80,.46,clamp(dd*7.,0.,1.));c*=vec3(fr*.92,fr*.90,fr);float gl=pow(ns(vec2(x*60.,dd*900./(dd*9.+.35)+T*1.6)),7.);c+=vec3(1.,.66,.36)*gl*exp(-abs(x-sx)*4.5)*.9*smoothstep(0.,.012,dd);c+=vec3(1.,.7,.45)*exp(-dd*300.)*.16;vis*=.18;}}
  // 지구: 휘어진 지평선 아래의 바다·구름·도시 불빛
  float pl=smoothstep(.20,.42,H);
  if(pl>0.){float g=yh-y,in_=smoothstep(-.0015,.0015,g)*pl;if(in_>0.){vec2 su=vec2(x*.9/(g+.10),.42/(g+.10));su+=vec2(T*.01,H*1.4);float cl=smoothstep(.46,.82,fbm(su*vec2(1.6,2.4)+fbm(su*1.2)));
    float lit=exp(-g*13.)*exp(-abs(x-sx)*1.7);vec3 s=vec3(.010,.022,.055)+vec3(.05,.08,.15)*cl*exp(-g*3.)+vec3(1.,.50,.22)*lit*(.30+1.1*cl);
    vec2 ci=su*26.;float ct=smoothstep(.56,.80,ns(su*2.1+4.))*step(.80,h2(floor(ci)))*exp(-dot(fract(ci)-.5,fract(ci)-.5)*16.);s+=vec3(1.,.74,.38)*ct*(1.-cl)*.75*smoothstep(.02,.10,g);
    s+=vec3(.20,.48,1.)*exp(-g*34.)*.55*exp(-abs(x-sx)*.7);c=mix(c,s,in_);vis*=1.-in_;}}
  // 은하수
  float sp=smoothstep(.40,.95,H)*smoothstep(1.0,2.6,e)+.10*smoothstep(.7,1.2,e)*(1.-smoothstep(0.,.3,H));
  if(sp>0.){vec2 g=vec2(x,y-.66+(1.-H)*.5);g=mat2(.86,.51,-.51,.86)*g;float w=fbm(g*2.3+3.),bd=exp(-pow((g.y+(w-.5)*.24)/.17,2.)),n=fbm(g*4.2+w*2.1),du=smoothstep(.40,.72,fbm(g*vec2(3.1,7.)+w*1.6+9.));
    vec3 mw=mix(vec3(.16,.28,.85),vec3(.86,.36,.78),smoothstep(.34,.64,n));mw=mix(mw,vec3(1.,.82,.62),exp(-dot(g*vec2(1.4,5.),g*vec2(1.4,5.)))*.8);
    c+=mw*bd*(.22+2.5*n*n)*(1.-du*.86)*sp*1.15+vec3(.16,.09,.42)*pow(w,2.)*sp*.7;vis+=bd*sp*.35;}
  // 구름을 뚫는 순간
  float ms=smoothstep(.05,.17,H)*(1.-smoothstep(.24,.44,H));
  if(ms>0.){float a=fbm(vec2(x*2.1,y*1.1+H*9.)),b=fbm(vec2(x*3.6+a*1.4,y*1.3+H*15.));float d=clamp(ms*(.35+1.25*smoothstep(.30,.72,b)),0.,1.);c=mix(c,mix(vec3(.34,.20,.34),vec3(1.,.70,.58),b*b*1.7),d*.94);vis*=1.-d;}
  c*=1.-.30*pow(length((uv-.5)*vec2(1.05,1.)),2.4);
  o=vec4(max(c,0.)+(h2(gl_FragCoord.xy+T)-.5)/200.,clamp(vis,0.,1.));
}`;
// ② 풍경 그림 + 별 · 별똥별 · 마지막에 지구 가장자리로 솟는 햇살
const SKY = TOP + N + `
uniform sampler2D S;out vec4 o;
vec3 star(vec2 p,float n,float th,float sz){vec2 g=p*n,i=floor(g),f=fract(g)-.5;float h=h2(i+n);if(h<th)return vec3(0);float k=(h-th)/(1.-th),h3=h2(i*1.7+n+5.);vec2 q=(f-(vec2(h3,h2(i+9.1))-.5)*.7)/n*R.y;q.y/=1.+W*26.;float b=pow(k,3.2)*.95+.16,d=length(q),r=sz*(.55+k*k*1.2);
  float tw=.72+.28*sin(T*(1.2+h3*3.)+h*90.);float v=(smoothstep(r+.9,r-.4,d)+exp(-d/(r*2.2))*.30*k)*b*tw/(1.+W*1.6);if(k>.93)v+=(exp(-abs(q.x)*2.2-abs(q.y)*.22)+exp(-abs(q.y)*2.2-abs(q.x)*.22))*.42*tw*(1.-min(1.,W*3.));
  return mix(vec3(1.,.84,.66),vec3(.72,.84,1.),h3)*v;}
void main(){
  vec2 uv=gl_FragCoord.xy/R;float asp=R.x/R.y;vec4 s=texture(S,uv);vec3 c=s.rgb;vec2 p=vec2((uv.x-.5)*asp,uv.y+H*1.5);float px=max(1.,R.y/900.);
  if(s.a>.01){vec3 st=star(p,34.,.66,.80*px)+star(p*vec2(1.,1.)+vec2(3.1,H*.5),17.,.70,1.05*px);if(H>.4)st+=star(p+vec2(7.7,H*.2),70.,.55,.6*px)*.75*smoothstep(.4,.8,H);c+=st*s.a;}
  float cy=floor(T/7.),ft=fract(T/7.)*7.;if(ft<.9&&H<.02&&cy>0.){vec2 a=vec2((h1(cy)-.5)*asp*.9,.80+.17*h1(cy+3.)),v=normalize(vec2(h1(cy+7.)>.5?1.:-1.,-.42)),q=vec2(p.x,uv.y)-a-v*ft*.62;float al=dot(q,v),pe=abs(dot(q,vec2(-v.y,v.x)));c+=vec3(1.,.93,.82)*exp(-pe*R.y*.75)*smoothstep(-.17,0.,al)*step(al,0.)*sin(ft/.9*3.14)*s.a*.95;}
  float g=smoothstep(.84,1.,H);if(g>0.){float sx=.21*asp;vec2 q=vec2(p.x-sx,uv.y-hor(sx,H)-.004);float d=length(q),an=atan(q.y,q.x);c+=g*(vec3(1.,.93,.82)*(exp(-d*52.)*1.6+exp(-d*13.)*.32)+vec3(1.,.72,.42)*exp(-d*3.6)*.30+vec3(1.,.86,.66)*exp(-abs(q.y)*150.)*exp(-abs(q.x)*3.)*.75+vec3(1.,.8,.6)*pow(ns(vec2(an*9.,1.))*ns(vec2(an*21.,4.)),2.2)*exp(-d*4.4)*2.);}
  o=vec4(c+(h2(gl_FragCoord.xy*1.3+T)-.5)/255.,1.);
}`;
// ③ 유리 조각
const GV = TOP + `
in vec2 p;in vec4 a,b,c;in vec2 d;out vec2 l;flat out vec4 A,B,C;flat out vec2 D;uniform vec2 O,RC;void main(){float pad=B.w;A=a;B=b;C=c;D=d;l=p*(a.zw+(b.w<.5?16.:20.));vec2 g=(a.xy+l-O)/RC*2.-1.;gl_Position=vec4(g,0.,1.);}`.replace('float pad=B.w;', '');
const GF = TOP + N + `
in vec2 l;flat in vec4 A,B,C;flat in vec2 D;uniform sampler2D S;uniform vec2 M,O,OB;uniform float DS,PX;out vec4 o;
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float seg(vec2 p,vec2 a,vec2 b,float r){vec2 v=b-a,w=p-a;return length(w-v*clamp(dot(w,v)/dot(v,v),0.,1.))-r;}
vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x+s*p.y,c*p.y-s*p.x);}
float blade(vec2 p,vec2 a,vec2 b,vec2 c,float w){float d=9.;vec2 q=a;for(int i=1;i<=7;i++){float t=float(i)/7.;vec2 n=mix(mix(a,b,t),mix(b,c,t),t);d=min(d,seg(p,q,n,w*(1.-t*.92)));q=n;}return d;}
float icon(vec2 p,float k){ // 24칸 모눈을 -1~1로
  if(k<.5){vec2 q=rot(p,.7854);float bl=max(box(q-vec2(0.,.26),vec2(.135,.70),.02),(abs(q.x)*1.5+q.y)-.98);return min(min(bl,box(q+vec2(0.,.46),vec2(.36,.062),.05)),min(box(q+vec2(0.,.68),vec2(.068,.20),.04),length(q+vec2(0.,.93))-.115));}
  if(k<1.5)return min(blade(p,vec2(.0,-.82),vec2(-.04,.1),vec2(.20,.88),.17),min(blade(p,vec2(-.14,-.82),vec2(-.22,-.05),vec2(-.80,.24),.15),blade(p,vec2(.16,-.82),vec2(.26,-.02),vec2(.80,.40),.15)));
  if(k<2.5)return min(seg(p,vec2(-.78,-.80),vec2(.16,.16),.075),min(length(p-vec2(.38,.38))-.30,min(seg(p,vec2(.0,.36),vec2(.12,.04),.05),seg(p,vec2(.36,.0),vec2(.04,.12),.05))));
  if(k<3.5){vec2 q=rot(p,.7854);float bw=max(abs(length(q-vec2(0.,-.62))-1.04)-.075,-(q.y-.02));bw=max(bw,abs(q.x)-.86);float st=min(seg(q,vec2(-.82,.03),vec2(0.,-.22),.028),seg(q,vec2(.82,.03),vec2(0.,-.22),.028));float ar=min(seg(q,vec2(0.,-.95),vec2(0.,.80),.05),max(abs(q.x)*1.2+q.y-1.02,.62-q.y));return min(bw,min(st,ar));}
  return min(box(p,vec2(.235,.76),.09),box(p,vec2(.76,.235),.09));}
vec3 bg(vec2 uv,float lod){return textureLod(S,uv,max(0.,lod-1.9)).rgb;}
void main(){
  vec2 F=gl_FragCoord.xy+O;float k=B.w,al=C.z;vec2 b=A.zw,uv=(gl_FragCoord.xy+OB)/R;float rad=D.x,d=box(l,b,rad);vec2 e=vec2(.8,0.),n=normalize(vec2(box(l+e.xy,b,rad)-box(l-e.xy,b,rad),box(l+e.yx,b,rad)-box(l-e.yx,b,rad))+1e-5);
  vec2 tl=M-F;float ml=exp(-dot(tl,tl)/(PX*PX*52000.)),up=.5+.5*n.y,aim=max(0.,dot(n,normalize(tl+1e-3)));
  float in_=smoothstep(.7*PX,-.7*PX,d),rim=smoothstep(1.7*PX,0.,abs(d+.9*PX)),on=C.x,hv=C.y;vec3 L=B.rgb,c=vec3(0);float a=0.;
  if(k<.5){ // 창: 두꺼운 유리판. 가장자리는 렌즈처럼 휘고 색이 살짝 갈라진다
    float ed=smoothstep(-30.*PX,0.,d);ed*=ed;vec2 of=-n*ed*.052*vec2(R.y/R.x,1.);
    vec3 f=vec3(bg(uv+of*1.12,3.6-ed*2.6).r,bg(uv+of,3.6-ed*2.6).g,bg(uv+of*.88,3.6-ed*2.6).b);
    c=f*mix(.40,.92,ed)+mix(vec3(.018,.020,.046),vec3(0.),ed);
    float sh=smoothstep(.55,.0,abs(fract((l.x+l.y*.62)/(b.x*2.6)+.16)-.42));c+=vec3(1.,.90,.80)*sh*.018;
    c+=vec3(1.,.82,.60)*ml*.055+(h2(gl_FragCoord.xy)-.5)*.010;
    c+=vec3(1.,.90,.76)*rim*(.12+.42*up+.60*aim*ml+.30*pow(max(0.,sin(atan(l.y/b.y,l.x/b.x)-T*.35)),14.));c+=vec3(1.,.75,.5)*ed*.05;
    a=in_*.985;o=vec4(c*in_,a);
  }else if(k<1.5){ // 이름 칸
    float ed=smoothstep(-9.*PX,0.,d);vec2 of=-n*ed*ed*.016;vec3 f=bg(uv+of,2.6);float x=l.x/b.x*.5+.5,y=l.y/b.y*.5+.5;
    vec3 G=vec3(1.,.80,.46),K=mix(L,G,on);c=f*(.34+.12*hv)+vec3(.030,.034,.062);c+=K*(.055+.10*hv+.17*on)*pow(1.-x,1.5)+K*on*.055;
    c+=vec3(1)*.045*smoothstep(.35,1.,y)*(1.+hv);float sw=x+y*.22-1.4+fract(T*.16+C.w)*3.4*step(.5,on);c+=vec3(1.,.93,.75)*exp(-sw*sw*46.)*.13*on;
    float ang=atan(l.y/b.y,l.x/b.x),fl=pow(.5+.5*sin(ang-T*1.7+C.w*6.),7.);
    c+=mix(vec3(1),K,.62)*rim*(.10+.16*up+.42*hv+.55*on+.85*on*fl+.70*aim*ml);
    float bar=smoothstep(1.7*PX,.7*PX,abs(l.x+b.x-3.*PX))*smoothstep(b.y-7.*PX,b.y-14.*PX+hv*4.*PX,abs(l.y));c+=K*bar*(.75+.6*max(hv,on));
    a=in_*.96;float gw=exp(-max(d,0.)/(5.5*PX))*(1.-in_)*(on*.42+hv*.22)*smoothstep(20.*PX,9.*PX,d);o=vec4(c*in_+K*gw,max(a,gw*.35));
  }else if(k<2.5){ // 라인 아이콘: 보석처럼 모서리를 깎고 빛을 준 모양
    vec2 q=l/b.x/.66;float s=b.x*.66,i=icon(q,D.y)*s,E=.055;vec2 g=vec2(icon(q+vec2(E,0.),D.y)-icon(q-vec2(E,0.),D.y),icon(q+vec2(0.,E),D.y)-icon(q-vec2(0.,E),D.y))/(2.*E);
    vec3 G=vec3(1.,.82,.48),K=mix(L,G,on);float bv=smoothstep(-.13*s,0.,i);vec3 nn=normalize(vec3(g*bv*1.15,.72));vec3 ld=normalize(vec3(-.45+.5*sin(T*.7+C.w*6.),.78,.62));float df=max(0.,dot(nn,ld)),spc=pow(max(0.,dot(reflect(-ld,nn),vec3(0,0,1))),18.);
    float t=smoothstep(.65*PX,-.65*PX,d);c=K*(.10+.09*up+.10*hv+.16*on)*t+K*rim*(.30+.35*max(hv,on));a=t*.55;
    float gi=smoothstep(.75*PX,-.55*PX,i);vec3 mt=K*(.38+.85*df)+vec3(1)*spc*.85+vec3(1)*bv*max(0.,nn.y)*.20;if(D.y>1.5&&D.y<2.5)mt+=vec3(1.,.95,1.)*exp(-dot(q-vec2(.38,.38),q-vec2(.38,.38))*26.)*(.55+.35*sin(T*2.4+C.w*9.));
    float gl=exp(-max(i,0.)/(3.4*PX))*(.20+.30*max(hv,on));c+=K*gl*t*(1.-gi);c=mix(c,mt,gi);a=max(a,gi);o=vec4(c,a);
  }else if(k<3.5){ // 입력 칸: 안으로 파인 유리
    vec3 f=bg(uv+n*smoothstep(-10.*PX,0.,d)*.010,3.2);c=f*.20+vec3(.014,.016,.034);c*=1.-.45*smoothstep(-9.*PX,0.,d)*up;vec3 K=mix(vec3(1.,.82,.50),vec3(1.,.42,.34),hv);
    float ang=atan(l.y/b.y,l.x/b.x),fl=pow(.5+.5*sin(ang-T*1.5),5.);c+=mix(vec3(1.),K,max(on,hv))*rim*(.10+.20*(1.-up)+.45*on+.70*on*fl+.7*hv+.5*aim*ml);c+=K*on*.030;
    a=in_*.96;float gw=exp(-max(d,0.)/(6.*PX))*(1.-in_)*max(on,hv)*.36*smoothstep(20.*PX,9.*PX,d);o=vec4(c*in_+K*gw,max(a,gw*.3));
  }else{ // 들어가기: 녹은 금이 천천히 흐른다
    vec2 q=l/b.y;float w=ns(q*.55+vec2(T*.14,-T*.06)),f=ns(vec2(q.x*.45+w*1.6-T*.10,q.y*.9+w*1.3)),bv=smoothstep(-12.*PX,0.,d);float sp=pow(.5+.5*sin(f*7.+w*4.+q.y*.8),9.);
    c=mix(vec3(.80,.57,.26),vec3(1.,.84,.54),smoothstep(.1,.9,f)*.8+.28*l.y/b.y+.12);c+=vec3(1.,.96,.82)*sp*.20;c=mix(c,c*(.55+.85*up),bv);c+=vec3(1.,.96,.84)*rim*(.35+.65*up+.5*aim*ml);
    float sw=l.x/b.x-1.6+fract(T*.22)*5.;c+=vec3(1.,.98,.9)*exp(-sw*sw*14.)*(.22+.2*hv);c*=1.+.14*hv;float ds=1.-on;c=mix(c,vec3(dot(c,vec3(.33)))*vec3(.42,.41,.45),ds*.86);
    a=in_;float gw=exp(-max(d,0.)/(9.*PX))*(1.-in_)*(.34+.25*hv)*on*smoothstep(20.*PX,6.*PX,d);o=vec4(c*in_+vec3(1.,.68,.30)*gw,max(a,gw*.3));
  }
  o*=al;
  if(DS>0.){vec2 g=F/PX;float z=F.y/R.y*.80+fbm(g*.010)*.26+ns(g*.16)*.10+h2(floor(g*.45))*.16,t=DS*1.5-.10,kp=smoothstep(t-.02,t+.05,z),eg=exp(-abs(z-t-.02)*20.);o=o*kp+vec4(mix(vec3(1.,.55,.22),vec3(1.,.90,.66),eg)*eg*o.a*(.35+1.1*pow(h2(floor(g*.45)+3.),3.))*step(k,.5),0.);}
}`;
// ④ 창이 흩어진 빛 가루: 떠올라 하늘로
const PV = TOP + `
in vec2 p;in vec4 s;uniform vec4 Q;uniform float G,PX;out vec2 v;out vec4 c;
vec2 at(float t){vec2 a=Q.xy+(s.xy*2.-1.)*Q.zw;float u=max(t,0.);a.y+=(26.*u+(120.+s.z*420.)*u*u)*PX;a.x+=(sin(u*(1.4+s.w*2.4)+s.x*40.)*(14.+34.*s.z)*u+(s.x-.5)*90.*u*u)*PX;return a;}
void main(){float st=.06+(1.-s.y)*.10+s.w*.62,t=G-st,lf=step(0.,t)*smoothstep(0.,.14,t)*exp(-t*(.75+s.z*1.1))*(.6+.4*sin(T*(8.+s.z*16.)+s.x*60.));vec2 a=at(t),d=a-at(t-.030);float le=length(d);vec2 u=le>.01?d/le:vec2(0.,1.),n=vec2(-u.y,u.x);float w=(.8+pow(s.z*s.w,2.)*4.6)*PX*1.7;
  vec2 g=a+u*(p.y*(le*.5+w))+n*p.x*w;if(lf<.01)g=vec2(-1e4);v=p;c=vec4(mix(vec3(1.,.70,.36),vec3(1.,.95,.86),s.w),lf);gl_Position=vec4(g/R*2.-1.,0.,1.);}`;
const PF = `#version 300 es
precision highp float;in vec2 v;in vec4 c;out vec4 o;void main(){float d=length(v),g=pow(max(0.,1.-d),2.)+.8*smoothstep(.4,0.,d);o=vec4(c.rgb*g*c.a,0.);}`;
const hex = (h) => { const m = /^#([0-9a-f]{6})$/i.exec(h); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255) : [0.8, 0.8, 0.9]; };
const ease = (x) => (x < 0.5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2), clamp = (x) => Math.min(1, Math.max(0, x));

// box: #np-login. at: 시험용으로 한 장면만 { t, go } · onDrop: 느려서 그만둘 때
export function lgGL(box, { onDrop, at = null } = {}) {
  const host = box.querySelector('.lg-sky'), cel = box.querySelector('.lg-card'), [cv, gv] = ['lg-cv', 'lg-gv'].map((c) => { const e = document.createElement('canvas'); e.className = c; e.setAttribute('aria-hidden', 'true'); return e; });
  let gl, g2; const free = () => [gl, g2].forEach((x) => x?.getExtension('WEBGL_lose_context')?.loseContext());
  try { const o = { antialias: false, depth: false, powerPreference: 'high-performance' }; gl = cv.getContext('webgl2', { ...o, alpha: false }); g2 = gl && gv.getContext('webgl2', { ...o, alpha: true, premultipliedAlpha: true }); } catch {} if (!g2 || !host || !cel) { free(); return null; }
  const prog = (gl, vs, fs) => { const P = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(P, s); } gl.linkProgram(P); return P; };
  const CX = [gl, gl, g2, gl]; let P; try { P = [prog(gl, VS, SCENE), prog(gl, VS, SKY), prog(g2, GV, GF), prog(gl, PV, PF)]; for (const [i, x] of P.entries()) { const gl = CX[i]; if (!gl.getProgramParameter(x, gl.LINK_STATUS)) throw new Error(gl.getAttachedShaders(x).map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(x)); } } catch (e) { console.warn('[lggl]', e); free(); return null; }
  const U = P.map((x, i) => new Proxy({}, { get: (o, n) => (n in o ? o[n] : (o[n] = CX[i].getUniformLocation(x, n))) }));
  const [quad, quad2] = [gl, g2].map((gl) => { const q = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); return q; });
  const inst = g2.createBuffer(), dust = gl.createBuffer(), ND = innerWidth < 700 ? 700 : 1700, dd = new Float32Array(ND * 4).map(() => Math.random()); gl.bindBuffer(gl.ARRAY_BUFFER, dust); gl.bufferData(gl.ARRAY_BUFFER, dd, gl.STATIC_DRAW);
  const vao = (x, buf, at2, str, gl = CX[0]) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl === g2 ? quad2 : quad); const l = gl.getAttribLocation(x, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); if (buf) { gl.bindBuffer(gl.ARRAY_BUFFER, buf); at2.forEach(([n, c, o]) => { const a = gl.getAttribLocation(x, n); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, c, gl.FLOAT, false, str, o); gl.vertexAttribDivisor(a, 1); }); } return v; };
  const V = [vao(P[0]), vao(P[1]), vao(P[2], inst, [['a', 4, 0], ['b', 4, 16], ['c', 4, 32], ['d', 2, 48]], 56, g2), vao(P[3], dust, [['s', 4, 0]], 16)];
  const hf = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')), tex = gl.createTexture(), fb = gl.createFramebuffer();
  // 유리에 비칠 작은 풍경: 그려 두고(PBO) 다음 장면들에서 다 되었을 때 받아 온다(기다리느라 멈추지 않게)
  const BW = 256, BH = 160, bt = gl.createTexture(), bf = gl.createFramebuffer(), pb = gl.createBuffer(), bd = new Uint8Array(BW * BH * 4), t2 = g2.createTexture(); let fence = null, bn = 0;
  gl.bindTexture(gl.TEXTURE_2D, bt); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, BW, BH); gl.bindFramebuffer(gl.FRAMEBUFFER, bf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bt, 0);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb); gl.bufferData(gl.PIXEL_PACK_BUFFER, bd.length, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  g2.bindTexture(g2.TEXTURE_2D, t2); g2.texStorage2D(g2.TEXTURE_2D, 9, g2.RGBA8, BW, BH); for (const [k, v] of [[g2.TEXTURE_MIN_FILTER, g2.LINEAR_MIPMAP_LINEAR], [g2.TEXTURE_MAG_FILTER, g2.LINEAR], [g2.TEXTURE_WRAP_S, g2.CLAMP_TO_EDGE], [g2.TEXTURE_WRAP_T, g2.CLAMP_TO_EDGE]]) g2.texParameteri(g2.TEXTURE_2D, k, v);
  const take = () => { g2.texSubImage2D(g2.TEXTURE_2D, 0, 0, 0, BW, BH, g2.RGBA, g2.UNSIGNED_BYTE, bd); g2.generateMipmap(g2.TEXTURE_2D); };
  function back(wait) { // 풍경 프로그램·값이 이미 걸린 상태에서 부른다
    if (fence) { const r = gl.clientWaitSync(fence, 0, 0); if (r === gl.TIMEOUT_EXPIRED) return; gl.deleteSync(fence); fence = null; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bd); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); take(); }
    if (!wait && bn++ % 4) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, bf); gl.viewport(0, 0, BW, BH); gl.uniform2f(U[0].R, BW, (BW * h) / w); gl.uniform1f(U[0].YS, (h / w) * (BW / BH)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (wait) { gl.readPixels(0, 0, BW, BH, gl.RGBA, gl.UNSIGNED_BYTE, bd); return take(); }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb); gl.readPixels(0, 0, BW, BH, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
  }
  let q = 1, w = 0, h = 0, sw = 0, sh = 0, px = 1; // q: 느리면 낮추는 해상도 배율
  const size = () => {
    const W = innerWidth, H = innerHeight; px = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3e6 / (W * H))) * q; w = cv.width = Math.round(W * px); h = cv.height = Math.round(H * px);
    const s = Math.min(0.62, Math.sqrt(6.2e5 / (W * H))) * q; sw = Math.max(64, Math.round(W * s)); sh = Math.max(64, Math.round(H * s));
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, hf ? gl.RGBA16F : gl.RGBA8, sw, sh, 0, gl.RGBA, hf ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  size();
  // 유리 조각 모으기: 화면 요소의 위치·상태를 읽는다(눌림·골라짐은 부드럽게 따라감)
  const st = new WeakMap(), LN = Object.keys(LANE_COLOR), mouse = [innerWidth * 0.5, innerHeight * 0.2], tgt = [...mouse];
  let card = [0, 0, 0, 0], pg = 1, first = true, ob = null;
  const soft = (e, on, hv, k) => { const s = st.get(e) || { on, hv, seed: Math.random() }; s.on += (on - s.on) * k; s.hv += (hv - s.hv) * k; st.set(e, s); return s; };
  function collect(k) {
    const out = [], add = (e, kind, col, on, hv, al, rad, ic = 0) => { const r = e.getBoundingClientRect(); if (r.width < 2) return; const s = soft(e, on, hv, k); out.push((r.left + r.width / 2) * pg, (innerHeight - r.top - r.height / 2) * pg, (r.width / 2) * pg, (r.height / 2) * pg, ...col, kind, s.on, s.hv, al, s.seed, rad * pg, ic); };
    const c = box.querySelector('.lg-card'); if (!c) return out; add(c, 0, [1, 1, 1], 0, 0, 1, 20); card = out.slice(0, 4).map((v) => (v / pg) * px);
    const ic = [];
    c.querySelectorAll('.lg-names [data-lg]').forEach((b) => { const l = b.closest('.lg-ln').dataset.l, on = +b.classList.contains('on'), hv = +(b.matches(':hover') || b.matches(':focus-visible')), co = hex(LANE_COLOR[l]); add(b, 1, co, on, hv, 1, 13); ic.push([b.querySelector('.lg-man'), co, on, hv, LN.indexOf(l)]); });
    ic.forEach(([e, co, on, hv, i]) => e && add(e, 2, co, on, hv, 1, 11, i));
    const off = c.querySelector('.lg-pin').classList.contains('off'), bad = +(c.querySelector('.lg-msg')?.classList.contains('on') || false);
    c.querySelectorAll('.lg-inp').forEach((e) => add(e, 3, [1, 1, 1], +(document.activeElement === e && !off), bad, off ? 0.55 : 1, 13));
    const go = c.querySelector('.lg-go'); add(go, 4, [1, 1, 1], +!go.disabled || +go.classList.contains('wait'), +(go.matches(':hover') && !go.disabled), 1, 13);
    return out;
  }
  // 창 안의 유리. 캔버스 크기는 창이 커지거나 줄 때만 바꾼다(휴대폰 긴 창도 160만 칸까지)
  function glass(t, ds, k) {
    const cr = gv.getBoundingClientRect(), W = cr.width, H = cr.height; if (W < 2) return;
    pg = Math.min(devicePixelRatio || 1, 2, Math.sqrt(1.6e6 / (W * H))) * q; const cw = Math.round(W * pg), ch = Math.round(H * pg); if (gv.width !== cw || gv.height !== ch) { gv.width = cw; gv.height = ch; }
    const a = collect(k), O = [cr.left * pg, (innerHeight - cr.bottom) * pg], e = ob ? k * 0.45 : 1; ob ||= [...O]; ob = ob.map((v, i) => v + (O[i] - v) * e); // 비치는 풍경은 스크롤이 끝난 뒤 부드럽게 제자리로
    mouse[0] += (tgt[0] - mouse[0]) * 0.14 * k; mouse[1] += (tgt[1] - mouse[1]) * 0.14 * k;
    const u = U[2]; g2.useProgram(P[2]); g2.bindVertexArray(V[2]); g2.bindBuffer(g2.ARRAY_BUFFER, inst); g2.bufferData(g2.ARRAY_BUFFER, new Float32Array(a), g2.DYNAMIC_DRAW); g2.viewport(0, 0, cw, ch); g2.clearColor(0, 0, 0, 0); g2.clear(g2.COLOR_BUFFER_BIT);
    g2.uniform1f(u.T, t); g2.uniform2f(u.R, innerWidth * pg, innerHeight * pg); g2.uniform2f(u.RC, cw, ch); g2.uniform2f(u.O, ...O); g2.uniform2f(u.OB, ...ob); g2.uniform2f(u.M, mouse[0] * pg, (innerHeight - mouse[1]) * pg); g2.uniform1f(u.DS, ds); g2.uniform1f(u.PX, pg);
    g2.enable(g2.BLEND); g2.blendFunc(g2.ONE, g2.ONE_MINUS_SRC_ALPHA); g2.drawArraysInstanced(g2.TRIANGLE_STRIP, 0, 4, a.length / 14);
  }
  function draw(t, g, k = 1) { // t: 흐른 시간 · g: 입장 뒤 시간(-1이면 아직)
    const [r0, r1] = LG_RISE, u = clamp((g - r0) / (r1 - r0)), H = g < 0 ? 0 : ease(u), W = g < 0 ? 0 : clamp((ease(clamp(u + 0.012)) - ease(clamp(u - 0.012))) / 0.024 / 4) ** 1.5;
    const uni = (i, a, b) => { gl.useProgram(P[i]); gl.uniform1f(U[i].T, t); gl.uniform1f(U[i].H, H); gl.uniform1f(U[i].W, W); gl.uniform2f(U[i].R, a, b); gl.bindVertexArray(V[i]); };
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, sw, sh); uni(0, sw, sh); gl.uniform1f(U[0].YS, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); if (g < 0.9) back(first); first = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, tex); if (g < 1) gl.generateMipmap(gl.TEXTURE_2D); else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.viewport(0, 0, w, h); uni(1, w, h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const ds = g < 0 ? 0 : clamp(g / 0.85);
    if (ds < 1) glass(t, ds, k); else if (gv.isConnected) gv.remove();
    gl.enable(gl.BLEND);
    if (g >= 0 && g < 3.6) { uni(3, w, h); gl.uniform4f(U[3].Q, ...card); gl.uniform1f(U[3].G, g); gl.uniform1f(U[3].PX, px); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ND); }
  }
  host.append(cv); cel.prepend(gv);
  let t0 = performance.now(), last = 0, raf = 0, goAt = 0, slow = 0, n = 0, scAt = -1e4, dead = false;
  const mv = (e) => { tgt[0] = e.clientX; tgt[1] = e.clientY; }, sc = () => { scAt = performance.now(); }, rs = () => { if (Math.round(innerWidth * px) === w && Math.round(innerHeight * px) === h) return; size(); at ? draw(at.t, at.go) : !goAt && draw((performance.now() - t0) / 1000, -1); }; // 크기를 바꾸면 캔버스가 비므로 바로 다시 그린다(깜빡임 방지)
  const stop = () => { if (dead) return; dead = true; cancelAnimationFrame(raf); removeEventListener('pointermove', mv); removeEventListener('resize', rs); removeEventListener('scroll', sc, true); cv.remove(); gv.remove(); free(); };
  addEventListener('resize', rs);
  if (at) { glass(at.t, 0, 1); draw(at.t, at.go); box.classList.add('gl'); return { stop, draw }; }
  addEventListener('pointermove', mv, { passive: true }); addEventListener('scroll', sc, { passive: true, capture: true });
  const loop = (now) => {
    if (dead) return; if (!cv.isConnected) return stop();
    raf = requestAnimationFrame(loop);
    if (!goAt && now - scAt < 140) { last = now; return; } // 스크롤하는 동안은 쉰다: 브라우저가 창을 통째로 밀기만 하면 되므로 부드럽다
    const dt = now - last, away = !goAt && !document.hasFocus(); if (!goAt && dt < (away ? 95 : 30)) return; last = now; // 기다리는 동안은 1초에 30장, 다른 창(게임)을 보고 있으면 10장이면 충분
    const lag = goAt ? 30 : 52; if (n++ > 3 && dt < 1000 && !away) { slow = dt > lag ? slow + 1 : Math.max(0, slow - 0.6); if (slow > 6) { slow = 0; if (q > 0.45) { q *= 0.72; size(); } else if (!goAt && dt > (window.NP_LGMAX ?? 110)) { stop(); box.classList.remove('gl'); onDrop?.(); return; } } }
    draw((now - t0) / 1000, goAt ? (now - goAt) / 1000 : -1, clamp(dt / 90));
  };
  try { draw(0, -1); } catch (e) { console.warn('[lggl]', e); stop(); return null; }
  box.classList.add('gl'); raf = requestAnimationFrame(loop);
  return { stop, go() { goAt = performance.now(); } };
}
