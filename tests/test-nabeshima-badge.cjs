'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const CREST='assets/branding/nabeshima-crest-v2.webp',OLD_CREST='assets/branding/nabeshima-crest.webp',ID='u_saga_lord';
const award=id=>({id,cityName:'<img src=x>',title:'untrusted'});
function setup(){
 const nodes=[],listeners=new Map();
 const document={addEventListener:(event,callback)=>listeners.set(event,callback),querySelectorAll:selector=>selector==='[data-city-honors-player]'?nodes:[]};
 const scope={document,URL,console};scope.window=scope;vm.createContext(scope);vm.runInContext(read('avatar.js'),scope);
 return {scope,nodes,listeners,api:scope.SengokuCityHonors,avatar:scope.SengokuAvatar};
}
let count=0;
function test(name,run){run();count++;console.log('PASS '+name);}

test('a matching name, Saga castle, local save or direct markup cannot grant the family crest',()=>{
 const h=setup(),forged={id:ID,name:'鍋島',homeCastleId:'saga',clan:'鍋島家',cityHonors:[award('nabeshima')]};
 assert(!h.api.slot(forged).includes(CREST));
 h.avatar.observe({save:{state:forged},state:forged,appearance:forged,entitlements:forged});
 assert.equal(h.api.resolve(ID).length,0);
 h.avatar.observe({player:{id:ID,name:'鍋島',homeCastleId:'saga'}});
 assert(!h.api.slot(ID).includes(CREST));
});

test('mixed old public honors are replaced by one redesigned family crest with accessible labels',()=>{
 const h=setup();h.avatar.observe({player:{id:ID,cityHonors:[award('castle_lord'),award('nabeshima'),award('nabeshima'),award('nagoya'),award('../nabeshima')]}});
 const html=h.api.slot(ID);
 assert.equal((html.match(/data-city-honor="nabeshima"/g)||[]).length,1);
 assert(html.includes('src="'+CREST+'"'));assert(html.includes('alt="鍋島家 杏葉紋"'));assert(html.includes('title="鍋島家 杏葉紋"'));
 assert(html.includes('decoding="async" loading="lazy"'));assert(html.includes('width="32" height="32"'));
 assert.equal((html.match(/data-city-honor=/g)||[]).length,1);
 assert(!html.includes('castle-lord-crest.svg'));assert(!html.includes('assets/city-honors/nagoya-v1.webp'));assert(!html.includes(OLD_CREST));
 assert.equal(h.api.text(ID),'鍋島家 杏葉紋');
 assert.equal(h.api.resolve(ID).map(row=>row.id).join(','),'nabeshima');
 assert.doesNotMatch(html,/untrusted|<img src=x>|\.\.\/nabeshima/);
 assert(!h.api.slot('u_same_name').includes(CREST));
});

test('refresh replaces old badges in every name slot while other players retain their honors',()=>{
 const h=setup(),other='u_other_lord';
 h.avatar.observe({players:[{id:ID,cityHonors:[award('castle_lord'),award('nabeshima'),award('nagoya')]},{id:other,cityHonors:[award('castle_lord'),award('nagoya')]}]});
 const old='<span data-city-honor="nabeshima"><img src="'+OLD_CREST+'"></span><span data-city-honor="castle_lord"><img src="assets/branding/castle-lord-crest.svg"></span>';
 for(const cityId of ['', 'saga','nagoya','inuyama'])for(const compact of [false,true]){
  const html=h.api.slot(ID,{cityId,compact});
  assert(html.includes(CREST));assert.equal((html.match(/data-city-honor=/g)||[]).length,1);
  let inner=old,writes=0;
  const node={dataset:{cityHonorsPlayer:ID,cityHonorsCity:cityId,cityHonorsCompact:String(compact),cityHonorsKey:'nabeshima,castle_lord,nagoya'},get innerHTML(){return inner;},set innerHTML(value){inner=value;writes++;},get writes(){return writes;}};
  h.nodes.push(node);
 }
 const ordinary=h.api.slot(other);assert(ordinary.includes('castle-lord-crest.svg'));assert(ordinary.includes('assets/city-honors/nagoya-v1.webp'));assert(!ordinary.includes(CREST));
 assert.equal((ordinary.match(/data-city-honor=/g)||[]).length,2);assert.equal(h.api.text(other),'城主の紋章・名古屋城の城主');
 h.api.refresh();
 for(const node of h.nodes){assert.equal(node.writes,1);assert(node.innerHTML.includes(CREST));assert(!node.innerHTML.includes(OLD_CREST));assert(!node.innerHTML.includes('castle-lord-crest.svg'));assert.equal((node.innerHTML.match(/data-city-honor=/g)||[]).length,1);}
 h.avatar.observe({id:ID,cityHonors:[award('nabeshima'),award('castle_lord'),award('osaka')]});
 for(const node of h.nodes)assert.equal(node.writes,1,'another mixed response must not restore or repaint obsolete badges');
 assert.equal(h.api.slot(other),ordinary);
});

test('an existing single old crest refreshes once when only its artwork changes',()=>{
 const h=setup();h.avatar.observe({id:ID,cityHonors:[award('nabeshima')]});
 for(const compact of [false,true]){
  let inner='<span data-city-honor="nabeshima"><img src="'+OLD_CREST+'"></span>',writes=0;
  const node={dataset:{cityHonorsPlayer:ID,cityHonorsCompact:String(compact),cityHonorsKey:'nabeshima'},get innerHTML(){return inner;},set innerHTML(value){inner=value;writes++;},get writes(){return writes;}};
  h.nodes.push(node);
 }
 h.api.refresh();
 for(const node of h.nodes){
  assert.equal(node.writes,1);assert(node.innerHTML.includes(CREST));assert(!node.innerHTML.includes(OLD_CREST));assert.equal((node.innerHTML.match(/data-city-honor=/g)||[]).length,1);
  const markup=h.api.slot(ID,{compact:node.dataset.cityHonorsCompact==='true'}),key=/data-city-honors-key="([^"]*)"/.exec(markup)[1];
  assert.notEqual(key,'nabeshima');assert.equal(node.dataset.cityHonorsKey,key,'new slots and refreshed slots share the same artwork revision');
 }
 h.api.refresh();h.avatar.observe({id:ID,cityHonors:[award('nabeshima')]});
 for(const node of h.nodes)assert.equal(node.writes,1,'unchanged artwork does not repaint after migration');
});

test('Saga and compact castle markers retain the family crest and clear it on a newer revocation',()=>{
 const h=setup();h.avatar.observe({id:ID,cityHonors:[award('castle_lord'),award('nabeshima'),award('nagoya')]});
 for(const cityId of ['saga','nagoya','inuyama']){
  const html=h.api.slot(ID,{cityId,compact:true});
  assert(html.includes(CREST));assert.equal((html.match(/data-city-honor=/g)||[]).length,1);
 }
 let writes=0,inner='';
 const node={dataset:{cityHonorsPlayer:ID,cityHonorsCity:'saga',cityHonorsCompact:'true',cityHonorsKey:''},get innerHTML(){return inner;},set innerHTML(value){inner=value;writes++;}};
 h.nodes.push(node);h.api.refresh();assert(inner.includes(CREST));assert.equal(writes,1);
 h.avatar.observe({id:ID,cityHonors:[award('nabeshima'),award('castle_lord')]});assert.equal(writes,1,'unchanged compact artwork is not repainted');
 const old=h.avatar.beginRequest(),recent=h.avatar.beginRequest();
 h.avatar.observe({id:ID,cityHonors:[award('castle_lord')]},{requestSequence:recent});
 assert(!inner.includes(CREST));assert(inner.includes('castle-lord-crest.svg'));
 h.avatar.observe({id:ID,cityHonors:[award('nabeshima')]},{requestSequence:old});assert(!inner.includes(CREST));
});

test('public field identity places the family crest between the portrait and lord name',()=>{
 const h=setup();h.scope.SengokuPremiumRuntime={nameMarkup:name=>'<b>'+name+'</b>'};
 vm.runInContext(read('field.js'),h.scope);
 h.avatar.observe({player:{id:ID,name:'鍋島',cityHonors:[award('nabeshima'),award('castle_lord')]}});
 const person={playerId:ID,name:'鍋島',homeCastleId:'saga',homeCastleName:'佐賀城',level:10,defenseTroops:1000};
 const row=h.scope.SengokuField.publicRow(person);
 assert(row.indexOf('data-player-avatar')<row.indexOf(CREST));assert(row.indexOf(CREST)<row.indexOf('data-premium-player'));
 assert.equal((row.match(/data-city-honor=/g)||[]).length,1);assert(!row.includes('castle-lord-crest.svg'));assert(!row.includes(OLD_CREST));
 const marker=h.scope.SengokuField.castleAppearance(person,{marker:true});
 assert(marker.includes(CREST));assert(!marker.includes('castle-lord-crest.svg'));
 let role='',label='';
 const image={alt:'鍋島家 杏葉紋',matches:selector=>selector==='.city-honor img',parentElement:{setAttribute:(key,value)=>{if(key==='role')role=value;if(key==='aria-label')label=value;}}};
 h.listeners.get('error')({target:image});assert.equal(image.hidden,true);assert.equal(role,'img');assert.equal(label,'鍋島家 杏葉紋');
});

test('the deployed badge remains a small static transparent WebP',()=>{
 const bytes=fs.readFileSync(path.join(__dirname,'..',CREST));
 assert(bytes.length<16*1024);assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');
 assert.equal(bytes.toString('ascii',12,16),'VP8X');
 assert(bytes[20]&0x10,'the artwork retains its alpha channel');assert.equal(bytes[20]&0x02,0,'the badge is not animated');
 assert.equal(bytes.readUIntLE(24,3)+1,128);assert.equal(bytes.readUIntLE(27,3)+1,128);
});
console.log(`${count} Nabeshima family badge checks passed; synthetic identities only.`);
