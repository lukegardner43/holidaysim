// Load the game, run views, screenshot them, report draw calls and console errors.
//   node check.js path/to/index.html shots/prefix '[{"name":"noon","t":12,"tp":[x,z],"view":[yaw,pitch,dist],"sim":2}]' [--phone] [--tier low|medium|high]
// View fields: name, t (hour), tp [x,z] (player), view [camYaw,camPitch,dist] (orbit), cam [px,py,pz,lx,ly,lz] (fixed camera), sim (seconds), walk (seconds walking forward)
const {launch,url,PHONE,DESK,watch}=require('./_pw');
const [,,file,prefix,json,...flags]=process.argv;const views=JSON.parse(json||'[{"name":"start"}]');const ti=flags.indexOf('--tier'),tier=ti>=0?flags[ti+1]:null;
(async()=>{const b=await launch();const c=await b.newContext(flags.includes('--phone')?PHONE:DESK);if(tier)await c.addInitScript(t=>{try{localStorage.setItem('owQuality',t);}catch(e){}},tier);
  const p=await c.newPage();p.setDefaultTimeout(180000);const errs=watch(p);await p.goto(await url(file));
  await p.waitForFunction(()=>window.OWDebug&&OWDebug.ready(),null,{timeout:120000}).catch(()=>errs.push('not ready after 120 s'));
  for(const v of views){const r=await p.evaluate(v=>{const D=OWDebug;if(v.t!=null)D.setTime(v.t);if(v.tp)D.tp(v.tp[0],v.tp[1],v.yaw);D.cam(v.cam||null);if(v.view)D.view(...v.view);
      if(v.walk)D.walk(v.walk,v.run);else D.sim(v.sim||0.5);return D.state();},v);
    await p.waitForTimeout(v.wait||1200);await p.screenshot({path:prefix+'_'+v.name+'.png'});const i=await p.evaluate(()=>OWDebug.info());
    console.log(v.name.padEnd(12),JSON.stringify(r),'calls',i.calls,'tris',Math.round(i.triangles/1000)+'k');}
  console.log('tier',await p.evaluate(()=>OWDebug.quality()),errs.length?'\n'+errs.join('\n'):'| no errors');await b.close();process.exit(errs.length?1:0);})();
