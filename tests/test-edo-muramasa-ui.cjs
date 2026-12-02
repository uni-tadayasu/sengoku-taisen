'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const Hero=require('../hero-model.js');
const {SengokuEngine}=require('../engine.js');
const {load,client}=require('./test-sync-snapshot-reuse.cjs');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
const names=['edoMuramasaKey','pendingEdoMuramasa','requestField','openEdoMuramasa','refreshEdoMuramasa','reviewEdoMuramasa','loadMuramasaTargets','submitEdoMuramasa'];
function declaration(name){
  const start=source.search(new RegExp('^  (?:async )?function '+name+'\\(','m'));
  assert(start>=0,name);
  return source.slice(start,source.indexOf('\n  }',start)+4);
}

async function run(){
  const {host,$}=setup(),storage=new Map(),calls=[],targets=[{id:'target',name:'近衛'},{id:'other',name:'伊達'}];
  const game=new SengokuEngine({seed:123,officers:[],isAdmin:true}),state=game.state;
  assert(game.createHero({name:'葵'}).ok);
  const initialHp=game.getHeroStatus().health.current;
  let currentUser={id:'actor',isAdmin:true},revision=7,committed=null,lost=true,generation=0;
  const committedRequests=new Map();
  const sync={
    getStatus:()=>({linked:true,writable:true,revision}),getDevice:()=>({id:'device'}),
    flushConfirmed:async()=>{calls.push('flush');return{ok:true};},
    acceptSnapshot:async result=>{calls.push('adopt');revision=result.revision;state.hero=structuredClone(result.save.state.hero);return{ok:true};}
  };
  const social={getUser:()=>currentUser,expansionRequest:async(route,options)=>{
    if(options.method==='GET')return{targets:route.includes('q=')?[targets[1]]:targets,nextCursor:null};
    calls.push({...options.data});
    committed=committedRequests.get(options.data.requestId);
    if(!committed){
      const hero=structuredClone(state.hero),cost=Hero.spendMuramasaHealth(hero,'tokugawa');
      assert(cost.ok);
      committed={ok:true,user:currentUser,revision:revision+1,save:{state:{walking:state.walking,hero}},muramasa:{requestId:options.data.requestId,targetPlayerId:'target',hpBefore:cost.previousHp,hpAfter:cost.hp,troopsBefore:43,troopsAfter:33,removedTroops:10}};
      committedRequests.set(options.data.requestId,committed);
    }
    assert.equal(options.data.requestId,committed.muramasa.requestId);assert.equal(options.data.targetPlayerId,'target');
    if(lost){lost=false;throw Error('通信が切れました');}return committed;
  }};
  const c={window:{SengokuSocial:social,SengokuCloudSync:sync,SengokuHero:Hero},
    $,esc:String,num:String,URLSearchParams,crypto:{randomUUID:()=>String(++generation)},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    state:()=>state,game,currentView:'town',syncAccess:{linked:true},roleEpoch:0,
    edoMuramasaBusy:false,activeModal:'',activeModalContext:null,fieldActionPending:false,saveEnabled:true,
    save:()=>true,requireWritable:()=>true,canMutate:()=>true,processWorldClock(){},refreshLiveControls(){},queueWorldProgress(){},
    modal(title,subtitle,body,footer,kind,context){host.innerHTML=body;c.activeModal=kind;c.activeModalContext=context;},
    closeModal(){c.activeModal='';c.activeModalContext=null;}
  };
  vm.createContext(c);vm.runInContext(names.map(declaration).join('\n'),c);
  currentUser.isAdmin=false;c.openEdoMuramasa();assert.equal(c.activeModal,'');
  currentUser.isAdmin=true;c.openEdoMuramasa();await new Promise(resolve=>setImmediate(resolve));
  let dialog=c.activeModalContext;assert.equal(dialog.targets.length,2);assert($('#muramasa-review').disabled);
  dialog.target=dialog.targets[0];c.refreshEdoMuramasa();assert.equal($('#muramasa-target').value,'target');
  $('#muramasa-query').value='伊達';await c.loadMuramasaTargets(dialog);
  assert.equal($('#muramasa-target').value,'target','A discovery refresh retains the selected player ID');
  await c.submitEdoMuramasa();assert.deepEqual(calls,[],'Opening the picker and selecting a player cannot cast');
  c.reviewEdoMuramasa();assert.match($('#muramasa-summary').textContent,new RegExp('近衛.*'+initialHp+' から '+Math.floor(initialHp/2)));
  while(game.getHeroStatus().level===1)assert(game.trainHero().ok);
  const maxHp=game.getHeroStatus().health.max,remaining=Math.floor(maxHp/2);
  assert(maxHp>initialHp);
  c.refreshEdoMuramasa();
  assert.match($('#muramasa-health').textContent,new RegExp(maxHp+' / '+maxHp+'.*'+(maxHp-remaining)+' 消費'));
  assert($('#muramasa-apply').disabled);
  await c.submitEdoMuramasa();assert.deepEqual(calls,[],'A level-up changes the cost and requires fresh confirmation');
  c.reviewEdoMuramasa();assert.match($('#muramasa-summary').textContent,new RegExp('近衛.*'+maxHp+' から '+remaining));
  await c.submitEdoMuramasa();assert.equal(storage.size,1);assert.equal(calls[0],'flush');
  const first=calls[1];assert.equal(first.deviceId,'device');assert.equal(first.expectedRevision,7);
  assert.deepEqual(Object.keys(first).sort(),['deviceId','expectedRevision','requestId','targetPlayerId']);
  c.closeModal();c.openEdoMuramasa();dialog=c.activeModalContext;assert.equal(dialog.target.id,'target');assert.equal($('#muramasa-review').textContent,'前回の結果を確認');
  assert($('#muramasa-target').disabled);await c.submitEdoMuramasa();
  assert.deepEqual(calls[2],first,'Original receipt and reviewed revision survive a lost reply and reopening');
  assert.equal(calls[3],'adopt');assert.equal(storage.size,0);assert.equal(state.hero.hp,remaining);
  assert.match($('#muramasa-health').textContent,new RegExp(remaining+' / '+maxHp+'　次の発動：'+remaining+' → '+Math.floor(remaining/2)));
  assert.match($('#muramasa-status').textContent,new RegExp('近衛.*43.*33.*10人減少.*'+maxHp+' → '+remaining));
  // A fresh cast must use a fresh receipt and the reduced current HP from the prior result.
  dialog.target=targets[0];c.refreshEdoMuramasa();c.reviewEdoMuramasa();
  assert.match($('#muramasa-summary').textContent,new RegExp(remaining+' から '+Math.floor(remaining/2)));
  await c.submitEdoMuramasa();
  const second=calls.filter(call=>call&&typeof call==='object').at(-1);
  assert.notEqual(second.requestId,first.requestId);
  assert.equal(second.expectedRevision,8);
  assert.equal(committedRequests.size,2);
  const twiceRemaining=Math.floor(remaining/2);
  assert.equal(state.hero.hp,twiceRemaining);
  assert.match($('#muramasa-health').textContent,new RegExp(twiceRemaining+' / '+maxHp+'　次の発動：'+twiceRemaining+' → '+Math.floor(twiceRemaining/2)));
  assert.match($('#muramasa-status').textContent,new RegExp(remaining+' → '+twiceRemaining));
  c.closeModal();c.openEdoMuramasa();await new Promise(resolve=>setImmediate(resolve));
  assert.match($('#muramasa-health').textContent,new RegExp(twiceRemaining+' / '+maxHp+'　次の発動：'));
  currentUser={id:'other-user',isAdmin:true};c.refreshEdoMuramasa();assert.equal(c.activeModal,'');
  console.log('PASS Edo-only access, selected player stability, confirmation, HP/revision checks, one charge after an uncertain retry, repeated current-HP halving and receipt reconciliation');

  const api=load(fs.readFileSync(require.resolve('../cloud-sync.js'),'utf8')),device=await client(api);
  try{
    const revision=device.sync.getStatus().revision+1,paidSave=device.current();
    paidSave.state.hero=structuredClone(state.hero);
    const response={...committed,user:{id:'test',isAdmin:true},save:paidSave,revision,
      writerDeviceId:device.sync.getDevice().id,writable:true,
      serverTime:new Date(2000000000000).toISOString(),leaseExpiresAt:new Date(2000000030000).toISOString()};
    assert((await device.sync.acceptSnapshot(response,{reason:'edo-muramasa'})).ok);
    assert.equal(device.current().state.hero.hp,twiceRemaining);
    assert((await device.sync.flushConfirmed()).ok);
    const level=game.getHeroStatus().level;
    while(game.getHeroStatus().level===level)assert(game.trainHero().ok);
    device.mutate(saved=>{saved.hero=structuredClone(state.hero);});device.persist();device.sync.notifySave();
    const replay=await device.sync.acceptSnapshot(response,{reason:'edo-muramasa'});
    assert(replay.superseded);assert.deepEqual(device.current().state.hero,state.hero,'Replaying a receipt preserves subsequent training and HP');
  }finally{device.sync.stop();}
  console.log('PASS the cloud snapshot applies paid HP and replay preserves later level growth');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
