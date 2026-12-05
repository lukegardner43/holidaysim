// ===================== debug API (?debug) for the headless test scripts =====================
// OWDebug drives the game without input: set the hour, teleport, park the camera, advance time in fixed steps (the
// headless browser draws 1-2 frames a second, so simulate rather than wait), and read draw calls and triangles.
OW.debugAPI=function(){const D={
  get scene(){return OW.scene;},get renderer(){return OW.renderer;},get camera(){return OW.camera;},
  setTime:h=>{OW.setTime(h);},quality:()=>OW.QUALITY,
  tp:(x,z,yaw)=>{const P=OW.playerState;if(!P)return;P.pos.x=x;P.pos.z=z;if(yaw!=null)P.yaw=yaw;},
  cam:a=>{const P=OW.playerState;if(P)P.override=a||null;},
  view:(yaw,pitch,dist)=>{const P=OW.playerState;if(!P)return;P.camYaw=yaw;if(pitch!=null)P.camPitch=pitch;if(dist!=null)P.dist=dist;},
  sim:secs=>{for(let i=0;i<secs*20;i++)OW.step(0.05);},
  walk:(secs,run)=>{const P=OW.playerState;if(!P)return;P.input.set(0,1);P.run=!!run;for(let i=0;i<secs*20;i++)OW.step(0.05);P.input.set(0,0);P.run=false;},   // stick forward (the pose stays mid-stride)
  info:()=>{const r=OW.renderer.info.render;return {calls:r.calls,triangles:r.triangles,frame:OW.frame};},
  models:()=>({load:OW.loading()}),ready:()=>!!OW.ready&&OW.loading().done>=OW.loading().n,
  state:()=>{const P=OW.playerState;return P?{x:+P.pos.x.toFixed(1),y:+P.pos.y.toFixed(1),z:+P.pos.z.toFixed(1),hour:OW.hour}:{hour:OW.hour};}};
  window.OWDebug=D;return D;};
