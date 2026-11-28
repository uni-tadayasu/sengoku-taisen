import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {fixture} from './helpers/music-fixture.mjs';
const start=Date.parse('2026-11-29T03:00:00.000Z'),duration=360;
const iso=value=>new Date(value).toISOString();
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const state=(now=start,overrides={})=>({active:true,trackId:'cloistered-emperor',title:'法皇院政',holder:{id:'lawful-cloistered',name:'法皇'},startedAt:iso(start),expiresAt:iso(now+90000),...overrides});
const off=()=>({active:false,trackId:'cloistered-emperor',title:'法皇院政',holder:null,startedAt:null,expiresAt:null});
const operator=(revision=1,mode='loop',enabled=true)=>({enabled,mode,revision,startedAt:enabled?iso(start):null,updatedAt:iso(start)});
const make=(elapsed=0,extra={})=>fixture({recordings:true,media:true,decodeDuration:duration,now:start+elapsed*1000,...extra});
async function recording(f,index=f.files.length-1){assert(f.files[index],'recording requested');f.files[index].resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)});await flush();}
function advance(f,p,elapsed){f.setNow(start+elapsed*1000);p._context?.advance(elapsed);}
async function tick(f,when){const entry=[...f.timers].find(([,timer])=>timer.ms!==50&&timer.ms!==280&&timer.ms!==1000);assert(entry,'one programme timer exists');f.setNow(when);f.timers.delete(entry[0]);await entry[1].fn();await flush();}
let passed=0;async function test(name,run){await run();passed++;console.log('PASS '+name);}

await test('the exact supplied recording is titled 法皇院政 and stays out of normal and operator playlists',()=>{
 const f=make(),track=f.context.SENGOKU_CLOISTERED_TRACK,bytes=fs.readFileSync(new URL('../assets/music/cloistered-emperor.mp3',import.meta.url));
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),'689c9808835a84a1060b437a4aa8077626145e93ee3f6951551fe691a12c4815');
 assert.equal(track.id,'cloistered-emperor');assert.equal(track.name,'法皇院政');assert.equal(track.title,'法皇院政');assert.equal(track.recording,'assets/music/cloistered-emperor.mp3');assert.equal(track.duration,360);assert.equal(track.recordingOnly,true);
 assert.equal(f.Tracks.length,20);assert.equal(f.context.SENGOKU_BROADCAST_PLAYLIST.length,21);assert(!f.context.SENGOKU_BROADCAST_PLAYLIST.some(t=>t.id===track.id));
});
await test('presence alone cannot start a paused player or create an audio context',async()=>{
 const f=make(),p=new f.Music({volume:0});assert.equal(await p.setCloisteredMusic(state(),iso(start)),true);
 await p.setCloisteredMusic(state(start+5000),iso(start+5000));assert.equal(p.playing,false);assert.equal(f.contexts.length,0);assert.equal(f.files.length,0);assert.equal(f.timers.size,0);
 await p.setCloisteredMusic(off(),iso(start+6000));assert.equal(f.contexts.length,0);await p.dispose();
});
await test('late joiners use the authoritative position through complete six-minute loops',async()=>{
 const elapsed=duration*3+37.25,f=make(12),p=new f.Music({volume:23});
 await p.setCloisteredMusic(state(start+elapsed*1000),iso(start+elapsed*1000));assert.equal(await p.attemptPlayback('hirukatsu'),'playing');await recording(f);
 assert.equal(p.currentId,'cloistered-emperor');assert.equal(p.currentTrack.name,'法皇院政');assert.equal(p.broadcast.source,'cloistered-emperor');assert.equal(p._session.recording.source.loop,true);assert(Math.abs(p._session.recording.source.offset-37.25)<.001);assert.equal(p.volume,23);await p.dispose();
});
await test('successive presence heartbeats keep the same source and extend only the expiry boundary',async()=>{
 const f=make(),p=new f.Music();await p.setCloisteredMusic(state(),iso(start));await p.play();await recording(f);const session=p._session,source=session.recording.source;
 for(const elapsed of [5,10,30,60,95,120]){advance(f,p,elapsed);assert.equal(await p.setCloisteredMusic(state(start+elapsed*1000),iso(start+elapsed*1000)),true);assert.equal(p._session,session);assert.equal(p._session.recording.source,source);assert.equal(f.files.length,1);}
 assert.equal(p.broadcast.expiresAt,iso(start+210000));await p.dispose();
});
await test('duplicate or stale responses cannot extend the lease or restore an old title holder',async()=>{
 const f=make(),p=new f.Music();p.setAuto(false);await p.setCloisteredMusic(state(),iso(start));await p.play('battle-storm');await recording(f);
 advance(f,p,65);assert.equal(await p.setCloisteredMusic(state(),iso(start)),false);assert.equal(await p.setCloisteredMusic(state(start+50000),iso(start)),false);
 await tick(f,start+90025);assert.equal(p.currentId,'battle-storm');await recording(f);
 await p.setCloisteredMusic(off(),iso(start+91000));assert.equal(await p.setCloisteredMusic(state(start+80000),iso(start+80000)),false);assert.equal(p.currentId,'battle-storm');await p.dispose();
});
await test('the cloistered programme masks operator changes and restores the live operator timeline',async()=>{
 const f=make(),p=new f.Music();p.setAuto(false);await p.setBroadcast(operator(1,'loop'),iso(start));await p.play('battle-storm');await recording(f);
 await p.setCloisteredMusic(state(),iso(start));await recording(f);const session=p._session;
 advance(f,p,20);await p.setBroadcast(operator(2,'continuous'),iso(start+20000));assert.equal(p._session,session);assert.equal(f.files.length,2);
 await p.play('winter-silence');assert.equal(p.currentId,'cloistered-emperor');assert.equal(p.auto,false);
 advance(f,p,35);await p.setCloisteredMusic(off(),iso(start+35000));assert.equal(p.currentId,'operation-broadcast');await recording(f);assert(Math.abs(p._session.recording.source.offset-35)<.001);
 await p.setBroadcast(operator(3,'continuous',false),iso(start+35000));assert.equal(p.currentId,'winter-silence');assert.equal(p.volume,10);await p.dispose();
});
await test('expiry without another response restores manual selection and the title-screen automatic track',async()=>{
 for(const manual of [false,true]){
  const f=make(),p=new f.Music({scene:'title'});if(manual)p.setAuto(false);await p.setCloisteredMusic(state(),iso(start));await p.play(manual?'battle-siege':'shitaku');await recording(f);
  await tick(f,start+60000);assert.equal(p.currentId,'cloistered-emperor');await tick(f,start+90025);assert.equal(p.currentId,manual?'battle-siege':'shitaku');await recording(f);assert.equal(p.broadcast,null);await p.dispose();
 }
});
await test('pause persists across renewals and resuming joins the current live position',async()=>{
 const f=make(),p=new f.Music();await p.setCloisteredMusic(state(),iso(start));await p.play();await recording(f);p.pause();f.runTimer(280);
 advance(f,p,70);await p.setCloisteredMusic(state(start+70000),iso(start+70000));assert.equal(p.playing,false);assert.equal(f.files.length,1);
 await p.attemptPlayback();await recording(f);assert.equal(p.currentId,'cloistered-emperor');assert(Math.abs(p._session.recording.source.offset-70)<.001);await p.dispose();
});
await test('hidden tabs, zero volume and calls resume the fallback after presence has expired',async()=>{
 for(const kind of ['hidden','volume','voice']){
  const f=make(0,{session:true}),p=new f.Music({volume:31});p.setAuto(false);await p.setCloisteredMusic(state(),iso(start));await p.play('battle-storm');await recording(f);
  if(kind==='hidden'){f.document.hidden=true;await p._onVisibility();}else if(kind==='volume'){p.setVolume(0);await flush();}else await p.setVoiceActive(true);
  assert.equal(f.timers.size,0);const resumes=f.calls.filter(x=>x==='context.resume').length;advance(f,p,100);await p._onVisibility();assert.equal(f.calls.filter(x=>x==='context.resume').length,resumes);
  if(kind==='hidden'){f.document.hidden=false;await p._onVisibility();}else if(kind==='volume'){p.setVolume(31);await flush();}else await p.setVoiceActive(false);
  await flush();assert.equal(p.currentId,'battle-storm');await recording(f);assert.equal(p.volume,31);assert.equal([...p._sessions].filter(s=>s.active).length,1);await p.dispose();
 }
});
await test('invalid programme shapes and future ordinations cannot displace a verified programme',async()=>{
 const f=make(),p=new f.Music();await p.setCloisteredMusic(state(),iso(start));await p.play();await recording(f);const session=p._session;
 for(const invalid of [{...state(),active:'true'},{...state(),title:'任意の音楽'},{...state(),trackId:'operation-broadcast'},{...state(),holder:null},{...state(),holder:{id:'x',name:''}},{...state(),startedAt:'invalid'},{...state(),startedAt:iso(start+100000)},{...state(),expiresAt:iso(start)},{...off(),holder:{id:'x',name:'x'}}])assert.equal(await p.setCloisteredMusic(invalid,iso(start+5000)),false);
 assert.equal(await p.setCloisteredMusic(state(),'invalid'),false);assert.equal(p._session,session);await p.dispose();
});
await test('a changed lawful title holder replaces the old session at the new synchronized position',async()=>{
 const f=make(),p=new f.Music();await p.setCloisteredMusic(state(),iso(start));await p.play();await recording(f);const old=p._session;
 advance(f,p,40);await p.setCloisteredMusic(state(start+40000,{holder:{id:'successor',name:'新法皇'},startedAt:iso(start+30000)}),iso(start+40000));await recording(f);
 assert.notEqual(p._session,old);assert.equal(old.active,false);assert(Math.abs(p._session.recording.source.offset-10)<.001);assert.equal([...p._sessions].filter(s=>s.active).length,1);await p.dispose();
});
await test('a recording finishing its download after expiry cannot become audible',async()=>{
 const f=make(),p=new f.Music();p.setAuto(false);await p.setCloisteredMusic(state(),iso(start));await p.play('winter-silence');const old=p._session;
 advance(f,p,100);await recording(f,0);assert.equal(p.currentId,'winter-silence');assert.equal(old.active,false);assert.equal(old.recording,null);assert.equal(f.files.length,2);await recording(f);await p.dispose();
});
await test('a cloistered programme received during pending autoplay wins before old audio loads',async()=>{
 let resolve;const f=make(0,{mediaPlayImpl:()=>new Promise(done=>{resolve=done;})}),p=new f.Music({scene:'title'});
 const opening=p.attemptPlayback('shitaku');await flush();assert(resolve);await p.setCloisteredMusic(state(),iso(start));f.mediaElements[0].playImpl=null;resolve();await flush();assert.equal(await opening,'playing');
 assert.equal(p.currentId,'cloistered-emperor');assert.equal(f.files.length,1);assert(f.files[0].url.includes('cloistered-emperor'));await recording(f);await p.dispose();
});
await test('autoplay denial keeps the shared song available for a normal gesture retry',async()=>{
 let allow=false;const blocked=Object.assign(Error('gesture required'),{name:'NotAllowedError'}),f=make(0,{mediaPlayImpl:()=>allow?Promise.resolve():Promise.reject(blocked)}),p=new f.Music();
 await p.setCloisteredMusic(state(),iso(start));assert.equal(await p.attemptPlayback(),'waiting');assert.equal(p.playing,false);allow=true;
 assert.equal(await p.attemptPlayback(),'playing');await recording(f);assert.equal(p.currentId,'cloistered-emperor');await p.dispose();assert.equal(f.timers.size,0);
});
console.log(`${passed} cloistered-emperor music checks passed.`);
