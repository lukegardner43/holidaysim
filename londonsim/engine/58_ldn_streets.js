// ===================== London streets: ground, carriageways, pavements, kerbs, markings, bridges, rail =====================
// Per 400 m tile, from the baked pack (tools/bake.py):
//  - ground: 8 m terrain cells (water cells cut exactly along the river walls), painted from a 4 m cover raster:
//    yards and courtyards, back gardens, park grass, woods, pitches, building sites, rail ballast, hard standing;
//  - carriageway polygons (the union of every road, kerb corners rounded at junctions) in asphalt;
//  - pavement polygons 13 cm higher in 600 x 900 mm concrete flags, with granite kerbs along the carriageway edge;
//  - markings on ribbons along each road (alpha-cut, nothing else drawn): white centre lines with hazard dashes near
//    junctions, lane lines on wide roads, double yellow lines (double red on red routes), red bus lanes with their solid
//    line, zebra crossings with zig-zags, signal crossings with studs and stop lines;
//  - bridges (deck between the real bank heights, parapets, piers into the river), park paths, rail on ballast and
//    brick viaducts with arches, railings round the squares, walls and hedges.
// OW.ldnStreets(tile, data) -> {group, roadMask, streetAt(x,z)}. Masks are 1 m rasters: 1 carriageway, 2 pavement.
OW.LCOV={'.':0,r:1,g:2,f:3,p:4,c:5,k:6,i:7,b:8};
OW.ldnStreetMats=function(){if(OW._ldnSM)return OW._ldnSM;const TX=OW.ldnTextures(),U=OW.ldnMats().U,wet=OW.ldnWetU,night=OW.ldnNightU,PB=OW.ldnPBR(),PU=PB.ok?PB.U:{uPBR:{value:0}},DEF=PB.ok?{LDN_PBR:''}:{};
  // photo layers (54_ldn_pbr.js): asphalt, concrete flags, granite; a normal from the layer, perturbed in view space
  const PNRM=(uv,k)=>PB.ok?'normal=pbrPerturb(-vViewPosition,normal,'+uv+',sNR.xy,'+k+');':'';
  const s2l='vec3 s2l(vec3 c){return c*c*(0.3+0.7*c);}\n';
  const wpVS=sh=>{sh.vertexShader='varying vec3 vWP;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.0)).xyz;');};
  // ground with the cover raster (a per-tile texture, so each tile gets its own material sharing one program)
  const ground=new T.MeshStandardMaterial({roughness:0.95,color:0xffffff});
  ground.onBeforeCompile=sh=>{Object.assign(sh.uniforms,{tCov:ground.userData.tCov,uO:ground.userData.uO,tGr:{value:TX.grass},tFl:{value:TX.flags},tAs:{value:TX.asph},tGv:{value:TX.gravel},tDi:{value:TX.dirt},uWet:wet,uNight:night},PU);wpVS(sh);
    sh.fragmentShader=PB.glsl+'uniform float uPBR,uNight;\nuniform sampler2D tCov,tGr,tFl,tAs,tGv,tDi;uniform vec2 uO;uniform float uWet;varying vec3 vWP;\n'+s2l+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float gRo=0.95;vec3 gNL=vec3(0.0);{vec2 w=vWP.xz,j=1.7*vec2(sin(w.x*0.83+sin(w.y*1.31)*1.7),cos(w.y*0.77+sin(w.x*1.13)*1.9));
float id=floor(texture2D(tCov,(w-uO+j)/400.0).r*255.0+0.5);vec3 gr=s2l(texture2D(tGr,w/3.0).rgb)*1.25,c;
float n=texture2D(tDi,w*0.037).g;
if(id<0.5){
#ifdef LDN_PBR
c=mix(vec3(0.2,0.195,0.185)*pbrAlb(w/1.825,7.0),vec3(0.095,0.093,0.09)*pbrAlb(w/2.5,6.0),smoothstep(0.4,0.6,n));
#else
c=mix(s2l(texture2D(tFl,w/2.4).rgb)*0.62,s2l(texture2D(tAs,w/6.0).rgb)*0.85,smoothstep(0.4,0.6,n));
#endif
gRo=0.9;}
else if(id<1.5){c=mix(gr*0.9,s2l(texture2D(tDi,w/4.0).rgb)*0.8,smoothstep(0.55,0.75,n)*0.6);}
else if(id<2.5){c=gr*(0.92+0.16*n);}
else if(id<3.5){c=mix(gr*0.6,s2l(texture2D(tDi,w/4.0).rgb)*0.7,0.35);}
else if(id<4.5){c=gr*1.15*(0.93+0.07*step(0.5,fract(w.x/6.0)));}
else if(id<5.5){c=s2l(texture2D(tDi,w/4.0).rgb)*0.9;}
else if(id<6.5){c=s2l(texture2D(tGv,w/2.0).rgb)*0.55;}
else if(id<7.5){c=s2l(texture2D(tAs,w/6.0).rgb)*0.95;gRo=0.88;}
else{c=vec3(0.75,0.68,0.5)*(0.85+0.2*n);}
gNL=c*uNight*vec3(0.95,0.86,0.72)*(id<0.5||(id>6.5&&id<7.5)?0.45:0.1);diffuseColor.rgb=c;gRo=mix(gRo,0.35,uWet*step(id,0.5)+uWet*step(6.5,id)*step(id,7.5));}`).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=gRo;').replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gNL;');};
  ground.customProgramCacheKey=()=>'ldnGround2';Object.assign(ground.defines,DEF);
  // asphalt: world-space texture, tyre polish, patches; wet = dark and glossy
  const asph=new T.MeshStandardMaterial({roughness:0.9,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});Object.assign(asph.defines,DEF);
  asph.onBeforeCompile=sh=>{Object.assign(sh.uniforms,{tAs:{value:TX.asph},tDi:{value:TX.dirt},uWet:wet,uNight:night},PU);wpVS(sh);
    sh.fragmentShader=PB.glsl+'uniform float uPBR;\nuniform sampler2D tAs,tDi;uniform float uWet,uNight;varying vec3 vWP;\n'+s2l+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float aRo;vec3 sNR=vec3(0.5,0.5,0.9),sNL=vec3(0.0);{vec2 w=vWP.xz;float n=texture2D(tDi,w*0.021).g,p=texture2D(tDi,w*0.11+0.3).g;
#ifdef LDN_PBR
vec3 c=vec3(0.1,0.098,0.094)*mix(vec3(1.0),pbrAlb(w/2.5,6.0),uPBR);sNR=mix(sNR,pbrNR(w/2.5,6.0),uPBR);
#else
vec3 c=s2l(texture2D(tAs,w/6.0).rgb)*0.78;
#endif
c*=0.84+0.28*n;c=mix(c,c*0.72,step(0.72,p)*0.6);c=mix(c,c*1.18,smoothstep(0.62,0.8,texture2D(tDi,w*0.013+0.5).g)*0.5);
float pud=smoothstep(0.55,0.75,texture2D(tDi,w*0.05+0.7).g);c*=1.0-0.45*uWet;sNL=c*uNight*vec3(0.95,0.86,0.72)*(0.45+0.35*n);aRo=mix(0.82+0.15*sNR.z,mix(0.32,0.05,pud),uWet);diffuseColor.rgb=c;}`).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=aRo;').replace('#include <normal_fragment_maps>',PNRM('vWP.xz/2.5','0.9*(1.0-uWet*0.7)')).replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=sNL;');};
  asph.customProgramCacheKey=()=>'ldnAsph2';
  const pave=PB.ok?new T.MeshStandardMaterial({roughness:0.85}):new T.MeshStandardMaterial({roughness:0.85,normalMap:TX.flagsN,normalScale:new T.Vector2(0.5,0.5)});Object.assign(pave.defines,DEF);
  pave.onBeforeCompile=sh=>{Object.assign(sh.uniforms,{tFl:{value:TX.flags},tDi:{value:TX.dirt},uWet:wet,uNight:night},PU);wpVS(sh);
    sh.fragmentShader=PB.glsl+'uniform float uPBR,uNight;\nuniform sampler2D tFl,tDi;uniform float uWet;varying vec3 vWP;\n'+s2l+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float pRo;vec3 sNR=vec3(0.5,0.5,0.9),sNL=vec3(0.0);{vec2 w=vWP.xz;
#ifdef LDN_PBR
vec3 c=vec3(0.2,0.196,0.188)*mix(vec3(1.0),mix(vec3(1.0),pbrAlb(w/1.825,7.0),0.85),uPBR);sNR=mix(sNR,pbrNR(w/1.825,7.0),uPBR);
#else
vec3 c=s2l(texture2D(tFl,w/2.4).rgb)*0.82;
#endif
float n=texture2D(tDi,w*0.03).g;c*=0.84+0.26*n;c*=1.0-0.12*smoothstep(0.6,0.85,texture2D(tDi,w*0.17+0.2).g);c*=1.0-0.35*uWet;pRo=mix(0.78+0.2*sNR.z,0.3,uWet);sNL=c*uNight*vec3(1.0,0.85,0.66)*(0.4+0.3*n);diffuseColor.rgb=c;}`).replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=sNL;')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=pRo;').replace('#include <normal_fragment_maps>',PB.ok?PNRM('vWP.xz/1.825','1.0'):'vec3 mapN=texture2D(normalMap,vWP.xz/2.4).xyz*2.0-1.0;mapN.xy*=normalScale;normal=perturbNormal2Arb(-vViewPosition,normal,mapN,faceDirection);');};
  pave.customProgramCacheKey=()=>'ldnPave2';
  const kerbT=TX.kerb.clone();kerbT.needsUpdate=true;
  const kerb=new T.MeshStandardMaterial({map:kerbT,color:0xc8c6c0,roughness:0.75});
  if(PB.ok){kerb.map=null;kerb.color.setRGB(0.26,0.255,0.25);Object.assign(kerb.defines,DEF);
    kerb.onBeforeCompile=sh=>{Object.assign(sh.uniforms,PU);sh.vertexShader='varying vec3 vWP;\nvarying vec3 vWN;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.0)).xyz;vWN=normalize(mat3(modelMatrix)*objectNormal);');
      sh.fragmentShader=PB.glsl+'uniform float uPBR;\nvarying vec3 vWP;\nvarying vec3 vWN;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
vec3 sNR;vec2 kUV;{vec3 wn=abs(normalize(vWN));kUV=wn.y>0.7?vWP.xz:(wn.x>wn.z?vWP.zy:vWP.xy);kUV/=1.0;diffuseColor.rgb*=mix(vec3(1.0),pbrAlb(kUV,8.0),uPBR);sNR=mix(vec3(0.5,0.5,0.9),pbrNR(kUV,8.0),uPBR);}`)
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=0.55+0.35*sNR.z;').replace('#include <normal_fragment_maps>','normal=pbrPerturb(-vViewPosition,normal,kUV,sNR.xy,0.7);');};
    kerb.customProgramCacheKey=()=>'ldnKerb2';}
  // markings on ribbons: aR = (w, class, oneway, flags: 1 red route, 2/4 bus lane fwd/back), aJ = (junction dist, crossing du, crossing type, 0)
  const mark=new T.MeshStandardMaterial({roughness:0.6,alphaTest:0.5,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});mark.alphaToCoverage=!!(OW.post&&OW.Q.msaa);
  Object.assign(mark.defines,DEF);mark.onBeforeCompile=sh=>{sh.uniforms.tAs={value:TX.asph};sh.uniforms.uWet=wet;sh.uniforms.uNight=night;Object.assign(sh.uniforms,PU);
    sh.vertexShader='attribute vec4 aR;\nattribute vec4 aJ;\nvarying vec4 vR;\nvarying vec4 vJ;\nvarying vec2 vF;\nvarying vec3 vWP;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvR=aR;vJ=aJ;vF=uv;vWP=(modelMatrix*vec4(transformed,1.0)).xyz;');
    sh.fragmentShader=PB.glsl+'uniform float uPBR,uNight;\nuniform sampler2D tAs;uniform float uWet;varying vec4 vR;varying vec4 vJ;varying vec2 vF;varying vec3 vWP;\n'+s2l+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float mRo=0.55,bus=0.0;vec3 sNR=vec3(0.5,0.5,0.9),ASP=vec3(1.0),mNL=vec3(0.0);
#ifdef LDN_PBR
ASP=mix(vec3(1.0),pbrAlb(vWP.xz/2.5,6.0),uPBR);sNR=mix(sNR,pbrNR(vWP.xz/2.5,6.0),uPBR);
#endif
{float u=vF.x,v=vF.y,av=abs(v),w=vR.x,hw=w*0.5,cls=floor(vR.y+0.5),ow=floor(vR.z+0.5),fl=floor(vR.w+0.5),ed=vJ.x,du=vJ.y,ct=floor(vJ.z+0.5),adu=abs(du);
float red=mod(fl,2.0),busF=mod(floor(fl/2.0),2.0),busB=mod(floor(fl/4.0),2.0);
vec3 white=vec3(0.86),yel=vec3(0.86,0.66,0.08),rr=vec3(0.62,0.05,0.04);vec3 c=white;float m=0.0;
float wear=0.75+0.25*texture2D(tAs,vWP.xz/1.3).g;
// bus lanes: the nearside lane in each direction, red surface with a solid white line
if(busF>0.5&&v<-(hw-3.1)&&ed>2.0&&adu>2.5){c=vec3(0.2,0.042,0.036)*(0.85+0.15*wear);bus=1.0;m=1.0;mRo=0.85;if(abs(v+(hw-3.1))<0.13)c=white;}
if(busB>0.5&&v>(hw-3.1)&&ed>2.0&&adu>2.5){c=vec3(0.2,0.042,0.036)*(0.85+0.15*wear);bus=1.0;m=1.0;mRo=0.85;if(abs(v-(hw-3.1))<0.13)c=white;}
// centre line (hazard dashes near junctions and crossings), lane lines on wide roads
if(ow<0.5&&w>=5.4&&ed>max(w*0.5,4.5)+1.0&&!(ct>0.5&&adu<2.2)){float near=ed<w+12.0||(ct>0.5&&adu<14.0)?1.0:0.0;float d=near>0.5?step(fract(u/4.5),0.66):step(fract(u/9.0),0.33);
  if(av<0.06&&d>0.5){c=white;m=1.0;}}
if(w>=11.5&&ed>w*0.5+1.0){float lv=abs(av-hw*0.5);if(lv<0.05&&step(fract(u/9.0),0.33)>0.5){c=white;m=1.0;}}
if(ow>0.5&&w>=7.5&&ed>w*0.5+1.0){if(abs(v)<0.05&&step(fract(u/9.0),0.33)>0.5){c=white;m=1.0;}}
// kerbside: double yellow / double red lines (stop short of crossings' zig-zags)
bool lines=(cls>1.5||ed<14.0)&&ed>max(hw,4.5)+0.6;if(lines&&!(ct==1.0&&adu<13.0)&&!(busF>0.5&&v<0.0)&&!(busB>0.5&&v>0.0)){float a1=abs(av-(hw-0.3)),a2=abs(av-(hw-0.16));if(min(a1,a2)<0.045){c=red>0.5?rr:yel;m=1.0;}}
else if(cls<1.5&&!(ct==1.0&&adu<13.0)&&ed>=14.0){float a1=abs(av-(hw-2.1));if(a1<0.05&&step(fract(u/1.0),0.5)>0.5){c=white;m=1.0;}}   // parking bay edge
// zebra: stripes across the road (each 0.6 m), zig-zags on the approaches; signal crossing: studs and stop lines
if(ct==1.0){if(adu<1.4&&av<hw-0.15){if(fract(v/1.2+0.5)<0.5){c=white;m=1.0;}else{m=max(m,0.0);}}
  else if(adu>=1.4&&adu<13.0){float t=fract(u/1.5);float zz=abs(t-0.5)*2.0;float zlat=hw-0.45+(zz-0.5)*0.5;if(abs(av-zlat)<0.06||(ow<0.5&&abs(v-(zz-0.5)*0.5*sign(du))<0.06)){c=white;m=1.0;}}}
if(ct==2.0){if(abs(adu-1.6)<0.09&&fract(v/0.45)<0.45&&av<hw-0.2){c=white;m=1.0;}
  if(adu>2.9&&adu<3.2&&((du<0.0&&v<0.1)||(du>0.0&&v>-0.1))&&av<hw-0.15){c=white;m=1.0;}}
c*=wear;c*=mix(vec3(1.0),ASP,bus>0.5&&c.g<0.2?1.0:0.4);c*=1.0-0.3*uWet;diffuseColor=vec4(c,m);mNL=c*uNight*vec3(0.95,0.86,0.72)*0.45;}`).replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=mNL;').replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(mRo,0.2,uWet);').replace('#include <normal_fragment_maps>',PNRM('vWP.xz/2.5','0.8*(1.0-uWet*0.7)'));};
  mark.customProgramCacheKey=()=>'ldnMark2';
  const path=new T.MeshStandardMaterial({roughness:0.9,alphaTest:0.5,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});path.alphaToCoverage=!!(OW.post&&OW.Q.msaa);
  path.onBeforeCompile=sh=>{Object.assign(sh.uniforms,{tAs:{value:TX.asph},tSe:{value:TX.setts},tGv:{value:TX.gravel},tDi:{value:TX.dirt},tFl:{value:TX.flags},uWet:wet,uNight:night});
    sh.vertexShader='attribute vec2 aP;\nvarying vec2 vP;\nvarying vec2 vF;\nvarying vec3 vWP;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvP=aP;vF=uv;vWP=(modelMatrix*vec4(transformed,1.0)).xyz;');
    sh.fragmentShader='uniform sampler2D tAs,tSe,tGv,tDi,tFl;uniform float uWet,uNight;varying vec2 vP;varying vec2 vF;varying vec3 vWP;\n'+s2l+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
vec3 pNL=vec3(0.0);{float k=floor(vP.y+0.5),hw=vP.x*0.5,av=abs(vF.y);vec2 w=vWP.xz;vec3 c;float nz=texture2D(tDi,w*0.08).g;
if(k<0.5)c=s2l(texture2D(tAs,w/6.0).rgb)*0.85;else if(k<1.5)c=s2l(texture2D(tFl,w/2.4).rgb)*0.9;else if(k<2.5)c=s2l(texture2D(tGv,w/3.0).rgb)*0.85;else if(k<3.5)c=s2l(texture2D(tDi,w/4.0).rgb);else{c=s2l(texture2D(tSe,w/1.6).rgb)*0.8;if(fract(vF.x/0.32)<0.1)c*=0.55;}
float edge=av-hw+(nz-0.5)*0.35;c*=1.0-0.3*uWet;diffuseColor=vec4(c,1.0-smoothstep(-0.05,0.2,edge));pNL=c*uNight*vec3(0.95,0.86,0.72)*0.3;}`).replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=pNL;');};
  path.customProgramCacheKey=()=>'ldnPath';
  const stoneT=TX.stone.clone();stoneT.needsUpdate=true;stoneT.repeat.set(1/2.4,1/2.4);
  const bridge=new T.MeshStandardMaterial({map:stoneT,color:0xbab4aa,roughness:0.85});
  const iron=new T.MeshStandardMaterial({color:OW.lin(0x1a1d1c),roughness:0.5,metalness:0.6});
  const ballast=new T.MeshStandardMaterial({map:(()=>{const t=TX.gravel.clone();t.needsUpdate=true;t.repeat.set(1/2,1/2);return t;})(),color:0x8a8070,roughness:0.95});
  const railing=new T.MeshStandardMaterial({color:OW.lin(0x111312),roughness:0.45,metalness:0.5,alphaTest:0.5,side:T.DoubleSide});railing.alphaToCoverage=!!(OW.post&&OW.Q.msaa);
  railing.onBeforeCompile=sh=>{sh.vertexShader='varying vec2 vF;\n'+sh.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvF=uv;');
    sh.fragmentShader='varying vec2 vF;\n'+sh.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n{float b=step(fract(vF.x/0.13),0.18),tp=step(abs(vF.y-0.95),0.03)+step(abs(vF.y-0.12),0.025);float spear=step(1.0,vF.y)*step(abs(fract(vF.x/0.13)-0.09),0.05*(1.12-vF.y)/0.12);diffuseColor.a=max(max(b*step(vF.y,1.0),tp),spear);}');};
  railing.customProgramCacheKey=()=>'ldnRail';
  const hedge=new T.MeshStandardMaterial({color:OW.lin(0x2f4a22),roughness:0.95,map:(()=>{const t=TX.grass.clone();t.needsUpdate=true;t.repeat.set(1/1.5,1/1.5);return t;})()});
  OW._ldnSM={ground,asph,pave,kerb,mark,path,bridge,iron,ballast,railing,hedge};return OW._ldnSM;};

// rasterise rings (decimetres from the tile corner) into a 1 m mask
OW._ldnRaster=function(mask,polys,val){for(const poly of polys){let zmin=1e9,zmax=-1e9;for(const r of poly)for(let i=1;i<r.length;i+=2){zmin=Math.min(zmin,r[i]);zmax=Math.max(zmax,r[i]);}
    for(let j=Math.max(0,Math.floor(zmin/10));j<=Math.min(399,Math.ceil(zmax/10));j++){const z=(j+0.5)*10,xs=[];for(const r of poly){for(let i=0,n=r.length;i<n;i+=2){const k=(i+2)%n,za=r[i+1],zb=r[k+1];if((za<=z&&zb>z)||(zb<=z&&za>z))xs.push(r[i]+(z-za)/(zb-za)*(r[k]-r[i]));}}
      xs.sort((a,b)=>a-b);for(let q=0;q+1<xs.length;q+=2)for(let i=Math.max(0,Math.ceil(xs[q]/10-0.5));i<=Math.min(399,Math.floor(xs[q+1]/10-0.5));i++)mask[j*400+i]=val;}}};
// triangulate rings (with holes) and drape on the ground: long edges are split so the surface follows the terrain
OW._ldnDrape=function(polys,tx,tz,lift,maxE){const L=OW.L,P=[],I=[];maxE=maxE||5;
  for(const poly of polys){const outer=[],holes=[];for(let i=0;i<poly[0].length;i+=2)outer.push(new T.Vector2(tx+poly[0][i]/10,tz+poly[0][i+1]/10));
    for(let h=1;h<poly.length;h++){const hr=[];for(let i=0;i<poly[h].length;i+=2)hr.push(new T.Vector2(tx+poly[h][i]/10,tz+poly[h][i+1]/10));if(hr.length>=3)holes.push(hr);}
    if(outer.length<3)continue;let tr;try{tr=T.ShapeUtils.triangulateShape(outer,holes);}catch(e){continue;}const all=outer.concat(...holes);
    const sub=(a,b,c,d)=>{const ab=Math.hypot(a.x-b.x,a.y-b.y),bc=Math.hypot(b.x-c.x,b.y-c.y),ca=Math.hypot(c.x-a.x,c.y-a.y),m=Math.max(ab,bc,ca);
      if(m>maxE&&d<7){if(m===ab){const q=new T.Vector2((a.x+b.x)/2,(a.y+b.y)/2);sub(a,q,c,d+1);sub(q,b,c,d+1);}else if(m===bc){const q=new T.Vector2((b.x+c.x)/2,(b.y+c.y)/2);sub(a,b,q,d+1);sub(a,q,c,d+1);}else{const q=new T.Vector2((c.x+a.x)/2,(c.y+a.y)/2);sub(a,b,q,d+1);sub(q,b,c,d+1);}return;}
      const o=P.length/3;for(const v of [a,c,b])P.push(v.x,L.heightAt(v.x,v.y)+lift,v.y);I.push(o,o+1,o+2);};
    for(const t of tr)sub(all[t[0]],all[t[1]],all[t[2]],0);}
  if(!P.length)return null;const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setIndex(I);
  const N=new Float32Array(P.length);for(let i=1;i<N.length;i+=3)N[i]=1;g.setAttribute('normal',new T.BufferAttribute(N,3));g.computeBoundingSphere();return g;};
OW.ldnStreets=function(ti,tj,D){const L=OW.L,TL=L.T,tx=ti*TL,tz=tj*TL,M=OW.ldnStreetMats(),grp=new T.Group(),UP=new T.Vector3(0,1,0);grp.name='streets_'+ti+'_'+tj;
  const mask=new Uint8Array(400*400);if(D.C)OW._ldnRaster(mask,D.C,1);if(D.P)OW._ldnRaster(mask,D.P,2);
  const add=(g,m,cast,name)=>{if(!g)return null;const me=new T.Mesh(g,m);me.receiveShadow=true;me.castShadow=!!cast;me.matrixAutoUpdate=false;me.name=name||'';grp.add(me);return me;};
  // ---- ground: 8 m cells minus water, edge cells clipped exactly
  {const NW=50,C=8,wf=new Set(D.wf||[]),P=[],I=[],idx=new Int32Array(51*51).fill(-1);
    const vtx=(x,z)=>{P.push(x,L.heightAt(x,z),z);return P.length/3-1;};
    for(let j=0;j<NW;j++)for(let i=0;i<NW;i++){if(wf.has(j*NW+i))continue;const q=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(([a,b])=>{const k=b*51+a;if(idx[k]<0)idx[k]=vtx(tx+a*C,tz+b*C);return idx[k];});I.push(q[0],q[3],q[1],q[1],q[3],q[2]);}
    (D.we||[]).forEach(([cell,ring])=>{const pts=[];for(let i=0;i<ring.length;i+=2)pts.push(new T.Vector2(tx+ring[i]/10,tz+ring[i+1]/10));if(pts.length<3)return;let tr;try{tr=T.ShapeUtils.triangulateShape(pts,[]);}catch(e){return;}
      const o=P.length/3;pts.forEach(p=>P.push(p.x,L.heightAt(p.x,p.y),p.y));tr.forEach(t=>I.push(o+t[0],o+t[2],o+t[1]));});
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setIndex(I);g.computeVertexNormals();
    // make sure every triangle faces up
    const pa=g.attributes.position,ix=g.index.array;for(let t=0;t<ix.length;t+=3){const a=ix[t],b=ix[t+1],c=ix[t+2],ux=pa.getX(b)-pa.getX(a),uz=pa.getZ(b)-pa.getZ(a),vx=pa.getX(c)-pa.getX(a),vz=pa.getZ(c)-pa.getZ(a);if(uz*vx-ux*vz<0){ix[t+1]=c;ix[t+2]=b;}}
    g.computeVertexNormals();g.computeBoundingSphere();
    const cov=new Uint8Array(100*100);if(D.g){let k=0;const re=/([a-z.])(\d*)/g;let m;while((m=re.exec(D.g))){const n=m[2]?+m[2]:1;cov.fill(OW.LCOV[m[1]]||0,k,k+n);k+=n;}}
    const ct=new T.DataTexture(cov,100,100,T.RedFormat,T.UnsignedByteType);ct.minFilter=ct.magFilter=T.NearestFilter;ct.flipY=false;ct.needsUpdate=true;
    const gm=M.ground.clone();gm.userData.tCov={value:ct};gm.userData.uO={value:new T.Vector2(tx,tz)};gm.onBeforeCompile=sh=>{sh.uniforms.tCov=gm.userData.tCov;sh.uniforms.uO=gm.userData.uO;M.ground.onBeforeCompile.call(gm,sh);};
    // the shared hook reads ground.userData: point it at this tile's uniforms during compile
    gm.onBeforeCompile=sh=>{const keep=M.ground.userData;M.ground.userData=gm.userData;M.ground.onBeforeCompile(sh);M.ground.userData=keep;};gm.customProgramCacheKey=()=>'ldnGround2';Object.assign(gm.defines,M.ground.defines);
    add(g,gm,false,'ground');grp.userData.disposeTex=[ct];}
  // ---- carriageway and pavement
  if(D.C)add(OW._ldnDrape(D.C,tx,tz,0.03,5),M.asph,false,'carriageway');
  if(D.P)add(OW._ldnDrape(D.P,tx,tz,0.16,5),M.pave,false,'pavement');
  // kerbs: a granite face from the road up to the pavement, and a 30 cm top
  if(D.K){const P=[],N=[],U=[],I=[];const roadAt=(x,z)=>{const i=Math.floor(x-tx),j=Math.floor(z-tz);return i>=0&&j>=0&&i<400&&j<400?mask[j*400+i]===1:false;};
    D.K.forEach(k=>{for(let i=0;i+3<k.length;i+=2){const ax=tx+k[i]/10,az=tz+k[i+1]/10,bx=tx+k[i+2]/10,bz=tz+k[i+3]/10,l=Math.hypot(bx-ax,bz-az);if(l<0.02)continue;
      let nx=-(bz-az)/l,nz=(bx-ax)/l;const mx=(ax+bx)/2,mz=(az+bz)/2;if(!roadAt(mx+nx*0.6,mz+nz*0.6)&&roadAt(mx-nx*0.6,mz-nz*0.6)){nx=-nx;nz=-nz;}   // n points into the road
      const ya=L.heightAt(ax,az),yb=L.heightAt(bx,bz),o=P.length/3,tx2=-nx*0.3,tz2=-nz*0.3;
      P.push(ax,ya+0.02,az,bx,yb+0.02,bz,bx,yb+0.165,bz,ax,ya+0.165,az, ax,ya+0.165,az,bx,yb+0.165,bz,bx+tx2,yb+0.165,bz+tz2,ax+tx2,ya+0.165,az+tz2);
      for(let q=0;q<4;q++)N.push(nx,0,nz);for(let q=0;q<4;q++)N.push(0,1,0);U.push(0,0,l,0,l,0.15,0,0.15, 0,0,l,0,l,0.3,0,0.3);
      const fl=(bx-ax)*nz-(bz-az)*nx>0;I.push(...(fl?[o,o+1,o+2,o,o+2,o+3]:[o,o+2,o+1,o,o+3,o+2]));const t2=o+4,c2=((bx-ax)*tz2-(bz-az)*tx2)<0;I.push(...(c2?[t2,t2+1,t2+2,t2,t2+2,t2+3]:[t2,t2+2,t2+1,t2,t2+3,t2+2]));}});
    if(P.length){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.setIndex(I);g.computeBoundingSphere();add(g,M.kerb,false,'kerbs');}}
  // ---- markings: ribbons along the roads, junctions from shared vertices, crossings projected onto them
  if(D.r){const key=(x,z)=>x+','+z,nodes=new Map();D.r.forEach(r=>{const f=r[0];for(let i=0;i<f.length;i+=2){const k=key(f[i],f[i+1]);nodes.set(k,(nodes.get(k)||0)+1);}});
    const cr=[];(D.cross||[]).forEach(c=>cr.push([tx+c[0]/10,tz+c[1]/10,c[4]]));(D.sig||[]).forEach(c=>cr.push([tx+c[0]/10,tz+c[1]/10,2]));
    const P=[],N=[],U=[],R=[],J=[],I=[];
    D.r.forEach(r=>{const [f,w,cls,ow,red,bus]=r,hw=w/2,pts=[];for(let i=0;i<f.length;i+=2)pts.push([tx+f[i]/10,tz+f[i+1]/10,nodes.get(key(f[i],f[i+1]))>1]);if(pts.length<2)return;
      const d=[],ju=[];let len=0;for(let i=0;i<pts.length-1;i++){const [x0,z0,j0]=pts[i],[x1,z1]=pts[i+1],l=Math.hypot(x1-x0,z1-z0),n=Math.max(1,Math.ceil(l/2));if(j0)ju.push(len);for(let k=0;k<n;k++)d.push([x0+(x1-x0)*k/n,z0+(z1-z0)*k/n,len+l*k/n]);len+=l;}
      const lp=pts[pts.length-1];d.push([lp[0],lp[1],len]);if(lp[2])ju.push(len);
      // crossings on this road
      const cu=[];cr.forEach(c=>{let best=1e9,bu=0,acc=0;for(let i=0;i<pts.length-1;i++){const [x0,z0]=pts[i],[x1,z1]=pts[i+1],ex=x1-x0,ez=z1-z0,l2=ex*ex+ez*ez||1,t=Math.max(0,Math.min(1,((c[0]-x0)*ex+(c[1]-z0)*ez)/l2)),dd=Math.hypot(x0+ex*t-c[0],z0+ez*t-c[1]);if(dd<best){best=dd;bu=acc+Math.sqrt(l2)*t;}acc+=Math.sqrt(l2);}if(best<2.5)cu.push([bu,c[2]]);});
      const fl=(red?1:0)+((bus&1)?2:0)+((bus&2)?4:0),o=P.length/3;
      d.forEach((p,i)=>{const a=d[Math.max(0,i-1)],b=d[Math.min(d.length-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1,sx=-dz/l,sz=dx/l,ed=ju.reduce((m,uj)=>Math.min(m,Math.abs(p[2]-uj)),999);
        let du=99,ct=0;cu.forEach(([u0,t])=>{if(Math.abs(p[2]-u0)<Math.abs(du)){du=p[2]-u0;ct=t;}});
        [-hw,hw].forEach(v=>{const x=p[0]+sx*v,z=p[1]+sz*v;P.push(x,L.heightAt(x,z)+0.045,z);N.push(0,1,0);U.push(p[2],v);R.push(w,cls,ow===0?0:1,fl);J.push(ed,du,ct,0);});});
      for(let i=0;i<d.length-1;i++){const a=o+i*2,b=a+2;I.push(a,a+1,b+1,a,b+1,b);}});
    if(P.length){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));
      g.setAttribute('aR',new T.Float32BufferAttribute(R,4));g.setAttribute('aJ',new T.Float32BufferAttribute(J,4));g.setIndex(I);g.computeBoundingSphere();
      // winding: make the ribbon face up
      const ix=g.index.array,pa=g.attributes.position;for(let t=0;t<ix.length;t+=3){const a=ix[t],b=ix[t+1],c=ix[t+2],ux=pa.getX(b)-pa.getX(a),uz=pa.getZ(b)-pa.getZ(a),vx=pa.getX(c)-pa.getX(a),vz=pa.getZ(c)-pa.getZ(a);if(uz*vx-ux*vz<0){ix[t+1]=c;ix[t+2]=b;}}
      add(g,M.mark,false,'markings');}}
  // ---- paths (park paths, alleys, steps)
  if(D.pa){const P=[],N=[],U=[],A=[],I=[];D.pa.forEach(([f,w,k])=>{const pts=[];for(let i=0;i<f.length;i+=2)pts.push([tx+f[i]/10,tz+f[i+1]/10]);const hw=w/2+0.25,d=[];let len=0;
      for(let i=0;i<pts.length-1;i++){const [x0,z0]=pts[i],[x1,z1]=pts[i+1],l=Math.hypot(x1-x0,z1-z0),n=Math.max(1,Math.ceil(l/2));for(let q=0;q<n;q++)d.push([x0+(x1-x0)*q/n,z0+(z1-z0)*q/n,len+l*q/n]);len+=l;}d.push([...pts[pts.length-1],len]);
      const o=P.length/3;d.forEach((p,i)=>{const a=d[Math.max(0,i-1)],b=d[Math.min(d.length-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1,sx=-dz/l,sz=dx/l;
        [-hw,hw].forEach(v=>{const x=p[0]+sx*v,z=p[1]+sz*v;P.push(x,L.heightAt(x,z)+0.06,z);N.push(0,1,0);U.push(p[2],v);A.push(w,k);});});
      for(let i=0;i<d.length-1;i++){const a=o+i*2,b=a+2;I.push(a,a+1,b+1,a,b+1,b);}});
    if(P.length){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.setAttribute('aP',new T.Float32BufferAttribute(A,2));g.setIndex(I);
      const ix=g.index.array,pa=g.attributes.position;for(let t=0;t<ix.length;t+=3){const a=ix[t],b=ix[t+1],c=ix[t+2],ux=pa.getX(b)-pa.getX(a),uz=pa.getZ(b)-pa.getZ(a),vx=pa.getX(c)-pa.getX(a),vz=pa.getZ(c)-pa.getZ(a);if(uz*vx-ux*vz<0){ix[t+1]=c;ix[t+2]=b;}}
      g.computeBoundingSphere();add(g,M.path,false,'paths');}}
  // ---- boxes (bridges, piers, viaducts, walls): one buffer per material
  const BX={};const box=(mat,x,z,dx,dz,hl,hd,y0,y1,uvS)=>{const B=BX[mat]||(BX[mat]={P:[],N:[],U:[]});const ex=dx*hl,ez=dz*hl,nx=dz*hd,nz=-dx*hd,c=[[x-ex-nx,z-ez-nz],[x+ex-nx,z+ez-nz],[x+ex+nx,z+ez+nz],[x-ex+nx,z-ez+nz]];
    const q=(a,b,cc,d,n,uv)=>{[a,b,cc,a,cc,d].forEach((p,i)=>{B.P.push(p[0],p[1],p[2]);B.N.push(n[0],n[1],n[2]);const t=uv[[0,1,2,0,2,3][i]];B.U.push(t[0],t[1]);});};
    for(let i=0;i<4;i++){const p=c[i],r=c[(i+1)%4],l=Math.hypot(r[0]-p[0],r[1]-p[1])||1;q([p[0],y0,p[1]],[r[0],y0,r[1]],[r[0],y1,r[1]],[p[0],y1,p[1]],[(r[1]-p[1])/l,0,-(r[0]-p[0])/l],[[0,y0],[l,y0],[l,y1],[0,y1]]);}
    const tp=c.map(p=>[p[0],y1,p[1]]),bt=c.map(p=>[p[0],y0,p[1]]);q(tp[0],tp[3],tp[2],tp[1],[0,1,0],c.map(p=>[p[0],p[1]]));q(bt[0],bt[1],bt[2],bt[3],[0,-1,0],c.map(p=>[p[0],p[1]]));};
  // ---- bridges: deck between the banks over a slight arch, pavements, parapets, piers in the water
  const decks=[];
  if(D.br){const roadBr=D.br.filter(b=>!b[3]);const rib={asph:{P:[],I:[]},pave:{P:[],I:[]}};
    D.br.forEach(b=>{const [f,w,cls,ped,kind,layer,ends,Ltot,s0]=b,pts=[];for(let i=0;i<f.length;i+=2)pts.push([tx+f[i]/10,tz+f[i+1]/10]);if(pts.length<2)return;
      if(ped){const mx=(pts[0][0]+pts[pts.length-1][0])/2,mz=(pts[0][1]+pts[pts.length-1][1])/2;let near=false;
        roadBr.forEach(rb=>{const f2=rb[0];for(let i=0;i+3<f2.length&&!near;i+=2){const ax=tx+f2[i]/10,az=tz+f2[i+1]/10,bx=tx+f2[i+2]/10,bz=tz+f2[i+3]/10,ex=bx-ax,ez=bz-az,l2=ex*ex+ez*ez||1,u=Math.max(0,Math.min(1,((mx-ax)*ex+(mz-az)*ez)/l2));
          if(Math.hypot(ax+ex*u-mx,az+ez*u-mz)<rb[1]/2+9)near=true;}});if(near)return;}
      const arch=Math.min(1.6,Ltot*0.012),deck=t=>Math.max(ends[0]+(ends[1]-ends[0])*t+Math.sin(Math.PI*t)*arch+0.1,0);
      const sw=ped?0:2.6,hw=w/2;let s=s0;const d=[];for(let i=0;i<pts.length-1;i++){const [x0,z0]=pts[i],[x1,z1]=pts[i+1],l=Math.hypot(x1-x0,z1-z0),n=Math.max(1,Math.ceil(l/3));for(let k=0;k<n;k++)d.push([x0+(x1-x0)*k/n,z0+(z1-z0)*k/n,s+l*k/n]);s+=l;}d.push([...pts[pts.length-1],s]);
      const yAt=p=>Math.max(deck(Math.max(0,Math.min(1,p[2]/(Ltot||1)))),L.heightAt(p[0],p[1])+0.05);
      const strip=(R2,v0,v1,lift)=>{const o=R2.P.length/3;d.forEach((p,i)=>{const a=d[Math.max(0,i-1)],c=d[Math.min(d.length-1,i+1)],dx=c[0]-a[0],dz=c[1]-a[1],l=Math.hypot(dx,dz)||1,sx=-dz/l,sz=dx/l,y=yAt(p)+lift;
          R2.P.push(p[0]+sx*v0,y,p[1]+sz*v0,p[0]+sx*v1,y,p[1]+sz*v1);});for(let i=0;i<d.length-1;i++){const a=o+i*2,c=a+2;R2.I.push(a,a+1,c+1,a,c+1,c);}};
      d.forEach(p=>decks.push([p[0],p[1],yAt(p)+(ped?0.16:0.03),hw+sw+0.3]));
      if(ped)strip(rib.pave,-hw,hw,0.16);else{strip(rib.asph,-hw,hw,0.03);strip(rib.pave,-hw-sw,-hw,0.16);strip(rib.pave,hw,hw+sw,0.16);}
      for(let i=0;i<d.length-1;i++){const p=d[i],q=d[i+1],dx=q[0]-p[0],dz=q[1]-p[1],l=Math.hypot(dx,dz)||1,ux=dx/l,uz=dz/l,sx=-uz,sz=ux,mx=(p[0]+q[0])/2,mz=(p[1]+q[1])/2,y=(yAt(p)+yAt(q))/2,ow=hw+sw;
        box('bridge',mx,mz,ux,uz,l/2+0.02,ow,y-1.3,y-0.02);   // deck slab
        [-1,1].forEach(sg=>box(ped?'iron':'bridge',mx+sx*sg*(ow+0.25),mz+sz*sg*(ow+0.25),ux,uz,l/2+0.03,ped?0.05:0.25,y,y+(ped?1.15:1.1)));
        const wtr=L.waterAt(mx,mz);if(wtr&&Math.floor(p[2]/32)!==Math.floor(q[2]/32))box('bridge',mx,mz,ux,uz,2.2,ow+0.4,wtr.level-3,y-1.2);}});
    [['asph',M.asph],['pave',M.pave]].forEach(([k,m])=>{const R2=rib[k];if(!R2.P.length)return;const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(R2.P,3));g.setIndex(R2.I);
      const ix=g.index.array,pa=g.attributes.position;for(let t=0;t<ix.length;t+=3){const a=ix[t],b=ix[t+1],c=ix[t+2],ux=pa.getX(b)-pa.getX(a),uz=pa.getZ(b)-pa.getZ(a),vx=pa.getX(c)-pa.getX(a),vz=pa.getZ(c)-pa.getZ(a);if(uz*vx-ux*vz<0){ix[t+1]=c;ix[t+2]=b;}}
      g.computeVertexNormals();g.computeBoundingSphere();add(g,m,false,'bridge_'+k);});}
  // ---- rail: ballast and two rails per track; viaducts are brick with arches (façade shader, style 0, arch flag)
  const viaW={P:[],N:[],C:[],U:[],A:[],B:[],D:[],T:[]};
  if(D.rl){D.rl.forEach(([f,via,light])=>{const pts=[];for(let i=0;i<f.length;i+=2)pts.push([tx+f[i]/10,tz+f[i+1]/10]);
    for(let i=0;i<pts.length-1;i++){const [x0,z0]=pts[i],[x1,z1]=pts[i+1],l=Math.hypot(x1-x0,z1-z0);if(l<0.1)continue;const ux=(x1-x0)/l,uz=(z1-z0)/l,sx=-uz,sz=ux,n=Math.ceil(l/6);
      for(let k=0;k<n;k++){const a=k/n,b=(k+1)/n,ax=x0+(x1-x0)*a,az=z0+(z1-z0)*a,bx=x0+(x1-x0)*b,bz=z0+(z1-z0)*b,mx=(ax+bx)/2,mz=(az+bz)/2,sl=l/n;
        const wtr=L.waterAt(mx,mz);let y=L.heightAt(mx,mz);if(via)y=Math.max(y+6.5,wtr?wtr.level+9:0);
        box('ballast',mx,mz,ux,uz,sl/2+0.02,1.6,y-0.4,y+0.25);[-0.72,0.72].forEach(o=>box('iron',mx+sx*o,mz+sz*o,ux,uz,sl/2+0.02,0.035,y+0.25,y+0.42));
        if(via){if(wtr){if(k%5===0)box('bridge',mx,mz,ux,uz,1.6,2.4,wtr.level-3,y-0.4);}
          else{[-1,1].forEach(sg=>{const px=sx*sg*2.2,pz=sz*sg*2.2,p0=[ax+px,az+pz],p1=[bx+px,bz+pz],g0=L.heightAt(mx,mz)-0.3,h=y+0.2-g0,nn=[sx*sg,0,sz*sg];
            const vs=[[p0[0],g0,p0[1]],[p1[0],g0,p1[1]],[p1[0],g0+h,p1[1]],[p0[0],g0+h,p0[1]]];
            const ex=p1[0]-p0[0],ez=p1[1]-p0[1],fl=(ex*nn[2]-ez*nn[0])>0;const ord=fl?[0,1,2,0,2,3]:[0,2,1,0,3,2];const uu=[[k*sl,0],[(k+1)*sl,0],[(k+1)*sl,h],[k*sl,h]],c=OW.lin(0x8e6a50);
            for(const q of ord){viaW.P.push(...vs[q]);viaW.N.push(...nn);viaW.C.push(c.r,c.g,c.b);viaW.U.push(uu[q][0],uu[q][1]);viaW.A.push(7,0.1,h,999);viaW.B.push(-9,64+32,0,1);viaW.D.push(0,-1,3,0);viaW.T.push(0);}});}}}}});}
  if(D.ba){D.ba.forEach(([f,k])=>{for(let i=0;i+3<f.length;i+=2){const ax=tx+f[i]/10,az=tz+f[i+1]/10,bx=tx+f[i+2]/10,bz=tz+f[i+3]/10,l=Math.hypot(bx-ax,bz-az);if(l<0.1)continue;
    const mx=(ax+bx)/2,mz=(az+bz)/2,ux=(bx-ax)/l,uz=(bz-az)/l,y=L.heightAt(mx,mz);
    if(k===0||k===1){const B=BX.railing||(BX.railing={P:[],N:[],U:[]}),ya=L.heightAt(ax,az)+0.05,yb=L.heightAt(bx,bz)+0.05,h=k===0?1.15:1.6,n=[-uz,0,ux];
      [[ax,ya,az],[bx,yb,bz],[bx,yb+h,bz],[ax,ya,az],[bx,yb+h,bz],[ax,ya+h,az]].forEach((p,q)=>{B.P.push(...p);B.N.push(...n);B.U.push([0,l,l,0,l,0][q],[0,0,h,0,h,h][q]/h*1.12);});}
    else if(k===2)box('wallb',mx,mz,ux,uz,l/2+0.05,0.18,y-0.2,y+1.8);else box('hedge',mx,mz,ux,uz,l/2+0.1,0.45,y-0.1,y+1.4);}});}
  const stM={bridge:M.bridge,iron:M.iron,ballast:M.ballast,railing:M.railing,hedge:M.hedge,wallb:(()=>{if(!M.wallb){const t=OW.ldnTextures().stone.clone();t.needsUpdate=true;t.repeat.set(1/2.4,1/2.4);M.wallb=new T.MeshStandardMaterial({map:t,color:0x9a7a60,roughness:0.9});}return M.wallb;})()};
  Object.entries(BX).forEach(([k,B])=>{if(!B.P.length)return;const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(B.P,3));g.setAttribute('normal',new T.Float32BufferAttribute(B.N,3));g.setAttribute('uv',new T.Float32BufferAttribute(B.U,2));g.computeBoundingSphere();
    add(g,stM[k],k!=='railing'&&k!=='ballast',k);});
  if(viaW.P.length){const ms=OW.ldnMeshes({Wb:viaW,Rb:{P:[]}},false);ms.forEach(m=>grp.add(m));}
  const streetAt=(x,z)=>{const i=Math.floor(x-tx),j=Math.floor(z-tz);return i>=0&&j>=0&&i<400&&j<400?mask[j*400+i]:0;};
  return {group:grp,mask,streetAt,decks};};
