#!/usr/bin/env node
'use strict';
// Historical v5.65 benchmark. Export both procedural renderers before running.
// git show 8c4b015:hero-renderer.js > /tmp/hero-before.cjs
// git show <v5.65-commit>:hero-renderer.js > /tmp/hero-after.cjs
//        node tools/benchmark-hero-geometry.cjs /tmp/hero-before.cjs /tmp/hero-after.cjs
const assert=require('node:assert/strict'),path=require('node:path');
const {createHash}=require('node:crypto'),{performance}=require('node:perf_hooks');
if(!process.argv[2]||!process.argv[3])throw Error('Pass the two historical CommonJS renderer paths (v5.64.1 and v5.65.0).');
const previous=require(path.resolve(process.argv[2])),current=require(path.resolve(process.argv[3]));
const fixtures=require('../tests/fixtures/hero-geometry-v5641.json');
const hash=geometry=>{const result=createHash('sha256');for(const chunk of geometry.chunks){result.update(new Uint8Array(chunk.vertices.buffer,chunk.vertices.byteOffset,chunk.vertices.byteLength));result.update(new Uint8Array(chunk.indices.buffer,chunk.indices.byteOffset,chunk.indices.byteLength));}return result.digest('hex');};
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
const cases=[];
for(const fixture of fixtures){
  for(const renderer of [previous,current])assert.equal(hash(renderer.buildGeometry(fixture.options,fixture.quality)),fixture.sha256);
  const before=[],after=[];
  for(let trial=0;trial<7;trial++)for(const [renderer,samples] of trial%2?[[current,after],[previous,before]]:[[previous,before],[current,after]]){
    const start=performance.now();renderer.buildGeometry(fixture.options,fixture.quality);samples.push(performance.now()-start);
  }
  const beforeMs=median(before),afterMs=median(after);
  cases.push({role:fixture.options.role,quality:fixture.quality,triangles:fixture.triangles,gpuBytes:fixture.bytes,identicalGpuBytes:true,beforeMs,afterMs,reductionPercent:100*(1-afterMs/beforeMs)});
}
console.log(JSON.stringify({baseline:'8c4b0157dcf391e9f16d4050e05dbdf5cea27a65',version:'5.65.0',runtime:process.version,trials:7,metric:'Local Node CPU milliseconds per procedural mesh build; alternating samples, median',scope:'Mesh preparation only. No browser FPS, GPU rendering, network latency or whole-site speed measurement.',geometry:'All vertex attributes and indices match v5.64.1 byte for byte in all nine role/quality fixtures.',cases},null,2));
