'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const CREST='assets/branding/nabeshima-crest.webp',ID='u_saga_lord';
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

test('accepted public honors use fixed artwork and accessible labels ahead of the ordinary crest',()=>{
 const h=setup();h.avatar.observe({player:{id:ID,cityHonors:[award('castle_lord'),award('nabeshima'),award('nabeshima'),award('nagoya'),award('../nabeshima')]}});
 const html=h.api.slot(ID);
 assert.equal((html.match(/data-city-honor="nabeshima"/g)||[]).length,1);
 assert(html.includes('src="'+CREST+'"'));assert(html.includes('alt="鍋島家 杏葉紋"'));assert(html.includes('title="鍋島家 杏葉紋"'));
 assert(html.includes('decoding="async" loading="lazy"'));assert(html.includes('width="32" height="32"'));
 assert(html.indexOf(CREST)<html.indexOf('castle-lord-crest.svg'));
 assert(html.includes('assets/city-honors/nagoya-v1.webp'));
 assert.equal(h.api.text(ID),'鍋島家 杏葉紋・城主の紋章・名古屋城の城主');
 assert.doesNotMatch(html,/untrusted|<img src=x>|\.\.\/nabeshima/);
 assert(!h.api.slot('u_same_name').includes(CREST));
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
