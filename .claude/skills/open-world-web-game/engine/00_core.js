// ===================== OPEN-WORLD ENGINE: core =====================
// Renderer, quality tiers, scene, camera, the frame loop and colour helpers. Units are metres; y is up, north is -z.
// Every module hangs off the OW object; the game calls OW.init(canvas) first and OW.start() when the world is built.
'use strict';
const T=THREE;
const OW={hooks:[],late:[],t:0,dt:0,frame:0,dbg:/[?&]debug\b/.test(location.search)};
// tier: High on desktops and big modern phones, Medium/Low on smaller or older phones (override: localStorage owQuality)
OW.QUALITY=(()=>{try{const q=localStorage.getItem('owQuality');if(q==='high'||q==='medium'||q==='low')return q;}catch(e){}
  const mobile=/iPhone|iPad|Android/i.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Mac/.test(navigator.platform));
  if(!mobile)return 'high';const px=Math.max(screen.width,screen.height)*(devicePixelRatio||1);return px>=2500?'high':px>=1700?'medium':'low';})();
OW.Q={high:{dpr:2,shadow:2048,lod:1,post:1,msaa:4,cascade:1,treeNear:110,imp:256},
      medium:{dpr:1.6,shadow:2048,lod:0.75,post:1,msaa:4,cascade:0,treeNear:80,imp:256},
      low:{dpr:1.25,shadow:1024,lod:0.5,post:0,msaa:0,cascade:0,treeNear:60,imp:128}}[OW.QUALITY];
// colours are authored as sRGB hex; materials and vertex colours take linear values
OW.lin=hex=>new T.Color(hex).convertSRGBToLinear();
OW.linArr=(hex,k)=>{const c=OW.lin(hex);k=k==null?1:k;return [c.r*k,c.g*k,c.b*k];};
OW.std=(hex,o)=>new T.MeshStandardMaterial(Object.assign({color:OW.lin(hex),roughness:0.85,metalness:0},o||{}));
OW.rng=seed=>{let s=(Math.floor(seed)*7919+13)%2147483647||1;return ()=>((s=(s*16807)%2147483647)/2147483647);};
OW.uTime={value:0};   // shared time uniform (sway, water)
OW.init=function(canvas){
  const R=new T.WebGLRenderer({canvas,antialias:!OW.Q.post,powerPreference:'high-performance'});
  R.setPixelRatio(Math.min(devicePixelRatio||1,OW.Q.dpr));R.setSize(innerWidth,innerHeight);R.outputEncoding=T.sRGBEncoding;
  R.toneMapping=T.ACESFilmicToneMapping;R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;R.info.autoReset=false;
  OW.renderer=R;OW.scene=new T.Scene();OW.scene.fog=new T.FogExp2(0xc8dcee,0.00022);
  OW.camera=new T.PerspectiveCamera(55,innerWidth/innerHeight,0.3,9000);OW.scene.add(OW.camera);
  addEventListener('resize',()=>{OW.camera.aspect=innerWidth/innerHeight;OW.camera.updateProjectionMatrix();R.setSize(innerWidth,innerHeight);if(OW.post)OW.post.resize();});
  return OW;};
OW.onUpdate=fn=>OW.hooks.push(fn);       // fn(dt): game logic, before the camera
OW.onLate=fn=>OW.late.push(fn);          // fn(dt): after the camera (LODs, shadows)
OW.step=function(dt){OW.dt=dt;OW.t+=dt;OW.uTime.value=OW.t;OW.hooks.forEach(f=>f(dt));OW.late.forEach(f=>f(dt));};
OW.draw=function(){OW.renderer.info.reset();if(OW.post&&OW.post.on)OW.post.render();else OW.renderer.render(OW.scene,OW.camera);OW.frame++;};
OW.start=function(){let last=performance.now();
  const tick=now=>{const dt=Math.min(0.05,Math.max(0,(now-last)/1000));last=now;OW.step(dt);OW.draw();requestAnimationFrame(tick);};requestAnimationFrame(tick);};
