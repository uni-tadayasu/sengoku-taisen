/* Count the real recall controller's operations against deterministic in-memory
 * transports. This is not an HTTP timing or production load benchmark. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module'),{execFileSync}=require('node:child_process'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),args=process.argv.slice(2);
const flag=(name,fallback)=>{const i=args.indexOf(name);return i<0?fallback:args[i+1];};
const baselineRef=flag('--baseline','d195584'),output=flag('--output',null);
const baseline=execFileSync('git',['show',baselineRef+':app.js'],{cwd:root,encoding:'utf8'}),current=fs.readFileSync(path.join(root,'app.js'),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value)),hash=value=>createHash('sha256').update(value).digest('hex');
const settle=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const Travel=require('../travel-ui.js');

function initialSave(){
 const filename=path.join(root,'tests/test-map-troop-recall.cjs'),source=fs.readFileSync(filename,'utf8'),prefix=source.split('\ntest(')[0];
 assert(prefix.length<source.length,'Recall fixture boundary');
 const scope={require:createRequire(filename),structuredClone};
 vm.runInNewContext(prefix+'\nglobalThis.create=()=>{const g=fixture(),campaign=g.state.walking.campaignId;g.state=JSON.parse(JSON.stringify(g.state,(_key,value)=>value===campaign?"recall-benchmark-campaign":value));g.applyWorldClock({id:"field-clock",elapsedMs:100000,running:true,speed:1,revision:1});launch(g);deployed(g);const ids=new Map(g.getMarchStatuses().map((row,i)=>[row.id,"recall-benchmark-march-"+i]));g.state=JSON.parse(JSON.stringify(g.state,(_key,value)=>ids.get(value)||value));return g.exportSave();};',scope);
 return scope.create();
}

function facade(source,save){
 // Reuse the existing facade fixture, but compile every exercised controller
 // from the selected app.js. No current controller is substituted into baseline.
 const filename=path.join(root,'tests/test-field-bridge.cjs'),testSource=fs.readFileSync(filename,'utf8');
 let prefix=testSource.split('\nconst tests=[];')[0];
 assert(prefix.length<testSource.length,'Facade fixture boundary');
 const declaration="const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');";
 assert(prefix.includes(declaration),'Facade source declaration');
 prefix=prefix.replace(declaration,'const source = BENCHMARK_APP_SOURCE;');
 const scope={require:createRequire(filename),__dirname:path.dirname(filename),URLSearchParams,BENCHMARK_APP_SOURCE:source};
 vm.runInNewContext(prefix+'\nglobalThis.fixture=setup;globalThis.extract=fn;',scope);
 const h=scope.fixture({stored:new Map([['save',save]])});
 vm.runInContext(['requestBranches','armyPlanScope','mapTroopRecallCurrent','mapTroopRecallReason','openMapTroopRecall','confirmMapTroopRecall','localMarches'].map(scope.extract).join('\n'),h.c);
 return h;
}

async function measure(source,save){
 const h=facade(source,save),c=h.c,sync=c.window.SengokuCloudSync,branchSequence=12,travel=Travel.createStore();
 const toasts=[],publicRefreshes=[],counts={snapshotAdoptions:0,canonicalApplications:0,completionReceipts:0,freshClockChecks:0};
 const initialMarches=[...c.game.getMarchStatuses(),...c.game.state.covert.dispatches];
 assert(travel.ingest({active:initialMarches,history:[]}));
 let response,resolvePublic,publicFinished=false;
 const publicPending=new Promise(resolve=>{resolvePublic=()=>{publicFinished=true;resolve();};});
 Object.assign(c,{mapRecallLoading:false,mapRecallLoadSequence:0,branchBookingPending:false,currentView:'field',activeModalContext:null,
  modal:(_title,_subtitle,_body,_footer,key,review)=>{c.activeModal=key;c.activeModalContext=review;},
  closeModal:()=>{c.activeModal='';c.activeModalContext=null;},stopStrategy(){},toast:(message,error)=>toasts.push({message,error}),
  fieldController:{refresh:options=>{publicRefreshes.push(clone(options));return publicPending;}}});
 c.window.SengokuBranches=require('../branches.js');
 c.window.SengokuSocial.branchRequest=c.window.SengokuSocial.fieldRequest;
 c.window.SengokuWorldClock.ensureFresh=async()=>{counts.freshClockChecks++;return{ok:true};};
 c.window.SengokuTravelUI={commandMarch:Travel.commandMarch,record:row=>travel.record(row),refresh(){travel.local(c.localMarches());},recordCompletions:result=>{counts.completionReceipts+=travel.recordCompletions(result);}};
 const apply=()=>{c.game=c.SengokuEngine.fromSave(response.save,c.roster);h.control.status.revision=response.revision;counts.canonicalApplications++;};
 sync.acceptSnapshot=async(result,options)=>{assert.equal(options.reason,'map-troop-recall');assert.strictEqual(result,response);counts.snapshotAdoptions++;apply();return{ok:true};};
 h.control.onRefresh=async()=>{apply();return{ok:true};};
 h.control.onGet=async call=>{assert.equal(call.route,'/branches');return{ok:true,campaignId:c.game.state.walking.campaignId,sequence:branchSequence,mapTroopRecall:c.game.mapTroopRecallQuote({authoritative:true})};};
 h.control.onPost=async call=>{
  assert.equal(call.route,'/branches/recall-all-map-troops');
  assert.equal(call.options.data.sequence,branchSequence);
  const remote=c.SengokuEngine.fromSave(c.game.exportSave(),c.roster);
  const result=remote.recallAllMapTroops({...call.options.data,authoritative:true});assert(result.ok,result.message);
  response={ok:true,user:clone(h.control.user),revision:h.control.status.revision+1,campaignId:remote.state.walking.campaignId,sequence:branchSequence+1,save:JSON.parse(remote.exportSave()),result};return response;
 };
 await c.openMapTroopRecall();assert.equal(c.activeModal,'map-troop-recall');
 const previewReads=h.gets.length,flushesBeforeConfirmation=h.control.flushes;
 let done=false;const task=c.confirmMapTroopRecall().then(()=>{done=true;});await settle();
 assert.equal(h.posts.length,1);assert.equal(publicRefreshes.length,1);assert(!publicFinished);
 const successBeforePublicPages=done&&toasts.some(value=>!value.error);
 resolvePublic();await task;
 assert.equal(toasts.length,1);assert(!toasts[0].error,toasts[0].message);assert.equal(c.game.getMarchStatuses().length,0);assert.equal(c.game.state.covert.dispatches.length,0);
 assert.equal([...h.stored.keys()].filter(key=>key.startsWith('sengoku-branch-command-pending-v1:')).length,0);
 return{operations:{previewBranchReads:previewReads,confirmationBranchReads:h.gets.length-previewReads,recallPosts:h.posts.length,postCommandSyncRefreshes:h.control.refreshes,
  previewSaveFlushes:flushesBeforeConfirmation,confirmationSaveFlushes:h.control.flushes-flushesBeforeConfirmation,...counts,publicFieldRefreshes:publicRefreshes.length},
  publicRefresh:publicRefreshes[0],successBeforePublicPages,initialRemoteMarches:initialMarches.length,visibleActiveBeforeNextStatusPoll:travel.snapshot().active.length,
  canonicalTroops:c.game.state.troops,finalStateHash:hash(JSON.stringify(c.game.state))};
}

(async()=>{
 const save=initialSave(),before=await measure(baseline,save),after=await measure(current,save);
 assert.equal(before.finalStateHash,after.finalStateHash,'Canonical gameplay must be identical');
 const report={benchmark:'map-troop-recall-client-operations',baseline:{commit:execFileSync('git',['rev-parse',baselineRef],{cwd:root,encoding:'utf8'}).trim(),appSha256:hash(baseline),...before},current:{appSha256:hash(current),...after},
  method:{unit:'deterministic facade calls; no wall-clock timing',source:'Actual app.js recall review, confirmation, branch facade and transaction functions compiled in the existing field-bridge VM fixture.',
   fixture:'One linked writer, fresh world clock, unchanged reviewed branch sequence, no older pending commands, one complete canonical response, 3 active castle marches and 2 covert dispatches including a returning leg.',
   savePolicy:'Both paths execute preview and confirmation save/flush gates. Flush transport is mocked as already synchronized; PUT counts are deliberately not inferred.',
   syncPolicy:'Sync refresh/adoption transports apply the same real engine-produced committed save. Actual cloud-sync validation/races are covered separately by test-map-troop-recall-sync.cjs.',
   displayPolicy:'Public field refresh remains deferred until controller completion is observed. The travel store receives actual localMarches() on each refresh in both versions. This small fixture fits canonical history, so both versions clear visible markers once their save is reconciled; bounded-history and old-poll receipt races have separate regression tests.',
   exclusions:['No production requests or player data.','No physical network latency or server CPU claims.','Clock refresh, lease renewal, retries and unrelated polling vary in production.']},
  reproduction:'node tools/benchmark-recall.cjs --baseline d195584 --output docs/performance-recall-5.54.0.json'};
 const text=JSON.stringify(report,null,2)+'\n';if(output)fs.writeFileSync(path.resolve(root,output),text);process.stdout.write(text);
})().catch(error=>{console.error(error);process.exitCode=1;});
