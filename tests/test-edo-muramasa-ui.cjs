'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
const names=['edoMuramasaKey','pendingEdoMuramasa','requestField','openEdoMuramasa','refreshEdoMuramasa','reviewEdoMuramasa','loadMuramasaTargets','submitEdoMuramasa'];
function declaration(name){
  const start=source.search(new RegExp('^  (?:async )?function '+name+'\\(','m'));
  assert(start>=0,name);
  return source.slice(start,source.indexOf('\n  }',start)+4);
}

async function run(){
  const {host,$}=setup(),storage=new Map(),calls=[],targets=[{id:'target',name:'近衛'},{id:'other',name:'伊達'}];
  const state={hero:{hp:101},walking:{campaignId:'campaign'}};
  let currentUser={id:'actor',isAdmin:true},revision=7,committed=null,lost=true,generation=0;
  const sync={
    getStatus:()=>({linked:true,writable:true,revision}),getDevice:()=>({id:'device'}),
    flushConfirmed:async()=>{calls.push('flush');return{ok:true};},
    acceptSnapshot:async result=>{calls.push('adopt');revision=result.revision;state.hero.hp=result.save.state.hero.hp;return{ok:true};}
  };
  const social={getUser:()=>currentUser,expansionRequest:async(route,options)=>{
    if(options.method==='GET')return{targets:route.includes('q=')?[targets[1]]:targets,nextCursor:null};
    calls.push({...options.data});
    if(!committed)committed={ok:true,user:currentUser,revision:8,save:{state:{walking:state.walking,hero:{hp:50}}},muramasa:{requestId:options.data.requestId,targetPlayerId:'target',hpBefore:101,hpAfter:50,troopsBefore:43,troopsAfter:33,removedTroops:10}};
    assert.equal(options.data.requestId,committed.muramasa.requestId);assert.equal(options.data.targetPlayerId,'target');
    if(lost){lost=false;throw Error('通信が切れました');}return committed;
  }};
  const c={window:{SengokuSocial:social,SengokuCloudSync:sync,SengokuHero:{health:hero=>({current:hero.hp,max:101})}},
    $,esc:String,num:String,URLSearchParams,crypto:{randomUUID:()=>String(++generation)},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    state:()=>state,game:{isEdoDomestic:()=>true},currentView:'town',syncAccess:{linked:true},roleEpoch:0,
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
  c.reviewEdoMuramasa();assert.match($('#muramasa-summary').textContent,/近衛.*101.*50/);
  state.hero.hp=77;await c.submitEdoMuramasa();assert.deepEqual(calls,[],'A changed cost requires fresh confirmation');
  state.hero.hp=101;await c.submitEdoMuramasa();assert.equal(storage.size,1);assert.equal(calls[0],'flush');
  const first=calls[1];assert.equal(first.deviceId,'device');assert.equal(first.expectedRevision,7);
  assert.deepEqual(Object.keys(first).sort(),['deviceId','expectedRevision','requestId','targetPlayerId']);
  c.closeModal();c.openEdoMuramasa();dialog=c.activeModalContext;assert.equal(dialog.target.id,'target');assert.equal($('#muramasa-review').textContent,'前回の結果を確認');
  assert($('#muramasa-target').disabled);await c.submitEdoMuramasa();
  assert.deepEqual(calls[2],first,'Original receipt and reviewed revision survive a lost reply and reopening');
  assert.equal(calls[3],'adopt');assert.equal(storage.size,0);assert.equal(state.hero.hp,50);
  assert.match($('#muramasa-status').textContent,/近衛.*43.*33.*10人減少.*101.*50/);
  currentUser={id:'other-user',isAdmin:true};c.refreshEdoMuramasa();assert.equal(c.activeModal,'');
  console.log('PASS Edo-only access, selected player stability, confirmation, HP/revision checks, one charge after an uncertain retry and receipt reconciliation');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
