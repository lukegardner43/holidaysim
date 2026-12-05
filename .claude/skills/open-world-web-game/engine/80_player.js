// ===================== player: third-person control on the terrain =====================
// OW.player(character, terrain, {town, start:[x,z], speed}) moves a character (or an invisible marker if none yet) with
// WASD/arrows (Shift runs), an on-screen stick on touch screens (push far to run), drag to orbit the camera, wheel or
// pinch to zoom. It walks on the terrain, stops at water and cliffs, and slides along building walls (town.collide).
// The camera keeps above the ground. OW.focus follows the player (shadow maps centre on it).
OW.player=function(ch,ter,opts){opts=Object.assign({start:[0,0],walk:1.6,run:4.6,town:null},opts||{});
  const P={pos:new T.Vector3(opts.start[0],0,opts.start[1]),yaw:0,camYaw:Math.PI,camPitch:0.32,dist:7,ch:null,input:new T.Vector2(),run:false,override:null};
  P.pos.y=ter.heightAt(P.pos.x,P.pos.z);OW.focus=P.pos;
  P.setCharacter=c=>{if(P.ch)OW.scene.remove(P.ch.root);P.ch=c;if(c){OW.scene.add(c.root);c.root.position.copy(P.pos);}};P.setCharacter(ch);
  // keyboard
  const keys={};addEventListener('keydown',e=>{keys[e.code]=true;});addEventListener('keyup',e=>{keys[e.code]=false;});
  // touch stick (bottom left) and camera drag (anywhere else)
  const stick=document.createElement('div'),knob=document.createElement('div');stick.className='ow-stick';knob.className='ow-knob';stick.appendChild(knob);
  if(matchMedia('(pointer:coarse)').matches)document.body.appendChild(stick);
  let sid=null,s0=null,drag=null,pinch=null;const R0=52;
  stick.addEventListener('pointerdown',e=>{sid=e.pointerId;s0=[e.clientX,e.clientY];stick.setPointerCapture(sid);e.stopPropagation();});
  stick.addEventListener('pointermove',e=>{if(e.pointerId!==sid)return;let dx=e.clientX-s0[0],dy=e.clientY-s0[1];const l=Math.hypot(dx,dy);if(l>R0){dx*=R0/l;dy*=R0/l;}
    knob.style.transform=`translate(${dx}px,${dy}px)`;P.input.set(dx/R0,-dy/R0);P.run=l>R0*0.92;});
  const endStick=e=>{if(e.pointerId!==sid)return;sid=null;knob.style.transform='';P.input.set(0,0);P.run=false;};stick.addEventListener('pointerup',endStick);stick.addEventListener('pointercancel',endStick);
  const cv=OW.renderer.domElement,pts=new Map();
  cv.addEventListener('pointerdown',e=>{pts.set(e.pointerId,[e.clientX,e.clientY]);if(pts.size===1)drag=[e.clientX,e.clientY];else{const a=[...pts.values()];pinch=Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1]);drag=null;}});
  cv.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId))return;pts.set(e.pointerId,[e.clientX,e.clientY]);
    if(pts.size>=2&&pinch){const a=[...pts.values()],d=Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1]);P.dist=Math.max(2.5,Math.min(40,P.dist*pinch/d));pinch=d;return;}
    if(drag){P.camYaw-=(e.clientX-drag[0])*0.006;P.camPitch=Math.max(-0.15,Math.min(1.2,P.camPitch+(e.clientY-drag[1])*0.004));drag=[e.clientX,e.clientY];}});
  const up=e=>{pts.delete(e.pointerId);if(pts.size<2)pinch=null;if(!pts.size)drag=null;};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  cv.addEventListener('wheel',e=>{P.dist=Math.max(2.5,Math.min(40,P.dist*Math.exp(e.deltaY*0.001)));e.preventDefault();},{passive:false});
  const mv=new T.Vector3(),nrm=new T.Vector3(),tgt=new T.Vector3(),cp=new T.Vector3();
  P.update=dt=>{let ix=P.input.x,iz=P.input.y;if(keys.KeyW||keys.ArrowUp)iz=1;if(keys.KeyS||keys.ArrowDown)iz=-1;if(keys.KeyA||keys.ArrowLeft)ix=-1;if(keys.KeyD||keys.ArrowRight)ix=1;
    const run=P.run||keys.ShiftLeft||keys.ShiftRight,mag=Math.min(1,Math.hypot(ix,iz)),sp=mag*(run?opts.run:opts.walk);
    if(mag>0.05){const fx=-Math.sin(P.camYaw),fz=-Math.cos(P.camYaw);mv.set(fx*iz-fz*ix,0,fz*iz+fx*ix).normalize().multiplyScalar(sp*dt);
      const nx=P.pos.x+mv.x,nz=P.pos.z+mv.z,ny=ter.heightAt(nx,nz),steep=ter.normalAt(nx,nz,nrm).y<0.62&&ny>P.pos.y;
      if(!ter.isWater(nx,nz)&&!steep&&Math.abs(nx)<ter.R-5&&Math.abs(nz)<ter.R-5){P.pos.x=nx;P.pos.z=nz;}
      if(opts.town)opts.town.collide(P.pos,0.35);
      const want=Math.atan2(mv.x,mv.z);let d=want-P.yaw;d=Math.atan2(Math.sin(d),Math.cos(d));P.yaw+=d*Math.min(1,dt*10);}
    P.pos.y=ter.heightAt(P.pos.x,P.pos.z);
    if(P.ch){P.ch.root.position.copy(P.pos);P.ch.root.rotation.y=P.yaw;P.ch.update(dt,mag>0.05?sp:0);}
    // camera: orbit round the head, kept above the ground
    if(P.override){OW.camera.position.fromArray(P.override,0);OW.camera.lookAt(P.override[3],P.override[4],P.override[5]);return;}
    tgt.copy(P.pos);tgt.y+=1.55;cp.set(Math.sin(P.camYaw)*Math.cos(P.camPitch),Math.sin(P.camPitch),Math.cos(P.camYaw)*Math.cos(P.camPitch)).multiplyScalar(P.dist).add(tgt);
    cp.y=Math.max(cp.y,ter.heightAt(cp.x,cp.z)+0.6);OW.camera.position.lerp(cp,Math.min(1,dt*10));OW.camera.lookAt(tgt);};
  OW.onUpdate(P.update);OW.playerState=P;return P;};
