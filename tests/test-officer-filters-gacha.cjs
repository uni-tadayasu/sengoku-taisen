'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {SengokuEngine,SENGOKU_DATA}=require('../engine.js');
const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8'),dataScope={window:{}};vm.createContext(dataScope);vm.runInContext(fs.readFileSync(path.join(__dirname,'../officers-data.js'),'utf8'),dataScope);const roster=dataScope.window.SENGOKU_OFFICERS;
function fn(name){const match=new RegExp(`^  (?:async )?function ${name}\\(`,'m').exec(source),start=match?.index??-1;assert(start>=0,name);const lineEnd=source.indexOf('\n',start),end=source.slice(start,lineEnd).endsWith('}')?lineEnd:source.indexOf('\n  }',start)+4;return source.slice(start,end);}
function load(c,...names){vm.runInContext(names.map(fn).join('\n'),c);return c;}
let count=0;function test(name,run){run();count++;console.log('PASS '+name);}
function fixture({reduced=false}={}){
 const game=new SengokuEngine({officers:roster,seed:17}),saved=[],modals=[],timers=new Map(),nodes=new Map();let timerId=0;
 const c={game,roster,data:SENGOKU_DATA,syncAccess:{linked:false},roleEpoch:0,gachaPresentation:null,gachaDrawing:false,activeModal:'',activeModalContext:null,saveEnabled:true,officerPreferencesKey:'filters-test',skillNames:{commander:'将の器',cavalry:'騎馬',infantry:'足軽',ranged:'鉄砲',strategist:'軍師',administrator:'内政',farmer:'農業',merchant:'商才',engineer:'築城',medic:'救護'},filter:{q:'',clan:'all',rank:'all',ownership:'all',sort:'lead',direction:'desc',skill:'all',assignment:'all',page:1},choiceFilters:{},choiceMode:'army',choiceTarget:'0',choicePage:1,state:()=>c.game.state,canMutate:()=>true,syncMessage:()=>'',save(){saved.push(JSON.stringify(c.game.state));return true;},render(){},renderHeader(){},refreshLiveControls(){},preserveInteraction(el,draw){draw();},toast(){},num:String,icon:()=>'',esc:value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x])),playNote(){},officerCard:o=>`<button data-id="${o.id}" data-rank="${o.rank}">${o.name}</button>`,officerCrest:()=>'',pageControls:()=>'',governorHelp:{},$:id=>nodes.get(id)||null,localStorage:{getItem:key=>c.localStorage[key]||null,setItem:(key,value)=>{c.localStorage[key]=value;}},window:{matchMedia:()=>({matches:reduced}),SengokuSocial:{getUser:()=>({id:'test-owner'})}},setTimeout:(callback,ms)=>{timers.set(++timerId,{callback,ms});return timerId;},clearTimeout:id=>timers.delete(id),modal(title,subtitle,body,footer,kind,context){if(kind!=='gacha-result'&&kind!=='gacha-animation')c.clearGachaPresentation();c.activeModal=kind;c.activeModalContext=context;modals.push({title,subtitle,body,footer,kind,context});},closeModal(){c.clearGachaPresentation();c.activeModal='';}};
 vm.createContext(c);load(c,'officerDuty','officerFilterDefaults','normalizeOfficerFilter','saveOfficerPreferences','filterOfficerList','filteredOfficers','officerFilterToolbar','updateOfficerFilter','resetOfficerFilters','officerChoiceRows','officerChoiceResults','pickOfficer','gachaScope','clearGachaPresentation','finishGachaPresentation','beginGachaPresentation','drawDurableOfficers','summonOfficers','gachaResult');c.choiceFilters={army:c.officerFilterDefaults('army'),governor:c.officerFilterDefaults('governor')};
 return{c,game,saved,modals,timers,nodes};
}
test('ordinary portraits support eight preview ranks while nobles and the cloistered reward keep their fixed rank',()=>{
 const {c,game}=fixture(),before=JSON.stringify(game.state);for(const rank of SENGOKU_DATA.ranks){c.filter.rank=rank;const list=c.filteredOfficers(),nobles=roster.filter(o=>o.courtNoble&&o.rank===rank),rewards=roster.filter(o=>(o.cloisteredReward||o.secondaryReward)&&o.rank===rank);assert.equal(list.length,256+nobles.length+rewards.length);assert(list.every(o=>o.rank===rank));assert.equal(new Set(list.map(o=>o.id)).size,256+nobles.length+rewards.length);assert.deepEqual(Array.from(list.filter(o=>o.courtNoble),o=>o.id).sort(),Array.from(nobles,o=>o.id).sort());assert(game.gachaPool(rank).every(o=>!o.courtNoble&&!o.cloisteredReward&&!o.secondaryReward),'court and cloistered rewards do not enter ordinary summons');assert.deepEqual(Array.from(list.filter(o=>o.cloisteredReward||o.secondaryReward),o=>o.id).sort(),Array.from(rewards,o=>o.id).sort());}c.filter.rank='all';assert.equal(c.filteredOfficers().length,roster.length);assert.equal(JSON.stringify(game.state),before);
});
test('the Edo archive shows all eight owned ranks and formation lists each ordinary officer once at U',()=>{
 const {c,game}=fixture();
 assert(game.setRoleAccess({isAdmin:true}).ok);
 c.game=SengokuEngine.fromSave(game.exportSave({compact:true}),roster,{isAdmin:true});
 const ordinaryIds=Array.from(roster.filter(o=>!o.courtNoble&&!o.cloisteredReward&&!o.secondaryReward),o=>o.id).sort();
 assert.equal(ordinaryIds.length,256);
 c.filter.ownership='owned';
 for(const rank of SENGOKU_DATA.ranks){
   c.filter.rank=rank;
   const rows=c.filteredOfficers();
   assert.deepEqual(Array.from(rows,o=>o.id).sort(),ordinaryIds);
   assert(rows.every(o=>o.variantOwned&&o.rank===rank));
 }
 const choices=c.officerChoiceRows(c.choiceFilters.army);
 assert.deepEqual(Array.from(choices,o=>o.id).sort(),ordinaryIds);
 assert(choices.every(o=>o.rank==='U'));
 assert.equal((c.officerChoiceResults().match(/data-action="assign-army"/g)||[]).length,8);
});
test('cloistered reward details show the fixed U portrait and all four maximum stats without rank or recruit controls',()=>{
 const {c,game,modals}=fixture();c.skillIcons={};c.portrait=()=>'<span class="test-portrait"></span>';load(c,'cloisteredOfficerModal','officerModal');
 const reward=roster.find(o=>o.cloisteredReward);assert(reward);c.officerModal(reward.id,'U');const detail=modals.at(-1);
 assert.match(detail.title,/U/);assert.match(detail.subtitle,/法皇/);assert.equal((detail.body.match(/<b>100<\/b>/g)||[]).length,4);assert(!detail.body.includes('officer-rank-detail'));assert(!detail.footer.includes('recruit-officer'));assert(!game.ownsVariant(reward.id,'U'));
});
test('Gotoba details keep the U award and all four 100 stats without normal recruitment or lower rank controls',()=>{
 const {c,game,modals}=fixture();c.skillIcons={};c.portrait=()=>'<span class="test-portrait"></span>';load(c,'cloisteredOfficerModal','officerModal');
 const reward=roster.find(o=>o.secondaryReward);assert(reward);c.officerModal(reward.id,'U');let detail=modals.at(-1);
 assert.match(detail.title,/後鳥羽上皇.*U/);assert.match(detail.subtitle,/上皇/);assert.equal((detail.body.match(/<b>100<\/b>/g)||[]).length,4);assert(!detail.body.includes('officer-rank-detail'));assert(!detail.footer.includes('recruit-officer'));assert(!game.ownsVariant(reward.id,'U'));
 assert.match(detail.body,/室町殿の上皇に任命される/);game._grantOfficerVariant(reward.id,'U');c.officerModal(reward.id,'D');detail=modals.at(-1);assert.match(detail.title,/U/);assert.match(detail.body,/獲得した絵巻は、軍団・奉行へ編成/);assert.doesNotMatch(detail.body,/運営/);
});
test('every numeric sort supports both directions and stable deterministic ties',()=>{
 const {c}=fixture();for(const sort of ['lead','valor','intellect','politics','total','rarity'])for(const direction of ['asc','desc']){c.filter.sort=sort;c.filter.direction=direction;const list=c.filteredOfficers(),score=o=>sort==='rarity'?SENGOKU_DATA.ranks.indexOf(o.rank):sort==='total'?o.lead+o.valor+o.intellect+o.politics:o[sort];for(let i=1;i<list.length;i++)assert((score(list[i])-score(list[i-1]))*(direction==='asc'?1:-1)>=0);assert.equal(list.map(o=>o.id).join(','),c.filteredOfficers().map(o=>o.id).join(','));}
 c.filter.sort='name';c.filter.direction='asc';const forward=c.filteredOfficers().map(o=>o.name);c.filter.direction='desc';assert.deepEqual(c.filteredOfficers().map(o=>o.name),forward.reverse());
});
test('name normalization and clan filtering both match the two Tokugawa spellings',()=>{
 const {c}=fixture();c.filter.rank='U';c.filter.clan='徳川家';c.filter.q=' 德川 家康 ';assert.equal(c.filteredOfficers()[0].id,'of_b0616adde162');assert.equal(c.filteredOfficers().length,1);
});
test('ownership, highest-rank, skill and duty filters use actual game state',()=>{
 const {c,game}=fixture();const ids=roster.slice(30,34).map(o=>o.id);ids.forEach((id,i)=>game._grantOfficerVariant(id,['C','A','SS','U'][i]));game.state.army=[ids[0]];game.state.governors={farm:ids[1]};
 const own=game.state.officers.map(id=>game.officer(id));for(const [assignment,id] of [['army',ids[0]],['governor',ids[1]]]){const list=c.filterOfficerList(own,{...c.officerFilterDefaults(),assignment,ownership:'owned'},{rankMatches:true});assert.deepEqual(Array.from(list,x=>x.id),[id]);}
 const idle=c.filterOfficerList(own,{...c.officerFilterDefaults(),assignment:'idle'},{rankMatches:true});assert(!idle.some(o=>[ids[0],ids[1]].includes(o.id)));assert(idle.some(o=>o.id===ids[2]));
 const rank=game.officer(ids[3]).rank,skill=game.officer(ids[3]).skill,chosen=c.filterOfficerList(own,{...c.officerFilterDefaults(),rank,skill},{rankMatches:true});assert(chosen.some(o=>o.id===ids[3]));assert(chosen.every(o=>o.rank===rank&&o.skill===skill));
 c.filter.ownership='free';assert(c.filteredOfficers().every(o=>!game.ownsVariant(o.id,o.rank)));
});
test('archive, army and governor filters persist independently and reject invalid stored controls',()=>{
 const {c,game}=fixture(),before=JSON.stringify(game.state);c.updateOfficerFilter('archive','q','伊達');c.updateOfficerFilter('army','sort','valor');c.updateOfficerFilter('governor','direction','asc');const saved=JSON.parse(c.localStorage[c.officerPreferencesKey]);assert.equal(saved.archive.q,'伊達');assert.equal(saved.army.sort,'valor');assert.equal(saved.governor.sort,'politics');assert.equal(saved.governor.direction,'asc');assert.equal(saved.army.q,'');assert.equal(c.normalizeOfficerFilter(saved.governor,'governor').direction,'asc');const corrupt=c.normalizeOfficerFilter({q:'a'.repeat(200),sort:'__proto__',rank:'ZZ',skill:'<img>',direction:'reverse'});assert.equal(corrupt.q.length,80);assert.equal(corrupt.sort,'lead');assert.equal(corrupt.rank,'all');assert.equal(corrupt.skill,'all');assert.equal(corrupt.direction,'desc');assert.equal(JSON.stringify(game.state),before);c.localStorage.setItem=()=>{throw Error('no space');};assert.doesNotThrow(()=>c.saveOfficerPreferences());
});
test('selector rerenders retain target and filters, clamp empty pages, and escape search markup',()=>{
 const {c,modals}=fixture();c.choiceFilters.governor.q='<img src=x onerror=alert(1)>';c.pickOfficer('governor','farm',999);const view=modals.at(-1);assert.equal(view.context.target,'farm');assert.equal(c.choicePage,1);assert(view.body.includes('条件に合う家臣がいません'));assert(view.body.includes('&lt;img'));assert(!view.body.includes('<img src=x'));c.pickOfficer('governor','farm',c.choicePage);assert.equal(c.choiceFilters.governor.q,'<img src=x onerror=alert(1)>');assert.equal(modals.at(-1).context.target,'farm');
});
test('linked campaigns cannot summon through the local engine or spend local jade',()=>{
 const {c,game,saved}=fixture(),before=JSON.stringify(game.state);c.syncAccess.linked=true;const result=c.drawDurableOfficers(1);assert.equal(result.ok,false);assert.equal(JSON.stringify(game.state),before);assert.equal(saved.length,0);
});
for(const draws of [1,10])test(`${draws} summons save once before animation; duplicate taps, skip and late timer never reroll`,()=>{
 const {c,game,saved,modals,timers}=fixture();c.summonOfficers(draws);assert.equal(saved.length,1);assert.equal(game.state.stats.gachaDraws,draws);assert.equal(modals.at(-1).kind,'gacha-animation');assert(modals.at(-1).footer.includes('gacha-skip'));assert.equal(timers.size,1);const timer=[...timers.values()][0];assert.equal(timer.ms,3200);const after=JSON.stringify(game.state),results=c.gachaPresentation.result.results.map(x=>x.officerId+':'+x.rank).join(',');c.summonOfficers(draws);assert.equal(JSON.stringify(game.state),after);c.finishGachaPresentation();assert.equal(modals.at(-1).kind,'gacha-result');assert.equal(c.gachaPresentation.result.results.map(x=>x.officerId+':'+x.rank).join(','),results);c.finishGachaPresentation();timer.callback();c.summonOfficers(draws);assert.equal(JSON.stringify(game.state),after);assert.equal(saved.length,1);assert.equal(modals.filter(x=>x.kind==='gacha-result').length,1);assert.equal(timers.size,0);c.closeModal();assert.equal(c.gachaPresentation,null);
});
test('automatic completion and reduced motion both show the existing saved results',()=>{
 for(const reduced of [false,true]){const {c,game,modals,timers}=fixture({reduced});c.summonOfficers(1);const after=JSON.stringify(game.state);if(!reduced)[...timers.values()][0].callback();assert.equal(modals.at(-1).kind,'gacha-result');assert.equal(JSON.stringify(game.state),after);if(reduced){assert.equal(timers.size,0);assert.equal(modals.length,1);}}
});
test('save failure restores currency, roster, history and RNG with no animation',()=>{
 const {c,game,modals,timers}=fixture(),before=JSON.stringify(game.state);c.save=()=>false;c.summonOfficers(10);assert.equal(JSON.stringify(game.state),before);assert.equal(modals.length,0);assert.equal(timers.size,0);assert.equal(c.gachaDrawing,false);assert.equal(c.gachaPresentation,null);
});
test('navigation or identity changes retire timers without changing the saved rewards',()=>{
 const {c,game,modals,timers}=fixture();c.summonOfficers(1);const before=JSON.stringify(game.state),timer=[...timers.values()][0];c.closeModal();timer.callback();assert.equal(modals.length,1);assert.equal(JSON.stringify(game.state),before);c.summonOfficers(1);c.roleEpoch++;c.finishGachaPresentation();assert.equal(c.activeModal,'');assert.equal(c.gachaPresentation,null);assert.equal(modals.filter(x=>x.kind==='gacha-result').length,0);
});
test('summon outcomes sound once after the saved reveal and stay silent after leaving it',()=>{
 for(const reduced of [false,true]){
  const {c,timers}=fixture({reduced}),sounds=[];c.playNote=kind=>sounds.push(kind);c.summonOfficers(1);
  const timer=[...timers.values()][0];if(!reduced)assert.deepEqual(sounds,[]);
  c.finishGachaPresentation();timer?.callback();assert.deepEqual(sounds,['recruit']);
 }
 const {c,timers}=fixture(),sounds=[];c.playNote=kind=>sounds.push(kind);c.summonOfficers(1);
 const timer=[...timers.values()][0];c.closeModal();timer.callback();assert.deepEqual(sounds,[]);
 c.save=()=>false;c.summonOfficers(1);assert.deepEqual(sounds,['error']);
});
console.log(`${count} officer filtering and saved summon checks passed.`);
