'use strict';
// Reference GPU bytes were captured from v5.64.1 before optimizing allocation.
// Every quality must keep the actual polygons, colors, normals and winding.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {buildGeometry}=require('../hero-renderer.js');
const fixtures=require('./fixtures/hero-geometry-v5641.json');
for(const fixture of fixtures){
  const geometry=buildGeometry(fixture.options,fixture.quality),hash=createHash('sha256');
  for(const chunk of geometry.chunks){
    hash.update(new Uint8Array(chunk.vertices.buffer,chunk.vertices.byteOffset,chunk.vertices.byteLength));
    hash.update(new Uint8Array(chunk.indices.buffer,chunk.indices.byteOffset,chunk.indices.byteLength));
  }
  const label=fixture.options.role+'/'+fixture.quality;
  assert.equal(hash.digest('hex'),fixture.sha256,label+' retains all GPU bytes');
  for(const key of ['triangles','vertices','bytes'])assert.equal(geometry[key],fixture[key],label+' retains '+key);
  assert.equal(geometry.chunks.length,fixture.chunks,label+' retains portable draw batches');
}
console.log('hero geometry parity: '+fixtures.length+' role/quality fixtures preserve every GPU byte');
