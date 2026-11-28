'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {SengokuEngine}=require('../engine.js');
const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
function fn(name){const start=source.indexOf('  function '+name+'('),end=source.indexOf('\n  }',start);assert(start>=0&&end>start,name);return source.slice(start,end+4);}
function fixture(options={}){
 const game=new SengokuEngine({isDeputy:true,isSento:true,...options}),visits=[],dialogs=[];
 const c={game,startPending:false,syncAccess:{linked:true,rolePending:false,banned:false},state:()=>game.state,icon:()=>'',mapQuery:'京都',mapRegion:'近畿',territoryState:'all',territoryPage:3,go:(...args)=>visits.push(args),castleUpgradeModal:id=>dialogs.push(id)};
 vm.createContext(c);vm.runInContext(['retainedResidenceAvailable','retainedResidenceMarkup','visitRetainedResidence'].map(fn).join('\n'),c);
 return{c,game,visits,dialogs};
}
{
 const {c,game,visits,dialogs}=fixture(),before=JSON.stringify(game.state);
 assert.match(c.retainedResidenceMarkup('sento_gosho'),/data-action="visit-retained-residence" data-id="kagoshima"/);
 assert.match(c.retainedResidenceMarkup('kagoshima'),/data-id="sento_gosho">仙洞御所へ戻る/);
 assert.doesNotMatch(c.retainedResidenceMarkup('kagoshima'),/サブ運営|運営/);
 assert.equal(c.visitRetainedResidence('kagoshima'),true);assert.equal(visits[0][0],'map');assert.equal(visits[0][1].castleId,'kagoshima');assert.deepEqual(dialogs,['kagoshima']);
 assert.equal(c.mapQuery,'');assert.equal(c.mapRegion,'all');assert.equal(c.territoryState,'own');assert.equal(c.territoryPage,1);
 assert.equal(c.visitRetainedResidence('sento_gosho'),true);assert.equal(visits[1][0],'town');assert.equal(JSON.stringify(game.state),before,'Visiting either residence never relocates or resets the save');
 console.log('PASS both residence buttons open the owned castle management and return without changing campaign data');
}
{
 for(const options of [{isDeputy:false},{isSento:false},{isAdmin:true},{isDeputy:false,isSento:false}]){
  const {c,visits,dialogs}=fixture(options);assert.equal(c.retainedResidenceMarkup('sento_gosho'),'');assert.equal(c.visitRetainedResidence('kagoshima'),false);assert.equal(visits.length,0);assert.equal(dialogs.length,0);
 }
 for(const mode of ['pending','banned','unowned','unstarted']){
  const {c,game,visits}=fixture();if(mode==='pending')c.syncAccess.rolePending=true;else if(mode==='banned')c.syncAccess.banned=true;else if(mode==='unowned')game.state.castles.kagoshima.owner='other';else c.startPending=true;
  assert.equal(c.retainedResidenceMarkup('kagoshima'),'');assert.equal(c.visitRetainedResidence('kagoshima'),false);assert.equal(visits.length,0);
 }
 const {c,visits}=fixture();assert.equal(c.visitRetainedResidence('edo'),false);assert.equal(c.retainedResidenceMarkup('edo'),'');assert.equal(visits.length,0);
 console.log('PASS pending, revoked and unrelated roles or castles cannot use the paired residence controls');
}
