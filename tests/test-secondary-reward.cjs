'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {SengokuEngine:Engine,SENGOKU_DATA:D}=require('../engine.js');
const root=path.resolve(__dirname,'..'),scope={document:{readyState:'loading',addEventListener(){}},Image:class{constructor(){throw Error('Portrait construction must defer image requests');}}};scope.window=scope;vm.createContext(scope);
for(const file of ['officers-data.js','artwork.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),scope);
const roster=JSON.parse(JSON.stringify(scope.SENGOKU_OFFICERS)),officer=roster.find(row=>row.secondaryReward),id='special_gotoba_joko';
assert.equal(officer.id,id);assert.equal(officer.name,'後鳥羽上皇');assert.equal(officer.rank,'U');assert.equal(officer.clan,'九条家');
assert.deepEqual(['lead','valor','intellect','politics'].map(key=>officer[key]),[100,100,100,100]);
for(const roles of [{},{isAdmin:true},{isStaff:true},{isDeputy:true},{isSecondaryOperator:true}]){
 const game=new Engine({officers:roster,seed:17,...roles});assert(!game.state.officers.includes(id),'client role flags cannot manufacture the permanent award');
 for(const rank of D.ranks){assert(!game.gachaPool(rank).some(row=>row.id===id));assert.equal(game.canOwnOfficerVariant(id,rank),rank==='U');}
 assert.equal(game.canRecruitOfficer(id).ok,false);assert.equal(game.recruitOfficer(id).ok,false);
 assert.equal(game._grantOfficerVariant(id,'SSS'),null);assert(game._grantOfficerVariant(id,'U').isNewOfficer);assert.equal(game.state.officers.filter(value=>value===id).length,1);
 const restored=Engine.fromSave(game.exportSave(),roster,roles);assert.equal(restored.officer(id).rank,'U');assert.equal(restored.assignArmy([id]).ok,true);assert.equal(restored.assignGovernor('market',id).ok,true);
 const forged=JSON.parse(restored.exportSave());forged.state.officerVariants.push(id+':D');assert.throws(()=>Engine.fromSave(forged,roster,roles));
}
for(const rank of D.ranks){
 const info=scope.SengokuArt.tileInfo('officer',id,rank),html=scope.SengokuArt.portrait({...officer,rank});
 assert.equal(info.url,officer.portrait);assert.equal(info.rank,'U');assert.equal(info.secondaryReward,true);assert(html.includes('secondary-reward-painting'));assert(html.includes('court-noble-portrait-frame'));assert(html.includes('data-rank="U"'));assert(html.includes('後鳥羽上皇 Uランクの上皇就任記念専用イラスト'));assert(!html.includes('officers-U-09'));assert(html.includes('aria-busy="true"'));assert(html.includes('loading="lazy"'));
}
const bytes=fs.readFileSync(path.join(root,officer.portrait));assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');assert(bytes.length<120000,'the dedicated portrait must stay below120KB');
console.log('PASS 後鳥羽上皇 is a fixed all-100 U award; ordinary creation/summons/recruitment exclude it, canonical saves and assignments retain it, and its dedicated portrait loads lazily.');
