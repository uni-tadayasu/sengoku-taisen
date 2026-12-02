'use strict';
// v5.67.0 refines draped robes, face relief, blade edges and authored material
// regions. Keep historical v5.65.1 fixtures, and freeze the new positions,
// materials and topology with lighting normals at 1e-7 resolution.
// Earlier v5.65.1 cross-runtime checks found one-ULP normal differences between
// Node 22/24 after central differences and normalization (up to 3.7252903e-9).
// Retain that tolerance for lighting normals only; position, material and index
// bytes stay exact. Keep v5.64.1 fixtures for the historical benchmark.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {buildGeometry}=require('../hero-renderer.js');
const fixtures=require('./fixtures/hero-geometry-v5670.json');
const NORMAL_PRECISION=1e-7;
function geometryFingerprint(geometry){
  const hash=createHash('sha256');
  for(const chunk of geometry.chunks){
    // Work on a copy: this test never alters the renderer's actual GPU data.
    const vertices=new Float32Array(chunk.vertices);
    for(let i=0;i<vertices.length;i+=12)for(let j=3;j<6;j++){
      assert(Number.isFinite(vertices[i+j]),'Lighting normals remain finite');
      const rounded=Math.round(vertices[i+j]/NORMAL_PRECISION);
      vertices[i+j]=rounded===0?0:rounded*NORMAL_PRECISION;
    }
    hash.update(new Uint8Array(vertices.buffer,vertices.byteOffset,vertices.byteLength));
    hash.update(new Uint8Array(chunk.indices.buffer,chunk.indices.byteOffset,chunk.indices.byteLength));
  }
  return hash.digest('hex');
}
// Verify what the fingerprint permits and rejects, independently of snapshots.
// Positions/colors/materials retain every Float32 bit; valid index reordering
// (triangle winding) and meaningful normal changes must also remain detectable.
{
  const vertex=[.2,.3,.4,.007098711561411619,.5,.86,.5,.6,.7,.7,.4,0];
  const sample=()=>({chunks:[{vertices:new Float32Array([...vertex,...vertex,...vertex]),indices:new Uint16Array([0,1,2])}]});
  const expected=geometryFingerprint(sample()),rounding=sample();
  rounding.chunks[0].vertices[3]=.0070987120270729065;
  assert.equal(geometryFingerprint(rounding),expected,'One observed runtime rounding ULP is insignificant');
  const zero=sample(),negativeZero=sample();zero.chunks[0].vertices[3]=0;negativeZero.chunks[0].vertices[3]=-0;
  assert.equal(geometryFingerprint(negativeZero),geometryFingerprint(zero),'Normal signed zero has one canonical representation');
  negativeZero.chunks[0].vertices[3]=-1e-12;
  assert.equal(geometryFingerprint(negativeZero),geometryFingerprint(zero),'Tiny negative normals round to positive zero too');
  for(const [offset,label]of [[0,'position'],[6,'color'],[9,'material']]){
    const changed=sample(),bits=new Uint32Array(changed.chunks[0].vertices.buffer);bits[offset]++;
    assert.notEqual(geometryFingerprint(changed),expected,'A single '+label+' bit is still detected');
  }
  const normal=sample();normal.chunks[0].vertices[3]+=1e-5;
  assert.notEqual(geometryFingerprint(normal),expected,'A changed lighting direction is detected');
  const winding=sample();winding.chunks[0].indices.set([0,2,1]);
  assert.notEqual(geometryFingerprint(winding),expected,'Changed triangle winding is detected');
}
for(const fixture of fixtures){
  const geometry=buildGeometry(fixture.options,fixture.quality),label=fixture.options.role+'/'+fixture.quality;
  assert.equal(fixture.normalPrecision,NORMAL_PRECISION,'Fixtures use the documented normal precision');
  assert.equal(geometryFingerprint(geometry),fixture.canonicalSha256,label+' retains positions, materials, topology and meaningful normals');
  for(const key of ['triangles','vertices','bytes'])assert.equal(geometry[key],fixture[key],label+' retains '+key);
  assert.equal(geometry.chunks.length,fixture.chunks,label+' retains portable draw batches');
}
console.log('hero geometry parity: '+fixtures.length+' role/quality fixtures preserve exact geometry/material/index bytes and normals at 1e-7');
