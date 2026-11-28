import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fixture} from './helpers/music-fixture.mjs';
const start=Date.parse('2026-11-29T03:00:00.000Z'),iso=value=>new Date(value).toISOString();
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const state=()=>({active:true,trackId:'cloistered-emperor',title:'法皇院政',holder:{id:'old-holder',name:'旧法皇'},startedAt:iso(start),expiresAt:iso(start+90000)});
const operator=(revision=1,enabled=true)=>({enabled,mode:'loop',revision,startedAt:enabled?iso(start):null,updatedAt:iso(start)});
const make=extra=>fixture({recordings:true,media:true,decodeDuration:120,now:start,...extra});
async function recording(f){const file=f.files.at(-1);assert(file);file.resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)});await flush();}
let passed=0;async function test(name,run){await run();passed++;console.log('PASS '+name);}

await test('retired music has no asset, public track or selectable entry',async()=>{
 const f=make(),p=new f.Music();assert.equal(fs.existsSync(new URL('../assets/music/cloistered-emperor.mp3',import.meta.url)),false);
 assert.equal(f.context.SENGOKU_CLOISTERED_TRACK,undefined);assert.equal(f.Tracks.length,20);assert.equal(f.context.SENGOKU_BROADCAST_PLAYLIST.length,21);
 assert(!f.Tracks.some(t=>t.id==='cloistered-emperor'));assert(!f.context.SENGOKU_BROADCAST_PLAYLIST.some(t=>t.id==='cloistered-emperor'));
 await assert.rejects(p.play('cloistered-emperor'),/Unknown music track/);assert.equal(f.files.length,0);assert.equal(f.contexts.length,0);await p.dispose();
});
await test('old active, malformed and repeated presence packets cannot start a player',async()=>{
 const f=make(),p=new f.Music({volume:0});
 for(const value of [state(),{...state(),expiresAt:iso(start+86400000)},null,{},'old-cache'])assert.equal(await p.setCloisteredMusic(value,iso(start)),false);
 assert.equal(p.playing,false);assert.equal(p.broadcast,null);assert.equal(f.contexts.length,0);assert.equal(f.files.length,0);assert.equal(f.timers.size,0);await p.dispose();
});
await test('old presence cannot interrupt a selected normal recording or change volume',async()=>{
 const f=make(),p=new f.Music({volume:23});p.setAuto(false);await p.play('battle-storm');await recording(f);
 const session=p._session,source=session.recording.source,count=f.files.length;
 for(let i=0;i<30;i++){f.setNow(start+i*5000);await p.setCloisteredMusic(state(),iso(start+i*5000));}
 assert.equal(p.currentId,'battle-storm');assert.equal(p._session,session);assert.equal(p._session.recording.source,source);assert.equal(p.volume,23);assert.equal(p.auto,false);assert.equal(f.files.length,count);await p.dispose();
});
await test('title and time-of-day automatic music remain selected despite old presence',async()=>{
 for(const scene of ['title','game']){const f=make(),p=new f.Music({scene});await p.setCloisteredMusic(state(),iso(start));await p.attemptPlayback();assert.equal(p.currentId,f.Music.automaticTrackId(scene));assert(!f.files.some(file=>file.url.includes('cloistered-emperor')));await recording(f);await p.dispose();}
});
await test('operator broadcast still plays and returns to the selected ordinary track',async()=>{
 const f=make(),p=new f.Music();p.setAuto(false);await p.play('battle-siege');await recording(f);await p.setBroadcast(operator(),iso(start));await recording(f);
 const session=p._session;await p.setCloisteredMusic(state(),iso(start));assert.equal(p.currentId,'operation-broadcast');assert.equal(p._session,session);assert.equal(p.broadcast.revision,1);
 await p.setBroadcast(operator(2,false),iso(start+1000));await recording(f);assert.equal(p.currentId,'battle-siege');await p.dispose();
});
await test('personal pause survives obsolete presence and resumes normal audio only',async()=>{
 const f=make(),p=new f.Music();p.setAuto(false);await p.play('winter-silence');await recording(f);p.pause();f.runTimer(280);const count=f.files.length;
 await p.setCloisteredMusic(state(),iso(start+5000));assert.equal(p.playing,false);assert.equal(f.files.length,count);
 await p.attemptPlayback();await recording(f);assert.equal(p.currentId,'winter-silence');assert(!f.files.some(file=>file.url.includes('cloistered-emperor')));await p.dispose();
});
console.log(`${passed} retired cloistered music checks passed.`);
