'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const M = require('../national-infrastructure-model.js');
const {SENGOKU_DATA} = require('../engine.js');

const NAMES = [
  '幹線街道','支線街道','大橋','峠道','桟道','宿場町','伝馬所','道標・里程標',
  '交易港','河岸・船着場','河川水運路','運河','造船所','船渠・修船所','灯明台','防波堤',
  '堤防','水門・堰','用水路','ため池・貯水池','排水路','共同農地・新田','種籾蔵・苗代','水車小屋',
  '共同伐採場','製材所','共同採石場','石工場','製鉄炉・たたら場','炭焼窯','共同鍛冶場','普請職人詰所',
  '中央市場','交易会所','荷継場','公共倉庫','義倉','兵站所','荷役場','度量衡所',
  '共同井戸','上水路','施薬院・救護所','薬草園','炊き出し所','共同浴場','避難・復興支援所','消防組詰所',
  '学問所','寺子屋','書庫・文庫','共同訓練場','御前試合場','茶会所','能舞台・祭礼広場','寺社・鎮守の杜',
  '飛脚所','狼煙台','見張櫓','地図編纂所','巡察詰所','救援集結所','公共修繕所','防災備蓄所'
];
assert.deepEqual(M.FACILITIES.map(f=>f.name), NAMES, 'All 64 approved names must remain discoverable.');
assert.equal(new Set(M.FACILITIES.map(f=>f.id)).size,64);
assert.equal(new Set(M.FACILITIES.map(f=>f.name)).size,64);
assert.equal(M.CATEGORIES.length,8);
for(const category of M.CATEGORIES)assert.equal(M.FACILITIES.filter(f=>f.category===category.id).length,8);
assert.deepEqual(M.REGIONS,[...new Set(SENGOKU_DATA.castles.map(c=>c.region))]);
assert.equal(M.MAX_PROJECTS,576);
assert.ok(Object.isFrozen(M.FACILITIES[0].effects));
assert.ok(Object.isFrozen(M.FACILITIES[0].baseCost));
assert.ok(Object.isFrozen(M.CATEGORIES));

for(const facility of M.FACILITIES){
  assert.ok(Object.keys(facility.effects).length>0,'No decorative-only catalogue entries.');
  for(const [key,value] of Object.entries(facility.effects)){
    assert.ok(M.EFFECTS[key]);assert.ok(value>0&&value<=M.EFFECTS[key].cap);
  }
  let priorCost = null;
  for(let level=0;level<20;level++){
    const q=M.buildQuote(facility.id,level),faster=M.buildQuote(facility.id,level,{constructionReduction:9});
    assert.ok(q.ok);assert.equal(q.targetLevel,level+1);assert.equal(q.initialMaintenanceMs,M.DAY);
    for(const key of M.RESOURCE_KEYS){
      assert.ok(Number.isSafeInteger(q.cost[key])&&q.cost[key]>0&&q.cost[key]<=50000000);
      if(priorCost)assert.ok(q.cost[key]>priorCost[key]);
    }
    assert.ok(q.durationMs>=300000&&q.durationMs<=1200000);
    assert.ok(faster.durationMs>=q.durationMs*.8&&faster.durationMs<=q.durationMs*.8+1000);
    assert.ok(Number.isSafeInteger(q.renown)&&q.renown>0);
    priorCost=q.cost;
  }
  assert.equal(M.buildQuote(facility.id,20).code,'MAX_LEVEL');
  for(const days of [1,3,7]){
    const q=M.maintenanceQuote(facility.id,20,days);
    assert.ok(q.ok);assert.equal(q.durationMs,days*M.DAY);
    assert.ok(Object.values(q.cost).every(n=>Number.isSafeInteger(n)&&n>0&&n<=M.ASSET_CAP));
  }
}
for(const id of ['__proto__','constructor','unknown',null])assert.equal(M.facility(id),null);
for(const level of [-1,1.5,Infinity,NaN,'2'])assert.equal(M.buildQuote('highway',level).ok,false);
assert.equal(M.maintenanceQuote('highway',0,1).ok,false);
for(const days of [0,2,8,31,'1'])assert.equal(M.maintenanceQuote('highway',1,days).ok,false);
for(const plan of M.STARTER_PLANS){
  assert.equal(plan.facilityIds.length,3);assert.equal(new Set(plan.facilityIds).size,3);
  assert.ok(plan.facilityIds.every(id=>M.facility(id)));
  const total=Object.fromEntries(M.RESOURCE_KEYS.map(key=>[key,plan.facilityIds.reduce((n,id)=>n+M.buildQuote(id,0).cost[key],0)]));
  assert.ok(Object.values(total).every(n=>n<=M.ASSET_CAP),'Each Lv.1 starter plan fits individual asset caps.');
}

const T=10*M.DAY, MIN=60000;
function stable(extra={}){return{region:'関東',facilityId:'highway',level:2,targetLevel:0,createdAt:T,startedAt:T,completesAt:T,activeFrom:T,maintenanceUntil:T+M.DAY,previousMaintenanceUntil:T+M.DAY,history:[],investment:{gold:10000000,rice:5000000,wood:10000000,stone:10000000},renown:60,...extra};}
const first=stable({level:0,targetLevel:1,completesAt:T+5*MIN,maintenanceUntil:T+5*MIN+M.DAY,previousMaintenanceUntil:0});
assert.equal(M.projectView(first,T-1).active,false);
assert.equal(M.projectView(first,T).building,true);
assert.equal(M.projectView(first,T).active,false);
assert.equal(M.projectView(first,T+5*MIN-1).effectiveLevel,0);
assert.equal(M.projectView(first,T+5*MIN).effectiveLevel,1);
assert.equal(M.projectView(first,T+5*MIN).active,true);
assert.equal(M.projectView(first,T+5*MIN).progress,1);
assert.equal(M.projectView(first,first.maintenanceUntil).active,false);
assert.equal(M.projectView(first,first.maintenanceUntil).status,'paused');

const upgrade=stable({targetLevel:3,completesAt:T+60*MIN,maintenanceUntil:T+60*MIN+M.DAY,previousMaintenanceUntil:T+30*MIN});
assert.equal(M.projectView(upgrade,T+20*MIN).activeLevel,2,'Paid old level continues during construction.');
assert.equal(M.projectView(upgrade,T+45*MIN).activeLevel,0,'Upgrading must not revive expired old maintenance.');
assert.equal(M.projectView(upgrade,T+60*MIN).activeLevel,3);
assert.deepEqual(M.projectIntervals(upgrade),[
  {level:2,from:T,until:T+30*MIN},{level:3,from:T+60*MIN,until:T+60*MIN+M.DAY}
]);

const renewedAt=T+M.DAY+60*MIN;
const renewed=stable({activeFrom:renewedAt,maintenanceUntil:renewedAt+3*M.DAY,previousMaintenanceUntil:renewedAt+3*M.DAY,history:M.historyThrough(stable(),renewedAt)});
assert.equal(M.projectView(renewed,T+MIN).activeLevel,2);
assert.equal(M.projectView(renewed,T+M.DAY+30*MIN).activeLevel,0,'Renewals must retain the unpaid gap.');
assert.equal(M.projectView(renewed,renewedAt).activeLevel,2);
assert.deepEqual(M.historyThrough(renewed,renewedAt+3*M.DAY),[{level:2,from:renewedAt+M.DAY,until:renewedAt+3*M.DAY}], 'History is clipped to the latest 48 hours.');

const nextAt=T+65*MIN;
const next=stable({level:3,targetLevel:4,activeFrom:nextAt,startedAt:nextAt,completesAt:nextAt+5*MIN,maintenanceUntil:nextAt+5*MIN+M.DAY,previousMaintenanceUntil:upgrade.maintenanceUntil,history:M.historyThrough(upgrade,nextAt)});
assert.deepEqual(M.projectIntervals(next),[
  {level:2,from:T,until:T+30*MIN},
  {level:3,from:T+60*MIN,until:nextAt+5*MIN},
  {level:4,from:nextAt+5*MIN,until:nextAt+5*MIN+M.DAY}
]);
assert.equal(M.projectView(next,T+20*MIN).activeLevel,2);
assert.equal(M.projectView(next,T+45*MIN).activeLevel,0);
assert.equal(M.projectView(next,nextAt+5*MIN).activeLevel,4);
assert.deepEqual(M.projectIntervals(next,T+62*MIN,T+68*MIN),[{level:3,from:T+62*MIN,until:T+68*MIN}]);

for(const patch of [
  {region:'unknown'},{facilityId:'constructor'},{level:-1},{level:21},{targetLevel:5},{createdAt:T+1,activeFrom:T},
  {completesAt:NaN},{maintenanceUntil:Infinity},{activeFrom:-1},{history:[{level:1,from:T,until:T}]},
  {history:[{level:1,from:T,until:T+1}]},
  {activeFrom:T+20,history:[{level:1,from:T,until:T+10},{level:2,from:T+5,until:T+20}]},
  {history:Array.from({length:129},()=>({level:1,from:0,until:1}))}
]){
  const bad=stable(patch);assert.equal(M.normalizeProject(bad),null);
  assert.equal(M.projectView(bad,T),null);assert.deepEqual(M.projectIntervals(bad),[]);
  assert.deepEqual(M.regionalEffects([bad],'関東',T),M.emptyEffects());
}

const all=M.FACILITIES.map(f=>stable({facilityId:f.id,level:20}));
const before=JSON.stringify(all),full=M.regionalEffects(all,'関東',T+1);
for(const [key,definition] of Object.entries(M.EFFECTS)){
  assert.ok(full[key]>0,'Every advertised effect has a source.');
  assert.ok(full[key]<=definition.cap);
}
assert.equal(full.marchReduction,.2);assert.equal(full.heroExperience,.2);
assert.deepEqual(M.regionalEffects(all,'関東',T-1),M.emptyEffects());
assert.deepEqual(M.regionalEffects(all,'関東',T+M.DAY),M.emptyEffects());
assert.deepEqual(M.regionalEffects(all,'東海',T+1),M.emptyEffects());
assert.deepEqual(M.regionalEffects([stable(),stable()],'関東',T+1),M.regionalEffects([stable()],'関東',T+1),'Duplicate tuples cannot stack.');
assert.equal(JSON.stringify(all),before,'Read functions must not mutate persisted data.');
const snapshot={version:1,projects:all,totalInvestment:{gold:123,rice:456,wood:789,stone:1234},renown:5000};
const summary=M.summary(snapshot,T+1);
assert.equal(summary.built,64);assert.equal(summary.active,64);assert.equal(summary.totalLevels,1280);
assert.equal(summary.title.name,'大普請の主');assert.equal(summary.totalInvestment.stone,1234);
assert.equal(summary.regions.find(x=>x.region==='関東').active,64);
assert.equal(M.summary([first],T).building,1);
assert.equal(M.summary([first],T).built,0);
assert.equal(M.summary([first],first.maintenanceUntil).paused,1);
const labels=M.describeEffects({marchReduction:.0025,constructionReduction:.01,healingReduction:.2});
assert.ok(labels.some(x=>x.label==='進軍・帰還時間 −0.25%'));
assert.ok(labels.some(x=>x.label==='天下普請の工期 −1%'));
assert.deepEqual(M.normalizeEffects({marchReduction:Infinity,heroExperience:-5,healingReduction:9}),{...M.emptyEffects(),healingReduction:.2});

// Browser and Worker evaluation use the same bytes and expose the same data.
const source=fs.readFileSync(path.join(__dirname,'../national-infrastructure-model.js'),'utf8');
for(const context of [{window:{}},{}]){
  vm.runInNewContext(source,context);const shared=context.window?.SengokuInfrastructure||context.SengokuInfrastructure;
  assert.equal(JSON.stringify(shared.FACILITIES),JSON.stringify(M.FACILITIES));
  assert.equal(JSON.stringify(shared.buildQuote('highway',3)),JSON.stringify(M.buildQuote('highway',3)));
  assert.equal(JSON.stringify(shared.projectIntervals(next)),JSON.stringify(M.projectIntervals(next)));
}
console.log('National infrastructure model: 64 facilities, quotes, caps, expiry, history gaps, summaries and Browser/Worker parity passed.');
