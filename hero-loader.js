/* The character room and its 3D renderer load only when the player opens it. */
(function(global){
'use strict';
const pending=new Map(),mounted=new WeakMap();
function asset(kind,file){
  const available=()=>file==='hero-ui.js'?typeof global.SengokuHeroUI?.mount==='function':file==='hero-renderer.js'?typeof global.SengokuHeroRenderer?.mount==='function':true;
  if(!file.endsWith('.css')&&available())return Promise.resolve();
  if(pending.has(file))return pending.get(file);
  const doc=global.document,meta=doc.querySelector('meta[name="sengoku-'+kind+'"]'),url=meta?.content||file;
  const node=doc.createElement(file.endsWith('.css')?'link':'script');
  let resolve,reject,settled=false,timer=0;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});pending.set(file,promise);
  const finish=ok=>{
    if(settled)return;settled=true;global.clearTimeout(timer);node.onload=node.onerror=null;
    if(ok&&available())resolve();
    else{node.remove();if(pending.get(file)===promise)pending.delete(file);reject(Error('キャラクター画面を読み込めませんでした。接続を確認して再試行してください。'));}
  };
  if(file.endsWith('.css')){node.rel='stylesheet';node.href=url;}else{node.src=url;node.async=true;}
  node.onload=()=>finish(true);node.onerror=()=>finish(false);
  timer=global.setTimeout(()=>finish(false),20000);doc.head.appendChild(node);return promise;
}
function mount(host,options){
  if(!host?.ownerDocument)return null;
  if(mounted.has(host)){const previous=mounted.get(host);previous.update(options);return previous;}
  let alive=true,controller=null,current=options,loading=false;
  function load(){
    if(!alive||loading)return;loading=true;
    host.setAttribute('aria-busy','true');
    host.innerHTML='<div class="notice" role="status">キャラクター工房を開いています…</div>';
    Promise.all([asset('hero-css','hero.css'),asset('hero-ui-js','hero-ui.js')]).then(()=>{
      if(alive&&host.isConnected!==false)controller=global.SengokuHeroUI.mount(host,current);
    }).catch(error=>{
      if(!alive||host.isConnected===false)return;host.textContent='';const note=host.ownerDocument.createElement('p');note.className='notice';note.setAttribute('role','alert');note.textContent=error.message;host.appendChild(note);
      const retry=host.ownerDocument.createElement('button');retry.type='button';retry.className='button gold';retry.textContent='再読み込み';retry.addEventListener('click',load,{once:true});host.appendChild(retry);
    }).finally(()=>{loading=false;if(alive)host.removeAttribute('aria-busy');});
  }
  const room={update(next){if(!alive)return;current={...current,...next};controller?.update(current);},dispose(){if(!alive)return;alive=false;controller?.dispose();controller=null;host.removeAttribute('aria-busy');if(mounted.get(host)===room)mounted.delete(host);}};
  mounted.set(host,room);load();return room;
}
function loadRenderer(){
  return asset('hero-renderer-js','hero-renderer.js').then(()=>global.SengokuHeroRenderer);
}
global.SengokuHeroRoom={mount,loadRenderer};
if(typeof module!=='undefined'&&module.exports)module.exports=global.SengokuHeroRoom;
})(typeof window!=='undefined'?window:globalThis);
