'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),zlib=require('node:zlib');
const {Worker:NodeWorker}=require('node:worker_threads');
const root=path.resolve(__dirname,'..'),source=fs.readFileSync(path.join(root,'hero-renderer.js'),'utf8');
const geometry=require('../hero-meshopt.js');
const parts=[1,2,3].map(part=>fs.readFileSync(path.join(root,'assets/heroes/models/nabeshima.meshopt.part'+part+'.bin')));
const asset=Buffer.concat(parts);
const uncompressed=zlib.gunzipSync(asset);
const buffer=()=>uncompressed.buffer.slice(uncompressed.byteOffset,uncompressed.byteOffset+uncompressed.byteLength);
const waitFor=async test=>{const deadline=Date.now()+15000;while(!test()){if(Date.now()>deadline)throw Error('Model operation timed out');await new Promise(resolve=>setTimeout(resolve,10));}};

function browser({uint32=true,workers=true,oom=false,ignoreResize=false}={}){
  const requests=[],instances=[],textures=[],images=[],frames=new Map(),metrics={buffers:0,deletedBuffers:0,textures:0,deletedTextures:0,draws:0,terminated:0};
  let sequence=0,pendingError=0;
  const gl=new Proxy({
    createShader:()=>({}),createProgram:()=>({}),getShaderParameter:()=>true,getProgramParameter:()=>true,
    getAttribLocation:()=>0,getUniformLocation:()=>({}),getParameter:()=>4096,
    getExtension:name=>name==='OES_standard_derivatives'||name==='OES_element_index_uint'&&uint32?{}:null,
    createBuffer(){metrics.buffers++;return{};},deleteBuffer(){metrics.deletedBuffers++;},
    bufferData(){if(oom)pendingError=1285;},getError(){const error=pendingError;pendingError=0;return error;},
    createTexture(){metrics.textures++;return{};},deleteTexture(){metrics.deletedTextures++;},
    texImage2D(...args){const image=args.at(-1);textures.push([image.width,image.height]);},drawElements(){metrics.draws++;}
  },{get:(target,key)=>key in target?target[key]:/^[A-Z_0-9]+$/.test(key)?1:()=>{}});
  class Element{
    constructor(){this.children=[];this.attributes=new Map();this.style={};this.listeners=new Map();this.width=320;this.height=460;}
    setAttribute(k,v){this.attributes.set(k,String(v));}removeAttribute(k){this.attributes.delete(k);}
    appendChild(node){this.children.push(node);node.parentNode=this;}remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);}
    addEventListener(k,f){this.listeners.set(k,f);}removeEventListener(k){this.listeners.delete(k);}
    getContext(kind){return kind==='2d'?{drawImage(){}}:gl;}
    getBoundingClientRect(){return{width:320,height:460};}
  }
  const document=new Element();document.createElement=()=>new Element();document.hidden=false;
  class Worker{
    constructor(url){
      assert.equal(url,'hero-meshopt.js?v=nabeshima-5840');this.dead=false;instances.push(this);
      const code=`const {parentPort}=require('node:worker_threads');const {decode}=require(${JSON.stringify(path.join(root,'hero-meshopt.js'))});const decoder=require(${JSON.stringify(path.join(root,'assets/vendor/meshopt-decoder-1.3.0.js'))});parentPort.on('message',async data=>{try{const result=await decode(data.buffer,decoder);parentPort.postMessage(result,[result.buffer,...result.views.map(([,bytes])=>bytes.buffer)]);}catch(error){parentPort.postMessage({error:error.message});}});`;
      this.native=new NodeWorker(code,{eval:true});
      this.native.on('message',data=>{if(!this.dead)this.onmessage?.({data});});this.native.on('error',error=>{if(!this.dead)this.onerror?.(error);});
    }
    postMessage(value,transfer){this.native.postMessage(value,transfer);assert.equal(value.buffer.byteLength,0,'The encoded model moves to the worker without a copy');}
    terminate(){if(this.dead)return;this.dead=true;metrics.terminated++;void this.native.terminate();}
  }
  const window={document,Worker:workers?Worker:undefined,DecompressionStream,ReadableStream,Response,Blob,AbortController,TextDecoder,URL,
    navigator:{hardwareConcurrency:8},innerWidth:390,devicePixelRatio:1,
    requestAnimationFrame(f){frames.set(++sequence,f);return sequence;},cancelAnimationFrame(id){frames.delete(id);},
    fetch(url,options){return new Promise(resolve=>requests.push({url,options,resolve}));},
    async createImageBitmap(_blob,options){const image={width:ignoreResize?4096:options.resizeWidth||4096,height:ignoreResize?4096:options.resizeHeight||4096,closed:false,close(){this.closed=true;}};images.push(image);return image;}
  };
  vm.runInNewContext(source,{window,console,Blob,TextDecoder,URL,AbortController,ArrayBuffer,Uint8Array,DataView});
  const host=new Element();host.ownerDocument=document;
  return{api:window.SengokuHeroRenderer,host,metrics,requests,instances,textures,images,frames,
    deliver(){requests.slice(-3).forEach((r,i)=>{assert.equal(r.url,'assets/heroes/models/nabeshima.meshopt.part'+(i+1)+'.bin');r.resolve(new Response(parts[i]));});},
    flush(){const callbacks=[...frames.values()];frames.clear();callbacks.forEach(f=>f(100));}};
}

(async()=>{
  assert(asset.length<30_000_000,'The complete model has a 30 MB compressed download budget');
  assert(parts.every(part=>part.length<10_000_000),'Each distribution part stays within the upload budget');
  assert.equal(require('node:crypto').createHash('sha256').update(asset).digest('hex'),'31832b4b1807cce4f06e6ffb67a219f864ed3d285434a1e62bcc6240076985ef','Distribution splitting leaves every compressed byte unchanged');
  const decoder=require('../assets/vendor/meshopt-decoder-1.3.0.js'),decoded=await geometry.decode(buffer(),decoder);
  const renderer=require('../hero-renderer.js'),views=new Map(decoded.views),model=renderer.parseModel(decoded.buffer,views);
  assert.equal(model.vertices,2440857);assert.equal(model.triangles,4745492);assert.equal(model.indices.componentType,5125);
  assert.equal(model.images.normal.mimeType,'image/webp');assert.equal(model.attributes.aNormal.normalized,true);
  assert.equal(model.attributes.aUV.componentType,5123);assert.equal(decoded.views.reduce((sum,[,bytes])=>sum+bytes.byteLength,0),115526472);
  model.releaseData(0);assert(!views.has(0),'CPU geometry is released after GPU upload');views.clear();
  assert.throws(()=>geometry.inspect(new ArrayBuffer(28)),/GLB/);
  const malformed=buffer();new DataView(malformed).setUint32(8,4,true);assert.throws(()=>geometry.inspect(malformed),/GLB/);

  for(const options of [{uint32:false},{workers:false}]){
    const b=browser(options),view=b.api.mount(b.host,{role:'nabeshima'});
    assert.equal(b.requests.length,0,'Unsupported devices keep the light poster without fetching the model');
    assert.equal(view.stats().mode,'illustration');assert(b.host.children.some(node=>node.src?.endsWith('/nabeshima.webp')));view.dispose();
  }
  const b=browser({ignoreResize:true});assert.equal(b.requests.length,0);
  const view=b.api.mount(b.host,{role:'nabeshima',quality:'low',motion:false});b.deliver();
  await waitFor(()=>!view.stats().preparing);assert.equal(view.stats().mode,'webgl');
  assert.equal(view.stats().triangles,4745492);assert.equal(view.stats().vertices,2440857);
  assert.deepEqual(b.textures,[[1024,1024],[1024,1024],[1024,1024]],'Even ignored bitmap resize options respect the GPU texture budget');
  assert(b.images.every(image=>image.closed));assert.equal(b.metrics.terminated,1,'Decoder WASM memory is released after loading');
  b.flush();assert.equal(b.metrics.draws,1);assert.equal(b.frames.size,0,'The full-detail model has no resting animation loop');
  view.setQuality('ultra');assert.equal(view.stats().preparing,true);
  assert.equal(b.metrics.buffers,b.metrics.deletedBuffers,'Quality changes release the previous geometry before loading');
  b.deliver();await waitFor(()=>!view.stats().preparing);
  assert.deepEqual(b.textures.slice(-3),[[4096,4096],[4096,4096],[4096,4096]],'Ultra quality restores every original 4K atlas');
  assert.equal(view.stats().triangles,4745492);assert.equal(b.metrics.terminated,2);
  view.dispose();assert.equal(b.metrics.buffers,b.metrics.deletedBuffers);assert.equal(b.metrics.textures,b.metrics.deletedTextures);

  const cancelled=browser(),abandoned=cancelled.api.mount(cancelled.host,{role:'nabeshima'});cancelled.deliver();
  await waitFor(()=>cancelled.instances.length===1);abandoned.dispose();
  assert.equal(cancelled.metrics.terminated,1);assert.equal(cancelled.metrics.buffers,0,'Leaving during decode stops all uploads');

  const failed=browser({oom:true}),fallback=failed.api.mount(failed.host,{role:'nabeshima'});failed.deliver();
  await waitFor(()=>!fallback.stats().preparing);assert.equal(fallback.stats().mode,'illustration');
  assert.equal(failed.metrics.buffers,failed.metrics.deletedBuffers);assert.equal(failed.metrics.textures,0);
  assert(failed.host.children.some(node=>node.src?.endsWith('/nabeshima.webp')),'GPU allocation failure restores the exact model poster');fallback.dispose();
  console.log('PASS complete Nabeshima geometry, off-thread decoding, transferred buffers, bounded textures, cancellation and low-memory fallback');
})().catch(error=>{console.error(error);process.exitCode=1;});
