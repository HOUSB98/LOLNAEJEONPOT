// 팀 구성하기 단계 연출(WebGL, 2026-12-22). GL_HIT[단계]초에 절정(이때 팀 색이 바뀜), GL_LEN[단계]초에 끝. 박자가 단계마다 다르다
//  균형: 폭발 없이 천천히 태극으로 맞물리고 물결 / 접전: 0.75초에 맞붙어 밀고 밀리다가 1.9초에 폭발
//  우세: 번쩍임 없이 앞서는 팀 쪽에서 해가 떠 햇살이 상대 쪽으로 번짐 / 도전: 낮게 깔린 불씨가 한순간에 치솟음(앞서는 팀 불길이 더 큼)
// 터지기 직전 0.11초 멈춤(균형 제외) → 절정의 흰빛은 줄이고 한자 둘레는 어둡게(또렷하게) → 여운은 빛과 입자가 두 팀 칸으로 흘러들어 위에서부터 차오름
// adv: 점수 차(-1~1, +면 블루가 앞섬) · teams: 두 팀 칸의 화면 위치 [블루, 레드]
// mtgl({ k, x, y, onHit, onEnd }) → 화면 전체를 덮는 캔버스(누르는 것을 막지 않음)를 띄우고, 끝나면 캔버스와 그래픽 메모리를 모두 놓는다. WebGL2를 못 쓰면 null(부른 쪽에서 CSS 연출을 쓴다)
import { NOISE, noise, program, need, linked, cost, coarse } from './glkit.js';
export const GL_HIT = { even: 1.6, close: 1.9, lead: 1.35, chal: 1.45 }, GL_LEN = { even: 5.6, close: 5.7, lead: 5.4, chal: 5.4 };
export const GL_STOP = 0.11;
const STOP = GL_STOP, warp = (t, k) => { const h = GL_HIT[k]; return k === 'even' || t >= h ? t : t < h - STOP ? (t * (h - 0.012)) / (h - STOP) : h - 0.012; };
const HEAD = (k) => `#version 300 es
precision highp float;
const float HIT=${GL_HIT[k].toFixed(3)},LEN=${GL_LEN[k].toFixed(3)};
uniform float T,U,EX,YB,L,S;uniform vec2 R,C;uniform vec3 A,B;uniform vec4 QA,QB;`; // L: 점수 차, S: 두 기운의 경계 위치, QA·QB: 팀 칸(가운데, 반너비·반높이)
const VS = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
// 배경 층: 기운(연기 노이즈) · 번개 · 섬광 · 충격파 · 빛살
const FS1 = (k) => HEAD(k) + `
out vec4 o;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
${NOISE}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return v;}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f)-.5;}
float jag(float x,float s){return n1(x*3.+s)+.5*n1(x*8.+s*1.7)+.28*n1(x*21.+s*2.3)+.14*n1(x*47.+s*3.1);}
void main(){
  vec2 p=(gl_FragCoord.xy-C)/U;float t=T,q=t-HIT,r=length(p);
  vec2 dir=p/(r+.001);float side=smoothstep(-.12,.12,p.x-S+jag(p.y*.8,3.)*.16);vec3 cs=mix(A,B,side),col=vec3(0);float veil=0.;
  float pre=clamp(t/HIT,0.,1.);`;
const FS2 = `
  float out_=smoothstep(LEN,LEN-1.4,t);col*=out_;veil*=out_;
  // 한자 자리는 어둡게 비워 또렷하게
  float kj=q<0.?0.:exp(-dot(p*vec2(3.6,6.6),p*vec2(3.6,6.6)))*smoothstep(-.02,.10,q)*exp(-max(q-2.1,0.)*1.6);col*=1.-.80*kj;veil=max(veil,.62*kj*out_);
  // 여운: 두 팀 칸이 위에서부터 차오른다
  if(q>.55){float f=1.-pow(1.-clamp((q-.55)/1.35,0.,1.),2.2),fr=f*1.2,kp=(1.-exp(-(q-.55)*5.))*exp(-max(q-1.9,0.)*1.25)*out_;
    for(int i=0;i<2;i++){vec4 Q=i==0?QA:QB;vec3 cc=i==0?A:B;vec2 d=abs(p-Q.xy)-Q.zw+.016;float sd=length(max(d,0.))+min(max(d.x,d.y),0.)-.016,in_=smoothstep(.003,-.003,sd),yy=(Q.y+Q.w-p.y)/(2.*Q.w)+(ns(vec2(p.x*7.,q*2.))-.5)*.10,wt=1.+(i==0?L:-L)*.45;
      float bd=in_*smoothstep(fr,fr-.45,yy),eg=in_*exp(-abs(yy-fr)*22.)*step(f,.995),rm=exp(-abs(sd)*150.)*smoothstep(fr,fr-.08,yy);
      col+=(cc*(bd*(.20+.22*fbm(vec2(p.x*3.,p.y*3.+q*.5)))+rm*.95)+mix(cc,vec3(1),.35)*eg*.85)*kp*wt;}}
  float mx=max(col.r,max(col.g,col.b)),lm=1.-exp(-mx*1.15);col=mix(col/(mx+1e-4)*lm,vec3(lm),smoothstep(2.4,7.,mx)*.45);col+=(h2(gl_FragCoord.xy+fract(t))-.5)/255.; // 띠 무늬 방지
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
    float k0=clamp(t/.75,0.,1.),e=k0*k0*k0*.75+k0*.25,f=EX*1.25*(1.-e);vec2 p0=p;p.x-=S;r=length(p);
    vec2 w=vec2(abs(p.x)*1.5-t*-2.2,p.y*2.6);float a=fbm(w+vec2(fbm(w*1.3+t),p.x*1.4)),b=fbm(w*2.3+a*2.6+vec2(t*1.6,-t*.7));
    float tight=1.+p.y*p.y*mix(.5,2.6,pre),d=abs(p.x)-f-(a-.5)*.55-abs(p.y)*pre*.35;
    float body=smoothstep(-.02,.5,d)*pow(b,1.5)*2.4/tight,edge=exp(-abs(d)*11.)*(.35+b*1.5)/tight*mix(1.,.55,k0*pre);
    col+=cs*(body*.75+edge*1.35)*smoothstep(0.,.25,t);col+=vec3(1)*pow(edge,2.6)*.55;
    float sd2=floor(t*17.);for(int i=0;i<4;i++){float s=float(i)*13.7+sd2*3.1,on=step(1.-pre*.85,h1(s)),am=.10+.26*h1(s+2.);
      float y=(h1(s+5.)-.5)*.5*(1.-pre*.6)+jag(p.x*1.4,s)*am,g=.0045/(abs(p.y-y)+.0016)*smoothstep(f+.25,f-.05,abs(p.x));
      col+=(mix(cs,vec3(1),.45)*g)*on*pre;}
    col+=mix(A,B,.5)*exp(-r*mix(9.,5.,pre))*pre*pre*1.1+vec3(1)*exp(-r*22.)*pre*pre*1.4;
    veil=.72*smoothstep(0.,.55,t);p=p0;
  }else{ // ② 폭발
    float fl=exp(-q*5.),R0=1.9*(1.-exp(-q*2.1));
    veil=.72*exp(-q*2.2)+.16*exp(-q*.9);
    float side2=smoothstep(-.75,.75,p.x+jag(p.y*.8,3.)*.2);cs=mix(A,B,mix(side,side2,.6));
    col+=vec3(1)*exp(-q*11.)*1.0*exp(-r*2.4)+cs*fl*(2.1*exp(-r*1.0)+.30)+mix(cs,vec3(1),.3)*exp(-r*6.5)*exp(-q*1.3)*1.0;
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
    float sx=S+jag(p.y*1.5,floor(q*15.)*2.7)*.17,se=.0045/(abs(p.x-sx)+.002)*exp(-abs(p.y)*1.1)*exp(-q*1.7);col+=mix(cs,vec3(1),.6)*se*step(.18,h1(floor(q*23.)));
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
    col+=A*exp(-r*3.2)*exp(-q*1.1)*.45*(1.-exp(-q*4.));
    for(int i=0;i<4;i++){float d=q-float(i)*.26;if(d>0.){float R2=2.1*(1.-exp(-d*.95)),e=r-R2+(fbm(dir*1.4+d*.6)-.5)*.05;col+=vec3(.86,.92,1.)*(exp(-abs(e)*34.)*.75+exp(-abs(e)*7.)*.16)*exp(-d*1.25)*(1.-float(i)*.17);}}
    col+=vec3(1)*exp(-abs(p.y)*95.)*exp(-abs(p.x)*1.3)*exp(-q*1.2)*(1.-exp(-q*5.))*.7; // 수평선
    col+=A*ray(dir,q)*smoothstep(.05,.45,r)*exp(-r*1.5)*exp(-q*1.2)*(1.-exp(-q*5.))*.35;
  }`,
// 우세: 해가 떠오르고 왼쪽 위에서 비스듬한 햇살이 쏟아짐
lead: `
  vec2 p0=p;p-=vec2(-L*.46,.03);r=length(p);dir=p/(r+.001);float g=pre*pre*(3.-2.*pre),qq=max(q,0.),wf=mix(.15,3.4,1.-exp(-max(t-HIT*.55,0.)*1.05)),wet=smoothstep(wf,wf-.75,r);vec2 w=p*1.7+vec2(-t*.10,t*.05);float a=fbm(w+fbm(w*1.6+t*.12)),b=fbm(w*2.3+a*2.2);
  float lit=exp(-r*mix(4.5,1.15,smoothstep(0.,1.,pre)))*pre,cl=pow(b,2.)*2.6;
  veil=q<0.?.66*smoothstep(0.,.6,t):.66*exp(-q*1.5);
  col+=cs*cl*lit*1.25*(q<0.?1.:exp(-q*.75)*1.3);
  float sr=.05+.09*g; // 해
  col+=vec3(1.,.93,.72)*(exp(-r*r/(sr*sr*1.3))*g*2.2+exp(-r*mix(12.,7.,g))*g*1.0+exp(-r*2.6)*g*.4)*(q<0.?1.:exp(-q*.7)*1.35);
  float ry=ray(dir,t*2.2);col+=mix(cs,vec3(1.,.95,.8),.45)*ry*smoothstep(.04,.3,r)*exp(-r*mix(2.6,.85,g))*g*(q<0.?.75:exp(-q*.85)*1.35);
  if(q>0.){
    col+=mix(cs,vec3(1.,.72,.34),.5)*wet*(.62+.5*b)*exp(-q*1.05)+vec3(1.,.86,.55)*exp(-abs(r-wf+.45)*5.)*.34*exp(-q*1.1); // 햇살이 번지며 화면을 물들인다
    // 비스듬한 빛기둥
    vec2 sl=vec2(.86,.51);if(L<0.)sl.x=-sl.x;float u=dot(p,sl),v=-abs(dot(p,vec2(sl.y,-sl.x))),bm=ns(vec2(u*3.1+q*.16,1.))*ns(vec2(u*7.7-q*.22,6.));bm=smoothstep(.02,1.,bm)*(.55+.9*fbm(vec2(u*5.,v*1.3-q*.5)));
    col+=mix(vec3(1.,.86,.5),cs,.45)*bm*1.1*(1.-exp(-q*4.))*exp(-q*.72)*wet;
        // 렌즈에 맺힌 빛 방울
    vec2 ax=vec2(L<0.?-.74:.74,-.62);for(int i=0;i<5;i++){float f=float(i),k=.32+f*.33,z=.045+.05*h1(f+3.);float d=length(p-ax*k*(1.+q*.10));col+=mix(A,B,h1(f))*(smoothstep(z,z*.86,d)*.13+exp(-abs(d-z)*90.)*.2)*exp(-q*1.5);}
    float hl=exp(-abs(p.y)*30.)*exp(-abs(p.x)*1.1)*exp(-q*1.8);col+=vec3(1.,.9,.65)*hl*.5;
  }
  p=p0;`,
// 도전: 화면 아래에서 치솟는 불길 → 불기둥 폭발 → 잦아듦
chal: `
  float qq=max(q,0.),y=p.y-YB,full=-YB+.9,up=smoothstep(.76,1.,pre),hm=mix(1.+.55*L,1.-.55*L,smoothstep(-.45,.45,p.x));
  float H=q<0.?mix(.13+.05*sin(t*5.+p.x*3.),1.,up*up)*full*(.62+.5*smoothstep(0.,EX,abs(p.x))):full*(.12+1.0*exp(-q*1.15));H*=hm;
  float sp=t*2.1;vec2 w=vec2(p.x*3.6,y*1.05-sp);float wa=fbm(w*.7+vec2(0.,-sp*.3)),n=fbm(w+vec2(wa*1.7-.8,0.)),n2=fbm(vec2(p.x*9.+n*2.6-1.3,y*2.3-sp*2.1));n2=1.-abs(n2*2.-1.);
  float hy=y/H,f=n*1.0+n2*.42-hy*.92-.10,heat=smoothstep(.06,.95,f)*smoothstep(0.,.3,t);
  float lick=smoothstep(.03,.30,f)-smoothstep(.18,.55,f);lick*=smoothstep(0.,.3,t)*(.35+1.0*n2*n);
  vec3 hot=mix(vec3(1.,.66,.16),cs*1.2+vec3(.18,.14,0.),.45);
  float die=q<0.?1.:exp(-q*.9);
  col+=(cs*lick*.62+cs*heat*.95*(.45+n2)+hot*pow(heat,2.2)*1.25*(.35+n2)+vec3(1.,.85,.5)*pow(heat,5.)*.8)*die;
  veil=q<0.?.74*smoothstep(0.,.5,t):.74*exp(-q*1.5);
  col+=vec3(1.,.72,.3)*exp(-r*mix(9.,4.,pre))*pre*pre*(q<0.?1.1:exp(-q*1.6)*1.5);
  if(q>0.){
    col+=vec3(1.,.90,.66)*exp(-q*11.)*.9*exp(-r*2.4)+mix(cs,vec3(1.,.6,.18),.4)*exp(-q*4.4)*(1.35*exp(-r*1.3)+.08);
    // 불덩이: 겉은 찢어지고 속은 식어 연기가 됨
    float R0=1.55*(1.-exp(-q*2.4));vec2 w2=p*3./(.6+q*.8)+vec2(0.,-q*1.1);float a=fbm(w2+fbm(w2*1.4-q)),b=fbm(w2*2.1+a*2.8);
    float d=r-R0*mix(1.,hm,.45)+(a-.5)*.75,sh=smoothstep(.12,-.05,d)*smoothstep(-.95,-.05,d+q*.25),fr=sh*pow(b,1.4)*2.6*exp(-q*1.9);
    col+=cs*fr*1.1+vec3(1.,.75,.35)*pow(fr,1.8)*.9;
    // 불기둥
    float px=p.x+(fbm(vec2(p.y*2.2-q*5.,3.))-.5)*.34,pw=.10+.16*exp(-q*2.);float pl=exp(-pow(abs(px)/pw,1.6))*(.45+1.1*fbm(vec2(px*9.,p.y*2.6-q*7.)))*exp(-q*1.9)*(1.-exp(-q*22.));
    col+=mix(vec3(1.,.82,.45),cs,.3)*pl*1.5;
    col+=mix(cs,vec3(1.,.85,.5),.5)*ray(dir,q)*smoothstep(.05,.3,r)*exp(-r*1.3)*exp(-q*1.6)*(1.-exp(-q*9.));
    float e=r-2.*(1.-exp(-q*2.6))+(fbm(dir*2.2+q*2.)-.5)*.22;col+=vec3(1.,.84,.5)*exp(-abs(e)*20.)*exp(-q*2.8)*1.3;
  }`,
};
const FS = (k) => FS1(k).replace('void main(){', RAY + 'void main(){') + '{' + BODY[k] + '}' + FS2;
// 불티 층: 움직이는 방향으로 늘어나는 입자(위치는 전부 그래픽카드에서 계산)
const PV = (k) => HEAD(k) + `
in vec2 p;in vec4 s;in vec2 z;bool flow(){return z.x>.5&&s.w<.62;}out vec2 v;out vec4 c;
#define KIND KINDNO
vec2 at0(float t){
  if(z.x<.5){
    if(KIND==3){float y=fract(s.y+t*(.35+s.z*.55));return vec2((s.x*2.-1.)*EX*1.1+sin(t*(2.+s.w*3.)+s.y*30.)*.05,YB+y*(.4-YB)*1.1*clamp(t/HIT+.25,0.,1.));}
    if(KIND==1){float k=clamp(t/HIT,0.,1.),R=mix(EX*(.6+s.y*1.2),.10+s.y*.5,k*k*(3.-2.*k)),th=s.x*6.2832+t*(1.2+.6*s.z)+k*2.2;return vec2(cos(th),sin(th))*R;}
    float side=s.x<.5?-1.:1.,d=s.y*.5,k=clamp((t-d)/(HIT-d),0.,1.);k=k*k*k;vec2 a=vec2(side*EX*(1.05+s.z*.5),(s.w-.5)*2.6);a=mix(a,vec2(0),k);float w=(1.-k)*k*2.2*(s.z-.5);return a+vec2(-a.y,a.x)*w+(vec2(s.z,s.w)-.5)*.16*k;}
  float q=max(t-HIT,0.),th=s.x*6.2832;
  if(KIND==1){float R=.10+s.y*.5+(.25+s.z*1.1)*(1.-exp(-q*.9)),a=th+HIT*(1.2+.6*s.z)+2.2+(.9+.5*s.z)*(1.-exp(-q*.8));return vec2(cos(a),sin(a))*R+vec2(0.,(s.w-.4)*.10*q);}
  float sp=(.35+pow(s.y,2.2)*4.6),dr=1.6+s.z*1.8;vec2 a=vec2(cos(th),sin(th))*sp*(1.-exp(-q*dr))/dr;
  a+=vec2(sin(q*(1.+s.w*2.)+s.x*40.),cos(q*(1.2+s.z)+s.w*30.))*.045*q;
  if(KIND==2){a.y-=(.05+s.w*.10)*q*q*.8;a.x+=.05*q*q*s.z;}else if(KIND==3){a.y+=(.10+s.w*.34)*q*q*.55+.12*q;a.x+=sin(q*(3.+s.z*4.)+s.w*40.)*.05*q;}else a.y+=(s.w-.62)*.10*q*q;return a;}
// 여운: 입자 일부가 자기 팀 칸으로 휘어 들어간다
vec2 at(float t){vec2 a=at0(t);if(flow()){float q=t-HIT-.35-s.z*.75,u=clamp(q/1.15,0.,1.);u=u*u*(3.-2.*u);bool bl=cos(s.x*6.2832)<0.;vec4 Q=bl?QA:QB;vec2 g=Q.xy+(fract(vec2(s.y*17.3,s.w*31.7))*2.-1.)*Q.zw*.92;vec2 d=g-a;a+=d*u+vec2(-d.y,d.x)*(bl?-1.:1.)*u*(1.-u)*.55;}return a;}
void main(){
  float q=T-HIT;bool pr=z.x<.5;float life=pr?smoothstep(s.y*.5,s.y*.5+.2,T)*step(q,0.)*smoothstep(HIT,HIT-.22-s.x*.12,T):step(0.,q)*exp(-q*(.55+s.z*1.1))*(.65+.35*sin(T*(9.+s.w*22.)+s.x*50.));
  if(flow()){float qa=q-.35-s.z*.75;life=step(0.,q)*(.55+.35*sin(T*(9.+s.w*22.)+s.x*50.))*(1.-smoothstep(1.05,1.7,qa))*mix(1.,1.35,smoothstep(.9,1.1,qa));}
  vec2 a=at(T),b=at(T-.028),d=a-b;float l=length(d);vec2 u=l>1e-5?d/l:vec2(1,0),n=vec2(-u.y,u.x);float w=z.y*(pr?.8:1.);
  vec2 g=a+u*(p.x*(l*.5+w))-u*l*.5+n*p.y*w;if(life<.01||l>.3)g=vec2(99);
  v=p;vec3 h=pr&&KIND!=3?(s.x<.5?A:B):(a.x<0.?A:B);if(KIND==3)h=mix(h,vec3(1.,.72,.3),.45);if(KIND==2)h=mix(h,vec3(1.,.9,.62),.35);if(KIND==1)h=mix(h,vec3(.8,.86,1.),.6);c=vec4(mix(h,vec3(1),pr?.35:.25+.6*exp(-max(q,0.)*2.4)),life*smoothstep(LEN,LEN-1.2,T));
  gl_Position=vec4((g*U+C)/R*2.-1.,0.,1.);}`;
const PF = `#version 300 es
precision highp float;in vec2 v;in vec4 c;out vec4 o;void main(){float d=length(v),g=pow(max(0.,1.-d),2.2)+.9*smoothstep(.35,0.,d);o=vec4(c.rgb*g*c.a,g*c.a*.25);}`;
// 작게 그린 배경을 화면 크기로 펴는 층(불티만 화면 해상도로 그린다: 연기·불길은 원래 흐려서 차이가 안 보이고 몇 배 가볍다)
const CF = `#version 300 es
precision highp float;uniform sampler2D S;uniform vec2 R,Q;out vec4 o;void main(){vec4 c=texture(S,gl_FragCoord.xy/R*Q);float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;o=c+vec4(vec3(n/255.*step(.004,c.a)),0.);}`;
const rgb = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 1.6); // 겹쳐도 색이 하얗게 뜨지 않게 조금 진하게
const KIND = { close: [0, '#ff62ae', '#8b45ff'], even: [1, '#eef3ff', '#5f6b86'], lead: [2, '#ffb84d', '#ff9048'], chal: [3, '#4fdc7c', '#ff8a3c'] }; // 단계: [입자 움직임, 블루 쪽 색, 레드 쪽 색]
const KS = Object.keys(KIND), CAP = () => (coarse() ? [6e4, 2.3e5] : [1.4e5, 6.5e5]); // 배경을 그리는 점 수의 [최소, 최대]

// 그리는 도구는 하나만 만들어 두고 계속 쓴다. 팀 구성 화면에 들어오면 glWarm()이 한가할 때 셰이더를 만들고 이 기기의 속도를 재 둔다 → 첫 연출부터 준비 시간 없이, 맞는 해상도로
let E = null;
function engine() {
  if (E) return E;
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; cv.setAttribute('aria-hidden', 'true'); cv.dataset.mtgl = '1'; cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:40;pointer-events:none';
  let gl = null; try { gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance' }); } catch {}
  if (!gl) return null;
  const e = E = { cv, gl, px: {}, bad: {}, ready: false, busy: false };
  cv.addEventListener('webglcontextlost', () => { if (E === e) E = null; });
  noise(gl);
  e.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, e.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const sm = innerWidth < 760, N = e.N = sm ? 900 : 2600, D = new Float32Array(N * 6);
  for (let i = 0; i < N; i++) { const pre = i < N * 0.3; D.set([Math.random(), Math.random(), Math.random(), Math.random(), pre ? 0 : 1, (0.004 + Math.random() ** 4 * 0.011) * (sm ? 1.7 : 1)], i * 6); }
  e.inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, e.inst); gl.bufferData(gl.ARRAY_BUFFER, D, gl.STATIC_DRAW);
  e.tex = gl.createTexture(); e.fb = gl.createFramebuffer(); e.tw = e.th = 0;
  e.comp = program(gl, VS, CF); e.p = Object.fromEntries(KS.map((k) => [k, { bg: program(gl, VS, FS(k)), pt: program(gl, PV(k).replace('KINDNO', KIND[k][0]), PF) }]));
  return e;
}
function vao(e, p, ins) {
  if (p.v) return p.v; const { gl } = e, v = p.v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, e.quad); const l = p.a('p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
  if (ins) { gl.bindBuffer(gl.ARRAY_BUFFER, e.inst); [['s', 4, 0], ['z', 2, 16]].forEach(([n, c, o]) => { const a = p.a(n); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, c, gl.FLOAT, false, 24, o); gl.vertexAttribDivisor(a, 1); }); }
  return v;
}
const clampN = (v, a, b) => Math.min(b, Math.max(a, v));
// 배경 한 장(bw×bh)만 그리기
function paintBg(e, c, t, bw, bh) {
  const { gl } = e, p = need(e.p[c.k].bg); if (e.tw < bw || e.th < bh) { e.tw = Math.max(e.tw, bw); e.th = Math.max(e.th, bh); gl.bindTexture(gl.TEXTURE_2D, e.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, e.tw, e.th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.bindFramebuffer(gl.FRAMEBUFFER, e.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, e.tex, 0); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, e.fb); gl.viewport(0, 0, bw, bh); gl.disable(gl.BLEND); gl.useProgram(p.P); values(gl, p, c, t, bw, bh); gl.bindVertexArray(vao(e, p)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
function values(gl, p, { k, x, y, adv, teams, A, B }, t, w, h) {
  const f = w / innerWidth, un = Math.max(w * 0.5, h * 0.42), cx = x * f, cy = h - y * f, h0 = GL_HIT[k], q = t - h0;
  const S = k === 'close' ? (q < 0 ? (t < 0.75 ? 0 : 0.085 * Math.sin((t - 0.75) * 10.93) * Math.min(1, (t - 0.75) * 6)) : adv * 0.5 * (1 - Math.exp(-q * 2))) : k === 'even' ? 0 : adv * 0.55 * Math.min(1, Math.max(0, (t - h0 * 0.6) / 1.1)) ** 0.6; // 밀고 밀림 · 앞서는 팀이 상대 쪽으로
  gl.uniform1f(p.u('T'), t); gl.uniform1f(p.u('U'), un); gl.uniform1f(p.u('EX'), (w * 0.5) / un); gl.uniform1f(p.u('YB'), -cy / un); gl.uniform1f(p.u('L'), adv); gl.uniform1f(p.u('S'), S); gl.uniform2f(p.u('R'), w, h); gl.uniform2f(p.u('C'), cx, cy); gl.uniform3fv(p.u('A'), A); gl.uniform3fv(p.u('B'), B);
  ['QA', 'QB'].forEach((n, j) => { const r = teams[j]; gl.uniform4f(p.u(n), ((r.left + r.width / 2) * f - cx) / un, (h - (r.top + r.height / 2) * f - cy) / un, (r.width / 2 * f) / un, (r.height / 2 * f) / un); });
}
const dims = (n) => { const f = Math.sqrt(n / (innerWidth * innerHeight)); return [Math.max(32, Math.round(innerWidth * Math.min(1, f))), Math.max(32, Math.round(innerHeight * Math.min(1, f)))]; };
const scene = (k, x, y, adv, teams) => ({ k, x, y, adv, teams: teams || [-1, 1].map((s) => ({ left: x + (s < 0 ? -Math.min(480, innerWidth * 0.46) : innerWidth * 0.02), width: Math.min(460, innerWidth * 0.44), top: y + 90, height: Math.min(380, innerHeight * 0.45) })), A: rgb(KIND[k][1]), B: rgb(KIND[k][2]) });
export function glWarm() {
  if (E?.warm) return E.warm; const e = engine(); if (!e) return Promise.resolve(false);
  const live = () => E === e, idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 400 }) : setTimeout(r, 60)));
  return (e.warm = (async () => {
    if (!await linked([e.comp], live)) return false;
    for (const k of KS) {
      if (!await linked([e.p[k].bg, e.p[k].pt], live)) return false;
      await idle(); while (live() && e.busy) await new Promise((r) => setTimeout(r, 300)); if (!live()) return false;
      const c = scene(k, innerWidth / 2, innerHeight * 0.25, 0.6), [lo, hi] = CAP(), [bw, bh] = dims(lo * 0.6), ms = cost(e.gl, () => paintBg(e, c, GL_HIT[k] + 0.25, bw, bh)), one = ms / (bw * bh); // 가장 무거운 장면(절정)으로 잰다
      e.px[k] = clampN(6.5 / one, lo * 0.7, hi); e.bad[k] = window.NP_GLMIN === undefined && one * lo * 0.7 > 24; // 가장 작게 그려도 벅찬 기기는 처음부터 CSS 연출
    }
    return (e.ready = true);
  })().catch((x) => { console.warn('[mtgl]', x); return false; }));
}
export function glDrop() { const e = E; if (!e || e.busy) return; E = null; e.gl.getExtension('WEBGL_lose_context')?.loseContext(); }

export function mtgl({ k = 'close', x, y, adv = 0, teams, onHit, onEnd, at = null }) {
  const e = engine(); if (!e || e.busy && at === null || e.bad[k]) return null;
  const { cv, gl } = e, c = scene(k, x, y, adv, teams);
  try { need(e.comp); need(e.p[k].bg); need(e.p[k].pt); } catch (z) { console.warn('[mtgl]', z); return null; }
  const S = { fps: 0, n: 0, slow: 0, scale: 1 }; let bw = 0, bh = 0;
  const fit = () => { const sc = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt((coarse() ? 8e5 : 2e6) / (innerWidth * innerHeight))); cv.width = Math.round(innerWidth * sc); cv.height = Math.round(innerHeight * sc); [bw, bh] = dims((at === null ? e.px[k] || CAP()[0] * 1.3 : 1e6) * S.scale); };
  const draw = (t0) => {
    const t = warp(t0, k), w = cv.width, h = cv.height; paintBg(e, c, t, bw, bh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); const m = e.comp; gl.useProgram(m.P); gl.bindTexture(gl.TEXTURE_2D, e.tex); gl.uniform2f(m.u('R'), w, h); gl.uniform2f(m.u('Q'), (bw - 1) / e.tw, (bh - 1) / e.th); gl.bindVertexArray(vao(e, m)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const p = e.p[k].pt; gl.useProgram(p.P); values(gl, p, c, t, w, h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(vao(e, p, true)); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, e.N);
  };
  let t0 = 0, last = 0, hit = false, raf = 0, done = false; e.busy = true;
  const stop = () => { if (done) return; done = true; e.busy = false; cancelAnimationFrame(raf); removeEventListener('resize', fit); cv.remove(); cv.width = cv.height = 1; if (!hit) onHit?.(); onEnd?.(S); };
  fit(); draw(at ?? 0); document.body.appendChild(cv); if (at !== null) return { stop, draw, S }; // 한 장면만(시험용)
  addEventListener('resize', fit);
  const loop = (now) => {
    raf = requestAnimationFrame(loop); if (gl.isContextLost()) return stop();
    if (!t0) t0 = last = now; const dt = now - last; if (dt && dt < 11) return; last = now; // 120·144Hz 화면에서도 초당 60~72장까지만(발열·끊김 방지)
    const t = (now - t0) / 1000;
    if (dt) { S.n++; S.fps = S.n / Math.max(t, 0.001); S.slow = dt > 24 ? S.slow + 1 : Math.max(0, S.slow - 0.5); if (S.slow >= 4 && S.scale > 0.3) { S.scale *= 0.7; S.slow = 0; [bw, bh] = dims((e.px[k] || CAP()[0] * 1.3) * S.scale); if (e.px[k]) e.px[k] = Math.max(CAP()[0] * 0.5, e.px[k] * 0.85); } } // 그래도 느리면 배경만 더 작게(다시 만드는 것 없이 바로), 다음 번에도 기억
    if (!hit && t >= GL_HIT[k]) { hit = true; onHit?.(); }
    if (t >= GL_LEN[k]) return stop();
    draw(t);
  };
  raf = requestAnimationFrame(loop); return { stop, S };
}
