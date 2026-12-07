// ===================== Project London: Strand pilot (buildings modelled to measurements) =====================
// Built on the open-world-web-game skill's engine (00–90) with the London modules (52 world, 57 buildings,
// 58 streets, 62 props, 65 streaming, 85 weather). The world is real London from OpenStreetMap at 1:1, origin Charing
// Cross; it streams around the player. Order: sky before shadows (the sun casts), post before trees and props.
OW.init(document.getElementById('c'));
// London light: a cooler, softer palette than the skill's default (lower sun, more haze), and the sun path of 51.5 N
OW.PAL.forEach(k=>{if(k.t===19.7){k.mid=0x8a7c9c;k.top=0x2c3a72;}if(k.t===20.6){k.mid=0x343a6c;}k.fd*=1.15;if(k.t>=9&&k.t<=16.5){k.hor=0xd6e2ea;k.fog=0xc9d6df;k.mid=0x6ea6d8;}});
OW.sky({lat:51.5}).shadows({near:52,far:520}).postFX({bloom:0.3,sat:1.0,vignette:0.22,wb:[1.035,1.0,0.95]});
OW.camera.far=12000;OW.camera.updateProjectionMatrix();OW.scene.fog.density=0.00018;
const lbar=document.getElementById('lbar'),lst=document.getElementById('lst'),loadEl=document.getElementById('load');
const fmtMB=b=>(b/1048576).toFixed(1)+' MB';
(async()=>{
  try{await OW.loadLondon('assets/world/',b=>{lbar.style.width=Math.min(60,b/12e6*60)+'%';lst.textContent='Loading the city · '+fmtMB(b);});}
  catch(e){lst.textContent='Could not load the city data ('+e.message+'). Open this page over http(s).';console.error(e);return;}
  const L=OW.L;
  try{L.cover16=new Uint8Array(await L.fetchBuf(L.W.cover));}catch(e){}
  lst.textContent='Building the river, the parks and the skyline…';await new Promise(r=>setTimeout(r,30));
  OW.ldnMats();OW.ldnStreetMats();
  OW.ldnFarGround();OW.ldnWater();
  // trees: every mapped tree in the city (hero trees near, one impostor set for all)
  try{const TR=await L.fj('trees.json'),K=['broad','pine','round','cypress','spruce'],recs=[];
    TR.forEach(([x,z,k,h])=>{if(L.isWater(x,z))return;recs.push({k:K[k]||'broad',x,y:L.heightAt(x,z)+0.1,z,h,w:0.62+((x*13+z*7)%17)/17*0.25,yaw:((x*31+z*17)%628)/100});});
    OW.trees(recs,{near:OW.Q.treeNear});}catch(e){console.warn('trees',e);}
  // the player: on the pavement outside the National Gallery, looking south over Trafalgar Square to Whitehall
  const q=new URLSearchParams(location.search),sp=(q.get('at')||'').split(',').map(Number);
  const start=sp.length===2&&!isNaN(sp[0])?sp:[329,-270];
  // the Strand pilot: generic buildings inside the measured footprints are skipped, the measured ones added
  const inPoly=(x,z,P)=>{let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[i],b=P[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
  const PB=STRAND.buildings.map(b=>{let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const p of b.foot){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);z0=Math.min(z0,p[1]);z1=Math.max(z1,p[1]);}return {b,x0,x1,z0,z1};});
  OW.ldnSkip=(x,z)=>PB.some(q=>x>q.x0&&x<q.x1&&z>q.z0&&z<q.z1&&inPoly(x,z,q.b.foot));
  const FAC=OW.ldnFacades(STRAND.buildings,{groundAt:(x,z)=>L.heightAt(x,z)});OW.scene.add(FAC);OW.pilot={FAC,STRAND};
  const S=OW.ldnStream();
  const ground={heightAt:(x,z)=>L.groundAt(x,z),normalAt:(x,z,o)=>L.normalAt(x,z,o),isWater:(x,z)=>L.isWater(x,z)&&L.deckAt(x,z)==null,R:1e9};
  const player=OW.player(null,ground,{town:{collide:(p,r)=>L.collide(p,r)},start,walk:1.5,run:5.2});
  player.camYaw=sp.length===2?Math.PI:0.62;player.camPitch=0.07;player.dist=6.5;   // by default, start looking across the Strand at the Adelphi
  const F=L.W.frame;OW.onUpdate(()=>{const p=player.pos;p.x=Math.max(F.x0+30,Math.min(F.x1-30,p.x));p.z=Math.max(F.z0+30,Math.min(F.z1-30,p.z));});
  OW.loadCharacter('people/hiker.glb').then(c=>player.setCharacter(c)).catch(e=>console.info('character not loaded:',e.message));
  if(OW.ldnWeather)OW.ldnWeather();
  // HUD: neighbourhood and street, clock, weather
  const pname=document.getElementById('pname'),psub=document.getElementById('psub');
  const where=()=>{const p=player.pos;let best=null,bd=1e9;for(const d of L.W.districts){const dd=Math.hypot(d.x-p.x,d.z-p.z);if(dd<bd){bd=dd;best=d;}}
    pname.textContent=best?best.name:'London';const t=S.tiles.get(Math.floor(p.x/L.T)+','+Math.floor(p.z/L.T));psub.textContent=(t&&t.state==='built'?'':'Building streets… ')+(S.pending()?S.pending()+' to build':'Explore freely');};
  setInterval(where,700);
  document.getElementById('credit').textContent=L.W.credit+'; Strand façades measured from Mapillary street photos (CC BY-SA 4.0), mainly by NatchaponJ';
  const slider=document.getElementById('time'),hourEl=document.getElementById('hour');let flow=true,speed=1/90;
  const showHour=()=>{const h=Math.floor(OW.hour),m=Math.floor((OW.hour-h)*60);hourEl.textContent=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');slider.value=OW.hour;};
  slider.addEventListener('input',()=>{flow=false;OW.setTime(+slider.value);showHour();});
  addEventListener('keydown',e=>{if(e.code==='KeyT'){flow=!flow;}if(e.code==='KeyR'&&OW.weather)OW.weather.cycle();});
  document.getElementById('wx').addEventListener('click',()=>{if(OW.weather)OW.weather.cycle();});
  OW.onUpdate(dt=>{if(flow)OW.setTime(OW.hour+dt*speed);});setInterval(showHour,500);
  const t0=+(q.get('t')||11.5);OW.setTime(t0);showHour();if(q.get('w')&&OW.weather)OW.weather.set(q.get('w'));
  OW.debugAPI();window.OW=OW;
  // start drawing at once; reveal when the streets round the player exist
  OW.start();lst.textContent='Laying the Strand…';
  const reveal=()=>{if(S.nearReady()&&S.stats.built>0){lbar.style.width='100%';loadEl.style.opacity=0;setTimeout(()=>loadEl.remove(),900);OW.ready=true;}else{lbar.style.width=Math.min(98,60+S.stats.built*4)+'%';setTimeout(reveal,250);}};reveal();
})();
