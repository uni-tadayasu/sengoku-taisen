// Offline asset preparation only. The original model and all intermediates stay outside the checkout.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const [input, destination]=process.argv.slice(2);
if (!input || !destination || process.argv.length!==4) {
  console.error('Usage: node tools/nabeshima-model/build.mjs /absolute/path/nabejima.glb /absolute/output/directory');
  process.exit(2);
}
const source=path.resolve(input), output=path.resolve(destination), scripts=path.dirname(fileURLToPath(import.meta.url));
if (!fs.statSync(source).isFile()) throw Error('Source must be a regular GLB file');
const work=fs.mkdtempSync(path.join(os.tmpdir(),'sengoku-nabeshima-model-'));
const env={...process.env,NABESHIMA_MODEL_SOURCE:source,NABESHIMA_MODEL_WORKDIR:work+path.sep};
const python=process.env.NABESHIMA_PYTHON || 'python3';
function run(executable,args) {
  const result=spawnSync(executable,args,{env,stdio:'inherit'});
  if (result.error) throw result.error;
  if (result.status!==0) throw Error(path.basename(args[0])+' failed with status '+result.status);
}
try {
  run(python,[path.join(scripts,'prepare.py')]);
  run(process.execPath,[path.join(scripts,'reorder.mjs')]);
  run(process.execPath,[path.join(scripts,'compress-meshopt.mjs'),'18','12','16','4096']);
  run(python,[path.join(scripts,'finalize.py')]);
  const gzip=fs.readFileSync(path.join(work,'nabeshima.glb.gz'));
  const metrics=JSON.parse(fs.readFileSync(path.join(work,'nabeshima-model-metrics.json'),'utf8'));
  const partBytes=9663060, hash=data=>createHash('sha256').update(data).digest('hex');
  if (hash(gzip)!==metrics.gzipSHA256) throw Error('Final gzip checksum differs from model metrics');
  if (gzip.length<=partBytes*2 || gzip.length-partBytes*2>=10000000) throw Error('Expected three model parts below 10 MB');
  fs.mkdirSync(output,{recursive:true});
  // Keep a single gzip in the explicitly chosen output directory for archival comparison.
  // Publish only these three binary parts, in order, as one gzip stream.
  fs.copyFileSync(path.join(work,'nabeshima.glb.gz'),path.join(output,'nabeshima.meshopt.glb.gz'));
  const parts=[];
  for (let index=0;index<3;index++) {
    const file='nabeshima.meshopt.part'+(index+1)+'.bin';
    const data=gzip.subarray(index*partBytes,index===2?gzip.length:(index+1)*partBytes);
    fs.writeFileSync(path.join(output,file),data);
    parts.push({file,bytes:data.length,sha256:hash(data)});
  }
  const joined=Buffer.concat(parts.map(part=>fs.readFileSync(path.join(output,part.file))));
  if (!joined.equals(gzip)) throw Error('Published model parts differ from the gzip stream');
  delete metrics.file;
  metrics.distribution={format:'one-gzip-stream-split-into-three-binary-files',partBytes,parts,
    totalBytes:gzip.length,concatenatedSHA256:hash(joined)};
  fs.writeFileSync(path.join(output,'nabeshima-model-metrics.json'),JSON.stringify(metrics,null,2)+'\n');
  console.log('Created three model parts, archival gzip, and metrics in '+output);
} finally { fs.rmSync(work,{recursive:true,force:true}); }
