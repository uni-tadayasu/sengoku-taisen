import assert from 'node:assert/strict';
import {fixture} from './helpers/music-fixture.mjs';
const start=Date.parse('2026-11-29T05:00:00.000Z');
const iso=n=>new Date(n).toISOString();
const state=(now=start,extra={})=>({active:true,trackId:'cloistered-emperor',title:'法皇院政',holder:{id:'cloistered',name:'法皇'},startedAt:iso(start),expiresAt:iso(now+90000),...extra});
const off=()=>({active:false,trackId:'cloistered-emperor',title:'法皇院政',holder:null,startedAt:null,expiresAt:null});
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const make=(seconds=0,extra={})=>fixture({streaming:true,recordings:true,media:true,decodeDuration:360,now:start+seconds*1000,...extra});
async function begin(f,p,now=start){await p.setCloisteredMusic(state(now),iso(now));await p.attemptPlayback();const record=p._session.recording;assert.equal(record.streaming,true);record.element.metadata();await flush();return record;}
async function tick(f,when){const entry=[...f.timers].find(([,t])=>t.ms>1000);assert(entry);f.setNow(when);f.timers.delete(entry[0]);await entry[1].fn();await flush();}
let passed=0;async function test(name,run){await run();passed++;console.log('PASS '+name);}

await test('native playback uses one incremental media source and no fetch or decoded AudioBuffer',async()=>{
 const f=make(37),p=new f.Music({volume:23}),record=await begin(f,p,start+37000);
 assert.equal(f.files.length,0);assert.equal(record.source.kind,'media-element-source');assert.equal(record.source.buffer,undefined);assert.equal(record.element.preload,'none');assert.equal(record.element.loop,true);assert.equal(record.element.currentTime,37);assert.equal(record.element.playbackRate,1);assert.equal(record.element.defaultPlaybackRate,1);assert.equal(p.audible,true);assert.equal(p.volume,23);
 assert.equal(f.mediaElements.length,2,'one native source plus the existing single MediaStream output sink');assert(record.source.connections.includes(record.gain));assert(record.gain.connections.includes(p._master));
 await p.dispose();assert.equal(record.element.src,'');assert.equal(record.element.paused,true);assert.equal(record.element.loadCount,1);assert.equal(record.source.connections.length,0);assert.equal(record.gain.connections.length,0);assert.equal(f.timers.size,0);
});
await test('heartbeat renewals keep the native element, play call count and exact playhead',async()=>{
 const f=make(),p=new f.Music(),record=await begin(f,p),count=record.element.playCount;
 for(const seconds of [5,10,50,90]){f.setNow(start+seconds*1000);p._context.advance(seconds);record.element.currentTime=seconds;await p.setCloisteredMusic(state(start+seconds*1000),iso(start+seconds*1000));assert.equal(p._session.recording,record);assert.equal(record.element.playCount,count);assert.equal(record.element.currentTime,seconds);}
 assert.equal(f.files.length,0);assert.equal(f.mediaElements.length,2);await p.dispose();
});
await test('initial buffering is reported as loading and metadata seeks to the current server position',async()=>{
 const f=make(10),p=new f.Music();await p.setCloisteredMusic(state(start+10000),iso(start+10000));assert.equal(await p.attemptPlayback(),'playing');const record=p._session.recording;
 assert.equal(p.playing,true);assert.equal(p.audible,false);f.setNow(start+14000);record.element.metadata();assert.equal(record.element.currentTime,14);assert.equal(p.audible,true);assert.equal(f.files.length,0);await p.dispose();
});
await test('streaming hidden, muted and call states pause native decoding and resume at the shared position',async()=>{
 for(const kind of ['hidden','volume','voice']){
  const f=make(),p=new f.Music({volume:31}),record=await begin(f,p);
  if(kind==='hidden'){f.document.hidden=true;await p._onVisibility();}else if(kind==='volume'){p.setVolume(0);await flush();}else await p.setVoiceActive(true);
  assert.equal(record.element.paused,true);assert.equal(p.audible,false);const count=record.element.playCount;f.setNow(start+17000);await p._onVisibility();assert.equal(record.element.playCount,count);
  if(kind==='hidden'){f.document.hidden=false;await p._onVisibility();}else if(kind==='volume'){p.setVolume(31);await flush();}else await p.setVoiceActive(false);
  await flush();assert.equal(record.element.currentTime,17);assert.equal(record.element.paused,false);assert.equal(p.audible,true);assert.equal(p._session.recording,record);assert.equal(f.files.length,0);await p.dispose();
 }
});
await test('expired native playback retires once and releases src after restoring the personal track',async()=>{
 const f=make(),p=new f.Music();p.setAuto(false);await p.setCloisteredMusic(state(),iso(start));await p.play('battle-storm');const record=p._session.recording;record.element.metadata();
 await tick(f,start+90025);assert.equal(p.currentId,'battle-storm');assert.equal(record.session.active,false);assert.equal(f.files.length,1,'only the restored ordinary track uses the existing decoder');
 const timer=[...f.timers].find(([,t])=>Math.abs(t.ms-275)<.01);assert(timer);f.timers.delete(timer[0]);timer[1].fn();assert.equal(record.element.src,'');assert.equal(record.element.paused,true);assert.equal(record.source.connections.length,0);await p.dispose();
});
await test('native autoplay denial releases its source and a user gesture can retry',async()=>{
 let allowed=false;const blocked=Object.assign(Error('tap required'),{name:'NotAllowedError'}),f=make(0,{streamPlayImpl:()=>allowed?Promise.resolve():Promise.reject(blocked)}),p=new f.Music();
 await p.setCloisteredMusic(state(),iso(start));assert.equal(await p.attemptPlayback(),'waiting');await flush();assert.equal(p.playing,false);assert.equal(p._streamPreparations.size,0);assert.equal(f.mediaElements[1].src,'');
 allowed=true;assert.equal(await p.attemptPlayback(),'playing');p._session.recording.element.metadata();assert.equal(p.audible,true);assert.equal(f.files.length,0);await p.dispose();
});
await test('a stop wins over delayed native startup and disposes its pending source',async()=>{
 let resolve;const f=make(0,{resumeImpl:()=>new Promise(done=>{resolve=done;})}),p=new f.Music();await p.setCloisteredMusic(state(),iso(start));const attempt=p.attemptPlayback();await flush();assert(resolve);const source=f.mediaElements.find(e=>e.src);
 p.pause();assert.equal(source.src,'');assert.equal(source.paused,true);resolve();await flush();await attempt;assert.equal(p.playing,false);assert.equal(p._streamPreparations.size,0);assert.equal(f.files.length,0);await p.dispose();
});
await test('a programme ending while native startup waits never becomes audible afterward',async()=>{
 let resolve;const f=make(0,{resumeImpl:()=>new Promise(done=>{resolve=done;})}),p=new f.Music();p.setAuto(false);await p.setCloisteredMusic(state(),iso(start));const attempt=p.attemptPlayback('battle-siege');await flush();const source=f.mediaElements.find(e=>e.src);
 f.setNow(start+1000);await p.setCloisteredMusic(off(),iso(start+1000));p._context.resumeImpl=null;resolve();await flush();await attempt;assert.equal(p.currentId,'battle-siege');assert.equal(source.src,'');assert.equal(source.paused,true);await p.dispose();
});
await test('native media errors provide one retryable failure and leave no streaming resources',async()=>{
 const f=make(),errors=[],p=new f.Music({onPlaybackError:e=>errors.push(e)}),record=await begin(f,p);await record.element.emit('error');assert.equal(p.playing,false);assert.equal(errors.length,1);
 await p.dispose();assert.equal(record.element.src,'');assert.equal(record.source.connections.length,0);assert.equal(p._streamPreparations.size,0);assert.equal(f.timers.size,0);
});
await test('late first playing and stalled media catch up to the shared phase without restarting',async()=>{
 let resolve;const f=make(10,{streamPlayImpl:()=>new Promise(done=>{resolve=done;})}),p=new f.Music(),record=await begin(f,p,start+10000);
 assert.equal(record.element.currentTime,10);assert.equal(p.audible,false);f.setNow(start+25000);resolve();await flush();assert.equal(record.element.currentTime,25);assert.equal(p.audible,true);
 f.setNow(start+40000);await record.element.emit('waiting');assert.equal(p.audible,false);f.setNow(start+45000);await record.element.emit('playing');assert.equal(record.element.currentTime,45);assert.equal(p.audible,true);assert.equal(p._session.recording,record);assert.equal(f.files.length,0);await p.dispose();
});
await test('dispose immediately releases a source whose native/context startup has not settled',async()=>{
 let resolve;const f=make(0,{resumeImpl:()=>new Promise(done=>{resolve=done;})}),p=new f.Music();await p.setCloisteredMusic(state(),iso(start));const pending=p.attemptPlayback();await flush();const source=f.mediaElements.find(e=>e.src);
 assert.equal(p._streamPreparations.size,1);await p.dispose();assert.equal(source.src,'');assert.equal(source.paused,true);assert.equal(p._streamPreparations.size,0);assert(f.nodes.every(node=>!node.connections.length));resolve();await pending;assert.equal(p.playing,false);
});
await test('an old native AbortError cannot cancel a successful foreground resume',async()=>{
 let reject;const f=make(0,{streamPlayImpl:()=>new Promise((_,fail)=>{reject=fail;})}),errors=[],p=new f.Music({onPlaybackError:e=>errors.push(e)}),record=await begin(f,p);
 f.document.hidden=true;await p._onVisibility();record.element.streamPlayImpl=()=>Promise.resolve();f.setNow(start+15000);f.document.hidden=false;await p._onVisibility();await flush();assert.equal(p.audible,true);
 reject(Object.assign(Error('old pause'),{name:'AbortError'}));await flush();assert.equal(errors.length,0);assert.equal(p.audible,true);assert.equal(record.element.currentTime,15);await p.dispose();
});
console.log(`${passed} native cloistered music streaming checks passed.`);
