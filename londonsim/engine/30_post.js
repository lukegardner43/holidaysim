// ===================== post-processing: MSAA HDR, bloom, ACES grade =====================
// The scene renders into a multisampled half-float target (anti-aliased edges, alpha-to-coverage for leaves and hair),
// bright parts bloom through a small mip chain, and one pass tone-maps (ACES), grades, vignettes and dithers.
// Off on Low (and without WebGL2 or float targets): the renderer's own ACES tone mapping is used instead.
OW.postFX=function(opts){opts=opts||{};const R=OW.renderer;
  if(!OW.Q.post||!R.capabilities.isWebGL2||/[?&]nopost\b/.test(location.search)){OW.post={on:false,resize(){}};return OW;}
  const hdr=!!(R.extensions.has&&R.extensions.has('EXT_color_buffer_float'));if(!hdr){OW.post={on:false,resize(){}};return OW;}
  // ppSafe: a half-float target overflows to Inf on a sharp sun glint (phones clamp at 65504; SwiftShader doesn't), and
  // bloom turns Inf into NaN blocks that flash black. Every read of the scene goes through it.
  const LIB='vec3 ppSafe(vec3 c){\n#if __VERSION__ >= 300\nif(any(isnan(c)))return vec3(0.0);\n#endif\nreturn clamp(c,0.0,64.0);}\nvec3 ppSRGB(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1.0/2.4))-0.055,step(0.0031308,c));}\nfloat ppLum(vec3 c){return dot(c,vec3(0.2126,0.7152,0.0722));}\n';
  const VS='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';
  const mat=(fs,uni,blend)=>new T.ShaderMaterial({uniforms:uni,vertexShader:VS,fragmentShader:LIB+fs,depthTest:false,depthWrite:false,toneMapped:false,blending:blend||T.NoBlending});
  const rt=new T.WebGLMultisampleRenderTarget(4,4,{type:T.HalfFloatType,format:T.RGBAFormat,encoding:T.LinearEncoding,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  rt.samples=OW.Q.msaa;rt.texture.generateMipmaps=false;rt.depthTexture=new T.DepthTexture(4,4);rt.depthTexture.type=T.UnsignedIntType;   // 24-bit depth (16 z-fights at km range)
  const mips=[];for(let i=0;i<5;i++){const m=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,format:T.RGBAFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false});m.texture.generateMipmaps=false;mips.push(m);}
  const tex=()=>({tSrc:{value:null},uTexel:{value:new T.Vector2()}});
  const bright=mat('uniform sampler2D tSrc;uniform vec2 uTexel;uniform float uThr,uExp;varying vec2 vUv;\n'+
    'vec3 pre(vec2 o){vec3 c=ppSafe(texture2D(tSrc,vUv+o*uTexel).rgb)*uExp;float br=max(c.r,max(c.g,c.b));float rq=clamp(br-uThr+0.5,0.0,1.0);rq=rq*rq*0.5;return c*max(rq,br-uThr)/max(br,1e-4);}\n'+
    'void main(){vec3 a=pre(vec2(-1.0)),b=pre(vec2(1.0,-1.0)),c=pre(vec2(-1.0,1.0)),d=pre(vec2(1.0));float wa=1.0/(1.0+ppLum(a)),wb=1.0/(1.0+ppLum(b)),wc=1.0/(1.0+ppLum(c)),wd=1.0/(1.0+ppLum(d));\n'+
    'gl_FragColor=vec4((a*wa+b*wb+c*wc+d*wd)/(wa+wb+wc+wd),1.0);}',Object.assign(tex(),{uThr:{value:1.0},uExp:{value:1}}));
  const down=mat('uniform sampler2D tSrc;uniform vec2 uTexel;varying vec2 vUv;\nvoid main(){vec2 h=uTexel;vec3 s=texture2D(tSrc,vUv).rgb*4.0+texture2D(tSrc,vUv-h).rgb+texture2D(tSrc,vUv+h).rgb+texture2D(tSrc,vUv+vec2(h.x,-h.y)).rgb+texture2D(tSrc,vUv+vec2(-h.x,h.y)).rgb;gl_FragColor=vec4(s/8.0,1.0);}',tex());
  const up=mat('uniform sampler2D tSrc;uniform vec2 uTexel;varying vec2 vUv;\nvoid main(){vec2 h=uTexel;vec3 s=texture2D(tSrc,vUv+vec2(-h.x,0.0)).rgb+texture2D(tSrc,vUv+vec2(h.x,0.0)).rgb+texture2D(tSrc,vUv+vec2(0.0,-h.y)).rgb+texture2D(tSrc,vUv+vec2(0.0,h.y)).rgb;\n'+
    's+=2.0*(texture2D(tSrc,vUv+0.5*h).rgb+texture2D(tSrc,vUv-0.5*h).rgb+texture2D(tSrc,vUv+0.5*vec2(h.x,-h.y)).rgb+texture2D(tSrc,vUv+0.5*vec2(-h.x,h.y)).rgb);gl_FragColor=vec4(s/12.0,1.0);}',tex(),T.AdditiveBlending);
  const fin=mat('uniform sampler2D tScene,tBloom;uniform float uExp,uBloom,uSat,uVig;varying vec2 vUv;\n'+
    'vec3 RRT(vec3 v){vec3 a=v*(v+0.0245786)-0.000090537;vec3 b=v*(0.983729*v+0.4329510)+0.238081;return a/b;}\n'+
    'vec3 aces(vec3 c){const mat3 I=mat3(vec3(0.59719,0.07600,0.02840),vec3(0.35458,0.90834,0.13383),vec3(0.04823,0.01566,0.83777));\n'+
    'const mat3 O=mat3(vec3(1.60475,-0.10208,-0.00327),vec3(-0.53108,1.10813,-0.07276),vec3(-0.07367,-0.00605,1.07602));c*=uExp/0.6;c=I*c;c=RRT(c);c=O*c;return clamp(c,0.0,1.0);}\n'+
    'void main(){vec3 c=ppSafe(texture2D(tScene,vUv).rgb)+texture2D(tBloom,vUv).rgb*uBloom;c=aces(max(c,0.0));float l=ppLum(c);c=max(mix(vec3(l),c,uSat),0.0);\n'+
    'vec2 q=(vUv-0.5)*1.55;c*=1.0-uVig*pow(dot(q,q),1.35);c=ppSRGB(clamp(c,0.0,1.0));c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-0.5)/255.0;gl_FragColor=vec4(c,1.0);}',
    {tScene:{value:rt.texture},tBloom:{value:mips[0].texture},uExp:{value:1},uBloom:{value:opts.bloom||0.25},uSat:{value:opts.sat||1.06},uVig:{value:opts.vignette||0.2}});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),fin),qs=new T.Scene(),oc=new T.OrthographicCamera(-1,1,1,-1,0,1);quad.frustumCulled=false;qs.add(quad);
  const pass=(m,src,dst,w,h)=>{quad.material=m;if(m.uniforms.tSrc)m.uniforms.tSrc.value=src;if(m.uniforms.uTexel)m.uniforms.uTexel.value.set(1/w,1/h);R.setRenderTarget(dst);R.render(qs,oc);};
  OW.post={on:true,rt,fin,
    resize(){const s=new T.Vector2();R.getDrawingBufferSize(s);rt.setSize(s.x,s.y);let w=s.x,h=s.y;mips.forEach(m=>{w=Math.max(1,w>>1);h=Math.max(1,h>>1);m.setSize(w,h);});},
    render(){R.toneMapping=T.NoToneMapping;R.setRenderTarget(rt);R.render(OW.scene,OW.camera);const ex=OW.exposure||1;bright.uniforms.uExp.value=ex;
      pass(bright,rt.texture,mips[0],mips[0].width,mips[0].height);for(let i=1;i<mips.length;i++)pass(down,mips[i-1].texture,mips[i],mips[i-1].width,mips[i-1].height);
      for(let i=mips.length-1;i>0;i--){R.autoClear=false;pass(up,mips[i].texture,mips[i-1],mips[i].width,mips[i].height);R.autoClear=true;}
      fin.uniforms.uExp.value=ex;quad.material=fin;R.setRenderTarget(null);R.render(qs,oc);}};
  OW.post.resize();return OW;};
