import assert from 'node:assert/strict';
import {interpretInseiRuleText as interpret,extractInseiRuleTarget as extract,INSEI_RULE_TEXT_FIELDS as fields} from './insei-rule-text.js';

const normal=()=>({production:{gold:0,rice:0,wood:0,stone:0},constructionCostPercent:0,researchCostPercent:0,recruitCostPercent:0});
const active=()=>({production:{gold:10,rice:20,wood:30,stone:40},constructionCostPercent:10,researchCostPercent:-40,recruitCostPercent:20});
const target={id:'user_taro',name:'太郎'};
const value=(effects,field)=>field.startsWith('production.')?effects.production[field.slice(11)]:effects[field];
let groups=0,cases=0;
function test(name,run){run();groups++;console.log('PASS '+name);}
function plan(text,{base=normal(),player=target,allowUnchanged=true}={}){
 const previous=structuredClone(base),options=player?{target:player,allowUnchanged}:undefined,result=interpret(text,base,options);cases++;
 assert.deepEqual(base,previous,'parsing must not change authoritative effects');
 assert.equal(result.text,text.replace(/\r\n?/g,'\n').trim(),'charging and receipts retain the complete original, including the target name');
 assert.equal(result.normalizedText,result.text);
 assert.equal(result.effectLabels.length,7);
 assert(result.summary.length>0&&result.summary.length<=1200);
 assert(result.unresolved.length<=32&&result.unresolved.every(line=>typeof line==='string'&&line.length<=600));
 assert(new Set(result.specifiedFields).size===result.specifiedFields.length&&result.specifiedFields.every(field=>fields.includes(field)));
 for(const change of result.changes){assert.notEqual(change.from,change.to);assert.equal(change.to,value(result.effects,change.field));assert(change.source.length);}
 return result;
}
function accepts(text,expected,options){const result=plan(text,options);assert.equal(result.canApply,true,text+'\n'+result.unresolved.join('\n'));assert.deepEqual(result.unresolved,[]);for(const[field,wanted]of Object.entries(expected))assert.equal(value(result.effects,field),wanted,text);return result;}
function rejects(text,pattern,options){const result=plan(text,options);assert.equal(result.canApply,false,text);assert(result.unresolved.length);if(pattern)assert.match(result.unresolved.join('\n'),pattern,text);return result;}

test('a written target is isolated from the game instruction without rewriting the original',()=>{
 for(const text of ['太郎の兵糧生産を2倍にする。','太郎さんの兵糧生産を2倍にする。','太郎さんだけの兵糧生産を2倍にする。','プレイヤー「太郎」の兵糧生産を2倍にする。','領主『太郎』に対して、兵糧生産を2倍にする。','「太郎」には兵糧生産を2倍にする。','@太郎 兵糧生産を2倍にする。','@太郎: 兵糧生産を2倍にする。']){
  const found=extract(text);assert.equal(found.targetName,'太郎',text);assert.deepEqual(found.unresolved,[]);
  const result=accepts(text,{'production.rice':100});assert.deepEqual(result.specifiedFields,['production.rice']);
 }
 const raw='  プレイヤー「太郎」の兵糧生産を２倍にする。\r\n研究費を無料にする。  ';
 const result=accepts(raw,{'production.rice':100,researchCostPercent:-100});
 assert(result.text.startsWith('プレイヤー「太郎」の'));assert(result.text.includes('２倍'));assert(result.text.includes('\n'));
});
test('ordinary subjects and current-basis grammar never trigger player lookups',()=>{
 for(const text of ['金銭生産を2倍にする。','金銭と兵糧の生産を2倍にする。','全ての資源の生産を2倍にする。','全領主の全拠点の金銭生産を2倍にする。','現在の金銭生産を2倍にする。','通常の研究費を半分にする。','このプレイヤーの研究費を半分にする。','個別指定を解除して全体に従う'])assert.equal(extract(text).targetName,null,text);
 accepts('現在の金銭生産を2倍にする。',{'production.gold':120},{base:active()});
 accepts('現在の金銭生産を2倍にする。',{'production.gold':120},{base:active(),player:{id:'now',name:'現在'}});
 accepts('金銭と兵糧の生産を2倍にする。',{'production.gold':100,'production.rice':100});
 accepts('選択したプレイヤーの研究費を無料にする。',{researchCostPercent:-100});
 accepts('この領主の全拠点の研究費を無料にする。',{researchCostPercent:-100});
});
test('names containing economic, scope or forbidden keywords remain inert identity data',()=>{
 for(const name of ['金銭','研究','全員','全プレイヤー','法皇運営','京都御所','BAN研究会','金銭、研究費','<script>','ＡＢＣ']){
  const text='プレイヤー「'+name+'」の金銭生産を2倍にする。';
  assert.equal(extract(text).targetName,name);
  const result=accepts(text,{'production.gold':100},{player:{id:'keyword_player',name:name==='ＡＢＣ'?'abc':name}});
  assert.equal(result.text,text);assert.deepEqual(result.specifiedFields,['production.gold']);
 }
});
test('repeat names must identify the same player and never broaden to another player',()=>{
 accepts('太郎の金銭生産を2倍にする。太郎の研究費を無料にする。',{'production.gold':100,researchCostPercent:-100});
 accepts('「太郎」の金銭生産を2倍にする、太郎の研究費を無料にする。',{'production.gold':100,researchCostPercent:-100});
 accepts('「太郎」の金銭生産を2倍にして「太郎」の研究費を無料にする。',{'production.gold':100,researchCostPercent:-100});
 for(const text of ['次郎の研究費を無料にする。','太郎の金銭生産を2倍にする。次郎の研究費を無料にする。','太郎の金銭生産を2倍にして次郎の研究費を無料にする。','太郎と次郎の金銭生産を2倍にする。','太郎以外の金銭生産を2倍にする。','「太郎」の金銭生産を2倍にする。「次郎」の研究費を無料にする。'])rejects(text,/一致していません/);
 for(const text of ['全プレイヤーの金銭生産を2倍にする。','太郎の金銭生産を2倍にする。全領主の研究費を無料にする。','全員の研究費を無料にする。','みんなの兵糧生産を2倍にする。','全国の金銭生産を2倍にする。'])rejects(text,/混在/);
});
test('no selected target means named instructions cannot become a global policy',()=>{
 for(const text of ['太郎の研究費を無料にする。','「全員」の研究費を無料にする。','金銭生産を2倍にする。「全員」の研究費を無料にする。','金銭生産を2倍にして「全員」の研究費を無料にする。','金銭生産を2倍にする。@太郎 研究費を無料にする。','金銭生産を2倍にする。太郎の研究費を無料にする。'])rejects(text,/対象のプレイヤー/,{player:null});
 const empty=extract('「太郎」の');assert.equal(empty.targetName,'太郎');assert(empty.unresolved.length);
 rejects('個別指定を解除して全体に従う',null,{player:null});
});
test('same-value explicit settings retain their override meaning without inventing value differences',()=>{
 const reset=accepts('研究費を通常に戻す。',{researchCostPercent:0});
 assert.deepEqual(reset.changes,[]);assert.deepEqual(reset.specifiedFields,['researchCostPercent']);assert.equal(reset.clearOverrides,false);
 const equal=accepts('金銭生産を10%増やす。',{'production.gold':10},{base:active()});
 assert.deepEqual(equal.changes,[]);assert.deepEqual(equal.specifiedFields,['production.gold']);
 rejects('金銭生産は変更しない。',/同じ/,{base:active()});
 const mixed=accepts('金銭生産は変更しない。研究費を無料にする。',{researchCostPercent:-100},{base:active()});
 assert.deepEqual(mixed.specifiedFields,['researchCostPercent']);assert.equal(mixed.effects.production.gold,10);
 rejects('研究費を通常に戻す。',/同じ/,{allowUnchanged:false});
 rejects('研究費を通常に戻す。',/同じ/,{player:null});
});
test('release-to-global is explicit and separate from setting ordinary economic rates',()=>{
 for(const text of ['個別指定を解除して全体に従う','「太郎」の個別指定を解除して全体に従う。','太郎の個別指定を解除して全体の天下令に従うようにしてください。']){
  const result=accepts(text,{}, {base:active()});assert.equal(result.clearOverrides,true);assert.deepEqual(result.specifiedFields,[]);assert.deepEqual(result.changes,[]);assert.deepEqual(result.effects,active(),'the backend supplies the latest shared effects when clearing');assert.match(result.summary,/全領主共通/);
 }
 const neutral=accepts('すべての補正を解除する。',Object.fromEntries(fields.map(field=>[field,0])),{base:active()});
 assert.equal(neutral.clearOverrides,false);assert.deepEqual(neutral.specifiedFields,fields);
 for(const text of ['個別指定を解除して全体に従わない。','個別指定を解除して全体に従う。研究費を無料にする。','研究費を無料にする。個別指定を解除して全体に従う。'])rejects(text);
});
test('unrecognized tails, unsupported operations and bounds still block targeted proposals',()=>{
 for(const suffix of ['ただし次郎以外。','所持金を2倍にする。','金銭を配布する。','研究時間を半分にする。','明日まで適用する。','課金を無料にする。','全員をBANする。','税金を徴収する。','京都御所だけに適用する。','研究費を101%減らす。','<script>alert(1)</script>','便利にする。'])rejects('太郎の金銭生産を2倍にする。'+suffix);
 rejects('「不存在」の金銭生産を2倍にする。',/一致していません/);
 const invalid=interpret('研究費を無料にする。',normal(),{target:{id:'invalid id',name:'太郎'},allowUnchanged:true});assert.equal(invalid.canApply,false);assert.match(invalid.unresolved.join('\n'),/対象のプレイヤー/);
 const boundary='「太郎」の金銭生産を2倍にする。'+'😀'.repeat(4000);rejects(boundary,/4,000文字以内/);
});
console.log(JSON.stringify({ok:true,groups,cases}));
