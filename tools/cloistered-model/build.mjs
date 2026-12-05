// Prepare the user-supplied model for the existing single-draw-call renderer.
// Run offline; the original upload and intermediate arrays are never published.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {MeshoptEncoder, MeshoptSimplifier} from 'meshoptimizer';

const [sourceArg, outputArg] = process.argv.slice(2);
if (!sourceArg || !outputArg || process.argv.length !== 4) throw Error('Usage: node build.mjs /path/goshimazu.glb /path/output');
const source = path.resolve(sourceArg), output = path.resolve(outputArg);
const sourceHash = '3b54d06f8998c6120342dfe195fb16ae0ee31619bbd1a063d6e9e9b310cf2a26';
const hash = data => createHash('sha256').update(data).digest('hex');
const bytes = fs.readFileSync(source);
if (hash(bytes) !== sourceHash) throw Error('Expected the supplied goshimazu GLB; source SHA-256 differs');
if (bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) throw Error('Invalid GLB');
const jsonBytes = bytes.readUInt32LE(12), original = JSON.parse(bytes.subarray(20,20+jsonBytes)), binary = bytes.subarray(28+jsonBytes);
if (original.meshes.length !== 1 || original.meshes[0].primitives.length !== 1) throw Error('Expected one static primitive');
const primitive = original.meshes[0].primitives[0];
function attribute(index, Type, width) {
  const accessor = original.accessors[index], view = original.bufferViews[accessor.bufferView];
  if (view.byteStride && view.byteStride !== width * Type.BYTES_PER_ELEMENT) throw Error('Unexpected source stride');
  return new Type(binary.buffer, binary.byteOffset + (view.byteOffset || 0) + (accessor.byteOffset || 0), accessor.count * width);
}
const positions = attribute(primitive.attributes.POSITION, Float32Array, 3);
const normals = attribute(primitive.attributes.NORMAL, Float32Array, 3);
const uv = attribute(primitive.attributes.TEXCOORD_0, Float32Array, 2);
const sourceIndices = attribute(primitive.indices, Uint32Array, 1);
const count = positions.length / 3, appearance = new Float32Array(count * 5);
for (let i = 0; i < count; i++) {
  appearance.set(normals.subarray(i*3,i*3+3), i*5);
  appearance.set(uv.subarray(i*2,i*2+2), i*5+3);
}
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
console.log('Simplifying', count, 'vertices and', sourceIndices.length / 3, 'triangles');
const [indices, error] = MeshoptSimplifier.simplifyWithAttributes(
  sourceIndices, positions, 3, appearance, 5, [.5,.5,.5,1,1], null, 80000 * 3, .02);
const [remap, vertices] = MeshoptEncoder.reorderMesh(indices, true, true);
if (vertices > 65535) throw Error('The optimized mesh must fit 16-bit indices: ' + vertices);
const vertexBytes = Buffer.alloc(vertices * 24), min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
for (let i = 0; i < remap.length; i++) {
  const dest = remap[i];
  if (dest === 0xffffffff) continue;
  for (let axis = 0; axis < 3; axis++) {
    const value = positions[i*3+axis];
    vertexBytes.writeFloatLE(value, dest*24+axis*4);
    min[axis] = Math.min(min[axis], value); max[axis] = Math.max(max[axis], value);
    vertexBytes.writeInt16LE(Math.round(Math.max(-1,Math.min(1,normals[i*3+axis]))*32767), dest*24+12+axis*2);
  }
  for (let axis=0;axis<2;axis++) vertexBytes.writeUInt16LE(Math.round(Math.max(0,Math.min(1,uv[i*2+axis]))*65535),dest*24+18+axis*2);
}
const shortIndices = Uint16Array.from(indices);
const work = fs.mkdtempSync(path.join(os.tmpdir(),'sengoku-cloistered-model-'));
try {
  for (let i=0;i<original.images.length;i++) {
    const view=original.bufferViews[original.images[i].bufferView];
    fs.writeFileSync(path.join(work,'source-'+i),binary.subarray(view.byteOffset||0,(view.byteOffset||0)+view.byteLength));
  }
  const result = spawnSync(process.env.CLOISTERED_MODEL_PYTHON || 'python3', [fileURLToPath(new URL('./textures.py',import.meta.url)),work], {stdio:'inherit'});
  if (result.error || result.status !== 0) throw result.error || Error('Texture preparation failed');
  const parts=[], bufferViews=[]; let offset=0;
  function add(data, extra={}) {
    const index=bufferViews.length;
    bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.byteLength,...extra});
    parts.push(data);offset+=data.byteLength;
    const padding=(4-offset%4)%4;if(padding){parts.push(Buffer.alloc(padding));offset+=padding;}
    return index;
  }
  const vertexView=add(vertexBytes,{byteStride:24,target:34962});
  const indexView=add(Buffer.from(shortIndices.buffer),{target:34963});
  const imageViews=[0,1,2].map(i=>add(fs.readFileSync(path.join(work,'texture-'+i+'.webp'))));
  const document={asset:{version:'2.0',generator:'Sengoku VS cloistered model build',extras:{source:'goshimazu.glb',sourceSHA256:sourceHash}},
    scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},indices:3,material:0,mode:4}]}],
    accessors:[
      {bufferView:vertexView,byteOffset:0,componentType:5126,count:vertices,type:'VEC3',min,max},
      {bufferView:vertexView,byteOffset:12,componentType:5122,normalized:true,count:vertices,type:'VEC3'},
      {bufferView:vertexView,byteOffset:18,componentType:5123,normalized:true,count:vertices,type:'VEC2'},
      {bufferView:indexView,componentType:5123,count:indices.length,type:'SCALAR'}],
    bufferViews,buffers:[{byteLength:offset}],materials:original.materials,samplers:original.samplers,
    textures:original.textures.map((value,i)=>({sampler:value.sampler,extensions:{EXT_texture_webp:{source:i}}})),
    images:imageViews.map(bufferView=>({bufferView,mimeType:'image/webp'})),
    extensionsUsed:['KHR_mesh_quantization','EXT_texture_webp'],extensionsRequired:['KHR_mesh_quantization','EXT_texture_webp']};
  let json=Buffer.from(JSON.stringify(document));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,0x20)]);
  const raw=Buffer.concat(parts), header=Buffer.alloc(20), binaryHeader=Buffer.alloc(8);
  header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+raw.length,8);
  header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);
  binaryHeader.writeUInt32LE(raw.length);binaryHeader.writeUInt32LE(0x004e4942,4);
  const glb=Buffer.concat([header,json,binaryHeader,raw]);
  fs.mkdirSync(output,{recursive:true});fs.writeFileSync(path.join(output,'cloistered-emperor.glb'),glb);
  const metrics={sourceSHA256:sourceHash,sourceBytes:bytes.length,sourceVertices:count,sourceTriangles:sourceIndices.length/3,
    glbSHA256:hash(glb),glbBytes:glb.length,vertices,triangles:indices.length/3,appearanceError:error,
    textureDimensions:[2048,2048],drawCalls:1,indexBits:16,positionBits:32,normalBits:16,uvBits:16};
  fs.writeFileSync(path.join(output,'cloistered-model-metrics.json'),JSON.stringify(metrics,null,2)+'\n');
  console.log(JSON.stringify(metrics));
} finally {fs.rmSync(work,{recursive:true,force:true});}
