// ===================== London weather: clouds, overcast, rain, wet streets, sky reflections =====================
// OW.ldnWeather() upgrades the skill's sky dome with moving fbm clouds (lit by the sun, red at sunset, dark at night),
// adds an environment map (the sky, a dark city band at the horizon and the ground) rendered into a PMREM so glass,
// water, wet roads and paint reflect the actual sky, and runs three states: clear, overcast and rain. Overcast greys
// the palette, softens the sun and thickens the haze; rain adds falling streaks round the camera and makes roads,
// pavements and roofs dark and glossy (OW.ldnWetU) with a slow drying after it stops. OW.weather.set('rain'|...).
OW.ldnWeather=function(){const K=OW.skyParts,sm=K.sm,R=OW.renderer;const W={state:'clear',cloud:0.4,over:0,rain:0,target:{cloud:0.4,over:0,rain:0}};
  Object.assign(sm.uniforms,{uT:OW.uTime,uCloud:{value:0.4},uOver:{value:0},uNightS:{value:0},uDesat:{value:0}});
  sm.fragmentShader=`uniform vec3 top,mid,hor,gnd,sunCol,sunDir;uniform float glow,uT,uCloud,uOver,uNightS,uDesat;varying vec3 vDir;
float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.0,a=0.5;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+vec2(1.7,9.2);a*=0.5;}return s;}
void main(){vec3 d=normalize(vDir);float h=d.y;vec3 c;
if(h>=0.0){float t=pow(h,0.5);c=mix(hor,mid,smoothstep(0.0,0.42,t));c=mix(c,top,smoothstep(0.42,1.0,t));}else{c=mix(hor,gnd,smoothstep(0.0,0.1,-h));}
vec3 sd=normalize(sunDir);float s=max(dot(d,sd),0.0),hz=1.0-min(1.0,abs(h)*2.0);
c+=sunCol*(pow(s,5.0)*0.22*glow*(0.35+0.65*hz)+pow(s,40.0)*0.55*glow)*(1.0-0.7*uOver);
float disc=smoothstep(0.9993,0.9997,s)*4.0*glow;
if(h>0.0){vec2 p=d.xz/(h+0.06)*1.6+vec2(uT*0.004,uT*0.0016);float n=fbm(p)+0.5*fbm(p*3.1+vec2(4.0,uT*0.002))*0.5;
  float cov=smoothstep(1.0-uCloud,1.0-uCloud+0.28,n*0.92);float dens=smoothstep(1.0-uCloud,1.15,n);
  float lit=clamp(dot(normalize(vec3(sd.x,max(sd.y,0.02),sd.z)),vec3(0.0,1.0,0.0))*1.2+0.25,0.0,1.0);
  vec3 cl=mix(vec3(0.42,0.44,0.48),vec3(0.96,0.95,0.93),lit*(1.0-0.55*dens))*mix(1.0,0.72,uOver);
  cl=mix(cl,sunCol*0.9+vec3(0.12),pow(s,6.0)*0.6*glow*(1.0-uOver));cl=mix(cl,hor*0.9,smoothstep(0.25,0.0,h)*0.6);cl*=mix(1.0,0.12,uNightS);
  c=mix(c,cl,cov*smoothstep(0.0,0.08,h));disc*=1.0-cov;}
c+=sunCol*disc;
c=mix(c,vec3(dot(c,vec3(0.2126,0.7152,0.0722)))*vec3(1.0,0.985,0.96),uDesat);
gl_FragColor=vec4(c,1.0);
#include <tonemapping_fragment>
#include <encodings_fragment>
}`;sm.needsUpdate=true;
  // ---- environment map: the same sky on a small sphere, a dark city band, the ground; re-rendered when the light changes
  const envScene=new T.Scene(),sky2=new T.Mesh(new T.SphereGeometry(100,32,16),sm);sky2.frustumCulled=false;envScene.add(sky2);
  const band=new T.Mesh(new T.CylinderGeometry(90,90,26,48,1,true),new T.MeshBasicMaterial({color:0x2a2d33,side:T.BackSide,fog:false}));band.position.y=2;envScene.add(band);
  const gnd=new T.Mesh(new T.CircleGeometry(95,32).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:0x3a3a3c,fog:false}));gnd.position.y=-10;envScene.add(gnd);
  const pm=new T.PMREMGenerator(R);let envRT=null,lastEnv={h:-9,o:-9,c:-9};
  const renderEnv=()=>{// the city round the horizon: shaded in the fog colour, plus sunlit stone and brick by day (warm bounce light:
    // street canyons are lit as much by the buildings opposite as by the sky)
    const day=OW.sun?Math.max(0,Math.min(1,OW.sun.intensity/1.3))*Math.max(0,Math.min(1,OW.lightDir.y*3))*(1-(OW.night||0)):0;
    const bandC=new T.Color().copy(OW.scene.fog.color).multiplyScalar(0.42*(1-day*0.5)).add(new T.Color(0.5,0.44,0.36).multiplyScalar(0.55*day));band.material.color.copy(bandC);
    gnd.material.color.copy(OW.scene.fog.color).multiplyScalar(0.34*(1-day*0.5)).add(new T.Color(0.32,0.3,0.27).multiplyScalar(0.6*day));
    const old=envRT;sm.uniforms.uDesat.value=0.5;envRT=pm.fromScene(envScene,0.02,0.1,200);sm.uniforms.uDesat.value=0;OW.scene.environment=envRT.texture;if(old)old.dispose();lastEnv={h:OW.hour,o:W.over,c:W.cloud};};
  // ---- rain: streaks in a 50 m box that follows the camera (world-anchored, wrapped in the vertex shader)
  const N=OW.QUALITY==='low'?2500:6000,off=new Float32Array(N*4*3),cor=new Float32Array(N*4*2),I=[];const r0=OW.rng(77);
  for(let i=0;i<N;i++){const x=r0()*50,y=r0()*30,z=r0()*50;for(let k=0;k<4;k++){off.set([x,y,z],(i*4+k)*3);cor.set([k&1?0.5:-0.5,k>1?1:0],(i*4+k)*2);}const o=i*4;I.push(o,o+1,o+3,o,o+3,o+2);}
  const rg=new T.BufferGeometry();rg.setAttribute('position',new T.BufferAttribute(off,3));rg.setAttribute('corner',new T.BufferAttribute(cor,2));rg.setIndex(I);
  const rm=new T.ShaderMaterial({uniforms:{uT:OW.uTime,uAmt:{value:0},uCol:{value:new T.Color(0.75,0.8,0.88)}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute vec2 corner;uniform float uT,uAmt;varying float vA;
      void main(){vec3 cp=cameraPosition;vec3 p=position;p.y=mod(p.y-uT*11.0,30.0);vec3 w=cp+vec3(mod(p.x-cp.x,50.0)-25.0,p.y-12.0,mod(p.z-cp.z,50.0)-25.0);
        vec3 fwd=normalize(w-cp);vec3 side=normalize(cross(vec3(0.0,1.0,0.0),fwd));w+=side*corner.x*0.012+vec3(0.0,corner.y*0.55,0.0)+vec3(0.6,0.0,0.3)*corner.y*0.04;
        vA=uAmt*(1.0-smoothstep(10.0,25.0,length(w-cp)))*step(fract(position.x*7.13),uAmt*1.2);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0);}`,
    fragmentShader:`uniform vec3 uCol;varying float vA;void main(){gl_FragColor=vec4(uCol*vA*0.35,1.0);}`});
  const rain=new T.Mesh(rg,rm);rain.frustumCulled=false;rain.renderOrder=10;rain.visible=false;OW.scene.add(rain);
  // ---- states and the palette adjustment applied after the skill's setTime
  const STATES={clear:{cloud:0.38,over:0,rain:0,label:'Clear'},overcast:{cloud:0.92,over:1,rain:0,label:'Overcast'},rain:{cloud:1.0,over:1,rain:1,label:'Rain'}};
  const base=OW.setTime,grey=new T.Color(),tmp=new T.Color();
  OW.setTime=function(h){base(h);const o=W.over;if(!OW.skyParts)return;const u=sm.uniforms;
    if(o>0.001){const lum=c=>{const l=c.r*0.3+c.g*0.55+c.b*0.15;return l;};['top','mid','hor'].forEach(k=>{const c=u[k].value,l=lum(c);grey.setRGB(l*0.95,l*0.98,l*1.03);c.lerp(grey,o*0.8);});
      const fc=OW.scene.fog.color,l=lum(fc);grey.setRGB(l*0.94,l*0.97,l*1.02);fc.lerp(grey,o*0.75);OW.scene.fog.density*=1+o*0.9;OW.sun.intensity*=1-0.72*o;OW.hemi.intensity*=1+0.45*o;
      OW.hemi.color.lerp(tmp.setRGB(0.75,0.78,0.82),o*0.6);}
    u.uCloud.value=W.cloud;u.uOver.value=o;u.uNightS.value=OW.night;
    if(Math.abs(OW.hour-lastEnv.h)>0.2||Math.abs(W.over-lastEnv.o)>0.08||Math.abs(W.cloud-lastEnv.c)>0.1)renderEnv();};
  OW.onUpdate(dt=>{const T2=W.target,k=Math.min(1,dt*0.25);W.cloud+=(T2.cloud-W.cloud)*k;W.over+=(T2.over-W.over)*k;W.rain+=(T2.rain-W.rain)*Math.min(1,dt*0.5);
    rm.uniforms.uAmt.value=W.rain;rain.visible=W.rain>0.02;OW.ldnWetU.value=Math.max(W.rain>0.1?Math.min(1,OW.ldnWetU.value+dt*0.08):OW.ldnWetU.value-dt*0.004,0);
    if(T2.rain>0.5)OW.ldnWetU.value=Math.max(OW.ldnWetU.value,Math.min(1,W.rain));});
  const btn=document.getElementById('wx');
  W.set=s=>{if(!STATES[s])return;W.state=s;W.target=Object.assign({},STATES[s]);if(btn)btn.textContent=STATES[s].label;};
  W.now=s=>{W.set(s);Object.assign(W,{cloud:W.target.cloud,over:W.target.over,rain:W.target.rain});OW.ldnWetU.value=W.target.rain;OW.setTime(OW.hour);};
  W.cycle=()=>W.set(W.state==='clear'?'overcast':W.state==='overcast'?'rain':'clear');
  OW.weather=W;OW.setTime(OW.hour);renderEnv();return W;};
