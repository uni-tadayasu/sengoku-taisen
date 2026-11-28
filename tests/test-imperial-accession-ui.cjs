'use strict';
// Exercise the actual court controller, durable receipts and mounted controls.
// No production services or game accounts are contacted by these checks.
const assert=require('node:assert/strict');
const Court=require('../court.js'),stable=require('../stable-dom.js'),{setup}=require('./helpers/dom-model.cjs');
const copy=value=>JSON.parse(JSON.stringify(value)),checks=[];
const test=(name,run)=>checks.push([name,run]);
const OWNER='u_imperial',TERM='imperial-term-one',TIME=1795881600000;
const requirement={rankId:'court-7',rankName:'従五位',minScore:35000};
const status=(patch={})=>({canAccede:true,termId:TERM,isImperialFamily:true,isMember:true,isEmperor:false,emperor:null,reasonCode:null,reason:'',approvalRequired:false,base:{id:'kyoto_gosho',name:'京都御所'},...patch});
const packet=accession=>({ok:true,accession:copy(accession),serverNow:new Date(TIME).toISOString()});
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};}
async function until(check){for(let i=0;i<200;i++){if(check())return;await Promise.resolve();}assert(check(),'async checkpoint');}
function fixture({accession=status(),embedded=true,staff=true}={}){
 const records=new Map(),receipts=new Map(),storage={getItem:key=>records.get(key)||null,setItem:(key,value)=>records.set(key,value),removeItem:key=>records.delete(key)};
 const h={records,receipts,storage,calls:[],hook:null,accession:copy(accession),context:{epoch:1,privilegeEpoch:1,accountEpoch:1,playerId:OWNER,user:{id:OWNER,name:'皇族の領主',isStaff:staff,isAdmin:false}}};let sequence=0;
 h.info={ok:true,eligible:true,requirement,evaluation:{score:35000,rankName:'従五位'},accessStamp:'court-access-one',contentRevision:0,self:{id:OWNER,name:'皇族の領主',title:'左大臣',merit:2000,isCourtEmperor:accession.isEmperor,canAppoint:false},palace:{level:12,buildings:{},jobCount:0},features:{conversation:true,audience:true},membership:{isMember:accession.isMember,canJoin:false,reason:'正式加入済み',requirement},lineage:{class:accession.isImperialFamily?'imperial':'kuge',houseId:'konoe',houseName:'近衛家',originalClan:'島津家',imperialHouseName:accession.isImperialFamily?'桜宮':null,needsHouseSelection:false,revision:2,termId:accession.termId,canChooseHouse:false,canCreateImperialHouse:false,reason:'',requirement:{officeId:'sadaijin',officeName:'左大臣',minMerit:2000}}};
 h.setState=patch=>{Object.assign(h.accession,patch);h.info.self.isCourtEmperor=h.accession.isEmperor;h.info.self.title=h.accession.isEmperor?'天皇':'左大臣';if(embedded)h.info.accession=copy(h.accession);};
 h.setState({});
 h.respond=(route,args={})=>{
  if(route==='/court')return copy(h.info);
  if(route==='/court/succession')return{ok:true,canNominate:true,approvalRequired:true,sourceAppointmentToken:'accession-crown-one',candidates:[],pending:null,history:[],historyHasMore:false};
  assert.equal(route.split('?')[0],'/court/accession');
  if(args.method!=='POST')return packet(h.accession);
  const data=args.data,prior=receipts.get(data.requestId);
  if(prior)return{...packet(h.accession),receipt:copy(prior),idempotent:true,needsSync:true};
  if(route.endsWith('?receipt=1'))throw Object.assign(Error('即位の受付はまだ確認できません。'),{status:404,code:'COURT_ACCESSION_RECEIPT_PENDING'});
  assert.equal(data.expectedTermId,h.accession.termId);assert.equal(data.confirmed,true);assert.equal(h.accession.canAccede,true);
  const receipt={requestId:data.requestId,action:'accede',playerId:OWNER,termId:TERM,appointmentToken:'accession-crown-one',accededAt:TIME};
  receipts.set(data.requestId,copy(receipt));h.setState({canAccede:false,isEmperor:true,emperor:{id:OWNER,name:h.context.user.name},reasonCode:'COURT_ALREADY_EMPEROR',reason:'あなたはすでに天皇に在位しています。'});
  return{...packet(h.accession),receipt,idempotent:false,needsSync:true};
 };
 h.options={storage,getContext:()=>h.context,uuid:()=>`accession-request-${++sequence}`,request:async(route,args={})=>{h.calls.push({route,...copy(args)});return h.hook?h.hook(route,args):h.respond(route,args);}};
 h.controller=Court.createController(h.options);return h;
}
const posts=h=>h.calls.filter(call=>call.method==='POST');
const html=h=>Court.markup(h.controller.snapshot());

test('an embedded verified status exposes self-accession without another background read',async()=>{
 const h=fixture();await h.controller.load();assert.equal(h.controller.snapshot().accession.canAccede,true);assert.deepEqual(h.calls.map(row=>row.route),['/court']);assert.match(html(h),/data-court-action="confirm-accession"/);assert.match(html(h),/天皇/);assert.match(html(h),/承認|認証/);assert.equal(await h.controller.submit('accession'),false);assert.equal(posts(h).length,0);h.controller.dispose();
});
test('review rereads the vacancy and only the final confirmed action sends the pinned membership term',async()=>{
 const h=fixture();await h.controller.load();assert.equal(await h.controller.confirmAccession(),true);assert.equal(h.calls.at(-1).route,'/court/accession');assert.equal(h.calls.at(-1).method,'GET');assert.equal(posts(h).length,0);assert.equal(h.controller.snapshot().confirmation.kind,'accession');assert.match(html(h),/data-court-action="commit-accession"/);assert.match(html(h),/京都御所/);
 assert.equal(await h.controller.submit('accession'),true);assert.deepEqual(posts(h)[0],{route:'/court/accession',method:'POST',data:{expectedTermId:TERM,confirmed:true,requestId:'accession-request-1'}});await until(()=>!h.controller.snapshot().loading);assert.equal(h.receipts.size,1);assert.equal(h.controller.snapshot().accession.isEmperor,true);assert.equal(h.controller.snapshot().pending,null);assert.equal(h.records.size,0);assert.equal(await h.controller.confirmAccession(),false);h.controller.dispose();
});
test('cancelling the review sends no accession command',async()=>{
 const h=fixture();await h.controller.load();assert.equal(await h.controller.confirmAccession(),true);h.controller.cancel();assert.equal(h.controller.snapshot().confirmation,null);assert.equal(await h.controller.submit('accession'),false);assert.equal(posts(h).length,0);assert.equal(h.receipts.size,0);h.controller.dispose();
});
test('royal status and large local merit cannot override an occupied throne or missing formal membership',async()=>{
 const cases=[
  status({canAccede:false,emperor:{id:'u_incumbent',name:'在位中の天皇'},reasonCode:'COURT_EMPEROR_OCCUPIED',reason:'現在、天皇が在位しています。'}),
  status({canAccede:false,isMember:false,termId:null,reasonCode:'COURT_MEMBERSHIP_REQUIRED',reason:'京都御所への正式加入が必要です。'}),
  status({canAccede:false,isImperialFamily:false,reasonCode:'COURT_IMPERIAL_FAMILY_REQUIRED',reason:'天皇への即位には皇族の身分が必要です。'})
 ];
 for(const accession of cases){const h=fixture({accession});h.info.self.merit=999999;await h.controller.load();assert.equal(await h.controller.confirmAccession(),false);assert.equal(await h.controller.submit('accession'),false);assert.equal(posts(h).length,0);assert.match(html(h),new RegExp(accession.reason));h.controller.dispose();}
});
test('a newly occupied throne discovered during the review never becomes a valid confirmation',async()=>{
 const h=fixture();await h.controller.load();h.setState({canAccede:false,emperor:{id:'u_winner',name:'先に即位した皇族'},reasonCode:'COURT_EMPEROR_OCCUPIED',reason:'別の皇族が天皇に即位しました。'});assert.equal(await h.controller.confirmAccession(),false);assert.equal(h.controller.snapshot().confirmation,null);assert.equal(h.controller.snapshot().accession.canAccede,false);assert.equal(posts(h).length,0);h.controller.dispose();
});
test('membership term or vacancy changes invalidate the reviewed command before submission',async()=>{
 for(const change of ['term','vacancy']){const h=fixture();await h.controller.load();assert.equal(await h.controller.confirmAccession(),true);h.setState(change==='term'?{termId:'new-imperial-term'}:{canAccede:false,emperor:{id:'u_winner',name:'新しい天皇'},reasonCode:'COURT_EMPEROR_OCCUPIED',reason:'現在、天皇が在位しています。'});await h.controller.load({background:true});assert.equal(await h.controller.submit('accession'),false);assert.equal(posts(h).length,0);h.controller.dispose();}
});
test('double clicks submit one operation and leave a review locked until its response arrives',async()=>{
 const h=fixture(),pause=deferred();await h.controller.load();await h.controller.confirmAccession();h.hook=(route,args)=>args.method==='POST'?pause.promise:h.respond(route,args);const first=h.controller.submit('accession');assert.equal(await h.controller.submit('accession'),false);assert.equal(await h.controller.confirmAccession(),false);assert.equal(posts(h).length,1);const sent=posts(h)[0];pause.resolve(h.respond(sent.route,sent));assert.equal(await first,true);assert.equal(h.receipts.size,1);h.controller.dispose();
});
test('a lost successful response is recovered after reload using its original receipt without another accession',async()=>{
 const h=fixture();await h.controller.load();await h.controller.confirmAccession();h.hook=(route,args)=>{if(args.method==='POST'){h.respond(route,args);throw Error('通信が中断しました。');}return h.respond(route,args);};assert.equal(await h.controller.submit('accession'),false);const sent=copy(posts(h)[0]);assert.equal(h.records.size,1);h.controller.dispose();h.hook=null;h.controller=Court.createController(h.options);await h.controller.load();assert.equal(h.controller.snapshot().pending.kind,'accession');assert.equal(await h.controller.submit(),true);assert.equal(posts(h).at(-1).route,'/court/accession?receipt=1');assert.deepEqual(posts(h).at(-1).data,sent.data);assert.equal(h.receipts.size,1);assert.equal(h.records.size,0);h.controller.dispose();
});
test('an undelivered operation is only looked up until the player explicitly resends the same reviewed intent',async()=>{
 const h=fixture();await h.controller.load();await h.controller.confirmAccession();h.hook=(route,args)=>{if(args.method==='POST')throw Error('操作を送信できませんでした。');return h.respond(route,args);};assert.equal(await h.controller.submit('accession'),false);const sent=copy(posts(h)[0]);h.hook=null;assert.equal(await h.controller.submit(),false);assert.equal(h.controller.snapshot().accessionReceiptMissing,true);assert.equal(h.receipts.size,0);assert.match(html(h),/同じ内容を再送/);assert.equal(await h.controller.submit('accession-resend'),true);assert.deepEqual(posts(h).at(-1).data,sent.data);assert.equal(h.receipts.size,1);h.controller.dispose();
});
test('a definitive occupancy rejection clears the saved command and displays the newly occupied seat',async()=>{
 const h=fixture();await h.controller.load();await h.controller.confirmAccession();h.hook=(route,args)=>{if(args.method==='POST'){h.setState({canAccede:false,emperor:{id:'u_winner',name:'先に即位した皇族'},reasonCode:'COURT_EMPEROR_OCCUPIED',reason:'別の皇族が先に即位しました。'});throw Object.assign(Error(h.accession.reason),{status:409,code:'COURT_EMPEROR_OCCUPIED'});}return h.respond(route,args);};assert.equal(await h.controller.submit('accession'),false);await until(()=>!h.controller.snapshot().loading);assert.equal(h.controller.snapshot().pending,null);assert.equal(h.controller.snapshot().confirmation,null);assert.equal(h.records.size,0);assert.equal(h.controller.snapshot().accession.canAccede,false);assert.match(h.controller.snapshot().error,/先に即位/);assert.equal(await h.controller.confirmAccession(),false);h.controller.dispose();
});
test('delayed accession responses cannot be adopted by a different account',async()=>{
 const h=fixture(),pause=deferred();await h.controller.load();await h.controller.confirmAccession();h.hook=(route,args)=>args.method==='POST'?pause.promise:h.respond(route,args);const first=h.controller.submit('accession'),sent=posts(h)[0],accepted=h.respond(sent.route,sent);h.context={...h.context,epoch:2,accountEpoch:2,playerId:'u_other',user:{id:'u_other',name:'別の領主',isStaff:false,isAdmin:false}};h.controller.snapshot();pause.resolve(accepted);assert.equal(await first,false);assert.equal(h.controller.snapshot().pending,null);assert.equal(h.controller.snapshot().accession,null);assert.equal(h.records.size,1);assert.doesNotMatch(html(h),/桜宮|皇族の領主/);h.controller.dispose();
});
test('storage failure prevents accession before any command leaves the client',async()=>{
 const h=fixture();await h.controller.load();await h.controller.confirmAccession();h.storage.setItem=()=>{throw Error('端末へ保存できません。');};assert.equal(await h.controller.submit('accession'),false);assert.equal(posts(h).length,0);assert.equal(h.receipts.size,0);h.controller.dispose();
});
test('writable local progress is flushed before accession and a failed flush sends no command',async()=>{
 const previous=global.SengokuCloudSync;
 try{for(const success of [true,false]){const h=fixture({staff:false}),events=[];await h.controller.load();await h.controller.confirmAccession();global.SengokuCloudSync={getStatus:()=>({writable:true}),flush:async()=>{events.push('flush');return{ok:success,message:'進行を保存してからお試しください。'};},refresh:async()=>{events.push('refresh');return{ok:true};}};h.hook=(route,args)=>{if(args.method==='POST')events.push('post');return h.respond(route,args);};assert.equal(await h.controller.submit('accession'),success);assert.equal(posts(h).length,success?1:0);assert.equal(events[0],'flush');if(success){assert(events.indexOf('flush')<events.indexOf('post'));assert(events.includes('refresh'));}else assert.match(h.controller.snapshot().error,/保存/);h.controller.dispose();}}finally{global.SengokuCloudSync=previous;}
});
test('an accepted accession stays accepted if subsequent profile or home synchronization is unavailable',async()=>{
 const previousSync=global.SengokuCloudSync,previousSocial=global.SengokuSocial,h=fixture();await h.controller.load();await h.controller.confirmAccession();global.SengokuCloudSync={refresh:async()=>({ok:false,message:'offline'})};global.SengokuSocial={refresh:async()=>{throw Error('profile offline');}};
 try{assert.equal(await h.controller.submit('accession'),true);assert.equal(h.receipts.size,1);assert.equal(h.controller.snapshot().pending,null);assert.equal(h.records.size,0);assert.equal(h.controller.snapshot().accession.isEmperor,true);assert.match(h.controller.snapshot().message,/同期|再確認/);}finally{h.controller.dispose();global.SengokuCloudSync=previousSync;global.SengokuSocial=previousSocial;}
});
test('contradictory accession data and foreign receipts cannot authorize a local crown',()=>{
 const valid=status();for(const patch of [{canAccede:'true'},{approvalRequired:true},{base:{id:'sento_gosho',name:'仙洞御所'}},{termId:''},{isMember:false},{isImperialFamily:false},{isEmperor:true},{emperor:{id:'u_other',name:'在位者'}}])assert.throws(()=>Court.cleanAccession(packet({...valid,...patch})));
 const pending={kind:'accession',data:{requestId:'request-one',expectedTermId:TERM,confirmed:true}},current=status({canAccede:false,isEmperor:true,emperor:{id:OWNER,name:'皇族の領主'},reasonCode:'COURT_ALREADY_EMPEROR'}),result={...packet(current),idempotent:false,needsSync:true,receipt:{requestId:'request-one',action:'accede',playerId:OWNER,termId:TERM,appointmentToken:'crown-one',accededAt:TIME}};
 Court.cleanAccessionResult(result,pending,OWNER);
 for(const patch of [{requestId:'another-request'},{playerId:'u_other'},{termId:'another-term'},{action:'appoint'},{appointmentToken:''},{accededAt:-1}])assert.throws(()=>Court.cleanAccessionResult({...result,receipt:{...result.receipt,...patch}},pending,OWNER));
});
test('a historical receipt retains the present status after a later abdication instead of restoring its old crown',()=>{
 const pending={kind:'accession',data:{requestId:'request-one',expectedTermId:TERM,confirmed:true}},current=status({canAccede:false,termId:null,isMember:false,isEmperor:false,emperor:{id:'u_successor',name:'次の天皇'},reasonCode:'COURT_MEMBERSHIP_REQUIRED',reason:'京都御所への正式加入が必要です。'}),result={...packet(current),idempotent:true,needsSync:true,receipt:{requestId:'request-one',action:'accede',playerId:OWNER,termId:TERM,appointmentToken:'previous-crown',accededAt:TIME}};
 const accepted=Court.cleanAccessionResult(result,pending,OWNER);assert.equal((accepted.accession||accepted).isEmperor,false);assert.equal((accepted.accession||accepted).canAccede,false);assert.throws(()=>Court.cleanAccessionResult({...result,idempotent:false},pending,OWNER));
});
test('background reads that started before accession cannot resurrect the pre-accession screen',async()=>{
 const h=fixture(),pause=deferred();await h.controller.load();await h.controller.confirmAccession();const stale=copy(h.info);let read=0;h.hook=(route,args)=>route==='/court'&&++read===1?pause.promise:h.respond(route,args);const poll=h.controller.load({background:true});assert.equal(await h.controller.submit('accession'),true);pause.resolve(stale);assert.equal(await poll,false);assert.equal(h.controller.snapshot().accession.isEmperor,true);assert.equal(h.controller.snapshot().pending,null);h.controller.dispose();
});
test('mounted controls require a review followed by a final click and preserve the panel during an unchanged poll',async()=>{
 const h=fixture(),{host,$}=setup(),previous=global.SengokuStableDOM;global.SengokuStableDOM=stable;const mounted=Court.mount(host,h.options);
 try{await until(()=>!!mounted.controller.snapshot().accession);const button=$('[data-court-action="confirm-accession"]');assert(button);button.focus();host.scrollTop=270;await mounted.controller.load({background:true});assert.strictEqual($('[data-court-action="confirm-accession"]'),button);assert.equal(host.scrollTop,270);button.dispatchEvent({type:'click'});await until(()=>mounted.controller.snapshot().confirmation?.kind==='accession');assert.equal(posts(h).length,0);const commit=$('[data-court-action="commit-accession"]');assert(commit);commit.dispatchEvent({type:'click'});await until(()=>!mounted.controller.snapshot().sending);assert.equal(posts(h).length,1);assert.equal(h.receipts.size,1);}finally{mounted.dispose();h.controller.dispose();global.SengokuStableDOM=previous;}
});

(async()=>{for(const [name,run]of checks){await run();console.log('PASS '+name);}console.log(JSON.stringify({ok:true,checks:checks.length,productionRequests:0}));})().catch(error=>{console.error(error);process.exitCode=1;});
