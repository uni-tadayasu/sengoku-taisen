// Account-owned cloistered government. The retirement succession ledger, not
// a save, name, estate or historic receipt, grants the right to act.
import {withCourtEstateGuard} from './court-estate-guard.js';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
const S=(db,sql,...args)=>db.prepare(sql).bind(...args),rows=result=>result?.results||[];
const copy=value=>JSON.parse(JSON.stringify(value));
const DAY=86400000,OFFSET=9*3600000,RESET=5*3600000,CAP=1500;
const RESOURCE_KEYS=['gold','rice','wood','stone','magatama'];
const ACCESS='院政を行えるのは、現在の上皇・法皇本人だけです。';
const CHANGED='院政・退位・保存の状態が変わりました。最新の一覧を確認してください。';
const LEVELS=[{at:0,name:'院政の始まり'},{at:100,name:'院庁整備'},{at:300,name:'領民安堵'},{at:700,name:'文治興隆'},{at:1500,name:'院徳隆盛'}];
const POLICIES=[
 {id:'balanced',name:'融和の院政',description:'金銭・兵糧・資材を均等に蓄えます。',reward:{gold:600,rice:600,wood:300,stone:300,magatama:20}},
 {id:'agriculture',name:'農政振興',description:'評定の褒賞を兵糧へ重点配分します。',reward:{gold:300,rice:1200,wood:150,stone:150,magatama:20}},
 {id:'commerce',name:'商業振興',description:'評定の褒賞を金銭へ重点配分します。',reward:{gold:1200,rice:300,wood:150,stone:150,magatama:20}},
 {id:'culture',name:'寺社・文化振興',description:'評定の褒賞を木材と石材へ重点配分します。',reward:{gold:300,rice:300,wood:600,stone:600,magatama:20}}
];
const DUTIES=[
 {id:'audience',name:'評定',description:'一日の評定を開き、施政方針と院威に応じた褒賞を受け取ります。',cost:{},authority:10},
 {id:'relief',name:'領民救済',description:'兵糧2,000を救済へ回し、院威を15高めます。',cost:{rice:2000},authority:15},
 {id:'temples',name:'寺社整備',description:'木材1,000と石材1,000で寺社を整え、院威を15高めます。',cost:{wood:1000,stone:1000},authority:15}
];
const DECREES=[
 {id:'peace',name:'天下安寧の院宣',text:'諸国の融和を願い、領民の安寧と穏やかな世の実現に努めるべし。'},
 {id:'harvest',name:'五穀豊穣の院宣',text:'田畑と水利を守り、耕作を励まし、豊かな実りを領民と分かち合うべし。'},
 {id:'commerce',name:'商業繁栄の院宣',text:'街道と市の秩序を整え、諸国の往来と公正なる商いを育むべし。'},
 {id:'culture',name:'文化興隆の院宣',text:'学問と芸能を尊び、先人の知恵を伝え、諸国の文化を育てるべし。'},
 {id:'relief',name:'領民救恤の院宣',text:'困窮する領民に心を寄せ、備蓄を生かし、互いの暮らしを支えるべし。'},
 {id:'temples',name:'寺社護持の院宣',text:'寺社と里の営みを守り、普請を進め、安らかな祈りの場を整えるべし。'}
];
const HOLDER_WHERE=`r.retired_at<=? AND (r.ordained_at IS NULL OR r.ordained_at<=?)
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=r.user_id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=r.user_id AND e.pending=1)`;
const CURRENT_SQL=`SELECT r.* FROM court_retirement_holders r WHERE ${HOLDER_WHERE} ORDER BY r.retired_at,r.user_id LIMIT 1`;
const GATE='EXISTS(SELECT 1 FROM insei_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const positive=value=>Object.values(value).some(amount=>amount>0);
const initial=()=>({version:1,policyId:'balanced',policyChangedDay:null,authority:0,lastDay:null});

export function inseiCalendar(now,lastDay=null){
 const actual=new Date(now+OFFSET-RESET).toISOString().slice(0,10),day=validDay(lastDay)&&lastDay>actual?lastDay:actual;
 return{day,nextResetAt:Date.parse(day+'T00:00:00Z')-OFFSET+RESET+DAY,resetHour:5,timeZone:'Asia/Tokyo'};
}
function authorityState(points){let index=0;for(let i=1;i<LEVELS.length;i++)if(points>=LEVELS[i].at)index=i;return{points,level:index+1,name:LEVELS[index].name,levelStart:LEVELS[index].at,nextLevelAt:LEVELS[index+1]?.at??null,totalLevels:LEVELS.length,cap:CAP};}
function dailyReward(state,policyId=state.policyId){const reward={...POLICIES.find(p=>p.id===policyId).reward};reward.magatama+=(authorityState(state.authority).level-1)*5;return reward;}
function resourceBalances(save){return Object.fromEntries(RESOURCE_KEYS.map(key=>[key,Math.min(GameEngine.ASSET_CAP,Math.max(0,Number((key==='magatama'?save?.state:save?.state?.resources)?.[key])||0))]));}
function canPay(resources,cost){return Object.entries(cost).every(([key,amount])=>resources[key]>=amount);}
function cappedReward(resources,reward){return Object.fromEntries(Object.entries(reward).map(([key,amount])=>[key,Math.min(amount,Math.max(0,GameEngine.ASSET_CAP-resources[key]))]));}
async function readAccount(db,userId){const row=await S(db,'SELECT * FROM insei_accounts WHERE user_id=?',userId).first();return{row,state:row?JSON.parse(row.data_json):initial(),revision:Number(row?.revision||0)};}
const readHolder=(db,now)=>S(db,CURRENT_SQL,now,now).first();
const holderDto=row=>row?{id:row.user_id,name:row.name,title:row.kind==='cloistered-emperor'?'法皇':'上皇',kind:row.kind,successionId:row.succession_id}:null;
function holderGuard(holder,now){return{sql:`EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=? AND r.succession_id=? AND r.kind=? AND ${HOLDER_WHERE})`,args:[holder.user_id,holder.succession_id,holder.kind,now,now]};}
function responseGuard(ctx,holder){
 const guard=ctx.helpers.roleCommitGuard(ctx.user);
 // Fence the public holder as well as the reader. A response cannot retain
 // usable controls after a concurrent coronation, ordination or expulsion.
 guard.sql+=` AND COALESCE((SELECT json_array(r.user_id,r.succession_id,r.kind) FROM court_retirement_holders r WHERE ${HOLDER_WHERE} ORDER BY r.retired_at,r.user_id LIMIT 1),'')=?`;
 guard.args.push(ctx.now,ctx.now,holder?JSON.stringify([holder.user_id,holder.succession_id,holder.kind]):'');
 ctx.helpers.registerResponseGuard?.({...guard,code:'INSEI_CHANGED',message:CHANGED});
}
async function display(ctx,{save=null}={}){
 const {db,user,helpers:h,now}=ctx,holder=await readHolder(db,now),available=holder?.user_id===user.id&&!user.expulsion_pending;
 const account=holder?await readAccount(db,holder.user_id):{state:initial(),revision:0},state=account.state,calendar=inseiCalendar(now,state.lastDay),resources=resourceBalances(available?(save||JSON.parse((await h.getSyncRow(db,user.id))?.save_json||'null')):null);
 const claimKeys=[...DUTIES.map(d=>'duty:'+calendar.day+':'+d.id),'decree:'+calendar.day];
 const [claims,history,publicRows]=await Promise.all([
  available?S(db,`SELECT claim_key FROM insei_requests WHERE actor_id=? AND claim_key IN (${claimKeys.map(()=>'?').join(',')})`,user.id,...claimKeys).all():null,
  available?S(db,'SELECT result_json FROM insei_requests WHERE actor_id=? ORDER BY created_at DESC,request_id DESC LIMIT 30',user.id).all():null,
  S(db,`SELECT q.result_json FROM insei_requests q WHERE q.kind='decree' AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=q.actor_id AND b.active=1) ORDER BY q.created_at DESC,q.actor_id DESC,q.request_id DESC LIMIT 20`).all()
 ]);
 const claimed=new Set(rows(claims).map(row=>row.claim_key)),reward=dailyReward(state),authority=authorityState(state.authority),policyChangedToday=state.policyChangedDay===calendar.day;
 const reason=available?null:holder?'現在の上皇・法皇の院政と、公開された院宣を閲覧できます。':'現在、院政を行う上皇・法皇はいません。';
 const policies=POLICIES.map(p=>{const blocked=!available?ACCESS:p.id===state.policyId?'現在の施政方針です。':policyChangedToday?'施政方針の変更は1日1回です。日本時間の朝5時に更新します。':null;return{...p,reward:dailyReward(state,p.id),selected:p.id===state.policyId,canSelect:!blocked,reason:blocked};});
 const duties=DUTIES.map(d=>{const done=claimed.has('duty:'+calendar.day+':'+d.id),offered=d.id==='audience'?reward:{},gain=Math.min(d.authority,CAP-state.authority),blocked=!available?ACCESS:done?'本日の政務は完了しました。':!canPay(resources,d.cost)?'必要な資源が足りません。':gain===0&&!positive(cappedReward(resources,offered))?(d.id==='audience'?'資産と院威が上限です。受取枠は残っています。':'院威は最大です。この政務の費用は消費しません。'):null;return{id:d.id,name:d.name,description:d.description,cost:{...d.cost},reward:offered,authorityReward:gain,claimed:done,canComplete:!blocked,reason:blocked};});
 const decreeClaimed=claimed.has('decree:'+calendar.day),decrees=DECREES.map(d=>({...d,claimed:decreeClaimed,authorityReward:Math.min(5,CAP-state.authority),canIssue:available&&!decreeClaimed,reason:!available?ACCESS:decreeClaimed?'本日の院宣は発布済みです。日本時間の朝5時に更新します。':null}));
 responseGuard(ctx,holder);
 return{version:1,available,reason,holder:holderDto(holder),serverNow:now,calendar,revision:available?account.revision:0,policyId:state.policyId,policyChangedToday,resources,authority,dailyReward:reward,policies,duties,decrees,history:rows(history).map(row=>JSON.parse(row.result_json)),proclamations:rows(publicRows).map(row=>JSON.parse(row.result_json).proclamation)};
}
function readInput(raw,h){
 const allowed=['kind','targetId','day','governanceRevision','requestId','deviceId','expectedRevision','confirmed','successionId'];
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!allowed.includes(key))||!['policy','duty','decree'].includes(raw.kind)||raw.confirmed!==true||!validDay(raw.day)||!Number.isSafeInteger(raw.governanceRevision)||raw.governanceRevision<0||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)h.fail(400,'INVALID_INPUT','院政の種類・日付・保存番号・確認内容を更新してください。');
 const body={kind:raw.kind,targetId:h.idField(raw.targetId,'政務の対象'),day:raw.day,governanceRevision:raw.governanceRevision,requestId:h.idField(raw.requestId,'操作番号'),deviceId:h.idField(raw.deviceId,'端末識別子'),expectedRevision:raw.expectedRevision,successionId:h.idField(raw.successionId,'退位の記録')};
 if(!{policy:POLICIES,duty:DUTIES,decree:DECREES}[body.kind].some(item=>item.id===body.targetId))h.fail(400,'INVALID_INPUT','一覧にある政務・院宣を選んでください。');return body;
}
async function findReceipt(db,userId,requestId,digest,h){const row=await S(db,'SELECT * FROM insei_requests WHERE actor_id=? AND request_id=?',userId,requestId).first();if(row&&row.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の院政に使用されています。');return row;}
async function result(ctx,record,deviceId,idempotent){
 const {db,helpers:h}=ctx,user=await h.getUser(db,ctx.user.id);await h.requireAccountAccess(db,user);
 const now=Date.now(),snapshot=await h.syncSnapshot(db,await h.getSyncRow(db,user.id),user,deviceId,now);
 return{...snapshot,insei:await display({...ctx,user,now},{save:snapshot.save}),receipt:JSON.parse(record.result_json),idempotent};
}
async function mutate(ctx){
 const {db,user,helpers:h}=ctx,body=readInput(await h.readBody(ctx.request),h),digest=await h.hash(JSON.stringify(['insei-v1',user.id,body.successionId,body.kind,body.targetId,body.day,true]));
 const prior=await findReceipt(db,user.id,body.requestId,digest,h);if(prior)return result(ctx,prior,body.deviceId,true);
 const holder=await readHolder(db,ctx.now);if(!holder||holder.user_id!==user.id||user.expulsion_pending)h.fail(403,'INSEI_HOLDER_REQUIRED',ACCESS);
 if(holder.succession_id!==body.successionId)h.fail(409,'INSEI_CHANGED',CHANGED);
 await h.budget(db,'insei:'+user.id,90,60000,ctx.now);
 const saved=await h.settleWriterCycle(db,user,body.deviceId,body.expectedRevision,ctx.now),clock=await h.getWorldClock(db,ctx.now),account=await readAccount(db,user.id);
 const now=Date.now(),calendar=inseiCalendar(now,account.state.lastDay);
 if(body.day!==calendar.day)h.fail(409,'INSEI_DAY_CHANGED','日本時間の朝5時を迎え、政務の日付が変わりました。最新の一覧を確認してください。');
 if(body.governanceRevision!==account.revision)h.fail(409,'INSEI_CHANGED',CHANGED);
 const save=h.normalizeGameSave(JSON.parse(saved.save_json),user,now,{reading:true,clock}),shared=user.is_staff&&!user.is_admin?await h.staffBaseDto(db,user,clock,now):null,courtEstate=await h.courtEstateContext(db,user,save,clock,now);
 const game=GameEngine.fromSave(save,GAME_OFFICERS,{courtEstateProjection:courtEstate.projection,isSento:!!user.is_sento,isAdmin:!!user.is_admin,isDeputy:!!user.is_deputy,isStaff:!!user.is_staff,isCourtProtected:!!user.is_court_protected,staffBase:shared}),next=copy(account.state),resources=resourceBalances(save);
 let name,cost={},offeredReward={},authorityOffered=0,claimKey,proclamation;
 if(body.kind==='policy'){
  const policy=POLICIES.find(p=>p.id===body.targetId);name=policy.name;
  if(next.policyId===policy.id)h.fail(409,'INSEI_POLICY_SELECTED','すでに選択中の施政方針です。');
  if(next.policyChangedDay===calendar.day)h.fail(409,'INSEI_POLICY_LIMIT','施政方針の変更は1日1回です。日本時間の朝5時に更新します。');
  next.policyId=policy.id;next.policyChangedDay=calendar.day;claimKey='policy:'+calendar.day;
 }else if(body.kind==='duty'){
  const duty=DUTIES.find(d=>d.id===body.targetId);name=duty.name;cost={...duty.cost};authorityOffered=duty.authority;offeredReward=duty.id==='audience'?dailyReward(next):{};claimKey='duty:'+calendar.day+':'+duty.id;
  if(duty.id!=='audience'&&next.authority>=CAP)h.fail(409,'INSEI_AUTHORITY_CAP','院威は最大です。この政務の費用は消費しません。');
 }else{
  const decree=DECREES.find(d=>d.id===body.targetId);name=decree.name;authorityOffered=5;claimKey='decree:'+calendar.day;
  proclamation={id:body.requestId,templateId:decree.id,title:decree.name,text:decree.text,actorId:user.id,actorName:holder.name,actorTitle:holderDto(holder).title,at:now,day:calendar.day};
 }
 if(await S(db,'SELECT 1 FROM insei_requests WHERE actor_id=? AND claim_key=?',user.id,claimKey).first())h.fail(409,'INSEI_CLAIMED','この日の政務・院宣は処理済みです。最新の一覧を確認してください。');
 if(!canPay(resources,cost))h.fail(409,'INSEI_SHORTAGE','この政務に必要な資源が足りません。');
 const authorityGained=Math.min(authorityOffered,CAP-next.authority);
 if(body.kind==='duty'&&body.targetId==='audience'&&!authorityGained&&!positive(cappedReward(resources,offeredReward)))h.fail(409,'INSEI_REWARD_CAP','資産と院威が上限です。受取枠は消費していません。');
 game._pay(cost);const credited=game._gain(offeredReward),reward=Object.fromEntries(Object.keys(offeredReward).map(key=>[key,credited[key]]));next.authority+=authorityGained;next.lastDay=calendar.day;
 const receipt={id:body.requestId,kind:body.kind,targetId:body.targetId,name,at:now,day:calendar.day,cost,reward,offeredReward,authorityGained,authorityOffered,successionId:holder.succession_id,...(proclamation?{proclamation}:{})};
 game.log(`院政「${name}」を完了しました。${authorityGained?' 院威 +'+authorityGained+'。':''}`,'court');
 const normalized=h.normalizeGameSave(JSON.parse(game.exportSave()),user,now,{clock}),nonce=crypto.randomUUID(),role=withCourtEstateGuard(h.roleCommitGuard(user),courtEstate),current=holderGuard(holder,now),args=[user.id,body.requestId,nonce];
 const accountGuard=account.row?{sql:'EXISTS(SELECT 1 FROM insei_accounts WHERE user_id=? AND revision=?)',args:[user.id,account.revision]}:{sql:'NOT EXISTS(SELECT 1 FROM insei_accounts WHERE user_id=?)',args:[user.id]};
 await db.batch([
  S(db,`INSERT INTO insei_requests(actor_id,request_id,succession_id,claim_key,kind,request_hash,result_json,commit_token,created_at)
   SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>?)
   AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?) AND ${accountGuard.sql} AND ${current.sql} AND ${role.sql}
   ON CONFLICT DO NOTHING RETURNING request_id`,user.id,body.requestId,holder.succession_id,claimKey,body.kind,digest,JSON.stringify(receipt),nonce,now,user.id,body.expectedRevision,body.deviceId,now,h.worldClockId,clock.revision,...accountGuard.args,...current.args,...role.args),
  S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,lease_expires_at=? WHERE user_id=? AND ${GATE}`,JSON.stringify(normalized),now,now+h.syncLease,user.id,...args),
  S(db,`INSERT INTO insei_accounts(user_id,data_json,revision,commit_token,updated_at) SELECT ?,?,1,?,? WHERE ${GATE}
   ON CONFLICT(user_id) DO UPDATE SET data_json=excluded.data_json,revision=insei_accounts.revision+1,commit_token=excluded.commit_token,updated_at=excluded.updated_at`,user.id,JSON.stringify(next),nonce,now,...args)
 ]);
 const accepted=await findReceipt(db,user.id,body.requestId,digest,h);
 if(!accepted){await h.requireAccountAccess(db,user);h.fieldWriter(await h.getSyncRow(db,user.id),body.deviceId,body.expectedRevision,Date.now());h.fail(409,'INSEI_CHANGED',CHANGED);}
 return result(ctx,accepted,body.deviceId,accepted.commit_token!==nonce);
}
export async function handleInsei(ctx){
 await ctx.helpers.requireAccountAccess(ctx.db,ctx.user);
 if([...ctx.url.searchParams].length)ctx.helpers.fail(400,'INVALID_INPUT','院政庁のURLを確認してください。');
 if(ctx.path==='/insei'&&ctx.method==='GET')return{ok:true,insei:await display(ctx)};
 if(ctx.path==='/insei/action'&&ctx.method==='POST')return mutate(ctx);
 ctx.helpers.fail(404,'NOT_FOUND','院政庁の操作が見つかりません。');
}
