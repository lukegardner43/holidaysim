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
  // ambient occlusion from the depth buffer: pairs of taps either side of the pixel; on a plane 1/z is linear across the
  // screen, so the pair's sum cancels and only creases (wall into pavement, reveals, under cornices, between buildings)
  // darken. Radius about 0.5 m in the world, fades out past 150 m and on the sky. Costs 12 depth reads a pixel.
  const AO_FS='uniform sampler2D tDepth;uniform float uNear,uFar,uPS,uAO;uniform vec2 uTx;varying vec2 vUv;\n'+
    'float lz(vec2 uv){float z=texture2D(tDepth,uv).x*2.0-1.0;return 2.0*uNear*uFar/(uFar+uNear-z*(uFar-uNear));}\n'+
    'void main(){if(uAO<=0.0){gl_FragColor=vec4(1.0);return;}float z0=lz(vUv);float fade=1.0-smoothstep(70.0,150.0,z0);if(fade<=0.0){gl_FragColor=vec4(1.0);return;}\n'+
    ' float r=clamp(0.5*uPS/z0,2.0,60.0),h=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))),occ=0.0;\n'+
    ' for(int i=0;i<6;i++){float a=(float(i)+h)*0.5236,rr=r*(0.3+0.7*fract(h*5.37+float(i)*0.618));vec2 o=vec2(cos(a),sin(a))*rr*uTx;\n'+
    '  float z1=lz(vUv+o),z2=lz(vUv-o),c=(z0/z1+z0/z2-2.0)*z0;float rg=(1.0-smoothstep(0.8,2.0,abs(z0-z1)))*(1.0-smoothstep(0.8,2.0,abs(z0-z2)));occ+=clamp(c/0.18,0.0,1.0)*rg;}\n'+
    ' gl_FragColor=vec4(vec3(1.0-uAO*fade*occ/6.0),1.0);}';
  const aoU={tDepth:{value:rt.depthTexture},uNear:{value:0.1},uFar:{value:1000},uPS:{value:500},uTx:{value:new T.Vector2()},uAO:{value:opts.ao==null?(OW.QUALITY==='high'?0.6:0.45):opts.ao}};
  const aoMat=mat(AO_FS,aoU),aoRT=new T.WebGLRenderTarget(4,4,{format:T.RGBAFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false});aoRT.texture.generateMipmaps=false;
  const fin=mat('uniform sampler2D tScene,tBloom,tAO;uniform float uExp,uBloom,uSat,uVig;uniform vec2 uAoTx;uniform vec3 uWB;varying vec2 vUv;\n'+
    'float ssao(){vec2 d=uAoTx*0.75;return 0.25*(texture2D(tAO,vUv+d).r+texture2D(tAO,vUv-d).r+texture2D(tAO,vUv+vec2(d.x,-d.y)).r+texture2D(tAO,vUv+vec2(-d.x,d.y)).r);}\n'+
    'vec3 RRT(vec3 v){vec3 a=v*(v+0.0245786)-0.000090537;vec3 b=v*(0.983729*v+0.4329510)+0.238081;return a/b;}\n'+
    'vec3 aces(vec3 c){const mat3 I=mat3(vec3(0.59719,0.07600,0.02840),vec3(0.35458,0.90834,0.13383),vec3(0.04823,0.01566,0.83777));\n'+
    'const mat3 O=mat3(vec3(1.60475,-0.10208,-0.00327),vec3(-0.53108,1.10813,-0.07276),vec3(-0.07367,-0.00605,1.07602));c*=uExp/0.6;c=I*c;c=RRT(c);c=O*c;return clamp(c,0.0,1.0);}\n'+
    'void main(){vec3 c=ppSafe(texture2D(tScene,vUv).rgb)*ssao()+texture2D(tBloom,vUv).rgb*uBloom;c*=uWB;c=aces(max(c,0.0));float l=ppLum(c);c=max(mix(vec3(l),c,uSat),0.0);\n'+
    'vec2 q=(vUv-0.5)*1.55;c*=1.0-uVig*pow(dot(q,q),1.35);c=ppSRGB(clamp(c,0.0,1.0));c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-0.5)/255.0;gl_FragColor=vec4(c,1.0);}',
    {tScene:{value:rt.texture},tBloom:{value:mips[0].texture},tAO:{value:aoRT.texture},uAoTx:{value:new T.Vector2()},uExp:{value:1},uBloom:{value:opts.bloom||0.25},uSat:{value:opts.sat||1.06},uVig:{value:opts.vignette||0.2},
     uWB:{value:new T.Vector3(1,1,1).fromArray(opts.wb||[1,1,1])}});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),fin),qs=new T.Scene(),oc=new T.OrthographicCamera(-1,1,1,-1,0,1);quad.frustumCulled=false;qs.add(quad);
  const pass=(m,src,dst,w,h)=>{quad.material=m;if(m.uniforms.tSrc)m.uniforms.tSrc.value=src;if(m.uniforms.uTexel)m.uniforms.uTexel.value.set(1/w,1/h);R.setRenderTarget(dst);R.render(qs,oc);};
  OW.post={on:true,rt,fin,ao:aoU.uAO,
    resize(){const s=new T.Vector2();R.getDrawingBufferSize(s);rt.setSize(s.x,s.y);aoRT.setSize(Math.max(1,s.x>>1),Math.max(1,s.y>>1));let w=s.x,h=s.y;mips.forEach(m=>{w=Math.max(1,w>>1);h=Math.max(1,h>>1);m.setSize(w,h);});},
    render(){R.toneMapping=T.NoToneMapping;R.setRenderTarget(rt);R.render(OW.scene,OW.camera);const ex=OW.exposure||1;bright.uniforms.uExp.value=ex;
      pass(bright,rt.texture,mips[0],mips[0].width,mips[0].height);for(let i=1;i<mips.length;i++)pass(down,mips[i-1].texture,mips[i],mips[i-1].width,mips[i-1].height);
      for(let i=mips.length-1;i>0;i--){R.autoClear=false;pass(up,mips[i].texture,mips[i-1],mips[i].width,mips[i].height);R.autoClear=true;}
      {const C=OW.camera;aoU.uNear.value=C.near;aoU.uFar.value=C.far;aoU.uTx.value.set(1/rt.width,1/rt.height);aoU.uPS.value=0.5*rt.height/Math.tan(C.fov*Math.PI/360);pass(aoMat,null,aoRT,aoRT.width,aoRT.height);}
      fin.uniforms.uAoTx.value.set(1/aoRT.width,1/aoRT.height);fin.uniforms.uExp.value=ex;quad.material=fin;R.setRenderTarget(null);R.render(qs,oc);}};
  OW.post.resize();return OW;};
