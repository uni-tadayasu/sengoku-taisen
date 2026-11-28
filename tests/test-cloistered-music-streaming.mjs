import assert from 'node:assert/strict';
import {fixture} from './helpers/music-fixture.mjs';
const start=Date.parse('2026-11-29T05:00:00.000Z'),id='cloistered-emperor';
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const state={active:true,trackId:id,title:'法皇院政',holder:{id:'old-holder',name:'法皇'},startedAt:new Date(start).toISOString(),expiresAt:new Date(start+90000).toISOString()};
const make=extra=>fixture({streaming:true,recordings:true,media:true,now:start,...extra});
function oldStream(f,p){
 p._ensureContext();const ctx=p._context,element=f.document.createElement('audio'),source=ctx.createMediaElementSource(element),gain=ctx.createGain();
 element.src='assets/music/cloistered-emperor.mp3';element.paused=false;source.connect(gain);gain.connect(p._master);
 return {streaming:true,element,source,gain,session:null,disposed:false,retireTimer:null,playEpoch:1,playPending:false};
}
function oldSession(f,p,{streaming=true,playing=true}={}){
 p._ensureContext();const ctx=p._context;let record;
 if(streaming)record=oldStream(f,p);else{const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer={duration:360};source.connect(gain);gain.connect(p._master);source.start(0);record={source,gain};}
 const request=new AbortController(),session={id,bus:ctx.createGain(),roomBus:ctx.createGain(),score:{duration:360,events:[]},voices:new Set(),recording:record,recordingRequest:request,recordingTried:true,active:true,start:0,position:0,eventIndex:0,cycle:0};
 record.session=session;p._session=session;p._sessions.add(session);p._currentId=id;p._playing=playing;p._cloistered=state;p._cloisteredClock={serverMs:start,receivedAt:start};p.setAuto(false);p._manualId='battle-storm';
 return {record,session,request};
}
let passed=0;async function test(name,run){await run();passed++;console.log('PASS '+name);}
await test('old packets create no dedicated native media source or download',async()=>{
 const f=make(),p=new f.Music();await p.setCloisteredMusic(state,new Date(start).toISOString());await p.attemptPlayback();
 assert.equal(p._createCloisteredStream(id),null);assert(!f.mediaElements.some(e=>e.src));assert(!f.nodes.some(n=>n.kind==='media-element-source'));assert(!f.files.some(file=>file.url.includes(id)));await p.dispose();
});
await test('an already playing legacy native recording stops immediately and returns to normal music',async()=>{
 const f=make(),p=new f.Music({volume:23}),{record,session,request}=oldSession(f,p);
 assert.equal(await p.setCloisteredMusic(state,new Date(start).toISOString()),true);await flush();
 assert.equal(record.element.paused,true);assert.equal(record.element.src,'');assert.equal(record.source.connections.length,0);assert.equal(record.gain.connections.length,0);assert.equal(session.active,false);assert(request.signal.aborted);
 assert.equal(p.currentId,'battle-storm');assert.equal(p.volume,23);assert.equal(p.auto,false);assert.equal(p.broadcast,null);assert(!f.files.some(file=>file.url.includes(id)));await p.dispose();
});
await test('a cached decoded legacy source is disconnected and its buffer released',async()=>{
 const f=make(),p=new f.Music(),{record,session,request}=oldSession(f,p,{streaming:false});await p.setCloisteredMusic();
 assert.equal(record.source.buffer,null);assert.equal(record.source.connections.length,0);assert.equal(record.gain.connections.length,0);assert.equal(session.active,false);assert(request.signal.aborted);assert.equal(p.currentId,'battle-storm');await p.dispose();
});
await test('obsolete pending native sources are cancelled without starting a paused player',async()=>{
 const f=make(),p=new f.Music(),record=oldStream(f,p);record.playPending=true;p._streamPreparations.add(record);const token=p._token;
 await p.setCloisteredMusic(state);assert(p._token>token);assert.equal(record.element.src,'');assert.equal(record.element.paused,true);assert.equal(p._streamPreparations.size,0);assert.equal(p.playing,false);assert.equal(f.files.length,0);await p.dispose();
});
await test('stopping obsolete audio respects pause, mute, background and voice states',async()=>{
 for(const kind of ['paused','muted','hidden','voice']){
  const f=make(),p=new f.Music({volume:kind==='muted'?0:31}),{record}=oldSession(f,p,{playing:kind!=='paused'});
  if(kind==='hidden')f.document.hidden=true;if(kind==='voice')p._voiceActive=true;
  await p.setCloisteredMusic(state);assert.equal(record.element.src,'');assert.equal(record.element.paused,true);assert.equal(f.files.length,0);
  if(kind==='paused'){assert.equal(p.playing,false);assert.equal(p.currentId,'battle-storm');}
  else{if(kind==='hidden')f.document.hidden=false;if(kind==='voice')p._voiceActive=false;if(kind==='muted')p._volume=31;await p._onVisibility();assert.equal(p.currentId,'battle-storm');}
  assert(!f.files.some(file=>file.url.includes(id)));await p.dispose();
 }
});
console.log(`${passed} retired recording cleanup checks passed.`);
