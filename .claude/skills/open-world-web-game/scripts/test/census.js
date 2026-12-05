// What is the camera drawing? Objects in view, biggest first, with triangles, instances and draw calls.
//   node census.js path/to/index.html '{"tp":[x,z],"view":[yaw,pitch,dist],"t":11}' [high|medium|low]
const {launch,url,PHONE}=require('./_pw');
const [,,file,json,tier]=process.argv;const v=JSON.parse(json||'{}');
(async()=>{const b=await launch();const c=await b.newContext(PHONE);await c.addInitScript(t=>{try{localStorage.setItem('owQuality',t);}catch(e){}},tier||'high');
  const p=await c.newPage();p.setDefaultTimeout(180000);await p.goto(await url(file));await p.waitForFunction(()=>window.OWDebug&&OWDebug.ready(),null,{timeout:120000}).catch(()=>{});
  await p.evaluate(v=>{const D=OWDebug;if(v.t!=null)D.setTime(v.t);if(v.tp)D.tp(v.tp[0],v.tp[1]);D.cam(v.cam||null);if(v.view)D.view(...v.view);D.sim(0.5);},v);await p.waitForTimeout(1200);
  console.log(await p.evaluate(()=>{const cam=OWDebug.camera;cam.updateMatrixWorld();const fr=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    const rows=[];let tot=0,calls=0;OWDebug.scene.traverse(o=>{if(!o.isMesh&&!o.isPoints)return;for(let q=o;q;q=q.parent)if(!q.visible)return;if(!o.layers.test(cam.layers))return;if(o.isInstancedMesh&&!o.count)return;
      if(o.frustumCulled&&!fr.intersectsObject(o))return;const g=o.geometry,n=(g.index?g.index.count:g.attributes.position.count)/3*(o.isInstancedMesh?o.count:1),k=Array.isArray(o.material)?g.groups.length:1;
      tot+=n;calls+=k;let path=[];for(let q=o;q&&path.length<3;q=q.parent)path.push(q.name||q.type);rows.push([n,(o.isInstancedMesh?'×'+o.count+' ':'')+path.join(' < ')+' ['+k+' call'+(k>1?'s':'')+']']);});
    rows.sort((a,b)=>b[0]-a[0]);return 'in view: '+Math.round(tot/1000)+'k tris, '+calls+' calls\n'+rows.slice(0,20).map(r=>'  '+String(Math.round(r[0]/1000)).padStart(5)+'k '+r[1]).join('\n');}));
  await b.close();})();
