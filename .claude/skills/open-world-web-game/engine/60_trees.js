// ===================== trees: generated hero trees near, baked impostors far =====================
// One hero per species is built at height 1: bark tubes plus alpha leaf cards whose normals point out of the crown (a
// crown shades as one soft volume). Trees within OW.Q.treeNear metres of the camera instance the heroes (re-picked
// from a grid as the camera moves); every tree is also in one impostor set: a camera-facing quad showing the nearest of
// 8 views baked at start-up into albedo + normal atlases (lit by the sun and the hour), hidden inside the hero radius
// by its vertex shader. So the far forest is one draw call, two triangles a tree, and never needs rewriting.
// OW.trees(records) with records {k: species, x, y, z, h: height m, w: width factor, yaw}; OW.forest() makes records.
const TREE_KINDS=['spruce','pine','broad','round','cypress'],TREE_VAR=2,TREE_VIEWS=8,TREE_S=1.04,TREE_NCELL=5;
const treeRng=OW.rng;
// leaf atlas, five 256 px cells: stone-pine needle tufts | broadleaf (beech, plane) | cypress scales | spruce twigs | olive / holm oak
const leafAtlas=(()=>{const C=256,cv=document.createElement('canvas');cv.width=C*TREE_NCELL;cv.height=C;const c=cv.getContext('2d'),R=treeRng(5);
  const inDisc=(r)=>{const a=R()*Math.PI*2,d=Math.sqrt(R())*r;return [C*0.5+Math.cos(a)*d,C*0.5+Math.sin(a)*d];};c.lineCap='round';
  for(let i=0;i<120;i++){const [x,y]=inDisc(C*0.37),n=20+Math.floor(R()*8);
    for(let k=0;k<n;k++){const a=R()*Math.PI*2,l=C*(0.06+R()*0.07);c.strokeStyle=['#33502a','#41612e','#4e7134','#5b7f3c','#3a5a2c'][Math.floor(R()*5)];c.lineWidth=1.4+R()*1.3;
      c.beginPath();c.moveTo(x,y);c.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l*0.8);c.stroke();}}
  const leaves=(ox,n,cols,w,h,r)=>{for(let i=0;i<n;i++){const [x,y]=inDisc(C*(r||0.42));c.save();c.translate(ox+x,y);c.rotate(R()*Math.PI*2);c.fillStyle=cols[Math.floor(R()*cols.length)];
    c.beginPath();c.ellipse(0,0,w*(0.7+R()*0.6),h*(0.7+R()*0.5),0,0,Math.PI*2);c.fill();c.restore();}};
  leaves(C,420,['#4d7a34','#5a8a3c','#42702e','#6a9844','#3a6428'],13,6.5);
  for(let i=0;i<1700;i++){const [x,y]=inDisc(C*0.43),a=-Math.PI/2+(R()-0.5)*1.6,l=5+R()*8;c.strokeStyle=['#1f3a1c','#284a22','#2f5427','#233f1e'][Math.floor(R()*4)];c.lineWidth=2+R()*1.5;
    c.beginPath();c.moveTo(2*C+x,y);c.lineTo(2*C+x+Math.cos(a)*l,y+Math.sin(a)*l);c.stroke();}
  for(let i=0;i<46;i++){const [x,y]=inDisc(C*0.36),a=R()*Math.PI*2,L=C*(0.12+R()*0.1),dx=Math.cos(a),dy=Math.sin(a);   // spruce: twigs with short needles both sides
    c.strokeStyle='#3a3020';c.lineWidth=1.5;c.beginPath();c.moveTo(3*C+x-dx*L/2,y-dy*L/2);c.lineTo(3*C+x+dx*L/2,y+dy*L/2);c.stroke();
    for(let k=0;k<26;k++){const t=k/25-0.5,px=3*C+x+dx*L*t,py=y+dy*L*t,sg=k%2?1:-1,l=7+R()*5;c.strokeStyle=['#1e3a2a','#25462f','#2c5236','#1a3324'][Math.floor(R()*4)];c.lineWidth=1.6+R();
      c.beginPath();c.moveTo(px,py);c.lineTo(px-dy*sg*l+dx*3,py+dx*sg*l+dy*3);c.stroke();}}
  leaves(4*C,520,['#3c5a2e','#4a6a38','#5a6e44','#334f28','#6b7a50'],8,3.6,0.43);
  const t=new T.CanvasTexture(cv);t.encoding=T.sRGBEncoding;t.anisotropy=4;return t;})();
const TREE_CELL={pine:0,broad:1,cypress:2,spruce:3,round:4};
// geometry accumulator: tapered bark tubes and leaf cards (shading normal given separately from the card's facing)
class TreeGeo{constructor(){this.P=[];this.N=[];this.C=[];this.U=[];this.I=[];}
  tube(pts,rs,col,sides){const up=new T.Vector3(0,1,0),X=new T.Vector3(1,0,0),t=new T.Vector3(),b=new T.Vector3(),n=new T.Vector3(),d=new T.Vector3(),o=this.P.length/3;
    for(let i=0;i<pts.length;i++){t.subVectors(pts[Math.min(i+1,pts.length-1)],pts[Math.max(i-1,0)]).normalize();b.crossVectors(t,Math.abs(t.y)>0.9?X:up).normalize();n.crossVectors(t,b);
      for(let j=0;j<=sides;j++){const a=j/sides*Math.PI*2,q=pts[i],k=0.78+0.22*Math.abs(Math.cos(a*2.5+i));d.copy(b).multiplyScalar(Math.cos(a)).addScaledVector(n,Math.sin(a));
        this.P.push(q.x+d.x*rs[i],q.y+d.y*rs[i],q.z+d.z*rs[i]);this.N.push(d.x,d.y,d.z);this.C.push(col[0]*k,col[1]*k,col[2]*k);this.U.push(0.999,0.999);}}
    for(let i=0;i<pts.length-1;i++)for(let j=0;j<sides;j++){const a=o+i*(sides+1)+j,c2=a+sides+1;this.I.push(a,a+1,c2,a+1,c2+1,c2);}}
  card(p,nShade,nCard,size,cell,col,spin){const t=new T.Vector3().crossVectors(nCard,Math.abs(nCard.y)<0.95?new T.Vector3(0,1,0):new T.Vector3(1,0,0)).normalize(),b=new T.Vector3().crossVectors(nCard,t);
    const cs=Math.cos(spin),sn=Math.sin(spin),t2=t.clone().multiplyScalar(cs).addScaledVector(b,sn),b2=b.clone().multiplyScalar(cs).addScaledVector(t,-sn),h=size/2,o=this.P.length/3,cw=1/TREE_NCELL,u0=cell*cw+0.004;
    [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(([x,y])=>{this.P.push(p.x+(t2.x*x+b2.x*y)*h,p.y+(t2.y*x+b2.y*y)*h,p.z+(t2.z*x+b2.z*y)*h);this.N.push(nShade.x,nShade.y,nShade.z);
      this.C.push(col[0],col[1],col[2]);this.U.push(u0+(x+1)/2*(cw-0.008),(y+1)/2);});
    this.I.push(o,o+1,o+2,o,o+2,o+3);}
  build(){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.P,3));g.setAttribute('normal',new T.Float32BufferAttribute(this.N,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.C.map(v=>Math.pow(v,2.2)),3));/* colours are authored as sRGB multipliers */g.setAttribute('uv',new T.Float32BufferAttribute(this.U,2));g.setIndex(this.I);g.computeBoundingSphere();return g;}}
// one hero tree (height 1, base at the origin): {bark, leaf} geometries
function heroTree(kind,seed){const R=treeRng(seed*31+TREE_CELL[kind]),bark=new TreeGeo(),leaf=new TreeGeo(),V=(x,y,z)=>new T.Vector3(x,y,z),up=V(0,1,0),cell=TREE_CELL[kind];
  const rnd3=(k)=>V((R()-0.5)*k,(R()-0.5)*k,(R()-0.5)*k);
  const shade=(base,light,t,j)=>{const k=1-j*0.5+R()*j;return [(base[0]+(light[0]-base[0])*t)*k,(base[1]+(light[1]-base[1])*t)*k,(base[2]+(light[2]-base[2])*t)*k];};
  if(kind==='pine'){   // stone pine: leaning trunk forking into limbs that carry flat needle clumps, an umbrella of layered sheets
    const BK=[0.47,0.36,0.29],lean=V((R()-0.5)*0.16,0,(R()-0.5)*0.16),fk=V(lean.x,0.5+R()*0.08,lean.z);
    bark.tube([V(0,0,0),V(lean.x*0.25,0.16,lean.z*0.25),V(lean.x*0.6,0.33,lean.z*0.6),fk],[0.036,0.029,0.026,0.022],BK,7);
    const clumps=[[fk.clone().add(V(0,0.34,0)),0.27]],nL=5+Math.floor(R()*2);
    for(let l=0;l<nL;l++){const a=l/nL*Math.PI*2+R()*0.7,d=0.2+R()*0.12,end=V(fk.x+Math.cos(a)*d,0.77+R()*0.08,fk.z+Math.sin(a)*d),mid=fk.clone().lerp(end,0.5);mid.y+=0.05;
      bark.tube([fk,mid,end],[0.017,0.012,0.007],BK,5);clumps.push([end,0.15+R()*0.06]);}
    clumps.forEach(([c,rad])=>{const th=0.08,n=Math.round(46*(rad/0.15)*(rad/0.15))+14,src=c.clone().add(V(0,-th*2.2,0));
      for(let k=0;k<n;k++){const a=R()*Math.PI*2,r=Math.sqrt(R()),dy=th*(0.75*(1-r*r)-0.25+R()*0.45),p=V(c.x+Math.cos(a)*r*rad,c.y+dy,c.z+Math.sin(a)*r*rad);
        const out=p.clone().sub(src).normalize(),side=R()<0.35,nc=(side?V(Math.cos(a),0.35,Math.sin(a)):V(0,1,0).addScaledVector(out,0.45)).add(rnd3(0.5)).normalize();
        const t=Math.min(1,Math.max(0,(dy/th+0.3)/1.1));leaf.card(p,out,nc,0.11+R()*0.05,cell,shade([0.5,0.56,0.46],[1,1,0.94],t,0.18),R()*6.3);}});}
  else if(kind==='round'||kind==='broad'){   // olive / holm oak (short trunk, low dome) and beech / plane (taller trunk, high crown)
    const F={round:[[0.46,0.42,0.36],0.32,0.6,0.42,0.3,0.035],broad:[[0.5,0.47,0.4],0.42,0.66,0.36,0.33,0.024]}[kind];
    const BK=F[0],top=F[1],cy=F[2],rx=F[3],ry=F[4],tr=F[5];
    bark.tube([V(0,0,0),V(0.01,top*0.55,0.005),V(0,top,0)],[tr,tr*0.8,tr*0.68],BK,6);
    for(let l=0;l<3;l++){const a=l*2.1+R(),e=V(Math.cos(a)*rx*0.45,cy-0.05,Math.sin(a)*rx*0.45);bark.tube([V(0,top,0),V(e.x*0.5,(top+e.y)/2,e.z*0.5),e],[tr*0.55,tr*0.38,tr*0.22],BK,5);}
    const C0=V(0,cy,0),n=kind==='round'?240:230;
    for(let k=0;k<n;k++){const d=V(R()*2-1,R()*2-1,R()*2-1);if(d.lengthSq()>1||d.lengthSq()<1e-4){k--;continue;}d.normalize();const rr=0.55+0.45*Math.sqrt(R());
      const p=V(C0.x+d.x*rx*rr,C0.y+d.y*ry*rr,C0.z+d.z*rx*rr),t=(d.y+1)/2;leaf.card(p,d,d.clone().add(rnd3(1.1)).normalize(),0.14+R()*0.06,cell,shade([0.52,0.56,0.5],[1,1,0.95],t,0.2),R()*6.3);}}
  else if(kind==='spruce'){   // Norway spruce: straight trunk to the tip, whorls of drooping branches in a narrow cone
    const BK=[0.42,0.33,0.26];bark.tube([V(0,0,0),V(0,0.5,0),V(0,0.97,0)],[0.022,0.014,0.004],BK,6);
    const rad=y=>0.2*Math.pow(Math.max(0,1-y),0.95)+0.012;
    for(let y=0.1;y<0.97;y+=0.045){const nb=5+Math.floor(R()*2),r=rad(y);for(let b=0;b<nb;b++){const a=b/nb*Math.PI*2+y*7+R()*0.6,e=V(Math.cos(a)*r,y-r*0.35,Math.sin(a)*r);
        bark.tube([V(0,y,0),V(e.x*0.55,y-r*0.05,e.z*0.55),e],[0.006,0.004,0.002],BK,3);
        for(let k=0;k<3;k++){const t=0.4+k*0.28,p=V(e.x*t,y-r*0.35*t*t,e.z*t),o=V(Math.cos(a),0.55,Math.sin(a)).normalize();
          leaf.card(p,o,V(Math.cos(a)*0.3,1,Math.sin(a)*0.3).add(rnd3(0.6)).normalize(),0.07+r*0.35,cell,shade([0.5,0.55,0.52],[1,1,0.96],(y-0.1)/0.9*0.6+t*0.4,0.15),R()*6.3);}}}}
  else{   // Italian cypress: a dark, tight spindle of scale foliage on a stub of trunk
    bark.tube([V(0,0,0),V(0,0.1,0)],[0.022,0.018],[0.4,0.32,0.26],5);
    const rp=t=>0.088*Math.pow(Math.sin(Math.PI*Math.min(0.999,t*0.97+0.02)),0.65)*(1.18-0.55*t);
    for(let k=0;k<200;k++){const t=Math.pow(R(),0.85),y=0.05+t*0.93,a=R()*Math.PI*2,r=rp(t)*(0.5+0.5*Math.sqrt(R())),o=V(Math.cos(a),0.3,Math.sin(a)).normalize();
      leaf.card(V(Math.cos(a)*r,y,Math.sin(a)*r),o,o.clone().add(rnd3(0.9)).normalize(),0.08+R()*0.04,cell,shade([0.55,0.58,0.52],[1,1,0.96],t,0.15),R()*6.3);}}
  return {bark:bark.build(),leaf:leaf.build()};}
// near materials: bark (vertex colour) and leaves (alpha-cut cards, outward normals kept on both faces, a little sway)
const treeBarkMat=new T.MeshStandardMaterial({vertexColors:true,roughness:0.95});
const treeLeafMat=(()=>{const m=new T.MeshStandardMaterial({map:leafAtlas,alphaTest:0.5,side:T.DoubleSide,vertexColors:true,roughness:0.82});
  m.onBeforeCompile=sh=>{const PP=OW.post&&OW.post.on;m.alphaToCoverage=!!PP;sh.uniforms.uT=OW.uTime;
    sh.vertexShader='uniform float uT;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+
      '#ifdef USE_INSTANCING\n{vec3 b=instanceMatrix[3].xyz;float ph=uT*0.9+b.x*0.07+b.z*0.05;transformed.xz+=vec2(sin(ph),cos(ph*0.8))*0.006*position.y;}\n#endif');
    sh.fragmentShader=sh.fragmentShader.replace('#include <normal_fragment_begin>',T.ShaderChunk.normal_fragment_begin.replace(/#ifdef DOUBLE_SIDED[\s\S]*?#endif/,''));
    if(PP)sh.fragmentShader=sh.fragmentShader.replace('#include <alphatest_fragment>','diffuseColor.a=clamp((diffuseColor.a-0.5)/max(fwidth(diffuseColor.a),1e-4)+0.5,0.0,1.0);');};
  m.customProgramCacheKey=()=>'treeLeaf'+(OW.post&&OW.post.on?'A':'');return m;})();
// bake every kind × variant from 8 directions into albedo + normal atlases (render targets; once, at start-up)
let _treeImp=null;
function treeImpostors(){if(_treeImp)return _treeImp;
  const renderer=OW.renderer,cell=OW.Q.imp,cols=TREE_VIEWS,rows=TREE_KINDS.length*TREE_VAR,S=TREE_S;
  const mkRT=enc=>{const rt=new T.WebGLRenderTarget(cols*cell,rows*cell,{format:T.RGBAFormat,type:T.UnsignedByteType,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,encoding:enc});rt.texture.generateMipmaps=true;rt.texture.anisotropy=4;return rt;};
  const rtA=mkRT(T.sRGBEncoding),rtN=mkRT(T.LinearEncoding),ocam=new T.OrthographicCamera(-S/2,S/2,S/2,-S/2,0.01,10),sc=new T.Scene();
  const aLeaf=new T.MeshBasicMaterial({map:leafAtlas,alphaTest:0.5,side:T.DoubleSide,vertexColors:true,toneMapped:false}),aBark=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  aLeaf.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <alphatest_fragment>','#include <alphatest_fragment>\ndiffuseColor.a=1.0;');};
  const nMat=map=>new T.ShaderMaterial({uniforms:{map:{value:map}},side:T.DoubleSide,
    vertexShader:'varying vec3 vN;varying vec2 vU;void main(){vN=normalize(normalMatrix*normal);vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'uniform sampler2D map;varying vec3 vN;varying vec2 vU;void main(){'+(map?'if(texture2D(map,vU).a<0.5)discard;':'')+'gl_FragColor=vec4(normalize(vN)*0.5+0.5,1.0);}'});
  const nLeaf=nMat(leafAtlas),nBark=nMat(null);
  const linCol=g=>g.clone();
  const prevRT=renderer.getRenderTarget(),prevCol=renderer.getClearColor(new T.Color()),prevA=renderer.getClearAlpha(),prevAuto=renderer.autoClear;renderer.autoClear=false;
  TREE_KINDS.forEach((kind,ki)=>{for(let v=0;v<TREE_VAR;v++){const H=heroTree(kind,v+1),row=ki*TREE_VAR+v,gA=[linCol(H.bark),linCol(H.leaf)];
    const passes=[[rtA,[new T.Mesh(gA[0],aBark),new T.Mesh(gA[1],aLeaf)],kind==='cypress'?0x1d3019:kind==='spruce'?0x1f3a2a:kind==='broad'?0x3a5a2a:0x2e4526],[rtN,[new T.Mesh(H.bark,nBark),new T.Mesh(H.leaf,nLeaf)],0x8080ff]];
    for(let f=0;f<cols;f++){const a=f/cols*Math.PI*2;ocam.position.set(Math.sin(a)*4,S/2,Math.cos(a)*4);ocam.lookAt(0,S/2,0);ocam.updateMatrixWorld();
      passes.forEach(([rt,ms,clr])=>{sc.children.length=0;ms.forEach(m=>sc.add(m));rt.viewport.set(f*cell,row*cell,cell,cell);rt.scissor.set(f*cell,row*cell,cell,cell);rt.scissorTest=true;
        renderer.setRenderTarget(rt);renderer.setClearColor(clr,0);renderer.clear(true,true,false);renderer.render(sc,ocam);});}
    gA.forEach(g=>g.dispose());H.bark.dispose();H.leaf.dispose();}});
  renderer.setRenderTarget(prevRT);renderer.setClearColor(prevCol,prevA);renderer.autoClear=prevAuto;
  _treeImp={albedo:rtA.texture,normal:rtN.texture,S,cols,rows,px:new T.Vector2(cols*cell,rows*cell)};return _treeImp;}
// far trees: an InstancedMesh of quads (instance matrix = base position, yaw, scale (width, height, width)); per-instance
// atlas row (aRow) picks the kind and variant; the vertex shader turns each quad to the camera and picks the view
function treeImpostorMesh(n){const I=treeImpostors(),g=new T.PlaneGeometry(I.S,I.S).translate(0,I.S/2,0);g.setAttribute('aRow',new T.InstancedBufferAttribute(new Float32Array(Math.max(1,n)),1));
  const m=new T.MeshStandardMaterial({map:I.albedo,alphaTest:0.5,roughness:0.9});
  m.onBeforeCompile=sh=>{const PP=OW.post&&OW.post.on;m.alphaToCoverage=!!PP;Object.assign(sh.uniforms,{tNrm:{value:I.normal},uCols:{value:I.cols},uRows:{value:I.rows},uAt:{value:I.px},uNear:OW._treeNearU});
    sh.vertexShader='uniform float uCols,uRows,uNear;\nattribute float aRow;\nvarying vec3 vIR;\nvarying vec3 vIT;\n'+sh.vertexShader
      .replace('#include <begin_vertex>','vec3 ic=instanceMatrix[3].xyz,c0=instanceMatrix[0].xyz;float isx=length(c0),isy=length(instanceMatrix[1].xyz),yaw=atan(-c0.z,c0.x);\n'+
        'vec3 tc=cameraPosition-(modelMatrix*vec4(ic,1.0)).xyz;tc.y=0.0;tc=dot(tc,tc)>1e-6?normalize(tc):vec3(0.0,0.0,1.0);\n'+
        'float fv=mod(floor((atan(tc.x,tc.z)-yaw)/6.2831853*uCols+0.5),uCols),af=fv/uCols*6.2831853+yaw;vIT=vec3(sin(af),0.0,cos(af));vIR=vec3(cos(af),0.0,-sin(af));\n'+
        'vec3 transformed=ic+vec3(tc.z,0.0,-tc.x)*(position.x*isx)+vec3(0.0,position.y*isy,0.0);\n'+
        'vec3 dc=cameraPosition-(modelMatrix*vec4(ic,1.0)).xyz;if(dot(dc.xz,dc.xz)<uNear*uNear)transformed=ic;\n'+   // a hero tree stands here
        '#ifdef USE_MAP\nvUv=vec2((fv+uv.x)/uCols,(aRow+uv.y)/uRows);\n#endif')
      .replace('#include <project_vertex>','vec4 mvPosition=viewMatrix*modelMatrix*vec4(transformed,1.0);gl_Position=projectionMatrix*mvPosition;')
      .replace('#include <worldpos_vertex>','vec4 worldPosition=modelMatrix*vec4(transformed,1.0);');
    sh.fragmentShader='uniform sampler2D tNrm;\nuniform vec2 uAt;\nvarying vec3 vIR;\nvarying vec3 vIT;\n'+sh.fragmentShader
      .replace('#include <normal_fragment_begin>','float faceDirection=1.0;vec3 nb=texture2D(tNrm,vUv).xyz*2.0-1.0;\n'+
        'vec3 normal=normalize((viewMatrix*vec4(normalize(vIR*nb.x+vec3(0.0,nb.y,0.0)+vIT*nb.z),0.0)).xyz);vec3 geometryNormal=normal;')
      // keep distant crowns full: alpha averages down the mip chain, so lift it by the mip level before the cut
      .replace('#include <alphatest_fragment>','{vec2 q=vUv*uAt;float ml=max(0.0,0.5*log2(max(dot(dFdx(q),dFdx(q)),dot(dFdy(q),dFdy(q)))));diffuseColor.a*=1.0+ml*0.3;}\n'+
        (PP?'diffuseColor.a=clamp((diffuseColor.a-0.5)/max(fwidth(diffuseColor.a),1e-4)+0.5,0.0,1.0);':'if(diffuseColor.a<0.5)discard;'));};
  m.customProgramCacheKey=()=>'treeImp'+(OW.post&&OW.post.on?'A':'');return {geo:g,mat:m};}
OW._treeNearU={value:0};
OW.trees=function(recs,opts){opts=opts||{};const near=opts.near||OW.Q.treeNear,root=new T.Group();root.name='trees';OW.scene.add(root);
  const M=new T.Matrix4(),Qt=new T.Quaternion(),Y=new T.Vector3(0,1,0),Pv=new T.Vector3(),Sv=new T.Vector3(),col=new T.Color();
  const place=r=>{Pv.set(r.x,r.y,r.z);Qt.setFromAxisAngle(Y,r.yaw);Sv.set(r.h*r.w,r.h,r.h*r.w);return M.compose(Pv,Qt,Sv);};
  const mkIM=(geo,mat,n,shadow)=>{const im=new T.InstancedMesh(geo,mat,Math.max(1,n));im.instanceColor=new T.InstancedBufferAttribute(new Float32Array(Math.max(1,n)*3).fill(1),3);
    im.castShadow=!!shadow;im.receiveShadow=true;root.add(im);return im;};
  // far: every tree, once
  const {geo,mat}=treeImpostorMesh(recs.length),far=mkIM(geo,mat,recs.length,false),row=geo.attributes.aRow;
  recs.forEach((r,i)=>{place(r);far.setMatrixAt(i,M);const k=0.82+((i*7919)%97)/97*0.2;far.setColorAt(i,col.setRGB(k,k*1.02,k*0.97));row.setX(i,TREE_KINDS.indexOf(r.k)*TREE_VAR+(i&1));});
  fitInstBounds(far);
  // near: per species, bark + leaves; capacity from the densest neighbourhood (grid cells of 32 m)
  const CS=32,grid=new Map(),key=(x,z)=>Math.floor(x/CS)+','+Math.floor(z/CS);recs.forEach((r,i)=>{const k=key(r.x,r.z);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(i);});
  let dens=0;grid.forEach(l=>dens=Math.max(dens,l.length));const cap=Math.max(1,Math.min(recs.length,Math.ceil(dens*Math.PI*Math.pow(near/CS+1,2))));
  const H={};[...new Set(recs.map(r=>r.k))].forEach(k=>{const h=heroTree(k,1);H[k]={bark:mkIM(h.bark,treeBarkMat,cap,true),leaf:mkIM(h.leaf,treeLeafMat,cap,true)};
    [H[k].bark,H[k].leaf].forEach(im=>{im.frustumCulled=false;im.layers.enable(1);im.layers.enable(2);});});
  const last=new T.Vector3(1e9,0,0);
  const update=()=>{const p=OW.camera.position;OW._treeNearU.value=near;if(p.distanceToSquared(last)<64)return;last.copy(p);
    Object.values(H).forEach(s=>{s.bark.count=s.leaf.count=0;});const r0=Math.ceil(near/CS),cx=Math.floor(p.x/CS),cz=Math.floor(p.z/CS);
    for(let x=cx-r0;x<=cx+r0;x++)for(let z=cz-r0;z<=cz+r0;z++){const L=grid.get(x+','+z);if(!L)continue;
      for(const i of L){const r=recs[i];if((r.x-p.x)*(r.x-p.x)+(r.z-p.z)*(r.z-p.z)>=near*near)continue;const s=H[r.k];if(s.leaf.count>=cap)continue;place(r);const n=s.leaf.count++;s.bark.count++;
        s.bark.setMatrixAt(n,M);s.leaf.setMatrixAt(n,M);const k=0.86+((i*7919)%97)/97*0.16;s.leaf.setColorAt(n,col.setRGB(k,k*1.02,k*0.97));}}
    Object.values(H).forEach(s=>{s.bark.instanceMatrix.needsUpdate=s.leaf.instanceMatrix.needsUpdate=true;if(s.leaf.instanceColor)s.leaf.instanceColor.needsUpdate=true;});};
  OW.onLate(update);update();return {root,far,heroes:H,count:recs.length};};
// tree records from the land cover: forest cells get a jittered grid of trees, parks and gardens a scattering, plus
// OSM's single trees; nothing on water, roads, buildings or cliffs. kindAt(x,z,altitude,cover,rand) picks a species.
OW.forest=function(W,ter,opts){opts=Object.assign({spacing:8,kindAt:null,town:null,roads:null},opts||{});const R=OW.rng(23),out=[],sp=opts.spacing*(OW.QUALITY==='low'?1.25:1);
  const kindAt=opts.kindAt||((x,z,alt,cv,r)=>cv==='f'?(alt>800||r()<0.55?'spruce':'broad'):cv==='s'?'round':'broad');
  const dens={f:1,s:0.25,g:0.04,p:0.02,'.':0.012,r:0.03,a:0.004};const tmp=new T.Vector3(),RR=W.R-4;
  const ok=(x,z)=>{if(Math.abs(x)>RR||Math.abs(z)>RR||ter.isWater(x,z))return false;if(ter.normalAt(x,z,tmp).y<0.72)return false;
    if(opts.roads&&opts.roads.onRoad(x,z))return false;if(opts.town&&opts.town.occupied(x,z,1.5))return false;return true;};
  const add=(x,z,cv)=>{const y=ter.heightAt(x,z),alt=y+W.h0,k=kindAt(x,z,alt,cv,R),h=(k==='spruce'?22:k==='broad'?17:k==='pine'?13:k==='cypress'?12:7)*(0.75+R()*0.5);
    out.push({k,x,y:y-0.2,z,h,w:0.9+R()*0.25,yaw:R()*6.3});};
  for(let z=-RR;z<RR;z+=sp)for(let x=-RR;x<RR;x+=sp){const px=x+(R()-0.5)*sp*0.9,pz=z+(R()-0.5)*sp*0.9,cv=ter.coverAt(px,pz),d=dens[cv]||0;if(R()>d)continue;if(ok(px,pz))add(px,pz,cv);}
  (W.trees||[]).forEach(([x,z])=>{if(ok(x,z))add(x,z,'g');});return out;};
