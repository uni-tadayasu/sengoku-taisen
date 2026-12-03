import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import worker from './index.js';
import {harness} from './test-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

// Compare the real HTTP handler against a specified historical index.js while
// sharing identical current dependencies, fixture rows and SQLite connection.
// This isolates public projection work; it does not model network latency, D1
// service time, cold isolates or a real player's overall browser performance.
const base=process.argv[2]||'1d0fa50',directory=await mkdtemp(join(tmpdir(),'sengoku-public-evaluation-')),h=harness();
try{
 const source=execFileSync('git',['show',base+':server/index.js'],{cwd:new URL('..',import.meta.url),encoding:'utf8',maxBuffer:4*1024*1024}).replace(/from\s+(['"])(\.\/[^'"]+)\1/g,(_all,quote,path)=>'from '+quote+new URL(path,import.meta.url).href+quote);
 const beforeFile=join(directory,'before.mjs');await writeFile(beforeFile,source);const before=(await import(pathToFileURL(beforeFile).href)).default;
 await h.api('/world-clock');
 const game=new GameEngine({officers:GAME_OFFICERS,seed:17});
 for(const officer of GAME_OFFICERS)for(const rank of globalThis.SENGOKU_DATA.ranks)game._grantOfficerVariant(officer.id,rank);
 for(const definition of globalThis.SENGOKU_DATA.buildings)game.state.buildings[definition.id]=32;
 const raw=JSON.stringify(JSON.parse(game.exportSave())),playerCount=50;
 const user=h.sql.prepare('INSERT INTO users(id,name,name_key,clan,token_hash,created_at,last_seen) VALUES(?,?,?,?,?,?,?)'),save=h.sql.prepare('INSERT INTO player_saves(user_id,save_json,revision) VALUES(?,?,1)'),presence=h.sql.prepare('INSERT INTO player_presence(user_id,device_id,device_name,online,last_seen) VALUES(?,?,?,1,?)');
 for(let i=0;i<playerCount;i++){const id='u_perf_'+i.toString().padStart(3,'0');user.run(id,'性能比較'+i,'perf'+i,game.state.clan,'token'+i,h.now,h.now);save.run(id,raw);presence.run(id,'fixture','fixture',h.now);}
 const request=()=>new Request('https://local.invalid/api/v1/online?limit=50',{headers:{Origin:'https://www.kasai-solutions-inc.com'}});
 async function read(server){const response=await server.fetch(request(),h.env,{});assert.equal(response.status,200);return await response.json();}
 const expected=await read(before);assert.deepEqual(await read(worker),expected);
 const original=GameEngine.publicEvaluation;let calculations=0;
 GameEngine.publicEvaluation=(state,options)=>{if(state)calculations++;return original(state,options);};
 const samples={before:[],after:[]},calls={before:0,after:0},rounds=5,requestsPerRound=4;
 try{
  for(let round=0;round<rounds;round++)for(const [name,server]of round%2?[['after',worker],['before',before]]:[['before',before],['after',worker]]){
   calculations=0;const start=performance.now();
   for(let i=0;i<requestsPerRound;i++)assert.deepEqual(await read(server),expected);
   samples[name].push((performance.now()-start)/requestsPerRound);calls[name]+=calculations;
  }
 }finally{GameEngine.publicEvaluation=original;}
 const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)],beforeMs=median(samples.before),afterMs=median(samples.after);
 assert.equal(calls.before,playerCount*rounds*requestsPerRound);assert.equal(calls.after,0);
 console.log(JSON.stringify({benchmark:'public-evaluations',baseline:base,environment:'Node '+process.version+' / local SQLite / warm unchanged 50-player public roster',players:playerCount,saveCharacters:raw.length,rounds,requestsPerRound,medianRequestMs:{before:beforeMs,after:afterMs},requestTimeReductionPercent:(1-afterMs/beforeMs)*100,fullSaveEvaluations:calls,evaluationWorkReductionPercent:100,identicalResponse:true,productionRequests:0},null,2));
}finally{h.close();await rm(directory,{recursive:true,force:true});}
