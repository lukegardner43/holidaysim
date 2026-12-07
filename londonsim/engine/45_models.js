// ===================== models: glTF (meshopt-compressed) loading and preparation =====================
// OW.loadModel(path) loads assets/<path> (made by scripts/assets: Forma -> Blender packager -> meshopt) and prepares it:
// collision meshes dropped, X_LOD0/X_LOD1… chains turned into THREE.LOD (switching sooner on lighter tiers), shadows on,
// casters on the shadow layers and one shadow-only proxy for its static meshes. Resolves to a Group in metres.
// Models are cached by path: clone() for one-off copies, instanceModel() for many. Pages served from file:// can't
// load them (use the test server or GitHub Pages), so keep a hand-built fallback where a model matters.
OW.ASSETS='assets/';
const _owModels={},_owLoad={n:0,done:0};let _owGltf=null;
OW.loading=()=>({n:_owLoad.n,done:_owLoad.done});
OW.loadGLTF=function(path){if(_owModels[path])return _owModels[path];
  if(!_owGltf&&T.GLTFLoader){_owGltf=new T.GLTFLoader();if(window.MeshoptDecoder)_owGltf.setMeshoptDecoder(window.MeshoptDecoder);}
  _owModels[path]=(!_owGltf||location.protocol==='file:')?Promise.reject(new Error('models load over http(s) only')):
    new Promise((res,rej)=>{_owLoad.n++;_owGltf.load(OW.ASSETS+path,g=>{_owLoad.done++;res(g);},undefined,e=>{_owLoad.done++;rej(e);});});
  return _owModels[path];};
OW.prepModel=function(root){
  const drop=[];root.traverse(o=>{if(o.isMesh&&/_Collision_/i.test(o.name))drop.push(o);});drop.forEach(o=>o.parent.remove(o));
  const sets={};root.traverse(o=>{const m=/^(.*)_LOD(\d+)$/.exec(o.name);if(m&&o.parent)(sets[m[1]]=sets[m[1]]||[]).push({o,i:+m[2]});});
  Object.values(sets).forEach(set=>{if(set.length<2)return;set.sort((a,b)=>a.i-b.i);const par=set[0].o.parent,lod=new T.LOD();
    set.forEach(({o,i})=>{par.remove(o);lod.addLevel(o,i===0?0:(i===1?22:60)*OW.Q.lod);});par.add(lod);});
  root.traverse(o=>{if(!o.isMesh)return;o.castShadow=o.receiveShadow=true;const m=o.material;if(m&&m.emissive&&(m.emissive.r+m.emissive.g+m.emissive.b)>0.01)m.userData.glow=true;});
  OW.casters(root);
  {const ms=[];root.traverse(o=>{if(!o.isMesh||!o.castShadow)return;const lv=lodLevelOf(o);let top=0;if(lv>=0){for(let q=o;q.parent;q=q.parent)if(q.parent.isLOD){top=q.parent.levels.length-1;break;}}
     const use=lv<0||lv===Math.min(1,top);if(use&&proxyOk(o))ms.push(o);else if(lv>=0&&proxyOk(o))o.castShadow=false;});
   if(ms.length>1)buildShadowProxy(root,ms);}
  const g=new T.Group();g.add(root);g.userData.model=true;return g;};
OW.loadModel=path=>OW.loadGLTF(path).then(gl=>OW.prepModel(gl.scene));
