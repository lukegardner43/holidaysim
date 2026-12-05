// shared Playwright launcher: software WebGL (SwiftShader) so it runs headless in the cloud
let pw;try{pw=require('playwright');}catch(e){pw=require('/opt/node22/lib/node_modules/playwright');}
const path=require('path');
const ARGS=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'];
async function launch(opts={}){return pw.chromium.launch({args:opts.sound?ARGS.concat(['--autoplay-policy=no-user-gesture-required']):ARGS});}
// Serve the game's folder over HTTP (models in assets/ can't load from file://). One server per folder, unref'd.
const http=require('http'),fs=require('fs');const MIME={'.html':'text/html','.js':'text/javascript','.glb':'model/gltf-binary','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.ktx2':'image/ktx2','.wasm':'application/wasm'};
const servers={};
function serve(dir){if(servers[dir])return servers[dir];return servers[dir]=new Promise(res=>{const s=http.createServer((q,r)=>{const f=path.join(dir,decodeURIComponent(q.url.split('?')[0]));
  if(!f.startsWith(dir)){r.writeHead(403);return r.end();}fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});r.end(d);});});
  s.listen(0,'127.0.0.1',()=>{s.unref();res('http://127.0.0.1:'+s.address().port);});});}
async function url(f,debug=true){const a=path.resolve(f);return (await serve(path.dirname(a)))+'/'+path.basename(a)+(debug?'?debug':'');}
const PHONE={viewport:{width:390,height:780},deviceScaleFactor:1.5,isMobile:true,hasTouch:true};
const DESK={viewport:{width:900,height:600}};
function watch(p){const errs=[];p.on('pageerror',e=>errs.push('pageerror: '+e.message));p.on('console',m=>{if(m.type()==='error'&&!/ERR_CERT|favicon/.test(m.text()))errs.push(m.text().slice(0,300));});return errs;}
module.exports={launch,url,PHONE,DESK,watch};
