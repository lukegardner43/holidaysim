// ===================== town: buildings and roads from WORLD data =====================
// OW.town(WORLD, terrain, style) turns OSM footprints into merged meshes per tile (opts.tile metres): walls with a
// façade shader (windows, shutters, doors per storey and bay, from wall-local metres; lit windows at night), roofs
// (gabled on near-rectangular houses, hipped otherwise, flat on big or flat-tagged ones; eaves overhang), spires on
// churches, and one shadow proxy per tile. Walls stand on the lowest ground under the footprint (a plinth shows on
// slopes). OW.roads(WORLD, terrain) drapes road ribbons over the ground. town.collide(pos, r) pushes a point out of walls.
OW.STYLES={
  alpine:{walls:[0xf2ede2,0xe9e0cc,0xf4efe6,0xd9c9a8,0xe8dccb,0xc9b89a],roofs:[0x5a4032,0x4a4a4c,0x6a4a3a,0x3f3a36],shutter:[0x3f5a32,0x6a3a2a,0x5a4030],
    storey:2.9,bay:2.7,plinth:0x9a948a,timber:true},
  med:{walls:[0xf6f2ea,0xf3e7c9,0xeed49a,0xf1e2b8,0xe9c79a,0xf4efe6],roofs:[0xb35a34,0xa94f2c,0xc4663a,0x9e4a2a],shutter:[0x3f6a4a,0x2f5a7a,0x6a4a2a],storey:3.1,bay:3.0,plinth:0xbab0a0},
  city:{walls:[0xd8d2c6,0xc9c2b8,0xe2dccf,0xb8aa98,0xd6cbb6],roofs:[0x6a6a6a,0x7a5a4a,0x5a5a5e],shutter:[0x2a2a2a],storey:3.2,bay:3.2,plinth:0x8a8478}};
OW.town=function(W,ter,style,opts){const ST=typeof style==='string'?OW.STYLES[style]:style||OW.STYLES.city;opts=Object.assign({tile:400},opts||{});
  const R=OW.rng(17),pick=a=>a[Math.floor(R()*a.length)],tiles=new Map(),root=new T.Group();root.name='town';
  const tileOf=(x,z)=>{const k=Math.floor(x/opts.tile)+','+Math.floor(z/opts.tile);if(!tiles.has(k))tiles.set(k,{W:{P:[],N:[],C:[],U:[],A:[]},Rf:{P:[],N:[],C:[]}});return tiles.get(k);};
  const foot=[],hash=new Map(),HC=24,hk=(x,z)=>Math.floor(x/HC)+','+Math.floor(z/HC);
  const v3=new T.Vector3(),v4=new T.Vector3();
  const quad=(B,a,b,c2,d,n,col,uv)=>{[a,c2,b,a,d,c2].forEach((p,i)=>{B.P.push(p[0],p[1],p[2]);B.N.push(n[0],n[1],n[2]);B.C.push(col[0],col[1],col[2]);if(B.U){const q=uv[[0,2,1,0,3,2][i]];B.U.push(q[0],q[1]);B.A.push(q[2],q[3],q[4]);}});};   // wound to face out along n
  // a triangle whose normal faces away from ctr (x,y,z) if given, else upward
  const tri=(B,a,b,c2,col,ctr)=>{v3.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);v4.set(c2[0]-a[0],c2[1]-a[1],c2[2]-a[2]);const n=v3.cross(v4).normalize();
    const out=ctr?n.x*((a[0]+b[0]+c2[0])/3-ctr[0])+n.y*((a[1]+b[1]+c2[1])/3-ctr[1])+n.z*((a[2]+b[2]+c2[2])/3-ctr[2]):n.y;if(out<0){n.negate();const t=b;b=c2;c2=t;}[a,b,c2].forEach(p=>{B.P.push(p[0],p[1],p[2]);B.N.push(n.x,n.y,n.z);B.C.push(col[0],col[1],col[2]);});};
  W.buildings.forEach((b,bi)=>{const [h,roofT,wc,rc,church,flat]=b,pts=[];for(let i=0;i<flat.length;i+=2)pts.push([flat[i],flat[i+1]]);if(pts.length<3)return;
    {let s2=0;for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];s2+=p[0]*q[1]-q[0]*p[1];}if(s2<0)pts.reverse();}   // clockwise from above: wall normals face out
    let g0=1e9,g1=-1e9,cx=0,cz=0;pts.forEach(p=>{const y=ter.heightAt(p[0],p[1]);g0=Math.min(g0,y);g1=Math.max(g1,y);cx+=p[0];cz+=p[1];});cx/=pts.length;cz/=pts.length;
    if(ter.isWater(cx,cz))return;
    const base=g0-0.4,top=g1+h*(0.85+R()*0.15),wall=OW.linArr(wc>=0?wc:pick(ST.walls)),roofc=OW.linArr(rc>=0?rc:pick(ST.roofs)),seed=bi%997,T0=tileOf(cx,cz);
    // walls: u = metres along the wall, v = metres above the ground at that corner (so windows start above the plinth)
    let run=0;for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length],L=Math.hypot(q[0]-p[0],q[1]-p[1]);if(L<0.05)continue;
      const n=[(q[1]-p[1])/L,0,-(q[0]-p[0])/L],gp=ter.heightAt(p[0],p[1]),gq=ter.heightAt(q[0],q[1]);
      quad(T0.W,[p[0],base,p[1]],[q[0],base,q[1]],[q[0],top,q[1]],[p[0],top,p[1]],n,wall,
        [[run,base-gp,seed,top-gp,L],[run+L,base-gq,seed,top-gq,L],[run+L,top-gq,seed,top-gq,L],[run,top-gp,seed,top-gp,L]]);run+=L;}
    // roof: oriented rectangle → gable; otherwise hip to the centroid; flat cap on big or flat-tagged buildings
    let area=0;for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];area+=p[0]*q[1]-q[0]*p[1];}area=Math.abs(area)/2;
    let best=null;for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length],L=Math.hypot(q[0]-p[0],q[1]-p[1]);if(!best||L>best.L)best={L,ux:(q[0]-p[0])/L,uz:(q[1]-p[1])/L};}
    let mnU=1e9,mxU=-1e9,mnV=1e9,mxV=-1e9;pts.forEach(p=>{const u=p[0]*best.ux+p[1]*best.uz,v=-p[0]*best.uz+p[1]*best.ux;mnU=Math.min(mnU,u);mxU=Math.max(mxU,u);mnV=Math.min(mnV,v);mxV=Math.max(mxV,v);});
    const rect=(mxU-mnU)*(mxV-mnV),fill=area/rect,o=0.45,at=(u,v,y)=>[u*best.ux-v*best.uz,y,u*best.uz+v*best.ux];
    if(roofT&&fill>0.82&&pts.length<=8){const u0=mnU-o,u1=mxU+o,v0=mnV-o,v1=mxV+o,vm=(v0+v1)/2,rh=(v1-v0)*(ST.timber?0.42:0.3);
      const A=at(u0,v0,top),B=at(u1,v0,top),C=at(u1,v1,top),D=at(u0,v1,top),E=at(u0,vm,top+rh),F=at(u1,vm,top+rh);
      tri(T0.Rf,A,E,B,roofc);tri(T0.Rf,B,E,F,roofc);tri(T0.Rf,C,F,D,roofc);tri(T0.Rf,D,F,E,roofc);   // two slopes
      const gw=wall,ctr=[cx,top,cz];tri(T0.Rf,A,D,E,gw,ctr);tri(T0.Rf,B,F,C,gw,ctr);}                                           // gable ends
    else if(roofT&&area<900){const rh=Math.sqrt(area)*0.28,ap=[cx,top+rh,cz];for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length],dp=Math.hypot(p[0]-cx,p[1]-cz)||1,dq=Math.hypot(q[0]-cx,q[1]-cz)||1;
        tri(T0.Rf,[p[0]+(p[0]-cx)/dp*o,top,p[1]+(p[1]-cz)/dp*o],ap,[q[0]+(q[0]-cx)/dq*o,top,q[1]+(q[1]-cz)/dq*o],roofc);}}
    else{const sh=pts.map(p=>new T.Vector2(p[0],p[1])),tr=T.ShapeUtils.triangulateShape(sh,[]),fc=OW.linArr(0x8f8b84);tr.forEach(t=>tri(T0.Rf,[sh[t[0]].x,top,sh[t[0]].y],[sh[t[2]].x,top,sh[t[2]].y],[sh[t[1]].x,top,sh[t[1]].y],fc));}
    if(church){const s=Math.min(5.5,Math.sqrt(area)*0.32),sx=pts[0][0]*0.7+cx*0.3,sz=pts[0][1]*0.7+cz*0.3,ty=top+h*0.8,sp=ty+s*2.6;   // tower and spire
      const c4=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b2])=>[sx+a*s/2,sz+b2*s/2]);for(let i=0;i<4;i++){const p=c4[i],q=c4[(i+1)%4],L=s,n=[(q[1]-p[1])/L,0,-(q[0]-p[0])/L];
        quad(T0.W,[p[0],base,p[1]],[q[0],base,q[1]],[q[0],ty,q[1]],[p[0],ty,p[1]],n,wall,[[0,0,seed,ty-base,L],[L,0,seed,ty-base,L],[L,ty-base,seed,ty-base,L],[0,ty-base,seed,ty-base,L]]);
        tri(T0.Rf,[p[0],ty,p[1]],[sx,sp,sz],[q[0],ty,q[1]],OW.linArr(0x3a3a3c),[sx,ty,sz]);}}
    const rec={pts,cx,cz,r:0};pts.forEach(p=>rec.r=Math.max(rec.r,Math.hypot(p[0]-cx,p[1]-cz)));foot.push(rec);
    for(let x=Math.floor((cx-rec.r)/HC);x<=Math.floor((cx+rec.r)/HC);x++)for(let z=Math.floor((cz-rec.r)/HC);z<=Math.floor((cz+rec.r)/HC);z++){const k=x+','+z;if(!hash.has(k))hash.set(k,[]);hash.get(k).push(rec);}});
  // façade shader: windows by storey and bay in wall-local metres (attribute aW = seed, wall height, wall length)
  const wallMat=new T.MeshStandardMaterial({vertexColors:true,roughness:0.88});const U2={uNight:{value:0}};
  wallMat.onBeforeCompile=sh=>{sh.uniforms.uNight=U2.uNight;sh.uniforms.uSt={value:ST.storey};sh.uniforms.uBay={value:ST.bay};sh.uniforms.uSh={value:OW.lin(ST.shutter[0])};sh.uniforms.uPl={value:OW.lin(ST.plinth)};
    sh.vertexShader='attribute vec3 aW;\nvarying vec3 vW;\nvarying vec2 vF;\n'+sh.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvW=aW;vF=uv;');
    sh.fragmentShader='uniform float uNight,uSt,uBay;uniform vec3 uSh,uPl;varying vec3 vW;varying vec2 vF;\nfloat wh(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}\n'+sh.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\nfloat wGlow=0.0;{float v=vF.y,u=vF.x,nb=max(1.0,floor(vW.z/uBay+0.5)),bw=vW.z/nb;\n'+
        'if(v<0.55){diffuseColor.rgb=uPl;}else if(v<vW.y-0.9&&vW.z>2.2){float fs=floor(v/uSt),fv=fract(v/uSt),bx=floor(u/bw),fu=fract(u/bw);\n'+
        'float door=(fs<0.5&&abs(bx-floor(nb*0.5))<0.5)?1.0:0.0;float wx=step(0.3,fu)*step(fu,0.7),wy=door>0.5?step(0.0,fv)*step(fv,0.72):step(0.32,fv)*step(fv,0.78);\n'+
        'float sx=(step(0.16,fu)*step(fu,0.29)+step(0.71,fu)*step(fu,0.84))*step(0.32,fv)*step(fv,0.78)*(1.0-door);\n'+
        'if(wx*wy>0.5){float lit=step(0.55,wh(vec3(bx,fs,vW.x)));diffuseColor.rgb=door>0.5?vec3(0.18,0.12,0.08):vec3(0.06,0.08,0.1)+vec3(0.1,0.12,0.14)*fv;wGlow=lit*(1.0-door)*uNight;}\n'+
        'else if(sx>0.5)diffuseColor.rgb=uSh*(0.85+0.3*fract(fv*6.0));\n'+
        'else if(abs(fv-0.3)<0.025&&door<0.5)diffuseColor.rgb*=0.82;}}')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.0,0.72,0.42)*wGlow*1.6;');};
  wallMat.customProgramCacheKey=()=>'owFacade';
  const roofMat=new T.MeshStandardMaterial({vertexColors:true,roughness:0.8,side:T.DoubleSide});
  tiles.forEach(t=>{const mk=(B,m,uv)=>{if(!B.P.length)return null;const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(B.P,3));g.setAttribute('normal',new T.Float32BufferAttribute(B.N,3));
      g.setAttribute('color',new T.Float32BufferAttribute(B.C,3));if(uv){g.setAttribute('uv',new T.Float32BufferAttribute(B.U,2));g.setAttribute('aW',new T.Float32BufferAttribute(B.A,3));}g.computeBoundingSphere();
      const me=new T.Mesh(g,m);me.castShadow=true;me.receiveShadow=true;root.add(me);return me;};
    const ms=[mk(t.W,wallMat,true),mk(t.Rf,roofMat,false)].filter(Boolean);if(ms.length)buildShadowProxy(root,ms);});
  OW.casters(root);OW.scene.add(root);OW.onLate(()=>{U2.uNight.value=OW.night;});
  // collision: push a point (x,z in pos) out of any footprint it is inside or within r of
  const collide=(pos,r)=>{const L=hash.get(hk(pos.x,pos.z));if(!L)return false;let hit=false;
    for(const f of L){if(Math.hypot(pos.x-f.cx,pos.z-f.cz)>f.r+r)continue;const p=f.pts;let inside=false,bd=1e9,bx=0,bz=0;
      for(let i=0,j=p.length-1;i<p.length;j=i++){const [xi,zi]=p[i],[xj,zj]=p[j];if((zi>pos.z)!==(zj>pos.z)&&pos.x<(xj-xi)*(pos.z-zi)/(zj-zi)+xi)inside=!inside;
        const ex=xi-xj,ez=zi-zj,L2=ex*ex+ez*ez||1,t=Math.max(0,Math.min(1,((pos.x-xj)*ex+(pos.z-zj)*ez)/L2)),qx=xj+ex*t,qz=zj+ez*t,d=Math.hypot(pos.x-qx,pos.z-qz);if(d<bd){bd=d;bx=qx;bz=qz;}}
      if(inside||bd<r){const dx=pos.x-bx,dz=pos.z-bz,l=Math.hypot(dx,dz)||1,s=inside?-1:1;pos.x=bx+dx/l*r*s;pos.z=bz+dz/l*r*s;if(inside){pos.x=bx-dx/l*r;pos.z=bz-dz/l*r;}hit=true;}}return hit;};
  const occupied=(x,z,r)=>{const L=hash.get(hk(x,z));if(!L)return false;return L.some(f=>Math.hypot(x-f.cx,z-f.cz)<f.r+r);};
  return {root,collide,occupied,count:foot.length};};
// roads: ribbons resampled every few metres and laid a hand's width above the ground (drawn before the terrain's z)
OW.roads=function(W,ter,opts){opts=opts||{};const P=[],C=[],N=[],I=[],asph=OW.linArr(0x55575a),path=OW.linArr(0xa89878),mask=new Set();
  W.roads.forEach(([w,bridge,flat])=>{const pts=[];for(let i=0;i<flat.length;i+=2)pts.push([flat[i],flat[i+1]]);const col=w>=4?asph:path,step=3;
    const dense=[];for(let i=0;i<pts.length-1;i++){const [x0,z0]=pts[i],[x1,z1]=pts[i+1],L=Math.hypot(x1-x0,z1-z0),n=Math.max(1,Math.ceil(L/step));for(let k=0;k<n;k++)dense.push([x0+(x1-x0)*k/n,z0+(z1-z0)*k/n]);}
    dense.push(pts[pts.length-1]);if(dense.length<2)return;const o=P.length/3;
    dense.forEach((p,i)=>{const a=dense[Math.max(0,i-1)],b=dense[Math.min(dense.length-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1,nx=-dz/l*w/2,nz=dx/l*w/2;
      [[p[0]+nx,p[1]+nz],[p[0]-nx,p[1]-nz]].forEach(q=>{P.push(q[0],ter.heightAt(q[0],q[1])+0.06,q[1]);N.push(0,1,0);const k=0.92+0.08*Math.sin(q[0]*0.7+q[1]*0.3);C.push(col[0]*k,col[1]*k,col[2]*k);});
      mask.add(Math.round(p[0]/4)+','+Math.round(p[1]/4));});
    for(let i=0;i<dense.length-1;i++){const a=o+i*2;I.push(a,a+2,a+1,a+1,a+2,a+3);}});
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('color',new T.Float32BufferAttribute(C,3));g.setIndex(I);g.computeBoundingSphere();
  const m=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:0.92,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,side:T.DoubleSide}));m.receiveShadow=true;m.name='roads';OW.scene.add(m);
  return {mesh:m,onRoad:(x,z)=>mask.has(Math.round(x/4)+','+Math.round(z/4))};};
