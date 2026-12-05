// ===================== characters: MakeHuman-based skinned people on a procedural rig =====================
// scripts/characters builds each person as a glb: Body (skin, clothes, eyes, teeth on one texture; blink + smile
// morphs), BodyMid and BodyLOD (decimated), Hair and HairLOD (alpha cards), optional Skirt, and the rest-pose joints in
// metres (scene extras "villa": joints, eyes, top, …). Here the joints become plain Groups (bones = groups, so code can
// pose them directly), the meshes bind to them, and a procedural cycle walks, runs and breathes.
OW.JOINT_PARENT={spine:'hips',neck:'spine',head:'neck',lSh:'spine',lEl:'lSh',lHa:'lEl',rSh:'spine',rEl:'rSh',rHa:'rEl',lHip:'hips',lKn:'lHip',lAn:'lKn',rHip:'hips',rKn:'rHip',rAn:'rKn'};
// hair cards: alpha-cut strands (sharpened alpha-to-coverage under post), back faces keep the outward normal
OW.hairMat=function(m){m.transparent=false;m.depthWrite=true;m.alphaTest=0.45;m.side=T.DoubleSide;
  m.onBeforeCompile=sh=>{const PP=OW.post&&OW.post.on;m.alphaToCoverage=!!PP;
    sh.fragmentShader=sh.fragmentShader.replace('#include <normal_fragment_begin>',T.ShaderChunk.normal_fragment_begin.replace(/#ifdef DOUBLE_SIDED[\s\S]*?#endif/,''));
    if(PP)sh.fragmentShader=sh.fragmentShader.replace('#include <alphatest_fragment>','diffuseColor.a=clamp((diffuseColor.a-0.45)/max(fwidth(diffuseColor.a),1e-4)+0.5,0.0,1.0);');};
  m.customProgramCacheKey=()=>'owHair'+(OW.post&&OW.post.on?'A':'');m.needsUpdate=true;};
OW.loadCharacter=path=>OW.loadGLTF(path).then(gl=>OW.character(gl));
OW.character=function(gl){let info=null;const src=[];
  gl.scene.traverse(o=>{if(o.userData&&o.userData.villa)info=JSON.parse(o.userData.villa);if(o.isSkinnedMesh)src.push(o);});
  if(!info||!src.length)throw new Error('no skinned body in this file');
  const J=n=>new T.Vector3().fromArray(info.joints[n]||info.joints.hips),root=new T.Group(),j={};root.name='character';
  j.hips=new T.Group();j.hips.position.copy(J('hips'));root.add(j.hips);
  const order=['spine','neck','head','lSh','lEl','lHa','rSh','rEl','rHa','lHip','lKn','lAn','rHip','rKn','rAn'];
  order.forEach(n=>{j[n]=new T.Group();j[n].position.copy(J(n).sub(J(OW.JOINT_PARENT[n])));j[OW.JOINT_PARENT[n]].add(j[n]);});
  const bone=Object.assign({},j);
  if(info.joints.pony){const pg=new T.Group();pg.position.copy(J('pony').sub(J('head')));j.head.add(pg);const pb=new T.Group();pb.rotation.x=-0.35;pg.add(pb);bone.pony=pb;j.pony=pg;}
  if(info.joints.skirt){const sg=new T.Group();sg.position.copy(J('skirt').sub(J('hips')));j.hips.add(sg);bone.skirt=sg;}
  const inv=n=>new T.Matrix4().makeTranslation(...J(info.joints[n]?n:'hips').negate().toArray()),made=[];gl.scene.updateMatrixWorld(true);
  src.forEach(o=>{// the file's own rest mapping (undoes meshopt's position quantization): mesh units → metres
    const Qm=new T.Matrix4().multiplyMatrices(o.skeleton.bones[0].matrixWorld,o.skeleton.boneInverses[0]).multiply(o.bindMatrix);
    const bones=o.skeleton.bones.map(b=>bone[b.name]||j.hips),invs=o.skeleton.bones.map(b=>inv(bone[b.name]?b.name:'hips'));
    const m=new T.SkinnedMesh(o.geometry,o.material);m.name=o.name;m.frustumCulled=false;m.castShadow=true;m.receiveShadow=true;m.layers.enable(2);
    if(o.morphTargetDictionary){m.morphTargetDictionary=o.morphTargetDictionary;m.morphTargetInfluences=new Array(o.morphTargetInfluences.length).fill(0);}
    if(/Hair/.test(o.name))OW.hairMat(o.material);else{o.material.side=/Skirt/.test(o.name)?T.DoubleSide:T.FrontSide;if(!o.material.emissiveMap&&o.material.map){o.material.emissiveMap=o.material.map;o.material.emissive.setScalar(0.05);}}
    root.add(m);m.updateMatrix();m.bind(new T.Skeleton(bones,invs),m.matrix.clone().multiply(Qm));made.push(m);});
  const by=(...n)=>made.filter(m=>n.includes(m.name)),hi=by('Body','Hair'),mid=by('BodyMid','HairLOD'),sets=[hi,mid.length?mid:hi,by('BodyLOD')],all=[...new Set(sets.flat())];
  const body=made.find(m=>m.morphTargetDictionary),blinkI=body&&body.morphTargetDictionary.blink;
  const C={root,j,info,height:info.top||1.75,lv:-1,ph:0,t:Math.random()*10,blinkT:2,spd:0,
    // walking speed in m/s drives the cycle; call every frame
    update(dt,spd){C.t+=dt;C.spd+=(spd-C.spd)*Math.min(1,dt*8);const s=C.spd,amp=Math.min(1,s/1.4),run=Math.max(0,Math.min(1,(s-2.2)/1.6));
      C.ph+=dt*(s>0.05?2.2+s*1.05:0);const p=C.ph,sw=Math.sin(p),cw=Math.cos(p),A=0.5+0.25*run;
      j.lHip.rotation.x=-sw*A*amp;j.rHip.rotation.x=sw*A*amp;
      j.lKn.rotation.x=amp*(0.08+(0.75+0.5*run)*Math.max(0,cw))+0.02;j.rKn.rotation.x=amp*(0.08+(0.75+0.5*run)*Math.max(0,-cw))+0.02;
      j.lAn.rotation.x=-0.15*amp*sw;j.rAn.rotation.x=0.15*amp*sw;
      j.lSh.rotation.x=sw*(0.35+0.4*run)*amp;j.rSh.rotation.x=-sw*(0.35+0.4*run)*amp;j.lSh.rotation.z=0.07;j.rSh.rotation.z=-0.07;
      j.lEl.rotation.x=-(0.2+0.25*amp+0.9*run);j.rEl.rotation.x=-(0.2+0.25*amp+0.9*run);
      j.spine.rotation.y=sw*0.07*amp;j.spine.rotation.x=0.04*run+Math.sin(C.t*1.6)*0.012*(1-amp);j.neck.rotation.y=-sw*0.05*amp;
      j.hips.position.y=J('hips').y-0.025*amp-0.04*run+Math.abs(sw)*0.03*amp;j.hips.rotation.y=-sw*0.08*amp;
      if(blinkI!=null){C.blinkT-=dt;body.morphTargetInfluences[blinkI]=C.blinkT<0.12?1:0;if(C.blinkT<0)C.blinkT=2+Math.random()*3;}
      // detail by distance (and tier): full body + hair cards close, BodyMid + light cards at game distance, BodyLOD far
      const d=OW.camera.position.distanceTo(root.position)/OW.Q.lod,L=C.lv;let lv=d<(L===0?7.8:L<0?7:6.2)?0:d<(L<=1&&L>=0?19:L<0?18:16)?1:2;if(!sets[2].length&&lv===2)lv=1;
      if(lv!==L){C.lv=lv;const on=new Set(sets[lv]);all.forEach(m=>m.visible=on.has(m));}}};
  C.update(0,0);return C;};
