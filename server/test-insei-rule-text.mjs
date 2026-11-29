import assert from 'node:assert/strict';
import { interpretInseiRuleText as interpret, INSEI_RULE_TEXT_FIELDS as fields } from './insei-rule-text.js';

const normal=()=>({production:{gold:0,rice:0,wood:0,stone:0},constructionCostPercent:0,researchCostPercent:0,recruitCostPercent:0});
const active=()=>({production:{gold:10,rice:20,wood:30,stone:40},constructionCostPercent:10,researchCostPercent:-40,recruitCostPercent:20});
const value=(effects,field)=>field.startsWith('production.')?effects.production[field.slice(11)]:effects[field];
let groups=0,cases=0;
function plan(text,base=normal()){
 const prior=structuredClone(base),result=interpret(text,base);cases++;
 assert.deepEqual(base,prior,'the current rule must never be mutated');
 assert.equal(result.normalizedText,typeof text==='string'?text.replace(/\r\n?/g,'\n').trim():'');
 assert.equal(result.text,result.normalizedText);
 assert.ok(result.summary.length>0&&result.summary.length<=1200);
 assert.equal(result.effectLabels.length,7);
 assert.ok(result.effectLabels.every(label=>typeof label==='string'&&label.length<=160));
 assert.ok(result.unresolved.length<=32&&result.unresolved.every(item=>typeof item==='string'&&item.length<=600));
 assert.equal(new Set(result.changes.map(change=>change.field)).size,result.changes.length);
 for(const field of fields)assert.ok(Number.isSafeInteger(value(result.effects,field))&&value(result.effects,field)>=-100&&value(result.effects,field)<=10000);
 for(const change of result.changes){
  assert.ok(fields.includes(change.field));
  assert.equal(change.to,value(result.effects,change.field));
  assert.notEqual(change.from,change.to);
  assert.ok(change.source.length>0&&Array.from(change.source).length<=4000);
 }
 assert.equal(result.canApply,result.changes.length>0&&result.unresolved.length===0);
 return result;
}
function accepts(text,expected,base=normal()){
 const result=plan(text,base);assert.equal(result.canApply,true,text+'\n'+result.unresolved.join('\n'));
 for(const[field,wanted]of Object.entries(expected))assert.equal(value(result.effects,field),wanted,text+' / '+field);
 return result;
}
function rejects(text,pattern,base=normal()){
 const result=plan(text,base);assert.equal(result.canApply,false,text);
 if(pattern)assert.match(result.unresolved.join('\n'),pattern,text);
 return result;
}
function test(name,run){run();groups++;console.log('ok '+groups+' - '+name);}

test('free prose combines supported instructions and preserves unspecified effects',()=>{
 const base=active(),result=accepts('金銭生産を2倍にする。建設費を半額にする。募兵費を無料にする。',{'production.gold':100,constructionCostPercent:-50,recruitCostPercent:-100},base);
 assert.equal(result.effects.researchCostPercent,-40);
 assert.deepEqual(result.effects.production,{gold:100,rice:20,wood:30,stone:40});
 assert.deepEqual(result.changes.map(change=>change.field),['production.gold','constructionCostPercent','recruitCostPercent']);
 accepts('兵糧生産を30%増やす。研究費を無料にする。',{'production.rice':30,researchCostPercent:-100});
 accepts('金銭生産を2倍にして研究費を無料にする',{'production.gold':100,researchCostPercent:-100});
 accepts('金銭生産を2倍にして、研究費を無料にしてください。よろしくお願いします。',{'production.gold':100,researchCostPercent:-100});
});
test('construction, research and recruitment are independent targets',()=>{
 const result=accepts('研究費を無料にする。',{researchCostPercent:-100},active());
 assert.equal(result.effects.constructionCostPercent,10);
 assert.equal(result.effects.recruitCostPercent,20);
 accepts('普請・研究費を2割減らす。',{constructionCostPercent:-20,researchCostPercent:-20});
 accepts('兵士の募集費用を半額にしてください。',{recruitCostPercent:-50});
 const legacy={production:{gold:10,rice:0,wood:0,stone:0},constructionCostPercent:-25,recruitCostPercent:0};
 assert.equal(accepts('金銭生産を2倍にする。',{'production.gold':100},legacy).effects.researchCostPercent,-25);
});
test('shared lists and all resource instructions apply the same percentage',()=>{
 accepts('金銭、兵糧、木材、石材の生産を2倍にする。',Object.fromEntries(fields.slice(0,4).map(field=>[field,100])));
 accepts('全資源の生産量を10%上げてください。',Object.fromEntries(fields.slice(0,4).map(field=>[field,10])));
 accepts('資源の生産を20%増やす。',Object.fromEntries(fields.slice(0,4).map(field=>[field,20])));
 accepts('金銭と兵糧の生産を1.5倍にする。',{'production.gold':50,'production.rice':50});
 accepts('資材の生産を半分にする。',{'production.wood':-50,'production.stone':-50});
});
test('absolute final percentages differ from signed changes',()=>{
 for(const[text,expected]of [['金銭生産を30%にする。',-70],['金銭生産を30%増やす。',30],['金銭生産を30%減らす。',-30],['金銭生産を+30%にする。',30],['金銭生産を-30%にする。',-30],['金銭生産を50%に減らす。',-50],['金銭生産を130%に増やす。',30],['金銭生産を30%増',30],['金銭生産を50%減',-50]])accepts(text,{'production.gold':expected});
 rejects('金銭生産を30%。',/不明/);
});
test('decimal multipliers and Japanese ratio numerals convert exactly',()=>{
 for(const[text,expected]of [['金銭生産を1.5倍にする。',50],['金銭生産を0.5倍にする。',-50],['金銭生産を一・五倍にする。',null],['金銭生産を一点五倍にする。',50],['金銭生産を二十パーセント増やす。',20],['金銭生産を二割五分増やす。',25],['金銭生産を2.5割増やす。',25],['建設費を二割五分引きにする。',-25],['建設費を30%引きにする。',-30],['研究費を-2割5分にする。',-25]]){
  if(expected===null){rejects(text);continue;}
  accepts(text,{[text.startsWith('建設')?'constructionCostPercent':text.startsWith('研究')?'researchCostPercent':'production.gold']:expected});
 }
 rejects('金銭生産を1.005倍にする。',/整数/);
 rejects('建設費を2割15分引きにする。',/0〜9/);
 rejects('金銭生産を2倍増やす。',/曖昧|数値/);
});
test('NFKC analysis leaves the quoted original intact',()=>{
 const raw='  金銭生産を１．５倍にする。\r\n研究費を５０％減らす。\r  ';
 const result=accepts(raw,{'production.gold':50,researchCostPercent:-50});
 assert.equal(result.normalizedText,'金銭生産を１．５倍にする。\n研究費を５０％減らす。');
 accepts('金銭生産を＋２０％にする。',{'production.gold':20});
 accepts('研究費を−３０％にする。',{researchCostPercent:-30});
 accepts('金銭生産を10,000%増やす。',{'production.gold':10000});
});
test('explicit current basis composes with the active effect for all operations',()=>{
 const base=active();
 for(const text of ['研究費を現在から半分にする','現在の研究費から50%減らす','研究費を今の半分にする','研究費を現在の50%にする','研究費を現状より50%減らす','研究費を現在比50%減らす','現在の研究費を半額にする'])accepts(text,{researchCostPercent:-70},base);
 accepts('研究費を今の3割にする。',{researchCostPercent:-82},base);
 accepts('研究費を現在比-2割5分にする。',{researchCostPercent:-55},base);
 accepts('現在の金銭生産を30%増やす。',{'production.gold':43},base);
 accepts('金銭生産を現在比2倍にする。',{'production.gold':120},base);
 accepts('金銭生産を今の倍増にする。',{'production.gold':120},base);
 accepts('研究費を現在から無料にする。',{researchCostPercent:-100},base);
 rejects('金銭生産を現在比1.01倍にする。',/小数/,base);
 rejects('金銭生産を現在比かつ通常比30%増やす。',/基準/,base);
});
test('ordinary and usual basis instructions are not compounded',()=>{
 for(const text of ['研究費を半分にする','研究費を50%減らす','研究費を通常比50%減らす','研究費を通常から50%減らす'])accepts(text,{researchCostPercent:-50},active());
 accepts('金銭生産を通常比30%増やす。',{'production.gold':30},active());
});
test('opposing lexical directions and signs never silently reverse',()=>{
 for(const text of ['金銭生産を+30%減らす。','金銭生産を-30%増やす。','金銭生産を0.5倍に増やす。','金銭生産を2倍に減らす。','金銭生産を30%に増やす。','金銭生産を130%に減らす。','研究費を半額に増やす。','金銭生産を倍増に減らす。','研究費を無料に増やす。','金銭生産を30%増やして減らす。'])rejects(text,/方向|増加と減少/);
});
test('negation blocks changes while explicit unchanged instructions are kept',()=>{
 for(const text of ['金銭生産を30%増やさない。','研究費を半分にしない。','研究費を無料にはしません。','金銭生産を2倍にするのをやめる。','金銭生産を増やさず30%減らす。','天下令を解除しない。'])rejects(text);
 const result=accepts('金銭生産は変更しない。研究費を無料にする。',{researchCostPercent:-100},active());
 assert.equal(result.effects.production.gold,10);
 rejects('金銭生産は変更しない。',/同じ/,active());
});
test('conflicting target values cannot be applied as a partial plan',()=>{
 rejects('金銭生産を20%増やす。金銭生産を30%増やす。',/異なる値/);
 const result=rejects('金銭生産を20%増やす。金銭生産を30%増やす。研究費を無料にする。',/異なる値/);
 assert.equal(result.effects.production.gold,0);
 assert.equal(result.effects.researchCostPercent,-100);
 accepts('金銭生産を20%増やす。金銭生産を20%増やす。',{'production.gold':20});
 rejects('金銭生産を20%増やし30%減らす。');
 rejects('研究費を半分か無料にする。');
 for(const text of ['研究費を半減して通常に戻す。','金銭生産を2倍にして通常に戻す。','金銭生産はそのまま2倍。','金銭生産を維持して30%増やす。'])rejects(text,/重なっています/);
});
test('explicit reset covers all fields and can precede a new specific rule',()=>{
 for(const text of ['天下令を解除して通常に戻す。','全て通常に戻す。','すべての補正を解除する。']){
  const result=accepts(text,Object.fromEntries(fields.map(field=>[field,0])),active());assert.deepEqual(result.effects,normal());
 }
 const result=accepts('全て通常に戻して研究費を半額にする。',{researchCostPercent:-50},active());
 assert.deepEqual(result.effects.production,normal().production);
 const partial=accepts('研究費を通常に戻す。',{researchCostPercent:0},active());
 assert.equal(partial.effects.constructionCostPercent,10);
 accepts('研究費を通常どおりにする。',{researchCostPercent:0},active());
 rejects('天下令を解除して通常に戻す。',/同じ/);
});
test('unknown, scoped and external instructions block the whole proposal',()=>{
 for(const suffix of ['課金を無料にする。','全員をBANする。','特定の城だけ無料にする。','明日まで適用する。','税金を徴収する。','所持金を配布する。','研究時間を半分にする。','京都御所だけに適用する。','研究費が100以下なら無料にする。','好きな音楽を流す。','<script>alert(1)</script>','APIを実行する。','建設費または研究費を半額にする。']){
  const result=rejects('金銭生産を2倍にする。'+suffix);
  assert.ok(result.unresolved.length>0);
 }
});
test('missing targets, amounts and unsupported tail clauses are never omitted',()=>{
 for(const suffix of ['費用を半分にする。','無料にする。','通常に戻す。','費用を変更する。','補正を高める。','20%増やす。','生産を優先する。','研究費を支援する。','金銭を2倍にする。','建設を半分にする。','便利にしてください。','検証機能を追加する。'])rejects('金銭生産を2倍にする。'+suffix);
 rejects('研究費を増やす。',/変更量/);
 rejects('兵糧を30%増やす。',/所持資産と生産量/);
});
test('numeric limits are explicit and never silently clamped',()=>{
 accepts('金銭生産を10000%増やす。',{'production.gold':10000});
 accepts('金銭生産を101倍にする。',{'production.gold':10000});
 accepts('研究費を0%にする。',{researchCostPercent:-100});
 accepts('金銭生産を0倍にする。',{'production.gold':-100});
 rejects('金銭生産を10001%増やす。',/範囲/);
 rejects('金銭生産を101.01倍にする。',/範囲/);
 rejects('研究費を101%減らす。',/範囲/);
 rejects('金銭生産を-1倍にする。',/0以上/);
 rejects('金銭生産を10.5%増やす。',/整数/);
 rejects('金銭生産を現在比10000%増やす。',/範囲/,active());
 rejects('金銭生産を現在比'+'9'.repeat(308)+'倍にする。研究費を無料にする。',/大きすぎ|数値/,{...normal(),production:{gold:-100,rice:0,wood:0,stone:0}});
});
test('text boundary uses Unicode code points after newline and trim normalization',()=>{
 const prefix='金銭生産を2倍。';
 const atLimit=prefix+'😀'.repeat(4000-Array.from(prefix).length);
 const exact=rejects(atLimit);assert.ok(exact.unresolved.every(text=>!text.includes('4,000文字以内')));
 rejects(atLimit+'😀',/4,000文字以内/);
 const whitespace=prefix+' '.repeat(3989)+'\nよろしくお願いします';
 rejects(whitespace,/4,000文字以内/);
 rejects('   ');rejects(null);rejects({text:'研究費を無料にする'});
});
test('invalid current effects prevent untrusted inheritance',()=>{
 rejects('研究費を無料にする。',/現在の天下令/,{...active(),constructionCostPercent:0.5});
 rejects('研究費を無料にする。',/現在の天下令/,{...active(),constructionCostPercent:10001});
 rejects('研究費を無料にする。',/現在の天下令/,null);
});
console.log(`PASS ${groups} parser groups / ${cases} proposals`);
