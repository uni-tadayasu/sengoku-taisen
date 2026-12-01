/* Muromachi: one server-appointed sovereign, durable commands and server-timed powers. */
(function(global){
'use strict';
const API='/muromachi',STORE='sengoku-muromachi-pending-v1:',ID=/^[A-Za-z0-9:_-]{1,150}$/;
const RES={gold:'金銭',rice:'兵糧',wood:'木材',stone:'石材'},ACTIONS={ritual:'豊穣の儀式',suppress:'武士への抑制令',subjugate:'朝廷関係者を支配下へ',ninja:'忍者による資源奪取'};
const SHARING_RES={...RES,magatama:'勾玉'},SHARING_KEYS=Object.keys(SHARING_RES);
const NINJA_REJECTIONS=new Set(['INVALID_INPUT','INVALID_TARGET','REQUEST_ID_REUSED','MUROMACHI_REQUIRED','MUROMACHI_TERM_CHANGED','PLAYER_NOT_FOUND','MUROMACHI_TARGET_PROTECTED','MUROMACHI_COURT_TARGET_REQUIRED','MUROMACHI_SAVE_REQUIRED','MUROMACHI_RESOURCE_SHORTAGE','MUROMACHI_CHANGED']);
const copy=v=>JSON.parse(JSON.stringify(v)),integer=v=>Number.isSafeInteger(v)&&v>=0,time=v=>integer(v)&&Number.isFinite(new Date(v).getTime());
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Math.max(0,Math.floor(Number(v)||0)).toLocaleString('ja-JP');
function person(v){if(!v||!ID.test(String(v.id||''))||typeof v.name!=='string'||!v.name||v.name.length>150)return null;return{id:String(v.id),name:v.name,clan:typeof v.clan==='string'?v.clan.slice(0,80):'',courtRelated:v.courtRelated===true,warrior:v.warrior===true,avatarVersion:typeof v.avatarVersion==='string'?v.avatarVersion:null};}
function effect(v,multiplier){if(!v||typeof v.active!=='boolean'||v.multiplier!==multiplier||!['startedAt','expiresAt','nextAvailableAt'].every(k=>v[k]===null||time(v[k])))return null;if(v.active&&(!time(v.startedAt)||!time(v.expiresAt)||v.expiresAt<=v.startedAt))return null;return{active:v.active,multiplier,startedAt:v.startedAt,expiresAt:v.expiresAt,nextAvailableAt:v.nextAvailableAt};}
function cleanProductionSharing(v){
 if(!v||v.version!==1||v.cap!==100000000||v.automatic!==true||!integer(v.targetCount)||!v.resources||!v.monthlyProduction||!SHARING_KEYS.every(k=>integer(v.resources[k])&&v.resources[k]<=v.cap&&Number.isSafeInteger(v.monthlyProduction[k]))||!Array.isArray(v.activeResources)||v.activeResources.length>SHARING_KEYS.length||new Set(v.activeResources).size!==v.activeResources.length||v.activeResources.some(k=>!Object.hasOwn(SHARING_RES,k))||SHARING_KEYS.some(k=>v.activeResources.includes(k)!==(v.resources[k]===v.cap&&v.monthlyProduction[k]>0)))return null;
 const amounts=value=>value&&SHARING_KEYS.every(k=>integer(value[k]))?Object.fromEntries(SHARING_KEYS.map(k=>[k,value[k]])):null;
 let lastDistribution=null;
 if(v.lastDistribution!==null){const d=v.lastDistribution,perRecipient=amounts(d?.perRecipient);if(!d||!time(d.at)||!integer(d.recipientCount)||!perRecipient||!Object.values(perRecipient).some(n=>n>0))return null;lastDistribution={at:d.at,recipientCount:d.recipientCount,perRecipient};}
 return{version:1,cap:v.cap,automatic:true,resources:Object.fromEntries(SHARING_KEYS.map(k=>[k,v.resources[k]])),monthlyProduction:Object.fromEntries(SHARING_KEYS.map(k=>[k,v.monthlyProduction[k]])),activeResources:[...v.activeResources],targetCount:v.targetCount,lastDistribution};
}
function clean(v){
 const m=v?.muromachi;if(v?.ok!==true||!m||m.version!==1||typeof m.available!=='boolean'||m.base?.id!=='muromachi_dono'||m.base.name!=='室町殿'||m.title!=='上皇'||m.rank!=='正一位'||!time(m.serverNow)||m.termId!==null&&!ID.test(String(m.termId||''))||m.available&&!m.termId)return null;
 const ritual=effect(m.ritual,1.5),suppression=effect(m.suppression,.5),holder=m.holder===null?null:person(m.holder),targets=Array.isArray(m.targets)?m.targets.map(person):null,subjects=Array.isArray(m.subjects)?m.subjects.map(person):null;
 if(!ritual||!suppression||!targets||targets.length>100||targets.some(v=>!v)||!subjects||subjects.some(v=>!v)||m.holder!==null&&!holder||!Array.isArray(m.facilities)||(m.available?m.facilities.length!==8:![0,8].includes(m.facilities.length))||m.facilities.some(f=>!ID.test(String(f?.id||''))||typeof f.name!=='string'||!f.name||!integer(f.level))||new Set(m.facilities.map(f=>f.id)).size!==m.facilities.length)return null;
 return{version:1,available:m.available,reason:typeof m.reason==='string'?m.reason.slice(0,1000):'',termId:m.termId,revision:integer(m.revision)?m.revision:0,holder,base:{id:'muromachi_dono',name:'室町殿'},rank:'正一位',title:'上皇',serverNow:m.serverNow,ritual,suppression,targets,subjects,productionSharing:m.available?cleanProductionSharing(m.productionSharing):null,facilities:m.facilities.map(f=>({id:f.id,name:f.name,level:f.level})),history:Array.isArray(m.history)?m.history.filter(r=>r&&typeof r.action==='string'&&Object.hasOwn(ACTIONS,r.action)).slice(0,30).map(r=>({action:r.action,at:time(r.at)?r.at:null,targetName:typeof (r.targetName??r.target?.name)==='string'?(r.targetName??r.target.name).slice(0,150):'',summary:typeof r.summary==='string'?r.summary.slice(0,500):r.action==='ninja'&&cleanAmounts(r.amounts)?Object.keys(RES).filter(k=>r.amounts[k]>0).map(k=>RES[k]+' '+num(r.amounts[k])).join(' / '):''})):[]};
}
function cleanAmounts(v){if(!v||Object.keys(v).sort().join(',')!=='gold,rice,stone,wood'||Object.values(v).some(n=>!integer(n)||n>100000000)||!Object.values(v).some(n=>n>0))return null;return Object.fromEntries(Object.keys(RES).map(k=>[k,v[k]]));}
function createController(options={}){
 const context=options.getContext||(()=>global.SengokuSocial?.getExpansionContext?.()||{}),request=options.request||((route,o)=>global.SengokuSocial.muromachiRequest(route,o)),uuid=options.uuid||(()=>global.crypto.randomUUID()),now=options.now||(()=>Date.now()),onChange=options.onChange||(()=>{});
 const cloudSync=()=>options.cloudSync||global.SengokuCloudSync;
 let storage=options.storage;try{storage||=global.localStorage;}catch{}
 let generation=0,sequence=0,stamp='',emittedStamp='',disposed=false;
 const empty=()=>({ownerId:'',authorized:false,signedIn:false,view:null,loading:false,sending:false,query:'',error:'',status:'',confirmation:null,pending:null,receivedAt:0,amounts:{gold:'',rice:'',wood:'',stone:''},ninjaTarget:''});let state=empty();
 const auth=()=>{const c=context(),owner=String(c.playerId||c.user?.id||''),signedIn=!!owner&&String(c.user?.id||'')===owner&&!c.pending&&!c.banned&&c.user.isBanned!==true;return{owner,signedIn,authorized:signedIn&&c.user.isSecondaryOperator===true,stamp:JSON.stringify([owner,c.epoch,c.privilegeEpoch,c.accountEpoch,c.user?.isSecondaryOperator===true,c.pending,c.banned,c.user?.isBanned===true])};};
 const key=id=>STORE+encodeURIComponent(id);
 function validPending(p,owner){const b=p?.body;if(p?.ownerId!==owner||!b||!Object.hasOwn(ACTIONS,b.action)||!ID.test(String(b.requestId||''))||!ID.test(String(b.termId||''))||b.confirmed!==true||['ninja','subjugate'].includes(b.action)&&(!ID.test(String(b.targetPlayerId||''))||b.targetPlayerId===owner)||b.action==='ninja'&&!cleanAmounts(b.amounts))return null;return copy(p);}
 function saved(owner){try{return validPending(JSON.parse(storage?.getItem(key(owner))||'null'),owner);}catch{return null;}}
 function persist(record){try{const text=JSON.stringify(record);storage.setItem(key(record.ownerId),text);return storage.getItem(key(record.ownerId))===text;}catch{return false;}}
 function forget(record){try{if(saved(record.ownerId)?.body.requestId===record.body.requestId)storage.removeItem(key(record.ownerId));}catch{}}
 function identity(){const c=auth();if(c.stamp!==stamp){stamp=c.stamp;generation++;sequence++;state={...empty(),ownerId:c.owner,signedIn:c.signedIn,authorized:c.authorized,pending:c.authorized?saved(c.owner):null};}return c;}
 const current=(g,k)=>!disposed&&generation===g&&stamp===k&&auth().stamp===k;
 function snapshot(){identity();return copy(state);}
 function emit(){if(!disposed){const value=snapshot();emittedStamp=stamp;onChange(value);}}
 function adopt(value){const view=clean(value);if(!view)throw Error('室町殿の在位者・能力・施設情報を確認できませんでした。');if(view.available&&(!state.authorized||view.holder?.id!==state.ownerId))throw Error('室町殿の在位者と接続中の領主が一致しません。');state.view=view;state.receivedAt=now();}
 async function refresh(){const c=identity();if(disposed||!c.signedIn||state.loading||state.sending)return false;const g=generation,k=stamp,seq=++sequence;state.loading=true;state.error='';emit();try{const value=await request(API+(state.query.trim()?'?q='+encodeURIComponent(state.query.trim()):''),{method:'GET'});if(!current(g,k)||seq!==sequence){identity();return false;}adopt(value);return true;}catch(e){if(current(g,k)&&seq===sequence)state.error=e.message||'室町殿を確認できませんでした。';return false;}finally{if(current(g,k)&&seq===sequence){state.loading=false;emit();}}}
 function setQuery(v){identity();if(state.sending||state.pending||state.confirmation)return false;state.query=String(v||'').slice(0,80);return true;}
 function setAmount(resource,value){identity();if(!Object.hasOwn(RES,resource)||state.sending||state.pending||state.confirmation)return false;state.amounts[resource]=String(value||'').slice(0,9);return true;}
 function setNinjaTarget(value){identity();if(state.sending||state.pending||state.confirmation)return false;state.ninjaTarget=ID.test(String(value||''))?String(value):'';return true;}
 const estimatedNow=()=>state.view?state.view.serverNow+Math.max(0,now()-state.receivedAt):now();
 function prepare(action,targetId){identity();if(!state.authorized||!state.view?.available||state.loading||state.sending||state.pending||state.confirmation||!Object.hasOwn(ACTIONS,action))return false;
  const effect=action==='ritual'?state.view.ritual:action==='suppress'?state.view.suppression:null;if(effect&&effect.nextAvailableAt>estimatedNow()){state.error='効果時間が終わってから、もう一度発動できます。';emit();return false;}
  let target=null,amounts=null;if(['subjugate','ninja'].includes(action)){target=state.view.targets.find(p=>p.id===(targetId||state.ninjaTarget));if(!target||target.id===state.ownerId||action==='subjugate'&&!target.courtRelated){state.error='一覧から対象の領主を確認してください。';emit();return false;}}
  if(action==='ninja'){amounts=cleanAmounts(Object.fromEntries(Object.keys(RES).map(k=>[k,state.amounts[k]===''?0:/^\d{1,9}$/.test(state.amounts[k])?Number(state.amounts[k]):NaN])));if(!amounts){state.error='奪取する資源は各0〜100,000,000、1種類以上を1以上で指定してください。';emit();return false;}}
  state.confirmation={action,termId:state.view.termId,target:target?copy(target):null,amounts};state.error='';state.status='';emit();return true;
 }
 function cancel(){identity();if(state.sending||state.pending)return false;state.confirmation=null;emit();return true;}
 async function synchronize(value,record,g,k){
  if(options.synchronize)return(await options.synchronize(value))?.ok!==false;
  const sync=cloudSync(),ninja=record.body.action==='ninja',hasRevision=integer(value.revision);
  if(ninja&&value.user?.id===record.ownerId&&value.save?.state&&hasRevision&&typeof sync?.acceptSnapshot==='function'){
   const accepted=await sync.acceptSnapshot(value,{reason:'muromachi-ninja'});if(!current(g,k))return false;if(accepted?.ok)return true;
  }
  let refreshed=await sync?.refresh?.();if(!current(g,k))return false;
  // An older poll can already be in flight when the command commits. A
  // legacy receipt has no save revision, so finish that read and request one
  // known to have started after the receipt. Complete responses need no GET.
  if(ninja&&(!hasRevision||!integer(sync?.getStatus?.().revision)||sync.getStatus().revision<value.revision)){
   refreshed=await sync?.refresh?.();if(!current(g,k))return false;
  }
  return refreshed?.ok===true&&(!ninja||!hasRevision||sync?.getStatus?.().revision>=value.revision);
 }
 async function retry(){const c=identity();if(disposed||!c.authorized||!state.pending||state.loading||state.sending)return false;const g=generation,k=stamp,record=copy(state.pending),ninja=record.body.action==='ninja',sync=cloudSync();let resumePolling;state.sending=true;state.error='';emit();try{
  if(ninja)resumePolling=sync?.pausePolling?.();
  // The device only selects the current connection's authoritative snapshot.
  // Keep the reviewed target, amounts, term and receipt number unchanged.
  const deviceId=ninja?sync?.getDevice?.().id:null,data={...copy(record.body),...(deviceId?{deviceId}:{})};
  const value=await request(API+'/action',{method:'POST',data});if(!current(g,k)){identity();return false;}const r=value?.receipt;
  if(value?.ok!==true||typeof value.idempotent!=='boolean'||!r||(r.requestId??r.id)!==record.body.requestId||r.action!==record.body.action||r.termId!==record.body.termId||record.body.targetPlayerId&&r.target?.id!==record.body.targetPlayerId||record.body.amounts&&(!cleanAmounts(r.amounts)||Object.keys(RES).some(key=>r.amounts[key]!==record.body.amounts[key])))throw Error('操作の受付番号を確認できませんでした。');
  adopt(value);state.status=ACTIONS[record.body.action]+'の受付を確認しました。'+(record.target?' 対象：'+record.target.name+'。':'')+(record.body.amounts?' 奪取：'+Object.keys(RES).filter(key=>record.body.amounts[key]>0).map(key=>RES[key]+' '+num(record.body.amounts[key])).join(' / ')+'。':'');if(!ninja){forget(record);state.pending=null;}
  // Only an accepted server receipt updates balances; never credit a local estimate.
  try{if(!await synchronize(value,record,g,k))throw Error('SYNC_PENDING');}catch{if(current(g,k))state.status+=ninja?' 資源の反映を確認できていません。「同じ操作の結果を確認」で、同じ受付番号から再確認してください。':' 資源と効果の表示は、接続を確認して更新してください。';if(ninja)return false;}
  if(!current(g,k)){identity();return false;}if(ninja){forget(record);state.pending=null;state.amounts={gold:'',rice:'',wood:'',stone:''};}return true;
 }catch(e){if(!current(g,k)){identity();return false;}if(e?.status>=400&&e.status<500&&![408,429].includes(e.status)&&(!ninja||NINJA_REJECTIONS.has(e.code))){forget(record);state.pending=null;state.error=e.message||'現在の在位・対象・効果時間を確認してください。';state.view=null;}else state.error='通信結果が未確認です。「同じ操作の結果を確認」で受付結果を確認してください。';return false;}finally{resumePolling?.();if(current(g,k)){state.sending=false;emit();}}}
 async function confirm(){identity();if(!state.confirmation||!state.authorized||state.loading||state.sending||state.pending)return false;const review=copy(state.confirmation),g=generation,k=stamp;
  const sync=cloudSync(),syncStatus=sync?.getStatus?.();
  // Flush a current writer before any new effect changes the authoritative income timeline.
  // Read-only devices may issue non-resource decrees; ninja transfers require the writer.
  if(review.action==='ninja'||options.flush||syncStatus?.linked&&syncStatus.ready&&syncStatus.writable){state.sending=true;emit();try{if(options.flush){if((await options.flush())?.ok===false)throw Error('進行の保存を確認してから、もう一度実行してください。');}else if(syncStatus?.linked){if(!syncStatus.ready||!syncStatus.writable)throw Error('操作中の端末を確認してから、忍者を派遣してください。');const result=await sync.flush();if(!result?.ok)throw Error(result?.message||'進行を保存できませんでした。');}}catch(e){if(current(g,k))state.error=e.message;return false;}finally{if(current(g,k)){state.sending=false;emit();}}if(!current(g,k))return false;}
  let requestId;try{requestId=uuid();}catch{}if(!ID.test(String(requestId||''))){state.error='操作番号を準備できませんでした。';emit();return false;}
  const record={ownerId:state.ownerId,target:review.target,body:{action:review.action,requestId,termId:review.termId,confirmed:true,...(review.target?{targetPlayerId:review.target.id}:{}),...(review.amounts?{amounts:review.amounts}:{})}};
  if(!persist(record)){state.error='再確認に必要な情報を保存できませんでした。ブラウザの保存設定を確認してください。';emit();return false;}state.pending=record;state.confirmation=null;return retry();
 }
 return{refresh,setQuery,setAmount,setNinjaTarget,prepare,cancel,confirm,retry,snapshot,getState:snapshot,estimatedNow,refreshAccess(){identity();if(stamp!==emittedStamp)emit();},dispose(){disposed=true;generation++;sequence++;state=empty();}};
}
const personMarkup=p=>'<span class="muromachi-person">'+(global.SengokuAvatar?.markup?.(p,'inline')||'')+(global.SengokuCityHonors?.slot?.(p.id)||'')+'<strong>'+esc(p.name)+'</strong><small>'+esc(p.id)+'</small></span>';
const remaining=(until,now)=>{const sec=Math.max(0,Math.ceil(((Number(until)||0)-now)/1000));return Math.floor(sec/60)+'分'+Math.ceil(sec%60)+'秒';};
function productionSharingMarkup(v){
 const heading='<section class="muromachi-section muromachi-sharing" data-stable-key="production-sharing" aria-labelledby="muromachi-sharing-title"><header><div><span class="muromachi-eyebrow">上皇の院政</span><h3 id="muromachi-sharing-title">生産還元</h3></div>';
 if(!v)return heading+'</header><p class="muromachi-sharing-unavailable">生産還元の情報を確認できません。「最新の状態を確認」から、もう一度確認してください。</p></section>';
 let html=heading+'<span class="muromachi-sharing-badge">自動配布</span></header><p>備蓄が各1億に達した資産は、生産による増加分を他の全プレイヤーへ、それぞれ同じ量ずつ還元します。1億に達する途中は、上限を超えた分だけが対象です。</p><p class="muromachi-sharing-targets">現在の配布対象：<strong>'+num(v.targetCount)+'人</strong>（上皇本人を除く）</p><div class="muromachi-sharing-resources">';
 for(const [key,label]of Object.entries(SHARING_RES)){
  const active=v.activeResources.includes(key),status=active?'還元対象':v.resources[key]<v.cap?'1億到達で還元':'増加分なし';
  html+='<article class="muromachi-sharing-resource'+(active?' is-active':'')+'" data-stable-key="production-sharing-'+key+'" data-sharing-resource="'+key+'"><header><h4>'+label+'</h4><span>'+status+'</span></header><dl><div><dt>現在の備蓄</dt><dd>'+num(v.resources[key])+'</dd></div><div><dt>1人あたりの還元見込／月</dt><dd class="muromachi-sharing-rate">'+(active?'+'+num(v.monthlyProduction[key]):'—')+'</dd></div></dl></article>';
 }
 html+='</div><p class="muromachi-sharing-note">金銭・兵糧・木材・石材は、維持費などを差し引いた増加分が対象です。勾玉は毎月の定期獲得分が対象です。購入・報酬・贈与・徴税・奪取による増加は含みません。</p>';
 const last=v.lastDistribution;
 html+='<div class="muromachi-sharing-history" data-stable-key="production-sharing-history"><h4>直近の生産還元</h4>'+(last?'<p><time datetime="'+new Date(last.at).toISOString()+'">'+esc(new Date(last.at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}))+'</time>（日本時間）· '+num(last.recipientCount)+'人が対象</p><dl class="muromachi-sharing-receipt">'+SHARING_KEYS.filter(key=>last.perRecipient[key]>0).map(key=>'<div><dt>'+SHARING_RES[key]+'／1人</dt><dd>+'+num(last.perRecipient[key])+'</dd></div>').join('')+'</dl>':'<p>生産還元の記録はまだありません。</p>')+'</div><p class="muromachi-sharing-note">表示額は人数で割らず、各プレイヤーへ同額を配布します。受取側も各資産1億まで加算し、上限を超える分は持ち越しません。還元は保存された生産進行に応じて反映され、配布履歴は次回同期後の確認で更新されます。</p></section>';
 return html;
}
function markup(s,now=s.view?.serverNow||0){
 const m=s.view,locked=!s.authorized||!m?.available||s.loading||s.sending||!!s.pending||!!s.confirmation,disabled=locked?' disabled':'';
 let html='<div class="muromachi-feedback'+(s.error?' is-error':'')+'" role="status" aria-live="polite">'+esc(s.error||s.status||'')+'</div>';
 if(!s.signedIn)return html+'<p>交流で領主登録・接続を確認してください。</p>';
 if(!m)return html+'<p class="muromachi-loading">'+(s.loading?'室町殿の在位と能力を確認しています…':'最新の状態を確認してください。')+'</p>'+(s.pending?pendingMarkup(s):'');
 html+='<section class="muromachi-intro"><div><span class="muromachi-eyebrow">上皇の御座所</span><h3>室町殿</h3><p>九条家 · 正一位 · 上皇</p></div>'+(m.holder?personMarkup(m.holder):'<span>現在は空席</span>')+'</section>';
 if(!m.available)return html+'<p class="muromachi-access">任命された上皇本人だけが、室町殿の院政を実行できます。</p>';
 html+=productionSharingMarkup(m.productionSharing);
 html+='<section class="muromachi-section"><h3>全国徴税</h3><p>税率と資産を指定し、自分以外の領主から徴収します。</p><button type="button" class="button gold" data-muromachi="tax"'+disabled+'>全国徴税</button></section>';
 html+='<section class="muromachi-section muromachi-military-entry" aria-labelledby="muromachi-military-entry-title"><header><div><span class="muromachi-eyebrow">上皇の院政</span><h3 id="muromachi-military-entry-title">武官の任命・階級変更・解任</h3></div><span class="muromachi-military-role is-appointed">全階級で兵士の強さ 1.5倍</span></header><p>自分以外の全プレイヤーを、近衛将曹から近衛大将まで五つの階級で任命できます。昇格・降格・解任も選べます。どの階級でも兵士の攻撃・防御の強さは1.5倍となり、解任すると強化が解除されます。現在の官職・位階は保持されます。</p><button type="button" class="button gold" data-muromachi="military"'+disabled+'>武官の階級・任命を開く</button></section>';
 html+='<section class="muromachi-reward" aria-labelledby="muromachi-reward-title"><img src="assets/imperial/special_gotoba_joko.webp" width="96" height="128" alt="後鳥羽上皇の特別肖像" loading="lazy" decoding="async"><div><span class="muromachi-eyebrow">上皇の特別武将</span><h3 id="muromachi-reward-title">後鳥羽上皇 <span class="muromachi-reward-rank">U</span></h3><p class="muromachi-reward-stats"><span>統率100</span><span>武勇100</span><span>知略100</span><span>政治100</span></p><p class="muromachi-reward-note">任命により所持する特別武将です。武将一覧から編成できます。</p></div></section>';
 html+='<div class="muromachi-powers">'+[['ritual','豊穣の儀式','室町殿の生産量','1.5倍',m.ritual],['suppress','武士への抑制令','他の全プレイヤーのうち、武士の生産量','半減',m.suppression]].map(([action,title,scope,factor,effect])=>'<section class="muromachi-power"><span class="muromachi-eyebrow">'+esc(scope)+'</span><h3>'+title+'</h3><strong class="muromachi-factor">'+factor+'</strong><p>効果は10分間。効果終了後、何回でも発動できます。重複して倍率は増えません。</p><p class="muromachi-countdown" data-muromachi-countdown="'+action+'">'+(effect.expiresAt>now?'効果中 · 残り '+remaining(effect.expiresAt,now):'発動できます')+'</p><button type="button" class="button gold" data-muromachi="prepare" data-action-kind="'+action+'"'+(locked||effect.nextAvailableAt>now?' disabled':'')+'>'+title+'の内容を確認</button></section>').join('')+'</div>';
 html+='<section class="muromachi-section"><header><div><span class="muromachi-eyebrow">上皇の院政</span><h3>朝廷関係者を支配下にする</h3></div><span>'+num(m.subjects.length)+'人が支配下</span></header><p>京都御所のプレイヤーと、公家・皇族・任命官職などの関係者が対象です。一覧には現在の対象資格を表示します。</p><form data-muromachi-search class="muromachi-search"><label for="muromachi-search">領主名・公開IDを検索</label><div><input id="muromachi-search" type="search" maxlength="80" value="'+esc(s.query)+'" autocomplete="off"'+(s.sending||s.pending||s.confirmation?' disabled':'')+'><button type="submit" class="button"'+(s.loading||s.sending||s.pending||s.confirmation?' disabled':'')+'>検索</button></div></form><div class="muromachi-targets">'+m.targets.map(p=>'<article class="muromachi-target">'+personMarkup(p)+'<span>'+esc(p.courtRelated?'朝廷関係者':p.warrior?'武士':'領主')+'</span>'+(p.courtRelated?'<button type="button" class="button" data-muromachi="subjugate" data-player-id="'+esc(p.id)+'"'+disabled+'>支配の内容を確認</button>':'')+'</article>').join('')+(m.targets.length?'':'<p>対象の領主が見つかりません。名前・公開IDで検索できます。</p>')+'</div>'+(m.subjects.length?'<details><summary>支配下の領主を確認</summary><div class="muromachi-subjects">'+m.subjects.map(personMarkup).join('')+'</div></details>':'')+'</section>';
 html+='<section class="muromachi-section"><span class="muromachi-eyebrow">資源を確保する</span><h3>忍者による資源奪取</h3><p>検索した領主から対象と資源量を指定します。指定量の資源が相手にあり、自分の受入上限に収まる場合に実行します。</p><label for="muromachi-ninja-target">奪取対象</label><select id="muromachi-ninja-target"'+disabled+'><option value="">領主を選択</option>'+m.targets.filter(p=>p.id!==s.ownerId).map(p=>'<option value="'+esc(p.id)+'"'+(s.ninjaTarget===p.id?' selected':'')+'>'+esc(p.name)+'（'+esc(p.id)+'）</option>').join('')+'</select><div class="muromachi-amounts">'+Object.entries(RES).map(([key,label])=>'<label for="muromachi-'+key+'">'+label+'<input id="muromachi-'+key+'" data-resource="'+key+'" type="number" min="0" max="100000000" step="1" inputmode="numeric" placeholder="0" value="'+esc(s.amounts[key])+'"'+disabled+'></label>').join('')+'</div><button type="button" class="button gold" data-muromachi="ninja"'+disabled+'>忍者派遣の内容を確認</button></section>';
 html+='<section class="muromachi-section"><span class="muromachi-eyebrow">上皇直属の軍勢</span><h3>公家による攻撃</h3><p>上皇の公家軍は、通常のプレイヤーの兵士に対して2倍の攻撃威力を発揮します。出陣先と部隊は、既存の出陣画面から選択できます。</p><button type="button" class="button" data-muromachi="army"'+disabled+'>出陣する部隊を選ぶ</button></section>';
 html+='<section class="muromachi-section"><header><div><span class="muromachi-eyebrow">室町殿の普請</span><h3>8つの施設</h3></div><span>強化上限なし</span></header><div class="muromachi-facilities">'+m.facilities.map(f=>'<article><strong>'+esc(f.name)+'</strong><span>Lv. '+num(f.level)+'</span></article>').join('')+'</div><p>施設の強化は室町殿の城下町で行えます。</p><button type="button" class="button" data-muromachi="town"'+disabled+'>室町殿で施設を強化</button></section>';
 if(m.history.length)html+='<section class="muromachi-section"><h3>直近の院政</h3><ol class="muromachi-history">'+m.history.map(r=>'<li><strong>'+ACTIONS[r.action]+'</strong><span>'+esc([r.targetName,r.summary].filter(Boolean).join(' · '))+(r.at?' · '+esc(new Date(r.at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})):'')+'</span></li>').join('')+'</ol></section>';
 if(s.pending)html+=pendingMarkup(s);
 if(s.confirmation){const c=s.confirmation;html+='<section class="muromachi-confirm" aria-labelledby="muromachi-confirm-title"><h3 id="muromachi-confirm-title" tabindex="-1">'+ACTIONS[c.action]+'を実行しますか？</h3>'+(c.target?personMarkup(c.target):'')+'<p>'+esc(c.action==='ritual'?'室町殿の生産量を1.5倍にします。効果時間は発動から10分間です。':c.action==='suppress'?'自分以外の武士プレイヤー全員の生産量を半減させます。効果時間は発動から10分間です。':c.action==='subjugate'?'確認した朝廷関係者を、室町殿の上皇の支配下に置きます。':'確認した領主へ忍者を派遣し、指定した資源を奪取します。')+'</p>'+(c.amounts?'<dl class="muromachi-receipt">'+Object.entries(RES).map(([k,v])=>'<div><dt>'+v+'</dt><dd>'+num(c.amounts[k])+'</dd></div>').join('')+'</dl>':'')+'<div class="muromachi-actions"><button type="button" class="button" data-muromachi="cancel"'+(s.sending?' disabled':'')+'>戻って確認</button><button type="button" class="button gold" data-muromachi="confirm"'+(s.sending?' disabled':'')+'>実行する</button></div></section>';}
 return html;
}
function pendingMarkup(s){return '<section class="muromachi-pending"><h3>操作の受付結果を確認</h3><p>'+esc(ACTIONS[s.pending.body.action])+'の受付番号を保持しています。同じ操作を重複させず、結果を確認します。</p><button type="button" class="button gold" data-muromachi="retry"'+(s.sending?' disabled':'')+'>同じ操作の結果を確認</button></section>';}
let controller=null,dialog=null,content=null,focus=null,timer=null,lastHTML='',lastScope='',lastControls=new Map();
function current(){return controller||(controller=createController({onChange:render}));}
const renderScope=s=>JSON.stringify([s.ownerId,s.signedIn,s.authorized,s.view?.available===true,s.view?.termId||null]);
function render(s=current().snapshot()){
 if(!content)return;const host=dialog,body=content,scope=renderScope(s),scopeChanged=scope!==lastScope;
 // Let native choices and text composition finish, then draw the latest state.
 // Revocation, account changes and a new term always remove old controls now.
 if(global.SengokuInteractionGuard?.defer?.(host,()=>render(),{force:scopeChanged,current:()=>dialog===host&&content===body&&renderScope(current().snapshot())===scope}))return;
 const html=markup(s,current().estimatedNow());if(html===lastHTML&&!scopeChanged)return;
 const active=global.document.activeElement,inside=body.contains?.(active),id=inside&&!scopeChanged?active.id:null,selection=id?{start:active.selectionStart,end:active.selectionEnd}:null,scroll=body.scrollTop;
 // Keep the select itself mounted: replacing it closes the browser's popup,
 // even if focus is immediately restored to a newly created select.
 if(global.SengokuStableDOM?.patch)global.SengokuStableDOM.patch(body,html,{key:['muromachi',scope]});
 else body.innerHTML=html;
 const controls=new Map([['muromachi-search',s.query],['muromachi-ninja-target',s.ninjaTarget],...Object.keys(RES).map(key=>['muromachi-'+key,s.amounts[key]])]);
 for(const [name,value]of controls)if(scopeChanged||lastControls.get(name)!==value){const node=body.querySelector('#'+name);if(node&&node.value!==String(value??''))node.value=String(value??'');}
 lastHTML=html;lastScope=scope;lastControls=controls;
 if(!scopeChanged&&body.scrollTop!==scroll)body.scrollTop=scroll;
 if(id){const node=body.querySelector('#'+id);if(node&&!node.disabled&&global.document.activeElement!==node){node.focus?.({preventScroll:true});try{node.setSelectionRange?.(selection.start,selection.end);}catch{}}}
}
function close(){if(timer!==null){global.clearInterval?.(timer);timer=null;}if(!dialog)return;const old=dialog,target=focus;global.SengokuInteractionGuard?.cancel?.(old);global.SengokuStableDOM?.forget?.(content);dialog=null;content=null;focus=null;lastHTML='';lastScope='';lastControls=new Map();old.close?.();old.remove?.();if(target?.isConnected)target.focus?.({preventScroll:true});}
function open(){const c=current(),s=c.snapshot();if(!s.signedIn){global.SengokuBridge?.toast?.('交流で領主を登録・接続すると室町殿を確認できます。',true);return Promise.resolve(false);}if(dialog){render();return c.refresh();}
 focus=global.document.activeElement;dialog=global.document.createElement('dialog');dialog.className='muromachi-dialog';dialog.setAttribute('aria-labelledby','muromachi-title');dialog.innerHTML='<header class="muromachi-header"><div><span class="muromachi-eyebrow">九条家・正一位・上皇</span><h2 id="muromachi-title">室町殿の院政</h2></div><button type="button" class="button" data-muromachi="close">閉じる</button></header><div class="muromachi-content"></div><footer class="muromachi-footer"><span>上皇専用の院政と御座所</span><button type="button" class="button" data-muromachi="refresh">最新の状態を確認</button></footer>';content=dialog.querySelector('.muromachi-content');
 dialog.addEventListener('cancel',event=>{event.preventDefault();close();});dialog.addEventListener('click',event=>{const b=event.target?.closest?.('[data-muromachi]');if(!b||b.disabled||!dialog?.contains(b))return;event.preventDefault();event.stopPropagation();const action=b.getAttribute('data-muromachi');if(action==='close')close();else if(action==='tax')void global.SengokuMuromachiTax?.open?.();else if(action==='military')void global.SengokuMuromachiMilitary?.open?.();else if(action==='refresh')void c.refresh();else if(action==='confirm')void c.confirm();else if(action==='retry')void c.retry();else if(action==='cancel')c.cancel();else if(action==='prepare'||action==='subjugate'||action==='ninja'){if(c.prepare(action==='prepare'?b.getAttribute('data-action-kind'):action,b.getAttribute('data-player-id'))){dialog?.querySelector('.muromachi-confirm')?.scrollIntoView?.({block:'nearest'});dialog?.querySelector('#muromachi-confirm-title')?.focus?.({preventScroll:true});}}else if(action==='town'||action==='army'){close();if(action==='army')global.SengokuBridge?.openMuromachiArmy?.();else global.SengokuBridge?.openMuromachiTown?.();}});
 dialog.addEventListener('input',event=>{if(event.target?.id==='muromachi-search')c.setQuery(event.target.value);const resource=event.target?.getAttribute?.('data-resource');if(resource)c.setAmount(resource,event.target.value);});dialog.addEventListener('change',event=>{if(event.target?.id==='muromachi-ninja-target')c.setNinjaTarget(event.target.value);});dialog.addEventListener('submit',event=>{if(event.target?.matches?.('[data-muromachi-search]')){event.preventDefault();event.stopPropagation();void c.refresh();}});
 global.document.body.appendChild(dialog);dialog.showModal?.();render();timer=global.setInterval?.(()=>{if(!dialog||global.document.hidden)return;const s=c.snapshot(),now=c.estimatedNow(),locked=!s.authorized||!s.view?.available||s.loading||s.sending||!!s.pending||!!s.confirmation;for(const action of ['ritual','suppress']){const e=action==='ritual'?s.view?.ritual:s.view?.suppression,node=dialog.querySelector('[data-muromachi-countdown="'+action+'"]');if(!e||!node)continue;const text=e.expiresAt>now?'効果中 · 残り '+remaining(e.expiresAt,now):'発動できます';if(node.textContent!==text)node.textContent=text;const button=dialog.querySelector('[data-action-kind="'+action+'"]');if(button)button.disabled=locked||e.nextAvailableAt>now;}},1000);return c.refresh();
}
function refreshAccess(){global.SengokuMuromachiTax?.refreshAccess?.();global.SengokuMuromachiMilitary?.refreshAccess?.();controller?.refreshAccess();if(dialog&&controller&&!controller.snapshot().signedIn)close();}
const exported={createController,clean,cleanAmounts,cleanProductionSharing,markup,open,close,refresh:()=>current().refresh(),refreshAccess,dispose(){global.SengokuMuromachiTax?.dispose?.();global.SengokuMuromachiMilitary?.dispose?.();close();controller?.dispose();controller=null;}};
global.SengokuMuromachi=exported;if(typeof module!=='undefined'&&module.exports)module.exports=exported;
})(typeof window!=='undefined'?window:globalThis);
