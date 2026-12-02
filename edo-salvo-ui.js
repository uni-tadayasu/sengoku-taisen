/* Edo's campaign-map order sheet. Selection never launches a march. */
(function(global){
 'use strict';
 const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
 const num=value=>Math.max(0,Math.floor(Number(value)||0)).toLocaleString('ja-JP');
 const key=target=>target.kind+':'+target.targetId,validTarget=target=>target&&['castle','branch'].includes(target.kind)&&typeof target.targetId==='string'&&/^[a-z][a-z0-9_]{0,80}$/.test(target.targetId);
 const tactics=[['balanced','正攻法'],['assault','総攻撃'],['siege','包囲戦'],['ambush','伏兵']];
 const eligible=game=>game?.isAdmin===true&&game.state?.home==='edo'&&game.state?.castles?.edo?.owner===game.state.clan;
 const limit=game=>Math.max(0,Math.min(35,Math.floor(Number(game?.state?.command)||0),147-(game?.getMarchStatuses?.().length||0)));
 function createDraft(game){return{targets:[],troops:String(Math.min(1000000,Math.max(0,Math.floor(Number(game?.state?.troops)||0)))),tactic:'balanced',region:'all',query:''};}
 function targetRows(game){return game?.edoSalvoTargets?.()||[];}
 function updateDraft(game,draft,patch={}){
  if(!draft||!Array.isArray(draft.targets))return{ok:false,message:'攻撃先の選択を開き直してください。'};
  if(patch.clear===true){draft.targets=[];return{ok:true};}
  if(Object.hasOwn(patch,'target')){
   const target=patch.target;if(!validTarget(target)||typeof patch.selected!=='boolean')return{ok:false,message:'攻撃先を選び直してください。'};
   const index=draft.targets.findIndex(row=>key(row)===key(target));
   if(!patch.selected){if(index>=0)draft.targets.splice(index,1);return{ok:true};}
   if(index>=0)return{ok:true};
   if(!eligible(game))return{ok:false,message:'江戸城領主の天下地図で使える機能です。'};
   const row=targetRows(game).find(row=>key(row)===key(target));if(!row?.ok)return{ok:false,message:row?.message||'この拠点は現在選択できません。'};
   if(draft.targets.length>=limit(game))return{ok:false,message:'残り指令の範囲で攻撃先を選んでください。'};
   draft.targets.push({kind:target.kind,targetId:target.targetId});return{ok:true};
  }
  if(patch.max===true){const current=quote(game,draft);draft.troops=String(Number.isSafeInteger(current.maxTroops)?current.maxTroops:Math.max(0,Math.floor(Number(game.state.troops)||0)));}
  if(Object.hasOwn(patch,'troops'))draft.troops=String(patch.troops??'').slice(0,20);
  if(Object.hasOwn(patch,'tactic')){if(!tactics.some(([id])=>id===patch.tactic))return{ok:false,message:'戦法を選んでください。'};draft.tactic=patch.tactic;}
  if(Object.hasOwn(patch,'region'))draft.region=String(patch.region||'all').slice(0,80);
  if(Object.hasOwn(patch,'query'))draft.query=String(patch.query||'').slice(0,120);
  return{ok:true};
 }
 function quote(game,draft){
  const troops=/^[0-9]+$/.test(String(draft?.troops||''))?Number(draft.troops):NaN;
  if(!game?.edoSalvoQuote)return{ok:false,message:'一斉出陣を読み込んでから、もう一度開いてください。',allocations:[],targets:draft?.targets||[],commandCost:draft?.targets?.length||0,maxTargets:limit(game),availableTroops:game?.state?.troops||0,remainingTroops:game?.state?.troops||0,foodCost:0,troops:0};
  return game.edoSalvoQuote(draft.targets,{troops:Number.isSafeInteger(troops)?troops:NaN,tactic:draft.tactic});
 }
 function reason(game,draft,helpers={},currentQuote){
  if(!eligible(game))return'江戸城領主の天下地図で使える機能です。';
  if(helpers.writable===false)return helpers.writableReason||'保存と接続を確認してから出陣できます。';
  if(!draft.targets.length)return'天下地図で攻撃する城を選んでください。';
  const q=currentQuote||quote(game,draft);return q?.ok?'':q?.message||'兵数と攻撃先を確認してください。';
 }
 function allocationMarkup(game,q,targets=q.targets||[],rows=[]){
  const allocations=new Map((q.allocations||[]).map(row=>[key(row),row])),catalog=new Map(rows.map(row=>[key(row),row]));
  if(!targets.length)return'<p class="edo-salvo-empty">攻撃先を選ぶと、兵数と武将の割り当てを表示します。</p>';
  return `<ol class="edo-salvo-allocations">${targets.map(target=>{const allocation=allocations.get(key(target)),row=catalog.get(key(target)),name=allocation?.name||row?.name||game.castle?.(target.targetId)?.name||target.targetId,commander=allocation?.commanderName||(allocation?.army?.length?allocation.army.map(id=>game.officer?.(id)?.name||id).join('・'):'武将なし');return `<li data-stable-key="edo-salvo-allocation-${esc(key(target))}"><div><strong>${esc(name)}</strong><span>${target.kind==='branch'?'支拠点':'城郭'}${row?.region?' · '+esc(row.region):''}</span>${row?.ok===false?`<span class="edo-salvo-target-reason">${esc(row.message)}</span>`:''}</div><div class="edo-salvo-allocation-count"><strong>${allocation?num(allocation.troops):'—'}<small>人</small></strong><span>${allocation?esc(commander):'割り当てを確認してください'}</span></div></li>`;}).join('')}</ol>`;
 }
 function render(game,draft,helpers={}){
  const rows=targetRows(game),q=quote(game,draft),selected=new Set(draft.targets.map(key)),maximum=Number.isSafeInteger(q.maxTargets)?q.maxTargets:limit(game),regions=[...new Set(rows.map(row=>row.region).filter(Boolean))],query=String(draft.query||'').trim().toLocaleLowerCase('ja-JP'),s=game.state;
  const filtered=rows.filter(row=>(draft.region==='all'||row.region===draft.region)&&(!query||[row.name,row.province,row.region,s.castles?.[row.castleId]?.owner].join(' ').toLocaleLowerCase('ja-JP').includes(query))),blocked=helpers.writable===false||!eligible(game),problem=reason(game,draft,helpers,q);
  return `<section class="edo-salvo" data-edo-salvo-picker><header class="edo-salvo-heading"><span>江戸城の一斉出陣</span><h3>複数の攻撃先をまとめて選ぶ</h3><p>天下地図の城が対象です。1拠点につき指令1回を使い、選んだ総兵数を各部隊へ分けて同時に出陣します。</p><p class="edo-salvo-scope">通常の出陣と、共通フィールドの他プレイヤーへの出陣は同時3部隊までです。</p>${helpers.linked===false?'<p class="edo-salvo-scope">接続・保存を確認してから一斉攻撃できます。</p>':''}</header>
   <div class="edo-salvo-summary" aria-live="polite"><div><span>選択した攻撃先</span><strong>${num(draft.targets.length)}<small> / ${num(maximum)}拠点</small></strong></div><div><span>残り指令</span><strong>${num(s.command)}<small>回</small></strong></div><div><span>本隊の兵</span><strong>${num(s.troops)}<small>人</small></strong></div></div>
   <div class="edo-salvo-filters"><label for="edo-salvo-region">地域<select id="edo-salvo-region" data-edo-salvo-field="region"><option value="all"${draft.region==='all'?' selected':''}>全国</option>${regions.map(region=>`<option value="${esc(region)}"${draft.region===region?' selected':''}>${esc(region)}</option>`).join('')}</select></label><label for="edo-salvo-query">城・勢力で探す<input id="edo-salvo-query" type="search" data-edo-salvo-field="query" value="${esc(draft.query)}" placeholder="城名・勢力・国名"></label></div>
   <div class="edo-salvo-list-heading"><p>${num(filtered.length)}拠点を表示</p><button type="button" class="button small" data-action="edo-salvo-clear"${draft.targets.length&&!blocked?'':' disabled'}>選択を解除</button></div>
   <div class="edo-salvo-targets" aria-label="攻撃先を選択">${filtered.map(row=>{const id=key(row),checked=selected.has(id),full=!checked&&selected.size>=maximum,disabled=blocked||!checked&&(!row.ok||full),note=row.message&&row.ok===false?row.message:full?'残り指令の上限です。':'',inputId='edo-salvo-target-'+row.kind+'-'+row.targetId;return `<label class="edo-salvo-target${checked?' is-selected':''}${row.ok?'':' is-unavailable'}" data-stable-key="${esc(inputId)}" for="${esc(inputId)}"><input id="${esc(inputId)}" type="checkbox" data-edo-salvo-kind="${esc(row.kind)}" data-edo-salvo-target="${esc(row.targetId)}"${checked?' checked':''}${disabled?' disabled':''} aria-describedby="${esc(inputId)}-detail"><span><strong>${esc(row.name)}</strong><span id="${esc(inputId)}-detail">${esc(row.region)} · ${esc(row.province)}${row.province?'国':''} · ${row.kind==='branch'?'支拠点':'城郭'}</span>${note?`<span class="edo-salvo-target-reason">${esc(note)}</span>`:''}</span></label>`;}).join('')||'<p class="edo-salvo-empty">条件に合う拠点がありません。地域や検索条件を変更してください。</p>'}</div>
   <div class="edo-salvo-order"><label for="edo-salvo-troops">投入する総兵数</label><div class="edo-salvo-troops"><input id="edo-salvo-troops" type="number" inputmode="numeric" min="300" max="${numRaw(q.maxTroops??s.troops)}" step="1" value="${esc(draft.troops)}" data-edo-salvo-field="troops" aria-describedby="edo-salvo-troop-note"${blocked?' disabled':''}><span>人</span><button type="button" class="button" data-action="edo-salvo-max"${blocked||s.troops<300?' disabled':''}>最大</button></div><p id="edo-salvo-troop-note">1部隊300人以上、100万人まで。選んだ総兵数を各拠点へ均等に配分します。端数は選択順に1人ずつ配分します。</p><label for="edo-salvo-tactic">共通の戦法<select id="edo-salvo-tactic" data-edo-salvo-field="tactic"${blocked?' disabled':''}>${tactics.map(([id,label])=>`<option value="${id}"${draft.tactic===id?' selected':''}>${label}</option>`).join('')}</select></label>
    <h4>部隊の割り当て</h4>${allocationMarkup(game,q,draft.targets,rows)}<p class="edo-salvo-commander-note">出陣できる待機武将を各部隊に割り当てます。同じ武将を重複して出陣させません。</p><dl class="edo-salvo-cost"><div><dt>使用する指令</dt><dd>${num(q.commandCost??draft.targets.length)}回</dd></div><div><dt>使用する兵糧</dt><dd>${num(q.foodCost)}</dd></div><div><dt>出陣後の本隊</dt><dd>${q.ok?num(q.remainingTroops):'—'}人</dd></div><div><dt>出陣後の指令</dt><dd>${q.ok?num(s.command-q.commandCost):'—'}回</dd></div></dl><p class="edo-salvo-reason" data-edo-salvo-reason role="status"${problem?'':' hidden'}>${esc(problem)}</p><button type="button" class="button gold full" data-action="review-edo-salvo" aria-haspopup="dialog"${problem?' disabled':''}>出陣内容を確認</button>
   </div>
  </section>`;
 }
 function numRaw(value){return Math.max(0,Math.floor(Number(value)||0));}
 function renderReview(game,q,helpers={}){
  const count=q.targets?.length||q.allocations?.length||0,tactic=tactics.find(([id])=>id===(q.tactic||helpers.tactic))?.[1]||'',problem=helpers.reason||(helpers.linked===false?'接続・保存を確認してから一斉攻撃できます。':'');
  return `<section class="edo-salvo edo-salvo-review" data-edo-salvo-review><h3>${num(count)}拠点へ同時に出陣</h3><p>江戸城から、以下の部隊で天下地図の拠点へ出陣します。${tactic?'戦法は'+esc(tactic)+'です。':''}</p>${allocationMarkup(game,q)}<dl class="edo-salvo-cost"><div><dt>出陣する総兵数</dt><dd>${num(q.troops)}人</dd></div><div><dt>使用する指令</dt><dd>${num(q.commandCost)}回</dd></div><div><dt>使用する兵糧</dt><dd>${num(q.foodCost)}</dd></div><div><dt>本隊に残る兵</dt><dd>${num(q.remainingTroops)}人</dd></div></dl><p>各部隊は同時に出発し、移動距離に応じた時間で攻撃先に到着します。</p><p class="edo-salvo-reason" data-edo-salvo-review-status role="status"${problem?'':' hidden'}>${esc(problem)}</p></section>`;
 }
 const api={createDraft,updateDraft,quote,reason,render,renderReview,targetRows,eligible};global.SengokuEdoSalvoUI=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='object'?window:globalThis);
