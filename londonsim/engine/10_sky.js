// ===================== sky, sun, moon, stars and the time of day =====================
// OW.sky() adds a gradient dome with a sun glow, a sun (DirectionalLight, also the shadow caster), a hemisphere fill,
// stars and a moon. OW.setTime(hour) blends the palette keyframes below and moves the lights; OW.night is 0 by day
// and 1 at night (use it for window and lamp glow). Sun path: rises in the east (+x), crosses the south (+z), sets west.
OW.PAL=[
  {t:0,   top:0x040914,mid:0x0a1428,hor:0x18284a,gnd:0x0b0f18,sun:0xa8b4d8,si:0.2, hs:0x3c4058,hg:0x1c1814,hi:0.38,fog:0x16223a,fd:0.00030,ex:1.0, glow:0x000000},
  {t:5.6, top:0x050b18,mid:0x0e1832,hor:0x2a2a50,gnd:0x0b0f18,sun:0xa8b4d8,si:0.2, hs:0x3c4058,hg:0x1c1814,hi:0.38,fog:0x1e2440,fd:0.00030,ex:1.0, glow:0x000000},
  {t:6.5, top:0x1a2c60,mid:0x5a4a80,hor:0xf09a78,gnd:0x3a3036,sun:0xffb890,si:0.5, hs:0x8a8ab0,hg:0x5a4a40,hi:0.45,fog:0xc08878,fd:0.00034,ex:1.05,glow:0xff9a60},
  {t:7.6, top:0x2a64b0,mid:0x86b4e0,hor:0xffd4a8,gnd:0x8a7a60,sun:0xffd8a8,si:1.0, hs:0xb8d4f0,hg:0xb09070,hi:0.45,fog:0xe8c8a8,fd:0.00026,ex:1.05,glow:0xffc080},
  {t:9.3, top:0x2a6ab8,mid:0x68ade4,hor:0xcfe8f6,gnd:0xa89878,sun:0xfff2dc,si:1.3, hs:0xcfe6ff,hg:0xc8ad85,hi:0.42,fog:0xc0dcee,fd:0.00020,ex:1.03,glow:0xfff0c0},
  {t:12.5,top:0x2462b0,mid:0x58a6e0,hor:0xc0e6fc,gnd:0xb0a080,sun:0xfffaf0,si:1.4, hs:0xd0e8ff,hg:0xd0b48a,hi:0.42,fog:0xb8daf0,fd:0.00018,ex:1.02,glow:0xfff4d0},
  {t:16.5,top:0x2864b0,mid:0x60a8e0,hor:0xd4eaf4,gnd:0xb0a080,sun:0xfff0d6,si:1.35,hs:0xd0e6ff,hg:0xd0b48a,hi:0.42,fog:0xc8e0ec,fd:0.00020,ex:1.03,glow:0xfff0c0},
  {t:18.4,top:0x2a58a0,mid:0x80a8cc,hor:0xffcc88,gnd:0x9a8060,sun:0xffc88a,si:1.2, hs:0xc8ccdc,hg:0xb89878,hi:0.45,fog:0xf0c890,fd:0.00026,ex:1.08,glow:0xffa040},
  {t:19.7,top:0x2c3470,mid:0xb46a8c,hor:0xffa058,gnd:0x6a5048,sun:0xffa870,si:0.75,hs:0xa89ab8,hg:0x8a6858,hi:0.42,fog:0xe0a080,fd:0.00034,ex:1.1, glow:0xff6020},
  {t:20.6,top:0x10183e,mid:0x3a3070,hor:0xb8605a,gnd:0x2a2028,sun:0x9a88ff,si:0.35,hs:0x5a5890,hg:0x2a2028,hi:0.42,fog:0x4a3a5a,fd:0.00034,ex:1.05,glow:0xc04030},
  {t:21.5,top:0x040914,mid:0x0a1428,hor:0x18284a,gnd:0x0b0f18,sun:0xa8b4d8,si:0.2, hs:0x3c4058,hg:0x1c1814,hi:0.38,fog:0x16223a,fd:0.00030,ex:1.0, glow:0x000000},
  {t:24,  top:0x040914,mid:0x0a1428,hor:0x18284a,gnd:0x0b0f18,sun:0xa8b4d8,si:0.2, hs:0x3c4058,hg:0x1c1814,hi:0.38,fog:0x16223a,fd:0.00030,ex:1.0, glow:0x000000}];
OW.hour=10;OW.night=0;OW.lightDir=new T.Vector3(0,1,0);   // lightDir: toward the sun (or the moon at night)
OW.sky=function(opts){opts=opts||{};const S=OW.scene;
  const sm=new T.ShaderMaterial({uniforms:{top:{value:new T.Color()},mid:{value:new T.Color()},hor:{value:new T.Color()},gnd:{value:new T.Color()},sunDir:{value:new T.Vector3(0,1,0)},sunCol:{value:new T.Color()},glow:{value:1}},
    vertexShader:'varying vec3 vDir;void main(){vDir=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.0);gl_Position=p.xyww;}',
    fragmentShader:'uniform vec3 top,mid,hor,gnd,sunCol,sunDir;uniform float glow;varying vec3 vDir;\n'+
      'void main(){vec3 d=normalize(vDir);float h=d.y;vec3 c;\n'+
      'if(h>=0.0){float t=pow(h,0.5);c=mix(hor,mid,smoothstep(0.0,0.42,t));c=mix(c,top,smoothstep(0.42,1.0,t));}else{c=mix(hor,gnd,smoothstep(0.0,0.1,-h));}\n'+
      'float s=max(dot(d,normalize(sunDir)),0.0);float hz=1.0-min(1.0,abs(h)*2.0);\n'+
      'c+=sunCol*(pow(s,5.0)*0.22*glow*(0.35+0.65*hz)+pow(s,40.0)*0.55*glow+smoothstep(0.9993,0.9997,s)*4.0*glow);\n'+
      'gl_FragColor=vec4(c,1.0);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}',side:T.BackSide,depthWrite:false,fog:false});
  const dome=new T.Mesh(new T.SphereGeometry(1,32,16),sm);dome.frustumCulled=false;dome.renderOrder=-10;dome.onBeforeRender=()=>dome.position.copy(OW.camera.position);dome.scale.setScalar(8000);S.add(dome);
  const sun=new T.DirectionalLight(0xffffff,1.3);sun.castShadow=true;S.add(sun);S.add(sun.target);
  const hemi=new T.HemisphereLight(0xcfe6ff,0xb09070,0.45);S.add(hemi);
  // stars: points on a far shell, brighter towards the zenith; a moon disc with a soft halo
  const sp=new Float32Array(1800*3),R0=OW.rng(9);for(let i=0;i<1800;i++){const u=R0()*2-1,a=R0()*Math.PI*2,y=Math.abs(u)*0.95+0.05,r=Math.sqrt(1-y*y);sp.set([Math.cos(a)*r*7000,y*7000,Math.sin(a)*r*7000],i*3);}
  const sg=new T.BufferGeometry();sg.setAttribute('position',new T.BufferAttribute(sp,3));
  const stars=new T.Points(sg,new T.PointsMaterial({color:0xffffff,size:1.6,sizeAttenuation:false,fog:false,transparent:true,depthWrite:false}));stars.frustumCulled=false;S.add(stars);
  const moon=new T.Mesh(new T.CircleGeometry(90,32),new T.MeshBasicMaterial({color:0xf4f1e6,fog:false,transparent:true}));moon.frustumCulled=false;S.add(moon);
  OW.skyParts={sm,dome,sun,hemi,stars,moon,lat:opts.lat==null?45:opts.lat,rise:opts.rise||6.6,set:opts.set||20.3};OW.sun=sun;OW.hemi=hemi;OW.setTime(OW.hour);return OW;};
const _owCa=new T.Color(),_owCb=new T.Color(),_owSun=new T.Vector3(),_owMoon=new T.Vector3();
OW.palAt=function(t){const P=OW.PAL;let a=P[0],b=P[1];for(let k=0;k<P.length-1;k++){if(t>=P[k].t&&t<P[k+1].t){a=P[k];b=P[k+1];break;}}const f=(t-a.t)/(b.t-a.t||1);
  return {col:(k,out)=>out.setHex(a[k]).lerp(_owCb.setHex(b[k]),f).convertSRGBToLinear(),num:k=>a[k]+(b[k]-a[k])*f};};
OW.setTime=function(h){h=((h%24)+24)%24;OW.hour=h;const K=OW.skyParts;if(!K)return;const P=OW.palAt(h),u=K.sm.uniforms;
  ['top','mid','hor'].forEach(k=>P.col(k,u[k].value));P.col('fog',u.gnd.value);P.col('glow',u.sunCol.value);   // below the horizon the sky is the fog colour
  const pr=(h-K.rise)/(K.set-K.rise),az=Math.max(-0.3,Math.min(1.3,pr))*Math.PI,elMax=Math.min(1.45,(90-Math.abs(K.lat)+18)*Math.PI/180),el=Math.sin(Math.max(-0.3,Math.min(1.3,pr))*Math.PI)*elMax;
  _owSun.set(Math.cos(az)*Math.cos(el),Math.sin(el),Math.sin(az)*Math.cos(el)*Math.sign(K.lat||1));u.sunDir.value.copy(_owSun);u.glow.value=Math.max(0,Math.min(1,el*6+0.6));
  const nt=h>=19?(h-19)/14:(h+5)/14,mel=Math.sin(Math.max(0,Math.min(1,nt))*Math.PI)*1.1,maz=(0.5-nt)*Math.PI;_owMoon.set(Math.sin(maz)*Math.cos(mel),Math.max(0.25,Math.sin(mel)),Math.cos(maz)*Math.cos(mel)).normalize();
  const mf=h>=12?Math.max(0,Math.min(1,(h-(K.set-0.1))/0.9)):Math.max(0,Math.min(1,((K.rise+0.7)-h)/0.9));
  OW.lightDir.copy(_owSun);if(OW.lightDir.y<0.06){OW.lightDir.y=0.06;OW.lightDir.normalize();}OW.lightDir.lerp(_owMoon,mf).normalize();
  P.col('sun',K.sun.color);K.sun.intensity=P.num('si');P.col('hs',K.hemi.color);P.col('hg',K.hemi.groundColor);K.hemi.intensity=P.num('hi');
  P.col('fog',OW.scene.fog.color);OW.scene.fog.density=P.num('fd');OW.exposure=P.num('ex');OW.renderer.toneMappingExposure=OW.exposure;
  OW.night=h<6?1:h<7.2?(7.2-h)/1.2:h<20?0:h<21.2?(h-20)/1.2:1;
  K.stars.visible=OW.night>0.02;K.stars.material.opacity=OW.night;K.moon.visible=OW.night>0.05;K.moon.material.opacity=OW.night;
  K.moon.position.copy(OW.camera.position).addScaledVector(_owMoon,6800);K.moon.lookAt(OW.camera.position);};
OW.onLate(()=>{const K=OW.skyParts;if(K&&K.moon.visible){K.moon.position.copy(OW.camera.position).addScaledVector(_owMoon,6800);K.moon.lookAt(OW.camera.position);}});
