import fs from 'node:fs';
import { MeshoptEncoder } from 'meshoptimizer';
const path = process.env.NABESHIMA_MODEL_WORKDIR;
if (!path || !process.env.NABESHIMA_MODEL_SOURCE) throw Error('Run build.mjs with source and output paths');
const src = fs.readFileSync(process.env.NABESHIMA_MODEL_SOURCE);
const jsonLength=src.readUInt32LE(12),doc=JSON.parse(src.subarray(20,20+jsonLength).toString()),bin=src.subarray(28+jsonLength);
const prim=doc.meshes[0].primitives[0];
function acc(i,Type){const a=doc.accessors[i],v=doc.bufferViews[a.bufferView];return new Type(bin.buffer,bin.byteOffset+(v.byteOffset||0)+(a.byteOffset||0),a.count*({SCALAR:1,VEC2:2,VEC3:3}[a.type]));}
const origIndex=acc(prim.indices,Uint32Array),index=origIndex.slice();
await MeshoptEncoder.ready;
const [remap,count]=MeshoptEncoder.reorderMesh(index,true,true);
console.log('Reordered',count,'vertices',index.length/3,'triangles');
fs.writeFileSync(path+'reordered-indices.bin',index);
fs.writeFileSync(path+'vertex-remap.bin',remap);
for(const [semantic,name,stride] of [['POSITION','positions',3],['NORMAL','normals',3],['TEXCOORD_0','uv',2]]){
 const old=acc(prim.attributes[semantic],Float32Array),out=new Float32Array(count*stride);
 for(let i=0;i<remap.length;i++){const n=remap[i];if(n===0xffffffff)continue;for(let c=0;c<stride;c++)out[n*stride+c]=old[i*stride+c];}
 fs.writeFileSync(path+'reordered-'+name+'.bin',out);
}
fs.writeFileSync(path+'reorder-metrics.json',JSON.stringify({originalVertices:doc.accessors[prim.attributes.POSITION].count,vertices:count,indexCount:index.length,triangles:index.length/3},null,2));
