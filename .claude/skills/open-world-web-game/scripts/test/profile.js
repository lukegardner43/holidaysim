// Draw calls (peak and average over 6 frames) and triangles per view, with and without the shadow passes, phone viewport.
//   node profile.js path/to/index.html high|medium|low '[{"name":"town","tp":[x,z],"view":[yaw,pitch,dist],"t":11}]'
// Compare with the budgets in SKILL.md (High: ≤250 calls, ≈1.5M tris; Low: ≤150 calls, ≈600k on screen).
const {launch,url,PHONE,watch}=require('./_pw');
const [,,file,tier,json]=process.argv;const views=JSON.parse(json||'[{"name":"start"}]');
(async()=>{const b=await launch();const c=await b.newContext(PHONE);await c.addInitScript(t=>{try{localStorage.setItem('owQuality',t);}catch(e){}},tier||'high');
  const p=await c.newPage();p.setDefaultTimeout(180000);const errs=watch(p);await p.goto(await url(file));
  await p.waitForFunction(()=>window.OWDebug&&OWDebug.ready(),null,{timeout:120000}).catch(()=>{});
  const meas=()=>p.evaluate(()=>new Promise(res=>{let n=0,mc=0,mt=0,sc=0;const f=()=>{const i=OWDebug.info();mc=Math.max(mc,i.calls);mt=Math.max(mt,i.triangles);sc+=i.calls;
    if(++n<6)requestAnimationFrame(f);else res({calls:mc,avg:Math.round(sc/n),tris:Math.round(mt/1000)});};requestAnimationFrame(f);}));
  for(const v of views){await p.evaluate(v=>{const D=OWDebug;if(v.t!=null)D.setTime(v.t);if(v.tp)D.tp(v.tp[0],v.tp[1]);D.cam(v.cam||null);if(v.view)D.view(...v.view);D.sim(0.5);},v);await p.waitForTimeout(1200);
    const r=await meas();await p.evaluate(()=>{OWDebug.renderer.shadowMap.autoUpdate=false;});await p.waitForTimeout(300);const m=await meas();await p.evaluate(()=>{OWDebug.renderer.shadowMap.autoUpdate=true;});
    console.log(v.name.padEnd(12)+String(r.calls).padStart(5)+' calls (avg '+String(r.avg).padStart(3)+') '+String(r.tris).padStart(6)+'k tris | camera only '+String(m.calls).padStart(4)+' calls '+String(m.tris).padStart(6)+'k');}
  console.log('tier',await p.evaluate(()=>OWDebug.quality()),errs.length?errs.join(' | '):'| no errors');await b.close();})();
