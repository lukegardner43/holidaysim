// ===================== London buildings: façades, shopfronts, roofs =====================
// The skill's town idea (55_town.js: one façade shader in wall-local metres, windows recessed by parallax, roofs with
// thickness) rebuilt for London. Styles: 0 London stock brick, 1 red brick, 2 white stucco, 3 Portland stone,
// 4 glass curtain wall, 5 concrete (post-war estates, brutalism), 6 modern brick/render, 7 post-war office grid,
// 8 shed (corrugated metal), 9 mansard (slate with dormers; used for mansard roof faces).
//  - Brick is drawn brick by brick (bond, burnt headers, mortar), fading to its average colour with distance.
//  - Sash windows with glazing bars (6-over-6 Georgian, 2-over-2 Victorian), taller first floors on Georgian terraces,
//    stone lintels and sills; stucco gets rusticated ground floors, storey cornices and window architraves.
//  - Shopfronts where shops, pubs, cafés and restaurants are mapped: stall riser, glazing, pilasters, a fascia carrying
//    the real name (independents; chains get a generic word) from a shared text atlas, lit at night.
//  - Glass towers reflect the sky and the city, with spandrel bands and office floors lit at night.
// Roofs: flat with parapet and coping (rooftop plant on big ones), gabled terraces with the ridge along the street and
// chimney stacks on the party walls, hipped, pyramidal, mansard (steep slate with dormers) and domes (lead).
// OW.ldnBuild(recs, tx, tz, {far, tile:[i,j], street(x,z)}) -> geometry buffers; OW.ldnMeshes(buffers) -> meshes.
OW.LSTY={walls:[[0xae946c,0x9f8762,0x928062,0xb79c70,0x9c8a6e,0x877660,0xa89068,0x8c8070],[0x9a4c36,0x8f4430,0xa45a43,0x84402f,0x9c533e,0xa4624b,0x8a4a37,0x964734],
  [0xf3efe6,0xeee7d6,0xe9e2d2,0xf6f3ec,0xe8dfca,0xf1ebde,0xece4d3,0xf4f0e8],[0xdcd7c9,0xd2ccbb,0xe2ddcf,0xcac4b2,0xd8d2c2,0xd0caba,0xe0dacb,0xc6c0ae],
  [0x6f8a99,0x5e7c74,0x8a9aa4,0x6b7a8a,0x7d8f8c,0x52657a,0x8aa0a8,0x667c88],[0xaaa69d,0x9c988f,0xb6b1a6,0x908c85,0xa39f96,0xb0aba0,0x96928a,0xa8a49a],
  [0xd8cfc0,0xbfb5a5,0xe8e4dc,0x9c8a74,0x6f6a66,0xcdbfa8,0xb8a48a,0xe2ddd2],[0xcac3b2,0xb8b0a0,0xa49d90,0xd6d0c2,0xbdb6a6,0xc2bcae,0xaea798,0xd0cabb],
  [0x8c9096,0x6f7f8a,0x7a8a74,0x9a9488,0x5a6670,0x8a8680,0x707c84,0x968e82],[0x4a4d52,0x46494e,0x4f5257,0x4b4e54,0x474a4f,0x4d5055,0x4a4c51,0x4e5156]],
  storey:[3.1,3.1,3.35,3.8,3.9,2.85,3.05,3.6,5.5,3.0],ground:[3.0,3.0,3.6,4.6,5.0,3.0,3.3,4.2,5.5,3.0],plinth:[0.45,0.35,0.7,0.5,0.15,0.2,0.15,0.3,0.1,0],
  shopCols:[0x1d3a2a,0x5a1a1e,0x141414,0x1b2a4a,0xf0ece2,0x8a1c1c,0x2a4a3a,0x3a2a1a,0xb8902a,0x2a5a6a,0x6a1a3a,0x202830]};
// ---- extra textures (canvas, generated once): grass, paving flags, granite kerb
OW.ldnTextures=function(){if(OW._ldnTex)return OW._ldnTex;const TX=OW.townTextures();
  const grass=OW.tex(512,(g,S,R)=>{g.fillStyle='#4f6b33';g.fillRect(0,0,S,S);for(let i=0;i<60;i++){const x=R()*S,y=R()*S,r=S*(0.05+R()*0.18),gr=g.createRadialGradient(x,y,0,x,y,r),d=R()<0.5;
      gr.addColorStop(0,d?'rgba(40,50,20,0.25)':'rgba(140,160,80,0.18)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(x-r,y-r,2*r,2*r);}
    for(let i=0;i<26000;i++){const v=R();g.strokeStyle=v<0.5?'rgba(70,98,40,0.6)':v<0.8?'rgba(110,138,60,0.55)':'rgba(40,58,24,0.6)';g.lineWidth=0.7+R();const x=R()*S,y=R()*S;g.beginPath();g.moveTo(x,y);g.lineTo(x+(R()-0.5)*3,y-2-R()*5);g.stroke();}},{seed:31});
  // London pavement: 600 x 900 mm concrete flags, a few cracked or replaced, chewing-gum dots, grime in the joints
  const flags=OW.tex(512,(g,S,R)=>{g.fillStyle='#5e5c58';g.fillRect(0,0,S,S);const cw=S/4,ch=S/6;   // 2.4 m x 3.6 m tile area: 4 x 4 flags of 0.6 x 0.9
    for(let r=0;r<4;r++)for(let c=0;c<4;c++){const x=c*cw+(r%2?cw/2:0),y=r*S/4,v=138+R()*22,t=R()*6;for(const X of [x,x-S]){g.fillStyle='rgb('+(v+t|0)+','+(v+t|0)+','+(v-2|0)+')';g.fillRect(X+2,y+2,cw-4,S/4-4);
        const gr=g.createLinearGradient(X,y,X+cw,y+S/4);gr.addColorStop(0,'rgba(255,255,255,0.05)');gr.addColorStop(1,'rgba(0,0,0,0.07)');g.fillStyle=gr;g.fillRect(X+2,y+2,cw-4,S/4-4);}
      if(R()<0.12){g.strokeStyle='rgba(30,30,30,0.5)';g.lineWidth=1;g.beginPath();g.moveTo(x+R()*cw,y);g.lineTo(x+R()*cw,y+S/4);g.stroke();}}
    for(let i=0;i<140;i++){g.fillStyle='rgba('+(R()<0.6?'70,70,70':'200,200,196')+','+(0.12+R()*0.18)+')';g.beginPath();g.arc(R()*S,R()*S,0.6+R()*1.2,0,6.3);g.fill();}
    const im=g.getImageData(0,0,S,S),d=im.data;for(let i=0;i<d.length;i+=4){const n=(R()-0.5)*18;d[i]+=n;d[i+1]+=n;d[i+2]+=n;}g.putImageData(im,0,0);},{seed:32});
  const kerb=OW.tex(256,(g,S,R)=>{g.fillStyle='#8a8884';g.fillRect(0,0,S,S);for(let i=0;i<5000;i++){const v=100+R()*120;g.fillStyle='rgba('+(v|0)+','+(v|0)+','+(v+4|0)+',0.6)';g.fillRect(R()*S,R()*S,1.5,1.5);}
    for(let k=0;k<4;k++){g.fillStyle='rgba(20,20,20,0.6)';g.fillRect(k*S/4,0,2,S);}},{seed:33});
  OW._ldnTex=Object.assign({},TX,{grass,flags,kerb,flagsN:OW.normalOf(flags,2.0),grassN:OW.normalOf(grass,1.5)});return OW._ldnTex;};
// ---- the shop-sign text atlas: 2048 x 1024, 8 x 32 cells of 256 x 32 px; slots are shared and refcounted
OW.ldnLabels=(()=>{const cv=document.createElement('canvas');cv.width=2048;cv.height=1024;const g=cv.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,2048,1024);
  const tex=new T.CanvasTexture(cv);tex.anisotropy=8;tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;
  const slots=new Map(),free=[],ref=new Int32Array(256);for(let i=255;i>=0;i--)free.push(i);let dirty=false;
  const draw=(i,text,cat)=>{const x=(i%8)*256,y=Math.floor(i/8)*32;g.fillStyle='#000';g.fillRect(x,y,256,32);g.fillStyle='#fff';
    const serif=cat===1||cat===2||cat===8,base=serif?'bold 24px Georgia,"Times New Roman",serif':'bold 22px "Helvetica Neue",Arial,sans-serif';g.font=base;g.textAlign='center';g.textBaseline='middle';
    let s=1;const w=g.measureText(text).width;if(w>240)s=240/w;g.save();g.translate(x+128,y+17);g.scale(s,1);g.fillText(text,0,0);g.restore();dirty=true;};
  return {tex,get(li,cat){const k=li+':'+cat;let e=slots.get(k);if(e){ref[e]++;return e;}if(!free.length)return -1;e=free.pop();ref[e]=1;slots.set(k,e);draw(e,(OW.L.W.labels[li]||'').toUpperCase(),cat);return e;},
    release(e){if(e<0)return;if(--ref[e]<=0){ref[e]=0;for(const [k,v] of slots)if(v===e){slots.delete(k);break;}free.push(e);}},
    flush(){if(dirty){tex.needsUpdate=true;dirty=false;}}};})();
OW.ldnNightU={value:0};OW.ldnWetU={value:0};OW.ldnBuiltTex=null;
// ---- materials (shared by every tile)
OW.ldnMats=function(){if(OW._ldnMats)return OW._ldnMats;const TX=OW.ldnTextures(),PB=OW.ldnPBR();
  const SKY=OW.skyParts?OW.skyParts.sm.uniforms:{top:{value:new T.Color(0x6a9ad0)},hor:{value:new T.Color(0xc8dcee)},gnd:{value:new T.Color(0x807060)}};
  const shopCols=OW.LSTY.shopCols.map(c=>OW.lin(c));
  const wallMat=new T.MeshStandardMaterial({vertexColors:true,roughness:0.9});if(PB.ok)wallMat.defines.LDN_PBR='';
  const U={uNight:OW.ldnNightU,uWet:OW.ldnWetU,uZen:SKY.top,uHor:SKY.hor,uGnd:SKY.gnd,tPl:{value:TX.plaster},tSl:{value:TX.slate},tAtlas:{value:OW.ldnLabels.tex},uShop:{value:shopCols},
    tBuilt:{value:null},uTiles:{value:new T.Vector4(0,0,1,1)}};if(PB.ok)Object.assign(U,PB.U);else U.uPBR={value:0};
  OW.ldnWallU=U;
  const VS_HEAD='attribute vec4 aW;\nattribute vec4 aB;\nattribute vec4 aC;\nattribute float aT;\nuniform sampler2D tBuilt;\nuniform vec4 uTiles;\nvarying vec4 vW;\nvarying vec4 vB;\nvarying vec4 vC;\nvarying vec2 vF;\nvarying vec3 vWP;\nvarying vec3 vWN;\n';
  const VS_BODY='#include <project_vertex>\nvW=aW;vB=aB;vC=aC;vF=uv;vWP=(modelMatrix*vec4(transformed,1.0)).xyz;vWN=normalize(mat3(modelMatrix)*objectNormal);\n'+
    '#ifdef LDN_FAR\n{float ti=mod(aT,1024.0),tj=floor(aT/1024.0);if(texture2D(tBuilt,(vec2(ti,tj)+0.5)/uTiles.zw).r>0.5)gl_Position=vec4(0.0,0.0,-2.0,1.0);}\n#endif\n';
  const FS_HEAD=PB.glsl+`uniform float uPBR;
vec3 palb(vec2 uv,float l){
#ifdef LDN_PBR
return mix(vec3(1.0),pbrAlb(uv,l),uPBR);
#else
return vec3(1.0);
#endif
}
uniform float uNight,uWet;uniform vec3 uZen,uHor,uGnd;uniform vec3 uShop[12];uniform sampler2D tPl,tSl,tAtlas;
varying vec4 vW;varying vec4 vB;varying vec4 vC;varying vec2 vF;varying vec3 vWP;varying vec3 vWN;
float h31(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec3 s2l(vec3 c){return c*c*(0.3+0.7*c);}
`;
  const FS_COL=`#include <color_fragment>
float wRo=0.88,wFl=0.0;vec3 wEm=vec3(0.0);float pL=-1.0,pK=0.0;vec2 pUV=vec2(0.0);
{vec3 tint=diffuseColor.rgb;float u=vF.x,v=vF.y,seed=floor(vW.x+0.5),f0=vW.y,top=vW.z,L=vW.w;
float door=floor(vB.x+0.5),flags=floor(vB.y+0.5),sty=floor(vB.z+0.5),ns=floor(vB.w+0.5),shop=floor(vC.x+0.5),slot=floor(vC.y+0.5),gf=vC.z,par=vC.w;
float hs=fract(sin(seed*12.9898)*43758.5453),hs2=fract(hs*91.7+0.31),roofl=top-par;
vec3 pl=texture2D(tPl,vec2(u,v)/3.0).rgb;float grime=texture2D(tPl,vec2(u*0.11+seed,v*0.045)).g,big=texture2D(tPl,vWP.xz/41.0+vec2(vWP.y/97.0)).g;
float fw=max(length(vec2(dFdx(u),dFdy(u))),length(vec2(dFdx(v),dFdy(v))));
vec3 V=normalize(cameraPosition-vWP),n=normalize(vWN);
float st=3.1,bay=2.7,ww=0.95,wh=1.7,sil=0.8,rec=0.14,tall=0.0,bars=1.0;vec3 frame=vec3(0.86),sur=vec3(0.84,0.82,0.77);
if(sty<1.5){bay=2.5+hs*0.5;ww=0.95;wh=1.72;sil=0.85;bars=hs2<0.55?1.0:2.0;tall=hs<0.6?1.0:0.0;}
else if(sty<2.5){st=3.35;bay=2.85;ww=1.05;wh=1.95;sil=0.7;tall=1.0;sur=vec3(0.92,0.9,0.86);}
else if(sty<3.5){st=3.8;bay=3.2+hs;ww=1.4;wh=2.2;sil=0.75;bars=3.0;rec=0.24;sur=tint*1.06;}
else if(sty<4.5){st=3.9;}
else if(sty<5.5){st=2.85;bay=3.2+hs*1.4;ww=bay*0.7;wh=1.35;sil=0.95;bars=3.0;rec=0.34;frame=vec3(0.35);}
else if(sty<6.5){st=3.05;bay=3.3+hs;ww=2.1;wh=2.15;sil=0.25;bars=3.0;rec=0.2;frame=vec3(0.2);}
else if(sty<7.5){st=3.6;bay=1.7;ww=1.38;wh=1.85;sil=0.9;bars=3.0;rec=0.12;frame=vec3(0.3,0.31,0.33);}
else if(sty<8.5){st=5.5;bay=6.0;ww=2.6;wh=1.0;sil=3.4;bars=3.0;rec=0.06;frame=vec3(0.45);}
else{st=max(top-f0,1.0);bay=2.6;ww=0.95;wh=1.25;sil=0.45;bars=2.0;rec=0.45;}
vec3 col=tint;float far=smoothstep(0.01,0.035,fw);
if(sty<1.5){
#ifdef LDN_PBR
pL=sty<0.5?0.0:1.0;pK=1.0;pUV=vec2(u+seed*3.7,v)/(sty<0.5?2.0:1.4);col=tint*palb(pUV,pL)*(0.84+0.22*big)*(0.9+0.15*pl.g);wRo=0.9;
#else
vec2 bp=vec2(u,v)/vec2(0.225,0.075);float row=floor(bp.y);bp.x+=mod(row,2.0)*0.5;vec2 cl=floor(bp),fb=fract(bp);
  float bv=h21(cl+seed*7.0),bv2=h21(cl*1.37+seed);vec3 bc=tint*(0.66+0.6*bv)*(1.0-0.35*step(0.93,h21(cl*1.7+3.0)));bc=mix(bc,vec3(dot(bc,vec3(0.33)))*vec3(0.95,0.95,1.0),step(0.8,bv2)*0.5);bc=mix(bc,bc*vec3(1.2,0.85,0.7),step(0.92,bv2)*0.6);float mort=max(step(fb.y,0.13),step(fb.x,0.045));
  col=mix(mix(bc,vec3(0.6,0.58,0.54)*(0.75+0.3*pl.g),mort),tint*0.93,far);col*=(0.82+0.3*pl.g)*(0.84+0.22*big);wRo=0.9;
#endif

  if(mod(floor(flags/64.0),2.0)>0.5){float aw2=9.0,ax2=mod(u,aw2)-aw2*0.5,ah=min(top-1.6,5.2),ar=aw2*0.36;bool inA=abs(ax2)<ar&&(v<ah-ar||length(vec2(ax2,v-(ah-ar)))<ar);
    bool ring=abs(ax2)<ar+0.36&&(v<ah-ar||length(vec2(ax2,v-(ah-ar)))<ar+0.36);float fill=h21(vec2(floor(u/aw2),seed));
    if(inA){col=fill<0.5?vec3(0.035,0.03,0.028)*(1.0+0.6*smoothstep(0.0,ah,v)):tint*0.55*(0.8+0.3*pl.g);if(fill>=0.5&&v<2.6&&abs(ax2)<1.4){col=vec3(0.1,0.11,0.12);wEm=vec3(1.0,0.8,0.55)*uNight*0.8;}wRo=0.95;}
    else if(ring)col*=0.78;}}
else if(sty<2.5){pL=3.0;pK=0.45;pUV=vec2(u+seed,v)/2.0;col=tint*(0.86+0.16*pl.g)*palb(pUV,pL);wRo=0.82;if(v<f0+gf&&v>f0&&fract((v-f0)/0.42)<0.07)col*=0.68;}
else if(sty<3.5){
#ifdef LDN_PBR
pL=2.0;pK=0.75;pUV=vec2(u+seed*2.3,v)/2.4;col=tint*(0.86+0.16*pl.g)*palb(pUV,pL);
#else
vec2 sp=vec2(u,v)/vec2(0.76,0.38);sp.x+=mod(floor(sp.y),2.0)*0.5;vec2 sf=fract(sp);float j=max(step(sf.y,0.04),step(sf.x,0.02));
  col=tint*(0.86+0.16*pl.g)*(0.92+0.12*h21(floor(sp)+seed));col=mix(col,col*0.86,j*(1.0-far));
#endif

  if(v<f0+gf&&v>f0){float rj=fract((v-f0)/0.46);col*=rj<0.1?0.6:1.0;}
  col=mix(col,col*0.45,smoothstep(0.55,0.85,grime)*0.6*smoothstep(0.0,0.3,pl.r));wRo=0.85;}
else if(sty<4.5){col=tint;}
else if(sty<5.5){pL=4.0;pK=0.8;pUV=vec2(u+seed,v)/1.5;col=tint*(0.84+0.2*pl.g)*(0.95+0.05*sin(v*41.0))*palb(pUV,pL);float jx=fract(u/bay),jy=fract((v-f0)/st);if(jx<0.012||jy<0.02)col*=0.72;col=mix(col,col*0.6,smoothstep(0.6,0.9,grime)*0.5);wRo=0.92;}
else if(sty<6.5){vec2 bp=vec2(u,v)/vec2(0.225,0.075);bp.x+=mod(floor(bp.y),2.0)*0.5;vec2 fb=fract(bp);float mort=max(step(fb.y,0.12),step(fb.x,0.04));
  col=mix(tint*(0.9+0.15*h21(floor(bp)+seed)),tint*1.08,mort*0.8);col=mix(col,tint,far);col*=0.9+0.12*pl.g;}
else if(sty<7.5){pL=2.0;pK=0.4;pUV=vec2(u+seed,v)/2.4;col=tint*(0.86+0.16*pl.g)*palb(pUV,pL);}
else if(sty<8.5){col=tint*(0.78+0.22*(0.5+0.5*sin(u*41.9)))*(0.85+0.2*pl.g);wRo=0.55;}
else{
#ifdef LDN_PBR
pL=5.0;pK=1.0;pUV=vec2(u,v)/3.0;col=tint*palb(pUV,pL)*0.95;
#else
col=tint*s2l(texture2D(tSl,vec2(u,v)/1.2).rgb)*2.1;
#endif
wRo=0.7;}
if(sty>3.5&&sty<4.5){
  float fl=floor((v-f0)/st),fv=(v-f0)-fl*st,mw=1.5,pu=fract(u/mw)*mw;vec3 Rf=reflect(-V,n);float fres=0.1+0.9*pow(1.0-max(dot(V,n),0.0),4.0);
  vec3 sky=mix(uHor,uZen,smoothstep(0.0,0.6,Rf.y));float cb=smoothstep(0.16,0.0,Rf.y+0.05*sin(Rf.x*31.0+seed)+0.03*sin(Rf.z*57.0));sky=mix(sky,uGnd*0.45+tint*0.12,cb*0.85);
  float pv=h31(vec3(floor(u/mw),fl,seed));col=mix(tint*0.16,sky*(0.75+0.35*pv),0.3+0.65*fres);wRo=0.05;wFl=1.0;
  if(fv<0.8&&v>f0+0.1)col=tint*0.3*(0.9+0.2*pv);if(pu<0.05||pu>mw-0.05)col=vec3(0.22,0.24,0.27);
  if(v<f0+gf&&shop<0.5){col=mix(col,vec3(0.06),0.3);wEm=vec3(1.0,0.92,0.8)*0.6*uNight;}
  else if(fv>=0.8&&pu>0.05&&pu<mw-0.05)wEm=vec3(0.82,0.9,1.0)*step(0.42,h31(vec3(floor(u/(mw*4.0)),fl,seed+3.0)))*uNight*0.9*(0.7+0.3*h21(vec2(fl,seed)));
  if(v>roofl&&par>0.01)col=tint*0.35;}
else{
  float fs=v<f0+gf?0.0:1.0+floor((v-f0-gf)/st),base=fs<0.5?f0:f0+gf+(fs-1.0)*st,shh=fs<0.5?gf:st;
  float nb=max(1.0,floor(L/bay+0.5)),bw=L/nb,bx=floor(u/bw),cu=u-(bx+0.5)*bw,cv=v-base;
  float whh=wh;if(tall>0.5){if(fs>0.5&&fs<1.5)whh=wh*1.22;else if(fs>=ns-0.5&&fs>2.5)whh=wh*0.62;else if(fs>1.5)whh=wh*0.86;}whh=min(whh,shh-sil-0.3);
  bool shopfront=fs<0.5&&shop>0.5&&sty<8.5;bool isDoor=fs<0.5&&abs(bx-door)<0.5&&!shopfront;
  vec2 hw=vec2(min(ww,bw*0.64),whh)*0.5;float sl=sil;if(isDoor){hw=vec2(0.52,1.12);sl=0.04;}
  bool blank=mod(floor(flags/32.0),2.0)>0.5;
  bool has=!shopfront&&!blank&&L>1.5&&fs<ns&&v<roofl-0.35&&v>f0;
  if(shopfront){
    float uw=L/max(1.0,floor(L/5.6+0.5)),uu=mod(u,uw),sv=v-f0,ci=mod(floor(hs*7.0+floor(u/uw)*1.3+shop*2.0),12.0);
    vec3 fc=uShop[0];for(int k=0;k<12;k++){if(float(k)==ci)fc=uShop[k];}
    if(shop>1.5&&shop<3.5)fc=hs<0.33?uShop[0]:hs<0.66?uShop[1]:uShop[2];
    bool light=dot(fc,vec3(0.33))>0.5;
    if(sv>gf-0.95&&sv<gf-0.22){col=fc;wRo=0.45;wFl=0.6;float tw=min(L-0.9,5.6),th=min(tw/8.0,0.5),tu=(u-(L-tw)*0.5)/tw,tv=(sv-(gf-0.95)-(0.73-th)*0.5)/th;
      float m=0.0;if(slot>-0.5&&tu>0.0&&tu<1.0&&tv>0.0&&tv<1.0){vec2 auv=vec2((mod(slot,8.0)+tu)/8.0,1.0-(floor(slot/8.0)+1.0-tv)/32.0);m=texture2D(tAtlas,auv).r;}
      else if(slot<-0.5&&abs(u-L*0.5)<min(L*0.3,2.2)&&abs(sv-(gf-0.585))<0.12){m=step(0.42,h21(vec2(floor(u*7.0),seed)))*step(0.2,fract(u*7.0));}
      vec3 tc=shop>1.5&&shop<3.5?vec3(0.78,0.58,0.2):light?vec3(0.06):vec3(0.95);col=mix(col,tc,m);wEm=(fc*0.18+tc*m*0.9)*uNight;}
    else if(sv>=gf-0.22){col=sur*(0.8+0.2*pl.g)*(sv<gf-0.15?0.6:1.0);wFl=0.5;}
    else if(uu<0.32||uu>uw-0.32){col=fc*0.9;wRo=0.5;wFl=0.5;}
    else if(sv<0.55){col=fc*0.75*(fract(uu/1.2)<0.05?0.6:1.0);wRo=0.5;wFl=0.5;}
    else{vec2 p=vec2(uu-uw*0.5,sv-1.7);float vn=max(dot(V,n),0.12);vec3 tg=vec3(-n.z,0.0,n.x);vec2 vd=vec2(dot(V,tg),V.y)/vn;vec2 q=p-vd*0.22;
      vec3 Rf=reflect(-V,n);float fres=0.06+0.94*pow(1.0-vn,5.0);vec3 sky=mix(uHor,uZen,smoothstep(0.0,0.6,Rf.y));sky=mix(uGnd*0.35,sky,smoothstep(0.0,0.1,Rf.y));
      float shelf=step(0.88,fract(q.y*1.25))*0.6,prod=smoothstep(0.25,0.75,h21(floor(vec2(q.x*1.6,q.y*1.25))+seed));vec3 warm=mix(vec3(1.0,0.8,0.55),vec3(0.95,0.97,1.0),step(0.6,hs2));
      vec3 inr=mix(vec3(0.03,0.028,0.025),fc*0.25+warm*0.05,0.5+0.3*prod)*(1.0-shelf);
      bool dr=uu>0.32&&uu<1.35;if(dr)inr*=0.55;if(abs(fract(uu/1.9))<0.03||abs(sv-2.35)<0.035)inr=fc*0.8;
      col=mix(inr,sky,0.08+0.72*fres);wRo=0.05;wFl=1.0;wEm=warm*(shop>1.5&&shop<3.5?0.45:0.6)*(0.5+0.5*prod)*(0.02+uNight*(1.0-fres*0.6))*(dr?0.5:1.0)*(1.0-shelf*0.7);}
  }
  else if(has){vec2 p=vec2(cu,cv-sl-hw.y);float vn=max(dot(V,n),0.12);vec3 tg=vec3(-n.z,0.0,n.x);vec2 vd=vec2(dot(V,tg),V.y)/vn;vec2 q=p-vd*(isDoor?0.18:rec);
    if(abs(p.x)<hw.x&&abs(p.y)<hw.y){wFl=1.0;
      if(abs(q.x)<hw.x&&abs(q.y)<hw.y){
        if(isDoor){float m3=floor(hs2*5.0);vec3 dc=m3<1.0?vec3(0.02):m3<2.0?vec3(0.03,0.05,0.12):m3<3.0?vec3(0.25,0.03,0.03):m3<4.0?vec3(0.02,0.12,0.06):vec3(0.75);
          float pan=step(0.09,hw.x-abs(q.x))*step(0.09,hw.y-abs(q.y))*step(0.06,abs(q.y-0.15))*step(0.05,abs(q.x));col=dc*(0.75+0.25*pan);wRo=0.35;
          if(q.y>hw.y-0.42){col=mix(uGnd*0.2,mix(uHor,uZen,0.4),0.3);wEm=vec3(1.0,0.75,0.45)*uNight*0.7;}}
        else{float fwd=0.055;bool fr=abs(q.x)>hw.x-fwd||abs(q.y)>hw.y-fwd;
          if(bars<1.5){fr=fr||abs(q.y)<0.035||abs(abs(q.x)-hw.x/3.0)<0.018||abs(abs(q.y)-hw.y*0.5)<0.018;}
          else if(bars<2.5){fr=fr||abs(q.y)<0.035||abs(q.x)<0.02;}else{fr=fr||abs(q.y-hw.y*0.45)<0.03||abs(q.x)<0.025;}
          if(fr){col=frame*(0.82+0.18*smoothstep(-hw.y,hw.y,q.y));wRo=0.5;}
          else{vec3 Rf=reflect(-V,n);float fres=0.06+0.94*pow(1.0-vn,5.0);vec3 sky=mix(uHor,uZen,smoothstep(0.0,0.6,Rf.y));sky=mix(uGnd*0.3,sky,smoothstep(0.0,0.12,Rf.y));
            float wh2=h31(vec3(bx,fs,seed));vec3 inr=vec3(0.02,0.022,0.025)*(1.0+0.8*smoothstep(hw.y,-hw.y,q.y));
            float cur=step(0.3,wh2)*smoothstep(hw.x*0.4,hw.x*0.62,abs(q.x));float bl=step(0.78,wh2)*step(hw.y*0.25,q.y);
            inr=mix(inr,vec3(0.3,0.27,0.22),max(cur,bl*0.7));col=mix(inr,sky,0.14+0.76*fres);wRo=0.04;
            wEm=vec3(1.0,0.7,0.4)*step(0.52,wh2)*uNight*(0.8+0.5*cur)*(0.7+0.3*smoothstep(-hw.y,hw.y,q.y));if(sty>6.5&&sty<7.5)wEm=vec3(0.85,0.92,1.0)*step(0.5,wh2)*uNight;}}}
      else{float sd=abs(q.x)-hw.x,tb=abs(q.y)-hw.y;col=(sty<1.5?tint*0.85:tint)*(0.5+0.45*pl.g)*(sd>tb?0.62:(q.y>0.0?0.4:1.0));wRo=0.9;}}
    else if(!isDoor){
      if(sty<1.5&&abs(p.x)<hw.x+0.11&&p.y>hw.y&&p.y<hw.y+0.24){col=sur*(0.75+0.25*pl.g)*(p.y<hw.y+0.03?0.7:1.0);wFl=0.5;}
      if((sty<2.5)&&abs(p.x)<hw.x+0.09&&p.y<-hw.y&&p.y>-hw.y-0.1){col=sur*(0.8+0.25*pl.g);wFl=0.5;}else if(abs(p.x)<hw.x+0.09&&p.y<=-hw.y-0.1&&p.y>-hw.y-0.17)col*=0.6;
      if((sty>1.5&&sty<3.5)&&abs(p.x)<hw.x+0.16&&abs(p.y)<hw.y+0.16&&(abs(p.x)>hw.x+0.02||abs(p.y)>hw.y+0.02)){col=sur*(0.72+0.3*pl.g);wFl=0.5;}
      if(sty>1.5&&sty<2.5&&fs>0.5&&fs<1.5&&abs(p.x)<hw.x+0.3&&p.y>hw.y+0.22&&p.y<hw.y+0.42){col=sur*(p.y<hw.y+0.26?0.55:0.95);wFl=0.5;}
      if(abs(p.x)<hw.x*0.9&&p.y<-hw.y-0.17)col*=1.0-0.14*(1.0-smoothstep(0.0,1.6,-hw.y-0.17-p.y))*smoothstep(0.3,0.8,grime);}}
  if((sty>1.5&&sty<2.5||sty>2.5&&sty<3.5&&fs>0.5)&&fs>0.5&&v<roofl-0.5){float cb=v-base;if(cb<0.2&&cb>0.0)col=sur*(cb<0.05?0.62:0.98);}
  if(sty<3.5&&v>roofl-0.55&&v<roofl-0.12&&par>0.01){col=sur*(0.8+0.2*pl.g)*(v<roofl-0.48?0.55:1.0);wFl=0.6;}
  if(v<f0&&sty<8.5){col=sty<1.5?tint*0.7:vec3(0.55,0.53,0.5)*(0.8+0.25*pl.g);}
}
if(v>top-0.1&&par>0.01)col=vec3(0.72,0.7,0.66)*(0.85+0.2*pl.g);
col*=mix(0.6,1.0,smoothstep(0.0,1.2,v-f0+0.4))*mix(0.82,1.0,smoothstep(0.0,0.9,roofl-v+0.6));if(L>1.0)col*=mix(0.72,1.0,smoothstep(0.0,0.9,min(u,L-u)));
col*=mix(1.0,0.78,smoothstep(0.55,0.95,grime)*smoothstep(roofl-8.0,roofl,v)*0.6);
col*=1.0-0.25*uWet*smoothstep(1.2,0.0,v-f0);
diffuseColor.rgb=col;}`;
  wallMat.onBeforeCompile=sh=>{Object.assign(sh.uniforms,U);sh.vertexShader=VS_HEAD+sh.vertexShader.replace('#include <project_vertex>',VS_BODY);
    sh.fragmentShader=FS_HEAD+sh.fragmentShader.replace('#include <color_fragment>',FS_COL)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=wRo;')
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n#ifdef LDN_PBR\nif(pL>-0.5&&wFl<0.25&&uPBR>0.5){vec3 pnr=pbrNR(pUV,pL);normal=pbrPerturb(-vViewPosition,normal,pUV,pnr.xy,pK);roughnessFactor=mix(roughnessFactor,roughnessFactor*(0.75+0.5*pnr.z),0.6);}\n#endif')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=wEm*1.9;');};
  wallMat.customProgramCacheKey=()=>'ldnFacade2';
  const wallFar=wallMat.clone();Object.assign(wallFar.defines,wallMat.defines);wallFar.onBeforeCompile=sh=>{wallMat.onBeforeCompile(sh);sh.vertexShader='#define LDN_FAR\n'+sh.vertexShader;};wallFar.customProgramCacheKey=()=>'ldnFacade2F';
  // roofs: the skill's roof shader, plus lead, gravel membrane and copper
  const roofMat=new T.MeshStandardMaterial({vertexColors:true,roughness:0.8});
  const RVS='attribute float aK;\nattribute float aT;\nuniform sampler2D tBuilt;\nuniform vec4 uTiles;\nvarying float vK;\nvarying vec2 vF;\nvarying vec3 vWP;\n';
  const RVB='#include <project_vertex>\nvK=aK;vF=uv;vWP=(modelMatrix*vec4(transformed,1.0)).xyz;\n#ifdef LDN_FAR\n{float ti=mod(aT,1024.0),tj=floor(aT/1024.0);if(texture2D(tBuilt,(vec2(ti,tj)+0.5)/uTiles.zw).r>0.5)gl_Position=vec4(0.0,0.0,-2.0,1.0);}\n#endif\n';
  roofMat.onBeforeCompile=sh=>{Object.assign(sh.uniforms,{tCl:{value:TX.clay},tSl:{value:TX.slate},tPl:{value:TX.plaster},uWet:OW.ldnWetU,tBuilt:U.tBuilt,uTiles:U.uTiles});
    sh.vertexShader=RVS+sh.vertexShader.replace('#include <project_vertex>',RVB);
    sh.fragmentShader='uniform sampler2D tCl,tSl,tPl;uniform float uWet;\nvec3 s2l(vec3 c){return c*c*(0.3+0.7*c);}\nvarying float vK;\nvarying vec2 vF;\nvarying vec3 vWP;\n'+sh.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
float rRo=0.78;{vec3 tint=diffuseColor.rgb,col;float k=floor(vK+0.5),big=texture2D(tPl,vWP.xz/37.0).g;
if(k<0.5)col=tint*s2l(texture2D(tCl,vF/1.6).rgb)*1.6;
else if(k<1.5)col=tint*s2l(texture2D(tSl,vF/1.1).rgb)*2.1;
else if(k<2.5){float s=fract(vF.x/0.5);col=tint*(s<0.05?1.3:s<0.1?0.7:1.0)*(0.9+0.15*texture2D(tPl,vF*vec2(0.3,0.05)).g);rRo=0.4;}
else if(k<3.5){col=tint*(0.5+0.6*texture2D(tPl,vF*0.5).g)*(0.85+0.3*big);rRo=0.95;}
else if(k<4.5){col=tint*(0.85+0.2*texture2D(tPl,vF).g);rRo=0.7;}
else if(k<5.5){col=tint*0.75*(fract(vF.x/0.42)<0.08?0.6:1.0);}
else if(k<6.5){col=tint*(0.8+0.25*texture2D(tPl,vF*2.0).g);rRo=0.85;}
else if(k<7.5){float s=fract(vF.x/0.6);col=tint*(s<0.06?1.18:1.0)*(0.85+0.2*texture2D(tPl,vF*0.4).g);rRo=0.55;}
else if(k<8.5){col=tint*(0.55+0.55*texture2D(tPl,vF*1.7).g);rRo=0.97;}
else{col=tint*(0.8+0.3*texture2D(tPl,vF*0.6).g);rRo=0.5;}
if(k<1.5){float e=1.0-smoothstep(0.0,1.4,vF.y),mn=texture2D(tPl,vF*0.23).g;col*=(0.82+0.3*big)*(1.0-0.2*e*mn);}
rRo=mix(rRo,0.25,uWet*step(k,3.5));diffuseColor.rgb=col;}`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=rRo;');};
  roofMat.customProgramCacheKey=()=>'ldnRoof1';
  const roofFar=roofMat.clone();roofFar.onBeforeCompile=sh=>{roofMat.onBeforeCompile(sh);sh.vertexShader='#define LDN_FAR\n'+sh.vertexShader;};roofFar.customProgramCacheKey=()=>'ldnRoof1F';
  OW.onLate(()=>{const h=OW.hour,lt=h>=17.6?Math.min(1,(h-17.6)/1.4):h<7.6?Math.min(1,(7.6-h)/1.0):0,ov=OW.weather?OW.weather.over*0.35:0;OW.ldnNightU.value=Math.max(OW.night,lt,ov);OW.ldnLabels.flush();});
  OW._ldnMats={wallMat,roofMat,wallFar,roofFar,U};return OW._ldnMats;};

// ---- geometry
OW.ldnBuild=function(recs,tx,tz,o){o=o||{};const L=OW.L,S=OW.LSTY,far=!!o.far,tileId=o.tile?o.tile[0]+o.tile[1]*1024:0;
  const acc=o.acc||{Wb:{P:[],N:[],C:[],U:[],A:[],B:[],D:[],T:[]},Rb:{P:[],N:[],C:[],U:[],K:[],T:[]},foot:[],slots:[]},Wb=acc.Wb,Rb=acc.Rb,foot=acc.foot,slots=acc.slots;
  const _a=new T.Vector3(),_b=new T.Vector3();
  const face=(B,vs,n,col,uvs,extra)=>{_a.set(vs[1][0]-vs[0][0],vs[1][1]-vs[0][1],vs[1][2]-vs[0][2]);_b.set(vs[2][0]-vs[0][0],vs[2][1]-vs[0][1],vs[2][2]-vs[0][2]);_a.cross(_b);
    const flip=_a.x*n[0]+_a.y*n[1]+_a.z*n[2]<0,ord=vs.length===4?(flip?[0,3,2,0,2,1]:[0,1,2,0,2,3]):(flip?[0,2,1]:[0,1,2]);
    for(const i of ord){const p=vs[i];B.P.push(p[0],p[1],p[2]);B.N.push(n[0],n[1],n[2]);B.C.push(col[0],col[1],col[2]);B.U.push(uvs[i][0],uvs[i][1]);extra(B);B.T.push(tileId);}};
  const wallF=(vs,n,col,uvs,aw,ab,ac)=>face(Wb,vs,n,col,uvs,b=>{b.A.push(aw[0],aw[1],aw[2],aw[3]);b.B.push(ab[0],ab[1],ab[2],ab[3]);b.D.push(ac[0],ac[1],ac[2],ac[3]);});
  const roofF=(vs,n,col,uvs,k)=>face(Rb,vs,n,col,uvs,b=>b.K.push(k));
  const nrm=vs=>{_a.set(vs[1][0]-vs[0][0],vs[1][1]-vs[0][1],vs[1][2]-vs[0][2]);_b.set(vs[2][0]-vs[0][0],vs[2][1]-vs[0][1],vs[2][2]-vs[0][2]);_a.cross(_b).normalize();if(_a.y<0)_a.negate();return [_a.x,_a.y,_a.z];};
  const slopeUV=(vs,a,b)=>{const ex=b[0]-a[0],ey=b[1]-a[1],ez=b[2]-a[2],l=Math.hypot(ex,ey,ez)||1;return vs.map(p=>{const dx=p[0]-a[0],dy=p[1]-a[1],dz=p[2]-a[2],u=(dx*ex+dy*ey+dz*ez)/l;return [u,Math.sqrt(Math.max(0,dx*dx+dy*dy+dz*dz-u*u))];});};
  const NOWIN=[0,-99,99,0];
  const boxW=(x,z,dx,dz,hl,hd,y0,y1,col,sty,bottom)=>{const ex=dx*hl,ez=dz*hl,nx=dz*hd,nz=-dx*hd,c=[[x-ex-nx,z-ez-nz],[x+ex-nx,z+ez-nz],[x+ex+nx,z+ez+nz],[x-ex+nx,z-ez+nz]],ab=[-9,32,sty,0],ac=[0,-1,0,0];
    for(let i=0;i<4;i++){const p=c[i],q=c[(i+1)%4],l=Math.hypot(q[0]-p[0],q[1]-p[1])||1;wallF([[p[0],y0,p[1]],[q[0],y0,q[1]],[q[0],y1,q[1]],[p[0],y1,p[1]]],[(q[1]-p[1])/l,0,-(q[0]-p[0])/l],col,[[0,y0],[l,y0],[l,y1],[0,y1]],NOWIN,ab,ac);}
    wallF(c.map(p=>[p[0],y1,p[1]]),[0,1,0],col,c.map(p=>[p[0],p[1]]),NOWIN,ab,ac);if(bottom)wallF(c.map(p=>[p[0],y0,p[1]]),[0,-1,0],col,c.map(p=>[p[0],p[1]]),NOWIN,ab,ac);};
  const boxR=(x,z,dx,dz,hl,hd,y0,y1,col,k)=>{const ex=dx*hl,ez=dz*hl,nx=dz*hd,nz=-dx*hd,c=[[x-ex-nx,z-ez-nz],[x+ex-nx,z+ez-nz],[x+ex+nx,z+ez+nz],[x-ex+nx,z-ez+nz]];
    for(let i=0;i<4;i++){const p=c[i],q=c[(i+1)%4],l=Math.hypot(q[0]-p[0],q[1]-p[1])||1;roofF([[p[0],y0,p[1]],[q[0],y0,q[1]],[q[0],y1,q[1]],[p[0],y1,p[1]]],[(q[1]-p[1])/l,0,-(q[0]-p[0])/l],col,[[0,y0],[l,y0],[l,y1],[0,y1]],k);}
    roofF(c.map(p=>[p[0],y1,p[1]]),[0,1,0],col,c.map(p=>[p[0],p[1]]),k);};
  const cOf=(hex)=>{const c=OW.lin(hex);return [c.r,c.g,c.b];},col3=h=>{if(typeof h!=='string')return null;h=h.trim().toLowerCase();
    const N={white:0xf2f0ea,grey:0x9a9a98,gray:0x9a9a98,red:0xa8442e,brown:0x6e4a32,black:0x2c2c2c,yellow:0xe8d38a,beige:0xddcfb0,cream:0xefe6cf,green:0x5c7a4a,blue:0x4a6a8a};
    if(h[0]==='#'&&(h.length===7||h.length===4)){const s=h.length===4?h[1]+h[1]+h[2]+h[2]+h[3]+h[3]:h.slice(1);const v=parseInt(s,16);return isNaN(v)?null:v;}return N[h]==null?null:N[h];};
  const leadC=cOf(0x6c7278),slateC=cOf(0x55585e),membC=cOf(0x6a6966),copC=cOf(0xb8b4ac),plantC=cOf(0x9a9a96),potC=cOf(0xa0583a),domeC=cOf(0x7a8088),clayC=cOf(0x9a4e34);
  for(let bi=0;bi<recs.length;bi++){const r=recs[bi],pf=far?r[0]:r.p,pts=[];for(let i=0;i<pf.length;i+=2)pts.push([tx+pf[i]/10,tz+pf[i+1]/10]);if(pts.length<3)continue;
    if(OW.ldnSkip){let cx=0,cz=0;for(const p of pts){cx+=p[0];cz+=p[1];}if(OW.ldnSkip(cx/pts.length,cz/pts.length))continue;}
    {let s2=0;for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];s2+=p[0]*q[1]-q[0]*p[1];}if(s2<0)pts.reverse();}
    let g0=1e9,g1=-1e9,cx=0,cz=0;for(const p of pts){const y=L.heightAt(p[0],p[1]);g0=Math.min(g0,y);g1=Math.max(g1,y);cx+=p[0];cz+=p[1];}cx/=pts.length;cz/=pts.length;
    let area=0;for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];area+=p[0]*q[1]-q[0]*p[1];}area=Math.abs(area)/2;
    const sty=far?(r[3]):r.s,h=far?r[1]:r.h,mh=far?r[2]:r.b,roofT=far?r[4]:r.r,va=far?r[5]:r.v,flags=far?0:r.f,part=flags&8,seed=(Math.abs(Math.round(cx*7+cz*13))%997)+1;
    const wcol=!far&&col3(r.wc),tint=wcol!=null&&wcol!==false?cOf(wcol):cOf(S.walls[sty][va%8]);
    const isFlat=roofT===0||roofT===6||far&&roofT!==4;const par=isFlat&&roofT!==6&&sty!==4&&sty!==8&&!part?0.85:(sty===4&&isFlat?1.6:0);
    const roofH=roofT===1||roofT===2||roofT===3?Math.min(Math.sqrt(area)*0.38,4.5):roofT===4?2.8:roofT===5?Math.sqrt(area/Math.PI):0;
    const base=mh>0.1?g0+mh:g0-0.4,f0=mh>0.1?0:Math.max(0.05,g1-g0+0.05)+S.plinth[sty],wallTopAbs=g0+h-(far&&!isFlat?roofH*0.5:(isFlat?0:roofH))+(isFlat?0:0),topR=Math.max(1.2,wallTopAbs-base);
    const st=S.storey[sty],gfH=S.ground[sty],ns=r.lv&&!far?Math.max(1,r.lv):Math.max(1,Math.round((topR-par-f0-gfH)/st)+1);
    const fl=(flags&32)|(part&&mh>0.1?32:0)|(flags&1)|(flags&2),edges=pts.map((p,i)=>{const q=pts[(i+1)%pts.length],l=Math.hypot(q[0]-p[0],q[1]-p[1])||1e-6;return {p,q,L:l,n:[(q[1]-p[1])/l,0,-(q[0]-p[0])/l],dx:(q[0]-p[0])/l,dz:(q[1]-p[1])/l,i};});
    // the front: the longest wall facing the street (open space in front), else the longest
    let front=-1,bf=-1;if(!far&&o.street)edges.forEach(e=>{if(e.L<2.2)return;const mx=(e.p[0]+e.q[0])/2+e.n[0]*3,mz=(e.p[1]+e.q[1])/2+e.n[2]*3;const s=o.street(mx,mz)?e.L+100:e.L;if(s>bf){bf=s;front=e.i;}});
    const shopOn={};if(!far&&r.sf)r.sf.forEach(([ei,cat,li])=>{if(shopOn[ei])return;const sl=OW.ldnLabels.get(li,cat);slots.push(sl);shopOn[ei]=[cat+1,sl];});
    edges.forEach(e=>{if(e.L<0.05)return;const {p,q,L:l,n}=e;let ac=[0,-1,gfH,par];
      if(!far&&shopOn[e.i])ac=[shopOn[e.i][0],shopOn[e.i][1],Math.max(gfH,3.9),par];
      else if(!far&&(fl&2)&&!(fl&32)&&l>3.2&&(e.i===front||(o.street&&o.street((p[0]+q[0])/2+n[0]*3,(p[1]+q[1])/2+n[2]*3))))ac=[1,-1,Math.max(gfH,3.9),par];
      const door=(e.i===front&&!(fl&32))?((fl&1)?0:Math.floor(Math.max(1,Math.floor(l/2.7+0.5))/2)):-9;
      wallF([[p[0],base,p[1]],[q[0],base,q[1]],[q[0],base+topR,q[1]],[p[0],base+topR,p[1]]],n,tint,[[0,0],[l,0],[l,topR],[0,topR]],[seed,f0,topR,l],[door,fl,sty,ns],ac);});
    if(r.o&&!far)r.o.forEach(hr=>{const hp=[];for(let i=0;i<hr.length;i+=2)hp.push([tx+hr[i]/10,tz+hr[i+1]/10]);let s2=0;for(let i=0;i<hp.length;i++){const p=hp[i],q=hp[(i+1)%hp.length];s2+=p[0]*q[1]-q[0]*p[1];}if(s2>0)hp.reverse();
      for(let i=0;i<hp.length;i++){const p=hp[i],q=hp[(i+1)%hp.length],l=Math.hypot(q[0]-p[0],q[1]-p[1]);if(l<0.05)continue;const n=[(q[1]-p[1])/l,0,-(q[0]-p[0])/l];
        wallF([[p[0],base,p[1]],[q[0],base,q[1]],[q[0],base+topR,q[1]],[p[0],base+topR,p[1]]],n,tint,[[0,0],[l,0],[l,topR],[0,topR]],[seed,f0,topR,l],[-9,fl,sty,ns],[0,-1,gfH,par]);}});
    const top=base+topR;
    // ---- roof
    const sh=pts.map(p=>new T.Vector2(p[0],p[1]));let holes=[];if(r.o&&!far)holes=r.o.map(hr=>{const hp=[];for(let i=0;i<hr.length;i+=2)hp.push(new T.Vector2(tx+hr[i]/10,tz+hr[i+1]/10));return hp;});
    const flatTop=(y,colr,k)=>{let tr;try{tr=T.ShapeUtils.triangulateShape(sh,holes);}catch(e){tr=[];}const all=sh.concat(...holes);
      tr.forEach(t=>{const vs=[t[0],t[1],t[2]].map(k2=>[all[k2].x,y,all[k2].y]);roofF(vs,[0,1,0],colr,vs.map(v=>[v[0],v[2]]),k);});};
    let ax=edges.reduce((m,e)=>e.L>m.L?e:m,edges[0]);
    const rc=!far&&col3(r.rc);const rcol=rc!=null&&rc!==false?cOf(rc):null;
    if(isFlat||far){const yR=top-par;flatTop(yR+0.03,sty===4?cOf(0x404448):membC,sty===4?3:8);
      if(par>0.01&&!far){edges.forEach(e=>{const {p,q,L:l,n}=e;if(l<0.05)return;const ix=-n[0]*0.3,iz=-n[2]*0.3;
        wallF([[q[0]+ix,yR,q[1]+iz],[p[0]+ix,yR,p[1]+iz],[p[0]+ix,top,p[1]+iz],[q[0]+ix,top,q[1]+iz]],[-n[0],0,-n[2]],tint,[[0,topR-par],[l,topR-par],[l,topR],[0,topR]],[seed,f0,topR,l],[-9,32,sty,ns],[0,-1,gfH,par]);
        const c4=[[p[0],top,p[1]],[q[0],top,q[1]],[q[0]+ix,top,q[1]+iz],[p[0]+ix,top,p[1]+iz]];roofF(c4,[0,1,0],copC,c4.map(v=>[v[0],v[2]]),4);});}
      if(!far&&(sty<4||sty===6)&&!part){const yc=yR-0.08,cc=sty<2?copC:cOf(sty===2?0xefeae0:0xd9d3c4);edges.forEach(e=>{if(e.L<1.2)return;const mx=(e.p[0]+e.q[0])/2,mz=(e.p[1]+e.q[1])/2;
          boxR(mx+e.n[0]*0.14,mz+e.n[2]*0.14,e.dx,e.dz,e.L/2+0.14,0.2,yc-0.42,yc,cc,4);
          if((sty===2||sty===3)&&ns>1&&topR>gfH+f0+2){const ys=base+f0+gfH;boxR(mx+e.n[0]*0.08,mz+e.n[2]*0.08,e.dx,e.dz,e.L/2+0.06,0.1,ys-0.05,ys+0.2,cc,4);}});}
      // rooftop plant: lift overrun, condensers, a water tank
      if(!far&&area>140&&!part){const R2=OW.rng(seed+5),nPl=Math.min(4,1+Math.floor(area/500));for(let k=0;k<nPl;k++){const t=R2(),e=edges[Math.floor(R2()*edges.length)],mx=cx+(e.p[0]-cx)*0.45*t,mz=cz+(e.p[1]-cz)*0.45*t;
          const s=1.2+R2()*2.2;boxR(mx,mz,ax.dx,ax.dz,s,s*(0.6+R2()*0.5),yR,yR+1.1+R2()*(h>30?3:1.4),plantC,4);}}
      if(far&&roofT!==0&&roofT!==6&&!isFlat){}}
    else if(roofT===4){// mansard: steep slate faces with dormers (on the façade shader), lead flat on top
      const inset=1.3,hM=2.7,ip=pts.map((p,i)=>{const a=pts[(i+pts.length-1)%pts.length],b=pts[(i+1)%pts.length];let e1=[p[0]-a[0],p[1]-a[1]],e2=[b[0]-p[0],b[1]-p[1]];const l1=Math.hypot(...e1)||1,l2=Math.hypot(...e2)||1;
        e1=[e1[0]/l1,e1[1]/l1];e2=[e2[0]/l2,e2[1]/l2];const n1=[e1[1],-e1[0]],n2=[e2[1],-e2[0]],bx=n1[0]+n2[0],bz=n1[1]+n2[1],bl=Math.hypot(bx,bz)||1,cs=Math.max(0.35,(n1[0]*bx+n1[1]*bz)/bl);
        return [p[0]-bx/bl*inset/cs,p[1]-bz/bl*inset/cs];});
      const mc=rcol||cOf(S.walls[9][va%8]);
      edges.forEach((e,i)=>{if(e.L<0.05)return;const p=e.p,q=e.q,p2=ip[i],q2=ip[(i+1)%pts.length],vs=[[p[0],top,p[1]],[q[0],top,q[1]],[q2[0],top+hM,q2[1]],[p2[0],top+hM,p2[1]]];
        const sl=Math.hypot(hM,inset),nn=[e.n[0]*hM/sl,inset/sl,e.n[2]*hM/sl];wallF(vs,nn,mc,[[0,0],[e.L,0],[e.L,sl],[0,sl]],[seed,0,sl,e.L],[-9,0,9,1],[0,-1,sl,0]);});
      const ish=ip.map(p=>new T.Vector2(p[0],p[1]));let tr;try{tr=T.ShapeUtils.triangulateShape(ish,[]);}catch(e){tr=[];}tr.forEach(t=>{const vs=[t[0],t[1],t[2]].map(k=>[ish[k].x,top+hM,ish[k].y]);roofF(vs,[0,1,0],leadC,vs.map(v=>[v[0],v[2]]),7);});
      // cornice/parapet line at the foot of the mansard
      edges.forEach(e=>{const {p,q,n}=e;const c4=[[p[0],top,p[1]],[q[0],top,q[1]],[q[0]-n[0]*0.25,top,q[1]-n[2]*0.25],[p[0]-n[0]*0.25,top,p[1]-n[2]*0.25]];roofF(c4,[0,1,0],copC,c4.map(v=>[v[0],v[2]]),4);});
      if(seed%3===0){const c=[cx,cz];boxW(c[0],c[1],ax.dx,ax.dz,0.35,0.9,top+hM-0.2,top+hM+1.2,tint,sty);}}
    else if(roofT===5){// dome over the footprint's circle (lead)
      const Rr=Math.min(Math.sqrt(area/Math.PI),40),seg=24,rings=8,dc=rcol||domeC;for(let a=0;a<rings;a++){const p0=a/rings*Math.PI/2,p1=(a+1)/rings*Math.PI/2;
        for(let s=0;s<seg;s++){const t0=s/seg*Math.PI*2,t1=(s+1)/seg*Math.PI*2,P=(pp,tt)=>[cx+Math.cos(tt)*Math.cos(pp)*Rr,top+Math.sin(pp)*Rr*0.9,cz+Math.sin(tt)*Math.cos(pp)*Rr];
          const vs=[P(p0,t0),P(p0,t1),P(p1,t1),P(p1,t0)],nn=[Math.cos((t0+t1)/2)*Math.cos((p0+p1)/2),Math.sin((p0+p1)/2),Math.sin((t0+t1)/2)*Math.cos((p0+p1)/2)];roofF(vs,nn,dc,vs.map((v,i)=>[(s+(i===1||i===2?1:0))*Rr*0.26,(a+(i>1?1:0))*Rr*0.2]),7);}}}
    else{// pitched: gable or hip on the oriented box (terraces: ridge along the street), else hip to the centroid
      const house=fl&1;let A=ax;if(house&&front>=0)A=edges[front];else if(house){const sorted=edges.slice().sort((x,y)=>y.L-x.L);if(sorted.length>=4&&sorted[0].L>1.3*sorted[2].L)A=sorted[2];}
      const ux=A.dx,uz=A.dz;let mnU=1e9,mxU=-1e9,mnV=1e9,mxV=-1e9;pts.forEach(p=>{const u=p[0]*ux+p[1]*uz,v=-p[0]*uz+p[1]*ux;mnU=Math.min(mnU,u);mxU=Math.max(mxU,u);mnV=Math.min(mnV,v);mxV=Math.max(mxV,v);});
      const fill=area/((mxU-mnU)*(mxV-mnV)||1),at=(u,v,y)=>[u*ux-v*uz,y,u*uz+v*ux],th=0.18,o2=0.28,og=house?0.02:0.2,pit=0.72;
      const rk=rcol?1:(sty===1&&seed%3===0?0:1),rcc=rcol||(rk===0?clayC:slateC);
      if(fill>0.78&&pts.length<=10&&roofT!==3){const u0=mnU,u1=mxU,v0=mnV,v1=mxV,vm=(v0+v1)/2,hd=(v1-v0)/2,rh=Math.min(hd*pit,5.5),yE=top-o2*pit,yR=top+rh,hip=roofT===2;
        if(!hip){const Ap=at(u0-og,v0-o2,yE),B=at(u1+og,v0-o2,yE),C=at(u1+og,v1+o2,yE),D=at(u0-og,v1+o2,yE),E=at(u0-og,vm,yR),Fp=at(u1+og,vm,yR);
          [[Ap,B,Fp,E],[C,D,E,Fp]].forEach(vs=>roofF(vs,nrm(vs),rcc,slopeUV(vs,vs[0],vs[1]),rk));
          [[Ap,B,-1],[C,D,1]].forEach(([P1,Q,s])=>{const nn=at(0,s,0);nn[1]=0;const vs=[P1,Q,[Q[0],Q[1]-th,Q[2]],[P1[0],P1[1]-th,P1[2]]];roofF(vs,nn,copC,slopeUV(vs,P1,Q),4);});
          [[u0,-1],[u1,1]].forEach(([uu,s])=>{const nn=[ux*s,0,uz*s],g=[at(uu,v0,top),at(uu,v1,top),at(uu,vm,yR-th)];wallF(g,nn,tint,g.map(p=>[(p[0]-g[0][0])*-uz*s+(p[2]-g[0][2])*ux*s,p[1]-base]),[seed,f0,yR-base,2*hd],[-9,32,sty,ns],[0,-1,gfH,0]);
            // chimney stack on the party wall, on the ridge, with pots
            if(house||seed%2){const c=at(uu-s*0.35,vm,0),ys=yR-0.6;boxW(c[0],c[2],uz,-ux,Math.min(hd*0.55,1.1),0.32,ys,yR+0.95,tint,sty===2?0:sty);boxW(c[0],c[2],uz,-ux,Math.min(hd*0.55,1.1)+0.06,0.38,yR+0.95,yR+1.07,copC,3,true);
              const np=2+(seed%3);for(let k=0;k<np;k++){const t=(k+0.5)/np*2-1,pc=at(uu-s*0.35,vm+t*Math.min(hd*0.45,0.85),0);boxR(pc[0],pc[2],ux,uz,0.11,0.11,yR+1.07,yR+1.45,potC,4);}}});
          const rp=0.16;[-1,1].forEach(s=>{const vs=[at(u0-og,vm+s*rp,yR-rp*pit+0.05),at(u1+og,vm+s*rp,yR-rp*pit+0.05),at(u1+og,vm,yR+0.08),at(u0-og,vm,yR+0.08)];roofF(vs,nrm(vs),rcc,slopeUV(vs,vs[0],vs[1]),5);});}
        else{const sw=(u1-u0)>=(v1-v0),hu=(u1-u0)/2+o2,hv=(v1-v0)/2+o2,cu=(u0+u1)/2,cv=vm,rr=sw?hu-hv:hv-hu,rh2=Math.min(Math.min(hu,hv)*pit,5.5),yR2=yE+rh2;
          const c1=at(cu-hu,cv-hv,yE),c2=at(cu+hu,cv-hv,yE),c3=at(cu+hu,cv+hv,yE),c4=at(cu-hu,cv+hv,yE),r1=sw?at(cu-rr,cv,yR2):at(cu,cv-rr,yR2),r2=sw?at(cu+rr,cv,yR2):at(cu,cv+rr,yR2);
          const fs=sw?[[c1,c2,r2,r1],[c3,c4,r1,r2],[c2,c3,r2],[c4,c1,r1]]:[[c2,c3,r2,r1],[c4,c1,r1,r2],[c1,c2,r1],[c3,c4,r2]];fs.forEach(vs=>roofF(vs,nrm(vs),rcc,slopeUV(vs,vs[0],vs[1]),rk));
          const so=[c1,c2,c3,c4].map(p=>[p[0],p[1]-th,p[2]]),inner=[at(u0,v0,top-th),at(u1,v0,top-th),at(u1,v1,top-th),at(u0,v1,top-th)];for(let i=0;i<4;i++){const vs=[so[i],so[(i+1)%4],inner[(i+1)%4],inner[i]];roofF(vs,[0,-1,0],copC,slopeUV(vs,vs[0],vs[1]),4);}}}
      else{const rh=Math.min(Math.sqrt(area)*(roofT===3?0.6:0.28),roofT===3?14:6),ap=[cx,top+rh,cz],ev=pts.map(p=>{const d=Math.hypot(p[0]-cx,p[1]-cz)||1;return [p[0]+(p[0]-cx)/d*0.15,top-0.1,p[1]+(p[1]-cz)/d*0.15];});
        for(let i=0;i<pts.length;i++){const P1=ev[i],Q=ev[(i+1)%pts.length],vs=[P1,Q,ap];roofF(vs,nrm(vs),rcc,slopeUV(vs,P1,Q),rk);}}}
    if(!far){const rec={pts,cx,cz,r:0};pts.forEach(p=>rec.r=Math.max(rec.r,Math.hypot(p[0]-cx,p[1]-cz)));if(mh<2.5)foot.push(rec);}}
  return acc;};
OW.ldnMeshes=function(res,far){const M=OW.ldnMats(),out=[];
  const mk=(B,m,wall)=>{if(!B.P.length)return null;const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(B.P,3));g.setAttribute('normal',new T.Float32BufferAttribute(B.N,3));
    g.setAttribute('color',new T.Float32BufferAttribute(B.C,3));g.setAttribute('uv',new T.Float32BufferAttribute(B.U,2));g.setAttribute('aT',new T.Float32BufferAttribute(B.T,1));
    if(wall){g.setAttribute('aW',new T.Float32BufferAttribute(B.A,4));g.setAttribute('aB',new T.Float32BufferAttribute(B.B,4));g.setAttribute('aC',new T.Float32BufferAttribute(B.D,4));}else g.setAttribute('aK',new T.Float32BufferAttribute(B.K,1));
    g.computeBoundingSphere();const me=new T.Mesh(g,m);me.castShadow=!far;me.receiveShadow=true;me.matrixAutoUpdate=false;return me;};
  const w=mk(res.Wb,far?M.wallFar:M.wallMat,true),r=mk(res.Rb,far?M.roofFar:M.roofMat,false);if(w)out.push(w);if(r)out.push(r);return out;};
