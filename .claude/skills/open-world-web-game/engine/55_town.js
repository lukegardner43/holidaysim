// ===================== town: buildings and roads from WORLD data =====================
// OW.town(WORLD, terrain, style, opts) turns OSM footprints into merged meshes per tile (opts.tile metres): two draw
// calls a tile (walls, roofs) and one shadow proxy.
//  - Walls: one façade shader works in wall-local metres (u along the wall, v above the building's base). It draws
//    plaster with grain and weathering streaks (or timber, or stone), a stone base course where the ground falls away,
//    storeys and bays of windows recessed by parallax (reveals, frames and mullions, sills, surrounds, curtains, the
//    sky reflected in the glass, lit at night), louvred shutters, a door, storey bands and quoins by style, and
//    contact shading at the foot and under the eaves.
//  - Roofs: slopes with thickness (fascia, soffit, verge boards, ridge cap) in tiles, slate/shingles or metal; gabled
//    on near-rectangular footprints, hipped on the oriented box or to the centroid otherwise, flat with a parapet on
//    big or flat-tagged ones; chimneys; a tower and spire on churches.
//  - Alpine extras: wooden balconies with flower boxes, and flower boxes under upper windows.
// Building data (scripts/world/build_world.py): [h, pitched, wallHex, roofHex, church, [x,z…], levels, kind, shape,
// wallMat, roofMat]; the last five are optional. OW.roads(WORLD, terrain, {town}) lays the streets and paths.
OW.STYLES={
  alpine:{walls:[0xf4f1ea,0xefe6d2,0xf6f0e4,0xe8d9b8,0xf0e2c8,0xe6e0d4,0xd8c7a6,0xf2e9dc],roofs:[0x4a3a30,0x3e3a38,0x5a4436,0x34302e,0x6a4a36],shutter:[0x3f5a32,0x5c3a26,0x6e4a2e],
    storey:2.85,bay:2.6,win:[0.95,1.25,0.9],frame:0xf3f1ec,sur:0xf8f6f0,surround:0.7,shutters:0.45,timber:0.4,quoins:0,bands:0,roof:'slate',pitch:0.95,eave:0.95,verge:0.7,
    fascia:0x3a2a1e,soffit:'wood',balconies:0.55,flowers:0.4,hip:0.1,moss:0.5},
  med:{walls:[0xf6f2ea,0xf3e7c9,0xeed49a,0xf1e2b8,0xe9c79a,0xf4efe6,0xe2b07a],roofs:[0xb35a34,0xa94f2c,0xc4663a,0x9e4a2a],shutter:[0x3f6a4a,0x2f5a7a,0x6a4a2a],
    storey:3.1,bay:3.0,win:[1.0,1.45,0.9],frame:0xf0ece4,sur:0xf4f0e6,surround:0.8,shutters:0.75,timber:0,quoins:0.3,bands:0.35,roof:'clay',pitch:0.5,eave:0.45,verge:0.25,
    fascia:0xf0ece4,soffit:'plain',balconies:0,flowers:0.2,hip:0.45,moss:0},
  city:{walls:[0xd8d2c6,0xc9c2b8,0xe2dccf,0xb8aa98,0xd6cbb6,0xe8e2d6],roofs:[0x5a5a5e,0x6a5a4e,0x4e4e52],shutter:[0x2a2a2a,0x3a4a3a],
    storey:3.3,bay:3.2,win:[1.2,1.7,0.85],frame:0xe8e4dc,sur:0xeeeae2,surround:0.9,shutters:0.08,timber:0,quoins:0.3,bands:0.7,roof:'slate',pitch:0.6,eave:0.3,verge:0.2,
    fascia:0xe8e4dc,soffit:'plain',balconies:0,flowers:0.05,hip:0.5,moss:0}};
// ---- procedural textures (canvas; generated once) ----
OW.tex=(S,draw,o)=>{o=o||{};const cv=document.createElement('canvas');cv.width=cv.height=S;const g=cv.getContext('2d');draw(g,S,OW.rng(o.seed||7));
  const t=new T.CanvasTexture(cv);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;if(!o.linear)t.encoding=T.sRGBEncoding;return t;};
// tangent-space normal map from a texture's brightness (k: bump strength)
OW.normalOf=(tex,k)=>{const src=tex.image,S=src.width,d=src.getContext('2d').getImageData(0,0,S,S).data,cv=document.createElement('canvas');cv.width=cv.height=S;
  const g=cv.getContext('2d'),o=g.createImageData(S,S),L=(x,y)=>d[((((y%S)+S)%S)*S+(((x%S)+S)%S))*4+1]/255;
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){const dx=(L(x+1,y)-L(x-1,y))*k,dy=(L(x,y+1)-L(x,y-1))*k,l=Math.sqrt(dx*dx+dy*dy+1),i=(y*S+x)*4;
    o.data[i]=(-dx/l*0.5+0.5)*255;o.data[i+1]=(dy/l*0.5+0.5)*255;o.data[i+2]=(0.5/l+0.5)*255;o.data[i+3]=255;}
  g.putImageData(o,0,0);const t=new T.CanvasTexture(cv);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;return t;};
OW.townTextures=function(){if(OW._townTex)return OW._townTex;
  const wrap=(S,x,y,r,f)=>{for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const X=x+a*S,Y=y+b*S;if(X+r<0||X-r>S||Y+r<0||Y-r>S)continue;f(X,Y);}};
  const blob=(g,S,x,y,r,c,c0)=>wrap(S,x,y,r,(X,Y)=>{const gr=g.createRadialGradient(X,Y,0,X,Y,r);gr.addColorStop(0,c);gr.addColorStop(1,c0||'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(X-r,Y-r,2*r,2*r);});
  const grain=(g,S,amt,R)=>{const im=g.getImageData(0,0,S,S),d=im.data;for(let i=0;i<d.length;i+=4){const n=(R()-0.5)*amt;d[i]+=n;d[i+1]+=n;d[i+2]+=n;}g.putImageData(im,0,0);};
  const rrect=(g,x,y,w,h,r)=>{g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();};
  const rgb=(r,g,b)=>'rgb('+(r|0)+','+(g|0)+','+(b|0)+')';
  // a row of pieces whose widths sum to S, from a random offset (so rows tile horizontally)
  const row=(S,R,wMin,wMax,f)=>{const ws=[];let s=0;while(s<S){const w=S*(wMin+R()*(wMax-wMin));ws.push(w);s+=w;}const k=S/s;let x=R()*S;ws.forEach(w0=>{const w=w0*k,X=x%S;f(X,w);if(X+w>S)f(X-S,w);x+=w;});};
  // plaster (3 m): soft blotches, trowel arcs, grain; brightness ~0.9
  const plaster=OW.tex(512,(g,S,R)=>{g.fillStyle='#e8e8e8';g.fillRect(0,0,S,S);
    for(let i=0;i<80;i++){const dark=R()<0.55;blob(g,S,R()*S,R()*S,S*(0.04+R()*0.2),dark?'rgba(0,0,0,'+(0.03+R()*0.06)+')':'rgba(255,255,255,'+(0.05+R()*0.08)+')',dark?'rgba(0,0,0,0)':'rgba(255,255,255,0)');}
    g.lineCap='round';for(let i=0;i<300;i++){const x=R()*S,y=R()*S,r=6+R()*28;g.strokeStyle='rgba('+(R()<0.5?'0,0,0':'255,255,255')+','+(0.025+R()*0.04)+')';g.lineWidth=2+R()*6;g.beginPath();g.arc(x,y,r,R()*6,R()*6+0.8+R());g.stroke();}
    grain(g,S,24,R);},{seed:11});
  // ashlar stone (2.4 m)
  const stone=OW.tex(512,(g,S,R)=>{g.fillStyle='#6a655e';g.fillRect(0,0,S,S);const rows=7,rh=S/rows;
    for(let r=0;r<rows;r++)row(S,R,0.16,0.34,(x,w)=>{const v=150+R()*60,t=R()*16;g.fillStyle=rgb(v+t,v+t*0.6,v-4);rrect(g,x+3,r*rh+3,w-6,rh-6,5);g.fill();
      const gr=g.createLinearGradient(x,r*rh,x+w*0.3,r*rh+rh);gr.addColorStop(0,'rgba(255,255,255,0.12)');gr.addColorStop(1,'rgba(0,0,0,0.1)');g.fillStyle=gr;g.fill();});
    grain(g,S,34,R);},{seed:12});
  // weathered boards (2.4 m): 12 vertical planks with grain and dark gaps
  const wood=OW.tex(512,(g,S,R)=>{const n=12,bw=S/n;for(let i=0;i<n;i++){const b=64+R()*30;g.fillStyle=rgb(b+24,b,b-20);g.fillRect(i*bw,0,bw,S);
      for(let k=0;k<30;k++){g.strokeStyle=R()<0.5?'rgba(25,14,6,'+(0.1+R()*0.15)+')':'rgba(160,130,100,'+(0.06+R()*0.1)+')';g.lineWidth=0.6+R()*1.6;const x=i*bw+3+R()*(bw-6);
        g.beginPath();g.moveTo(x,0);g.bezierCurveTo(x+(R()-0.5)*7,S*0.33,x+(R()-0.5)*7,S*0.66,x,S);g.stroke();}
      g.fillStyle='rgba(12,6,2,0.9)';g.fillRect(i*bw,0,2.5,S);g.fillStyle='rgba(255,230,200,0.08)';g.fillRect(i*bw+2.5,0,2,S);}
    for(let k=0;k<7;k++)blob(g,S,R()*S,R()*S,4+R()*5,'rgba(20,10,4,0.7)');grain(g,S,16,R);},{seed:13});
  // clay pan tiles (1.6 m): greyscale, tinted by the roof colour; upper rows overlap the lower ones
  const clay=OW.tex(512,(g,S,R)=>{g.fillStyle='#2a2a2a';g.fillRect(0,0,S,S);const rows=8,cols=8,th=S/rows,tw=S/cols;
    for(let r=rows;r>=-1;r--)for(let c=-1;c<=cols;c++){const x=c*tw+((r+8)%2?tw/2:0),y=r*th,v=175+R()*60;
      const gr=g.createLinearGradient(x,0,x+tw,0);gr.addColorStop(0,rgb(v*0.5,v*0.5,v*0.5));gr.addColorStop(0.42,rgb(v,v,v));gr.addColorStop(0.6,rgb(v*0.95,v*0.95,v*0.95));gr.addColorStop(1,rgb(v*0.55,v*0.55,v*0.55));
      g.fillStyle=gr;rrect(g,x+1,y-th*0.08,tw-2,th*1.08,tw*0.3);g.fill();const sh=g.createLinearGradient(0,y+th*0.75,0,y+th*1.0);sh.addColorStop(0,'rgba(0,0,0,0)');sh.addColorStop(1,'rgba(0,0,0,0.28)');g.fillStyle=sh;g.fill();
      g.fillStyle='rgba(0,0,0,0.35)';g.fillRect(x+2,y+th*1.0,tw-4,th*0.1);}
    grain(g,S,20,R);},{seed:14});
  // slate / shingles (1.2 m): staggered small plates with dark lower edges
  const slate=OW.tex(512,(g,S,R)=>{g.fillStyle='#1e1e1e';g.fillRect(0,0,S,S);const rows=10,th=S/rows;
    for(let r=rows;r>=-1;r--)row(S,R,0.07,0.13,(x,w)=>{const v=125+R()*95;g.fillStyle=rgb(v,v,v*1.02);g.fillRect(x+1.5,r*th-th*0.05,w-3,th*1.05);
      const sh=g.createLinearGradient(0,r*th,0,r*th+th);sh.addColorStop(0,'rgba(255,255,255,0.06)');sh.addColorStop(1,'rgba(0,0,0,0.22)');g.fillStyle=sh;g.fillRect(x+1.5,r*th-th*0.05,w-3,th*1.05);
      g.fillStyle='rgba(0,0,0,0.45)';g.fillRect(x+1.5,r*th+th,w-3,th*0.07);});
    grain(g,S,24,R);},{seed:15});
  // road surfaces: asphalt (6 m), granite setts (2 m), gravel (3 m), dirt (4 m)
  const asph=OW.tex(512,(g,S,R)=>{g.fillStyle='#545558';g.fillRect(0,0,S,S);
    for(let i=0;i<50;i++){const dark=R()<0.6;blob(g,S,R()*S,R()*S,S*(0.05+R()*0.2),dark?'rgba(0,0,0,0.08)':'rgba(255,255,255,0.05)',dark?'rgba(0,0,0,0)':'rgba(255,255,255,0)');}
    for(let i=0;i<11000;i++){const v=R()<0.55?25+R()*35:115+R()*80;g.fillStyle='rgba('+(v|0)+','+(v|0)+','+((v+3)|0)+','+(0.45+R()*0.55)+')';const s=0.8+R()*1.8;g.fillRect(R()*S,R()*S,s,s);}
    g.lineCap='round';for(let i=0;i<9;i++){let x=S*0.1+R()*S*0.8,y=S*0.1+R()*S*0.8,a=R()*6.28;g.strokeStyle='rgba(12,12,12,0.75)';g.lineWidth=0.8+R()*1.2;g.beginPath();g.moveTo(x,y);
      for(let k=0;k<18;k++){a+=(R()-0.5)*1.1;x+=Math.cos(a)*5;y+=Math.sin(a)*5;g.lineTo(x,y);}g.stroke();}
    grain(g,S,16,R);},{seed:21});
  const setts=OW.tex(512,(g,S,R)=>{g.fillStyle='#3a3732';g.fillRect(0,0,S,S);const rows=20,rh=S/rows;
    for(let r=0;r<rows;r++)row(S,R,0.035,0.06,(x,w)=>{const v=120+R()*75,b=R()*14;g.fillStyle=rgb(v+b,v+b*0.5,v-b*0.4);rrect(g,x+2,r*rh+2,w-4,rh-4,4);g.fill();
      const hl=g.createRadialGradient(x+w*0.4,r*rh+rh*0.35,1,x+w*0.5,r*rh+rh*0.5,w*0.7);hl.addColorStop(0,'rgba(255,255,255,0.16)');hl.addColorStop(1,'rgba(0,0,0,0.16)');g.fillStyle=hl;g.fill();});
    grain(g,S,22,R);},{seed:22});
  const gravel=OW.tex(512,(g,S,R)=>{g.fillStyle='#8a7e6a';g.fillRect(0,0,S,S);
    for(let i=0;i<9000;i++){const x=R()*S,y=R()*S,r=1.2+R()*3.2,v=105+R()*100,t=R()*18;g.fillStyle='rgba(30,24,16,0.35)';g.beginPath();g.ellipse(x+0.8,y+1,r,r*0.75,0,0,6.3);g.fill();
      g.fillStyle=rgb(v+t,v+t*0.6,v-t*0.4);g.beginPath();g.ellipse(x,y,r,r*0.75,R()*3,0,6.3);g.fill();}
    grain(g,S,18,R);},{seed:23});
  const dirt=OW.tex(512,(g,S,R)=>{g.fillStyle='#7a6248';g.fillRect(0,0,S,S);
    for(let i=0;i<60;i++){const dark=R()<0.5;blob(g,S,R()*S,R()*S,S*(0.04+R()*0.16),dark?'rgba(40,26,12,0.18)':'rgba(200,180,140,0.12)',dark?'rgba(40,26,12,0)':'rgba(200,180,140,0)');}
    for(let i=0;i<1600;i++){const v=110+R()*90;g.fillStyle=rgb(v,v*0.92,v*0.8);g.beginPath();g.ellipse(R()*S,R()*S,1+R()*2.5,1+R()*1.8,R()*3,0,6.3);g.fill();}
    for(let i=0;i<900;i++){g.fillStyle='rgba('+(60+R()*40|0)+','+(90+R()*50|0)+',40,0.55)';g.fillRect(R()*S,R()*S,1.2,3+R()*4);}
    grain(g,S,20,R);},{seed:24});
  OW._townTex={plaster,stone,wood,clay,slate,asph,setts,gravel,dirt,plasterN:OW.normalOf(plaster,2.2),slateN:OW.normalOf(slate,3),clayN:OW.normalOf(clay,3.5)};
  return OW._townTex;};

OW.town=function(W,ter,style,opts){const ST=Object.assign({},OW.STYLES.city,typeof style==='string'?OW.STYLES[style]:style||{});opts=Object.assign({tile:400},opts||{});
  const TX=OW.townTextures(),R=OW.rng(17),pick=a=>a[Math.floor(R()*a.length)],tiles=new Map(),root=new T.Group();root.name='town';const hiQ=OW.QUALITY!=='low';
  const tileOf=(x,z)=>{const k=Math.floor(x/opts.tile)+','+Math.floor(z/opts.tile);if(!tiles.has(k))tiles.set(k,{W:{P:[],N:[],C:[],U:[],A:[],B:[]},Rf:{P:[],N:[],C:[],U:[],K:[]}});return tiles.get(k);};
  const foot=[],hash=new Map(),HC=24,hk=(x,z)=>Math.floor(x/HC)+','+Math.floor(z/HC);
  const _a=new T.Vector3(),_b=new T.Vector3();
  // a quad (perimeter order) or triangle wound to face along n; extra(B) pushes the per-vertex attributes
  const face=(B,vs,n,col,uvs,extra)=>{_a.set(vs[1][0]-vs[0][0],vs[1][1]-vs[0][1],vs[1][2]-vs[0][2]);_b.set(vs[2][0]-vs[0][0],vs[2][1]-vs[0][1],vs[2][2]-vs[0][2]);_a.cross(_b);
    const flip=_a.x*n[0]+_a.y*n[1]+_a.z*n[2]<0,ord=vs.length===4?(flip?[0,3,2,0,2,1]:[0,1,2,0,2,3]):(flip?[0,2,1]:[0,1,2]);
    ord.forEach(i=>{const p=vs[i];B.P.push(p[0],p[1],p[2]);B.N.push(n[0],n[1],n[2]);B.C.push(col[0],col[1],col[2]);B.U.push(uvs[i][0],uvs[i][1]);extra(B);});};
  const wallF=(B,vs,n,col,uvs,aw,ab)=>face(B,vs,n,col,uvs,b=>{b.A.push(aw[0],aw[1],aw[2],aw[3]);b.B.push(ab[0],ab[1],ab[2],ab[3]);});
  const roofF=(B,vs,n,col,uvs,k)=>face(B,vs,n,col,uvs,b=>b.K.push(k));
  const nrm=vs=>{_a.set(vs[1][0]-vs[0][0],vs[1][1]-vs[0][1],vs[1][2]-vs[0][2]);_b.set(vs[2][0]-vs[0][0],vs[2][1]-vs[0][1],vs[2][2]-vs[0][2]);_a.cross(_b).normalize();if(_a.y<0)_a.negate();return [_a.x,_a.y,_a.z];};
  // a sloped or flat face with UVs in metres: u along the edge a→b, v away from that edge in the face's plane
  const slopeUV=(vs,a,b)=>{const ex=b[0]-a[0],ey=b[1]-a[1],ez=b[2]-a[2],l=Math.hypot(ex,ey,ez)||1;return vs.map(p=>{const dx=p[0]-a[0],dy=p[1]-a[1],dz=p[2]-a[2],u=(dx*ex+dy*ey+dz*ez)/l;return [u,Math.sqrt(Math.max(0,dx*dx+dy*dy+dz*dz-u*u))];});};
  // a box for small parts on the walls buffer (kind: 1 plaster, 2 wood, 4 flowers, 5 paint): centre x,z at y0..y1, along unit (dx,dz)
  const boxW=(B,x,z,dx,dz,hl,hd,y0,y1,col,kind,bottom)=>{const ex=dx*hl,ez=dz*hl,nx=dz*hd,nz=-dx*hd,c=[[x-ex-nx,z-ez-nz],[x+ex-nx,z+ez-nz],[x+ex+nx,z+ez+nz],[x-ex+nx,z-ez+nz]];
    const aw=[0,-99,99,0],ab=[-9,0,kind,0];
    for(let i=0;i<4;i++){const p=c[i],q=c[(i+1)%4],L=Math.hypot(q[0]-p[0],q[1]-p[1])||1;wallF(B,[[p[0],y0,p[1]],[q[0],y0,q[1]],[q[0],y1,q[1]],[p[0],y1,p[1]]],[(q[1]-p[1])/L,0,-(q[0]-p[0])/L],col,[[0,y0],[L,y0],[L,y1],[0,y1]],aw,ab);}
    wallF(B,c.map(p=>[p[0],y1,p[1]]),[0,1,0],col,c.map(p=>[p[0],p[1]]),aw,ab);if(bottom)wallF(B,c.map(p=>[p[0],y0,p[1]]),[0,-1,0],col,c.map(p=>[p[0],p[1]]),aw,ab);};
  const roofDefault=ST.roof==='clay'?0:1,fasc=OW.linArr(ST.fascia),soffK=ST.soffit==='wood'?6:4,wood=[1,1,1],dk=OW.linArr(0x2a2826);
  W.buildings.forEach((b,bi)=>{const [h,pitched,wc,rc,church,flat]=b,lv=b[6]||0,bk=b[7]||0,shape=b[8]||0,wm=b[9]||0,rm=b[10]||0,pts=[];
    for(let i=0;i<flat.length;i+=2)pts.push([flat[i],flat[i+1]]);if(pts.length<3)return;
    {let s2=0;for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];s2+=p[0]*q[1]-q[0]*p[1];}if(s2<0)pts.reverse();}   // clockwise from above: wall normals face out
    let g0=1e9,g1=-1e9,cx=0,cz=0;pts.forEach(p=>{const y=ter.heightAt(p[0],p[1]);g0=Math.min(g0,y);g1=Math.max(g1,y);cx+=p[0];cz+=p[1];});cx/=pts.length;cz/=pts.length;
    const wet=pts.filter(p=>ter.isWater(p[0],p[1])).length/pts.length;   // over the water: a timber boathouse on the lake
    let area=0;for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];area+=p[0]*q[1]-q[0]*p[1];}area=Math.abs(area)/2;
    const shed=bk===3||wet>=0.5,isPitched=shape===1||shape===2||shape===4||(shape!==3&&pitched&&area<900);
    const st=ST.storey,ns=Math.max(1,lv||Math.round((h-(isPitched?2.4:0.8))/st)),base=g0-0.3,f0=g1-base+(shed?0.05:0.3),topR=f0+ns*st+(shed?0.1:0.35),top=base+topR;
    const tint=OW.linArr(wc>=0?wc:pick(ST.walls)),roofc=OW.linArr(rc>=0?rc:pick(ST.roofs)),seed=bi%997+1,T0=tileOf(cx,cz);
    const wk=wm===2||wet>=0.5||(shed&&ST.timber>0&&R()<0.7)?2:wm===3||wm===4?3:0;
    const flags=(R()<ST.shutters&&!shed?1:0)+(R()<ST.quoins?2:0)+(R()<ST.bands&&ns>1?4:0)+(R()<ST.timber&&ns>1&&!wk?8:0)+(shed||bk===4?16:0);
    // walls: the door goes on the longest wall that faces downhill (or the longest)
    const dn=ter.normalAt(cx,cz,_b),dd=Math.hypot(dn.x,dn.z)>0.02?[dn.x,dn.z]:[0,0];let best=-1,bs=-1e9;
    const edges=pts.map((p,i)=>{const q=pts[(i+1)%pts.length],L=Math.hypot(q[0]-p[0],q[1]-p[1])||1e-6,n=[(q[1]-p[1])/L,0,-(q[0]-p[0])/L];return {p,q,L,n,dx:(q[0]-p[0])/L,dz:(q[1]-p[1])/L};});
    edges.forEach((e,i)=>{const s=e.L*(1+1.5*(e.n[0]*dd[0]+e.n[2]*dd[1])/Math.max(1e-3,Math.hypot(dd[0],dd[1])||1));if(e.L>2.4&&s>bs){bs=s;best=i;}});
    edges.forEach((e,i)=>{if(e.L<0.05)return;const {p,q,L,n}=e,nb=Math.max(1,Math.floor(L/ST.bay+0.5)),door=i===best&&!shed?Math.floor(nb/2):-9;
      wallF(T0.W,[[p[0],base,p[1]],[q[0],base,q[1]],[q[0],top,q[1]],[p[0],top,p[1]]],n,tint,[[0,0],[L,0],[L,topR],[0,topR]],[seed,f0,topR,L],[door,flags,wk,ns]);});
    // ---- roof ----
    let ax=edges.reduce((m,e)=>e.L>m.L?e:m,edges[0]);let mnU=1e9,mxU=-1e9,mnV=1e9,mxV=-1e9;const ux=ax.dx,uz=ax.dz;
    pts.forEach(p=>{const u=p[0]*ux+p[1]*uz,v=-p[0]*uz+p[1]*ux;mnU=Math.min(mnU,u);mxU=Math.max(mxU,u);mnV=Math.min(mnV,v);mxV=Math.max(mxV,v);});
    const fill=area/((mxU-mnU)*(mxV-mnV)),at=(u,v,y)=>[u*ux-v*uz,y,u*uz+v*ux],th=0.2,o=ST.eave*(shed?0.6:1),og=ST.verge*(shed?0.6:1);
    const rk=church?2:rm===1?0:rm===2?1:rm===3?2:roofDefault,rc2=church&&rc<0?OW.linArr(0x4f6a5e):roofc;
    let ridge=null;
    if(!isPitched){// flat: membrane with a parapet and coping
      const pr=0.7,cp=OW.linArr(0xb8b4ac);edges.forEach(e=>{const {p,q,L,n}=e;if(L<0.05)return;const inN=[-n[0],0,-n[2]];
        wallF(T0.W,[[p[0],top,p[1]],[q[0],top,q[1]],[q[0],top+pr,q[1]],[p[0],top+pr,p[1]]],n,tint,[[0,topR],[L,topR],[L,topR+pr],[0,topR+pr]],[seed,f0,topR+pr,L],[-9,0,1,ns]);
        const ix=-n[0]*0.25,iz=-n[2]*0.25;wallF(T0.W,[[p[0]+ix,top,p[1]+iz],[q[0]+ix,top,q[1]+iz],[q[0]+ix,top+pr,q[1]+iz],[p[0]+ix,top+pr,p[1]+iz]],inN,tint,[[0,topR],[L,topR],[L,topR+pr],[0,topR+pr]],[seed,f0,topR+pr,L],[-9,0,1,ns]);
        const c4=[[p[0],top+pr,p[1]],[q[0],top+pr,q[1]],[q[0]+ix,top+pr,q[1]+iz],[p[0]+ix,top+pr,p[1]+iz]];roofF(T0.Rf,c4,[0,1,0],cp,c4.map(v=>[v[0],v[2]]),4);});
      const sh=pts.map(p=>new T.Vector2(p[0],p[1])),tr=T.ShapeUtils.triangulateShape(sh,[]);tr.forEach(t=>{const vs=[t[0],t[1],t[2]].map(k=>[sh[k].x,top+0.05,sh[k].y]);roofF(T0.Rf,vs,[0,1,0],OW.linArr(0x8a8782),vs.map(v=>[v[0],v[2]]),3);});}
    else if(fill>0.8&&pts.length<=8&&shape!==4){const u0=mnU,u1=mxU,v0=mnV,v1=mxV,vm=(v0+v1)/2,hd=(v1-v0)/2,pit=ST.pitch*(shed?0.8:1),rh=Math.min(hd*pit,7),yE=top-o*pit,yR=top+rh;
      const hipR=shape===2||(shape!==1&&R()<ST.hip);
      if(!hipR){// gable: two slopes, fascia, soffits, verge boards, ridge cap, gable walls
        const A=at(u0-og,v0-o,yE),B=at(u1+og,v0-o,yE),C=at(u1+og,v1+o,yE),D=at(u0-og,v1+o,yE),E=at(u0-og,vm,yR),F=at(u1+og,vm,yR);
        [[A,B,F,E],[C,D,E,F]].forEach(vs=>roofF(T0.Rf,vs,nrm(vs),rc2,slopeUV(vs,vs[0],vs[1]),rk));
        [[A,B,-1],[C,D,1]].forEach(([P,Q,s])=>{const n=at(0,s,0);n[1]=0;const vs=[P,Q,[Q[0],Q[1]-th,Q[2]],[P[0],P[1]-th,P[2]]];roofF(T0.Rf,vs,n,fasc,slopeUV(vs,P,Q),4);
          const vw=s<0?v0:v1,so=[[P[0],P[1]-th,P[2]],[Q[0],Q[1]-th,Q[2]],at(u1+og,vw,top-th),at(u0-og,vw,top-th)];roofF(T0.Rf,so,[0,-1,0],wood,slopeUV(so,so[0],so[1]),soffK);});
        [[u0-og,-1],[u1+og,1]].forEach(([uu,s])=>{const n=[ux*s,0,uz*s];[[v0-o,vm],[v1+o,vm]].forEach(([va,vb])=>{const P=at(uu,va,yE),Q=at(uu,vb,yR),vs=[P,Q,[Q[0],Q[1]-th,Q[2]],[P[0],P[1]-th,P[2]]];roofF(T0.Rf,vs,n,fasc,slopeUV(vs,P,Q),4);
            const ui=s<0?u0:u1,so=[[P[0],P[1]-th,P[2]],[Q[0],Q[1]-th,Q[2]],at(ui,vb,yR-th),at(ui,va,yE-th)];roofF(T0.Rf,so,[0,-1,0],wood,slopeUV(so,so[0],so[1]),soffK);});
          // the gable wall up to the ridge (timber on alpine houses with timber tops, plaster otherwise)
          const ui=s<0?u0:u1,g=[at(ui,v0,top),at(ui,v1,top),at(ui,vm,yR-th)],gk=(flags&8)||wk===2?2:wk===3?3:1;wallF(T0.W,g,n,gk===2?wood:tint,g.map(p=>[(p[0]-g[0][0])*-uz*s+(p[2]-g[0][2])*ux*s,p[1]-base]),[seed,f0,yR-base,2*hd],[-9,flags,gk,ns]);});
        const rp=0.17;[[-1],[1]].forEach(([s])=>{const vs=[at(u0-og,vm+s*rp,yR-rp*pit+0.05),at(u1+og,vm+s*rp,yR-rp*pit+0.05),at(u1+og,vm,yR+0.09),at(u0-og,vm,yR+0.09)];roofF(T0.Rf,vs,nrm(vs),rc2,slopeUV(vs,vs[0],vs[1]),5);});
        ridge={u0,u1,vm,hd,yR,pit,top};}
      else{// hip on the oriented box
        const sw=(u1-u0)>=(v1-v0),hu=(u1-u0)/2+o,hv=(v1-v0)/2+o,cu=(u0+u1)/2,cv=vm,rr=sw?hu-hv:hv-hu,rh2=Math.min(Math.min(hu,hv)*pit,7),yR2=yE+rh2;
        const c1=at(cu-hu,cv-hv,yE),c2=at(cu+hu,cv-hv,yE),c3=at(cu+hu,cv+hv,yE),c4=at(cu-hu,cv+hv,yE),r1=sw?at(cu-rr,cv,yR2):at(cu,cv-rr,yR2),r2=sw?at(cu+rr,cv,yR2):at(cu,cv+rr,yR2);
        const fs=sw?[[c1,c2,r2,r1],[c3,c4,r1,r2],[c2,c3,r2],[c4,c1,r1]]:[[c2,c3,r2,r1],[c4,c1,r1,r2],[c1,c2,r1],[c3,c4,r2]];
        fs.forEach(vs=>{roofF(T0.Rf,vs,nrm(vs),rc2,slopeUV(vs,vs[0],vs[1]),rk);const P=vs[0],Q=vs[1],m=[(P[0]+Q[0])/2-cx,(P[2]+Q[2])/2-cz],l=Math.hypot(m[0],m[1])||1;
          const fv=[P,Q,[Q[0],Q[1]-th,Q[2]],[P[0],P[1]-th,P[2]]];roofF(T0.Rf,fv,[m[0]/l,0,m[1]/l],fasc,slopeUV(fv,P,Q),4);});
        const so=[c1,c2,c3,c4].map(p=>[p[0],p[1]-th,p[2]]),inner=[at(u0,v0,top-th),at(u1,v0,top-th),at(u1,v1,top-th),at(u0,v1,top-th)];
        for(let i=0;i<4;i++){const vs=[so[i],so[(i+1)%4],inner[(i+1)%4],inner[i]];roofF(T0.Rf,vs,[0,-1,0],wood,slopeUV(vs,vs[0],vs[1]),soffK);}
        ridge={u0:sw?cu-rr:cu,u1:sw?cu+rr:cu,vm,hd,yR:yR2,pit,top};}}
    else{// hip to the centroid (irregular footprints and pyramids)
      const rh=Math.min(Math.sqrt(area)*(shape===4?0.6:0.3)*ST.pitch/0.6,8),pit=ST.pitch,yE=top-o*pit*0.7,ap=[cx,top+rh,cz],ev=pts.map(p=>{const d=Math.hypot(p[0]-cx,p[1]-cz)||1;return [p[0]+(p[0]-cx)/d*o,yE,p[1]+(p[1]-cz)/d*o];});
      for(let i=0;i<pts.length;i++){const P=ev[i],Q=ev[(i+1)%pts.length],vs=[P,Q,ap];roofF(T0.Rf,vs,nrm(vs),rc2,slopeUV(vs,P,Q),rk);const n=edges[i].n;
        const fv=[P,Q,[Q[0],Q[1]-th,Q[2]],[P[0],P[1]-th,P[2]]];roofF(T0.Rf,fv,n,fasc,slopeUV(fv,P,Q),4);
        const p=pts[i],q=pts[(i+1)%pts.length],so=[[P[0],P[1]-th,P[2]],[Q[0],Q[1]-th,Q[2]],[q[0],top-th,q[1]],[p[0],top-th,p[1]]];roofF(T0.Rf,so,[0,-1,0],wood,slopeUV(so,so[0],so[1]),soffK);}}
    // chimney on the slope near the ridge
    if(ridge&&!shed&&area>40&&R()<0.6&&ridge.u1-ridge.u0>2){const u=ridge.u0+(ridge.u1-ridge.u0)*(0.2+0.6*R()),v=ridge.vm+(R()<0.5?-1:1)*Math.min(ridge.hd*0.35,1.4),ys=ridge.top+(ridge.yR-ridge.top)*(1-Math.abs(v-ridge.vm)/ridge.hd),c=at(u,v,0);
      boxW(T0.W,c[0],c[2],ux,uz,0.3,0.3,ys-0.6,ridge.yR+0.75,tint,1);boxW(T0.W,c[0],c[2],ux,uz,0.38,0.38,ridge.yR+0.75,ridge.yR+0.86,dk,5,true);}
    // church tower and spire
    if(church){const s=Math.min(5.5,Math.sqrt(area)*0.32),sx=pts[0][0]*0.7+cx*0.3,sz=pts[0][1]*0.7+cz*0.3,ty=top+Math.max(6,h*0.8),sp=ty+s*2.6,c4=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b2])=>[sx+(a*ux-b2*uz)*s/2,sz+(a*uz+b2*ux)*s/2]);
      for(let i=0;i<4;i++){const p=c4[i],q=c4[(i+1)%4],n=[(q[1]-p[1])/s,0,-(q[0]-p[0])/s];
        wallF(T0.W,[[p[0],base,p[1]],[q[0],base,q[1]],[q[0],ty,q[1]],[p[0],ty,p[1]]],n,tint,[[0,0],[s,0],[s,ty-base],[0,ty-base]],[seed,f0,ty-base,s],[-9,(flags&6)|16,0,Math.floor((ty-base-f0)/st)]);
        const vs=[[p[0],ty,p[1]],[q[0],ty,q[1]],[sx,sp,sz]];roofF(T0.Rf,vs,nrm(vs),rc2,slopeUV(vs,vs[0],vs[1]),rk===0?1:rk);}}
    // alpine balconies (with flower boxes on the rail) on the downhill wall; flower boxes under upper windows
    const balc={};
    if(hiQ&&ST.balconies&&ns>=2&&!shed&&!church&&wk!==3&&R()<ST.balconies&&best>=0&&edges[best].L>=4){const e=edges[best];
      for(let s=1;s<Math.min(ns,3);s++){if(s>1&&R()<0.5)break;balc[s]=true;const Lb=Math.min(e.L-0.8,Math.max(2.8,e.L*0.75)),mu=e.L/2,y=base+f0+s*st-0.12,dep=1.05,
          cx2=e.p[0]+e.dx*mu+e.n[0]*dep/2,cz2=e.p[1]+e.dz*mu+e.n[2]*dep/2;
        boxW(T0.W,cx2,cz2,e.dx,e.dz,Lb/2,dep/2,y,y+0.16,wood,2,true);
        const fx=e.p[0]+e.dx*mu+e.n[0]*(dep-0.03),fz=e.p[1]+e.dz*mu+e.n[2]*(dep-0.03);boxW(T0.W,fx,fz,e.dx,e.dz,Lb/2,0.03,y+0.16,y+1.05,wood,2);
        [-1,1].forEach(sd=>{const ex=e.p[0]+e.dx*(mu+sd*(Lb/2-0.03))+e.n[0]*dep/2,ez=e.p[1]+e.dz*(mu+sd*(Lb/2-0.03))+e.n[2]*dep/2;boxW(T0.W,ex,ez,e.n[0],e.n[2],dep/2,0.03,y+0.16,y+1.05,wood,2);});
        if(R()<0.8){const bx=e.p[0]+e.dx*mu+e.n[0]*(dep+0.1),bz=e.p[1]+e.dz*mu+e.n[2]*(dep+0.1);boxW(T0.W,bx,bz,e.dx,e.dz,Lb/2-0.1,0.12,y+0.82,y+1.02,wood,2,true);boxW(T0.W,bx,bz,e.dx,e.dz,Lb/2-0.06,0.16,y+1.02,y+1.28,OW.linArr(0xffffff),4);}}}
    if(hiQ&&ST.flowers&&!shed&&!church&&wk!==3)edges.forEach((e,i)=>{if(e.L<2.4)return;const nb=Math.max(1,Math.floor(e.L/ST.bay+0.5)),bw=e.L/nb,ww=Math.min(ST.win[0],bw*0.6);
      for(let s=1;s<ns;s++){if(i===best&&balc[s])continue;for(let k=0;k<nb;k++){if(R()>ST.flowers)continue;const u=(k+0.5)*bw,y=base+f0+s*st+ST.win[2]-0.1,x=e.p[0]+e.dx*u+e.n[0]*0.14,z=e.p[1]+e.dz*u+e.n[2]*0.14;
        boxW(T0.W,x,z,e.dx,e.dz,ww/2+0.12,0.12,y-0.2,y,wood,2,true);boxW(T0.W,x,z,e.dx,e.dz,ww/2+0.16,0.16,y,y+0.24,OW.linArr(0xffffff),4);}}});
    const rec={pts,cx,cz,r:0};pts.forEach(p=>rec.r=Math.max(rec.r,Math.hypot(p[0]-cx,p[1]-cz)));foot.push(rec);
    for(let x=Math.floor((cx-rec.r)/HC);x<=Math.floor((cx+rec.r)/HC);x++)for(let z=Math.floor((cz-rec.r)/HC);z<=Math.floor((cz+rec.r)/HC);z++){const k=x+','+z;if(!hash.has(k))hash.set(k,[]);hash.get(k).push(rec);}});
  // ---- materials ----
  const SKY=OW.skyParts?OW.skyParts.sm.uniforms:{top:{value:new T.Color(0x6a9ad0)},hor:{value:new T.Color(0xc8dcee)},gnd:{value:new T.Color(0x807060)}},U2={uNight:{value:0}};
  const sh3=ST.shutter.concat(ST.shutter,ST.shutter).slice(0,3).map(c=>OW.lin(c));
  TX.plasterN.repeat.set(1/3,1/3);
  const wallMat=new T.MeshStandardMaterial({vertexColors:true,roughness:0.9,normalMap:TX.plasterN,normalScale:new T.Vector2(0.55,0.55)});
  wallMat.onBeforeCompile=sh=>{Object.assign(sh.uniforms,{uNight:U2.uNight,uZen:SKY.top,uHor:SKY.hor,uGnd:SKY.gnd,tPl:{value:TX.plaster},tSt:{value:TX.stone},tWd:{value:TX.wood},
      uSt:{value:ST.storey},uBay:{value:ST.bay},uWin:{value:new T.Vector3(...ST.win)},uFrame:{value:OW.lin(ST.frame)},uSur:{value:OW.lin(ST.sur)},uSurr:{value:ST.surround},
      uSh0:{value:sh3[0]},uSh1:{value:sh3[1]},uSh2:{value:sh3[2]}});
    sh.vertexShader='attribute vec4 aW;\nattribute vec4 aB;\nvarying vec4 vW;\nvarying vec4 vB;\nvarying vec2 vF;\nvarying vec3 vWP;\nvarying vec3 vWN;\n'+sh.vertexShader
      .replace('#include <project_vertex>','#include <project_vertex>\nvW=aW;vB=aB;vF=uv;vWP=(modelMatrix*vec4(transformed,1.0)).xyz;vWN=normalize(mat3(modelMatrix)*objectNormal);');
    sh.fragmentShader='uniform float uNight,uSt,uBay,uSurr;uniform vec3 uZen,uHor,uGnd,uWin,uFrame,uSur,uSh0,uSh1,uSh2;uniform sampler2D tPl,tSt,tWd;\nvarying vec4 vW;\nvarying vec4 vB;\nvarying vec2 vF;\nvarying vec3 vWP;\nvarying vec3 vWN;\n'+
      'float h31(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}\nvec3 s2l(vec3 c){return c*c*(0.3+0.7*c);}\n'+sh.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\nfloat wRo=0.9,wFl=0.0;vec3 wEm=vec3(0.0);\n{'+
        'vec3 tint=diffuseColor.rgb;float u=vF.x,v=vF.y,seed=floor(vW.x+0.5),f0=vW.y,top=vW.z,L=vW.w,door=floor(vB.x+0.5),flags=floor(vB.y+0.5),kind=floor(vB.z+0.5),ns=floor(vB.w+0.5),hs=fract(sin(seed*12.9898)*43758.5453);\n'+
        'vec3 pl=texture2D(tPl,vec2(u,v)/3.0).rgb;float streak=texture2D(tPl,vec2(u*0.21+seed,v*0.03)).g;\n'+
        'vec3 col=tint*(0.5+0.55*pl.g)*(0.86+0.2*streak);\n'+
        'if(kind>1.5&&kind<2.5){col=s2l(texture2D(tWd,vec2(u,v)/2.4).rgb)*tint*1.7;wRo=0.8;}\n'+
        'else if(kind>2.5&&kind<3.5){col=s2l(texture2D(tSt,vec2(u,v)/2.4).rgb)*mix(vec3(1.0),tint,0.6)*0.85;wRo=0.86;}\n'+
        'else if(kind>3.5&&kind<4.5){vec2 fp=vec2(u+vWP.y*0.7,v)*7.0;float n=texture2D(tPl,fp*0.37).g,n2=texture2D(tPl,fp*0.11+0.3).g,cell=h31(vec3(floor(fp),seed));\n'+
        '  float fh=h31(floor(vWP*0.4)),bl=step(0.55,cell)*smoothstep(0.42,0.2,length(fract(fp)-0.5));\n'+
        '  vec3 pet=fh<0.45?vec3(0.55,0.02,0.03):fh<0.7?vec3(0.7,0.12,0.3):fh<0.85?vec3(0.8,0.78,0.74):vec3(0.85,0.3,0.03);\n'+
        '  col=mix(vec3(0.035,0.085,0.018)*(0.5+1.1*n2),pet*(0.6+0.6*n),bl);wRo=0.75;wFl=0.5;}\n'+
        'else if(kind>4.5&&kind<5.5){col=tint;wRo=0.6;wFl=1.0;}\n'+
        'if(kind<0.5){\n'+
        ' if(v<f0-0.05){col=s2l(texture2D(tSt,vec2(u,v)/2.4).rgb)*0.8;wRo=0.88;}\n'+
        ' {float fs=floor((v-f0)/uSt);\n'+
        '  if(mod(floor(flags/8.0),2.0)>0.5&&fs>=max(1.0,ns-1.0)){col=s2l(texture2D(tWd,vec2(u,v)/2.4).rgb)*1.7;wRo=0.8;}\n'+
        '  float nb=max(1.0,floor(L/uBay+0.5)),bw=L/nb,bx=floor(u/bw),cu=u-(bx+0.5)*bw,cv=v-f0-fs*uSt,few=mod(floor(flags/16.0),2.0);\n'+
        '  bool isDoor=abs(fs)<0.5&&abs(bx-door)<0.5;vec2 hw=vec2(min(uWin.x,bw*0.62),uWin.y)*0.5;float sill=fs<0.5?uWin.z+0.12:uWin.z;\n'+
        '  if(isDoor){hw=vec2(0.55,1.08);sill=0.02;}if(few>0.5&&!isDoor){hw*=vec2(0.8,0.6);sill+=0.35;}\n'+
        '  bool has=L>2.4&&fs<ns&&v<top-0.3&&(fs>-0.5||f0+fs*uSt>0.4)&&(few<0.5||mod(bx,2.0)<0.5||isDoor);\n'+
        '  if(has){vec2 p=vec2(cu,cv-sill-hw.y);vec3 V=normalize(cameraPosition-vWP),n=normalize(vWN),tg=vec3(-n.z,0.0,n.x);\n'+
        '   float vn=max(dot(V,n),0.12);vec2 vd=vec2(dot(V,tg),V.y)/vn;vec2 q=p-vd*(isDoor?0.16:0.2);\n'+
        '   if(abs(p.x)<hw.x&&abs(p.y)<hw.y){wFl=1.0;\n'+
        '    if(abs(q.x)<hw.x&&abs(q.y)<hw.y){\n'+
        '     if(isDoor){vec3 wd=s2l(texture2D(tWd,q*0.45+vec2(hs,0.0)).rgb)*1.4;float pan=step(0.1,hw.x-abs(q.x))*step(0.1,hw.y-abs(q.y))*step(0.07,abs(q.y-0.2))*step(0.05,abs(q.x));\n'+
        '      col=wd*1.5*(0.7+0.3*pan)*(hs<0.5?vec3(1.0):vec3(0.75,0.95,0.85));wRo=0.6;}\n'+
        '     else{float fw=0.065;bool fr=abs(q.x)>hw.x-fw||abs(q.y)>hw.y-fw||abs(q.x)<0.03||abs(q.y-hw.y*0.32)<0.03;\n'+
        '      if(fr){col=uFrame*(0.8+0.2*smoothstep(-hw.y,hw.y,q.y));wRo=0.5;}\n'+
        '      else{vec3 Rf=reflect(-V,n);float fres=0.06+0.94*pow(1.0-vn,5.0);vec3 sky=mix(uHor,uZen,smoothstep(0.0,0.6,Rf.y));sky=mix(uGnd*0.35,sky,smoothstep(0.0,0.09,Rf.y));\n'+
        '       float wh=h31(vec3(bx,fs,seed));vec3 inr=vec3(0.022,0.024,0.027)*(1.0+0.8*smoothstep(hw.y,-hw.y,q.y));\n'+
        '       float cur=step(0.35,wh)*smoothstep(hw.x*0.42,hw.x*0.62,abs(q.x));float lace=step(0.72,wh)*step(hw.y*0.32,q.y);\n'+
        '       inr=mix(inr,vec3(0.26,0.24,0.2),max(cur,lace*0.55));col=mix(inr,sky,0.15+0.75*fres);wRo=0.05;\n'+
        '       wEm=vec3(1.0,0.68,0.38)*step(0.5,wh)*uNight*(0.85+0.5*cur)*(0.7+0.3*smoothstep(-hw.y,hw.y,q.y));}}}\n'+
        '    else{float sd=abs(q.x)-hw.x,tb=abs(q.y)-hw.y;col=tint*(0.5+0.45*pl.g)*(sd>tb?0.66:(q.y>0.0?0.42:1.0));wRo=0.9;}}\n'+
        '   else{bool shu=mod(flags,2.0)>0.5&&!isDoor&&abs(p.y)<hw.y+0.03&&abs(p.x)>hw.x+0.04&&abs(p.x)<hw.x*2.0+0.06;\n'+
        '    if(shu){float m3=mod(floor(hs*3.0),3.0);vec3 sc=m3<0.5?uSh0:m3<1.5?uSh1:uSh2;float lx=abs(p.x)-hw.x-0.04,lw=hw.x+0.02;bool rim=lx<0.05||lx>lw-0.05||abs(p.y)>hw.y-0.03;\n'+
        '     col=sc*(rim?1.05:0.72+0.32*step(0.45,fract(p.y*12.0)))*(0.9+0.1*pl.g);wRo=0.55;wFl=0.6;}\n'+
        '    else if(uSurr>0.5&&abs(p.x)<hw.x+0.13&&abs(p.y)<hw.y+0.13){col=uSur*(0.62+0.4*pl.g)*(abs(p.x)>hw.x+0.1||abs(p.y)>hw.y+0.1?0.85:1.0);wRo=0.8;}\n'+
        '    if(!isDoor&&abs(p.x)<hw.x+0.17){if(p.y<-hw.y&&p.y>-hw.y-0.09){col=uSur*(0.78+0.25*pl.g);wRo=0.7;}else if(p.y<=-hw.y-0.09&&p.y>-hw.y-0.17)col*=0.55;}\n'+
        '    if(!isDoor&&abs(p.x)<hw.x*0.9&&p.y<-hw.y-0.17)col*=1.0-0.16*(1.0-smoothstep(0.0,1.5,-hw.y-0.17-p.y))*smoothstep(0.3,0.8,streak);}}\n'+
        '  if(mod(floor(flags/4.0),2.0)>0.5&&fs>0.5&&abs(cv)<0.12)col=uSur*(0.66+0.36*pl.g)*(cv<-0.08?0.75:1.0);\n'+
        '  if(mod(floor(flags/2.0),2.0)>0.5&&(u<0.62||u>L-0.62)){float qb=floor(v/0.36);if(mod(qb,2.0)<0.5||u<0.4||u>L-0.4)col=uSur*(0.6+0.4*pl.g)*(fract(v/0.36)<0.07?0.72:1.0);}}\n'+
        ' col*=mix(0.62,1.0,smoothstep(0.0,1.5,v))*mix(0.78,1.0,smoothstep(0.0,0.8,top-v));}\n'+
        'diffuseColor.rgb=col;}')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=wRo;')
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=normalize(mix(normal,geometryNormal,wFl));')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=wEm*1.8;');};
  wallMat.customProgramCacheKey=()=>'owFacade2';
  const rN=roofDefault===0?TX.clayN:TX.slateN;rN.repeat.set(roofDefault===0?1/1.6:1/1.2,roofDefault===0?1/1.6:1/1.2);
  const roofMat=new T.MeshStandardMaterial({vertexColors:true,roughness:0.8,normalMap:rN,normalScale:new T.Vector2(0.8,0.8)});
  roofMat.onBeforeCompile=sh=>{Object.assign(sh.uniforms,{tCl:{value:TX.clay},tSl:{value:TX.slate},tWd:{value:TX.wood},tPl:{value:TX.plaster},uMoss:{value:ST.moss}});
    sh.vertexShader='attribute float aK;\nvarying float vK;\nvarying vec2 vF;\nvarying vec3 vWP;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvK=aK;vF=uv;vWP=(modelMatrix*vec4(transformed,1.0)).xyz;');
    sh.fragmentShader='uniform sampler2D tCl,tSl,tWd,tPl;uniform float uMoss;\nvec3 s2l(vec3 c){return c*c*(0.3+0.7*c);}\nvarying float vK;\nvarying vec2 vF;\nvarying vec3 vWP;\n'+sh.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\nfloat rRo=0.78,rFl=0.0;{vec3 tint=diffuseColor.rgb,col;float k=floor(vK+0.5),big=texture2D(tPl,vWP.xz/37.0).g;\n'+
        'if(k<0.5)col=tint*s2l(texture2D(tCl,vF/1.6).rgb)*1.6;\n'+
        'else if(k<1.5)col=tint*s2l(texture2D(tSl,vF/1.2).rgb)*2.1;\n'+
        'else if(k<2.5){float s=fract(vF.x/0.5);col=tint*(s<0.05?1.3:s<0.1?0.7:1.0)*(0.9+0.15*texture2D(tPl,vF*vec2(0.3,0.05)).g);rRo=0.4;}\n'+
        'else if(k<3.5){col=tint*(0.55+0.6*texture2D(tPl,vF*0.7).g);rRo=0.95;rFl=1.0;}\n'+
        'else if(k<4.5){col=tint;rRo=0.6;rFl=1.0;}\n'+
        'else if(k<5.5){col=tint*0.75*(fract(vF.x/0.42)<0.08?0.6:1.0);rFl=0.7;}\n'+
        'else{col=s2l(texture2D(tWd,vF.yx/2.4).rgb)*1.7;rRo=0.8;rFl=0.6;}\n'+
        'if(k<1.5){float e=1.0-smoothstep(0.0,1.6,vF.y),mn=texture2D(tPl,vF*0.23).g;col*=(0.82+0.3*big)*(1.0-0.22*e*mn);col=mix(col,vec3(0.07,0.09,0.03),uMoss*smoothstep(0.55,0.85,mn)*0.45);}\n'+
        'diffuseColor.rgb=col;}')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=rRo;')
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=normalize(mix(normal,geometryNormal,rFl));');};
  roofMat.customProgramCacheKey=()=>'owRoof2';
  tiles.forEach(t=>{const mk=(B,m,wall)=>{if(!B.P.length)return null;const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(B.P,3));g.setAttribute('normal',new T.Float32BufferAttribute(B.N,3));
      g.setAttribute('color',new T.Float32BufferAttribute(B.C,3));g.setAttribute('uv',new T.Float32BufferAttribute(B.U,2));
      if(wall){g.setAttribute('aW',new T.Float32BufferAttribute(B.A,4));g.setAttribute('aB',new T.Float32BufferAttribute(B.B,4));}else g.setAttribute('aK',new T.Float32BufferAttribute(B.K,1));g.computeBoundingSphere();
      const me=new T.Mesh(g,m);me.castShadow=true;me.receiveShadow=true;root.add(me);return me;};
    const ms=[mk(t.W,wallMat,true),mk(t.Rf,roofMat,false)].filter(Boolean);if(ms.length)buildShadowProxy(root,ms);});
  OW.casters(root);OW.scene.add(root);OW.onLate(()=>{U2.uNight.value=OW.night;});
  // collision: push a point (x,z in pos) out of any footprint it is inside or within r of
  const collide=(pos,r)=>{const L=hash.get(hk(pos.x,pos.z));if(!L)return false;let hit=false;
    for(const f of L){if(Math.hypot(pos.x-f.cx,pos.z-f.cz)>f.r+r)continue;const p=f.pts;let inside=false,bd=1e9,bx=0,bz=0;
      for(let i=0,j=p.length-1;i<p.length;j=i++){const [xi,zi]=p[i],[xj,zj]=p[j];if((zi>pos.z)!==(zj>pos.z)&&pos.x<(xj-xi)*(pos.z-zi)/(zj-zi)+xi)inside=!inside;
        const ex=xi-xj,ez=zi-zj,L2=ex*ex+ez*ez||1,t=Math.max(0,Math.min(1,((pos.x-xj)*ex+(pos.z-zj)*ez)/L2)),qx=xj+ex*t,qz=zj+ez*t,d=Math.hypot(pos.x-qx,pos.z-qz);if(d<bd){bd=d;bx=qx;bz=qz;}}
      if(inside||bd<r){const dx=pos.x-bx,dz=pos.z-bz,l=Math.hypot(dx,dz)||1;if(inside){pos.x=bx-dx/l*r;pos.z=bz-dz/l*r;}else{pos.x=bx+dx/l*r;pos.z=bz+dz/l*r;}hit=true;}}return hit;};
  const occupied=(x,z,r)=>{const L=hash.get(hk(x,z));if(!L)return false;return L.some(f=>Math.hypot(x-f.cx,z-f.cz)<f.r+r);};
  return {root,collide,occupied,count:foot.length,style:ST};};
