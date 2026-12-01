/* The real app authority/clock paths with the mounted tax UI. All requests,
 * accounts and receipts stay in memory; this test cannot tax a live player. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {fixture:taxFixture,copy,OWNER}=require('./test-muromachi-tax-ui.cjs');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
function productionFunction(name){
  const start=source.indexOf(`  function ${name}(`);assert(start>=0,name);
  const firstEnd=source.indexOf('\n',start);
  if(source.slice(start,firstEnd).endsWith('}'))return source.slice(start,firstEnd);
  const end=source.indexOf('\n  }',start);assert(end>start,name);return source.slice(start,end+4);
}
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
function fixture(access={}){
  const f=taxFixture(),now=1800000000000,timers=new Map(),notices=[];let serial=0,clockSteps=0;
  let shared={ready:true,clock:{id:'shared',elapsedMs:1000,confirmedElapsedMs:1000,running:true,speed:1,calendar:{elapsed:1,cycle:1}}};
  f.doc.hidden=false;
  const game={state:{walking:{campaignId:f.campaign},worldClock:{id:'shared',elapsedMs:1000},command:2},
    getMaintenanceStatus:()=>null,getCourtEstateStatus:()=>null,
    applyWorldClock(clock){clockSteps++;game.state.worldClock={id:clock.id,elapsedMs:clock.elapsedMs};return{ok:true,changed:true};}};
  const scope={game,window:f.window,document:f.doc,Promise,Date:class extends Date{static now(){return now;}},performance:{now:()=>now},
    syncAccess:{linked:true,ready:true,writable:true,rolePending:false,banned:false,reason:'writer',message:'',leaseExpiresAt:new Date(now+60000).toISOString(),...access},
    evaluationOwnerId:OWNER,roleEpoch:1,currentView:'town',startPending:false,saveEnabled:true,saveWarning:'',fieldActionPending:false,walkingActionPending:false,strategyActionPending:false,worldSettlementPending:false,worldCatchingUp:false,worldCatchupTimer:null,maintenanceCatchupPending:false,worldClockStatusKey:'true:true:1:1:null',activeModal:'',lastRealtime:0,saveCounter:0,
    setTimeout(callback){const id=++serial;timers.set(id,callback);return id;},clearTimeout:id=>timers.delete(id),
    $:selector=>f.$(selector),state:()=>game.state,save:()=>true,
    refreshEvaluationUI(){},refreshTouchHeaderStatus(){},syncDomesticResidence(){},refreshBranchDeploymentPanels(){},refreshJobTimers(){},renderHeader(){},refreshActiveModal(){},syncMusic(){},
    toast:message=>notices.push(message),
    render(){scope.refreshLiveControls();},preserveInteraction:(_host,render)=>render(),deferGameplayRefresh:()=>false};
  f.window.SengokuSocial.getExpansionContext=()=>f.context;
  f.window.SengokuSocial.getUser=()=>f.context.user;
  f.window.SengokuWorldClock={snapshot:()=>shared};
  f.window.SengokuBridge.getExpansionAccess=()=>scope.getExpansionAccess();
  f.window.SengokuBridge.prepareExpansionAccess=()=>scope.prepareExpansionAccess();
  f.window.SengokuBridge.getState=()=>game.state;
  f.window.SengokuMuromachiTax=f.api;
  f.cloud.getStatus=()=>({...scope.syncAccess,revision:f.status.revision});
  vm.createContext(scope);
  vm.runInContext(['confirmedWorldClock','clockIsApplied','canMutate','queueWorldProgress','syncMessage','getExpansionAccess','prepareExpansionAccess','refreshLiveControls','setSyncAccess','processWorldClock'].map(productionFunction).join('\n'),scope,{filename:'app-tax-access-fixture.js'});
  return Object.assign(f,{scope,notices,timers,clockSteps:()=>clockSteps,
    advanceClock(elapsedMs){shared={...shared,clock:{...shared.clock,elapsedMs,confirmedElapsedMs:elapsedMs,calendar:{elapsed:elapsedMs/1000,cycle:1}}};},
    setClock(value){shared=value;},
    drain(){const queued=[...timers.entries()];for(const[id,callback]of queued){timers.delete(id);callback();}}});
}
const tests=[],test=(name,run)=>tests.push([name,run]);

test('the current writer recovers a mounted read-only tax room without reopening or losing its chosen rate',async()=>{
  const f=fixture({writable:false,reason:'follower'});await f.api.open();
  const rate=f.edit('#muromachi-tax-rate','35'),resource=f.edit('#muromachi-tax-resource','gold','change');await f.control.refresh();
  const dialog=f.$('dialog'),content=f.$('.muromachi-tax-content');content.scrollTop=210;rate.focus();
  assert(f.$('[data-muromachi-tax="prepare"]').disabled);assert.equal(f.scope.canMutate(),false);
  f.scope.setSyncAccess({writable:true,reason:'writer'});await settle();
  assert.equal(f.$('dialog'),dialog);assert.equal(f.$('#muromachi-tax-rate'),rate);assert.equal(rate.value,'35');assert.equal(f.$('#muromachi-tax-resource'),resource);assert.equal(resource.value,'gold');assert.equal(content.scrollTop,210);assert.equal(f.doc.activeElement,rate);
  assert.equal(f.$('[data-muromachi-tax="prepare"]').disabled,false,'the actual writer notification must enable the existing tax button');assert.equal(f.posts().length,0);
  f.click('[data-muromachi-tax="prepare"]');assert(f.$('.muromachi-tax-confirm'));assert(await f.control.confirm());assert.equal(f.posts().length,1);assert.equal(f.posts()[0].options.data.ratePercent,35);assert.equal(f.posts()[0].options.data.resource,'gold');f.dispose();
});

test('save application locks a reviewed levy, and writer recovery restores the same confirmation',async()=>{
  const f=fixture();await f.api.open();f.control.prepare();const reviewed=copy(f.api.getState().confirmation),dialog=f.$('dialog');
  f.scope.setSyncAccess({writable:false,reason:'applying'});assert(f.$('[data-muromachi-tax="confirm"]').disabled);assert.equal(await f.control.confirm(),false);assert.equal(f.posts().length,0);
  f.scope.setSyncAccess({writable:true,reason:'writer'});await settle();
  assert.equal(f.$('dialog'),dialog);assert.deepEqual(copy(f.api.getState().confirmation),reviewed);assert.equal(f.$('[data-muromachi-tax="confirm"]').disabled,false);
  assert(await f.control.confirm());assert.equal(f.server.commits,1);assert.equal(f.posts()[0].options.data.quoteToken,reviewed.quoteToken);f.dispose();
});

test('world-clock catch-up restores the mounted tax controls through the actual live-control update',async()=>{
  const f=fixture();await f.api.open();const previousSteps=f.clockSteps();f.advanceClock(5000);f.api.refreshAccess();assert.equal(f.scope.canMutate(),false);
  const dialog=f.$('dialog'),rate=f.$('#muromachi-tax-rate');assert(f.$('[data-muromachi-tax="prepare"]').disabled);
  f.scope.processWorldClock();
  assert.equal(f.clockSteps(),previousSteps+1);assert.equal(f.scope.canMutate(),true);assert.equal(f.$('dialog'),dialog);assert.equal(f.$('#muromachi-tax-rate'),rate);
  assert.equal(f.$('[data-muromachi-tax="prepare"]').disabled,false,'clock settlement must propagate to the independently mounted tax room');assert.equal(f.posts().length,0);f.dispose();
});

test('completion of another game command refreshes tax access without a cloud status transition',async()=>{
  for(const field of ['fieldActionPending','walkingActionPending','strategyActionPending','worldSettlementPending']){
    const f=fixture();f.scope[field]=true;await f.api.open();assert(f.$('[data-muromachi-tax="prepare"]').disabled,field);
    f.scope[field]=false;f.scope.refreshLiveControls();
    assert.equal(f.$('[data-muromachi-tax="prepare"]').disabled,false,field+' completion');assert.equal(f.posts().length,0);f.dispose();
  }
});

test('real authority loss stays blocked through clock and live-control refreshes',async()=>{
  for(const access of [{writable:false,reason:'follower'},{writable:false,reason:'applying'},{rolePending:true},{banned:true,writable:false,reason:'banned'},{leaseExpiresAt:new Date(1800000000000).toISOString()}]){
    const f=fixture();await f.api.open();const previousSteps=f.clockSteps();f.scope.setSyncAccess(access);f.advanceClock(5000);f.scope.processWorldClock();f.scope.refreshLiveControls();
    assert.equal(f.scope.canMutate(),false);assert(f.$('[data-muromachi-tax="prepare"]').disabled);assert.equal(f.control.prepare(),false);assert.equal(await f.control.confirm(),false);assert.equal(f.posts().length,0);assert.equal(f.clockSteps(),previousSteps);f.dispose();
  }
});

test('a successful save with a newer confirmed clock settles before the reviewed levy is submitted once',async()=>{
  const f=fixture();await f.api.open();assert(f.control.prepare());const dialog=f.$('dialog'),review=copy(f.api.getState().confirmation);
  f.flushHandler=()=>{
    f.advanceClock(5000);f.scope.queueWorldProgress();
    assert.equal(f.scope.canMutate(true),true,'the writer lease remains valid after the save');
    assert.equal(f.scope.canMutate(),false,'the accepted clock has not reached its queued timer yet');
    assert.equal(f.timers.size,1);return{ok:true};
  };
  f.handler=(route,options,service)=>{
    if(options.method==='POST'){
      assert.equal(f.scope.game.state.worldClock.elapsedMs,5000,'settle the authoritative clock before submitting');
      assert.equal(f.scope.canMutate(),true);assert.equal(options.data.quoteToken,review.quoteToken);
    }
    return service(route,options);
  };
  assert(await f.control.confirm(),'the flush continuation must not silently strand a valid writer');
  assert.equal(f.posts().length,1);assert.equal(f.server.commits,1);assert.equal(f.$('dialog'),dialog);assert.equal(f.api.getState().pending,null);assert.equal(f.api.getState().error,'');assert.equal(f.timers.size,0,'settling consumes the queued clock task without waiting for another timer');f.dispose();
});

test('successful saves cannot override a lost lease, pending role or revoked writer',async()=>{
  for(const access of [{writable:false,reason:'follower',message:'別の端末に操作権があります。'},{rolePending:true,message:'役職を確認しています。'},{banned:true,writable:false,reason:'banned',message:'この領主の操作を停止しています。'},{leaseExpiresAt:new Date(1800000000000).toISOString()}]){
    const f=fixture();await f.api.open();assert(f.control.prepare());const reviewed=copy(f.api.getState().confirmation),previousSteps=f.clockSteps();
    f.flushHandler=()=>{f.advanceClock(5000);f.scope.setSyncAccess(access);return{ok:true};};
    assert.equal(await f.control.confirm(),false,JSON.stringify(access));
    assert.equal(f.posts().length,0);assert.equal(f.storage.entries.size,0);assert.equal(f.clockSteps(),previousSteps,'authority must be checked before replaying the clock');assert.equal(f.scope.canMutate(),false);assert.deepEqual(copy(f.api.getState().confirmation),reviewed);assert(f.api.getState().error,'the blocked confirmation must show a reason');assert(f.$('[data-muromachi-tax="confirm"]').disabled);f.dispose();
  }
});

test('clock preparation keeps unavailable clocks, hidden catch-up and other pending gameplay locked',async()=>{
  const blocked=[
    ['missing-clock',f=>f.setClock({ready:true,clock:null}),/共通時刻/],
    ['reconnecting',f=>f.setClock({ready:false,clock:null,message:'共通時刻への接続を確認しています。'}),/接続/],
    ['hidden',f=>{f.doc.hidden=true;f.advanceClock(5000);},/共通時刻/],
    ...['fieldActionPending','walkingActionPending','strategyActionPending','worldSettlementPending'].map(field=>[field,f=>{f.scope[field]=true;f.advanceClock(5000);},field==='worldSettlementPending'?/集計と報酬/:/操作結果/]),
    ['bounded-replay',f=>{f.advanceClock(5000);f.scope.game.applyWorldClock=()=>({ok:true,changed:true,pending:true});},/共通時刻/]
  ];
  for(const [label,block,reason]of blocked){
    const f=fixture();await f.api.open();assert(f.control.prepare());
    f.flushHandler=()=>{block(f);return{ok:true};};
    assert.equal(await f.control.confirm(),false,label);assert.equal(f.scope.canMutate(),false,label);assert.equal(f.posts().length,0,label);assert.equal(f.api.getState().pending,null,label);assert.match(f.api.getState().error,reason,label);assert(f.$('[data-muromachi-tax="confirm"]').disabled,label);f.dispose();
  }
});

test('closed tax rooms stay closed through status, command and clock updates with no new requests',async()=>{
  const f=fixture();await f.api.open();f.api.close();const requests=f.calls.length;
  for(let i=0;i<5;i++){f.scope.setSyncAccess({revision:i+20});f.scope.refreshLiveControls();f.advanceClock(2000+i*1000);f.scope.processWorldClock();}
  assert.equal(f.$('dialog'),null);assert.equal(f.calls.length,requests);assert.equal(f.posts().length,0);f.dispose();
});

(async()=>{let failures=0;for(const[name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failures++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failures}/${tests.length} app/tax authority recovery scenarios passed. No live requests.`);if(failures)process.exitCode=1;})().catch(error=>{console.error(error);process.exitCode=1;});
