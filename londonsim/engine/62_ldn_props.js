// ===================== London street furniture: one instanced set per kind for the whole streamed area =====================
// Built from primitives at real size, vertex-coloured, with an emissive channel (aE: kind, strength) so lamps glow at
// night, signals cycle red / amber / green, Belisha beacons blink and shelter panels light up. Tiles add and remove
// their placements (matrices); a kind's set is rewritten only when its tiles change. One draw call per kind (plus one
// shadow pass for the tall ones). OW.ldnProps.add(tileKey, data, tx, tz, zone) / remove(tileKey).
OW.ldnProps=(()=>{const kinds={},tiles=new Map();let built=false;
  const G=()=>({P:[],N:[],C:[],E:[]});
  const push=(g,p,n,c,e)=>{g.P.push(p[0],p[1],p[2]);g.N.push(n[0],n[1],n[2]);g.C.push(c[0],c[1],c[2]);g.E.push(e[0],e[1]);};
  const lin=h=>{const c=OW.lin(h);return [c.r,c.g,c.b];};
  const box=(g,x,y,z,sx,sy,sz,c,e)=>{e=e||[0,0];const hx=sx/2,hz=sz/2,v=[[x-hx,y,z-hz],[x+hx,y,z-hz],[x+hx,y,z+hz],[x-hx,y,z+hz],[x-hx,y+sy,z-hz],[x+hx,y+sy,z-hz],[x+hx,y+sy,z+hz],[x-hx,y+sy,z+hz]];
    const F=[[0,1,5,4,[0,0,-1]],[1,2,6,5,[1,0,0]],[2,3,7,6,[0,0,1]],[3,0,4,7,[-1,0,0]],[4,5,6,7,[0,1,0]],[3,2,1,0,[0,-1,0]]];
    for(const [a,b,cc,d,n] of F){for(const i of [a,b,cc,a,cc,d])push(g,v[i],n,c,e);}};
  const cyl=(g,x,y,z,r0,r1,h,seg,c,e)=>{e=e||[0,0];for(let s=0;s<seg;s++){const a0=s/seg*Math.PI*2,a1=(s+1)/seg*Math.PI*2,p=(a,r,yy)=>[x+Math.cos(a)*r,yy,z+Math.sin(a)*r],nm=a=>[Math.cos(a),(r0-r1)/h,Math.sin(a)];
      const A=p(a0,r0,y),B=p(a1,r0,y),C=p(a1,r1,y+h),D=p(a0,r1,y+h);for(const [q,n] of [[A,nm(a0)],[C,nm(a1)],[B,nm(a1)],[A,nm(a0)],[D,nm(a0)],[C,nm(a1)]])push(g,q,n,c,e);
      push(g,[x,y+h,z],[0,1,0],c,e);push(g,D,[0,1,0],c,e);push(g,C,[0,1,0],c,e);}};
  // ---- the kinds (metres; y up; front faces -z for things that face the road)
  const DEF={
    lampH(){const g=G(),k=lin(0x16201b),gl=lin(0xfff2d8);cyl(g,0,0,0,0.2,0.16,0.55,10,k);cyl(g,0,0.55,0,0.1,0.065,3.4,10,k);box(g,0,3.25,0,0.5,0.05,0.05,k);
      cyl(g,0,3.95,0,0.12,0.18,0.12,8,k);box(g,0,4.05,0,0.4,0.55,0.4,gl,[1,1.6]);for(const [dx,dz] of [[-0.2,-0.2],[0.2,-0.2],[0.2,0.2],[-0.2,0.2]])box(g,dx,4.05,dz,0.04,0.55,0.04,k);
      cyl(g,0,4.6,0,0.3,0.04,0.3,8,k);cyl(g,0,4.9,0,0.03,0.0,0.18,6,k);return g;},
    lampM(){const g=G(),k=lin(0x585c60),gl=lin(0xf4f6ff);cyl(g,0,0,0,0.11,0.07,8.0,8,k);box(g,0,7.9,-0.6,0.08,0.08,1.3,k);box(g,0,7.85,-1.25,0.32,0.1,0.62,k);box(g,0,7.83,-1.25,0.26,0.03,0.5,gl,[1,2.2]);return g;},
    sig(){const g=G(),k=lin(0x1a1a1a),gr=lin(0x2b2b2b),w=lin(0xe8e8e8);cyl(g,0,0,0,0.07,0.06,3.3,8,gr);box(g,0,2.2,0.12,0.56,1.2,0.03,w);box(g,0,2.24,0.1,0.48,1.12,0.03,k);
      box(g,0,2.28,0.0,0.3,1.0,0.2,k);[[2.98,2],[2.66,3],[2.34,4]].forEach(([y,e])=>{box(g,0,y-0.12,-0.1,0.21,0.21,0.04,[0.06,0.06,0.06],[e,1]);box(g,0,y+0.12,-0.16,0.26,0.03,0.12,k);});
      box(g,0,1.05,-0.06,0.14,0.22,0.1,lin(0x3a3a3a));return g;},
    beacon(){const g=G(),w=lin(0xf0f0f0),k=lin(0x101010),am=lin(0xffb030);for(let i=0;i<9;i++)cyl(g,0,i*0.3,0,0.06,0.06,0.3,8,i%2?w:k);cyl(g,0,2.7,0,0.2,0.2,0.36,12,am,[6,1.5]);return g;},
    bus(){const g=G(),k=lin(0x1c1c1c),r=lin(0xc8102e),w=lin(0xf2f2f2);cyl(g,0,0,0,0.05,0.05,2.9,8,k);box(g,0,2.35,-0.03,0.62,0.62,0.04,w);cyl(g,0,2.66,-0.06,0.28,0.28,0.01,16,r);box(g,0,2.6,-0.07,0.7,0.12,0.03,lin(0x10216a));
      box(g,0,1.4,-0.05,0.38,0.55,0.04,lin(0xd8d8d8),[5,0.6]);return g;},
    shelter(){const g=G(),f=lin(0x2a2c2e),gl=lin(0x3a4650),w=lin(0xdedede);[[-1.6,-0.6],[1.6,-0.6],[-1.6,0.6],[1.6,0.6]].forEach(([x,z])=>box(g,x,0,z,0.06,2.45,0.06,f));
      box(g,0,2.45,0,3.5,0.1,1.45,w);box(g,0,0.15,0.62,3.2,2.1,0.02,gl);box(g,-1.6,0.15,0,0.02,2.1,1.1,gl);box(g,1.62,0.2,0,0.06,1.8,1.15,lin(0x202020));box(g,1.66,0.35,0,0.02,1.5,1.0,lin(0xf0f0f0),[5,1.6]);
      box(g,0,0.45,0.42,2.0,0.05,0.32,lin(0x8a8a8a));return g;},
    phone(){const g=G(),r=lin(0xb0141c),dk=lin(0x18191b),w=lin(0xf4f4f0);box(g,0,0,0,1.0,0.12,1.0,r);box(g,0,0.12,0,0.9,2.18,0.9,r);
      for(const [nx,nz] of [[0,-1],[0,1],[-1,0],[1,0]]){for(let r2=0;r2<6;r2++)for(let c=0;c<3;c++){const yy=0.75+r2*0.21,o=(c-1)*0.2;box(g,nx?nx*0.455:o,yy,nz?nz*0.455:o,nx?0.01:0.17,0.18,nz?0.01:0.17,dk);}
        box(g,nx*0.46,2.08,nz*0.46,nx?0.01:0.66,0.16,nz?0.01:0.66,w,[5,1.3]);}
      box(g,0,2.3,0,0.98,0.1,0.98,r);box(g,0,2.4,0,0.86,0.12,0.86,r);cyl(g,0,2.52,0,0.4,0.2,0.12,12,r);return g;},
    post(){const g=G(),r=lin(0xb3121b),k=lin(0x151515);cyl(g,0,0,0,0.29,0.29,0.12,14,k);cyl(g,0,0.12,0,0.27,0.27,1.28,14,r);cyl(g,0,1.4,0,0.32,0.3,0.08,14,r);cyl(g,0,1.48,0,0.3,0.06,0.18,14,r);box(g,0,1.08,-0.27,0.28,0.05,0.04,k);return g;},
    bollard(){const g=G(),k=lin(0x141515),gd=lin(0xa88a3a);cyl(g,0,0,0,0.11,0.09,0.82,10,k);cyl(g,0,0.82,0,0.1,0.04,0.14,10,k);cyl(g,0,0.6,0,0.1,0.1,0.04,10,gd);return g;},
    bench(){const g=G(),wd=lin(0x7a5236),k=lin(0x1d1f1e);for(let i=0;i<4;i++)box(g,0,0.42,-0.2+i*0.1,1.8,0.04,0.08,wd);for(let i=0;i<3;i++)box(g,0,0.55+i*0.12,0.24,1.8,0.08,0.03,wd);[-0.8,0.8].forEach(x=>{box(g,x,0,-0.2,0.05,0.44,0.05,k);box(g,x,0,0.2,0.05,0.9,0.05,k);});return g;},
    bin(){const g=G(),k=lin(0x1b2a20),gd=lin(0x8a7a3a);cyl(g,0,0,0,0.24,0.27,0.95,12,k);cyl(g,0,0.95,0,0.28,0.2,0.1,12,k);cyl(g,0,0.8,0,0.275,0.275,0.03,12,gd);return g;},
    bikes(){const g=G(),gr=lin(0x7a7e82),r=lin(0xd7193a);box(g,-4.5,0,-0.2,0.6,1.7,0.4,gr);box(g,-4.45,1.2,-0.41,0.4,0.3,0.02,lin(0xe8e8e8),[5,0.8]);
      for(let i=0;i<8;i++){const x=-3.5+i*1.0;box(g,x,0,0,0.12,0.85,0.18,gr);if(i%3!==1){box(g,x,0.35,0.25,0.06,0.5,1.2,r);cyl(g,x,0.0,-0.25,0.33,0.33,0.04,12,lin(0x111111));cyl(g,x,0.0,0.8,0.33,0.33,0.04,12,lin(0x111111));}}return g;},
    tube(){const g=G(),k=lin(0x222222),r=lin(0xdc241f),b=lin(0x0019a8),w=lin(0xf4f4f4);cyl(g,0,0,0,0.06,0.06,3.0,8,k);cyl(g,0,2.6,-0.02,0.42,0.42,0.03,20,r,[5,0.8]);cyl(g,0,2.6,-0.05,0.3,0.3,0.03,20,w,[5,1.0]);box(g,0,2.51,-0.08,1.0,0.18,0.04,b,[5,0.8]);return g;},
    statue(){const g=G(),s=lin(0xbdb6a8),br=lin(0x3c4a3e);box(g,0,0,0,2.4,0.4,2.4,s);box(g,0,0.4,0,1.8,2.2,1.8,s);box(g,0,2.6,0,2.0,0.25,2.0,s);cyl(g,0,2.85,0,0.32,0.25,1.4,10,br);box(g,0,3.6,0,0.45,0.75,0.35,br);cyl(g,0,4.35,0,0.13,0.12,0.26,8,br);return g;},
    fountain(){const g=G(),s=lin(0xc8c2b4),wt=lin(0x3f5a60);cyl(g,0,0,0,3.2,3.2,0.6,24,s);cyl(g,0,0.45,0,2.9,2.9,0.1,24,wt);cyl(g,0,0.6,0,0.5,0.35,1.6,12,s);cyl(g,0,2.2,0,1.2,0.3,0.25,16,s);return g;}};
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:0.55,metalness:0.15});
  mat.onBeforeCompile=sh=>{sh.uniforms.uNight=OW.ldnNightU;sh.uniforms.uT=OW.uTime;
    sh.vertexShader='attribute vec2 aE;\nvarying vec2 vE;\nvarying float vSeed;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvE=aE;\n#ifdef USE_INSTANCING\n{float sy=length(instanceMatrix[1].xyz);vSeed=sy>1.0002?(sy-1.0005)*1000.0:fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);}\n#else\nvSeed=0.0;\n#endif\n');
    sh.fragmentShader='uniform float uNight,uT;\nvarying vec2 vE;\nvarying float vSeed;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
{float k=floor(vE.x+0.5),s=vE.y;vec3 em=vec3(0.0);float ph=fract(uT/40.0+vSeed);
if(k==1.0)em=vec3(1.0,0.84,0.62)*(0.03+uNight)*s*1.3;
else if(k==2.0)em=vec3(1.0,0.06,0.03)*s*2.4*(ph<0.47?1.0:0.04);
else if(k==3.0)em=vec3(1.0,0.5,0.0)*s*2.4*((ph>0.47&&ph<0.52)||ph>0.95?1.0:0.04);
else if(k==4.0)em=vec3(0.1,1.0,0.5)*s*2.4*(ph>0.52&&ph<0.95?1.0:0.04);
else if(k==5.0)em=vec3(0.92,0.95,1.0)*s*(0.15+uNight);
else if(k==6.0)em=vec3(1.0,0.6,0.05)*s*2.0*step(0.5,fract(uT*0.75+vSeed));
totalEmissiveRadiance+=em;}`);};
  mat.customProgramCacheKey=()=>'ldnProps';
  // pools of lamplight on the pavement and road: additive discs, one instanced set
  const poolGeo=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),poolMat=new T.ShaderMaterial({uniforms:{uN:OW.ldnNightU,uWet:OW.ldnWetU},transparent:true,depthWrite:false,blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6,
    vertexShader:'varying vec2 vU;void main(){vU=uv-0.5;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);}',
    fragmentShader:'uniform float uN,uWet;varying vec2 vU;void main(){float d=length(vU)*2.0;float a=pow(max(0.0,1.0-d),2.2);gl_FragColor=vec4(vec3(1.0,0.78,0.5)*a*uN*(0.32+0.25*uWet),1.0);}'});
  const pools=new T.InstancedMesh(poolGeo,poolMat,12000);pools.count=0;pools.frustumCulled=false;pools.renderOrder=2;pools.name='lampPools';let poolsIn=false;
  const CAP={lampH:9000,lampM:9000,sig:6000,beacon:2000,bus:2500,shelter:1200,phone:800,post:1200,bollard:6000,bench:4000,bin:2500,bikes:500,tube:300,statue:1500,fountain:200};
  const build=()=>{built=true;for(const k in DEF){const d=DEF[k](),geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(d.P,3));geo.setAttribute('normal',new T.Float32BufferAttribute(d.N,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(d.C,3));geo.setAttribute('aE',new T.Float32BufferAttribute(d.E,2));geo.computeBoundingSphere();
      const im=new T.InstancedMesh(geo,mat,CAP[k]);im.count=0;im.visible=false;im.castShadow=!['bollard','bin','post','bench'].includes(k);im.receiveShadow=true;im.frustumCulled=false;im.name='props_'+k;
      if(im.castShadow){im.layers.enable(2);}OW.scene.add(im);kinds[k]={im,dirty:false};}};
  const M=new T.Matrix4(),Q=new T.Quaternion(),Y=new T.Vector3(0,1,0),Pv=new T.Vector3(),S1=new T.Vector3(1,1,1);
  const S2=new T.Vector3();const mtx=(x,y,z,yaw,sy)=>{Pv.set(x,y,z);Q.setFromAxisAngle(Y,yaw);S2.set(1,sy||1,1);return M.compose(Pv,Q,S2).toArray();};
  const add=(key,D,tx,tz,zone)=>{if(!built)build();const L=OW.L,out={};const put=(k,x,z,yaw,dy,sy)=>{(out[k]=out[k]||[]).push(...mtx(x,L.heightAt(x,z)+0.16+(dy||0),z,yaw||0,sy));};
    const heritage=zone<=4;
    (D.lp||[]).forEach(([x,z,a,cls])=>put(heritage&&cls<5?'lampH':'lampM',tx+x/10,tz+z/10,Math.atan2(-Math.cos(a),-Math.sin(a))));
    (D.lamp||[]).forEach(([x,z])=>put(heritage?'lampH':'lampM',tx+x/10,tz+z/10,0));
    // signals: a pole on the nearside (left) kerb for each approach, facing the traffic; crossings get them too
    const sigs=(D.sig||[]).map(s=>[s[0],s[1],s[2],s[3],s[4]]).concat((D.cross||[]).filter(c=>c[4]===2).map(c=>[c[0],c[1],c[2],c[3],0]));
    sigs.forEach(([x,z,a,w,ow])=>{const X=tx+x/10,Z=tz+z/10,dx=Math.cos(a),dz=Math.sin(a),lx=dz,lz=-dx,o=w/2+0.6;
      const sd=1+0.0005+OW.ldnSigSeed(X,Z)*0.001;put('sig',X+lx*o-dx*1.0,Z+lz*o-dz*1.0,Math.atan2(dx,dz),0,sd);if(!ow)put('sig',X-lx*o+dx*1.0,Z-lz*o+dz*1.0,Math.atan2(-dx,-dz),0,sd);});
    (D.cross||[]).filter(c=>c[4]===1).forEach(([x,z,a,w])=>{const X=tx+x/10,Z=tz+z/10,dx=Math.cos(a),dz=Math.sin(a),lx=dz,lz=-dx,o=w/2+0.55;put('beacon',X+lx*o,Z+lz*o,0);put('beacon',X-lx*o,Z-lz*o,0);});
    (D.bus||[]).forEach(([x,z,a,sh])=>{const X=tx+x/10,Z=tz+z/10;put('bus',X,Z,-a);if(sh){const dx=Math.cos(a),dz=Math.sin(a);put('shelter',X-dz*1.6+dx*3,Z+dx*1.6+dz*3,-a+Math.PI);}});
    [['phone','phone'],['post','post'],['bollard','bollard'],['bench','bench'],['bin','bin'],['bikes','bikes'],['tube','tube'],['fountain','fountain']].forEach(([s,k])=>(D[s]||[]).forEach(r=>put(k,tx+r[0]/10,tz+r[1]/10,((r[0]*7+r[1]*13)%628)/100,k==='fountain'?-0.1:0)));
    (D.statue||[]).forEach(r=>put('statue',tx+r[0]/10,tz+r[1]/10,((r[0]*3+r[1]*5)%628)/100,-0.1));
    tiles.set(key,out);for(const k in out)if(kinds[k])kinds[k].dirty=true;};
  const remove=key=>{const t=tiles.get(key);if(!t)return;tiles.delete(key);for(const k in t)if(kinds[k])kinds[k].dirty=true;};
  const flush=()=>{if(!poolsIn){OW.scene.add(pools);poolsIn=true;}let pd=false;for(const k in kinds)if(kinds[k].dirty&&(k==='lampH'||k==='lampM'))pd=true;
    if(pd){const A=pools.instanceMatrix.array,m=new T.Matrix4(),o=new T.Matrix4();let n=0;for(const t of tiles.values()){for(const k of ['lampH','lampM']){const a=t[k];if(!a)continue;for(let i=0;i<a.length&&n<12000;i+=16){m.fromArray(a,i);const r=k==='lampH'?11:15;o.makeTranslation(0,0.03,k==='lampH'?0:-1.25);m.multiply(o);m.scale(new T.Vector3(r,1,r));m.toArray(A,n*16);n++;}}}pools.count=n;pools.instanceMatrix.needsUpdate=true;}
    for(const k in kinds){const K=kinds[k];if(!K.dirty)continue;K.dirty=false;const A=K.im.instanceMatrix.array;let n=0;
      for(const t of tiles.values()){const a=t[k];if(!a)continue;const c=Math.min(a.length/16,CAP[k]-n);if(c<=0)break;A.set(c*16===a.length?a:a.slice(0,c*16),n*16);n+=c;}
      K.im.count=n;K.im.visible=n>0;K.im.instanceMatrix.needsUpdate=true;if(n){K.im.frustumCulled=true;fitInstBounds(K.im);}}};
  OW.onLate(flush);return {add,remove,flush,kinds};})();
