/* Visible current court offices and relationship roles, separate from evaluation rank. */
(function(global){
 'use strict';
 // The server supplies current offices and the role of a Sento vassal.
 // Seal artwork is presentational and never grants or infers an appointment.
 const OFFICES=Object.freeze({
  参議:{kind:'official',seal:'fan',art:'<path d="M3 9q9-9 18 0l-9 12Z M7 7l5 14 5-14 M12 5v16"/>'},
  中納言:{kind:'official',seal:'scroll',art:'<path d="M5 4h12a2 2 0 0 1 2 2v2h-4V6a2 2 0 0 1 2-2 M5 4a2 2 0 0 0-2 2v11h11a2 2 0 0 0 0 4H5a2 2 0 0 1-2-2 M15 8v7 M6 9h6 M6 12h5"/>'},
  大納言:{kind:'official',seal:'book',art:'<path d="M12 7C9 4 6 4 3 5v13c4-1 7 0 9 3 2-3 5-4 9-3V5c-3-1-6-1-9 2v14 M6 9l3 1 M15 10l3-1"/>'},
  内大臣:{kind:'official',seal:'gate',art:'<path d="m2 10 10-6 10 6 M4 11h16 M6 12v6 M18 12v6 M10 12v6 M14 12v6 M3 20h18"/>'},
  右大臣:{kind:'official',seal:'feather',art:'<path d="M4 20 18 6 M7 17c-1-7 4-13 14-14-1 9-6 16-14 14Z M11 13v-4 M11 13h5"/>'},
  左大臣:{kind:'official',seal:'pine',art:'<path d="M12 21v-8 m-1 5-5-4 M13 15l5-4 M6 9 2 13h8L6 9Z M17 6l-5 5h10l-5-5Z M11 2 7 6h8l-4-4Z"/>'},
  太政大臣:{kind:'chancellor',seal:'stamp',art:'<path d="M8 11V9c0-2 2-2 2-4a2 2 0 0 1 4 0c0 2 2 2 2 4v2 M5 12h14v5H5z M3 20h18 M9 15h6"/>'},
  天皇:{kind:'emperor',seal:'sun',art:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2"/>'},
  上皇:{kind:'retired-emperor',seal:'moon',lineOnly:true,art:'<circle cx="12" cy="12" r="9"/><path d="M15 5a7 7 0 1 0 4 11 7 7 0 0 1-4-11Z M7 20h10"/>'},
  法皇:{kind:'cloistered-emperor',seal:'lotus',lineOnly:true,art:'<circle cx="12" cy="12" r="10"/><path d="M12 5c-4 4-4 7 0 11 4-4 4-7 0-11Z M12 16c-5 0-8-4-7-7 4 0 7 3 7 7Z M12 16c5 0 8-4 7-7-4 0-7 3-7 7Z M6 19h12"/>'},
  摂政:{kind:'regent',seal:'sceptre',lineOnly:true,art:'<path d="m12 2 4 5-4 5-4-5 4-5Z M12 12v9 M6 16h12 M8 21h8 M4 6l2 2 M20 6l-2 2"/>'},
  武官:{kind:'military',seal:'military',lineOnly:true,art:'<path d="m5 3 14 14 M3 5l14 14 M14 17l3-3 M17 19l2-2 M7 3H3v4 M6 18l12-12 M14 3h7v7 M4 16l4 4"/>'},
  院司:{kind:'inji',seal:'inji',lineOnly:true,art:'<path d="M5 3h11l3 3v15H5Z M15 3v4h4 M8 10h8 M8 14h5 M8 18h3"/><circle cx="16" cy="17" r="2"/>'}
 });
 const MILITARY_OFFICE=Object.freeze({title:'武官',kind:'military'});
 const MILITARY_RANKS=Object.freeze({
  konoe_shoso:{name:'近衛将曹',level:1},konoe_shogen:{name:'近衛将監',level:2},konoe_shosho:{name:'近衛少将',level:3},konoe_chujo:{name:'近衛中将',level:4},konoe_taisho:{name:'近衛大将',level:5}
 });
 const DEFAULT_MILITARY_RANK='konoe_shoso';
 const militaryRank=value=>typeof value==='string'&&Object.hasOwn(MILITARY_RANKS,value)?value:null;
 const militaryRoles=new Map(),militaryIdentityFloors=new Map();
 const HOUSES=Object.freeze({konoe:'近衛家',kujo:'九条家',ichijo:'一条家',nijo:'二条家',takatsukasa:'鷹司家'});
 // Family and social class are public presentation, separate from appointments.
 // Only an explicit server DTO supplies them; a title or saved clan cannot.
 function lineage(player){
  const value=player?.courtLineage;if(!value||!['kuge','imperial'].includes(value.class))return null;
  const houseId=value.houseId,houseName=Object.hasOwn(HOUSES,houseId)?HOUSES[houseId]:null,originalClan=typeof value.originalClan==='string'&&value.originalClan.trim()&&Array.from(value.originalClan).length<=80&&!/[\u0000-\u001f\u007f]/u.test(value.originalClan)?value.originalClan:null;
  if(houseId!=null&&!houseName)return null;
  if(value.class==='kuge')return{class:'kuge',className:'公家',houseId:houseName?houseId:null,houseName,originalClan,imperialHouseName:null,needsHouseSelection:!houseName};
  const name=value.imperialHouseName;
  if(name!==null&&(!houseName||typeof name!=='string'||!name.trim()||Array.from(name).length>80||/[\u0000-\u001f\u007f]/u.test(name)))return null;
  return{class:'imperial',className:'皇族',houseId,houseName,originalClan,imperialHouseName:name,needsHouseSelection:false};
 }
 const lineageText=player=>{const value=lineage(player);return value?value.className+(value.imperialHouseName||value.houseName?' · '+(value.imperialHouseName||value.houseName):value.class==='imperial'?'':' · 家柄未選択'):'';};
 const lineageMarkup=player=>{const value=lineage(player);return value?`<span class="public-court-lineage" data-court-class="${value.class}">${escape(lineageText(player))}</span>`:'';};
 const cache=new Map(),versions=new Map(),lineages=new Map(),lineageVersions=new Map(),clans=new Map(),clanVersions=new Map();
 let sequence=0,floor=0;
 const validId=value=>typeof value==='string'&&(/^(?:u_)[A-Za-z0-9_]{1,96}$/.test(value)||/^vc_[a-f0-9]{32}$/.test(value));
 const playerId=player=>typeof player==='string'?player:player?.playerId||player?.userId||player?.id||player?.sessionId;
 const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
 const relationName=value=>typeof value==='string'&&value.trim()&&Array.from(value).length<=80&&!/[\u0000-\u001f\u007f]/u.test(value)?value:null;
 // A player's campaign clan is also an economy/ownership key. Resolve their
 // visible affiliation separately, using the current public court snapshot.
 // Sparse DTOs may omit family data; only an explicit null clears it.
 function currentLineage(player){const id=playerId(player);return validId(id)&&lineageVersions.has(id)?lineages.get(id)||null:lineage(player);}
 function affiliationOffice(player){const id=playerId(player);return validId(id)&&versions.has(id)?normalize(cache.get(id)):office(player);}
 function originalClan(player){const id=playerId(player);return validId(id)&&clanVersions.has(id)?clans.get(id)||'浪人':relationName(player?.clan)||'浪人';}
 function royalAffiliation(player){return ['emperor','retired-emperor','cloistered-emperor'].includes(affiliationOffice(player)?.kind);}
 function clanName(player){
  if(royalAffiliation(player))return '天皇家';
  const family=currentLineage(player);
  if(family?.class==='imperial')return family.imperialHouseName||family.houseName||'天皇家';
  return family?.houseName||(family?'公家':originalClan(player));
 }
 function affiliationText(player){
  const family=currentLineage(player);
  if(royalAffiliation(player))return ['天皇家',family?.houseName].filter(Boolean).join(' · ');
  if(family)return family.className+' · '+(family.imperialHouseName||family.houseName||(family.class==='imperial'?'天皇家':'家柄未選択'));
  return originalClan(player);
 }
 function affiliationMarkup(player){
  const id=playerId(player),text=escape(affiliationText(player));
  return validId(id)?`<span class="public-court-affiliation" data-affiliation-player="${escape(id)}" data-affiliation-clan="${escape(originalClan(player))}">${text}</span>`:text;
 }
 function relations(player){
  const value=player?.courtRelations,self=playerId(player),seen=new Set();
  const person=entry=>entry&&validId(entry.id)&&entry.id.startsWith('u_')&&entry.id!==self&&relationName(entry.name)?{id:entry.id,name:entry.name,clan:relationName(entry.clan),houseName:relationName(entry.houseName),imperialHouseName:relationName(entry.imperialHouseName),...(Object.hasOwn(entry,'courtOffice')?{courtOffice:normalize(entry.courtOffice)}:{}),...(Object.hasOwn(entry,'courtLineage')?{courtLineage:lineage(entry)}:{}),...(militaryCandidate(entry)?militaryProfile(entry):{})}:null;
  const suzerain=person(value?.suzerain),vassals=[];
  for(const entry of Array.isArray(value?.vassals)?value.vassals.slice(0,50):[]){const member=person(entry);if(member&&!seen.has(member.id)&&member.id!==suzerain?.id){seen.add(member.id);vassals.push(member);}}
  const vassalCount=Number.isSafeInteger(value?.vassalCount)&&value.vassalCount>=vassals.length?value.vassalCount:vassals.length;
  return{suzerain,vassals,vassalCount};
 }
 function relationsMarkup(player){
  const value=relations(player);if(!value.suzerain&&!value.vassalCount)return '';
  const linked=entry=>`<span class="player-evaluation-person">${global.SengokuAvatar?.markup?.(entry,'inline')||''}${global.SengokuCityHonors?.slot?.(entry.id)||''}<button type="button" class="lord-profile-name" data-public-profile="${escape(entry.id)}" aria-label="${escape(entry.name)}の公開プロフィールを見る">${escape(entry.name)}</button>${slot(entry)}</span>`;
  const family=entry=>!Object.hasOwn(entry,'courtLineage')&&!lineageVersions.has(entry.id)&&!royalAffiliation(entry)&&(entry.imperialHouseName||entry.houseName)?escape(entry.imperialHouseName||entry.houseName):affiliationMarkup(entry);
  const lord=value.suzerain;
  return `<section class="lord-public-relations" aria-label="領主同士の主従関係"><h3>主従関係</h3>${lord?`<p>主君：${linked(lord)} · ${family(lord)}</p>`:''}${value.vassalCount?`<p>支配下の領主：${value.vassalCount.toLocaleString('ja-JP')}人</p><ul>${value.vassals.map(member=>`<li>${linked(member)} · ${family(member)}</li>`).join('')}</ul>${value.vassalCount>value.vassals.length?'<p>このプロフィールには最大50人を表示しています。</p>':''}`:''}</section>`;
 }
 const jurisdiction=value=>value?.kind==='official'&&['kyoto','external'].includes(value.jurisdiction)?value.jurisdiction:'';
 const appointer=value=>jurisdiction(value)==='external'&&value.appointedBy==='cloistered-emperor'?'cloistered-emperor':'';
 const normalizeOffice=value=>value&&typeof value==='object'&&typeof value.title==='string'&&Object.hasOwn(OFFICES,value.title)&&OFFICES[value.title].kind===value.kind?{title:value.title,kind:value.kind,...(jurisdiction(value)?{jurisdiction:jurisdiction(value)}:{}),...(appointer(value)?{appointedBy:appointer(value)}:{})}:null;
 function normalize(value){
  const primary=normalizeOffice(value);if(!primary)return null;
  const appointed=normalizeOffice(value.appointedOffice);
  if(jurisdiction(primary)!=='external'&&jurisdiction(appointed)==='external'&&appointer(appointed))primary.appointedOffice=appointed;
  const vassal=normalizeOffice(value.vassalOffice);
  if(primary.kind!=='inji'&&vassal?.kind==='inji')primary.vassalOffice=vassal;
  return primary;
 }
 const designation=value=>jurisdiction(value)==='kyoto'?'正式官職':jurisdiction(value)==='external'?'任命官職':'';
 const description=value=>value?.kind==='military'?'上皇による任命・兵士の強さ1.5倍':jurisdiction(value)==='kyoto'?'京都御所の正式官職':jurisdiction(value)==='external'?(appointer(value)?'法皇による任命官職':'太政大臣による任命官職'):'役職';
 const offices=value=>value?[value,...(value.appointedOffice?[value.appointedOffice]:[]),...(value.vassalOffice?[value.vassalOffice]:[])]:[];
 const officeText=value=>offices(value).map(office=>office.title+(designation(office)?'（'+description(office)+'）':'')).join(' · ');
 const FIELDS=[['playerId','playerCourtOffice'],['ownerId','ownerCourtOffice'],['authorId','authorCourtOffice'],['targetPlayerId','targetCourtOffice'],['attackerPlayerId','attackerCourtOffice'],['defenderPlayerId','defenderCourtOffice'],['actorPlayerId','actorCourtOffice'],['lordPlayerId','lordCourtOffice'],['previousLordPlayerId','previousLordCourtOffice']];
 const SKIP=new Set(['save','state','entitlements','staffBase','appearance','courtOffice','courtLineage']);
 function militaryCandidate(player,prefix=''){
  if(!player||typeof player!=='object')return null;
  const flag=player[prefix?prefix+'IsMilitaryOfficer':'isMilitaryOfficer'],revision=player[prefix?prefix+'MilitaryRevision':'militaryRevision'];
  if(typeof flag!=='boolean'||!Number.isSafeInteger(revision)||revision<0)return null;
  return{isMilitaryOfficer:flag,militaryRevision:revision,militaryRank:flag?militaryRank(player[prefix?prefix+'MilitaryRank':'militaryRank']):null};
 }
 function mergeMilitary(known,candidate){
  if(!candidate)return known||null;
  if(!known||candidate.militaryRevision>known.militaryRevision)return candidate;
  if(candidate.militaryRevision<known.militaryRevision||!known.isMilitaryOfficer)return known;
  // A dismissal wins a conflicting response at the same revision. Sparse
  // legacy DTOs can fill an unknown rank, but cannot overwrite a known one.
  // Round-tripped default ranks stay unknown until an explicit different
  // rank arrives, so normalization cannot block same-revision enrichment.
  if(!candidate.isMilitaryOfficer)return candidate;
  return !known.militaryRank&&candidate.militaryRank&&candidate.militaryRank!==DEFAULT_MILITARY_RANK?candidate:known;
 }
 function militaryProfile(player){
  const value=mergeMilitary(militaryRoles.get(playerId(player)),militaryCandidate(player))||{isMilitaryOfficer:false,militaryRevision:0,militaryRank:null};
  const rank=value.isMilitaryOfficer?value.militaryRank||DEFAULT_MILITARY_RANK:null;
  return{isMilitaryOfficer:value.isMilitaryOfficer,militaryRevision:value.militaryRevision,militaryRank:rank,militaryRankName:rank?MILITARY_RANKS[rank].name:null,militaryRankLevel:rank?MILITARY_RANKS[rank].level:0};
 }
 const hasMilitary=player=>militaryProfile(player).isMilitaryOfficer;
 const militaryOffice=player=>{const value=militaryProfile(player);return value.isMilitaryOfficer?{...MILITARY_OFFICE,militaryRank:value.militaryRank}:null;};
 const militaryText=player=>{const value=militaryProfile(player);return value.isMilitaryOfficer?'武官・'+value.militaryRankName:'';};
 const officeMilitaryRank=value=>value?.kind==='military'?militaryRank(value.militaryRank)||DEFAULT_MILITARY_RANK:'';
 let lastSpeechHint='';
 function selfSpeechHint(){
  const id=global.SengokuSocial?.getPublicCourtIdentity?.();
  if(!id||!versions.has(id))return '上皇・法皇の言葉は送信時に古語に変換します。';
  const kind=cache.get(id)?.kind;
  return kind==='retired-emperor'||kind==='cloistered-emperor'?'送信時に、入力した言葉を古語に変換します。':'上位の領主へは敬語で送信します。';
 }
 function speechHint(id){return `<small id="${escape(id)}" data-self-speech-hint>${selfSpeechHint()}</small>`;}
 function refresh(){
  const nodes=selector=>global.SengokuLiveDOM?.nodes?.(selector)||global.document?.querySelectorAll?.(selector)||[];
  const hint=selfSpeechHint();
  if(hint!==lastSpeechHint){
   lastSpeechHint=hint;
   for(const node of nodes('[data-self-speech-hint]'))node.textContent=hint;
  }
  for(const node of nodes('[data-affiliation-player]')){
   const text=affiliationText({id:node.dataset.affiliationPlayer,clan:node.dataset.affiliationClan});
   if(node.textContent!==text)node.textContent=text;
  }
  for(const node of nodes('[data-court-player]')){
   const id=node.dataset.courtPlayer,current=node.dataset.courtSelf==='true'?selfOffice(id):office(id);
   // Keep the mounted artwork and its fallback state on unchanged polls.
   const appointed=node.dataset.courtSelf!=='true'||global.SengokuSocial?.getPublicCourtIdentity?.()===id?militaryOffice(id):null,visible=[...offices(current),...(appointed?[appointed]:[])];
   if(visible.length&&node.childNodes?.length===visible.length&&visible.every((value,index)=>{const child=node.childNodes[index];return child?.dataset?.courtSeal===OFFICES[value.title].seal&&(child.dataset.courtJurisdiction||'')===jurisdiction(value)&&(child.dataset.courtAppointer||'')===appointer(value)&&(child.dataset.courtMilitaryRank||'')===officeMilitaryRank(value);}))continue;
   if(!visible.length&&node.childNodes?.length===0)continue;
   const html=badgeMarkup(current,appointed);
   // This slot owns its entire contents. Record replacements so its parent
   // can reconcile the same badge after the asynchronously loaded office arrives.
   const stable=global.SengokuStableDOM;
   if(stable){
    stable.forget(node);
    stable.patch(node,html);
   }else if(node.innerHTML!==html)node.innerHTML=html;
  }
 }
 function update(payload,{requestSequence}={}){
  const revision=Number.isSafeInteger(requestSequence)?requestSequence:++sequence;if(revision<floor)return payload;
  sequence=Math.max(sequence,revision);
  const accept=(id,value)=>{if(revision<(versions.get(id)||0))return;versions.set(id,revision);cache.set(id,normalize(value));};
  const acceptLineage=(id,value)=>{if(revision<(lineageVersions.get(id)||0))return;lineageVersions.set(id,revision);lineages.set(id,lineage({courtLineage:value}));};
  const acceptClan=(id,value)=>{if(revision<(clanVersions.get(id)||0))return;const name=relationName(value);if(!name)return;clanVersions.set(id,revision);clans.set(id,name);};
  const acceptMilitary=(id,value,prefix='')=>{if(revision<(militaryIdentityFloors.get(id)||0))return;const next=mergeMilitary(militaryRoles.get(id),militaryCandidate(value,prefix));if(next)militaryRoles.set(id,next);};
  function visit(value){
   if(!value||typeof value!=='object')return;
   const id=playerId(value);
   if(validId(id)){
    acceptMilitary(id,value);
    if(Object.hasOwn(value,'courtOffice'))accept(id,value.courtOffice);
    if(Object.hasOwn(value,'courtLineage'))acceptLineage(id,value.courtLineage);
    if(Object.hasOwn(value,'clan'))acceptClan(id,value.clan);
   }
   for(const [idKey,officeKey]of FIELDS)if(validId(value[idKey])){
    const prefix=officeKey.replace(/CourtOffice$/,'');
    acceptMilitary(value[idKey],value,prefix);
    if(Object.hasOwn(value,officeKey))accept(value[idKey],value[officeKey]);
    const lineageKey=officeKey.replace(/CourtOffice$/,'CourtLineage');
    if(Object.hasOwn(value,lineageKey))acceptLineage(value[idKey],value[lineageKey]);
   }
   for(const [key,child]of Object.entries(value))if(!SKIP.has(key)&&!/Court(?:Office|Lineage)$/.test(key))visit(child);
  }
  visit(payload);
  // Only the explicit shared base DTO carries verified construction owners.
  // Local saves and their nested projections remain outside the identity cache.
  const jobs=payload?.staffBase?.jobs;
  if(Array.isArray(jobs))for(const job of jobs){const owner=job?.startedBy;if(validId(owner?.id))visit(owner);}
  refresh();return payload;
 }
 function office(player){
  if(typeof player==='string')return normalize(cache.get(player));
  if(player&&Object.hasOwn(player,'courtOffice'))return normalize(player.courtOffice);
  return normalize(cache.get(playerId(player)));
 }
 function badgeTitle(title,source,appointedBy,rankId){
  if(typeof title!=='string'||!Object.hasOwn(OFFICES,title))return '';
  const {kind,seal,art,lineOnly}=OFFICES[title];
  const current={title,kind,jurisdiction:source,appointedBy,militaryRank:rankId},scope=jurisdiction(current),rank=officeMilitaryRank(current),rankName=rank?MILITARY_RANKS[rank].name:'',caption=rank?'武官':designation(current),label=description(current)+'：'+title+(rankName?'・'+rankName:'');
  const relief=lineOnly?'':`<img class="public-court-relief" src="assets/court-badges/${seal}-relief.webp" width="24" height="24" alt="" decoding="async" loading="lazy" draggable="false">`;
  const linework=`<svg class="public-court-linework${lineOnly?' public-court-linework-only':''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${art}</svg>`;
  const icon=`<span class="public-court-icon" data-stable-key="court-seal-${seal}" aria-hidden="true">${relief}${linework}</span>`;
  return `<span class="public-court-badge public-court-${kind}" data-court-seal="${seal}"${scope?` data-court-jurisdiction="${scope}"`:''}${appointer(current)?` data-court-appointer="${appointer(current)}"`:''}${rank?` data-court-military-rank="${rank}"`:''} role="img" aria-label="${label}" title="${label}">${icon}<span class="public-court-labels">${caption?`<span class="public-court-designation">${caption}</span>`:''}<span class="public-court-title">${rankName||title}</span></span></span>`;
 }
 // Resource errors do not bubble. Capture them once for every newly mounted
 // office, so an uncached badge still has its own seal when playing offline.
 global.document?.addEventListener?.('error',event=>{
  if(event.target?.matches?.('img.public-court-relief'))event.target.hidden=true;
 },true);
 function badgeMarkup(current,military=null){return [...offices(current),...(military?[military]:[])].map(value=>badgeTitle(value.title,value.jurisdiction,value.appointedBy,value.militaryRank)).join('');}
 function badge(player){return badgeMarkup(office(player),militaryOffice(player));}
 function slot(player){const id=playerId(player);return validId(id)?`<span class="public-court-slot" data-court-player="${escape(id)}">${badge(player)}</span>`:badge(player);}
 // Self badges follow the verified current connection, never an old campaign,
 // cached role flag, or a caller-supplied office on an arbitrary player object.
 function selfOffice(player){const id=playerId(player),current=global.SengokuSocial?.getPublicCourtIdentity?.();return validId(id)&&id===current?office(id):null;}
 function selfBadge(player){const id=playerId(player);return badgeMarkup(selfOffice(player),id===global.SengokuSocial?.getPublicCourtIdentity?.()?militaryOffice(id):null);}
 function selfSlot(player){const id=playerId(player);return validId(id)?`<span class="public-court-slot public-court-self" data-court-player="${escape(id)}" data-court-self="true">${selfBadge(id)}</span>`:'';}
 function forget(player){const id=playerId(player);if(!validId(id))return;const revision=++sequence;for(const revisions of [versions,lineageVersions,clanVersions,militaryIdentityFloors])revisions.set(id,revision);for(const values of [cache,lineages,clans,militaryRoles])values.delete(id);refresh();}
 const api={militaryProfile,hasMilitary,lineage,lineageText,lineageMarkup,currentLineage,clanName,affiliationText,affiliationMarkup,relations,relationsMarkup,speechHint,update,office,badge,badgeTitle,slot,selfOffice,selfBadge,selfSlot,selfText:player=>[officeText(selfOffice(player)),playerId(player)===global.SengokuSocial?.getPublicCourtIdentity?.()?militaryText(playerId(player)):''].filter(Boolean).join(' · '),forget,refresh,normalize,beginRequest:()=>++sequence,text:player=>[officeText(office(player)),militaryText(player)].filter(Boolean).join(' · '),clear(){for(const values of [cache,versions,lineages,lineageVersions,clans,clanVersions,militaryRoles,militaryIdentityFloors])values.clear();floor=++sequence;refresh();}};global.SengokuPublicCourt=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);

