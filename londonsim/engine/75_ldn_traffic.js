// ===================== London traffic: parked cars, moving cars, black cabs, vans and double-deckers =====================
// Vehicles are extruded from side profiles (bevelled, so silhouettes read), one geometry per type with a material id
// per vertex (paint, glass, tyre, chrome, head and tail lights, trim, livery) and one draw call per type; paint comes
// from the instance colour. Traffic drives on the left along the real road graph (every loaded tile's road ribbons and
// road bridges, joined at shared nodes), keeps its distance, slows for junctions and stops at red signals (the same
// phase the signal heads show). Residential streets get parked cars along their parking bays. OW.ldnTraffic.
OW.ldnTraffic=(()=>{const L=OW.L,TYPES={},segs=new Map(),nodes=new Map(),parked=new Map(),cars=[];let built=false;
  const nkey=(x,z)=>Math.round(x*2)+','+Math.round(z*2);
  // ---- vehicle geometry: a side profile (x along the length, y up), extruded across the width with a bevel
  const VT={
    hatch:{L:4.1,W:1.78,prof:[[0,0.32],[0,0.95],[0.25,1.05],[0.9,1.45],[2.35,1.47],[3.2,1.0],[4.0,0.85],[4.1,0.62],[4.05,0.32]],win:[[0.38,1.04],[0.95,1.38],[2.3,1.4],[3.05,1.0]],wheels:[0.85,3.3],r:0.32,cols:[0xb8bcc0,0x1e2a44,0xf2f2ee,0x6b0f14,0x2a2c30,0x8a9096,0x2f4a6a,0x3c4a3a]},
    saloon:{L:4.75,W:1.84,prof:[[0,0.34],[0,0.98],[0.55,1.05],[1.2,1.42],[2.85,1.44],[3.65,1.0],[4.65,0.85],[4.75,0.6],[4.7,0.34]],win:[[0.78,1.04],[1.28,1.36],[2.8,1.38],[3.5,1.0]],wheels:[1.0,3.85],r:0.33,cols:[0x14161a,0xc8ccd0,0x23314f,0x5a5e64,0xeeeeea,0x4a1218,0x7a7e84,0x1c2c22]},
    suv:{L:4.65,W:1.95,prof:[[0,0.42],[0,1.15],[0.15,1.25],[0.55,1.78],[3.2,1.8],[3.85,1.2],[4.55,1.05],[4.65,0.75],[4.6,0.42]],win:[[0.3,1.25],[0.65,1.68],[3.1,1.7],[3.7,1.2]],wheels:[0.95,3.7],r:0.38,cols:[0x1a1c20,0xdadad6,0x34383e,0x5c6670,0x223a2c,0x8c949a,0x4a3a2c,0x16263e]},
    taxi:{L:4.86,W:1.94,prof:[[0,0.36],[0,1.02],[0.35,1.18],[0.7,1.86],[3.25,1.9],[3.85,1.12],[4.75,0.95],[4.86,0.66],[4.8,0.36]],win:[[0.62,1.18],[0.82,1.78],[3.2,1.8],[3.7,1.12]],wheels:[0.98,3.92],r:0.34,cols:[0x0c0c0d],sign:true},
    van:{L:5.4,W:2.05,prof:[[0,0.4],[0,2.5],[4.1,2.55],[4.55,1.6],[5.3,1.2],[5.4,0.75],[5.35,0.4]],win:[[3.75,1.55],[4.05,2.3],[4.3,2.3],[4.95,1.3]],wheels:[1.1,4.35],r:0.36,cols:[0xf4f4f2,0xf0f0ee,0xe8e8e6,0x9aa0a6]},
    bus:{L:11.2,W:2.52,prof:[[0,0.3],[0,4.25],[0.4,4.38],[10.6,4.38],[11.1,4.1],[11.2,2.2],[11.15,0.3]],win:null,wheels:[2.3,8.9],r:0.5,cols:[0xc8102e],bus:true}};
  const MAT={paint:0,glass:1,tyre:2,chrome:3,head:4,tail:5,trim:6,livery:7,sign:8};
  const make=(name,v)=>{const P=[],N=[],M=[],add=(geo,id)=>{const g=geo.index?geo.toNonIndexed():geo;g.computeVertexNormals();const p=g.attributes.position,n=g.attributes.normal;for(let i=0;i<p.count;i++){P.push(p.getX(i),p.getY(i),p.getZ(i));N.push(n.getX(i),n.getY(i),n.getZ(i));M.push(id);}};
    const ext=(pts,w,bevel,id,z0)=>{const sh=new T.Shape(pts.map(p=>new T.Vector2(p[0],p[1])));const g=new T.ExtrudeGeometry(sh,{depth:w-2*bevel,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel*0.8,bevelSegments:2,curveSegments:2});g.translate(-v.L/2,0,-(w-2*bevel)/2+(z0||0));add(g,id);};
    ext(v.prof,v.W,0.1,MAT.paint);
    if(v.win)ext(v.win,v.W+0.02,0.03,MAT.glass);
    if(v.bus){// two decks of glazing, a black band, a cream skirt line, destination blind
      const bx=(x0,y0,x1,y1,w,id)=>{const g=new T.BoxGeometry(x1-x0,y1-y0,w);g.translate((x0+x1)/2-v.L/2,(y0+y1)/2,0);add(g,id);};
      bx(1.2,1.25,10.4,2.05,v.W+0.03,MAT.glass);bx(0.6,2.65,10.7,3.65,v.W+0.03,MAT.glass);bx(10.75,1.1,11.21,2.05,v.W-0.3,MAT.glass);bx(10.6,2.6,11.15,3.6,v.W-0.35,MAT.glass);
      bx(10.9,3.75,11.17,4.1,v.W*0.7,MAT.head);bx(0.2,0.3,11.0,0.45,v.W+0.04,MAT.trim);}
    const wheel=(x,z)=>{const g=new T.CylinderGeometry(v.r,v.r,0.24,14);g.rotateX(Math.PI/2);g.translate(x-v.L/2,v.r,z);add(g,MAT.tyre);const h=new T.CylinderGeometry(v.r*0.6,v.r*0.6,0.26,10);h.rotateX(Math.PI/2);h.translate(x-v.L/2,v.r,z);add(h,MAT.chrome);};
    v.wheels.forEach(x=>{wheel(x,v.W/2-0.12);wheel(x,-v.W/2+0.12);});
    const box=(x,y,z,sx,sy,sz,id)=>{const g=new T.BoxGeometry(sx,sy,sz);g.translate(x-v.L/2,y,z);add(g,id);};
    const fy=v.prof[v.prof.length-2][1];[-1,1].forEach(s=>{box(v.L-0.04,Math.min(fy,v.bus?0.9:0.78),s*(v.W/2-0.32),0.06,0.12,0.34,MAT.head);box(0.04,v.bus?1.0:0.92,s*(v.W/2-0.22),0.06,0.18,0.3,MAT.tail);});
    box(v.L-0.02,0.5,0,0.06,0.12,v.W*0.55,MAT.trim);box(0.02,0.5,0,0.06,0.12,v.W*0.6,MAT.trim);
    if(v.sign)box(2.0,1.97,0,0.55,0.14,0.18,MAT.sign);
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('aM',new T.Float32BufferAttribute(M,1));
    g.rotateY(Math.PI/2);g.computeBoundingSphere();return g;};   // length now runs along -z (forward)
  const mat=new T.MeshStandardMaterial({color:0xffffff,roughness:0.35,metalness:0.4,envMapIntensity:1.0});
  mat.onBeforeCompile=sh=>{sh.uniforms.uNight=OW.ldnNightU;sh.uniforms.uWet=OW.ldnWetU;
    sh.vertexShader='attribute float aM;\nvarying float vM;\nvarying float vBrk;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvM=aM;\n#ifdef USE_INSTANCING_COLOR\nvBrk=0.0;\n#else\nvBrk=0.0;\n#endif\n');
    sh.fragmentShader='uniform float uNight,uWet;\nvarying float vM;\nvarying float vBrk;\n'+sh.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
float vRo=0.28,vMe=0.05;vec3 vEm=vec3(0.0);{float m=floor(vM+0.5);
if(m==1.0){diffuseColor.rgb=vec3(0.03,0.035,0.04);vRo=0.04;vMe=0.0;}
else if(m==2.0){diffuseColor.rgb=vec3(0.025);vRo=0.85;vMe=0.0;}
else if(m==3.0){diffuseColor.rgb=vec3(0.6);vRo=0.25;vMe=0.9;}
else if(m==4.0){diffuseColor.rgb=vec3(0.85);vRo=0.1;vEm=vec3(1.0,0.95,0.85)*(0.15+2.6*uNight);}
else if(m==5.0){diffuseColor.rgb=vec3(0.45,0.02,0.02);vRo=0.15;vEm=vec3(1.0,0.05,0.03)*(0.12+1.6*uNight);}
else if(m==6.0){diffuseColor.rgb=vec3(0.04);vRo=0.6;vMe=0.0;}
else if(m==8.0){diffuseColor.rgb=vec3(0.9,0.7,0.1);vEm=vec3(1.0,0.75,0.15)*(0.3+1.2*uNight);}
vRo=mix(vRo,vRo*0.5,uWet);}`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=vRo;').replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=vMe;')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vEm;');};
  mat.customProgramCacheKey=()=>'ldnCar';
  const CAP={hatch:1600,saloon:1400,suv:1000,taxi:500,van:500,bus:120};
  const build=()=>{built=true;for(const k in VT){const g=make(k,VT[k]);const im=new T.InstancedMesh(g,mat,CAP[k]);im.instanceColor=new T.InstancedBufferAttribute(new Float32Array(CAP[k]*3).fill(1),3);
      im.count=0;im.castShadow=true;im.receiveShadow=true;im.frustumCulled=false;im.name='cars_'+k;im.layers.enable(2);OW.scene.add(im);TYPES[k]={im,v:VT[k]};}};
  const pickType=r=>r<0.3?'hatch':r<0.55?'saloon':r<0.72?'suv':r<0.86?'taxi':'van';
  // ---- the road graph: polylines (with cumulative length) joined at nodes
  const addSeg=(key,pts,w,cls,ow,yOf)=>{const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));if(cum[cum.length-1]<4)return null;
    const s={pts,cum,len:cum[cum.length-1],w,cls,ow,yOf,tile:key,a:nkey(pts[0][0],pts[0][1]),b:nkey(pts[pts.length-1][0],pts[pts.length-1][1]),sig:[]};
    [s.a,s.b].forEach(k=>{if(!nodes.has(k))nodes.set(k,new Set());nodes.get(k).add(s);});return s;};
  const sigSeed=(x,z)=>{const v=Math.sin(Math.round(x)*12.9898+Math.round(z)*78.233)*43758.5453;return v-Math.floor(v);};
  OW.ldnSigSeed=sigSeed;
  const addTile=t=>{if(!built)build();const D=t.D,tx=t.i*L.T,tz=t.j*L.T,key=t.i+','+t.j,list=[];if(!D)return;
    (D.r||[]).forEach(r=>{const [f,w,cls,ow]=r;if(cls<1&&w<5)return;const pts=[];for(let i=0;i<f.length;i+=2)pts.push([tx+f[i]/10,tz+f[i+1]/10]);const s=addSeg(key,pts,w,cls,ow,null);if(s)list.push(s);});
    (D.br||[]).forEach(b=>{const [f,w,cls,ped,kind,layer,ends,Ltot,s0]=b;if(ped)return;const pts=[];for(let i=0;i<f.length;i+=2)pts.push([tx+f[i]/10,tz+f[i+1]/10]);
      const arch=Math.min(1.6,Ltot*0.012);const s=addSeg(key,pts,w,cls,0,u=>{const t2=Math.max(0,Math.min(1,(s0+u)/(Ltot||1)));return ends[0]+(ends[1]-ends[0])*t2+Math.sin(Math.PI*t2)*arch+0.13;});if(s)list.push(s);});
    // signals onto segments (as distances along them)
    const sg=(D.sig||[]).map(c=>[tx+c[0]/10,tz+c[1]/10]).concat((D.cross||[]).filter(c=>c[4]===2).map(c=>[tx+c[0]/10,tz+c[1]/10]));
    list.forEach(s=>{sg.forEach(([x,z])=>{for(let i=0;i<s.pts.length-1;i++){const [x0,z0]=s.pts[i],[x1,z1]=s.pts[i+1],ex=x1-x0,ez=z1-z0,l2=ex*ex+ez*ez||1,u=Math.max(0,Math.min(1,((x-x0)*ex+(z-z0)*ez)/l2));
      if(Math.hypot(x0+ex*u-x,z0+ez*u-z)<2.5){s.sig.push([s.cum[i]+Math.sqrt(l2)*u,sigSeed(x,z)]);break;}}});});
    segs.set(key,list);
    // parked cars along residential streets, clear of junctions and crossings
    const P=[];const R=OW.rng(t.i*7919+t.j*104729+11);
    (D.r||[]).forEach(r=>{const [f,w,cls,ow]=r;if(cls!==1||w<6.2)return;const pts=[];for(let i=0;i<f.length;i+=2)pts.push([tx+f[i]/10,tz+f[i+1]/10]);
      let acc=0;for(let i=0;i<pts.length-1;i++){const [x0,z0]=pts[i],[x1,z1]=pts[i+1],l=Math.hypot(x1-x0,z1-z0),dx=(x1-x0)/l,dz=(z1-z0)/l;
        for(let s=8+R()*3;s<l-8;s+=5.4+R()*0.8){[-1,1].forEach(sd=>{if(R()>0.72)return;if(ow&&w<7.5&&sd>0)return;const o=w/2-1.05,x=x0+dx*s-dz*o*sd*-1,z=z0+dz*s+dx*o*sd*-1;
          if(L.occupied(x,z,0.6))return;const ty=R()<0.12?'van':pickType(R()*0.86);P.push({x,z,yaw:Math.atan2(-dx,-dz)+(R()<0.5?Math.PI:0),ty,col:R()});});}acc+=l;}});
    parked.set(key,P);dirty=true;};
  const removeTile=t=>{const key=t.i+','+t.j,list=segs.get(key)||[];list.forEach(s=>{[s.a,s.b].forEach(k=>{const n=nodes.get(k);if(n){n.delete(s);if(!n.size)nodes.delete(k);}});s.dead=true;});segs.delete(key);parked.delete(key);dirty=true;};
  let dirty=true;
  // ---- moving vehicles
  const MAXC=OW.QUALITY==='high'?140:OW.QUALITY==='medium'?80:40;
  const posOn=(s,u)=>{let i=1;while(i<s.cum.length-1&&s.cum[i]<u)i++;const a=s.pts[i-1],b=s.pts[i],l=s.cum[i]-s.cum[i-1]||1,t=(u-s.cum[i-1])/l;return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,(b[0]-a[0])/l,(b[1]-a[1])/l];};
  const spawn=()=>{const f=OW.focus;if(!f)return;const all=[];for(const l of segs.values())for(const s of l)if(!s.dead&&s.cls>=1)all.push(s);if(!all.length)return;
    for(let tries=0;tries<12;tries++){const s=all[Math.floor(Math.random()*all.length)],u=Math.random()*s.len,p=posOn(s,u),d=Math.hypot(p[0]-f.x,p[1]-f.z);if(d<70||d>360)continue;
      const dir=s.ow===1?1:s.ow===-1?-1:(Math.random()<0.5?1:-1);const r=Math.random(),ty=s.cls>=3&&r<0.12?'bus':pickType(Math.random());cars.push({s,u,dir,v:0,ty,col:Math.random(),vmax:(ty==='bus'?7.5:s.cls>=3?11.5:8.5)*(0.85+Math.random()*0.3)});return;}};
  const sigRed=(seed)=>{const ph=(OW.t/40+seed)%1;return ph<0.47||ph>0.95;};
  const next=c=>{const s=c.s,end=c.dir>0?s.b:s.a,opts=[...(nodes.get(end)||[])].filter(o=>o!==s&&!o.dead&&!(o.ow===1&&o.b===end&&o.a!==end)&&!(o.ow===-1&&o.a===end));if(!opts.length)return false;
    const o=opts[Math.floor(Math.random()*opts.length)];c.s=o;c.dir=o.a===end?1:-1;c.u=c.dir>0?0:o.len;return true;};
  const tmpM=new T.Matrix4(),Qt=new T.Quaternion(),Y=new T.Vector3(0,1,0),Pv=new T.Vector3(),S1=new T.Vector3(1,1,1),col=new T.Color();
  OW.onUpdate(dt=>{if(!built)return;const f=OW.focus;if(!f)return;while(cars.length<MAXC&&segs.size&&Math.random()<0.5)spawn();
    for(let i=cars.length-1;i>=0;i--){const c=cars[i];if(c.s.dead){cars.splice(i,1);continue;}
      let lim=c.vmax;const ahead=c.dir>0?c.s.len-c.u:c.u;if(ahead<14)lim=Math.min(lim,4+ahead*0.5);
      for(const [su,seed] of c.s.sig){const d=(su-c.u)*c.dir;if(d>2&&d<38&&sigRed(seed))lim=Math.min(lim,Math.max(0,(d-4.5)*0.6));}
      for(const o of cars){if(o===c||o.s!==c.s||o.dir!==c.dir)continue;const d=(o.u-c.u)*c.dir;if(d>0&&d<(c.ty==='bus'||o.ty==='bus'?16:9.5))lim=Math.min(lim,Math.max(0,(d-6)*0.8),o.v);}
      c.v+=Math.max(-6*dt,Math.min(2.4*dt,lim-c.v));c.u+=c.v*dt*c.dir;
      if(c.u>c.s.len||c.u<0){const over=c.u>c.s.len?c.u-c.s.len:-c.u;if(!next(c)){cars.splice(i,1);continue;}c.u+=over*c.dir;}
      const p=posOn(c.s,Math.max(0,Math.min(c.s.len,c.u)));if(Math.hypot(p[0]-f.x,p[1]-f.z)>460){cars.splice(i,1);continue;}c.p=p;}
    // write instances: parked first, then moving
    const cnt={};for(const k in TYPES)cnt[k]=0;
    const put=(ty,x,z,yaw,cr,y)=>{const T2=TYPES[ty];if(!T2||cnt[ty]>=CAP[ty])return;Pv.set(x,y,z);Qt.setFromAxisAngle(Y,yaw);tmpM.compose(Pv,Qt,S1);const n=cnt[ty]++;T2.im.setMatrixAt(n,tmpM);
      const cs=T2.v.cols;col.setHex(cs[Math.floor(cr*cs.length)%cs.length]).convertSRGBToLinear();T2.im.setColorAt(n,col);};
    for(const l of parked.values())for(const q of l){if(Math.abs(q.x-f.x)>420||Math.abs(q.z-f.z)>420)continue;if(q.y==null)q.y=L.heightAt(q.x,q.z)+0.03;put(q.ty,q.x,q.z,q.yaw,q.col,q.y);}
    for(const c of cars){if(!c.p)continue;const [x,z,dx0,dz0]=c.p,dx=dx0*c.dir,dz=dz0*c.dir,o=c.s.ow?(c.s.w>7.5?c.s.w/4:0):c.s.w/4,lx=dz,lz=-dx;
      const X=x+lx*o,Z=z+lz*o,y=c.s.yOf?c.s.yOf(c.u):L.heightAt(X,Z)+0.03;put(c.ty,X,Z,Math.atan2(-dx,-dz),c.col,y);}
    for(const k in TYPES){const im=TYPES[k].im;im.count=cnt[k];im.instanceMatrix.needsUpdate=true;if(im.instanceColor)im.instanceColor.needsUpdate=true;}});
  return {addTile,removeTile,cars,segs};})();
