import fs from 'node:fs';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
const path=process.env.NABESHIMA_MODEL_WORKDIR;
if (!path) throw Error('Run build.mjs with source and output paths');
const bytes=(name)=>fs.readFileSync(path+name);
const floats=(name)=>{const b=bytes(name);return new Float32Array(b.buffer,b.byteOffset,b.byteLength/4);};
const positions=floats('reordered-positions.bin'),normals=floats('reordered-normals.bin'),uv=floats('reordered-uv.bin'),indices=bytes('reordered-indices.bin');
const count=positions.length/3,indexCount=indices.byteLength/4,positionBits=Number(process.argv[2]||20),normalBits=Number(process.argv[3]||16),uvBits=Number(process.argv[4]||16),textureSize=Number(process.argv[5]||4096);
await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready]);
const positionFiltered=MeshoptEncoder.encodeFilterExp(positions,count,12,positionBits,'SharedComponent');
const normal4=new Float32Array(count*4);
for(let i=0;i<count;i++) for(let c=0;c<3;c++)normal4[i*4+c]=normals[i*3+c];
const normalFiltered=MeshoptEncoder.encodeFilterOct(normal4,count,8,normalBits);
const uv16=new Uint16Array(uv.length);
let maxUVErr=0;
for(let i=0;i<uv.length;i++){uv16[i]=Math.round(Math.round(Math.max(0,Math.min(1,uv[i]))*((1<<uvBits)-1))*65535/((1<<uvBits)-1));maxUVErr=Math.max(maxUVErr,Math.abs(uv[i]-uv16[i]/65535));}
const uvSource=new Uint8Array(uv16.buffer);
const specs=[
 {name:'positions',source:positionFiltered,count,stride:12,mode:'ATTRIBUTES',filter:'EXPONENTIAL'},
 {name:'normals',source:normalFiltered,count,stride:8,mode:'ATTRIBUTES',filter:'OCTAHEDRAL'},
 {name:'uv',source:uvSource,count,stride:4,mode:'ATTRIBUTES',filter:'NONE'},
 {name:'indices',source:indices,count:indexCount,stride:4,mode:'TRIANGLES',filter:'NONE'}
];
const chunks=[],views=[],metrics=[];let offset=0,fallbackLength=0;
function append(data){const start=offset;chunks.push(data);offset+=data.byteLength;const pad=(4-offset%4)%4;if(pad){chunks.push(Buffer.alloc(pad));offset+=pad;}return start;}
for(const spec of specs){
 const encoded=spec.mode==='ATTRIBUTES'?MeshoptEncoder.encodeVertexBufferLevel(spec.source,spec.count,spec.stride,3,0):MeshoptEncoder.encodeGltfBuffer(spec.source,spec.count,spec.stride,spec.mode);
 const compressedOffset=append(Buffer.from(encoded));
 const view={buffer:1,byteOffset:fallbackLength,byteLength:spec.count*spec.stride};
 if(spec.mode==='ATTRIBUTES'){view.byteStride=spec.stride;view.target=34962;}else view.target=34963;
 view.extensions={EXT_meshopt_compression:{buffer:0,byteOffset:compressedOffset,byteLength:encoded.byteLength,byteStride:spec.stride,count:spec.count,mode:spec.mode,filter:spec.filter}};
 views.push(view);fallbackLength+=view.byteLength;
 const decoded=new Uint8Array(view.byteLength);
 MeshoptDecoder.decodeGltfBuffer(decoded,spec.count,spec.stride,encoded,spec.mode,spec.filter);
 let maxErr=0;
 if(spec.name==='positions'){
  const decodedF=new Float32Array(decoded.buffer);
  for(let i=0;i<positions.length;i++)maxErr=Math.max(maxErr,Math.abs(decodedF[i]-positions[i]));
  fs.writeFileSync(path+'meshopt-decoded-positions.bin',decoded);
 }
 if(spec.name==='normals'){
  const decodedN=new Int16Array(decoded.buffer);
  for(let i=0;i<count;i++)for(let c=0;c<3;c++)maxErr=Math.max(maxErr,Math.abs(decodedN[i*4+c]/32767-normals[i*3+c]));
  fs.writeFileSync(path+'meshopt-decoded-normals.bin',decoded);
 }
 if(spec.name==='uv'&&!Buffer.from(decoded).equals(Buffer.from(uvSource)))throw Error('UV decode mismatch');
 if(spec.name==='indices'){
  const srcI=new Uint32Array(indices.buffer,indices.byteOffset,indices.byteLength/4),got=new Uint32Array(decoded.buffer);
  for(let i=0;i<indexCount;i+=3){const a=srcI[i],b=srcI[i+1],c=srcI[i+2];if(!((got[i]===a&&got[i+1]===b&&got[i+2]===c)||(got[i]===b&&got[i+1]===c&&got[i+2]===a)||(got[i]===c&&got[i+1]===a&&got[i+2]===b)))throw Error('Index topology mismatch at '+i);}
 }
 const m={name:spec.name,raw:spec.source.byteLength,compressed:encoded.byteLength,maxComponentError:maxErr};metrics.push(m);console.log(JSON.stringify(m));
}
for(const name of ['japanese_noble_3d_model_basecolor.jpg','japanese_noble_3d_model_rm.jpg','japanese_noble_3d_model_normal.png']){
 const actualName=textureSize===4096?name:name.replace('japanese_noble_3d_model_',`textures${textureSize}/`);const image=bytes(actualName);const off=append(image);views.push({buffer:0,byteOffset:off,byteLength:image.byteLength});
}
const doc={asset:{version:'2.0',generator:'Sengoku VS / original Nabeshima model, all vertices and triangles preserved'},extensionsUsed:['KHR_mesh_quantization','EXT_meshopt_compression'],extensionsRequired:['KHR_mesh_quantization','EXT_meshopt_compression'],buffers:[{byteLength:offset},{byteLength:fallbackLength,extensions:{EXT_meshopt_compression:{fallback:true}}}],bufferViews:views,accessors:[{bufferView:0,componentType:5126,count,type:'VEC3',min:[-0.324295312166214,0,-0.17992813885211945],max:[0.324295312166214,1,0.17992813885211945]},{bufferView:1,componentType:5122,normalized:true,count,type:'VEC3'},{bufferView:2,componentType:5123,normalized:true,count,type:'VEC2'},{bufferView:3,componentType:5125,count:indexCount,type:'SCALAR',min:[0],max:[count-1]}],images:[{bufferView:4,mimeType:'image/jpeg'},{bufferView:5,mimeType:'image/jpeg'},{bufferView:6,mimeType:'image/png'}],samplers:[{magFilter:9729,minFilter:9987,wrapS:33071,wrapT:33071}],textures:[{source:0,sampler:0},{source:1,sampler:0},{source:2,sampler:0}],materials:[{name:'Nabeshima original material',pbrMetallicRoughness:{baseColorTexture:{index:0},metallicRoughnessTexture:{index:1}},normalTexture:{index:2}}],meshes:[{name:'Nabeshima original full-detail model',primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},indices:3,material:0,mode:4}]}],nodes:[{mesh:0,name:'nabeshima'}],scenes:[{nodes:[0]}],scene:0};
const jb=Buffer.from(JSON.stringify(doc));const jpad=(4-jb.byteLength%4)%4;const json=Buffer.concat([jb,Buffer.alloc(jpad,32)]);const bin=Buffer.concat(chunks);const header=Buffer.alloc(20);header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.byteLength+bin.byteLength,8);header.writeUInt32LE(json.byteLength,12);header.writeUInt32LE(0x4e4f534a,16);const binHead=Buffer.alloc(8);binHead.writeUInt32LE(bin.byteLength,0);binHead.writeUInt32LE(0x004e4942,4);const glb=Buffer.concat([header,json,binHead,bin]);const name='nabeshima-meshopt-p'+positionBits+'n'+normalBits+'u'+uvBits+'t'+textureSize;fs.writeFileSync(path+name+'.glb',glb);const gz=zlib.gzipSync(glb,{level:9});fs.writeFileSync(path+name+'.glb.gz',gz);
const result={file:name+'.glb',bytes:glb.byteLength,gzipBytes:gz.byteLength,vertices:count,triangles:indexCount/3,geometryBytes:fallbackLength,positionBits,normalBits,uvBits,uvMaxAbsError:maxUVErr,textureSize,texturesOriginal:textureSize===4096,metrics,sha256:crypto.createHash('sha256').update(glb).digest('hex')};fs.writeFileSync(path+name+'.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
