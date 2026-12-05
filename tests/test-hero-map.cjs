'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Hero=require('../hero-model.js'),source=fs.readFileSync(require.resolve('../hero-map.js'),'utf8');
function load(){const scope={module:{exports:{}},SengokuHero:Hero};vm.runInNewContext(source,scope);return scope.module.exports;}
const makeHero=(extra={})=>({name:'黒羽',role:'samurai',palette:'indigo',face:1,level:3,equipment:{weapon:'weapon_01',head:'head_01',upper:'upper_01',lower:'lower_01',feet:'feet_01'},upgrades:{},deployment:{surface:'map',castleId:'edo'},...extra});
const row=(id,extra={})=>({...makeHero(),playerId:id,playerName:'領主 '+id,...extra});
let tests=0;function test(name,run){run();tests++;console.log('PASS '+name);}

function fixture(){
  const api=load(),metrics={html:0,style:0,hidden:0,attributes:0,projections:0};
  class Element{
    constructor(document,tag){this.ownerDocument=document;this.tagName=tag;this.children=[];this.listeners=new Map();this.attributes=new Map();this.htmlWrites=0;this.transformWrites=0;this._classes=new Set();this._hidden=false;this.style={};
      Object.defineProperty(this.style,'transform',{get:()=>this.lastTransform?.replace(',',', ')||'',set:value=>{this.lastTransform=value;this.transformWrites++;metrics.style++;}});
      this.classList={toggle:(name,on)=>{if(on)this._classes.add(name);else this._classes.delete(name);},contains:name=>this._classes.has(name)};
    }
    set innerHTML(value){this.htmlSource=value;this.htmlWrites++;metrics.html++;}
    // A browser can reserialize supplied markup between updates.
    get innerHTML(){return(this.htmlSource||'').replaceAll('/>','></normalized>');}
    set hidden(value){this._hidden=value;metrics.hidden++;}get hidden(){return this._hidden;}
    setAttribute(name,value){this.attributes.set(name,String(value));metrics.attributes++;}getAttribute(name){return this.attributes.get(name)||null;}
    addEventListener(name,fn){if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name).add(fn);}
    removeEventListener(name,fn){this.listeners.get(name)?.delete(fn);}
    appendChild(node){this.children.push(node);node.parentNode=this;}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);this.parentNode=null;}
    fire(type){let stopped=0;const event={type,stopPropagation(){stopped++;}};for(const fn of this.listeners.get(type)||[])fn(event);return stopped;}
  }
  const document={createElement(tag){return new Element(document,tag);}},host=document.createElement('div'),selection=[];
  const map=api.mount(host,{project:(lon,lat)=>{metrics.projections++;return[lon*10,lat*10];},onSelect:hero=>selection.push(hero)});
  const layer=host.children[0],view={x:0,y:0,width:1000,height:1000};
  return{api,map,host,layer,metrics,selection,view,buttons:()=>layer.children,render:()=>map.render(view,1000,1000)};
}

test('public normalization bounds values, drops private fields, and rejects invalid deployments',()=>{
  const api=load();
  for(const raw of [null,[],{},makeHero({name:''}),makeHero({role:'admin'}),makeHero({level:NaN}),makeHero({level:2.5}),makeHero({level:101}),makeHero({deployment:0}),makeHero({deployment:[]}),makeHero({deployment:{surface:'world',castleId:'edo'}}),makeHero({deployment:{surface:'map',castleId:'__proto__'}})])assert.equal(api.normalize(raw),null);
  const raw=makeHero({name:'a'.repeat(100),palette:'__proto__',face:999,equipment:{weapon:'bad" onclick="alert(1)',head:'head_01'},upgrades:{head:999,feet:NaN},inventory:{secret:10},resources:{gold:999999}}),normalized=api.normalize(raw);
  assert.equal(normalized.name.length,48);assert.equal(normalized.palette,'indigo');assert.equal(normalized.face,3);assert.equal(normalized.equipment.weapon,undefined);assert.equal(normalized.equipment.head,'head_01');assert.equal(normalized.upgrades.head,30);assert.equal(normalized.upgrades.feet,0);
  assert.equal(normalized.inventory,undefined);assert.equal(normalized.resources,undefined);assert.notEqual(normalized.equipment,raw.equipment);
  const legacy=api.normalize(makeHero({role:'samurai'}));
  assert.equal(legacy.role,'samurai');
  const compatible=api.normalize(makeHero({role:'samurai',modelKind:'court'}));
  assert.equal(compatible.role,'court');
  assert(api.badge(compatible).includes('/court-sortie.webp'));
  assert.deepEqual(compatible,api.normalize(makeHero({role:'court'})));
  for(const role of ['joko','hoo'])assert.equal(api.normalize(makeHero({role,modelKind:'court'})).role,role);
  assert.equal(api.normalize(makeHero({role:'samurai',modelKind:'unknown'})).role,'samurai');
  const ordinary=api.normalize(makeHero({role:'samurai',modelKind:'retired-emperor'}));
  assert(api.badge(ordinary).includes('/samurai-sortie.webp'),'A model hint cannot grant the retired emperor appearance');
  const tokugawa=api.normalize(makeHero({role:'samurai',modelKind:'tokugawa',equipment:{weapon:'muramasa'}}));
  assert(api.badge(tokugawa).includes('/tokugawa-sortie.webp'));
  assert.equal(tokugawa.equipment.weapon,'muramasa');
  const nabeshima=api.normalize(makeHero({role:'samurai',modelKind:'nabeshima'}));
  assert(api.badge(nabeshima).includes('/nabeshima-sortie.webp'));
  assert(!api.badge(nabeshima).includes('.glb'));
  assert.equal(nabeshima.inventory,undefined);
});
test('formation troop counts are bounded public data and update a marker without recreating it',()=>{
  const f=fixture();
  assert.equal(f.api.normalize(makeHero()).troops,0);
  for(const value of [-1,1.5,Infinity,'5000'])assert.equal(f.api.normalize(makeHero({troops:value})).troops,0);
  assert.equal(f.api.normalize(makeHero({troops:100000001})).troops,100000000);
  f.map.update({heroes:[row('own',{troops:1200})],coordinates:{edo:[10,20]}});f.render();
  const marker=f.buttons()[0];assert(marker.htmlSource.includes('兵士 1,200人'));assert.match(marker.getAttribute('aria-label'),/兵士1,200人/);assert.match(marker.title,/兵士1,200人/);
  f.map.update({heroes:[row('own',{troops:700})]});f.render();assert.equal(f.buttons()[0],marker);assert(marker.htmlSource.includes('兵士 700人'));marker.fire('click');assert.equal(f.selection.at(-1).troops,700);
  const before={...f.metrics};f.map.update({heroes:[row('own',{troops:700})]});f.render();assert.deepEqual(f.metrics,before);f.map.destroy();
});
test('local map summaries derive the imperial role from authenticated runtime and keep private save data intact',()=>{
  const api=load(),state={hero:Hero.create({name:'後鳥羽院'},'joko').hero,castles:{edo:{}},turn:0,realtime:{elapsed:0}};
  state.hero.deployment={surface:'field',castleId:'edo',startedElapsedMs:0};state.hero.role='hoo';
  const game={state,isSecondaryOperator:true},before=JSON.stringify(state),summary=api.fromGame(game,'field');
  assert.equal(summary.role,'joko');assert.equal(summary.equipment.weapon,'kusanagi');assert.equal(summary.isSelf,true);assert.equal(summary.playerId,'self');assert.equal(summary.playerName,'あなた');assert.equal(summary.inventory,undefined);assert.equal(api.fromGame(game,'map'),null);assert.equal(JSON.stringify(state),before);
  game.isSecondaryOperator=false;assert.equal(api.fromGame(game,'field').role,'samurai');assert.notEqual(api.fromGame(game,'field').equipment.weapon,'kusanagi');assert.equal(JSON.stringify(state),before,'A public read cannot rewrite the save.');
  game.isSento=true;assert.equal(api.fromGame(game,'field').role,'court');game.isCloisteredEmperor=true;assert.equal(api.fromGame(game,'field').role,'hoo');
});
test('campaign and shared-field markers select the full figure for each deployed model',()=>{
  const models=[
    ['samurai',undefined,'samurai'],['court',undefined,'court'],['hoo',undefined,'cloistered-emperor'],
    ['joko',undefined,'retired-emperor'],['tokugawa',undefined,'tokugawa'],
    ['samurai','court','court'],['samurai','tokugawa','tokugawa'],['samurai','nabeshima','nabeshima'],['nabeshima',undefined,'nabeshima']
  ];
  for(const surface of ['map','field']){
    const f=fixture();
    f.map.update({coordinates:{edo:[10,20]},heroes:models.map(([role,modelKind],index)=>
      row('player-'+index,{role,modelKind,isSelf:index===0,deployment:{surface,castleId:'edo'}}))});
    f.render();
    models.forEach(([, ,model],index)=>{
      const marker=f.buttons()[index];
      assert(marker.htmlSource.includes('assets/heroes/models/'+model+'-sortie.webp'));
      assert(marker.htmlSource.includes('width="128" height="192"'));
      assert.equal(marker.fire('click'),1);
      assert.equal(f.selection.at(-1).deployment.surface,surface);
    });
    f.map.destroy();
  }
});
test('sortie images use only local model artwork and safely escape their surrounding attributes',()=>{
  const api=load();
  const image=api.badge(makeHero({thumbnail:'https://external.example/avatar',modelKind:'../other'}));
  assert(!image.includes('external.example'));assert(!image.includes('../other'));assert(!image.includes('.glb'));
  const html=api.badge(makeHero({role:'samurai" onmouseover="alert(1)'}),{className:'" onclick="alert(1)'});
  assert(!html.includes(' onclick="'));assert(!html.includes(' onmouseover="'));assert(html.includes('&quot;'));
});
test('identical data and normalized browser markup preserve DOM, while only changed characters repaint',()=>{
  const f=fixture(),heroes=[row('one'),row('two',{face:2})],coordinates=[{id:'edo',lon:10,lat:20}];
  f.map.update({heroes,coordinates});f.render();assert.equal(f.buttons().length,2);assert.equal(f.metrics.projections,1,'Characters sharing a castle project that position once.');
  const a=f.buttons()[0],b=f.buttons()[1],before={...f.metrics};
  for(let i=0;i<10;i++){f.map.update({heroes,coordinates});f.render();}
  assert.deepEqual(f.metrics,before,'Identical array inputs perform no DOM writes or projections.');
  f.map.update({heroes:[{...heroes[0],level:4},heroes[1]],coordinates:coordinates.map(p=>({...p}))});f.render();assert.equal(a.htmlWrites,2);assert.equal(b.htmlWrites,1,'An unchanged marker is not rewritten after markup normalization.');assert.equal(f.metrics.projections,1);
  f.map.update({heroes:[{...heroes[0],level:4,role:'court'},heroes[1]],coordinates});f.render();
  assert.equal(a.htmlWrites,3);assert.equal(b.htmlWrites,1);assert(a.htmlSource.includes('/court-sortie.webp'));
  f.map.destroy();
});
test('projection, panning, resizing and in-place coordinate changes keep correct bounded marker positions',()=>{
  const f=fixture(),heroes=[row('own',{isSelf:true}),row('other')],coordinates=[{id:'edo',lon:10,lat:20}];
  f.map.update({heroes,coordinates});f.render();const [a,b]=f.buttons();assert.equal(a.lastTransform,'translate(138px,165px)');assert.equal(b.lastTransform,'translate(184px,165px)');assert.equal(a.hidden,false);assert(a.classList.contains('is-self'));
  f.map.render({...f.view,x:20,y:30},1000,1000);assert.equal(a.lastTransform,'translate(118px,135px)');assert.equal(f.metrics.projections,1,'Camera movement never reprojects fixed geographic coordinates.');
  f.map.render(f.view,500,500);assert.equal(a.lastTransform,'translate(88px,65px)');
  coordinates[0].lon=12;f.map.update({coordinates});f.render();assert.equal(a.lastTransform,'translate(158px,165px)');assert.equal(f.metrics.projections,2,'Mutating the same coordinate array updates the projection.');
  const repeated={...f.metrics};f.map.update({coordinates:[{...coordinates[0]}]});f.render();assert.deepEqual(f.metrics,repeated,'A fresh array with equal coordinates preserves the geometry cache.');
  const object={edo:[13,21]};f.map.update({coordinates:object});f.render();assert.equal(a.lastTransform,'translate(168px,175px)');object.edo[0]=14;f.map.update({coordinates:object});f.render();assert.equal(a.lastTransform,'translate(178px,175px)');
  f.map.update({coordinates:{edo:{longitude:15,latitude:22}}});f.render();assert.equal(a.lastTransform,'translate(188px,185px)');
  f.map.render({...f.view,x:100000},1000,1000);assert(a.hidden);f.render();assert(!a.hidden);
  f.map.render({...f.view,width:0},1000,1000);assert(a.hidden);assert(!/Infinity|NaN/.test(a.lastTransform));f.render();assert(!a.hidden);
  f.map.update({coordinates:{}});f.render();assert(a.hidden);f.map.update({coordinates:{edo:[10,20]}});f.render();assert(!a.hidden);
  f.map.destroy();
});
test('duplicate players and page caps retain the owner, update click delivery, and dispose every callback',()=>{
  const f=fixture(),remote=Array.from({length:90},(_,i)=>row('p'+i)),own=row('p89',{isSelf:true,name:'本人'});
  f.map.update({heroes:[...remote,own],coordinates:{edo:[10,20]}});f.render();assert.equal(f.buttons().length,64);const owner=f.buttons()[0];assert(owner.classList.contains('is-self'));assert(owner.title.includes('本人'));
  assert.equal(owner.fire('pointerdown'),1);assert.equal(owner.fire('click'),1);assert.equal(f.selection.length,1);assert.equal(f.selection[0].name,'本人');
  const replacement=[];f.map.update({onSelect:hero=>replacement.push(hero)});owner.fire('click');assert.equal(f.selection.length,1);assert.equal(replacement.length,1);
  f.map.update({heroes:[{...own,level:9,name:'改名'}]});f.render();assert.equal(f.buttons().length,1);assert.equal(f.buttons()[0],owner);owner.fire('click');assert.equal(replacement[1].name,'改名');assert.equal(replacement[1].level,9);
  const count=replacement.length;f.map.update({onSelect:null});owner.fire('click');assert.equal(replacement.length,count);
  f.map.update({heroes:[]});assert.equal(f.buttons().length,0);assert.equal(owner.fire('click'),0,'Removed markers do not retain event handlers.');
  f.map.update({heroes:[own]});f.render();const last=f.buttons()[0];f.map.destroy();assert.equal(f.host.children.length,0);assert.equal(last.fire('click'),0);const final={...f.metrics};
  f.map.update({heroes:remote});f.render();f.map.destroy();assert.deepEqual(f.metrics,final,'Destroyed layers ignore later data updates.');
});
test('a missing coordinate, unsafe label or failed projection cannot create an invalid DOM position',()=>{
  const f=fixture(),unsafe=row('safe',{name:'<img src=x onerror=alert(1)>',playerName:'<script>領主</script>'});
  f.map.update({heroes:[unsafe],coordinates:{edo:[Infinity,20]}});f.render();const node=f.buttons()[0];assert(node.hidden);assert.equal(node.lastTransform,undefined);assert(node.htmlSource.includes('&lt;img'));assert(!node.htmlSource.includes('<img src=x'));assert.equal(node.getAttribute('aria-label'),'<script>領主</script>の<img src=x onerror=alert(1)> レベル3 兵士0人');
  f.map.destroy();
  const other=fixture(),failed=other.api.mount(other.host,{project(){throw Error('No geographic projection');}});assert.doesNotThrow(()=>{failed.update({heroes:[row('a')],coordinates:{edo:[10,20]}});failed.render(other.view,1000,1000);});failed.destroy();other.map.destroy();
});
console.log(`${tests} character map behavior groups passed.`);
