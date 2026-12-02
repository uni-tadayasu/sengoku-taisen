'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js'),scope={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),scope);
const officers=JSON.parse(JSON.stringify(scope.window.SENGOKU_OFFICERS)),copy=structuredClone;
let checks=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
function game(options={}){
 const g=new E({officers,seed:77,startCastle:'kiyosu',...options});
 g.state.troops=5000;g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};return g;
}
function rejected(g,amount,code,options={}){
 const before=copy(g.state),result=g.dismissTroops(amount,options);
 assert.equal(result.ok,false);assert.equal(result.code,code);assert.deepEqual(g.state,before);return result;
}
function rule(g,percent){
 const effects=value=>({production:{gold:0,rice:0,wood:0,stone:0},constructionCostPercent:0,researchCostPercent:0,recruitCostPercent:value});
 g.state.realtime.elapsed=1;
 const projection={version:1,campaignId:g.state.walking.campaignId,revision:1,proof:'dismissal-rule-fixture',asOfElapsedMs:1000,accessWindows:[],base:{id:'kyoto_gosho',revision:0,createdElapsedMs:0,initial:{castleLevel:1},history:[],jobs:[]},worldRules:{version:2,revision:1,points:[{revision:0,effectiveElapsedMs:0,planId:'neutral',effects:effects(0)},{revision:1,effectiveElapsedMs:1000,planId:'dismissal-rule',effects:effects(percent)}]}};
 const result=g.setCourtEstateProjection(projection);assert(result.ok,result.message);
}

test('the read-only quote shows exact resources, remaining main troops and a review identity',()=>{
 const g=game(),before=copy(g.state),q=g.troopDismissalQuote(1000);
 assert.equal(q.ok,true);assert.equal(q.troops,1000);assert.equal(q.availableTroops,5000);assert.equal(q.remainingTroops,4000);
 assert.deepEqual(q.refund,{gold:320,rice:450,wood:0,stone:0});assert.equal(q.maxTroops,5000);assert.equal(q.commandCost,1);
 assert.equal(typeof q.confirmationKey,'string');assert(q.confirmationKey.length>0);assert.deepEqual(g.state,before);
 q.refund.gold=999;assert.deepEqual(g.state,before,'Editing a quote must never edit saved assets');
});

test('confirmed dismissal credits the whole refund once, spends one command and survives reloading',()=>{
 const g=game(),before=copy(g.state),quote=g.troopDismissalQuote(1000),result=g.dismissTroops(1000,{confirmationKey:quote.confirmationKey});
 assert(result.ok,result.message);assert.equal(g.state.troops,4000);assert.equal(g.state.command,before.command-1);
 assert.deepEqual(g.state.resources,{gold:1000320,rice:1000450,wood:1000000,stone:1000000});
 assert.deepEqual(result.refund,quote.refund);assert.equal(result.troopTransferSequence,1);assert.equal(g.state.troopTransferSequence,1);
 assert.match(result.message,/1,000人.*金銭320・兵糧450/);
 for(const key of Object.keys(before))if(!['troops','resources','command','troopTransferSequence','log'].includes(key))assert.deepEqual(g.state[key],before[key],key);
 const loaded=E.fromSave(g.exportSave(),officers);assert.equal(loaded.state.troops,4000);assert.deepEqual(loaded.state.resources,g.state.resources);assert.equal(loaded.state.troopTransferSequence,1);
 rejected(loaded,1000,'TROOP_DISMISSAL_CHANGED',{confirmationKey:quote.confirmationKey});
});

test('the current clan, research, governor and world rule determine the displayed refund',()=>{
 const g=game({clan:'伊達家'});assert.deepEqual(g.troopDismissalQuote(1000).refund,{gold:272,rice:382,wood:0,stone:0});
 g.state.tech.conscription=5;assert.deepEqual(g.troopDismissalQuote(1000).refund,{gold:163,rice:229,wood:0,stone:0});
 const governor=g.state.officers[0];assert(g.assignGovernor('barracks',governor).ok);const bonus=g.governorBonusFor('barracks',governor);assert(bonus>1);
 rule(g,-50);const multiplier=.6*.85/bonus*.5,quote=g.troopDismissalQuote(1000),before=copy(g.state.resources);
 assert.deepEqual(quote.refund,{gold:Math.floor(320*multiplier+1e-9),rice:Math.floor(450*multiplier+1e-9),wood:0,stone:0});
 assert(g.dismissTroops(1000,{confirmationKey:quote.confirmationKey}).ok);
 assert.equal(g.state.resources.gold,before.gold+quote.refund.gold);assert.equal(g.state.resources.rice,before.rice+quote.refund.rice);
});

test('floating-point noise at an exact integer does not lose one resource unit',()=>{
 const officer={id:'dismissal_rounding',name:'端数の奉行',clan:'織田家',rank:'D',lead:40,valor:40,intellect:40,politics:40,skill:'farmer'};
 const g=game({officers:[officer]});assert(g.assignGovernor('barracks',officer.id).ok);assert.equal(g.governorBonusFor('barracks',officer.id),1.1);
 assert(154*.45/1.1<63);const q=g.troopDismissalQuote(154);assert.deepEqual(q.refund,{gold:44,rice:63,wood:0,stone:0});
 assert(g.dismissTroops(154).ok);
});

test('invalid, fractional and excessive counts never change troops, resources or command',()=>{
 const g=game();
 for(const amount of [undefined,null,0,-1,1.5,'100',NaN,Infinity,-Infinity,Number.MAX_SAFE_INTEGER+1,100000001])rejected(g,amount,'INVALID_TROOP_AMOUNT');
 rejected(g,5001,'INSUFFICIENT_TROOPS');g.state.troops=0;rejected(g,1,'INSUFFICIENT_TROOPS');
});

test('command, defeated-home and sequence guards keep the complete prior state',()=>{
 const g=game();g.state.command=0;rejected(g,100,'TROOP_DISMISSAL_UNAVAILABLE');
 g.state.command=3;g.state.gameOver=true;rejected(g,100,'TROOP_DISMISSAL_UNAVAILABLE');
 g.state.gameOver=false;g.state.troopTransferSequence=1000000000;rejected(g,100,'TROOP_SEQUENCE_LIMIT');
 const staff=game({isStaff:true});rejected(staff,100,'TROOP_DISMISSAL_UNAVAILABLE');
});

test('full and nearly full stocks cannot discard any part of a promised refund',()=>{
 const g=game();g.state.troops=100;g.state.resources.gold=E.ASSET_CAP;g.state.resources.rice=E.ASSET_CAP;
 let q=rejected(g,100,'TROOP_REFUND_CAPACITY');assert.deepEqual(q.refund,{gold:32,rice:45,wood:0,stone:0});
 assert.equal(q.maxTroops,2);assert.deepEqual(g.troopDismissalQuote(q.maxTroops).refund,{gold:0,rice:0,wood:0,stone:0});
 g.state.resources.gold=E.ASSET_CAP-32;g.state.resources.rice=E.ASSET_CAP-44;
 q=rejected(g,100,'TROOP_REFUND_CAPACITY');assert.equal(q.maxTroops,99);assert(g.troopDismissalQuote(99).ok);
 g.state.resources.rice=E.ASSET_CAP-45;q=g.troopDismissalQuote(100);assert(q.ok);assert.equal(q.maxTroops,100);
 assert(g.dismissTroops(100,{confirmationKey:q.confirmationKey}).ok);assert.equal(g.state.troops,0);assert.equal(g.state.resources.gold,E.ASSET_CAP);assert.equal(g.state.resources.rice,E.ASSET_CAP);
});

test('zero cost and very large lawful rates produce bounded maximum counts',()=>{
 const g=game();g.state.troops=E.ASSET_CAP;rule(g,10000);
 const rejectedQuote=rejected(g,E.ASSET_CAP,'TROOP_REFUND_CAPACITY');assert(rejectedQuote.refund.rice>E.ASSET_CAP);
 assert(rejectedQuote.maxTroops>0&&rejectedQuote.maxTroops<E.ASSET_CAP);assert(g.troopDismissalQuote(rejectedQuote.maxTroops).ok);
 assert.equal(g.troopDismissalQuote(rejectedQuote.maxTroops+1).code,'TROOP_REFUND_CAPACITY');
 const free=game();rule(free,-100);free.state.resources.gold=E.ASSET_CAP;free.state.resources.rice=E.ASSET_CAP;
 const q=free.troopDismissalQuote(free.state.troops);assert(q.ok);assert.equal(q.maxTroops,free.state.troops);assert.deepEqual(q.refund,{gold:0,rice:0,wood:0,stone:0});
 const resources=copy(free.state.resources);assert(free.dismissTroops(q.troops).ok);assert.equal(free.state.troops,0);assert.deepEqual(free.state.resources,resources);
});

test('splitting dismissal into single soldiers cannot mint rounded-up recruitment resources',()=>{
 const together=game(),split=game(),initial=copy(split.state.resources);
 for(const g of [together,split]){g.state.troops=100;assert(g.recruitTroops(100).ok);}
 assert(together.dismissTroops(100).ok);
 for(let i=0;i<100;i++){split.state.command=3;assert(split.dismissTroops(1).ok);}
 assert.equal(split.state.troops,together.state.troops);
 for(const key of ['gold','rice']){assert(split.state.resources[key]<=together.state.resources[key]);assert(split.state.resources[key]<=initial[key]);assert.equal(together.state.resources[key],initial[key]);}
 const priced=game({clan:'伊達家'});priced.state.tech.conscription=3;
 const combined=priced.troopDismissalQuote(101).refund,parts=[1,17,83].map(amount=>priced.troopDismissalQuote(amount).refund);
 for(const key of ['gold','rice'])assert(parts.reduce((sum,p)=>sum+p[key],0)<=combined[key]);
});

test('assigned characters, active marches, castle garrisons and branch soldiers stay intact',()=>{
 const g=game();assert(g.createHero({name:'護衛の将'}).ok);assert(g.setHeroTroops(800).ok);assert(g.deployHero('field','nijo').ok);g.state.command=3;
 const target=g.adjacentTargets().find(c=>g.previewBattle(c.id,'balanced',1000).ok);assert(target);assert(g.departAttack(target.id,'balanced',1000).ok);
 Object.assign(g.state.castles.nijo,{owner:g.state.clan,troops:2000});g.state.branches=[{id:'nijo_north',parentCastleId:'nijo',direction:'north',level:2,fallen:false,stationedTroops:700}];g.state.command=3;
 const before=copy(g.state),q=g.troopDismissalQuote(g.state.troops);assert(q.ok);assert.equal(q.availableTroops,3200);
 assert(g.dismissTroops(q.troops,{confirmationKey:q.confirmationKey}).ok);assert.equal(g.state.troops,0);
 for(const key of ['hero','march','marchQueue','marchHistory','castles','branches','covert','army','governors','morale'])assert.deepEqual(g.state[key],before[key],key);
 assert.equal(g.reservedTroops(),1000);
});

test('the confirmation changes for troops, campaign, movement sequence and current price',()=>{
 for(const change of [g=>g.state.troops--,g=>g.state.troopTransferSequence++,g=>g.state.walking.campaignId='different-campaign',g=>g.state.tech.conscription=1,g=>rule(g,50)]){
  const g=game(),q=g.troopDismissalQuote(1000);change(g);assert.notEqual(g.troopDismissalQuote(1000).confirmationKey,q.confirmationKey);
  rejected(g,1000,'TROOP_DISMISSAL_CHANGED',{confirmationKey:q.confirmationKey});
 }
 const g=game(),q=g.troopDismissalQuote(1000);rejected(g,1001,'TROOP_DISMISSAL_CHANGED',{confirmationKey:q.confirmationKey});
 g.state.resources.gold+=1;g.state.resources.rice+=2;g.state.command=2;
 assert.equal(g.troopDismissalQuote(1000).confirmationKey,q.confirmationKey);assert(g.dismissTroops(1000,{confirmationKey:q.confirmationKey}).ok);
});

test('background production can exhaust refund room without invalidating or partially applying the review',()=>{
 const g=game(),q=g.troopDismissalQuote(1000);g.state.resources.rice=E.ASSET_CAP-449;
 assert.equal(g.troopDismissalQuote(1000).confirmationKey,q.confirmationKey);
 rejected(g,1000,'TROOP_REFUND_CAPACITY',{confirmationKey:q.confirmationKey});
});

console.log(JSON.stringify({ok:true,checks,externalRequests:0}));
