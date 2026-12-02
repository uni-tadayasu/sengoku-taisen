'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const renderer = require('../hero-renderer.js');

function readModel(role) {
  const dir = path.join(__dirname, '../assets/heroes/models');
  const bytes = fs.readFileSync(path.join(dir, role + '.glb'));
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert(bytes.length < 4 * 1024 * 1024, role + ' stays within the mobile transfer budget');
  const jsonLength = bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
  const binary = bytes.subarray(28 + jsonLength);
  assert.equal(doc.meshes.length, 1);
  assert.equal(doc.meshes[0].primitives.length, 1, 'One material and one draw call');
  assert.equal(doc.buffers.length, 1);
  assert.equal(doc.buffers[0].uri, undefined, 'The mesh has no external buffer requests');
  assert.equal(doc.images.length, 3, 'Color, normal and metallic/roughness textures survive optimization');
  for (const image of doc.images) {
    assert.equal(image.uri, undefined, 'Textures are embedded in the active role asset');
    assert(Number.isInteger(image.bufferView));
    const view = doc.bufferViews[image.bufferView];
    assert(view.byteLength > 32);
  }
  for (const view of doc.bufferViews) {
    assert.equal(view.buffer, 0);
    assert((view.byteOffset || 0) + view.byteLength <= binary.length);
  }
  const raw = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  assert.throws(() => renderer.parseModel(raw.slice(0, raw.byteLength - 1)), 'Incomplete responses never upload a mesh');
  const model = renderer.parseModel(raw);
  assert(model.triangles > 0 && model.triangles < 100000);
  const primitive = doc.meshes[0].primitives[0];
  const indices = doc.accessors[primitive.indices];
  const position = doc.accessors[primitive.attributes.POSITION];
  for (const key of ['NORMAL', 'TEXCOORD_0']) {
    assert.equal(doc.accessors[primitive.attributes[key]].count, position.count);
  }
  assert.equal(indices.componentType, 5123, '16-bit triangles work on WebGL 1');
  assert.equal(indices.count % 3, 0);
  assert.equal(model.triangles, indices.count / 3);
  assert.equal(model.vertices, position.count);
  const offset = (doc.bufferViews[indices.bufferView].byteOffset || 0) + (indices.byteOffset || 0);
  for (let i = 0; i < indices.count; i++) {
    assert(binary.readUInt16LE(offset + i * 2) < position.count, 'Every index resolves to a vertex');
  }
  for (const suffix of ['.webp', '-thumb.webp']) {
    const image = fs.readFileSync(path.join(dir, role + suffix));
    assert.equal(image.toString('ascii', 0, 4), 'RIFF');
    assert.equal(image.toString('ascii', 8, 12), 'WEBP');
    if (suffix === '-thumb.webp') assert(image.length < 32000, 'Field markers use small thumbnails');
  }
  return bytes;
}

const warrior = readModel('samurai'), courtier = readModel('court'), retiredEmperor = readModel('retired-emperor');
assert(!warrior.equals(courtier) && !retiredEmperor.equals(warrior) && !retiredEmperor.equals(courtier),
  'The warrior, courtier and retired emperor each have their own model');
console.log('PASS three self-contained indexed mobile character models with matching local portraits and thumbnails');
