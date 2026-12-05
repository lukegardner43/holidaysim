// ===================== shadows: two cascades with caster layers =====================
// High: a sharp near map (layer 2: detailed casters, people) around the player and a wide far map (layer 1: big
// instanced sets, terrain-scale things), updated every other frame, blended in the shader (min of the two near the
// player, far beyond). Medium/Low: one map that sees both layers (Low: only layer 2, refreshed every other frame).
// Casters join the layers with OW.casters(root) (or the batch helpers do it); shadow-only proxies live on 1-2 only.
OW.shadows=function(opts){opts=opts||{};const sun=OW.sun,S=OW.Q.shadow;OW.SH={near:opts.near||45,far:opts.far||420,frame:0,last:new T.Vector3(1e9,0,0)};
  sun.shadow.mapSize.set(S,S);sun.shadow.camera.near=1;sun.shadow.camera.far=1200;sun.shadow.bias=-0.0003;sun.shadow.normalBias=0.03;
  if(OW.Q.cascade&&OW._installCascades()){const f=new T.DirectionalLight(0xffffff,0);f.castShadow=true;f.shadow.mapSize.set(S,S);f.shadow.camera.near=1;f.shadow.camera.far=1200;
    f.shadow.bias=-0.0006;f.shadow.normalBias=0.09;f.shadow.camera.layers.set(1);f.shadow.autoUpdate=false;sun.shadow.camera.layers.set(2);sun.shadow.normalBias=0.02;OW.scene.add(f);OW.scene.add(f.target);OW.sunFar=f;}
  else{sun.shadow.camera.layers.set(2);if(OW.QUALITY!=='low')sun.shadow.camera.layers.enable(1);}
  OW.onLate(()=>OW._fitShadows());return OW;};
// shadow casters: everything that casts goes on layer 1 (far map); detailed ones (not huge instanced sets) on layer 2
OW.casters=function(root){root.traverse(o=>{if(!o.isMesh||!o.castShadow)return;o.layers.enable(1);if(!(o.isInstancedMesh&&!(o.userData.boundR<60)))o.layers.enable(2);});};
OW._installCascades=function(){
  const dirLine='directLight.color *= all( bvec2( directLight.visible, receiveShadow ) ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
  const fn='\n#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1\nfloat csShadow(){vec4 cN=vDirectionalShadowCoord[ 0 ];vec2 eN=abs(cN.xy/cN.w-0.5);float tN=smoothstep(0.4,0.48,max(eN.x,eN.y));\n'+
    'float sN=1.0,sF=getShadow(directionalShadowMap[ 1 ],directionalLightShadows[ 1 ].shadowMapSize,directionalLightShadows[ 1 ].shadowBias,directionalLightShadows[ 1 ].shadowRadius,vDirectionalShadowCoord[ 1 ]);\n'+
    'if(tN<1.0)sN=getShadow(directionalShadowMap[ 0 ],directionalLightShadows[ 0 ].shadowMapSize,directionalLightShadows[ 0 ].shadowBias,directionalLightShadows[ 0 ].shadowRadius,cN);\n'+
    'return mix(min(sN,sF),sF,tN);}\n#endif\n';
  const C=T.ShaderChunk;if(C.lights_fragment_begin.indexOf(dirLine)<0||C.shadowmap_pars_fragment.indexOf('#endif')<0)return false;
  C.lights_fragment_begin=C.lights_fragment_begin.replace(dirLine,'\n#if ( UNROLLED_LOOP_INDEX == 0 ) && ( NUM_DIR_LIGHT_SHADOWS > 1 )\ndirectLight.color *= all( bvec2( directLight.visible, receiveShadow ) ) ? csShadow() : 1.0;\n'+
    '#elif ( UNROLLED_LOOP_INDEX == 1 ) && ( NUM_DIR_LIGHT_SHADOWS > 1 )\ndirectLight.color = vec3( 0.0 );\n#else\n'+dirLine+'\n#endif\n');
  const maskLine='shadow *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLight.shadowMapSize, directionalLight.shadowBias, directionalLight.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
  if(C.shadowmask_pars_fragment.indexOf(maskLine)>=0)C.shadowmask_pars_fragment=C.shadowmask_pars_fragment.replace(maskLine,
    '\n#if ( UNROLLED_LOOP_INDEX == 0 ) && ( NUM_DIR_LIGHT_SHADOWS > 1 )\nshadow *= receiveShadow ? csShadow() : 1.0;\n#elif ( UNROLLED_LOOP_INDEX == 1 ) && ( NUM_DIR_LIGHT_SHADOWS > 1 )\n#else\n'+maskLine+'\n#endif\n');
  const sp=C.shadowmap_pars_fragment,k=sp.lastIndexOf('#endif');C.shadowmap_pars_fragment=sp.slice(0,k)+fn+sp.slice(k);return true;};
// square shadow frustum centred on `center`, snapped to whole texels so shadows don't shimmer as the camera moves
const _shR=new T.Vector3(),_shU=new T.Vector3(),_shC=new T.Vector3(),_shUp=new T.Vector3(0,1,0),_shF=new T.Vector3(),_shP=new T.Vector3();
OW._fitShadow=function(light,center,half){const d=OW.lightDir;_shR.crossVectors(_shUp,d);if(_shR.lengthSq()<1e-6)_shR.set(1,0,0);_shR.normalize();_shU.crossVectors(d,_shR).normalize();
  const tx=2*half/light.shadow.mapSize.x,u=center.dot(_shR),v=center.dot(_shU);_shC.copy(center).addScaledVector(_shR,Math.round(u/tx)*tx-u).addScaledVector(_shU,Math.round(v/tx)*tx-v);
  light.target.position.copy(_shC);light.position.copy(_shC).addScaledVector(d,500);light.target.updateMatrixWorld();
  const c=light.shadow.camera;if(c.right!==half){c.left=-half;c.right=half;c.top=half;c.bottom=-half;c.updateProjectionMatrix();}};
OW._fitShadows=function(){const H=OW.SH,focus=OW.focus||OW.camera.position;OW.camera.getWorldDirection(_shF);_shF.y=0;if(_shF.lengthSq()<1e-6)_shF.set(0,0,-1);_shF.normalize();
  _shP.copy(focus).addScaledVector(_shF,H.near*0.25);OW._fitShadow(OW.sun,_shP,H.near);
  if(OW.sunFar){_shP.copy(focus).addScaledVector(_shF,H.far*0.3);OW._fitShadow(OW.sunFar,_shP,H.far);OW.sunFar.color.copy(OW.sun.color);
    if(++H.frame%2===0||H.last.distanceToSquared(OW.sunFar.target.position)>4){OW.sunFar.shadow.needsUpdate=true;H.last.copy(OW.sunFar.target.position);}}
  else if(OW.QUALITY==='low'){OW.sun.shadow.autoUpdate=false;if(++H.frame%2===0)OW.sun.shadow.needsUpdate=true;}};
