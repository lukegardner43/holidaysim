// ===================== London world: data, heights, far ground, water and river walls =====================
// OW.loadLondon(base) fetches the baked world (tools/bake.py): world.json (frame, water, districts, pack index),
// heights.bin (real heights, 16 m grid, metres OD) and massing.json (every building, simplified). y is metres above
// Ordnance Datum, x east, z south, origin Charing Cross. OW.L.heightAt / normalAt / waterAt are what everything else
// stands on. OW.ldnWater() draws every river, dock, canal and lake (one draw call) with granite river walls and an
// Embankment parapet along the Thames; OW.ldnFarGround() is one coarse ground mesh under the whole city (parks green),
// 0.6 m below the streamed detail ground so the two never fight.
OW.L={};
OW.loadLondon=async function(base,onProgress){const L=OW.L;base=base||'assets/world/';L.base=base;let got=0;
  const fetchBuf=async p=>{const r=await fetch(base+p);if(!r.ok)throw new Error(p+': HTTP '+r.status);
    if(!r.body||!r.body.getReader){const b=await r.arrayBuffer();got+=b.byteLength;onProgress&&onProgress(got);return b;}
    const rd=r.body.getReader(),parts=[];let n=0;for(;;){const {done,value}=await rd.read();if(done)break;parts.push(value);n+=value.length;got+=value.length;onProgress&&onProgress(got);}
    const out=new Uint8Array(n);let o=0;for(const p2 of parts){out.set(p2,o);o+=p2.length;}return out.buffer;};
  const fj=async p=>JSON.parse(new TextDecoder().decode(await fetchBuf(p)));
  L.W=await fj('world.json');
  const HM=L.W.heights,u=new Uint16Array(await fetchBuf(HM.file));L.H=new Float32Array(u.length);for(let i=0;i<u.length;i++)L.H[i]=u[i]*HM.scale+HM.off;
  L.M=await fj("massing.json");L.fetchBuf=fetchBuf;L.fj=fj;
  const W=L.W,F=W.frame;L.T=W.tile;L.ti0=Math.floor(F.x0/W.tile);L.tj0=Math.floor(F.z0/W.tile);L.tnx=Math.ceil(F.x1/W.tile)-L.ti0;L.tnz=Math.ceil(F.z1/W.tile)-L.tj0;
  OW._ldnHeights();OW._ldnWaterGrid();return L;};
OW._ldnHeights=function(){const L=OW.L,HM=L.W.heights,H=L.H,nx=HM.nx,nz=HM.nz,c=HM.cell;
  L.heightAt=(x,z)=>{const u=(x-HM.x0)/c,v=(z-HM.z0)/c;let i=Math.floor(u),j=Math.floor(v);i=Math.max(0,Math.min(nx-2,i));j=Math.max(0,Math.min(nz-2,j));
    const a=Math.max(0,Math.min(1,u-i)),b=Math.max(0,Math.min(1,v-j)),k=j*nx+i;return H[k]*(1-a)*(1-b)+H[k+1]*a*(1-b)+H[k+nx]*(1-a)*b+H[k+nx+1]*a*b;};
  L.normalAt=(x,z,out)=>(out||new T.Vector3()).set(L.heightAt(x-4,z)-L.heightAt(x+4,z),8,L.heightAt(x,z-4)-L.heightAt(x,z+4)).normalize();};
// a 4 m raster of water bodies (index+1, 0 = land) for the player, traffic and props
OW._ldnWaterGrid=function(){const L=OW.L,F=L.W.frame,C=4,x0=F.x0-600,z0=F.z0-600,nx=Math.ceil((F.x1-F.x0+1200)/C),nz=Math.ceil((F.z1-F.z0+1200)/C),G=new Uint8Array(nx*nz);
  L.W.water.forEach((b,bi)=>{const rings=b.rings;let zmin=1e9,zmax=-1e9;rings[0].forEach((v,i)=>{if(i&1){zmin=Math.min(zmin,v);zmax=Math.max(zmax,v);}});
    for(let j=Math.max(0,Math.floor((zmin-z0)/C));j<=Math.min(nz-1,Math.ceil((zmax-z0)/C));j++){const z=z0+(j+0.5)*C,xs=[];
      rings.forEach(r=>{for(let i=0,n=r.length;i<n;i+=2){const k=(i+2)%n,za=r[i+1],zb=r[k+1];if((za<=z&&zb>z)||(zb<=z&&za>z))xs.push(r[i]+(z-za)/(zb-za)*(r[k]-r[i]));}});
      xs.sort((a,b2)=>a-b2);for(let q=0;q+1<xs.length;q+=2){for(let i=Math.max(0,Math.ceil((xs[q]-x0)/C-0.5));i<=Math.min(nx-1,Math.floor((xs[q+1]-x0)/C-0.5));i++)G[j*nx+i]=bi+1;}}});
  L.waterAt=(x,z)=>{const i=Math.floor((x-x0)/C),j=Math.floor((z-z0)/C);if(i<0||j<0||i>=nx||j>=nz)return null;const k=G[j*nx+i];return k?L.W.water[k-1]:null;};
  L.isWater=(x,z)=>!!L.waterAt(x,z);};
// ---- water surfaces, river walls and the Embankment parapet
OW.ldnWater=function(){const L=OW.L,W=L.W,TX=OW.townTextures(),P=[],I=[],WP=[],WN=[],WU=[];
  W.water.forEach(b=>{const sh=new T.Shape(b.rings[0].reduce((a,v,i)=>(i&1?a[a.length-1].y=-v:a.push(new T.Vector2(v,0)),a),[]));
    b.rings.slice(1).forEach(r=>{sh.holes.push(new T.Path(r.reduce((a,v,i)=>(i&1?a[a.length-1].y=-v:a.push(new T.Vector2(v,0)),a),[])));});
    const g=new T.ShapeGeometry(sh);const p=g.attributes.position,o=P.length/3;for(let i=0;i<p.count;i++)P.push(p.getX(i),b.level,-p.getY(i));
    const ix=g.index;for(let i=0;i<ix.count;i+=3)I.push(o+ix.getX(i),o+ix.getX(i+2),o+ix.getX(i+1));g.dispose();
  });
  const I2=[];
  W.water.forEach(b=>{if(!b.wall)return;const thames=b.kind==='thames',ends=W.bridgeEnds||[];
    b.rings.forEach(r=>{const n=r.length/2;for(let i=0;i<n;i++){const ax=r[i*2],az=r[i*2+1],bx=r[((i+1)%n)*2],bz=r[((i+1)%n)*2+1],l=Math.hypot(bx-ax,bz-az);if(l<0.05)continue;
      const ta=L.heightAt(ax,az),tb=L.heightAt(bx,bz),y0=b.level-2.5,nx2=-(bz-az)/l,nz2=(bx-ax)/l,mx=(ax+bx)/2,mz=(az+bz)/2,inW=L.isWater(mx+nx2*1.5,mz+nz2*1.5)?1:-1,nx=nx2*inW,nz=nz2*inW;
      const quad=(p0,p1,p2,p3,n,u0,u1,v0,v1)=>{const o=WP.length/3;[p0,p1,p2,p3].forEach(p=>WP.push(p[0],p[1],p[2]));for(let k=0;k<4;k++)WN.push(n[0],n[1],n[2]);WU.push(u0,v0,u1,v0,u1,v1,u0,v1);
        const e1x=p1[0]-p0[0],e1y=p1[1]-p0[1],e1z=p1[2]-p0[2],e2x=p2[0]-p0[0],e2y=p2[1]-p0[1],e2z=p2[2]-p0[2],cx=e1y*e2z-e1z*e2y,cy=e1z*e2x-e1x*e2z,cz=e1x*e2y-e1y*e2x;
        I2.push(...(cx*n[0]+cy*n[1]+cz*n[2]<0?[o,o+2,o+1,o,o+3,o+2]:[o,o+1,o+2,o,o+2,o+3]));};
      quad([ax,y0,az],[bx,y0,bz],[bx,tb,bz],[ax,ta,az],[nx,0,nz],0,l,y0,Math.max(ta,tb));
      if(!thames)continue;let skip=false;for(const e of ends)if(Math.hypot(mx-e[0],mz-e[1])<e[2]/2+5){skip=true;break;}if(skip)continue;
      const t=0.55,ox=-nx*t,oz=-nz*t,h=1.05;
      quad([ax,ta,az],[bx,tb,bz],[bx,tb+h,bz],[ax,ta+h,az],[nx,0,nz],0,l,0,h);
      quad([bx+ox,tb,bz+oz],[ax+ox,ta,az+oz],[ax+ox,ta+h,az+oz],[bx+ox,tb+h,bz+oz],[-nx,0,-nz],0,l,0,h);
      quad([ax,ta+h,az],[bx,tb+h,bz],[bx+ox,tb+h,bz+oz],[ax+ox,ta+h,az+oz],[0,1,0],0,l,0,t);}});});
  // water material: the skill's ripples + Fresnel horizon, tuned murky green-brown for the tidal Thames
  const ripple=(()=>{const n=128,cv=document.createElement('canvas');cv.width=cv.height=n;const g=cv.getContext('2d'),img=g.createImageData(n,n);
    const h=(x,y)=>{const u=x/n*Math.PI*2,v=y/n*Math.PI*2;return Math.sin(u*3+Math.sin(v*2)*1.2)*0.5+Math.sin(v*4+u)*0.35+Math.sin((u+v)*5)*0.2+Math.sin(u*7-v*3)*0.12;};
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){const dx=(h(x+1,y)-h(x-1,y))*5,dy=(h(x,y+1)-h(x,y-1))*5,l=Math.hypot(dx,dy,1),i=(y*n+x)*4;img.data[i]=(-dx/l*0.5+0.5)*255;img.data[i+1]=(-dy/l*0.5+0.5)*255;img.data[i+2]=(1/l*0.5+0.5)*255;img.data[i+3]=255;}
    g.putImageData(img,0,0);const t=new T.CanvasTexture(cv);t.wrapS=t.wrapT=T.RepeatWrapping;return t;})();
  const wm=new T.MeshStandardMaterial({color:OW.lin(0x1f2a24),roughness:0.08,metalness:0.0,normalMap:ripple,normalScale:new T.Vector2(0.55,0.55),envMapIntensity:1.15});
  OW.ldnWet={value:0};
  wm.onBeforeCompile=sh=>{sh.uniforms.uT=OW.uTime;sh.uniforms.uHor=OW.skyParts?OW.skyParts.sm.uniforms.hor:{value:new T.Color(0.6,0.7,0.8)};sh.uniforms.uZen=OW.skyParts?OW.skyParts.sm.uniforms.top:{value:new T.Color(0.3,0.5,0.8)};sh.uniforms.uNight=OW.ldnNightU;
    sh.vertexShader='varying vec3 vWp;\n'+sh.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvWp=(modelMatrix*vec4(transformed,1.0)).xyz;');
    sh.fragmentShader='uniform float uT,uNight;\nuniform vec3 uHor,uZen;\nvarying vec3 vWp;\n'+sh.fragmentShader
      .replace('#include <normal_fragment_maps>','{vec3 n1=texture2D(normalMap,vWp.xz*0.035+vec2(uT*0.010,uT*0.006)).xyz*2.0-1.0,n2=texture2D(normalMap,vWp.xz*0.09-vec2(uT*0.008,-uT*0.013)).xyz*2.0-1.0;\n'+
        'vec3 nw=normalize(vec3((n1.xy+n2.xy)*normalScale,1.0));normal=normalize((viewMatrix*vec4(nw.x,nw.z,-nw.y,0.0)).xyz);}')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n{vec3 V=normalize(vViewPosition);float fr=pow(1.0-max(dot(normal,V),0.0),4.0);vec3 sky=mix(uHor,uZen,0.25);\n'+
        'totalEmissiveRadiance+=sky*fr*0.22*(1.0-0.75*uNight);\n'+
        // night: the city's lights smear across the water as warm vertical streaks
        'float st=fract(sin(dot(floor(vWp.xz*vec2(0.18,0.9)),vec2(12.9898,78.233)))*43758.5453);totalEmissiveRadiance+=vec3(1.0,0.72,0.42)*uNight*fr*0.35*step(0.86,st)*(0.6+0.4*sin(uT*1.7+vWp.x));}');};
  wm.customProgramCacheKey=()=>'ldnWater';
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setIndex(I);g.computeVertexNormals();g.computeBoundingSphere();
  const m=new T.Mesh(g,wm);m.receiveShadow=true;m.name='water';OW.scene.add(m);
  // walls: granite blocks
  const st=TX.stone.clone();st.needsUpdate=true;st.repeat.set(1/2.4,1/2.4);
  const wg=new T.BufferGeometry();wg.setAttribute('position',new T.Float32BufferAttribute(WP,3));wg.setAttribute('normal',new T.Float32BufferAttribute(WN,3));wg.setAttribute('uv',new T.Float32BufferAttribute(WU,2));wg.setIndex(I2);wg.computeBoundingSphere();
  const wmesh=new T.Mesh(wg,new T.MeshStandardMaterial({map:st,color:0xb4afa6,roughness:0.9}));wmesh.castShadow=true;wmesh.receiveShadow=true;wmesh.name='riverWalls';OW.scene.add(wmesh);
  return {water:m,walls:wmesh,mat:wm};};
// ---- far ground: the whole city at 32 m, coloured by the baked cover raster (parks green), under the detail tiles
OW.ldnFarGround=function(){const L=OW.L,HM=L.W.heights,step=2,nx=Math.floor((HM.nx-1)/step)+1,nz=Math.floor((HM.nz-1)/step)+1,P=new Float32Array(nx*nz*3),C=new Float32Array(nx*nz*3),I=[];
  const CV=L.cover16,cg=OW.lin(0x55703a),cu=OW.lin(0x6e6a62),cr=OW.lin(0x667055),cw=OW.lin(0x3a4a2a),cp=OW.lin(0x4f7a38);
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const x=HM.x0+i*step*HM.cell,z=HM.z0+j*step*HM.cell,k=j*nx+i;let y=L.H[(j*step)*HM.nx+i*step]-0.6;
    if(L.isWater(x,z)||L.isWater(x+12,z)||L.isWater(x-12,z)||L.isWater(x,z+12)||L.isWater(x,z-12))y=Math.min(y,-3);
    P[k*3]=x;P[k*3+1]=y;P[k*3+2]=z;const c=CV?CV[(j*step)*HM.nx+i*step]:0,cc=c===103?cg:c===102?cw:c===112?cp:c===114?cr:cu,n=0.92+0.08*Math.sin(x*0.011+Math.sin(z*0.017)*2.0);C[k*3]=cc.r*n;C[k*3+1]=cc.g*n;C[k*3+2]=cc.b*n;}
  for(let j=0;j<nz-1;j++)for(let i=0;i<nx-1;i++){const a=j*nx+i,b=a+1,d=a+nx,e=d+1;I.push(a,d,b,b,d,e);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('color',new T.BufferAttribute(C,3));g.setIndex(I);g.computeVertexNormals();g.computeBoundingSphere();
  const m=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:1}));m.receiveShadow=true;m.name='farGround';OW.scene.add(m);return m;};
