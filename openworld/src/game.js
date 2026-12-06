// ===================== the game: a small open world from WORLD =====================
// WORLD comes from scripts/world/build_world.py (src/world_data.js). Edit freely: this file is the game; the engine
// files are shared. Order matters a little: sky before shadows (the sun casts), post before trees and people (their
// materials check it), town and roads before the forest (trees keep off them).
OW.init(document.getElementById('c'));
OW.sky({lat:WORLD.lat}).shadows().postFX();
const ter=OW.terrain(WORLD,{snow:2300});
const town=OW.town(WORLD,ter,'alpine');
const roads=OW.roads(WORLD,ter,{town});
const forest=OW.trees(OW.forest(WORLD,ter,{town,roads}));
// start near the middle on a street (level, not in woods or water, clear of houses)
const start=(()=>{let best=[0,0],bs=-1e9;const n=new THREE.Vector3();for(let i=0;i<600;i++){const a=i*2.4,r=4+i*0.6,x=Math.cos(a)*r,z=Math.sin(a)*r;
  if(ter.isWater(x,z)||town.occupied(x,z,2.5))continue;const cv=ter.coverAt(x,z),s=ter.normalAt(x,z,n).y*2+(roads.onRoad(x,z)?3:0)-(cv==='f'?5:0)-r*0.01;if(s>bs){bs=s;best=[x,z];}}return best;})();
const player=OW.player(null,ter,{town,start});
OW.loadCharacter('people/hiker.glb').then(c=>player.setCharacter(c)).catch(e=>console.info('character not loaded:',e.message));
// HUD: place name, a time-of-day slider, credits, a loading pill
document.getElementById('place').innerHTML=WORLD.name+'<small>Drag to look · '+(matchMedia('(pointer:coarse)').matches?'stick to walk':'WASD to walk, Shift runs')+'</small>';
document.getElementById('credit').textContent=WORLD.credit;
const slider=document.getElementById('time'),hourEl=document.getElementById('hour');let flow=true;
const showHour=()=>{const h=Math.floor(OW.hour),m=Math.floor((OW.hour-h)*60);hourEl.textContent=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');slider.value=OW.hour;};
slider.addEventListener('input',()=>{flow=false;OW.setTime(+slider.value);showHour();});
OW.onUpdate(dt=>{if(flow)OW.setTime(OW.hour+dt/60);});   // a minute of play is an hour of daylight (drag the slider to stop the clock)
setInterval(showHour,500);
const pill=document.getElementById('loading');setInterval(()=>{const L=OW.loading();pill.hidden=L.done>=L.n;pill.textContent='Loading '+L.done+'/'+L.n;},400);
OW.setTime(+(new URLSearchParams(location.search).get('t')||10));showHour();OW.debugAPI();OW.ready=true;OW.start();
