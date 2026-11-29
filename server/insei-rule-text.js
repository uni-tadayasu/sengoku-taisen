// Interpret a written proposal into the finite game rules that the server can
// actually enforce. This module neither executes supplied text nor calls a model.
// Every material unrecognised clause prevents application of the whole proposal.
const RESOURCE_KEYS=['gold','rice','wood','stone'];
export const INSEI_RULE_TEXT_FIELDS=[...RESOURCE_KEYS.map(key=>'production.'+key),'constructionCostPercent','researchCostPercent','recruitCostPercent'];
const LABELS={'production.gold':'金銭生産','production.rice':'兵糧生産','production.wood':'木材生産','production.stone':'石材生産',constructionCostPercent:'建設・普請費',researchCostPercent:'研究費',recruitCostPercent:'募兵費'};
const MIN=-100,MAX=10000,MAX_TEXT=4000;
const zero=()=>({production:{gold:0,rice:0,wood:0,stone:0},constructionCostPercent:0,researchCostPercent:0,recruitCostPercent:0});
const get=(effects,field)=>field.startsWith('production.')?effects.production[field.slice(11)]:effects[field];
const put=(effects,field,value)=>{if(field.startsWith('production.'))effects.production[field.slice(11)]=value;else effects[field]=value;};
const signed=value=>(value>0?'+':value<0?'−':'')+Math.abs(value)+'%';
const label=(field,value)=>LABELS[field]+(value===0?'：通常どおり':value===-100&&!field.startsWith('production.')?'：無料':value===-100?'：生産停止':'：通常比 '+signed(value));
const snippet=text=>text.length>100?text.slice(0,100)+'…':text;
const cleanText=text=>typeof text==='string'?text.replace(/\r\n?/g,'\n').trim():'';
const textLength=text=>Array.from(text).length;
const cutText=(text,length)=>Array.from(text).slice(0,length).join('');

const TARGETS=[
 {pattern:'(?:全て|すべて|全部|全|各|4|四)(?:の)?資源',fields:RESOURCE_KEYS.map(key=>'production.'+key)},
 {pattern:'(?:全て|すべて|全部|全)(?:の)?生産(?:量|率)?',fields:RESOURCE_KEYS.map(key=>'production.'+key)},
 {pattern:'資材',fields:['production.wood','production.stone']},
 {pattern:'金銭|金貨|お金|資金',fields:['production.gold']},
 {pattern:'兵糧|食糧|食料|米穀',fields:['production.rice']},
 {pattern:'木材|材木',fields:['production.wood']},
 {pattern:'石材',fields:['production.stone']},
 {pattern:'建設|普請|建築|建造|工事|増築|施設強化|城郭強化|施設|城郭',fields:['constructionCostPercent']},
 {pattern:'技術研究|研究開発|研究',fields:['researchCostPercent']},
 {pattern:'兵士の募集|兵士の雇用|兵の募集|兵の雇用|兵士募集|兵士雇用|兵募集|兵雇用|募兵|兵集め',fields:['recruitCostPercent']}
];
const TARGET_SOURCE=TARGETS.map(target=>'(?:'+target.pattern+')').join('|');
const targetsIn=text=>[...text.matchAll(new RegExp(TARGET_SOURCE,'g'))].map(match=>({...match,fields:TARGETS.find(target=>new RegExp('^(?:'+target.pattern+')$').test(match[0])).fields}));
const RULE_SUBJECT='(?:(?:現在|現状|今|通常|標準|初期)(?:の|比)?\\s*)?(?:'+TARGET_SOURCE+'|(?:資源の)?生産|天下令|個別指定|個別ルール|個別補正|全(?:て|部)?(?:の)?(?:ルール|補正|設定))';
const SAME_NAME=(a,b)=>a.normalize('NFKC').toLocaleLowerCase('ja')===b.normalize('NFKC').toLocaleLowerCase('ja');
const CLEAR_OVERRIDES=/^(?:個別指定|個別ルール|個別補正)を解除して(?:全体|全体の天下令|全体のルール|全領主共通の天下令)に従う(?:ように(?:する|してください|して下さい))?[。.!！\s]*$/u;
const ALL_PLAYERS=/(?:全(?:て|員|部)?(?:の)?(?:領主|プレイヤー)|すべての(?:領主|プレイヤー)|全員|みんな|全国|天下全体|全体(?:の|に|へ|を)|一律)/;
const SELECTED_TARGET=/^(?:(?:選択した|指定した|この|その)(?:プレイヤー|領主)|対象(?:の)?(?:プレイヤー|領主))(?:だけ|のみ)?(?:の|に対して[、,:：]?|に対する|は[、,:：]?|へ[、,:：]?|に[、,:：]?)\s*/;
function targetPrefix(input){
 const text=cleanText(input);
 if(CLEAR_OVERRIDES.test(text))return null;
 // Quoting makes even a name containing game terminology unambiguous. A name
 // is only removed after the server has resolved it to an immutable player ID.
 const quoted=text.match(/^(?:(?:プレイヤー|領主)\s*)?[「『]([^「」『』\n]{1,160})[」』](?:さん|様|殿)?\s*(?:だけ|のみ)?(?:の|に対して[、,:：]?|に対する|について[、,:：]?|は[、,:：]?|へ[、,:：]?|に[、,:：]?|[、,:：])\s*([\s\S]*)$/u);
 if(quoted)return{targetName:quoted[1].trim(),text:quoted[2].trim()};
 const mention=text.match(/^@([^\s、,。:：]{1,160})(?:\s+|[、,:：]\s*)([\s\S]*)$/u);
 if(mention)return{targetName:mention[1],text:mention[2].replace(/^(?:だけ|のみ)?(?:の|に対して[、,:：]?|に対する|は[、,:：]?|へ[、,:：]?|に[、,:：]?)\s*/u,'').trim()};
 const bare=text.match(new RegExp('^([^\\n。;；!?！？、,「」『』@]{1,180}?)(?:さん|様|殿)?\\s*(?:だけ|のみ)?(?:の|に対して[、,:：]?|に対する|は[、,:：]?|へ[、,:：]?|に[、,:：]?)\\s*(?='+RULE_SUBJECT+')([\\s\\S]*)$','u'));
 if(!bare)return null;
 const name=bare[1].trim().replace(/^(?:プレイヤー|領主)\s+/u,'');
 // A normal phrase such as 現在の研究費 or 金銭と兵糧の生産 must never
 // trigger an account lookup. Ambiguous terminology names need quotes/selection.
 if(!name||name.length>160||SELECTED_TARGET.test(text)||!remainder(analysisText(name)))return null;
 return{targetName:name,text:bare[2].trim()};
}
export function extractInseiRuleTarget(input){
 const text=cleanText(input),prefix=targetPrefix(text);
 if(!prefix)return{targetName:null,text,unresolved:[]};
 const unresolved=[];
 if(!prefix.targetName)unresolved.push('対象のプレイヤー名を記載してください。');
 if(!prefix.text)unresolved.push('対象のプレイヤーに適用する生産率や費用を記載してください。');
 return{...prefix,unresolved};
}
function scopedRuleText(input,target){
 const errors=[],selected=target&&typeof target.id==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(target.id)&&typeof target.name==='string'&&target.name.length>0&&target.name.length<=160;
 if(target&&!selected)errors.push('対象のプレイヤーを確認できません。対象を選び直してください。');
 const strip=part=>{
  const prefix=targetPrefix(part);
  if(prefix){
   if(!selected)errors.push('プレイヤーを指定した文章です。対象のプレイヤーを確認してから要約してください。');
   else if(!SAME_NAME(prefix.targetName,target.name))errors.push('文章内の「'+snippet(prefix.targetName)+'」と選択中の「'+snippet(target.name)+'」が一致していません。一度に指定できるプレイヤーは一人です。');
   else return prefix.text;
  }
  return selected?part.replace(SELECTED_TARGET,''):part;
 };
 // Strip the complete leading quoted prefix before splitting punctuation, so
 // a valid player name may itself contain commas or economic keywords.
 let text=strip(input);
 // A quoted identity in a later clause is still an identity, including names
 // such as 全員 which the ordinary economic grammar would otherwise discard.
 text=text.replace(/(?:(?:プレイヤー|領主)\s*)?[「『]([^「」『』\n]{1,160})[」』](?:さん|様|殿)?\s*(?:だけ|のみ)?(?:の|に対して[、,:：]?|に対する|について[、,:：]?|は[、,:：]?|へ[、,:：]?|に[、,:：]?|[、,:：])\s*/gu,(prefix,name)=>{
  if(selected&&SAME_NAME(name.trim(),target.name))return '';
  errors.push(selected?'文章内の「'+snippet(name.trim())+'」と選択中の「'+snippet(target.name)+'」が一致していません。一度に指定できるプレイヤーは一人です。':'プレイヤーを指定した文章です。対象のプレイヤーを確認してから要約してください。');
  return prefix;
 });
 text=text.split(/([。\n;；!?！？、,]+)/u).map((part,index)=>index%2?part:strip(part)).join('');
 if(selected){
  if(!CLEAR_OVERRIDES.test(text)&&ALL_PLAYERS.test(text.normalize('NFKC')))errors.push('個別の指定と全プレイヤーへの指定が混在しています。選択した一人に適用する内容だけを記載してください。');
 }
 return{text,errors,selected:Boolean(selected)};
}
const POSITIVE=/(?:増や|増加|増産|引き上げ|上げ|高め|アップ|増(?:す|し|せ|$)|プラス)/;
const NEGATIVE=/(?:減ら|減少|減産|引き下げ|下げ|落とし|抑え|削減|割引|値引|(?:%|パーセント)\s*引|安く|低く|ダウン|減(?:じ|す|し|$)|マイナス)/;
const HAS_ACTION=/(?:[%倍割]|半分|半額|無料|無償|通常|リセット|解除|元に|増や|増加|増産|減ら|減少|減産|上げ|下げ|据え置|維持)/;
const MATERIAL_WITHOUT_TARGET=/(?:費用|コスト|負担|価格|料金|代金|必要資源|金額|補正|変更|調整|上昇|低下|高め|落とし|抑え|削減|アップ|ダウン|プラス|マイナス|支援|優先)/;
const NEGATION=/(?:ない|なく|ません|せず|さず|せぬ|さぬ|しぬ|やめ|止め|禁止|不要|取り消さ)/;
const UNCHANGED=/(?:変更しない|変えない|変えず|変更せず|そのまま|据え置(?:き|く|いて)?|維持)/;
const RESET=/(?:リセット|通常(?:どおり|通り)|(?:通常|標準|初期)(?:の)?(?:状態|設定|値)?(?:に|へ)?(?:戻|する|して|す|し|$)|元(?:の状態)?に戻|補正(?:を)?(?:解除|なくす|外す))/;
const NUMBER_SOURCE='[+\\-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
const NUMBER_UNIT=new RegExp('('+NUMBER_SOURCE+')\\s*(%|パーセント|倍|割)(?:\\s*(\\d+(?:\\.\\d+)?)\\s*分)?(?:\\s*(\\d+(?:\\.\\d+)?)\\s*厘)?','g');
const HAN_DIGITS={零:0,〇:0,一:1,二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
function hanNumber(text){
 const [integer,fraction]=text.split('点');let value=0,current=0,section=0;
 if(!/[十百千万]/.test(integer))value=Number([...integer].map(char=>HAN_DIGITS[char]).join(''));
 else{for(const char of integer){if(Object.hasOwn(HAN_DIGITS,char))current=HAN_DIGITS[char];else if(char==='万'){value+=(section+current||1)*10000;section=current=0;}else{section+=(current||1)*({十:10,百:100,千:1000}[char]);current=0;}}value+=section+current;}
 return String(value)+(fraction?'.'+[...fraction].map(char=>HAN_DIGITS[char]).join(''):'');
}
function analysisText(text){
 return text.normalize('NFKC').replace(/[−‐‑‒–—﹣]/g,'-').replace(/％/g,'%')
  .replace(/([0-9]),(?=[0-9]{3}(?:[^0-9]|$))/g,'$1')
  .replace(/[零〇一二三四五六七八九十百千万]+(?:点[零〇一二三四五六七八九]+)?(?=\s*(?:%|パーセント|倍|割|分|厘))/g,hanNumber)
  .replace(/プラス\s*(?=\d)/g,'+').replace(/マイナス\s*(?=\d)/g,'-');
}
function clauses(text){
 const result=[];
 for(const sentence of text.split(/[。\n;；!?！？]+/).map(value=>value.trim()).filter(Boolean)){
  // A comma in a list of resources belongs to their shared instruction.
  let pending='';
  for(const part of sentence.split(/[、,]+/)){
   pending+=(pending?'、':'')+part.trim();
   if(HAS_ACTION.test(pending)){result.push(pending);pending='';}
  }
  if(pending)result.push(pending);
 }
 const divided=[];
 for(const part of result){let start=0;for(const target of targetsIn(part)){if(target.index>start&&HAS_ACTION.test(part.slice(start,target.index))){divided.push(part.slice(start,target.index));start=target.index;}}divided.push(part.slice(start));}
 return divided.map(value=>value.trim()).filter(Boolean);
}
function unsupported(text,targeted=false){
 const errors=[];
 const add=(pattern,message)=>{if(pattern.test(text))errors.push(message);};
 add(/(?:課金|決済|クレジット|現金|購入商品|有料商品|勾玉|課金通貨|支払い方法)/,'課金・決済・勾玉の設定は、この天下令では変更できません。');
 add(/(?:\bBAN\b|アカウント|追放|利用停止|ログイン|パスワード|権限|プレイヤー削除)/i,'アカウント・権限・BAN・追放の操作は、この天下令の適用対象ではありません。');
 add(/(?:徴税|課税|税率|税金|税収|徴収|納税)/,'税金を徴収する操作は、院政の「徴税」で行ってください。天下令から自動徴収は行いません。');
 add(/(?:特定(?:の)?(?:城|拠点|領主|プレイヤー)|一部(?:の)?(?:城|拠点|領主|プレイヤー)|自分|本人|同盟|味方|敵(?:の|だけ|のみ)|初心者|上級者|低レベル|高レベル|江戸城|京都御所|鹿児島城|仙洞御所|運営|公家|武家|皇族|関東|関西|九州|東北|四国|東海)/,targeted?'身分・地域・拠点などの追加条件は指定できません。選択したプレイヤーの全拠点に適用する内容を記載してください。':'個別の指定には対象のプレイヤーを選んでください。身分・地域・拠点だけを対象にはできません。');
 add(/(?:明日|今日|昨日|今夜|今月|来月|今週|来週|期間|期限|毎日|毎月|毎週|毎時|[0-9一二三四五六七八九十]+\s*(?:日間?|時間|分間|秒間?|週間|か月|ヶ月|月間|ターン))/, '期間指定・予約・繰り返し実行は、この天下令では設定できません。');
 add(/(?:ただし|条件|場合|もし|ときだけ|時だけ|に応じ|連動|[0-9]+\s*(?:以下|以上|未満)|または|もしくは|いずれか|どちらか)/,'条件分岐・対象の例外・選択肢は自動適用できません。一つの共通ルールとして記載してください。');
 add(/(?:攻撃|防御|防衛|耐久|HP|体力|兵力|経験値|レベル|移動|行軍|速度|所持|保有|残高|配布|報酬|武将|占領|領土|外交|BGM|音楽|建設時間|研究時間|募集人数|兵数)/i,'戦闘・時間・所持資産・配布などの指定は未対応です。生産率と建設・研究・募兵の費用を指定してください。');
 add(/(?:<\/?[a-z]|javascript:|eval\s*\(|コードを実行|APIを実行)/i,'HTML・プログラム・外部操作は実行できません。ゲーム内のルールを文章で指定してください。');
 return errors;
}
function fullReset(text){
 if(NEGATION.test(text))return false;
 return /(?:天下令|全(?:て|部)?(?:の)?(?:ルール|効果|補正|設定)?|すべて(?:の)?(?:ルール|効果|補正|設定)?)/.test(text)
  &&/(?:解除|リセット|通常(?:に|へ)?(?:戻|す|し|$)|元(?:の状態)?に戻|無効に)/.test(text)&&!targetsIn(text).length&&!NUMBER_UNIT.test(text);
}
function currentBasis(text){
 return /(?:現在|現状|今)(?:の)?[^、。;]*?(?:から|より|比|を基準)/.test(text)
  ||/(?:現在|現状|今)の[^、。;]*?(?:半分|半額|半減|倍増|[+\-]?(?:\d+(?:\.\d+)?|\.\d+)\s*(?:%|パーセント|倍|割))/.test(text)
  ||/(?:現在|現状|今)の[^、。;]*?(?:生産(?:量|率)?|収入|費用|コスト|費)(?:を|は)/.test(text);
}
function parseOperation(text,fields){
 NUMBER_UNIT.lastIndex=0;
 const numbers=[...text.matchAll(NUMBER_UNIT)],positive=POSITIVE.test(text),negative=NEGATIVE.test(text),unchanged=UNCHANGED.test(text),current=currentBasis(text),mode=current?'current':'set';
 if(current&&/(?:通常|標準|初期)(?:比|を基準|から|より)/.test(text))return{error:'現在比と通常比が混在しています。どちらを基準にするか一つにしてください。'};
 if(NEGATION.test(text)&&!(unchanged&&!numbers.length&&!positive&&!negative))return{error:'否定の指示は増減へ置き換えません。「'+snippet(text)+'」で実際に適用する値を指定してください。'};
 if(!numbers.length&&unchanged)return{mode:'keep'};
 if(positive&&negative)return{error:'増加と減少が同じ指示に含まれています。「'+snippet(text)+'」を分けて記載してください。'};
 if(numbers.length>1)return{error:'一つの指示に複数の数値があります。「'+snippet(text)+'」の対象と数値を一つずつ指定してください。'};
 const free=/(?:無料|無償|無課金|費用(?:を)?(?:ゼロ|0)(?:に|へ))/.test(text),half=/(?:半分|半額|半減)/.test(text),double=/倍増/.test(text);
 if(RESET.test(text)&&(numbers.length||free||half||double))return{error:'通常に戻す指示と別の変更量が重なっています。最終的に適用する値を一つにしてください。'};
 if(unchanged&&(numbers.length||positive||negative||free||half||double))return{error:'現在のままにする指示と変更量が重なっています。維持するか変更するか一つにしてください。'};
 if(Number(free)+Number(half)+Number(double)>1)return{error:'無料・半分・倍増が重なっています。「'+snippet(text)+'」の適用値を一つにしてください。'};
 if(free){if(numbers.length)return{error:'無料と数値が併記されています。費用を無料にするか、割合を指定するか選んでください。'};if(positive)return{error:'無料と増加の方向が一致していません。'};if(fields.some(field=>field.startsWith('production.')))return{error:'「無料」は費用への指定です。生産には増減率や倍率を指定してください。'};return{mode,value:-100};}
 if(half||double){if(numbers.length)return{error:'半分・倍増と別の数値が併記されています。適用値を一つにしてください。'};if(half&&positive||double&&negative)return{error:'半分・倍増と増減の方向が一致していません。'};return{mode,value:half?-50:100};}
 if(!numbers.length&&RESET.test(text))return{mode:'set',value:0};
 if(!numbers.length)return{error:'「'+snippet(text)+'」の変更量を確定できません。例：20%増やす、半分にする、2倍にする。'};
 const match=numbers[0],number=Number(match[1]),unit=match[2],extra=match[3]!==undefined||match[4]!==undefined;
 if(!Number.isFinite(number)||extra&&unit!=='割')return{error:'割合の数値を確認してください。'};
 if(extra&&(Number(match[3]||0)>9||Number(match[4]||0)>9||!Number.isInteger(number)))return{error:'「割・分・厘」は分と厘を0〜9で指定してください。小数の割と分・厘は併記できません。'};
 let amount=unit==='割'?(match[1].startsWith('-')?-1:1)*(Math.abs(number)*10+Number(match[3]||0)+Number(match[4]||0)/10):number;
 const after=text.slice(match.index+match[0].length),before=text.slice(0,match.index),absolute=/^\s*(?:に|へ|と)(?:\s|$|する|して|し|す|設定|変更|統一|揃|調整|減|増|下|上|引|抑|保|維持|戻|な)/.test(after)||/[=:]\s*$/.test(before);
 if(/^\s*(?:以上|以下|未満|まで)/.test(after))return{error:'上限・下限ではなく、実際に適用する割合を一つ指定してください。'};
 let value;
 if(unit==='倍'){
  if(number<0)return{error:'倍率は0以上で指定してください。'};
  if((positive||negative)&&!absolute)return{error:'「'+snippet(text)+'」は倍率と増減量が曖昧です。「'+number+'倍にする」と指定してください。'};
  if(positive&&number<1||negative&&number>1)return{error:'倍率と増減の方向が一致していません。'};
  value=number*100-100;
 }else if(/^[+-]/.test(match[1])){if(number<0&&positive||number>0&&match[1].startsWith('+')&&negative)return{error:'数値の符号と増減の方向が一致していません。'};value=number<0?-Math.abs(amount):amount;}
 else if(absolute){if(positive&&amount<100||negative&&amount>100)return{error:'最終割合と増減の方向が一致していません。'};value=amount-100;}
 else if(negative||/割引/.test(after)||unit==='割'&&/^\s*引/.test(after))value=-amount;
 else if(positive)value=amount;
 else return{error:'「'+snippet(text)+'」の数値が増減率か最終倍率か不明です。「30%増」または「30%にする」のように指定してください。'};
 if(!Number.isFinite(value))return{error:'割合が大きすぎます。補正率は−100%〜+10,000%の範囲で指定してください。'};
 const rounded=Math.round(value);if(Math.abs(rounded-value)>1e-7)return{error:'適用する補正率は整数%です。小数の倍率は、1.5倍（+50%）のように整数%へ変換できる値を指定してください。'};
 return{mode,value:rounded};
}
function remainder(text){
 // Remove only understood words. A remaining material phrase is reported;
 // recognising one number never authorises silently ignoring the rest.
 let rest=text.replace(new RegExp(TARGET_SOURCE,'g'),' ').replace(NUMBER_UNIT,' ');
 const grammar=[
  /(?:(?:現在|現状|今|通常|標準|初期)比|比べて|比較して)/g,
  /(?:全領主の全拠点|全プレイヤーの全拠点|全てのプレイヤー|すべてのプレイヤー|全プレイヤー|全領主|全拠点|全ての拠点|すべての拠点|全国|天下全体|全体|みんな|全員|一律)/g,
  /(?:天下令|院政のルール|院政|ルール|設定|効果|補正|方針|以下のとおり|以下のように|次のように|次の方針で|以下の方針で)/g,
  /(?:生産(?:量|率|額)?|産出(?:量|率)?|収入|収益|収穫(?:量)?|採掘(?:量)?|供給(?:量)?|資源費|資源|費用|コスト|負担|価格|料金|代金|必要資源|必要な資源|金額|量|率|費)/g,
  /(?:引き上げ|引き下げ|増や|増加|増産|増す|増し|増せ|減ら|減少|減産|減じ|減す|減し|削減|上げ|下げ|高め|落とし|抑え|割引|値引|引き|引|安く|低く|アップ|ダウン|プラス|マイナス|無料|無償|半分|半額|半減|倍増|増|減)/g,
  /(?:変更しない|変えない|変えず|変更せず|据え置き|据え置く|据え置いて|そのまま|維持|通常どおり|通常通り|通常|標準|初期|元の状態|元に|戻す|戻し|戻る|リセット|解除|無効|外す|なくす|ゼロ)/g,
  /(?:現在の生産量|現在のコスト|現在の費用|現在の状態|現在の値|現在の量|現在|現状|今|基準|通常比|変更|設定|統一|調整|適用|実施|反映|指定|揃え)/g,
  /(?:お願い(?:いた)?します|お願いします|よろしく|してください|して下さい|ください|下さい|してほしい|して欲しい|にしたい|にします|します|いたします|する|して|した|しよう|しましょう|したい|すべて|全て|全部|すぐ|今すぐ|ぜひ|できれば)/g,
  /(?:そして|それから|さらに|加えて|および|及び|かつ|また|とともに|つつ|という|となる|なる|から|より|ように|よう|ために|ため|へと|だけ|のみ)/g,
  /[\s、,・:：=()（）「」『』"'【】\[\]のをはがにへとでもやしすせさるてくうおご]+/g
 ];
 for(const pattern of grammar)rest=rest.replace(pattern,' ');
 return rest.replace(/\s+/g,'').trim();
}
function baseline(currentEffects){
 const value=zero();let valid=true;
 if(currentEffects!==undefined&&(!currentEffects||typeof currentEffects!=='object'||Array.isArray(currentEffects)))return{value,valid:false};
 for(const field of INSEI_RULE_TEXT_FIELDS){const raw=field.startsWith('production.')?currentEffects?.production?.[field.slice(11)]:field==='researchCostPercent'?currentEffects?.researchCostPercent??currentEffects?.constructionCostPercent:currentEffects?.[field];const number=raw??0;if(!Number.isSafeInteger(number)||number<MIN||number>MAX)valid=false;else put(value,field,number);}
 return{value,valid};
}
export function interpretInseiRuleText(input,currentEffects,options={}){
 const normalizedText=cleanText(input),base=baseline(currentEffects),effects=structuredClone(base.value),errors=[],assignments=new Map(),conflicts=new Set(),scoped=scopedRuleText(normalizedText,options?.target||null);
 const clearOverrides=scoped.selected&&CLEAR_OVERRIDES.test(scoped.text);
 const error=value=>{if(!errors.includes(value))errors.push(value);};
 const add=(field,value,source,{reset=false,keep=false}={})=>{
  if(!Number.isFinite(value)){error(LABELS[field]+'の計算結果が大きすぎます。補正率は−100%〜+10,000%の範囲で指定してください。');return;}
  const rounded=Math.round(value);
  if(Math.abs(value-rounded)>1e-7){error(LABELS[field]+'の結果が小数%になります。整数%となる割合を指定してください。');return;}
  if(rounded<MIN||rounded>MAX){error(LABELS[field]+'の補正率は−100%〜+10,000%です。範囲を超える値は適用しません。');return;}
  const prior=assignments.get(field);
  if(prior&&prior.value!==rounded&&!prior.reset){conflicts.add(field);error(LABELS[field]+'に異なる値が指定されています（'+signed(prior.value)+' / '+signed(rounded)+'）。一つの値にしてください。');return;}
  assignments.set(field,{value:rounded,source:cutText(prior?.value===rounded?prior.source+'。'+source:source,MAX_TEXT),reset,keep:keep&&(prior?.keep??true)});
 };
 for(const message of scoped.errors)error(message);
 if(typeof input!=='string'||!normalizedText)error('適用したい天下令を文章で入力してください。');
 if(textLength(normalizedText)>MAX_TEXT)error('天下令の文章は4,000文字以内で入力してください。');
 if(!base.valid)error('現在の天下令を確認できません。最新の状態を読み込んでください。');
 if(normalizedText&&textLength(normalizedText)<=MAX_TEXT&&base.valid&&!clearOverrides){
  const text=analysisText(scoped.text);for(const message of unsupported(text,scoped.selected))error(message);
  const parts=clauses(text);if(parts.length>128)error('指示が多すぎます。変更する項目をまとめて128文節以内で記載してください。');
  for(const source of parts.slice(0,128)){
   NUMBER_UNIT.lastIndex=0;
   if(fullReset(source)){
    const extra=remainder(source);if(extra){error('「'+snippet(source)+'」の「'+snippet(extra)+'」を解釈できません。');continue;}
    for(const field of INSEI_RULE_TEXT_FIELDS)add(field,0,source,{reset:true});continue;
   }
   const found=targetsIn(source),fields=[...new Set(found.flatMap(target=>target.fields))];
   if(!fields.length&&/(?:資源の)?生産(?:量|率)?/.test(source))fields.push(...RESOURCE_KEYS.map(key=>'production.'+key));
   if(!fields.length){if(HAS_ACTION.test(source)||RESET.test(source)||MATERIAL_WITHOUT_TARGET.test(source)||remainder(source))error('「'+snippet(source)+'」の対象を特定できません。生産する資源、建設費、研究費、募兵費を明記してください。');continue;}
   if(fields.some(field=>field.startsWith('production.'))&&!/(?:生産|産出|収入|収益|収穫|採掘|供給)/.test(source)){error('「'+snippet(source)+'」は所持資産と生産量のどちらか不明です。「兵糧生産を20%増やす」のように生産量を明記してください。');continue;}
   if(fields.some(field=>!field.startsWith('production.'))&&!/(?:費|コスト|負担|価格|料金|代金|必要資源|必要な資源|無料|無償|半額)/.test(source)){error('「'+snippet(source)+'」の費用を変更する場合は、「建設費を半分にする」のように費用と明記してください。');continue;}
   const operation=parseOperation(source,fields);if(operation.error){error(operation.error);continue;}
   const extra=remainder(source);if(extra){error('「'+snippet(source)+'」の「'+snippet(extra)+'」は適用できるルールとして解釈できません。');continue;}
   for(const field of fields){const prior=get(base.value,field),value=operation.mode==='keep'?prior:operation.mode==='current'?(100+prior)*(100+operation.value)/100-100:operation.value;add(field,value,source,{keep:operation.mode==='keep'});}
  }
 }
 for(const [field,assignment] of assignments)if(!conflicts.has(field))put(effects,field,assignment.value);
 const changes=INSEI_RULE_TEXT_FIELDS.filter(field=>get(effects,field)!==get(base.value,field)).map(field=>({field,from:get(base.value,field),to:get(effects,field),label:LABELS[field],source:assignments.get(field)?.source||''}));
 const specifiedFields=INSEI_RULE_TEXT_FIELDS.filter(field=>assignments.has(field)&&!assignments.get(field).keep&&!conflicts.has(field));
 const effectiveChange=changes.length>0||scoped.selected&&(clearOverrides||options?.allowUnchanged===true&&specifiedFields.length>0);
 if(!effectiveChange&&!errors.length)error(assignments.size?'指定された内容は現在の天下令と同じです。':'変更する資源の生産率や、建設・研究・募兵の費用を具体的に記載してください。');
 const summaryFields=scoped.selected?specifiedFields:changes.map(change=>change.field);
 const effectLabels=INSEI_RULE_TEXT_FIELDS.map(field=>label(field,get(effects,field))),summary=(clearOverrides?'個別指定をすべて解除し、全領主共通の天下令に従います。':summaryFields.length?summaryFields.map(field=>label(field,get(effects,field))).join('。')+'。'+(summaryFields.length<INSEI_RULE_TEXT_FIELDS.length?(scoped.selected?'指定していない項目の適用範囲は変更しません。':'指定されていない項目は現在の天下令を引き継ぎます。'):''):'適用できる変更をまだ確定できません。').slice(0,1200);
 const unresolved=errors.slice(0,31).map(value=>value.slice(0,600));if(errors.length>31)unresolved.push('ほかに'+(errors.length-31)+'件の確認が必要です。文章を短く分けて修正してください。');
 return{normalizedText,text:normalizedText,summary,effects,changes,effectLabels,unresolved,specifiedFields,clearOverrides,canApply:effectiveChange&&unresolved.length===0};
}
