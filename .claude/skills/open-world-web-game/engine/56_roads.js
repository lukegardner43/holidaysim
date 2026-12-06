// ===================== roads and paths =====================
// OW.roads(WORLD, terrain, {town}) lays every way as a ribbon draped on the ground (resampled every 2 m) in one draw
// call, plus one for bridge sides and railings. The surface comes from the way's kind (build_world.py: 0 asphalt,
// 1 setts, 2 gravel track, 3 dirt path, 4 steps; older data falls back by width) and is textured in world space, so
// overlapping ways and the patches laid over junctions join without seams.
//  - Asphalt: tyre wear, dusty edges, a gutter of setts where buildings are close and, on roads 6 m or wider, a dashed
//    centre line (and edge lines from 7 m) that stop short of junctions.
//  - Edges fray: a noisy alpha-tested shoulder lets the ground show through, and tracks and paths grow grass at their
//    edges (and down the middle of tracks). Steps get a nosing every 32 cm.
//  - Bridges lift their deck between the ends' heights over a slight arch, with timber sides and railings (footbridges) or stone parapets (road bridges).
// Returns {mesh, onRoad(x,z)}.
OW.roads=function(W,ter,opts){opts=opts||{};const TX=OW.townTextures(),town=opts.town;
  const P=[],N=[],U=[],A=[],I=[],BW={P:[],N:[],U:[]},BS={P:[],N:[],U:[]},mask=new Set(),nv=new T.Vector3(),UP=new T.Vector3(0,1,0);
  const KOFF=[0.07,0.065,0.055,0.05,0.07],SHO=[0.45,0.12,0.55,0.6,0.06];
  const kindOf=r=>r[3]!=null?r[3]:(r[0]>=3?0:3),key=(x,z)=>Math.round(x*2)+','+Math.round(z*2),nodes=new Map();
  // junctions: vertices that two or more ways share (the widest way there sets the patch's surface)
  W.roads.forEach(r=>{const f=r[2],seen=new Set();for(let i=0;i<f.length;i+=2){const k=key(f[i],f[i+1]);if(seen.has(k))continue;seen.add(k);
    let e=nodes.get(k);if(!e){e={n:0,w:0,k:9,x:f[i],z:f[i+1],br:0,ks:[]};nodes.set(k,e);}e.n++;e.ks.push(kindOf(r));if(r[1])e.br=1;if(r[0]>e.w||(r[0]===e.w&&kindOf(r)<e.k)){e.w=r[0];e.k=kindOf(r);}}});
  const urban=(x,z)=>town&&town.occupied(x,z,5)?1:0;
  const vert=(x,y,z,n,u,v,kind,w,ed,tw)=>{P.push(x,y,z);N.push(n.x,n.y,n.z);U.push(u,v);A.push(kind,w,ed,tw);return P.length/3-1;};
  // a box for bridge parts: centre (x,z), along unit (dx,dz), half length hl, half depth hd, y0..y1
  const box=(B,x,z,dx,dz,hl,hd,y0,y1)=>{const ex=dx*hl,ez=dz*hl,nx=dz*hd,nz=-dx*hd,c=[[x-ex-nx,z-ez-nz],[x+ex-nx,z+ez-nz],[x+ex+nx,z+ez+nz],[x-ex+nx,z-ez+nz]];
    const q=(a,b,cc,d,n,uv)=>{[a,b,cc,a,cc,d].forEach((p,i)=>{B.P.push(p[0],p[1],p[2]);B.N.push(n[0],n[1],n[2]);const t=uv[[0,1,2,0,2,3][i]];B.U.push(t[0],t[1]);});};
    for(let i=0;i<4;i++){const p=c[i],r=c[(i+1)%4],L=Math.hypot(r[0]-p[0],r[1]-p[1])||1;q([p[0],y0,p[1]],[r[0],y0,r[1]],[r[0],y1,r[1]],[p[0],y1,p[1]],[(r[1]-p[1])/L,0,-(r[0]-p[0])/L],[[0,y0],[L,y0],[L,y1],[0,y1]]);}
    const tp=c.map(p=>[p[0],y1,p[1]]),bt=c.map(p=>[p[0],y0,p[1]]);q(tp[0],tp[3],tp[2],tp[1],[0,1,0],c.map(p=>[p[0],p[1]]));q(bt[0],bt[1],bt[2],bt[3],[0,-1,0],c.map(p=>[p[0],p[1]]));};
  W.roads.forEach(r=>{const [w,bridge,f]=r,kind=kindOf(r),hw=w/2,sh=bridge?0.03:SHO[kind],lift=KOFF[kind]+w*0.002,pts=[];for(let i=0;i<f.length;i+=2)pts.push([f[i],f[i+1]]);if(pts.length<2)return;
    // resample every 2 m, keeping the original vertices (junctions sit on them)
    const d=[],ju=[];let len=0;
    for(let i=0;i<pts.length-1;i++){const [x0,z0]=pts[i],[x1,z1]=pts[i+1],L=Math.hypot(x1-x0,z1-z0),n=Math.max(1,Math.ceil(L/2)),e=nodes.get(key(x0,z0));if(e&&e.n>1)ju.push(len);
      for(let k=0;k<n;k++)d.push([x0+(x1-x0)*k/n,z0+(z1-z0)*k/n,len+L*k/n]);len+=L;}
    const lp=pts[pts.length-1];d.push([lp[0],lp[1],len]);{const e=nodes.get(key(lp[0],lp[1]));if(e&&e.n>1)ju.push(len);}
    const yA=ter.heightAt(pts[0][0],pts[0][1])+0.15,yB=ter.heightAt(lp[0],lp[1])+0.15,arch=Math.min(0.9,len*0.03);
    const deckY=(t,x,z)=>Math.max(yA+(yB-yA)*t+Math.sin(Math.PI*t)*arch,ter.heightAt(x,z)+0.35);
    const o=P.length/3,ys=[];
    d.forEach((p,i)=>{const a=d[Math.max(0,i-1)],b=d[Math.min(d.length-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1,sx=-dz/l,sz=dx/l,ed=ju.reduce((m,uj)=>Math.min(m,Math.abs(p[2]-uj)),999),tw=urban(p[0],p[1]);
      const dy=bridge?deckY(p[2]/(len||1),p[0],p[1]):0;ys.push(dy);
      [-(hw+sh),-hw,hw,hw+sh].forEach(v=>{const x=p[0]+sx*v,z=p[1]+sz*v,y=bridge?dy:ter.heightAt(x,z)+lift;vert(x,y,z,bridge?UP:ter.normalAt(x,z,nv),p[2],v,kind,w,ed,tw);});
      mask.add(Math.round(p[0]/4)+','+Math.round(p[1]/4));});
    for(let i=0;i<d.length-1;i++){const a=o+i*4,b=a+4;for(let j=0;j<3;j++)I.push(a+j,a+j+1,b+j+1,a+j,b+j+1,b+j);}
    // bridge: stone parapets on road bridges; timber sides, posts every ~1.6 m and a top rail on footbridges
    if(bridge){let lastU=-9;d.forEach((p,i)=>{if(i===d.length-1)return;const q=d[i+1],dx=q[0]-p[0],dz=q[1]-p[1],l=Math.hypot(dx,dz)||1,ux=dx/l,uz=dz/l,sx=-uz,sz=ux,ym=(ys[i]+ys[i+1])/2;
      const road=kind===0&&w>=4;[-1,1].forEach(s=>{const mx=(p[0]+q[0])/2+sx*s*(hw-0.06),mz=(p[1]+q[1])/2+sz*s*(hw-0.06);
        if(road){const px=(p[0]+q[0])/2+sx*s*(hw+0.08),pz=(p[1]+q[1])/2+sz*s*(hw+0.08);box(BS,px,pz,ux,uz,l/2+0.03,0.16,ym-0.6,ym+0.85);box(BS,px,pz,ux,uz,l/2+0.03,0.2,ym+0.85,ym+0.95);return;}   // stone parapets
        box(BW,mx,mz,ux,uz,l/2+0.02,0.07,ym-0.5,ym+0.02);box(BW,mx,mz,ux,uz,l/2+0.02,0.05,ym+0.95,ym+1.05);
        if(p[2]-lastU>=1.5||i===0){box(BW,p[0]+sx*s*(hw-0.06),p[1]+sz*s*(hw-0.06),ux,uz,0.06,0.06,ys[i],ys[i]+1.0);}});
      if(p[2]-lastU>=1.5||i===0)lastU=p[2];});}});
  // junction patches where two or more ways of the same surface meet: discs a touch above the ribbons (no markings)
  nodes.forEach(e=>{if(e.n<2||e.br||e.ks.filter(k=>k===e.k).length<2)return;const k=e.k,r=e.w/2,sh=SHO[k],lift=KOFF[k]+e.w*0.002+0.008,tw=urban(e.x,e.z),c=vert(e.x,ter.heightAt(e.x,e.z)+lift,e.z,ter.normalAt(e.x,e.z,nv),0,0,k,e.w,0,tw),S=18,o=P.length/3;
    for(let i=0;i<S;i++){const a=i/S*Math.PI*2;[r,r+sh].forEach(rr=>{const x=e.x+Math.cos(a)*rr,z=e.z+Math.sin(a)*rr;vert(x,ter.heightAt(x,z)+lift,z,ter.normalAt(x,z,nv),0,rr,k,e.w,0,tw);});}
    for(let i=0;i<S;i++){const a=o+i*2,b=o+((i+1)%S)*2;I.push(c,b,a,a,b,b+1,a,b+1,a+1);}});
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));
  g.setAttribute('aR',new T.Float32BufferAttribute(A,4));g.setIndex(I);g.computeBoundingSphere();
  const mat=new T.MeshStandardMaterial({roughness:0.9,alphaTest:0.5,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});mat.alphaToCoverage=!!(OW.post&&OW.Q.msaa);
  mat.onBeforeCompile=sh=>{Object.assign(sh.uniforms,{tAs:{value:TX.asph},tSe:{value:TX.setts},tGr:{value:TX.gravel},tDi:{value:TX.dirt}});
    sh.vertexShader='attribute vec4 aR;\nvarying vec4 vR;\nvarying vec2 vF;\nvarying vec3 vWP;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvR=aR;vF=uv;vWP=(modelMatrix*vec4(transformed,1.0)).xyz;');
    sh.fragmentShader='uniform sampler2D tAs,tSe,tGr,tDi;\nvec3 s2l(vec3 c){return c*c*(0.3+0.7*c);}\nvarying vec4 vR;\nvarying vec2 vF;\nvarying vec3 vWP;\n'+sh.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\nfloat rRo=0.9;{float kind=floor(vR.x+0.5),w=vR.y,ed=vR.z,tw=vR.w,hw=w*0.5,av=abs(vF.y),u=vF.x;vec2 wp=vWP.xz;\n'+
        'float nz=texture2D(tDi,wp*0.083).g,nz2=texture2D(tDi,wp*0.31+0.5).g;vec3 sett=s2l(texture2D(tSe,wp/1.6).rgb)*0.75,col;\n'+
        'vec3 grass=vec3(0.15,0.24,0.06)*(0.65+0.7*nz2);\n'+
        'if(kind<0.5){col=s2l(texture2D(tAs,wp/6.0).rgb)*1.05;\n'+
        '  if(w>=4.0)col*=1.0-0.14*exp(-pow((av-hw*0.48)/0.42,2.0));\n'+
        '  col=mix(col,s2l(texture2D(tGr,wp/3.0).rgb)*0.85,smoothstep(hw-0.3,hw+0.15,av)*0.7);\n'+
        '  if(tw>0.5&&w>=3.0&&av>hw-0.38&&av<hw+0.05)col=sett*0.85;\n'+
        '  if(w>=6.0&&ed>w+2.5){float pm=step(av,0.07)*step(fract(u/9.0),0.45);if(w>=7.0)pm=max(pm,1.0-step(0.06,abs(av-(hw-0.32))));\n'+
        '    col=mix(col,vec3(0.62),pm*(0.55+0.45*texture2D(tAs,wp/1.3).g));rRo=mix(0.88,0.6,pm);}else rRo=0.88;}\n'+
        'else if(kind<1.5){col=sett;rRo=0.82;}\n'+
        'else if(kind<2.5){col=s2l(texture2D(tGr,wp/3.0).rgb);if(w>=2.5){col=mix(col,grass,smoothstep(0.5,0.2,av+(nz-0.5)*0.3)*0.9);col*=1.0-0.18*exp(-pow((av-0.78)/0.22,2.0));}rRo=0.95;}\n'+
        'else if(kind<3.5){col=s2l(texture2D(tDi,wp/4.0).rgb)*1.1;rRo=0.95;}\n'+
        'else{col=sett*0.95;float s=fract(u/0.32);col*=s<0.09?0.5:(s<0.16?1.18:1.0);rRo=0.85;}\n'+
        'float sh=kind<0.5?0.45:kind<1.5?0.12:kind<2.5?0.55:kind<3.5?0.6:0.06,edge=av-hw+(nz-0.5)*sh*1.5;\n'+
        'if(kind>1.5&&kind<3.5)col=mix(col,grass,smoothstep(-0.3,sh,edge)*0.65);\n'+
        'diffuseColor.rgb=col;diffuseColor.a=1.0-smoothstep(sh*0.35,sh,edge);}')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=rRo;');};
  mat.customProgramCacheKey=()=>'owRoad2';
  const m=new T.Mesh(g,mat);m.receiveShadow=true;m.name='roads';OW.scene.add(m);
  [[BW,TX.wood,0.85,'bridgeTimber'],[BS,TX.stone,0.9,'bridgeStone']].forEach(([B,tx,ro,nm])=>{if(!B.P.length)return;const bg=new T.BufferGeometry();bg.setAttribute('position',new T.Float32BufferAttribute(B.P,3));
    bg.setAttribute('normal',new T.Float32BufferAttribute(B.N,3));bg.setAttribute('uv',new T.Float32BufferAttribute(B.U,2));bg.computeBoundingSphere();const t=tx.clone();t.needsUpdate=true;t.repeat.set(1/2.4,1/2.4);
    const bm=new T.Mesh(bg,new T.MeshStandardMaterial({map:t,roughness:ro,color:nm==='bridgeStone'?0xb8b2a8:0xffffff}));bm.castShadow=true;bm.receiveShadow=true;bm.name=nm;OW.scene.add(bm);OW.casters(bm);});
  return {mesh:m,onRoad:(x,z)=>mask.has(Math.round(x/4)+','+Math.round(z/4))};};
