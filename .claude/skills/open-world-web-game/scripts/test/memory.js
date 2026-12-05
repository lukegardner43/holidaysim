// First download (bytes fetched until the world is ready) and an estimate of texture memory.
//   node memory.js path/to/index.html [high|medium|low]        Budgets: download ≤20 MB; textures ≤300 MB High, ≤150 MB Low.
const {launch,url,PHONE}=require('./_pw');
(async()=>{const tier=process.argv[3]||'high',b=await launch();const c=await b.newContext(PHONE);await c.addInitScript(t=>{try{localStorage.setItem('owQuality',t);}catch(e){}},tier);
  const p=await c.newPage();p.setDefaultTimeout(180000);let bytes=0;const by={};p.on('response',async r=>{try{const n=(await r.body()).length;bytes+=n;by[r.url().replace(/^.*?\/\/[^/]+\//,'').replace(/\?.*/,'')]=n;}catch(e){}});
  await p.goto(await url(process.argv[2]));await p.waitForFunction(()=>window.OWDebug&&OWDebug.ready(),null,{timeout:120000}).catch(()=>{});await p.waitForTimeout(2000);
  const t=await p.evaluate(()=>{const seen=new Set();let tot=0;const add=t=>{if(!t||seen.has(t))return;seen.add(t);const im=t.image||{},w=im.width||(t.isRenderTargetTexture?0:0),h=im.height||0;if(!w||!h)return;
      tot+=w*h*4*(t.generateMipmaps!==false?1.33:1);};OWDebug.scene.traverse(o=>{(o.material?[].concat(o.material):[]).forEach(m=>{for(const k in m)if(m[k]&&m[k].isTexture)add(m[k]);});});return Math.round(tot/1048576);});
  console.log(tier,'| first download',(bytes/1048576).toFixed(1),'MB | textures ≈',t,'MB (+ render targets)');
  console.log(Object.entries(by).sort((a,b)=>b[1]-a[1]).slice(0,6).map(e=>'  '+(e[1]/1048576).toFixed(2)+' MB '+e[0]).join('\n'));await b.close();})();
