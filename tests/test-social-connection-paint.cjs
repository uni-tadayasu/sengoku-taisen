'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const source=fs.readFileSync(require.resolve('../social.js'),'utf8');
function fixture(){
 const {doc,host}=setup();doc.readyState='loading';doc.hidden=false;
 host.innerHTML='<div id="social-connection"></div><div id="social-online-count"></div><button id="launcher"><span class="social-unread"></span></button><div id="social-body"></div><div id="social-tabs"><button data-social-tab="mail"><span class="social-tab-count"></span></button></div>';
 const counts={requests:0,headers:0,recoveryChecks:0,disconnects:0,connectionRefreshes:0};let fail=false,payload={ok:true};
 const scope={console,document:doc,URL,URLSearchParams,AbortController,TypeError,JSON,Date,__work:counts,setTimeout:()=>1,clearTimeout(){},localStorage:{getItem:()=>null},SENGOKU_API_BASE:'https://fixture.invalid',
  SengokuPremiumRuntime:{disconnect(){counts.disconnects++;}},SengokuPublicCourt:{update(){},refresh(){counts.connectionRefreshes++;},forget(){}},
  fetch:async()=>{counts.requests++;if(fail)throw new TypeError('fixture offline');return{ok:true,status:200,json:async()=>JSON.parse(JSON.stringify(payload))};}
 };scope.window=scope;
 const instrumented=source.replace('function header(){','function header(){global.__work.headers++;').replace('function refreshOperatorRecoveryAccess(){','function refreshOperatorRecoveryAccess(){global.__work.recoveryChecks++;').replace('global.SengokuSocial={open','global.__testConnection={api,loadMe,s,attach(host){dialog=host;body=host.querySelector("#social-body");launcher=host.querySelector("#launcher");s.identity={id:"player",token:"x".repeat(64)};s.user={id:"player",name:"before"};}};global.SengokuSocial={open');
 vm.runInNewContext(instrumented,scope);scope.__testConnection.attach(host);
 return{...scope.__testConnection,host,counts,fail:value=>{fail=value;},payload:value=>{payload=value;}};
}
(async()=>{
 const f=fixture();
 for(let i=0;i<60;i++)await f.api('/music',{auth:false,background:true});
 assert.equal(f.counts.requests,60,'network freshness is unchanged');assert.equal(f.counts.headers,1);assert.equal(f.counts.recoveryChecks,1);assert.equal(f.counts.connectionRefreshes,1);assert.equal(f.host.querySelector('#social-connection').textContent,'接続中');
 console.log('PASS sixty successful background responses paint connection status once without suppressing any request');
 f.fail(true);for(let i=0;i<5;i++)await assert.rejects(f.api('/music',{auth:false,background:true}),/通信に接続/);
 assert.equal(f.counts.headers,2);assert.equal(f.counts.recoveryChecks,2);assert.equal(f.counts.disconnects,1);assert.equal(f.host.querySelector('#social-connection').textContent,'通信未接続');
 f.fail(false);await f.api('/music',{auth:false,background:true});assert.equal(f.counts.headers,3);assert.equal(f.counts.connectionRefreshes,3);assert.equal(f.host.querySelector('#social-connection').textContent,'接続中');
 console.log('PASS failure and reconnection still change status immediately and retire the premium session once');
 f.payload({ok:true,user:{id:'player',name:'after'},friends:[],requests:[],unreadMail:7});await f.loadMe();
 assert.equal(f.s.user.name,'after');assert.equal(f.s.unreadMail,7);assert.equal(f.host.querySelector('.social-unread').textContent,'7');assert.equal(f.host.querySelector('[data-social-tab="mail"] .social-tab-count').textContent,'7');
 console.log('PASS account responses still apply fresh names and unread counts on an unchanged connection');
 console.log('3 social connection work checks passed. No external requests.');
})().catch(error=>{console.error(error);process.exitCode=1;});
