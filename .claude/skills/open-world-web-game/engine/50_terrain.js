// ===================== terrain and water from WORLD data =====================
// OW.terrain(WORLD, opts) builds the ground from the baked height grid: chunks of `chunk` cells, each with a full and a
// half-resolution index set (switched by camera distance) and skirts that hide the cracks between them. Vertex colours
// come from the land cover letter (see scripts/world/build_world.py), steepness (rock) and altitude (snow), times a
// tiling detail texture. Lakes are flat water at their own level; anywhere the heights dip below sea level gets a sea.
// Returns {group, heightAt(x,z), normalAt(x,z,out), coverAt(x,z), isWater(x,z), R, h0}. y = metres above WORLD.h0.
OW.COVER={'.':0x7f9a50,g:0x86a650,p:0x6aa04a,f:0x48632f,s:0x75804a,a:0xab9c60,r:0x9c958a,k:0x8a8478,i:0xe6edf2,b:0xd8c89a,w:0x55604c};
OW.terrain=function(W,opts){opts=Object.assign({chunk:50,rock:0x837d72,snow:2400,detail:6,farLod:700},opts||{});
  const N=W.n,c=W.cell,R=W.R,bin=atob(W.heights),H=new Float32Array(N*N);for(let i=0;i<N*N;i++)H[i]=(bin.charCodeAt(i*2)|(bin.charCodeAt(i*2+1)<<8))/10;
  const CV=new Uint8Array(N*N);{let k=0;const re=/([a-z.])(\d*)/g;let m;while((m=re.exec(W.cover))){const n=m[2]?+m[2]:1;CV.fill(m[1].charCodeAt(0),k,k+n);k+=n;}}
  const idx=(i,j)=>Math.max(0,Math.min(N-1,j))*N+Math.max(0,Math.min(N-1,i));
  const heightAt=(x,z)=>{const u=(x+R)/c,v=(z+R)/c,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
    return H[idx(i,j)]*(1-a)*(1-b)+H[idx(i+1,j)]*a*(1-b)+H[idx(i,j+1)]*(1-a)*b+H[idx(i+1,j+1)]*a*b;};
  const coverAt=(x,z)=>String.fromCharCode(CV[idx(Math.round((x+R)/c),Math.round((z+R)/c))]);
  const normalAt=(x,z,out)=>(out||new T.Vector3()).set(heightAt(x-c,z)-heightAt(x+c,z),2*c,heightAt(x,z-c)-heightAt(x,z+c)).normalize();
  // lakes: flat water at the lake's level; the ground under them drops a little so it never pokes through
  const lakes=(W.lakes||[]).map(([lv,poly])=>({y:lv-W.h0,poly}));
  const inPoly=(x,z,p)=>{let o=false;for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){const xi=p[i],zi=p[i+1],xj=p[j],zj=p[j+1];if((zi>z)!==(zj>z)&&x<(xj-xi)*(z-zi)/(zj-zi)+xi)o=!o;}return o;};
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=j*N+i;if(CV[k]!==119)continue;const x=-R+i*c,z=-R+j*c;for(const L of lakes)if(inPoly(x,z,L.poly)){H[k]=Math.min(H[k],L.y-2.5);break;}}
  const sea=H.some((h,k)=>h+W.h0<0.5)?-W.h0:null;
  // vertex colours: cover, then rock on steep ground, snow up high, a little large-scale variation
  const col=new Float32Array(N*N*3),nrm=new Float32Array(N*N*3),cc=new T.Color(),rock=OW.lin(opts.rock),snow=OW.lin(0xf2f5f8),tmp=new T.Vector3(),pal={};
  for(const k in OW.COVER)pal[k]=OW.lin(OW.COVER[k]);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=j*N+i,x=-R+i*c,z=-R+j*c;normalAt(x,z,tmp);nrm.set([tmp.x,tmp.y,tmp.z],k*3);
    cc.copy(pal[String.fromCharCode(CV[k])]||pal['.']);const st=1-tmp.y;cc.lerp(rock,Math.min(1,Math.max(0,(st-0.22)/0.25)));
    const alt=H[k]+W.h0;if(alt>opts.snow-150)cc.lerp(snow,Math.min(1,Math.max(0,(alt-opts.snow+150)/300))*Math.max(0,1-st*2.2));
    const n=0.9+0.1*Math.sin(x*0.013+Math.sin(z*0.021)*2.1)*Math.cos(z*0.017+x*0.004);col.set([cc.r*n,cc.g*n,cc.b*n],k*3);}
  // detail texture (tiles every opts.detail metres): fine speckle and soft blotches, multiplied onto the colour
  const dt=(()=>{const S=256,cv=document.createElement('canvas');cv.width=cv.height=S;const g=cv.getContext('2d'),r=OW.rng(3);g.fillStyle='#d9d9d9';g.fillRect(0,0,S,S);
    for(let i=0;i<70;i++){const x=r()*S,y=r()*S,rad=10+r()*30,gr=g.createRadialGradient(x,y,0,x,y,rad);gr.addColorStop(0,'rgba(0,0,0,0.10)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(x-rad,y-rad,rad*2,rad*2);}
    for(let i=0;i<9000;i++){const v=Math.floor(150+r()*105);g.fillStyle='rgb('+v+','+v+','+v+')';g.fillRect(r()*S,r()*S,1+r()*1.5,1+r()*1.5);}
    const t=new T.CanvasTexture(cv);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;t.encoding=T.sRGBEncoding;return t;})();
  const mat=new T.MeshStandardMaterial({vertexColors:true,map:dt,roughness:0.95});
  const group=new T.Group();group.name='terrain';const CH=opts.chunk,chunks=[];
  for(let cj=0;cj<N-1;cj+=CH)for(let ci=0;ci<N-1;ci+=CH){const i1=Math.min(N-1,ci+CH),j1=Math.min(N-1,cj+CH),w=i1-ci+1,h=j1-cj+1;
    const P=[],C=[],NN=[],U=[],li=(i,j)=>(j-cj)*w+(i-ci);
    for(let j=cj;j<=j1;j++)for(let i=ci;i<=i1;i++){const k=j*N+i,x=-R+i*c,z=-R+j*c;P.push(x,H[k],z);C.push(col[k*3],col[k*3+1],col[k*3+2]);NN.push(nrm[k*3],nrm[k*3+1],nrm[k*3+2]);U.push(x/opts.detail,z/opts.detail);}
    // skirts: each border vertex again, 6 m lower, so a neighbour at another LOD never shows a crack
    const sk=[];const addSk=(i,j)=>{const k=j*N+i;sk.push(P.length/3);P.push(-R+i*c,H[k]-6,-R+j*c);C.push(col[k*3],col[k*3+1],col[k*3+2]);NN.push(nrm[k*3],nrm[k*3+1],nrm[k*3+2]);U.push(0,0);};
    const rim=[];for(let i=ci;i<=i1;i++)rim.push([i,cj]);for(let j=cj+1;j<=j1;j++)rim.push([i1,j]);for(let i=i1-1;i>=ci;i--)rim.push([i,j1]);for(let j=j1-1;j>cj;j--)rim.push([ci,j]);
    rim.forEach(([i,j])=>addSk(i,j));
    const tris=step=>{const I=[];for(let j=cj;j<j1;j+=step)for(let i=ci;i<i1;i+=step){const i2=Math.min(i1,i+step),j2=Math.min(j1,j+step),a=li(i,j),b=li(i2,j),d=li(i,j2),e=li(i2,j2);I.push(a,d,b,b,d,e);}
      for(let r=0;r<rim.length;r++){const [i,j]=rim[r],[i2,j2]=rim[(r+1)%rim.length];if(step>1&&((i-ci)%step||(j-cj)%step))continue;let q=(r+1)%rim.length;while(step>1&&((rim[q][0]-ci)%step||(rim[q][1]-cj)%step))q=(q+1)%rim.length;
        const a=li(i,j),b=li(rim[q][0],rim[q][1]),sa=sk[r],sb=sk[q];I.push(a,sa,b,b,sa,sb);}return I;};
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('color',new T.Float32BufferAttribute(C,3));g.setAttribute('normal',new T.Float32BufferAttribute(NN,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(U,2));const full=tris(1),half=tris(2);g.setIndex(full);g.computeBoundingSphere();
    const m=new T.Mesh(g,mat);m.receiveShadow=true;m.userData.lod={full:new T.BufferAttribute(new Uint32Array(full),1),half:new T.BufferAttribute(new Uint32Array(half),1),cur:'full'};group.add(m);chunks.push(m);}
  OW.scene.add(group);
  OW.onLate(()=>{const p=OW.camera.position,lim=opts.farLod*OW.Q.lod;chunks.forEach(m=>{const L=m.userData.lod,want=m.geometry.boundingSphere.center.distanceTo(p)-m.geometry.boundingSphere.radius*0.5>lim?'half':'full';
    if(want!==L.cur){L.cur=want;m.geometry.setIndex(L[want]);}});});
  // water: lakes as flat polygons, the sea as one big plane; ripples scroll, the sky's horizon shows at grazing angles
  const ripple=(()=>{const n=128,cv=document.createElement('canvas');cv.width=cv.height=n;const g=cv.getContext('2d'),img=g.createImageData(n,n);
    const h=(x,y)=>{const u=x/n*Math.PI*2,v=y/n*Math.PI*2;return Math.sin(u*3+Math.sin(v*2)*1.2)*0.5+Math.sin(v*4+u)*0.35+Math.sin((u+v)*5)*0.2+Math.sin(u*7-v*3)*0.12;};
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){const dx=(h(x+1,y)-h(x-1,y))*5,dy=(h(x,y+1)-h(x,y-1))*5,l=Math.hypot(dx,dy,1),i=(y*n+x)*4;img.data[i]=(-dx/l*0.5+0.5)*255;img.data[i+1]=(-dy/l*0.5+0.5)*255;img.data[i+2]=(1/l*0.5+0.5)*255;img.data[i+3]=255;}
    g.putImageData(img,0,0);const t=new T.CanvasTexture(cv);t.wrapS=t.wrapT=T.RepeatWrapping;return t;})();
  const wm=new T.MeshStandardMaterial({color:OW.lin(opts.water||0x1d4a55),roughness:0.07,metalness:0.1,normalMap:ripple,normalScale:new T.Vector2(0.35,0.35)});
  wm.onBeforeCompile=sh=>{sh.uniforms.uT=OW.uTime;sh.uniforms.uHor=OW.skyParts?OW.skyParts.sm.uniforms.hor:{value:new T.Color(0.6,0.7,0.8)};
    sh.vertexShader='varying vec3 vWp;\n'+sh.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvWp=(modelMatrix*vec4(transformed,1.0)).xyz;');
    sh.fragmentShader='uniform float uT;\nuniform vec3 uHor;\nvarying vec3 vWp;\n'+sh.fragmentShader
      .replace('#include <normal_fragment_maps>','{vec3 n1=texture2D(normalMap,vWp.xz*0.045+vec2(uT*0.012,uT*0.007)).xyz*2.0-1.0,n2=texture2D(normalMap,vWp.xz*0.11-vec2(uT*0.009,-uT*0.015)).xyz*2.0-1.0;\n'+
        'vec3 nw=normalize(vec3((n1.xy+n2.xy)*normalScale,1.0));normal=normalize((viewMatrix*vec4(nw.x,nw.z,-nw.y,0.0)).xyz);}')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n{float fr=pow(1.0-max(dot(normal,normalize(vViewPosition)),0.0),4.0);totalEmissiveRadiance+=uHor*fr*0.85;}');};
  wm.customProgramCacheKey=()=>'owWater';
  // the biggest lake continues past the map: one plane at its level to the horizon (its own polygon is then skipped)
  let big=null;lakes.forEach(L=>{let a=0;for(let i=0;i<L.poly.length;i+=2){const j=(i+2)%L.poly.length;a+=L.poly[i]*L.poly[j+1]-L.poly[j]*L.poly[i+1];}L.area=Math.abs(a)/2;if(!big||L.area>big.area)big=L;});
  if(big&&W.far){const m=new T.Mesh(new T.PlaneGeometry(W.far.R*2.2,W.far.R*2.2).rotateX(-Math.PI/2),wm);m.position.y=big.y;m.receiveShadow=true;m.name='lakeFar';group.add(m);}
  // horizon ring (WORLD.far): coarse real heights out to several times the map; inside the map it tucks under the
  // detailed terrain; coloured by altitude and slope (forest below the tree line, meadow, rock, snow)
  if(W.far){const F=W.far,N2=F.n,c2=F.cell,R2=F.R,b2=atob(F.heights),off=F.h0-W.h0,tl=opts.treeline||1700,P2=[],C2=[],I2=[];
    const hf=(i,j)=>{i=Math.max(0,Math.min(N2-1,i));j=Math.max(0,Math.min(N2-1,j));const k=(j*N2+i)*2;return (b2.charCodeAt(k)|(b2.charCodeAt(k+1)<<8))/10+off;};
    const fo=OW.lin(0x2f4524),me=OW.lin(0x7d9450);
    for(let j=0;j<N2;j++)for(let i=0;i<N2;i++){const x=-R2+i*c2,z=-R2+j*c2,inside=Math.abs(x)<R-1&&Math.abs(z)<R-1;let y=inside?heightAt(x,z)-4:hf(i,j);
      if(big&&!inside&&Math.abs(y-big.y)<1.5)y=big.y-3;P2.push(x,y,z);
      const sl=Math.min(1,Math.hypot(hf(i+1,j)-hf(i-1,j),hf(i,j+1)-hf(i,j-1))/(2*c2)),alt=y+W.h0,n=0.85+0.15*Math.sin(x*0.004+Math.sin(z*0.003)*3);
      cc.copy(alt<tl?fo:me).lerp(fo,alt<tl?0:Math.max(0,1-(alt-tl)/150)).lerp(rock,Math.min(1,Math.max(0,(sl-0.45)/0.4)));if(alt>opts.snow-150)cc.lerp(snow,Math.min(1,(alt-opts.snow+150)/300)*Math.max(0,1-sl));
      C2.push(cc.r*n,cc.g*n,cc.b*n);}
    for(let j=0;j<N2-1;j++)for(let i=0;i<N2-1;i++){const x0=-R2+i*c2,z0=-R2+j*c2;if(x0>-R+c2&&x0+c2<R-c2&&z0>-R+c2&&z0+c2<R-c2)continue;const a=j*N2+i,b=a+1,d=a+N2,e=d+1;I2.push(a,d,b,b,d,e);}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P2,3));g.setAttribute('color',new T.Float32BufferAttribute(C2,3));g.setIndex(I2);g.computeVertexNormals();g.computeBoundingSphere();
    const m=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:1}));m.receiveShadow=true;m.name='horizon';group.add(m);}
  lakes.forEach(L=>{if(L===big&&W.far)return;const sh=new T.Shape();for(let i=0;i<L.poly.length;i+=2)(i?sh.lineTo:sh.moveTo).call(sh,L.poly[i],-L.poly[i+1]);
    const g=new T.ShapeGeometry(sh);g.rotateX(-Math.PI/2);const m=new T.Mesh(g,wm);m.position.y=L.y;m.receiveShadow=true;m.name='lake';group.add(m);});
  if(sea!=null){const m=new T.Mesh(new T.PlaneGeometry(40000,40000).rotateX(-Math.PI/2),wm);m.position.y=sea;m.receiveShadow=true;m.name='sea';group.add(m);}
  const isWater=(x,z)=>{if(sea!=null&&heightAt(x,z)<sea)return true;return lakes.some(L=>inPoly(x,z,L.poly));};
  return {group,heightAt,normalAt,coverAt,isWater,lakes,sea,R,h0:W.h0,N,cell:c};};
