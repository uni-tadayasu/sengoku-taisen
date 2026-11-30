import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';

// A request can authenticate before a BAN + permanent deletion finishes and
// resume after both the account and its moderation epochs have disappeared.
// Exercise those real Worker boundaries with a local pristine account.
const post=(player,body)=>({method:'POST',token:player.token,body,expected:401});
let cases=0,calls=0;
function removeAccount(h,player){
 const id=player.user.id;
 h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?)').run(id,id,h.now,h.now);
 h.sql.prepare('DELETE FROM player_bans WHERE user_id=?').run(id);
 h.sql.prepare('DELETE FROM users WHERE id=?').run(id);
 assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM users WHERE id=?').get(id).n,0);
}
for(const scenario of [
 {name:'cloud-save lease',path:'/sync/lease',body:{deviceId:'deleted-account-fixture'},table:'player_saves',batch:true,match:'INSERT INTO player_saves'},
 {name:'device pairing code',path:'/devices/pair-code',body:{},table:'pairing_codes',batch:true,match:'INSERT INTO pairing_codes'},
 {name:'online presence',path:'/presence',body:{deviceId:'deleted-account-fixture',deviceName:'削除競合の端末',online:true},table:'player_presence',batch:false,match:'INSERT INTO player_presence'}
]){
 const h=harness();
 try{
  const player=await h.session('削除と通信が競合する領主');let raced=false;
  const mutate=()=>{raced=true;h.beforeBatch=h.beforeStatement=null;removeAccount(h,player);};
  if(scenario.batch)h.beforeBatch=items=>{if(items.some(item=>item.sql.startsWith(scenario.match)))mutate();};
  else h.beforeStatement=sql=>{if(sql.startsWith(scenario.match))mutate();};
  const result=await h.api(scenario.path,post(player,scenario.body));
  assert(raced,'The authenticated request must reach its final write boundary');
  assert.equal(result.data.error.code,'INVALID_TOKEN');
  assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM '+scenario.table+' WHERE user_id=?').get(player.user.id).n,0,'A stale request cannot recreate private state after deletion');
  assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM player_bans').get().n,0);
  assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal((await h.api('/me',{token:player.token,expected:401})).data.error.code,'INVALID_TOKEN');
  cases++;console.log('PASS deleted account rejects stale '+scenario.name+' without restoring data or a database error');
 }finally{calls+=h.calls;h.close();}
}

{
 const h=harness();
 try{
  const player=await h.session('読取中に削除される領主');let checks=0,raced=false;
  h.beforeStatement=sql=>{
   if(sql.startsWith('SELECT b.active,b.revision,COALESCE(e.revision,0) AS expulsion_epoch')&&++checks===2){
    h.beforeStatement=null;raced=true;removeAccount(h,player);
   }
  };
  const result=await h.api('/me',{token:player.token,expected:401});
  assert(raced,'Delete after authentication but before the final access check');
  assert.equal(result.data.error.code,'INVALID_TOKEN');
  assert(!result.data.user,'A removed account cannot receive an already-read private profile');
  cases++;console.log('PASS final response access check rejects a missing account with zero former moderation epochs');
 }finally{calls+=h.calls;h.close();}
}
console.log(JSON.stringify({ok:true,cases,localHttpRequests:calls,productionRequests:0}));
