// ===================== world streaming: detail tiles near, massing chunks far =====================
// Tiles (400 m) inside `near` of the player build at full detail, a slice per frame within a time budget, so walking
// never hitches: streets first (ground, carriageway, pavements, kerbs, markings, bridges, rail), then buildings in
// batches into one wall and one roof mesh (plus one shadow proxy), then props. Beyond that the whole city out to `far`
// is massing: 4 x 4-tile chunks of simplified buildings in the same façade shader, built a tile at a time. A tile's
// massing hides itself in the vertex shader once its detail exists (a 1-texel-per-tile mask), so there is never a gap
// or a double. Tiles and chunks well outside their radius are disposed. Also kept here: building footprints for
// collision, walkable bridge decks, and OW.L.groundAt (terrain + pavement or road surface, or a bridge deck).
OW.ldnStream=function(opts){const L=OW.L,TL=L.T,Q=OW.QUALITY;opts=Object.assign({near:Q==='high'?640:Q==='medium'?500:380,far:Q==='high'?4600:Q==='medium'?3000:1900,budget:OW.dbg?160:(Q==='high'?7:5)},opts||{});
  const tiles=new Map(),chunks=new Map(),packs=new Map(),jobs=[];const S={tiles,chunks,opts,stats:{built:0,massing:0}};
  // the built mask for the massing shader
  const bm=new Uint8Array(L.tnx*L.tnz),bt=new T.DataTexture(bm,L.tnx,L.tnz,T.RedFormat,T.UnsignedByteType);bt.minFilter=bt.magFilter=T.NearestFilter;bt.flipY=false;bt.needsUpdate=true;
  const M=OW.ldnMats();M.U.tBuilt.value=bt;M.U.uTiles.value.set(L.ti0,L.tj0,L.tnx,L.tnz);
  const setBuilt=(i,j,v)=>{const ri=i-L.ti0,rj=j-L.tj0;if(ri<0||rj<0||ri>=L.tnx||rj>=L.tnz)return;bm[rj*L.tnx+ri]=v?255:0;bt.needsUpdate=true;};
  // collision footprints and bridge decks in global hashes
  const HC=24,fhash=new Map(),hk=(x,z)=>Math.floor(x/HC)+','+Math.floor(z/HC),DH=8,dhash=new Map(),dk=(x,z)=>Math.floor(x/DH)+','+Math.floor(z/DH);
  const addFoot=(f)=>{for(let x=Math.floor((f.cx-f.r)/HC);x<=Math.floor((f.cx+f.r)/HC);x++)for(let z=Math.floor((f.cz-f.r)/HC);z<=Math.floor((f.cz+f.r)/HC);z++){const k=x+','+z;if(!fhash.has(k))fhash.set(k,new Set());fhash.get(k).add(f);}};
  const delFoot=(f)=>{for(let x=Math.floor((f.cx-f.r)/HC);x<=Math.floor((f.cx+f.r)/HC);x++)for(let z=Math.floor((f.cz-f.r)/HC);z<=Math.floor((f.cz+f.r)/HC);z++){const s=fhash.get(x+','+z);if(s){s.delete(f);if(!s.size)fhash.delete(x+','+z);}}};
  const addDeck=(d,own)=>{const k=dk(d[0],d[1]);if(!dhash.has(k))dhash.set(k,[]);dhash.get(k).push(d);own.push(k);};
  L.deckAt=(x,z)=>{let best=null;for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const l=dhash.get((Math.floor(x/DH)+a)+','+(Math.floor(z/DH)+b));if(!l)continue;for(const d of l){const dd=Math.hypot(x-d[0],z-d[1]);if(dd<Math.max(d[3],2.2)&&(best==null||d[2]>best))best=d[2];}}return best;};
  L.groundAt=(x,z)=>{const dkv=L.deckAt(x,z);if(dkv!=null)return dkv;const t=tiles.get(Math.floor(x/TL)+','+Math.floor(z/TL));const base=L.heightAt(x,z);if(t&&t.streets){const m=t.streets.streetAt(x,z);return base+(m===2?0.16:m===1?0.03:0);}return base;};
  L.collide=(pos,r)=>{const fs=fhash.get(hk(pos.x,pos.z));if(!fs)return false;let hit=false;
    for(const f of fs){if(Math.hypot(pos.x-f.cx,pos.z-f.cz)>f.r+r)continue;const p=f.pts;let inside=false,bd=1e9,bx=0,bz=0;
      for(let i=0,j=p.length-1;i<p.length;j=i++){const [xi,zi]=p[i],[xj,zj]=p[j];if((zi>pos.z)!==(zj>pos.z)&&pos.x<(xj-xi)*(pos.z-zi)/(zj-zi)+xi)inside=!inside;
        const ex=xi-xj,ez=zi-zj,L2=ex*ex+ez*ez||1,t=Math.max(0,Math.min(1,((pos.x-xj)*ex+(pos.z-zj)*ez)/L2)),qx=xj+ex*t,qz=zj+ez*t,d=Math.hypot(pos.x-qx,pos.z-qz);if(d<bd){bd=d;bx=qx;bz=qz;}}
      if(inside||bd<r){const dx=pos.x-bx,dz=pos.z-bz,l=Math.hypot(dx,dz)||1;if(inside){pos.x=bx-dx/l*r;pos.z=bz-dz/l*r;}else{pos.x=bx+dx/l*r;pos.z=bz+dz/l*r;}hit=true;}}return hit;};
  L.occupied=(x,z,r)=>{const fs=fhash.get(hk(x,z));if(!fs)return false;for(const f of fs)if(Math.hypot(x-f.cx,z-f.cz)<f.r+r)return true;return false;};
  // packs (2 x 2 tiles), fetched once, kept while any of their tiles is wanted
  const pack=fn=>{if(!packs.has(fn))packs.set(fn,L.fj('packs/'+fn).catch(e=>{console.warn('pack',fn,e.message);packs.delete(fn);return {};}));return packs.get(fn);};
  const zoneAt=(x,z)=>{let best=8,bd=1e9;for(const d of L.W.districts){const dd=Math.hypot(d.x-x,d.z-z);if(dd<bd){bd=dd;best=d.zone;}}return best;};
  // ---- jobs: generators run inside a per-frame budget
  function* buildTile(t){const fn=L.W.packs[t.i+','+t.j];if(!fn){t.state='built';return;}let P=null;pack(fn).then(p=>P=p);while(!P)yield;const D=P[t.i+','+t.j]||{};t.D=D;if(t.cancel)return;
    const tx=t.i*TL,tz=t.j*TL;t.streets=OW.ldnStreets(t.i,t.j,D);t.group=new T.Group();t.group.name='tile_'+t.i+'_'+t.j;t.group.add(t.streets.group);t.decks=[];t.streets.decks.forEach(d=>addDeck(d,t.decks));yield;
    const recs=D.b||[],acc=null;let A=null;const street=(x,z)=>{const k=Math.floor(x/TL)+','+Math.floor(z/TL),tt=k===t.i+','+t.j?t:tiles.get(k);return tt&&tt.streets?tt.streets.streetAt(x,z)>0:true;};
    for(let k=0;k<recs.length;k+=120){if(t.cancel)return;A=OW.ldnBuild(recs.slice(k,k+120),tx,tz,{tile:[t.i-L.ti0,t.j-L.tj0],street,acc:A});yield;}
    if(A){t.meshes=OW.ldnMeshes(A,false);t.meshes.forEach(m=>t.group.add(m));if(t.meshes.length)t.proxy=buildShadowProxy(t.group,t.meshes);t.slots=A.slots;t.foot=A.foot;t.foot.forEach(addFoot);}yield;
    OW.casters(t.group);t.group.updateMatrixWorld(true);OW.scene.add(t.group);OW.ldnProps.add(t.i+','+t.j,D,tx,tz,zoneAt(tx+TL/2,tz+TL/2));setBuilt(t.i,t.j,1);t.state='built';S.stats.built++;
    if(OW.ldnTraffic&&OW.ldnTraffic.addTile)OW.ldnTraffic.addTile(t);}
  function* buildChunk(c){const A={Wb:{P:[],N:[],C:[],U:[],A:[],B:[],D:[],T:[]},Rb:{P:[],N:[],C:[],U:[],K:[],T:[]},foot:[],slots:[]};
    for(let a=0;a<4;a++)for(let b=0;b<4;b++){if(c.cancel)return;const i=c.ci*4+a,j=c.cj*4+b,m=L.M[i+','+j];if(!m)continue;OW.ldnBuild(m,i*TL,j*TL,{far:true,tile:[i-L.ti0,j-L.tj0],acc:A});yield;}
    c.meshes=OW.ldnMeshes(A,true);c.meshes.forEach(m=>{m.castShadow=false;m.updateMatrixWorld(true);OW.scene.add(m);});c.state='built';S.stats.massing++;}
  const disposeTile=t=>{t.cancel=true;if(t.group){OW.scene.remove(t.group);t.group.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material&&o.material.name!=='shared'&&o.material!==OW._ldnMats.wallMat&&o.material.userData&&o.material.userData.tCov){o.material.dispose();}});
      (t.streets&&t.streets.group.userData.disposeTex||[]).forEach(x=>x.dispose());}
    (t.foot||[]).forEach(delFoot);(t.decks||[]).forEach(k=>{const l=dhash.get(k);if(l){const keep=l.filter(d=>!(t.streets&&t.streets.decks.includes(d)));if(keep.length)dhash.set(k,keep);else dhash.delete(k);}});
    (t.slots||[]).forEach(s=>OW.ldnLabels.release(s));OW.ldnProps.remove(t.i+','+t.j);setBuilt(t.i,t.j,0);if(OW.ldnTraffic&&OW.ldnTraffic.removeTile)OW.ldnTraffic.removeTile(t);};
  const disposeChunk=c=>{c.cancel=true;(c.meshes||[]).forEach(m=>{OW.scene.remove(m);m.geometry.dispose();});};
  const rectDist=(x,z,x0,z0,s)=>Math.hypot(Math.max(x0-x,0,x-(x0+s)),Math.max(z0-z,0,z-(z0+s)));
  let lastPlan=-1e9;const F=L.W.frame;
  S.plan=()=>{const f=OW.focus||OW.camera.position,fx=f.x,fz=f.z,n=opts.near,fr=opts.far;
    const i0=Math.floor((fx-n)/TL),i1=Math.floor((fx+n)/TL),j0=Math.floor((fz-n)/TL),j1=Math.floor((fz+n)/TL);
    for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const k=i+','+j;if(tiles.has(k)||!L.W.packs[k])continue;if(rectDist(fx,fz,i*TL,j*TL,TL)>n)continue;const t={i,j,state:'queued'};tiles.set(k,t);jobs.push({t,d:rectDist(fx,fz,i*TL,j*TL,TL),g:null,kind:'tile'});}
    for(const [k,t] of tiles)if(rectDist(fx,fz,t.i*TL,t.j*TL,TL)>n+260){disposeTile(t);tiles.delete(k);}
    const C=TL*4,ci0=Math.floor((fx-fr)/C),ci1=Math.floor((fx+fr)/C),cj0=Math.floor((fz-fr)/C),cj1=Math.floor((fz+fr)/C);
    for(let i=ci0;i<=ci1;i++)for(let j=cj0;j<=cj1;j++){const k=i+','+j;if(chunks.has(k))continue;const d=rectDist(fx,fz,i*C,j*C,C);if(d>fr)continue;
      let any=false;for(let a=0;a<4&&!any;a++)for(let b=0;b<4;b++)if(L.M[(i*4+a)+','+(j*4+b)]){any=true;break;}if(!any)continue;const c={ci:i,cj:j,state:'queued'};chunks.set(k,c);jobs.push({c,d:d+300,g:null,kind:'chunk'});}
    for(const [k,c] of chunks)if(rectDist(fx,fz,c.ci*C,c.cj*C,C)>fr+700){disposeChunk(c);chunks.delete(k);}
    jobs.forEach(j=>{const o=j.t||j.c;j.d=j.t?rectDist(fx,fz,o.i*TL,o.j*TL,TL):rectDist(fx,fz,o.ci*C,o.cj*C,C)+300;});jobs.sort((a,b)=>a.d-b.d);};
  S.pump=(ms)=>{const t0=performance.now();while(jobs.length&&performance.now()-t0<ms){const j=jobs[0];const o=j.t||j.c;if(o.cancel){jobs.shift();continue;}
      if(!j.g)j.g=j.t?buildTile(j.t):buildChunk(j.c);let r;try{r=j.g.next();}catch(e){console.error('stream job',e);jobs.shift();continue;}if(r.done)jobs.shift();
      else if(o.state==='queued'&&j.t&&!j.t.D){/* waiting for its pack: let the next job run */if(jobs.length>1){jobs.push(jobs.shift());}break;}}};
  S.pending=()=>jobs.length;S.nearReady=()=>{const f=OW.focus||OW.camera.position;for(const t of tiles.values())if(t.state!=='built'&&rectDist(f.x,f.z,t.i*TL,t.j*TL,TL)<180)return false;return true;};
  OW.onLate(()=>{const f=OW.focus||OW.camera.position;if(OW.frame-lastPlan>20||!S._pf||Math.hypot(f.x-S._pf.x,f.z-S._pf.z)>40){S.plan();lastPlan=OW.frame;S._pf={x:f.x,z:f.z};}S.pump(opts.budget);});
  S.flushAll=(maxMs)=>{const t0=performance.now();S.plan();while(jobs.length&&performance.now()-t0<(maxMs||60000)){S.pump(50);}};
  OW.ldnStreamer=S;return S;};
