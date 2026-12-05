// ===================== batching: static merges, shadow proxies, instancing, model LODs =====================
// The draw-call tools that kept a 1.5M-triangle phone scene under 250 calls:
//  - mergeStatic(root, skip): static meshes sharing a material bake into one mesh; plain colour materials fold into
//    one vertex-coloured mesh per finish, with roughness/metalness per vertex (attribute rm), so a whole town of plain
//    surfaces is a couple of draw calls. Anything animated, toggled or hidden later goes in `skip`.
//  - sceneShadowProxy(root) / buildShadowProxy(root, meshes): casters fold into one shadow-only mesh per face side that
//    only the shadow cameras see (layers 1-2); the originals stop casting. Alpha-cut surfaces keep casting themselves.
//  - fitInstBounds(im): an InstancedMesh's bounds over all its instances, so it can be frustum culled.
//  - instanceModel(model, placements, parent, scale): many copies of a loaded model as one InstancedMesh per material
//    (plain ones folded), LOD0/LOD1 switched per placement by camera distance, one instanced shadow proxy.
//  - capTexture(t, max): redraw a texture smaller (texture memory on lighter tiers).
const kq=a=>!a.normalized?1:a.array instanceof Int16Array?1/32767:a.array instanceof Int8Array?1/127:a.array instanceof Uint16Array?1/65535:a.array instanceof Uint8Array?1/255:1;
function lodLevelOf(o){for(let q=o;q.parent;q=q.parent)if(q.parent.isLOD)return q.parent.levels.findIndex(l=>l.object===q);return -1;}
function capTexture(t,max){const im=t&&t.image;if(!im||!im.width||Math.max(im.width,im.height)<=max)return;const k=max/Math.max(im.width,im.height),cv=document.createElement('canvas');
  cv.width=Math.max(1,Math.round(im.width*k));cv.height=Math.max(1,Math.round(im.height*k));cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);t.image=cv;t.needsUpdate=true;}
const plainMat=m=>m.isMeshStandardMaterial&&!m.isMeshPhysicalMaterial&&!m.map&&!m.bumpMap&&!m.normalMap&&!m.emissiveMap&&!m.alphaMap&&!m.aoMap&&!m.roughnessMap&&!m.metalnessMap&&!m.vertexColors&&m.onBeforeCompile===T.Material.prototype.onBeforeCompile&&m.opacity===1&&(!m.emissive||m.emissive.getHex()===0);
const q05=v=>Math.round(v*20)/20;
const foldSig=m=>['fold',m.emissive&&m.emissive.getHexString(),m.emissiveIntensity,m.side,m.flatShading,m.envMapIntensity,m.fog,m.depthWrite,m.polygonOffset].join('|');
const _foldMats={};
// folded plain materials carry roughness and metalness per vertex (attribute rm), so every plain finish shares one draw call
function rmMat(m){m.onBeforeCompile=sh=>{sh.vertexShader='attribute vec2 rm;\nvarying vec2 vRM;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRM=rm;');
    sh.fragmentShader='varying vec2 vRM;\n'+sh.fragmentShader.replace('#include <roughnessmap_fragment>','float roughnessFactor=roughness*vRM.x;').replace('#include <metalnessmap_fragment>','float metalnessFactor=metalness*vRM.y;');};
  m.customProgramCacheKey=()=>'foldRM';return m;}
// merge static opaque meshes that share a material into one draw call each (keeps world transforms, geometry groups, mirrored parts)
// textures compare by image + sampling (clones of one canvas with the same repeat merge), materials by shader hook too
const _imgIds=new WeakMap();let _imgN=0;const imgId=im=>{if(!im||typeof im!=='object')return 'x';if(!_imgIds.has(im))_imgIds.set(im,++_imgN);return _imgIds.get(im);};
const texSig=t=>t?[imgId(t.image),t.repeat.x,t.repeat.y,t.offset.x,t.offset.y,t.rotation,t.wrapS,t.wrapT,t.encoding,t.flipY,t.magFilter,t.minFilter,t.anisotropy].join(','):'';
const matSig=m=>[m.type,m.customProgramCacheKey(),m.color&&m.color.getHexString(),m.roughness,m.metalness,texSig(m.map),texSig(m.bumpMap),m.bumpScale,texSig(m.normalMap),m.emissive&&m.emissive.getHexString(),m.emissiveIntensity,texSig(m.emissiveMap),m.side,m.flatShading,m.clearcoat,m.envMapIntensity,m.alphaTest,m.fog,m.depthWrite,m.polygonOffset].join('|');
function mergeStatic(root,skip){
  root.updateMatrixWorld(true);const inv=new T.Matrix4().copy(root.matrixWorld).invert();
  const buckets=new Map(),victims=[];
  const skipped=o=>{for(let p=o;p&&p!==root;p=p.parent)if(skip&&skip.has(p))return true;return false;};
  root.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||!o.visible||skipped(o))return;const g=o.geometry;if(!g||g.attributes.color||!g.attributes.normal)return;
    const mats=Array.isArray(o.material)?o.material:[o.material];if(mats.some(m=>m.transparent||m.isShaderMaterial))return;
    const ng=g.index?g.toNonIndexed():g,m4=new T.Matrix4().multiplyMatrices(inv,o.matrixWorld);
    const groups=Array.isArray(o.material)&&ng.groups.length?ng.groups:[{start:0,count:ng.attributes.position.count,materialIndex:0}];
    groups.forEach(gr=>{const mat=mats[gr.materialIndex]||mats[0],fold=plainMat(mat),key=(fold?foldSig(mat):matSig(mat))+(o.castShadow?'s':'')+(o.receiveShadow?'r':'');
      if(!buckets.has(key))buckets.set(key,{mat,fold,cast:o.castShadow,recv:o.receiveShadow,parts:[]});
      let col=null;if(fold)col=mat.color.clone();   // materials hold linear colours
      buckets.get(key).parts.push({g:ng,m4,col,rm:[mat.roughness,mat.metalness],start:gr.start,count:Math.min(gr.count,ng.attributes.position.count-gr.start)});});
    victims.push(o);});
  const v=new T.Vector3(),nm=new T.Matrix3();
  buckets.forEach((b,k)=>{b.key2=k;let n=0;b.parts.forEach(q=>n+=q.count-q.count%3);
    const P=new Float32Array(n*3),N=new Float32Array(n*3),U=new Float32Array(n*2),C=b.fold?new Float32Array(n*3):null,RM=b.fold?new Float32Array(n*2):null;let o=0;
    b.parts.forEach(q=>{nm.getNormalMatrix(q.m4);const flip=q.m4.determinant()<0,pa=q.g.attributes.position,na=q.g.attributes.normal,ua=q.g.attributes.uv;
      for(let t=q.start;t+2<q.start+q.count;t+=3){const ord=flip?[0,2,1]:[0,1,2];for(const k of ord){const i=t+k;
        v.fromBufferAttribute(pa,i).applyMatrix4(q.m4);P[o*3]=v.x;P[o*3+1]=v.y;P[o*3+2]=v.z;
        v.fromBufferAttribute(na,i).applyMatrix3(nm).normalize();N[o*3]=v.x;N[o*3+1]=v.y;N[o*3+2]=v.z;
        if(ua){U[o*2]=ua.getX(i);U[o*2+1]=ua.getY(i);}if(C){C[o*3]=q.col.r;C[o*3+1]=q.col.g;C[o*3+2]=q.col.b;RM[o*2]=q.rm[0];RM[o*2+1]=q.rm[1];}o++;}}});
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('normal',new T.BufferAttribute(N,3));g.setAttribute('uv',new T.BufferAttribute(U,2));
    let bm=b.mat;if(C){g.setAttribute('color',new T.BufferAttribute(C,3));g.setAttribute('rm',new T.BufferAttribute(RM,2));
      bm=_foldMats[b.key2]||(_foldMats[b.key2]=rmMat(new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:1,metalness:1,
        emissive:b.mat.emissive?b.mat.emissive.clone():0,emissiveIntensity:b.mat.emissiveIntensity,side:b.mat.side,flatShading:b.mat.flatShading,envMapIntensity:b.mat.envMapIntensity,
        fog:b.mat.fog,depthWrite:b.mat.depthWrite,polygonOffset:b.mat.polygonOffset,polygonOffsetFactor:b.mat.polygonOffsetFactor,polygonOffsetUnits:b.mat.polygonOffsetUnits})));}
    const me=new T.Mesh(g,bm);me.castShadow=b.cast;me.receiveShadow=b.recv;me.userData.mergedRoot=root;root.add(me);});
  victims.forEach(o=>o.parent&&o.parent.remove(o));
  return victims.length;}
// shadow proxies: shadows need no materials, so a scene's (or a model's) static casters fold into one mesh per face
// side that only the shadow cameras see (layers 1 + 2, never the camera's layer 0); the originals stop casting.
// Alpha-cut and transparent surfaces keep casting themselves (their cut-outs need the texture).
const proxyOk=o=>{const m=o.material;return o.isMesh&&!o.isInstancedMesh&&!o.isSkinnedMesh&&o.castShadow&&!Array.isArray(m)&&!(m.alphaTest>0)&&!m.transparent&&!m.alphaMap&&!o.userData.shadowProxy;};
function buildShadowProxy(root,meshes){root.updateMatrixWorld(true);const inv=new T.Matrix4().copy(root.matrixWorld).invert(),M=new T.Matrix4(),v=new T.Vector3(),sides={},out=[];
  meshes.forEach(o=>{(sides[o.material.side]=sides[o.material.side]||[]).push(o);});
  Object.entries(sides).forEach(([side,list])=>{const P=[];
    list.forEach(o=>{const g=o.geometry,p=g.attributes.position,kp=kq(p),idx=g.index,cnt=idx?idx.count:p.count;M.multiplyMatrices(inv,o.matrixWorld);const flip=M.determinant()<0;
      for(let t=0;t+2<cnt;t+=3)for(const k of (flip?[0,2,1]:[0,1,2])){const i=idx?idx.getX(t+k):t+k;v.set(p.getX(i)*kp,p.getY(i)*kp,p.getZ(i)*kp).applyMatrix4(M);P.push(v.x,v.y,v.z);}
      o.castShadow=false;});
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.computeBoundingSphere();
    const pm=new T.Mesh(g,new T.MeshBasicMaterial({side:+side}));pm.name='shadowProxy';pm.castShadow=true;pm.receiveShadow=false;pm.userData.shadowProxy=true;pm.userData.noFit=true;
    pm.layers.set(1);pm.layers.enable(2);root.add(pm);out.push(pm);});
  return out;}
// a scene root's own static merge (mergeStatic(root)): everything it produced that casts
function sceneShadowProxy(root){return buildShadowProxy(root,root.children.filter(o=>o.userData.mergedRoot===root&&proxyOk(o)));}
const _ib=new T.Box3(),_ibV=new T.Vector3(),_ibM=new T.Matrix4(),_ibS=new T.Vector3();
function fitInstBounds(im){if(!im.isInstancedMesh||!im.count)return;const g=im.geometry;if(!g.boundingSphere)g.computeBoundingSphere();const bs=g.boundingSphere;_ib.makeEmpty();let rMax=0;
  for(let i=0;i<im.count;i++){im.getMatrixAt(i,_ibM);_ibV.copy(bs.center).applyMatrix4(_ibM);_ib.expandByPoint(_ibV);_ibS.setFromMatrixScale(_ibM);rMax=Math.max(rMax,bs.radius*Math.max(_ibS.x,_ibS.y,_ibS.z));}
  const g2=new T.BufferGeometry();g2.index=g.index;for(const k in g.attributes)g2.attributes[k]=g.attributes[k];g2.morphAttributes=g.morphAttributes;g2.groups=g.groups;
  g2.boundingSphere=new T.Sphere();_ib.getBoundingSphere(g2.boundingSphere);g2.boundingSphere.radius=(g2.boundingSphere.radius+rMax)*1.1+1;
  im.geometry=g2;im.frustumCulled=true;im.userData.boundR=g2.boundingSphere.radius;}
const INST_LOD=[];
function instanceModel(m,mats,parent,sc){sc=sc||1;m.updateMatrixWorld(true);const inv=new T.Matrix4().copy(m.matrixWorld).invert(),out=[],M=new T.Matrix4(),S=new T.Matrix4().makeScale(sc,sc,sc);
  const lvOf=lodLevelOf;let hasL1=false;m.traverse(o=>{if(o.isMesh&&lvOf(o)===1)hasL1=true;});
  const inst=(geo,mat,L,lv,cast)=>{const im=new T.InstancedMesh(geo,mat,mats.length);mats.forEach((P,i)=>{M.multiplyMatrices(P,S);if(L)M.multiply(L);im.setMatrixAt(i,M);});
    im.castShadow=cast!==false;im.receiveShadow=true;fitInstBounds(im);if(im.castShadow){im.layers.enable(1);if(im.userData.boundR<60)im.layers.enable(2);}im.userData.lodLv=lv;parent.add(im);out.push(im);return im;};
  m.traverse(o=>{if(!o.userData.shadowProxy)return;const im=inst(o.geometry,o.material,new T.Matrix4().multiplyMatrices(inv,o.matrixWorld),-1,true);im.receiveShadow=false;const r=im.userData.boundR;im.layers.set(1);if(r<60)im.layers.enable(2);im.userData.shadowProxy=true;});
  (hasL1?[-1,0,1]:[-1,0]).forEach(lv=>{
    // untextured, non-glowing materials fold into one vertex-coloured mesh per finish (gloss/matte × metal) to save draw calls
    const B={},v=new T.Vector3(),w=new T.Vector3();
    m.traverse(o=>{if(!o.isMesh||o.userData.shadowProxy||lvOf(o)!==lv)return;
      const L=new T.Matrix4().multiplyMatrices(inv,o.matrixWorld),mt=o.material;
      if(mt.map||mt.userData.glow||mt.transparent||Array.isArray(mt)){inst(o.geometry,mt,L,lv,o.castShadow);return;}
      const k=(mt.roughness<0.5?'g':'m')+(mt.metalness>0.3?'M':'')+(o.castShadow?'c':''),b=B[k]||(B[k]={P:[],N:[],C:[],r:0,mt:0,n:0,cast:o.castShadow});
      const g=o.geometry,p=g.attributes.position,n=g.attributes.normal,kp=kq(p),kn=kq(n),idx=g.index,cnt=idx?idx.count:p.count,nm=new T.Matrix3().getNormalMatrix(L),c=mt.color;
      for(let q=0;q<cnt;q++){const i=idx?idx.getX(q):q;v.set(p.getX(i)*kp,p.getY(i)*kp,p.getZ(i)*kp).applyMatrix4(L);w.set(n.getX(i)*kn,n.getY(i)*kn,n.getZ(i)*kn).applyMatrix3(nm).normalize();
        b.P.push(v.x,v.y,v.z);b.N.push(w.x,w.y,w.z);b.C.push(c.r,c.g,c.b);}
      b.r+=mt.roughness*cnt;b.mt+=mt.metalness*cnt;b.n+=cnt;});
    Object.values(B).forEach(b=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.P,3));g.setAttribute('normal',new T.Float32BufferAttribute(b.N,3));
      g.setAttribute('color',new T.Float32BufferAttribute(b.C,3));g.computeBoundingSphere();inst(g,new T.MeshStandardMaterial({vertexColors:true,roughness:b.r/b.n,metalness:b.mt/b.n}),null,lv,b.cast);});});
  if(hasL1){parent.updateMatrixWorld(true);const ctr=mats.map(P=>new T.Vector3().setFromMatrixPosition(P).applyMatrix4(parent.matrixWorld)),ws=new T.Vector3();parent.matrixWorld.decompose(new T.Vector3(),new T.Quaternion(),ws);
    const ms=new T.Vector3().setFromMatrixScale(m.matrixWorld).x,R=new T.Box3().setFromObject(m).getBoundingSphere(new T.Sphere()).radius/ms*sc*ws.x,lv=[0,1].map(l=>out.filter(im=>im.userData.lodLv===l));
    lv.flat().forEach(im=>{im.userData.all=im.instanceMatrix.array.slice();im.instanceMatrix.setUsage(T.DynamicDrawUsage);});
    INST_LOD.push({parent,ctr,lv,D:Math.max(28,R*1.6),near:new Uint8Array(mats.length),last:null});updateInstLod(true);}
  return out;}
// per placement: LOD0 within D (scaled by the quality tier), LOD1 beyond; rewritten only when the camera has moved
const _ilP=new T.Vector3();
function updateInstLod(force){if(!INST_LOD.length)return;OW.camera.getWorldPosition(_ilP);
  INST_LOD.forEach(S=>{let vis=true;for(let q=S.parent;q;q=q.parent)if(!q.visible){vis=false;break;}if(!vis&&!force)return;
    if(!force&&S.last&&S.last.distanceToSquared(_ilP)<1)return;(S.last=S.last||new T.Vector3()).copy(_ilP);
    const D=S.D*OW.Q.lod;let ch=force;S.ctr.forEach((c,i)=>{const d=c.distanceTo(_ilP),n=S.near[i]?d<D*1.1:d<D;if(n!==!!S.near[i]){S.near[i]=n?1:0;ch=true;}});if(!ch)return;
    S.lv.forEach((ims,l)=>ims.forEach(im=>{const A=im.instanceMatrix.array,all=im.userData.all;let k=0;
      for(let i=0;i<S.near.length;i++)if(S.near[i]===(l===0?1:0)){A.set(all.subarray(i*16,i*16+16),k*16);k++;}
      im.count=k;im.visible=k>0;im.instanceMatrix.needsUpdate=true;}));});}
OW.onLate(()=>updateInstLod());
