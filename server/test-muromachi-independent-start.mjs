import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';

const post=(p,body,expected=200)=>({method:'POST',token:p.token,body,expected});
const row=(h,p)=>h.sql.prepare('SELECT * FROM player_saves WHERE user_id=?').get(p.user.id);
const role=(h,p)=>h.api('/admin/secondary-operator',{token:p.token}).then(r=>r.data);
async function setup(h){
 const admin=await h.session('室町殿の独立開始を管理する運営');
 await h.api('/admin/claim',post(admin,{key:h.env.SENGOKU_ADMIN_KEY}));
 const candidate=await h.session('城未選択のサブサブ運営候補');
 const revision=(await role(h,admin)).revision;
 return{admin,candidate,body:{action:'appoint',targetPlayerId:candidate.user.id,expectedRevision:revision,requestId:crypto.randomUUID()}};
}
const network=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('Independent Muromachi tests must not contact production');};
try{
 for(const leased of [false,true]){
  const h=harness();try{
   const {admin,candidate,body}=await setup(h);
   if(leased)await h.api('/sync/lease',post(candidate,{deviceId:'unstarted-device'}));
   assert.equal(row(h,candidate)?.save_json??null,null);
   h.now+=3600000;
   const beforeSeats=h.sql.prepare('SELECT * FROM castle_seats WHERE lord_user_id IS NOT NULL ORDER BY castle_id').all();
   await h.api('/admin/secondary-operator',post(candidate,body,403));
   const accepted=(await h.api('/admin/secondary-operator',post(admin,body))).data;
   assert.equal(accepted.secondaryOperator.id,candidate.user.id);
   assert.equal(accepted.secondaryOperator.baseId,'muromachi_dono');
   const committed=row(h,candidate),save=JSON.parse(committed.save_json),s=save.state;
   assert.equal(s.home,'muromachi_dono');assert.equal(s.cycle.home,'muromachi_dono');
   assert.deepEqual(Object.entries(s.castles).filter(([,c])=>c.owner===s.clan).map(([id])=>id),['muromachi_dono']);
   assert.deepEqual(s.resources,{gold:3200,rice:5400,wood:1800,stone:1200},'A fresh appointment cannot claim production from before its start');
   assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM castle_residents WHERE user_id=?').get(candidate.user.id).n,0);
   assert.deepEqual(h.sql.prepare('SELECT * FROM castle_seats WHERE lord_user_id IS NOT NULL ORDER BY castle_id').all(),beforeSeats,'No ordinary castle is claimed or reserved');
   assert.equal(committed.writer_device_id,null);assert.equal(committed.lease_expires_at,0);
   const replay=(await h.api('/admin/secondary-operator',post(admin,body))).data;
   assert.equal(replay.idempotent,true);assert.deepEqual(row(h,candidate),committed);
   const sync=(await h.api('/sync/lease',post(candidate,{deviceId:'muromachi-direct-device'}))).data;
   assert.equal(sync.user.isSecondaryOperator,true);assert.equal(sync.entitlements.muromachiDono,true);
   assert.equal(sync.save.state.home,'muromachi_dono');assert.equal(sync.save.state.worldClock.elapsedMs,sync.clock.elapsedMs);
   const field=(await h.api('/field/me',{token:candidate.token})).data;
   assert.equal(field.self.homeCastleId,'muromachi_dono');assert.equal(field.self.capturable,false);
   await h.api('/castles/residency/start',post(candidate,{deviceId:'muromachi-direct-device',revision:sync.revision,requestId:crypto.randomUUID(),castleId:'kiyosu',mode:'lord',clan:'織田家',difficulty:'normal'},403));
   const dismissed=(await h.api('/admin/secondary-operator',post(admin,{...body,action:'dismiss',requestId:crypto.randomUUID(),expectedRevision:accepted.revision}))).data;
   assert.equal(dismissed.secondaryOperator,null);
   const returned=JSON.parse(row(h,candidate).save_json).state;
   assert.notEqual(returned.home,'muromachi_dono');assert.deepEqual(returned.resources,s.resources);
   console.log('PASS direct independent Muromachi appointment, sync, replay and dismissal ('+(leased?'empty leased save':'no save row')+')');
  }finally{h.close();}
 }
 for(const race of ['start','ban','rollback']){
  const h=harness();try{
   const {admin,candidate,body}=await setup(h);let raced=false,competing=null;
   h.beforeBatch=items=>{
    if(raced||!items.some(s=>s.sql.startsWith('INSERT INTO secondary_role_requests')))return;
    raced=true;
    if(race==='start'){
     competing=JSON.stringify(h.fresh('inuyama'));
     h.sql.prepare('INSERT INTO player_saves(user_id,save_json,revision) VALUES(?,?,1)').run(candidate.user.id,competing);
    }else if(race==='ban'){
     h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?)').run(candidate.user.id,admin.user.id,h.now,h.now);
    }else items.push(h.db.prepare('UPDATE nonexistent_muromachi_start_table SET n=1'));
   };
   await h.api('/admin/secondary-operator',post(admin,body,race==='rollback'?500:409));
   assert(raced);assert.equal((await role(h,admin)).secondaryOperator,null);
   assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM secondary_role_requests').get().n,0);
   assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM secondary_campaign_backups').get().n,0);
   assert.equal(row(h,candidate)?.save_json??null,competing);
   assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM castle_residents WHERE user_id=?').get(candidate.user.id).n,0);
   console.log('PASS independent appointment preserves authority and campaign during '+race);
  }finally{h.close();}
 }
}finally{globalThis.fetch=network;}
