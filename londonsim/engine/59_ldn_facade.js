// ===================== 59 London measured façades =====================
// OW.ldnFacades(specs, {groundAt}) -> THREE.Group: buildings modelled to measurements (photos + LiDAR), not styles.
// A spec: {id, foot:[[x,z]...], top, roof:{kind:'flat'|'mansard', h, inner:[[x,z]...], mat, col}, wall:{mat, col},
//   fronts:[{a:[x,z], b:[x,z], segs:[SEG...]}]}. SEG = one real building front along a→b, metres from a:
//   {u0, u1, mat, col, trim, frame, top, floors:[h...], cols:[{x, w}], win:[{h, sill, head, sur, bars, bal, skip:[i]}],
//    ground:{kind:'shop'|'door'|'blank'|'arcade', units:[{x0, x1, bg, fg, text, door:{x, w}}], doors:[{x, w, h}], h},
//    bands:[z...], cornice:{z, d, h}, pil:{xs:[x], w}, quoins:bool, rust:'none'|'ground'}
// Everything is real geometry (reveals, sills, frames, glazing bars, cornices, fascias), merged per material.
OW.ldnFacadeMats=function(){if(OW._fMats)return OW._fMats;const TX=OW.ldnTextures();
  const night=OW.ldnNightU;
  const wall=new T.MeshStandardMaterial({vertexColors:true,roughness:0.9});
  wall.onBeforeCompile=sh=>{Object.assign(sh.uniforms,{tPl:{value:TX.plaster},uWet:OW.ldnWetU});
    sh.vertexShader='attribute float aM;\nvarying float vM;\nvarying vec2 vQ;\n'+sh.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvM=aM;vQ=uv;');
    sh.fragmentShader='uniform sampler2D tPl;uniform float uWet;\nvarying float vM;\nvarying vec2 vQ;\nfloat fh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float fRo=0.9;{vec3 c=diffuseColor.rgb;float m=floor(vM+0.5);vec2 q=vQ;float n=texture2D(tPl,q/3.0).g,big=texture2D(tPl,q*vec2(0.05,0.03)).g;
float fw=length(fwidth(q));
if(m>0.5&&m<2.5){vec2 bp=q/vec2(0.225,0.075);bp.x+=mod(floor(bp.y),2.0)*0.5;vec2 cl=floor(bp),fb=fract(bp);float bv=fh(cl);
  vec3 bc=c*(0.72+0.5*bv)*(1.0-0.3*step(0.94,fh(cl*1.7)));float mort=max(step(fb.y,0.13),step(fb.x,0.04));bc=mix(bc,vec3(0.62,0.6,0.55),mort*(1.0-smoothstep(0.02,0.05,fw)));c=mix(bc,c,smoothstep(0.03,0.08,fw));c*=0.85+0.25*n;fRo=0.92;}
else if(m>2.5&&m<3.5){vec2 sp=q/vec2(0.9,0.38);sp.x+=mod(floor(sp.y),2.0)*0.5;vec2 sf=fract(sp);float j=max(step(sf.y,0.03),step(sf.x,0.015));c*=(0.9+0.12*fh(floor(sp)))*(0.88+0.18*n);c=mix(c,c*0.8,j*(1.0-smoothstep(0.02,0.06,fw)));fRo=0.85;}
else if(m>3.5&&m<4.5){vec2 sp=q/vec2(1.2,0.5);sp.x+=mod(floor(sp.y),2.0)*0.5;vec2 sf=fract(sp);float j=max(smoothstep(0.08,0.0,sf.y),smoothstep(0.04,0.0,sf.x));c*=(0.85+0.15*fh(floor(sp)))*(0.85+0.2*n);c*=1.0-0.45*j;fRo=0.88;}
else if(m>4.5&&m<5.5){vec2 sp=q/vec2(0.6,0.3);vec2 sf=fract(sp);float j=max(step(sf.y,0.04),step(sf.x,0.03));c*=(0.92+0.08*fh(floor(sp)))*(0.94+0.08*n);c=mix(c,c*0.75,j);fRo=0.4;}
else if(m>5.5&&m<6.5){c*=0.8+0.3*n;fRo=0.95;}
else if(m>7.5&&m<8.5){float g=fract(q.y/0.46);c*=(0.88+0.14*n)*(g<0.07?0.62:1.0);fRo=0.8;}
else{c*=0.88+0.16*n;fRo=0.8;}
c*=0.86+0.2*big;c*=1.0-0.22*uWet*smoothstep(1.5,0.0,q.y);diffuseColor.rgb=c;}`).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=fRo;');};
  wall.customProgramCacheKey=()=>'ldnFWall';
  const trim=new T.MeshStandardMaterial({vertexColors:true,roughness:0.78});
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:0.42});
  const glass=new T.MeshStandardMaterial({vertexColors:true,roughness:0.05,metalness:0.0,envMapIntensity:1.3});
  glass.onBeforeCompile=sh=>{sh.uniforms.uNight=night;sh.vertexShader='attribute float aE;\nvarying float vE;\n'+sh.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvE=aE;');
    sh.fragmentShader='uniform float uNight;\nvarying float vE;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\nfloat shop=step(0.95,vE);totalEmissiveRadiance+=vec3(1.0,0.78,0.5)*vE*uNight*mix(1.6,0.75,shop)+vec3(0.55,0.5,0.44)*shop*(1.0-uNight)*0.35;');};
  glass.customProgramCacheKey=()=>'ldnFGlass';
  const roof=new T.MeshStandardMaterial({vertexColors:true,roughness:0.85});
  // fascia lettering: one canvas atlas, 8 x 16 slots of 256 x 64
  const cv=document.createElement('canvas');cv.width=2048;cv.height=1024;const g=cv.getContext('2d');
  const signTex=new T.CanvasTexture(cv);signTex.anisotropy=8;signTex.encoding=T.sRGBEncoding;
  const sign=new T.MeshStandardMaterial({map:signTex,roughness:0.5,emissive:0xffffff,emissiveMap:signTex,emissiveIntensity:0});
  OW.onLate(()=>{sign.emissiveIntensity=0.35*night.value;});
  let slot=0;const signSlot=(text,bg,fg)=>{const k=slot++%128,sx=(k%8)*256,sy=Math.floor(k/8)*64;g.fillStyle=bg||'#1d2a3a';g.fillRect(sx,sy,256,64);
    if(text){g.fillStyle=fg||'#f4f1ea';let fs=40;g.font=`600 ${fs}px Georgia, 'Times New Roman', serif`;while(g.measureText(text).width>236&&fs>14){fs-=2;g.font=`600 ${fs}px Georgia, 'Times New Roman', serif`;}
      g.textAlign='center';g.textBaseline='middle';g.fillText(text,sx+128,sy+34);}
    signTex.needsUpdate=true;return [sx/2048,1-(sy+64)/1024,(sx+256)/2048,1-sy/1024];};
  OW._fMats={wall,trim,paint,glass,roof,sign,signSlot};return OW._fMats;};

OW.ldnFacades=function(specs,o){const M=OW.ldnFacadeMats(),groundAt=o.groundAt;
  const mk=()=>({P:[],N:[],C:[],U:[],X:[]}),Bf={wall:mk(),trim:mk(),paint:mk(),glass:mk(),roof:mk(),sign:mk()};
  const MAT={render:0,stock:1,redbrick:2,yellowbrick:1,brick:1,stone:3,portland:3,granite:4,rusticated:4,terracotta:5,faience:5,concrete:6,glass:7,stucco:0,ruststucco:8};
  const col=h=>{const c=OW.lin(typeof h==='string'?parseInt(h.replace('#',''),16):h);return [c.r,c.g,c.b];};
  // one quad in world space; flips so the face looks along n
  const quad=(B,v,n,c,uv,x)=>{const ax=v[1][0]-v[0][0],ay=v[1][1]-v[0][1],az=v[1][2]-v[0][2],bx=v[2][0]-v[0][0],by=v[2][1]-v[0][1],bz=v[2][2]-v[0][2];
    const cx=ay*bz-az*by,cy=az*bx-ax*bz,cz=ax*by-ay*bx,flip=cx*n[0]+cy*n[1]+cz*n[2]<0,ord=v.length===4?(flip?[0,3,2,0,2,1]:[0,1,2,0,2,3]):(flip?[0,2,1]:[0,1,2]);
    for(const i of ord){const p=v[i];B.P.push(p[0],p[1],p[2]);B.N.push(n[0],n[1],n[2]);B.C.push(c[0],c[1],c[2]);B.U.push(uv[i][0],uv[i][1]);B.X.push(x||0);}};
  for(const S of specs){
    let base=1e9;for(const p of S.foot)base=Math.min(base,groundAt(p[0],p[1]));if(!isFinite(base))base=0;
    const fc=S.foot.reduce((a,p)=>[a[0]+p[0]/S.foot.length,a[1]+p[1]/S.foot.length],[0,0]);
    const inF=(x,z)=>{let c=false;const P=S.foot;for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[i],b=P[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
    const out=(mx,mz,n)=>inF(mx+n[0]*0.3,mz+n[1]*0.3)?[-n[0],-n[1]]:n;   // a wall's normal points out of the footprint
    // ---- the fronts
    for(const F of S.fronts){const a=F.a,b=F.b,L=Math.hypot(b[0]-a[0],b[1]-a[1]),e=[(b[0]-a[0])/L,(b[1]-a[1])/L];
      const nv=out((a[0]+b[0])/2,(a[1]+b[1])/2,[e[1],-e[0]]);
      const W=(u,v,w)=>[a[0]+e[0]*u+nv[0]*w,base+v,a[1]+e[1]*u+nv[1]*w];
      const NF=[nv[0],0,nv[1]],NB=[-nv[0],0,-nv[1]],NU=[0,1,0],ND=[0,-1,0],NL=[-e[0],0,-e[1]],NR=[e[0],0,e[1]];
      const q4=(B,u0,u1,v0,v1,w,n,c,x)=>quad(B,[W(u0,v0,w),W(u1,v0,w),W(u1,v1,w),W(u0,v1,w)],n,c,[[u0,v0],[u1,v0],[u1,v1],[u0,v1]],x);
      const box=(B,u0,u1,v0,v1,w0,w1,c,x,nob)=>{q4(B,u0,u1,v0,v1,w1,NF,c,x);
        quad(B,[W(u0,v1,w0),W(u1,v1,w0),W(u1,v1,w1),W(u0,v1,w1)],NU,c,[[u0,w0],[u1,w0],[u1,w1],[u0,w1]],x);
        if(!nob)quad(B,[W(u0,v0,w0),W(u1,v0,w0),W(u1,v0,w1),W(u0,v0,w1)],ND,c,[[u0,w0],[u1,w0],[u1,w1],[u0,w1]],x);
        quad(B,[W(u0,v0,w0),W(u0,v0,w1),W(u0,v1,w1),W(u0,v1,w0)],NL,c,[[w0,v0],[w1,v0],[w1,v1],[w0,v1]],x);
        quad(B,[W(u1,v0,w0),W(u1,v0,w1),W(u1,v1,w1),W(u1,v1,w0)],NR,c,[[w0,v0],[w1,v0],[w1,v1],[w0,v1]],x);};
      // wall with rectangular holes (arched holes carry .arch and get their spandrels filled)
      const wallHoles=(u0,u1,v0,v1,holes,m,c,rustH)=>{const X=[u0,u1],Y=[v0,v1];for(const h of holes){const top=h.y1+(h.arch?(h.x1-h.x0)/2:0);X.push(h.x0,h.x1);Y.push(h.y0,top);}
        const xs=[...new Set(X.filter(x=>x>=u0-1e-6&&x<=u1+1e-6).map(x=>+x.toFixed(4)))].sort((p,q)=>p-q),ys=[...new Set(Y.filter(y=>y>=v0-1e-6&&y<=v1+1e-6).map(y=>+y.toFixed(4)))].sort((p,q)=>p-q);
        const inH=(x,y)=>holes.some(h=>x>h.x0&&x<h.x1&&y>h.y0&&y<h.y1+(h.arch?(h.x1-h.x0)/2:0));
        for(let j=0;j<ys.length-1;j++){const ym=(ys[j]+ys[j+1])/2;let run=null;
          for(let i=0;i<xs.length-1;i++){const xm=(xs[i]+xs[i+1])/2,solid=!inH(xm,ym);
            if(solid&&run===null)run=xs[i];if((!solid||i===xs.length-2)&&run!==null){const xe=solid?xs[i+1]:xs[i];if(xe>run)q4(Bf.wall,run,xe,ys[j],ys[j+1],0,NF,c,(rustH&&ym<rustH)?8:m);run=null;}}}
        for(const h of holes)if(h.arch){const r=(h.x1-h.x0)/2,xc=h.x0+r,K=10;for(let k=0;k<K;k++){const t0=Math.PI*k/K,t1=Math.PI*(k+1)/K,p0=[xc+r*Math.cos(t0),h.y1+r*Math.sin(t0)],p1=[xc+r*Math.cos(t1),h.y1+r*Math.sin(t1)];
          const cx=k<K/2?h.x1:h.x0;quad(Bf.wall,[W(p0[0],p0[1],0),W(p1[0],p1[1],0),W(cx,h.y1+r,0)],NF,c,[[p0[0],p0[1]],[p1[0],p1[1]],[cx,h.y1+r]],m);}}};
      const glassAt=(x0,x1,y0,y1,w,lit,arch)=>{q4(Bf.glass,x0,x1,y0,y1,w,NF,col('#15191d'),lit);
        if(arch){const r=(x1-x0)/2,xc=x0+r,K=10;for(let k=0;k<K;k++){const t0=Math.PI*k/K,t1=Math.PI*(k+1)/K;quad(Bf.glass,[W(xc,y1,w),W(xc+r*Math.cos(t0),y1+r*Math.sin(t0),w),W(xc+r*Math.cos(t1),y1+r*Math.sin(t1),w)],NF,col('#15191d'),[[0,0],[0,0],[0,0]],lit);}}};
      const reveal=(h,d,c,m)=>{const top=h.y1;
        quad(Bf.wall,[W(h.x0,h.y0,0),W(h.x0,h.y0,-d),W(h.x0,top,-d),W(h.x0,top,0)],NR,c,[[0,h.y0],[d,h.y0],[d,top],[0,top]],m);
        quad(Bf.wall,[W(h.x1,h.y0,0),W(h.x1,h.y0,-d),W(h.x1,top,-d),W(h.x1,top,0)],NL,c,[[0,h.y0],[d,h.y0],[d,top],[0,top]],m);
        quad(Bf.wall,[W(h.x0,h.y0,0),W(h.x1,h.y0,0),W(h.x1,h.y0,-d),W(h.x0,h.y0,-d)],NU,c,[[h.x0,0],[h.x1,0],[h.x1,d],[h.x0,d]],m);
        if(!h.arch)quad(Bf.wall,[W(h.x0,top,0),W(h.x1,top,0),W(h.x1,top,-d),W(h.x0,top,-d)],ND,c,[[h.x0,0],[h.x1,0],[h.x1,d],[h.x0,d]],m);
        else{const r=(h.x1-h.x0)/2,xc=h.x0+r,K=10;for(let k=0;k<K;k++){const t0=Math.PI*k/K,t1=Math.PI*(k+1)/K,p0=[xc+r*Math.cos(t0),top+r*Math.sin(t0)],p1=[xc+r*Math.cos(t1),top+r*Math.sin(t1)];
          quad(Bf.wall,[W(p0[0],p0[1],0),W(p1[0],p1[1],0),W(p1[0],p1[1],-d),W(p0[0],p0[1],-d)],[-Math.cos((t0+t1)/2)*e[0],-Math.sin((t0+t1)/2),-Math.cos((t0+t1)/2)*e[1]],c,[[0,0],[1,0],[1,d],[0,d]],m);}}};
      const sash=(x0,x1,y0,y1,w,bars,fc)=>{const t=0.055,bt=0.028,P=Bf.paint;
        box(P,x0,x0+t,y0,y1,w-0.02,w+0.03,fc);box(P,x1-t,x1,y0,y1,w-0.02,w+0.03,fc);box(P,x0,x1,y0,y0+t,w-0.02,w+0.03,fc);box(P,x0,x1,y1-t,y1,w-0.02,w+0.03,fc);
        const ym=(y0+y1)/2,vb=(n,ya,yb)=>{for(let k=1;k<n;k++){const xx=x0+(x1-x0)*k/n;box(P,xx-bt/2,xx+bt/2,ya,yb,w-0.01,w+0.02,fc);}},hb=(n,ya,yb)=>{for(let k=1;k<n;k++){const yy=ya+(yb-ya)*k/n;box(P,x0,x1,yy-bt/2,yy+bt/2,w-0.01,w+0.02,fc);}};
        if(bars==='plate')return;
        if(bars==='case'){vb(2,y0,y1);hb(1,y0,y1);box(P,x0,x1,y0+(y1-y0)*0.72-0.03,y0+(y1-y0)*0.72+0.03,w-0.01,w+0.03,fc);return;}
        box(P,x0,x1,ym-0.035,ym+0.035,w-0.01,w+0.035,fc);
        if(bars==='6/6'){vb(3,y0,y1);hb(2,y0,ym);hb(2,ym,y1);}else if(bars==='4/4'){vb(2,y0,y1);hb(2,y0,ym);hb(2,ym,y1);}else if(bars==='2/2')vb(2,y0,y1);else if(bars==='8/8'){vb(4,y0,y1);hb(2,y0,ym);hb(2,ym,y1);}};
      const lit=(k)=>{const s=Math.sin(k*12.9898+S.id.length*7.1)*43758.5453;return (s-Math.floor(s))<0.45?0.9:0;};   // shop glazing passes 1.0: lit by day too
      for(const G of F.segs){const u0=G.u0,u1=G.u1,m=MAT[G.mat]??1,c=col(G.col||'#b9a882'),tc=col(G.trim||'#d8d2c4'),fcol=col(G.frame||'#f1efe8'),top=G.top;
        const fl=G.floors||[4,3.4],gh=G.ground&&G.ground.h||fl[0];const holes=[];const rec=m===7?0.04:(G.rec||0.16);
        const fbase=[];{let z=0;for(const h of fl){fbase.push(z);z+=h;}}
        // upper-floor windows
        for(let f=1;f<fl.length;f++){const Wn=(G.win&&(G.win[f-1]||G.win[G.win.length-1]))||{h:1.8,sill:0.9,bars:'2/2'};if(fbase[f]>=top-0.5)break;
          (G.cols||[]).forEach((cc,ci)=>{if(Wn.skip&&Wn.skip.includes(ci))return;const x0=u0+cc.x-(Wn.w||cc.w)/2,x1=u0+cc.x+(Wn.w||cc.w)/2,y0=fbase[f]+(Wn.sill??0.9);let y1=Math.min(y0+Wn.h,top-0.3);if(Wn.head==='arch')y1-=(x1-x0)/2;
            if(x0<u0+0.1||x1>u1-0.1||y1<=y0+0.2)return;holes.push({x0,x1,y0,y1,arch:Wn.head==='arch',W:Wn,f,ci});});}
        // ground floor
        const Gd=G.ground||{kind:'blank'};const units=[];
        if(Gd.kind==='shop'){for(const un of (Gd.units||[{x0:0,x1:u1-u0}])){const x0=u0+un.x0,x1=u0+un.x1,pw=Math.min(0.4,(x1-x0)*0.08),fh=un.fh||Math.min(0.85,gh*0.2);
            holes.push({x0:x0+pw,x1:x1-pw,y0:0,y1:gh-0.15-fh,shop:true});units.push({x0,x1,pw,fh,un});}}
        else if(Gd.kind==='door'||Gd.kind==='arcade'){for(const d of (Gd.doors||[])){const x0=u0+d.x-d.w/2,x1=u0+d.x+d.w/2,arch=Gd.kind==='arcade'||d.arch;let y1=Math.min(d.h||2.8,gh-0.4);if(arch)y1-=d.w/2;holes.push({x0,x1,y0:0,y1,arch,door:true});}
          for(const w of (Gd.windows||[])){const x0=u0+w.x-w.w/2,x1=u0+w.x+w.w/2;holes.push({x0,x1,y0:w.sill||1.0,y1:Math.min((w.sill||1.0)+(w.h||1.9),gh-0.4),W:{bars:w.bars||'2/2',sur:'none'},f:0,ci:-1});}}
        wallHoles(u0,u1,0,top,holes,m,c,G.rust==='ground'?gh:(G.rust==='all'?top:0));
        // openings: reveals, glazing, frames, sills, surrounds, balconies
        for(const h of holes){if(h.shop)continue;const d=h.door?0.32:rec;reveal(h,d,c,m);
          if(h.door){q4(Bf.paint,h.x0,h.x1,h.y0,h.y1,-d,NF,col(G.door||'#1c2430'));if(h.arch)glassAt(h.x0,h.x1,h.y1,h.y1,-d+0.01,0.6,true);continue;}
          glassAt(h.x0,h.x1,h.y0,h.y1,-d,lit(h.f*31+h.ci),h.arch);sash(h.x0,h.x1,h.y0,h.y1,-d+0.04,h.W.bars||'2/2',fcol);
          box(Bf.trim,h.x0-0.07,h.x1+0.07,h.y0-0.11,h.y0,-0.02,0.09,tc);
          const sur=h.W.sur||'none',top2=h.y1+(h.arch?(h.x1-h.x0)/2:0);
          if(sur==='band'||sur==='pediment'||sur==='cap'){if(sur!=='cap'){box(Bf.trim,h.x0-0.13,h.x0,h.y0,top2,0,0.04,tc);box(Bf.trim,h.x1,h.x1+0.13,h.y0,top2,0,0.04,tc);box(Bf.trim,h.x0-0.13,h.x1+0.13,top2,top2+0.13,0,0.04,tc);}
            if(sur==='pediment'||sur==='cap'){box(Bf.trim,h.x0-0.22,h.x1+0.22,top2+0.13,top2+0.3,-0.01,0.16,tc);}
            if(sur==='pediment'){const xc=(h.x0+h.x1)/2,hw=(h.x1-h.x0)/2+0.22,ph=0.38;quad(Bf.trim,[W(xc-hw,top2+0.3,0.12),W(xc+hw,top2+0.3,0.12),W(xc,top2+0.3+ph,0.12)],NF,tc,[[0,0],[1,0],[0.5,1]]);
              const sl=(s)=>quad(Bf.trim,[W(xc+s*hw,top2+0.3,0.14),W(xc,top2+0.3+ph,0.14),W(xc,top2+0.3+ph,-0.01),W(xc+s*hw,top2+0.3,-0.01)],[s*e[0]*0.4,0.9,s*e[1]*0.4],tc,[[0,0],[1,0],[1,1],[0,1]]);sl(-1);sl(1);}}
          if(sur==='arch'&&h.arch){const r=(h.x1-h.x0)/2+0.12,xc=(h.x0+h.x1)/2,K=9;for(let k=0;k<K;k++){const t=Math.PI*(k+0.5)/K;box(Bf.trim,xc+r*Math.cos(t)-0.11,xc+r*Math.cos(t)+0.11,h.y1+r*Math.sin(t)-0.09,h.y1+r*Math.sin(t)+0.09,0,0.05,tc);}}
          if(h.W.bal==='iron'||h.W.bal==='stone'){const fz=fbase[h.f],bx0=h.x0-0.15,bx1=h.x1+0.15,dep=0.45;
            box(Bf.trim,bx0,bx1,fz-0.12,fz+0.02,0,dep,tc);
            if(h.W.bal==='stone')box(Bf.trim,bx0,bx1,fz+0.02,fz+0.95,dep-0.16,dep,tc);
            else{const ic=col('#1a1c1e');box(Bf.paint,bx0,bx1,fz+0.88,fz+0.93,dep-0.06,dep-0.01,ic);for(let x=bx0+0.06;x<bx1;x+=0.12)box(Bf.paint,x-0.01,x+0.01,fz+0.02,fz+0.88,dep-0.05,dep-0.03,ic);
              box(Bf.paint,bx0,bx0+0.03,fz+0.02,fz+0.9,0,dep,ic);box(Bf.paint,bx1-0.03,bx1,fz+0.02,fz+0.9,0,dep,ic);}}}
        // shopfronts: pilasters, fascia with the name, stall riser, glazing with mullions, door
        for(const U of units){const un=U.un,bg=col(un.bg||'#20262e'),ys=gh-0.15-U.fh,riser=un.riser??0.45;
          box(Bf.paint,U.x0,U.x0+U.pw,0,gh-0.05,0,0.14,bg);box(Bf.paint,U.x1-U.pw,U.x1,0,gh-0.05,0,0.14,bg);
          box(Bf.paint,U.x0+U.pw,U.x1-U.pw,ys,gh-0.15,0,0.17,bg);box(Bf.trim,U.x0,U.x1,gh-0.15,gh-0.02,-0.01,0.24,tc);
          const sl=M.signSlot(un.text||'',un.bg,un.fg),tw=Math.min(U.x1-U.x0-2*U.pw-0.2,(U.fh-0.1)*4.0),tx0=(U.x0+U.x1)/2-tw/2;
          quad(Bf.sign,[W(tx0,ys+0.05,0.172),W(tx0+tw,ys+0.05,0.172),W(tx0+tw,ys+U.fh-0.05,0.172),W(tx0,ys+U.fh-0.05,0.172)],NF,[1,1,1],[[sl[0],sl[1]],[sl[2],sl[1]],[sl[2],sl[3]],[sl[0],sl[3]]]);
          const gx0=U.x0+U.pw,gx1=U.x1-U.pw,dg=0.16;
          box(Bf.paint,gx0,gx1,0,riser,-dg,-dg+0.06,col(un.riserCol||un.bg||'#20262e'));
          quad(Bf.paint,[W(gx0,riser,0),W(gx0,riser,-dg),W(gx0,ys,-dg),W(gx0,ys,0)],NR,bg,[[0,0],[1,0],[1,1],[0,1]]);quad(Bf.paint,[W(gx1,riser,0),W(gx1,riser,-dg),W(gx1,ys,-dg),W(gx1,ys,0)],NL,bg,[[0,0],[1,0],[1,1],[0,1]]);
          quad(Bf.paint,[W(gx0,ys,0),W(gx1,ys,0),W(gx1,ys,-dg),W(gx0,ys,-dg)],ND,bg,[[0,0],[1,0],[1,1],[0,1]]);
          glassAt(gx0,gx1,riser,ys,-dg,1.0,false);
          const nm=Math.max(1,Math.round((gx1-gx0)/1.7));for(let k=1;k<nm;k++){const xx=gx0+(gx1-gx0)*k/nm;box(Bf.paint,xx-0.04,xx+0.04,riser,ys,-dg,-dg+0.07,bg);}
          box(Bf.paint,gx0,gx1,ys-0.06,ys,-dg,-dg+0.07,bg);
          if(un.door){const dx0=U.x0+un.door.x-un.door.w/2,dx1=dx0+un.door.w;box(Bf.paint,dx0,dx1,0,Math.min(2.5,ys-0.1),-dg-0.01,-dg+0.08,col(un.doorCol||'#2a2a2a'));glassAt(dx0+0.12,dx1-0.12,0.9,Math.min(2.3,ys-0.2),-dg+0.085,0.8,false);}}
        // horizontal mouldings, cornice, pilasters, quoins
        for(const z of (G.bands||[]))box(Bf.trim,u0,u1,z-0.12,z+0.12,0,0.07,tc);
        if(G.cornice){const C=G.cornice,z=C.z,d=C.d||0.5,hh=C.h||0.6,pr=[[0,0],[0.25*d,0],[0.25*d,0.22*hh],[0.5*d,0.35*hh],[0.85*d,0.72*hh],[d,0.78*hh],[d,hh],[0,hh]];
          for(let k=0;k<pr.length-1;k++){const p=pr[k],q=pr[k+1],dw=q[0]-p[0],dv=q[1]-p[1],ln=Math.hypot(dw,dv)||1,nw=dv/ln,nvv=-dw/ln;
            quad(Bf.trim,[W(u0,z+p[1],p[0]),W(u1,z+p[1],p[0]),W(u1,z+q[1],q[0]),W(u0,z+q[1],q[0])],[nv[0]*nw,nvv,nv[1]*nw],tc,[[u0,p[1]],[u1,p[1]],[u1,q[1]],[u0,q[1]]]);}
          for(const [uu,nn] of [[u0,NL],[u1,NR]])for(let k=1;k<pr.length-2;k++)quad(Bf.trim,[W(uu,z+pr[0][1],0),W(uu,z+pr[k][1],pr[k][0]),W(uu,z+pr[k+1][1],pr[k+1][0])],nn,tc,[[0,0],[0,0],[0,0]]);
          quad(Bf.trim,[W(u0,z,0),W(u0,z+pr[pr.length-2][1],pr[pr.length-2][0]),W(u0,z+hh,0)],NL,tc,[[0,0],[0,0],[0,0]]);quad(Bf.trim,[W(u1,z,0),W(u1,z+pr[pr.length-2][1],pr[pr.length-2][0]),W(u1,z+hh,0)],NR,tc,[[0,0],[0,0],[0,0]]);}
        if(G.pil)for(const x of G.pil.xs){const pw=(G.pil.w||0.6)/2,z0=G.pil.z0??gh,z1=G.pil.z1??(G.cornice?G.cornice.z:top-0.6);box(Bf.trim,u0+x-pw,u0+x+pw,z0,z1,0,0.1,tc);}
        if(G.quoins){for(const [ue,dir] of [[u0,1],[u1,-1]]){let z=gh,k=0;while(z<(G.cornice?G.cornice.z:top-0.6)-0.3){const w=k%2?0.45:0.85,x0=dir>0?ue:ue-w,x1=dir>0?ue+w:ue;box(Bf.trim,x0,x1,z+0.02,z+0.38,0,0.03,tc);z+=0.4;k++;}}}
        // parapet cap, or a balustrade
        if(G.balus&&G.cornice){const z=G.cornice.z+(G.cornice.h||0.6),zt=top;box(Bf.trim,u0,u1,z,z+0.18,-0.25,0.04,tc);box(Bf.trim,u0,u1,zt-0.16,zt,-0.3,0.08,tc);
          for(let x=u0+0.2;x<u1-0.1;x+=0.32)box(Bf.trim,x-0.07,x+0.07,z+0.18,zt-0.16,-0.18,-0.04,tc);}
        else box(Bf.trim,u0,u1,top-0.08,top+0.05,-0.3,0.06,tc,0,true);
        // front mansard storey with dormers
        if(G.mansard){const Mn=G.mansard,hm=Mn.h||3,st=Mn.set||1.3,mc=col(Mn.col||'#5d636b'),y0=top,y1=top+hm,sl=[nv[0]*hm,st,nv[1]*hm];
          quad(Bf.roof,[W(u0,y0,-0.25),W(u1,y0,-0.25),W(u1,y1,-0.25-st),W(u0,y1,-0.25-st)],sl,mc,[[u0,0],[u1,0],[u1,hm*1.2],[u0,hm*1.2]]);
          quad(Bf.roof,[W(u0,y1,-0.25-st),W(u1,y1,-0.25-st),W(u1,y1,-0.25-st-4),W(u0,y1,-0.25-st-4)],NU,mc,[[0,0],[1,0],[1,1],[0,1]]);
          for(const [uu,nn] of [[u0,NL],[u1,NR]]){quad(Bf.roof,[W(uu,y0,-0.25),W(uu,y1,-0.25-st),W(uu,y1,-4.25-st),W(uu,y0,-4.25-st)],nn,mc,[[0,0],[1,0],[1,1],[0,1]]);}
          if(Mn.dormers!==false)for(const cc of (G.cols||[])){const dw=Math.min(cc.w+0.3,1.6),x0=u0+cc.x-dw/2,x1=x0+dw,dz0=y0+0.35,dz1=Math.min(y1-0.3,dz0+1.9),wf=-0.25-st*(dz0-y0)/hm+0.05;
            box(Bf.trim,x0,x1,dz0,dz1,wf-1.2,wf,tc);box(Bf.trim,x0-0.08,x1+0.08,dz1,dz1+0.14,wf-1.2,wf+0.08,tc);
            glassAt(x0+0.15,x1-0.15,dz0+0.15,dz1-0.15,wf+0.005,lit(cc.x*7),false);sash(x0+0.15,x1-0.15,dz0+0.15,dz1-0.15,wf+0.03,'2/2',fcol);}}
        // oriel bays
        for(const O of (G.oriels||[])){const x0=u0+O.x0,x1=u0+O.x1,z0=O.z0,z1=O.z1,d=O.d||0.7,oc=col(O.col||G.col||'#d8d0bf'),fr=col(O.frame||G.frame||'#2b2f33');
          box(Bf.trim,x0,x1,z0-0.25,z0,0,d+0.05,oc);box(Bf.trim,x0-0.05,x1+0.05,z1,z1+0.22,0,d+0.1,oc);
          let fz=z0;const fhh=O.fh||(G.floors&&G.floors[1])||3.2;
          while(fz<z1-0.6){const top2=Math.min(fz+fhh,z1),wy0=fz+0.55,wy1=top2-0.35;
            box(Bf.trim,x0,x1,fz,wy0,0,d,oc);box(Bf.trim,x0,x1,wy1,top2,0,d,oc);
            box(Bf.trim,x0,x0+0.22,wy0,wy1,0,d,oc);box(Bf.trim,x1-0.22,x1,wy0,wy1,0,d,oc);
            glassAt(x0+0.22,x1-0.22,wy0,wy1,d-0.06,lit(fz*13+x0),false);const nm=Math.max(2,Math.round((x1-x0)/0.9));
            for(let k=1;k<nm;k++){const xx=x0+0.22+(x1-x0-0.44)*k/nm;box(Bf.paint,xx-0.03,xx+0.03,wy0,wy1,d-0.07,d-0.02,fr);}
            box(Bf.paint,x0+0.22,x1-0.22,(wy0+wy1)/2+0.25,(wy0+wy1)/2+0.31,d-0.07,d-0.02,fr);
            for(const [xs,nn,sgn] of [[x0,NL,1],[x1,NR,-1]]){quad(Bf.glass,[W(xs,wy0,0.12),W(xs,wy0,d-0.12),W(xs,wy1,d-0.12),W(xs,wy1,0.12)],nn,col('#15191d'),[[0,0],[1,0],[1,1],[0,1]],lit(fz*7+xs));}
            fz=top2;}}
        // flat panels: posters, lettering, signs
        for(const Pn of (G.panels||[])){const x0=u0+Pn.x0,x1=u0+Pn.x1,d=Pn.d??0.06;
          if(Pn.text){const sl=M.signSlot(Pn.text,Pn.col,Pn.fg);box(Bf.paint,x0,x1,Pn.y0,Pn.y1,0,d-0.005,col(Pn.col||'#ffffff'));quad(Bf.sign,[W(x0,Pn.y0,d),W(x1,Pn.y0,d),W(x1,Pn.y1,d),W(x0,Pn.y1,d)],NF,[1,1,1],[[sl[0],sl[1]],[sl[2],sl[1]],[sl[2],sl[3]],[sl[0],sl[3]]]);}
          else if(Pn.glass)glassAt(x0,x1,Pn.y0,Pn.y1,d,0.3,false);
          else box(Bf.paint,x0,x1,Pn.y0,Pn.y1,0,d,col(Pn.col||'#333333'));}
        if(G.canopy){const Cn=G.canopy;box(Bf.paint,u0+(Cn.x0??0),u0+(Cn.x1??(u1-u0)),Cn.y,Cn.y+(Cn.h||0.5),0,Cn.d||2.0,col(Cn.col||'#7a2a22'));}}
    }
    // ---- plain walls on the edges that are not measured fronts (party walls, backs)
    const fr=S.fronts.map(F=>[F.a,F.b]),isFront=(p,q)=>fr.some(([a,b])=>Math.hypot(a[0]-p[0],a[1]-p[1])+Math.hypot(b[0]-q[0],b[1]-q[1])<0.3||Math.hypot(a[0]-q[0],a[1]-q[1])+Math.hypot(b[0]-p[0],b[1]-p[1])<0.3);
    const wc=col(S.wall&&S.wall.col||'#9c8a70'),wm=MAT[S.wall&&S.wall.mat]??1,top=S.top;
    for(let i=0;i<S.foot.length;i++){const p=S.foot[i],q=S.foot[(i+1)%S.foot.length];if(Math.hypot(q[0]-p[0],q[1]-p[1])<0.05||isFront(p,q))continue;
      const L=Math.hypot(q[0]-p[0],q[1]-p[1]);const n=out((p[0]+q[0])/2,(p[1]+q[1])/2,[(q[1]-p[1])/L,-(q[0]-p[0])/L]);
      quad(Bf.wall,[[p[0],base,p[1]],[q[0],base,q[1]],[q[0],base+top,q[1]],[p[0],base+top,p[1]]],[n[0],0,n[1]],wc,[[0,0],[L,0],[L,top],[0,top]],wm);}
    // ---- roof: flat cap, or a mansard to an inner ring
    const R=S.roof||{kind:'flat'},rc=col(R.col||'#5b6066'),tri=(ring,y,B,c)=>{const pts=ring.map(p=>new T.Vector2(p[0],p[1]));const t=T.ShapeUtils.triangulateShape(pts,[]);
      for(const [i,j,k] of t)quad(B,[[ring[i][0],y,ring[i][1]],[ring[j][0],y,ring[j][1]],[ring[k][0],y,ring[k][1]]],[0,1,0],c,[[ring[i][0],ring[i][1]],[ring[j][0],ring[j][1]],[ring[k][0],ring[k][1]]]);};
    if(R.kind==='mansard'&&R.inner&&R.inner.length>=3){const yt=base+top+R.h;tri(R.inner,yt,Bf.roof,rc);tri(S.foot,base+top-0.02,Bf.roof,col('#555a5e'));
      const O=S.foot,I=R.inner;for(let i=0;i<O.length;i++){const p=O[i],q=O[(i+1)%O.length];let bi=0,bj=0,bd=1e9,bd2=1e9;I.forEach((r,k)=>{const d=Math.hypot(r[0]-p[0],r[1]-p[1]);if(d<bd){bd=d;bi=k;}const d2=Math.hypot(r[0]-q[0],r[1]-q[1]);if(d2<bd2){bd2=d2;bj=k;}});
        const ip=I[bi],iq=I[bj],ex=q[0]-p[0],ez=q[1]-p[1],ln=Math.hypot(ex,ez)||1;const [nx,nz]=out((p[0]+q[0])/2,(p[1]+q[1])/2,[ez/ln,-ex/ln]);
        quad(Bf.roof,[[p[0],base+top,p[1]],[q[0],base+top,q[1]],[iq[0],yt,iq[1]],[ip[0],yt,ip[1]]],[nx*0.8,0.6,nz*0.8],rc,[[0,0],[ln,0],[ln,R.h*1.3],[0,R.h*1.3]]);}}
    else tri(S.foot,base+top+0.02,Bf.roof,col(R.col||'#6e6a64'));
  }
  const grp=new T.Group();
  const mesh=(B,mat,attr)=>{if(!B.P.length)return;const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(B.P,3));g.setAttribute('normal',new T.Float32BufferAttribute(B.N,3));
    g.setAttribute('color',new T.Float32BufferAttribute(B.C,3));g.setAttribute('uv',new T.Float32BufferAttribute(B.U,2));if(attr)g.setAttribute(attr,new T.Float32BufferAttribute(B.X,1));
    const m=new T.Mesh(g,mat);m.castShadow=true;m.receiveShadow=true;grp.add(m);};
  mesh(Bf.wall,M.wall,'aM');mesh(Bf.trim,M.trim);mesh(Bf.paint,M.paint);mesh(Bf.glass,M.glass,'aE');mesh(Bf.roof,M.roof);mesh(Bf.sign,M.sign);
  grp.userData.tris=Object.values(Bf).reduce((s,B)=>s+B.P.length/9,0);return grp;};
