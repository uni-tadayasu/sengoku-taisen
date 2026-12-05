'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../hero-renderer.js'), 'utf8');

function browser() {
  const requests = [], frames = new Map(), images = [], uploads = { buffers: 0, textures: 0 };
  const released = { buffers: 0, textures: 0 };
  let draws = 0, sequence = 0, failContext = false, intersection, resize;
  const gl = new Proxy({
    createShader: () => ({}), createProgram: () => ({}),
    getShaderParameter: () => true, getProgramParameter: () => true,
    getAttribLocation: () => 0, getUniformLocation: (_program, name) => name,
    createBuffer() { uploads.buffers++; return {}; },
    createTexture() { uploads.textures++; return {}; },
    deleteBuffer() { released.buffers++; }, deleteTexture() { released.textures++; },
    drawElements() { draws++; }, getExtension: name => name === 'OES_standard_derivatives' ? {} : null, getError: () => 0,
    getParameter: () => 4096
  }, {
    get(target, key) {
      if (key in target) return target[key];
      return /^[A-Z_0-9]+$/.test(key) ? 1 : () => {};
    }
  });
  class Element {
    constructor() {
      this.listeners = new Map(); this.attributes = new Map(); this.style = {};
      this.children = []; this.width = 360; this.height = 440; this.clientWidth = 360; this.clientHeight = 440;
    }
    setAttribute(key, value) { this.attributes.set(key, String(value)); }
    removeAttribute(key) { this.attributes.delete(key); }
    getAttribute(key) { return this.attributes.get(key) ?? null; }
    addEventListener(event, fn) { if (!this.listeners.has(event)) this.listeners.set(event, new Set()); this.listeners.get(event).add(fn); }
    removeEventListener(event, fn) { this.listeners.get(event)?.delete(fn); }
    dispatchEvent(event) { for (const fn of this.listeners.get(event.type) || []) fn(event); }
    appendChild(node) { this.children.push(node); node.parentNode = this; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(node => node !== this); }
    querySelector() { return null; }
    getBoundingClientRect() { return {width:this.clientWidth, height:this.clientHeight}; }
    getContext(kind) { return kind === '2d' ? {drawImage(){}} : failContext ? null : gl; }
    toDataURL() { return 'data:image/webp;base64,QQ=='; }
  }
  const doc = new Element(); doc.createElement = () => new Element(); doc.hidden = false;
  const window = {
    document: doc, innerWidth: 390, devicePixelRatio: 1, navigator: {hardwareConcurrency: 8},
    AbortController, Blob, TextDecoder, URL, location: {href:'https://game.example/path/'},
    matchMedia: () => Object.assign(new Element(), {matches:false}),
    CustomEvent: class { constructor(type, event) { this.type = type; this.detail = event?.detail; } },
    ResizeObserver: class { constructor(cb) { resize = cb; } observe() {} disconnect() {} },
    IntersectionObserver: class { constructor(cb) { intersection = cb; } observe() {} disconnect() {} },
    requestAnimationFrame(cb) { frames.set(++sequence, cb); return sequence; },
    cancelAnimationFrame(id) { frames.delete(id); },
    fetch(url, opts) {
      return new Promise((resolve, reject) => requests.push({url:String(url), opts, resolve, reject}));
    },
    async createImageBitmap(blob) {
      assert(blob.size > 0);
      const image = {width:512, height:512, close(){ this.closed = true; }}; images.push(image); return image;
    }
  };
  vm.runInNewContext(source, {...window, window, console, ArrayBuffer, Uint8Array, DataView, setTimeout, clearTimeout});
  function deliver(index) {
    const request = requests[index];
    const match = request.url.match(/\/(samurai|court|retired-emperor|cloistered-emperor|tokugawa)\.glb(?:\?.*)?$/);
    assert(match, 'Only a trusted local role model is requested');
    const bytes = fs.readFileSync(path.join(__dirname, '../assets/heroes/models', match[1] + '.glb'));
    request.resolve({ok:true, arrayBuffer:async() => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)});
  }
  function flush() { const list = [...frames.values()]; frames.clear(); list.forEach(fn => fn(sequence * 20)); }
  return {api:window.SengokuHeroRenderer, host:() => Object.assign(new Element(), {ownerDocument:doc}), doc,
    frames, requests, uploads, released, images, deliver, flush, get draws(){return draws;},
    intersect(on){intersection([{isIntersecting:on}]);}, resize(){resize();},
    setContextAvailable(on){failContext = !on;}};
}

async function settle() { for (let i = 0; i < 20; i++) await Promise.resolve(); }

async function run() {
  const b = browser(), opts = {role:'samurai', quality:'low', motion:false, hero:{name:'武士', role:'joko'}};
  assert.equal(b.requests.length, 0);
  const host = b.host(), view = b.api.mount(host, opts);
  assert.equal(b.requests.length, 1);
  assert.match(b.requests[0].url, /samurai\.glb/);
  assert(view.stats().preparing);
  b.deliver(0);await settle();b.flush();
  assert.equal(view.stats().mode, 'webgl');assert.equal(view.stats().preparing, false);assert(view.stats().triangles > 0);
  assert(b.draws > 0);assert.equal(b.frames.size, 0, 'Resting model has no animation loop');
  assert.equal(b.uploads.textures, 3);assert(b.images.every(image => image.closed), 'Uploaded bitmaps release decoded memory');
  const uploaded = {...b.uploads};
  assert.equal(view.setView('portrait'), true);b.flush();assert.equal(view.stats().view, 'portrait');
  assert.equal(view.setLighting('warm'), true);b.flush();assert.equal(view.stats().lighting, 'warm');
  view.update({hero:{name:'新しい名', face:1, palette:'jade'}});b.flush();
  view.setQuality('high');b.flush();
  assert.equal(b.requests.length, 1);assert.deepEqual(b.uploads, uploaded, 'Non-model edits reuse geometry and textures');
  view.update({motion:true});b.flush();assert.equal(b.frames.size, 1);
  b.doc.hidden=true;b.doc.dispatchEvent({type:'visibilitychange'});assert.equal(b.frames.size,0);
  b.doc.hidden=false;b.doc.dispatchEvent({type:'visibilitychange'});b.intersect(false);assert.equal(b.frames.size,0);
  b.intersect(true);view.update({motion:false});b.flush();assert.equal(b.frames.size,0);
  view.update({role:'joko'});assert.match(b.requests[1].url,/retired-emperor\.glb/);
  b.deliver(1);await settle();b.flush();assert.equal(view.stats().mode,'webgl');
  view.update({role:'hoo'});assert.match(b.requests[2].url,/cloistered-emperor\.glb/);
  b.deliver(2);await settle();b.flush();assert.equal(view.stats().mode,'webgl');
  view.update({role:'court'});assert.match(b.requests[3].url,/court\.glb/);
  b.deliver(3);await settle();b.flush();assert.equal(view.stats().mode,'webgl');
  assert.equal(b.requests.length,4,'The cloistered emperor has a separate model from courtiers');
  view.update({role:'tokugawa'});assert.match(b.requests[4].url,/tokugawa\.glb/);
  b.deliver(4);await settle();b.flush();assert.equal(view.stats().mode,'webgl');
  view.dispose();view.dispose();assert.equal(b.frames.size,0);assert.deepEqual(b.released,b.uploads);
  const c = browser(), abandoned = c.api.mount(c.host(), opts);
  abandoned.update({role:'hoo'});assert.equal(c.requests.length,2);
  c.deliver(0);await settle();assert.equal(c.uploads.buffers,0,'A stale fetch cannot replace the current role');
  abandoned.dispose();c.deliver(1);await settle();assert.equal(c.uploads.buffers,0,'Leaving the view prevents pending uploads');
  const d = browser(), failed = d.api.mount(d.host(), opts);
  d.requests[0].reject(new Error('offline'));await settle();
  assert.equal(failed.stats().mode,'illustration');assert.equal(failed.stats().preparing,false);
  failed.dispose();assert.equal(d.frames.size,0);
  const e = browser();e.setContextAvailable(false);
  const fallback=e.api.mount(e.host(),opts);assert.equal(fallback.stats().mode,'illustration');
  assert.equal(e.requests.length,0,'No model transfer when WebGL is unavailable');fallback.dispose();
  const recovery=browser(),stage=recovery.host(),inspector=recovery.api.mount(stage,{role:'joko'});
  recovery.deliver(0);await settle();recovery.flush();
  const canvas=stage.children[0];
  canvas.dispatchEvent({type:'webglcontextlost',preventDefault(){}});
  assert.equal(inspector.stats().error,'webgl-context-lost');assert.equal(recovery.frames.size,0);
  assert(stage.children.some(child=>child.src?.endsWith('/retired-emperor.webp')), 'Context loss shows the matching role poster');
  canvas.dispatchEvent({type:'webglcontextrestored'});
  assert.match(recovery.requests[1].url,/retired-emperor\.glb/);recovery.deliver(1);await settle();recovery.flush();
  assert.equal(inspector.stats().mode,'webgl');assert.equal(stage.children.length,1);inspector.dispose();
  console.log('PASS role-only GLB fetch, GPU lifetime, lazy cancellation, cameras, quality, scheduling and fallback');
}
run().catch(err => {console.error(err);process.exitCode=1;});
