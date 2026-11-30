/* Shared, lightweight formation selection at the point of departure. */
(function(global){
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=value=>Math.max(0,Math.floor(Number(value)||0)).toLocaleString('ja-JP');
  const same=(a,b)=>a.length===b.length&&a.every((id,index)=>id===b[index]);
  const positions=['大将','副将','副将'];
  const fail=message=>({ok:false,changed:false,message});
  const viewCache=new WeakMap();
  function officerViews(game,owned){
    // Health and travel time do not change names or rank-adjusted base stats.
    // Reuse this display data during ticks; all duty checks remain fresh below.
    const signature=JSON.stringify([owned,game.state.officerVariants,Boolean(game.isAdmin),Boolean(game.isDeputy)]),cached=viewCache.get(game);
    if(cached?.signature===signature&&cached.roster===game.roster)return cached.rows;
    const rows=game.officerViews?game.officerViews(owned):owned.map(id=>game.officer?.(id)||{id,name:id});
    viewCache.set(game,{signature,roster:game.roster,rows});return rows;
  }
  function activeMarches(game){
    const s=game.state,read=global.SengokuEngine?.activeMarches||game.constructor?.activeMarches;
    return read?read(s):[s.march,...(Array.isArray(s.marchQueue)?s.marchQueue:[])].filter(Boolean);
  }
  function getModel(game){
    if(!game?.state)return{ok:false};
    const s=game.state,owned=[...new Set(s.officers||[])],marches=activeMarches(game),limit=global.SengokuEngine?.maxConcurrentMarches||game.constructor?.maxConcurrentMarches||3;
    const marching=new Set(marches.flatMap(m=>m.profile?.army||m.army||[])),stationed=new Set((s.branches||[]).flatMap(b=>b.commanders||[])),governors=new Set(Object.values(s.governors||{}));
    const views=officerViews(game,owned);
    const rows=views.filter(Boolean).map(officer=>{
      const inMarch=marching.has(officer.id);
      const duty=inMarch?'進軍中':stationed.has(officer.id)?'支拠点に配置中':governors.has(officer.id)?'奉行に任命中':'';
      return{id:officer.id,name:officer.name||officer.id,lead:Number(officer.lead)||0,valor:Number(officer.valor)||0,duty,marching:inMarch,ready:!duty};
    });
    const byId=new Map(rows.map(row=>[row.id,row])),current=[...(s.army||[])],full=marches.length>=limit;
    const reasonFor=ids=>{
      if(!Array.isArray(ids)||!ids.length||ids.length>3||new Set(ids).size!==ids.length)return'編成内容を確認してください。';
      if(ids.some(id=>!byId.has(id)))return'所持していない武将が含まれています。';
      const busy=ids.map(id=>byId.get(id)).find(row=>!row.ready);
      return busy?busy.name+'は'+busy.duty+'です。':'';
    };
    const presets=(s.progress?.presets||[]).filter(p=>Number.isInteger(p.slot)&&p.slot>=0&&p.slot<5).map(p=>({slot:p.slot,name:p.name,army:[...(p.army||[])],names:(p.army||[]).map(id=>byId.get(id)?.name||id),selected:same(current,p.army||[]),reason:reasonFor(p.army)})).sort((a,b)=>a.slot-b.slot);
    const active=marches.map(m=>({id:m.id,name:m.targetName||m.travel?.targetName||m.targetCastleName||m.castleName||game.castle?.(m.targetCastleId)?.name||m.targetCastleId||'目的地',troops:m.troops,army:(m.profile?.army||m.army||[]).map(id=>byId.get(id)?.name||id)}));
    return{ok:true,limit,full,active,current,currentRows:current.map(id=>byId.get(id)||{id,name:id,duty:'所持情報を確認',ready:false}),currentReason:current.length?reasonFor(current):'',rows,byId,presets,available:rows.filter(row=>row.ready),remaining:Math.max(0,limit-marches.length)};
  }
  function markup(game,{disabled=false,actionAttribute='data-action',actionPrefix='attack-army-'}={}){
    const m=getModel(game);if(!m.ok)return'';
    const locked=disabled||m.full,attribute=/^data-[a-z][a-z0-9-]*$/.test(actionAttribute)?actionAttribute:'data-action';
    const action=name=>attribute+'="'+esc(actionPrefix+name)+'"';
    const slots=Array.from({length:m.limit},(_,index)=>{const march=m.active[index];return`<li class="attack-army-march${march?' is-marching':''}" data-attack-army-march="${index}"><span class="attack-army-march-title">第${index+1}部隊 <b>${march?'進軍中':'空き枠'}</b></span>${march?`<strong>${esc(march.name)}</strong><span>${num(march.troops)}人</span><small>${esc(march.army.join('・')||'武将未編成')}</small>`:'<span>追加の出陣に使えます</span>'}</li>`;}).join('');
    const current=Array.from({length:3},(_,index)=>{const row=m.currentRows[index];return`<li class="attack-army-officer${row&&!row.ready?' is-busy':''}"><span>${positions[index]}</span><strong>${esc(row?.name||'未選択')}</strong>${row?.duty?`<small>${esc(row.duty)}</small>`:''}</li>`;}).join('');
    const presets=m.presets.length?`<div class="attack-army-presets" aria-label="保存済みの編成">${m.presets.map(p=>`<button type="button" class="attack-army-preset" ${action('preset')} data-army-preset="${p.slot}" aria-pressed="${p.selected}"${locked||p.reason?' disabled':''}><strong>${esc(p.name)}</strong><span>${esc(p.names.join('・'))}</span><small>${esc(p.reason||(p.selected?'選択中':'この編成を選ぶ'))}</small></button>`).join('')}</div>`:'<p class="attack-army-note">「軍団」の編成セットに保存すると、ここから選べます。</p>';
    const ordered=[...m.rows].sort((a,b)=>Number(b.ready)-Number(a.ready)||(b.lead+b.valor)-(a.lead+a.valor)||a.name.localeCompare(b.name,'ja'));
    const selectors=Array.from({length:3},(_,index)=>`<label class="attack-army-select"><span>${positions[index]}${index?' '+index:''}</span><select data-attack-army-slot="${index}" aria-label="出陣部隊の${positions[index]}${index?' '+index:''}"${locked?' disabled':''}><option value=""${!m.current[index]?' selected':''}>未選択</option>${ordered.map(row=>`<option value="${esc(row.id)}"${m.current[index]===row.id?' selected':''}${!row.ready?' disabled':''}>${esc(row.name)} · 統率${num(row.lead)} 武勇${num(row.valor)}${row.duty?' · '+esc(row.duty):''}</option>`).join('')}</select></label>`).join('');
    return`<section class="attack-army" aria-label="出陣部隊を選ぶ"><div class="attack-army-heading"><h4>出陣部隊を選ぶ</h4><span>進軍中 <b>${m.active.length} / ${m.limit}</b> 部隊</span></div><ol class="attack-army-marches" aria-label="進軍枠">${slots}</ol>${m.full?'<p class="attack-army-warning">3部隊が進軍中です。部隊の到着と戦果の確定後に、次の出陣ができます。</p>':''}<div class="attack-army-current"><span class="attack-army-label">今回の編成</span><ol class="attack-army-officers">${current}</ol></div>${m.currentReason?`<p class="attack-army-warning">${esc(m.currentReason)} 待機中の武将に切り替えてください。</p>`:''}<button type="button" class="attack-army-auto" ${action('auto')}${locked||!m.available.length||!global.SengokuArmyPlanner?.build?' disabled':''}>待機武将で自動編成</button><p class="attack-army-note">待機武将 ${num(m.available.length)}名から選択。編成を選んだ後に、兵数・戦法を確認して出陣します。</p>${presets}<details class="attack-army-manual" data-stable-key="attack-army-manual"><summary>武将を個別に選ぶ</summary><div class="attack-army-selects">${selectors}</div><p class="attack-army-note">進軍中・奉行・支拠点に配置中の武将は選択できません。</p></details></section>`;
  }
  function apply(game,{kind,slot,id,tactic='balanced'}={}){
    let model=getModel(game);if(!model.ok||typeof game.assignArmy!=='function')return fail('軍団の情報を確認できませんでした。');
    if(model.full)return fail('進軍は同時に3部隊までです。部隊の到着と戦果の確定をお待ちください。');
    let ids,partial=false;
    if(kind==='auto'){
      const planner=global.SengokuArmyPlanner;if(!planner?.build||!planner?.validity)return fail('自動編成を準備できませんでした。');
      const plan=planner.build(game,{tactic,includeGovernors:false});if(!plan.ok)return fail(plan.message);
      const check=planner.validity(game,plan.ids);if(!check.ok)return fail(check.message);
      ids=[...plan.ids];model=getModel(game);
    }else if(kind==='preset'){
      const p=model.presets.find(row=>row.slot===slot);if(!p)return fail('編成セットがありません。');if(p.reason)return fail(p.reason);
      ids=[...p.army];
    }else if(kind==='officer'){
      if(!Number.isInteger(slot)||slot<0||slot>2||typeof id!=='string')return fail('武将の選択を確認してください。');
      ids=[...model.current];if((ids[slot]||'')===id)return{ok:true,changed:false,message:'現在の編成が選択されています。'};
      if(id){const chosen=model.byId.get(id);if(!chosen)return fail('所持している武将から選んでください。');if(!chosen.ready)return fail(chosen.name+'は'+chosen.duty+'です。');}
      const previous=ids[slot],existing=id?ids.indexOf(id):-1;
      if(existing>=0)ids[existing]=previous||'';
      ids[slot]=id;ids=ids.filter(Boolean);partial=true;
    }else return fail('選択する編成を確認してください。');
    if(model.full)return fail('進軍は同時に3部隊までです。部隊の到着をお待ちください。');
    if(same(ids,model.current))return{ok:true,changed:false,message:'現在の編成が選択されています。'};
    if(ids.length>3||new Set(ids).size!==ids.length)return fail('武将を重複なく3名まで選んでください。');
    for(const officerId of ids){const row=model.byId.get(officerId);if(!row)return fail('所持武将が変わりました。編成を選び直してください。');if(!row.ready&&!(partial&&row.marching&&model.current.includes(officerId)))return fail(row.name+'は'+row.duty+'です。');}
    const result=game.assignArmy(ids);return{...result,changed:result.ok===true,message:result.ok?'出陣部隊を選択しました。兵数と戦法を確認してください。':result.message};
  }
  const api={getModel,markup,apply};
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(global)global.SengokuAttackArmy=api;
})(typeof window==='object'?window:globalThis);
