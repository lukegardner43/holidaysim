// ===================== London PBR layers: photo-scanned CC0 materials as two texture arrays =====================
// assets/tex/<1k|512>/ holds one albedo and one normal+roughness JPEG per material (tools/tex_prep.py, from Poly Haven
// CC0 scans). Albedo is divided by its own mean colour, so x2 in the shader gives a mean of 1 that is then multiplied by a
// tint (a measured façade colour, or the material's own mean); normals are OpenGL x,y with roughness in blue.
// Both go into one sampler2DArray each, so a façade, road or pavement shader picks its layer by index in one draw call.
// Until the images arrive the arrays hold neutral texels (flat normal, albedo 1): everything renders from its tint alone.
// WebGL1 has no texture arrays: OW.ldnPBR().ok is false and the shaders keep their procedural fallbacks.
OW.PBR_L={stock:0,redbrick:1,portland:2,stucco:3,concrete:4,slate:5,asphalt:6,flags:7,granite:8};
OW.ldnPBR=function(){if(OW._pbr)return OW._pbr;const R=OW.renderer,ok=!!(R&&R.capabilities&&R.capabilities.isWebGL2),N=9;
  const mk=(r,g,b)=>{const d=new Uint8Array(4*4*4*N);for(let i=0;i<d.length;i+=4){d[i]=r;d[i+1]=g;d[i+2]=b;d[i+3]=255;}
    const t=new T.DataTexture2DArray(d,4,4,N);t.format=T.RGBAFormat;t.type=T.UnsignedByteType;t.wrapS=t.wrapT=T.RepeatWrapping;
    t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=Math.min(OW.QUALITY==='low'?4:8,R?R.capabilities.getMaxAnisotropy():1);t.needsUpdate=true;return t;};
  const P={ok,N,U:{tAlb:{value:ok?mk(187,187,187):null},tNrm:{value:ok?mk(128,128,200):null},uPBR:{value:0}},
    // GLSL: albedo (mean 1 before tint), normal+roughness, and a normal perturbed with a frame from screen derivatives of
    // (position, uv in any units): works on any face without tangents, mirrored UVs included
    glsl:ok?`precision highp sampler2DArray;
uniform sampler2DArray tAlb,tNrm;
vec3 pbrAlb(vec2 uv,float L){return pow(texture(tAlb,vec3(uv,L)).rgb,vec3(2.2))*2.0;}
vec3 pbrNR(vec2 uv,float L){return texture(tNrm,vec3(uv,L)).rgb;}
vec3 pbrPerturb(vec3 pos,vec3 N,vec2 uv,vec2 nxy,float k){vec3 q0=dFdx(pos),q1=dFdy(pos);vec2 s0=dFdx(uv),s1=dFdy(uv);vec3 q1p=cross(q1,N),q0p=cross(N,q0);
  vec3 Tg=q1p*s0.x+q0p*s1.x,Bg=q1p*s0.y+q0p*s1.y;float det=max(dot(Tg,Tg),dot(Bg,Bg));float sc=det==0.0?0.0:inversesqrt(det);vec2 m=(nxy*2.0-1.0)*k;
  return normalize(Tg*(m.x*sc)+Bg*(m.y*sc)+N);}
`:''};
  OW._pbr=P;if(!ok)return P;
  // load: 1k albedo + 512 normals on High, all 512 on Medium and Low (about 75 MB and 25 MB of GPU memory with mipmaps); rows flipped so v runs up the image (OpenGL normal maps stay right)
  const dir=OW.ASSETS+'tex/'+(OW.QUALITY==='high'?'1k':'512')+'/';
  const img=src=>new Promise((res,rej)=>{const im=new Image();im.crossOrigin='anonymous';im.onload=()=>res(im);im.onerror=()=>rej(new Error(src));im.src=src;});
  (async()=>{try{const meta=await (await fetch(dir+'tex.json')).json(),n=Math.min(N,meta.layers.length);
      const cv=document.createElement('canvas'),g=cv.getContext('2d',{willReadFrequently:true});
      const fill=async(tex,pre,S)=>{cv.width=cv.height=S;const d=new Uint8Array(S*S*4*N);
        for(let i=0;i<N;i++){if(i<n){const im=await img(dir+pre+String(i).padStart(2,'0')+'.jpg');g.setTransform(1,0,0,-1,0,S);g.drawImage(im,0,0,S,S);d.set(g.getImageData(0,0,S,S).data,i*S*S*4);}}
        tex.image={data:d,width:S,height:S,depth:N};tex.onUpdate=()=>{tex.image={data:null,width:S,height:S,depth:N};tex.onUpdate=null;};tex.needsUpdate=true;};
      await fill(P.U.tAlb.value,'alb_',meta.size);await fill(P.U.tNrm.value,'nrm_',meta.nsize||meta.size);P.U.uPBR.value=1;P.meta=meta;
    }catch(e){console.warn('PBR textures not loaded:',e.message);}})();
  return P;};
