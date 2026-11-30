'use strict';
// Every successful payload already refreshes its verified court DTO. A stable
// connection must not trigger a second document-wide badge pass for that read.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
let payloads=0,refreshes=0,forgotten=0,disconnected=0,fail=false;
const court={beginRequest:()=>payloads+1,update(){payloads++;court.refresh();},refresh(){refreshes++;},forget(){forgotten++;court.refresh();}};
const context={console,URL,URLSearchParams,AbortController,TypeError,JSON,Date,
 document:{readyState:'loading',hidden:false,addEventListener(){}},
 setTimeout(){return 1;},clearTimeout(){},localStorage:{getItem:()=>null},
 SENGOKU_API_BASE:'https://unit.invalid',SengokuPublicCourt:court,
 SengokuPremiumRuntime:{disconnect(){disconnected++;}},
 async fetch(){if(fail)throw new TypeError('offline');return{ok:true,status:200,json:async()=>({ok:true})};}
};context.window=context;
const source=fs.readFileSync(require.resolve('../social.js'),'utf8').replace('global.SengokuSocial={open','global.__connectionTest={s,api};global.SengokuSocial={open');
vm.runInNewContext(source,context);const {s,api}=context.__connectionTest;
(async()=>{
 for(let i=0;i<100;i++)await api('/music',{auth:false,background:true});
 assert.equal(payloads,100,'every successful response is still validated and applied');
 assert.equal(refreshes,101,'one pass per payload plus the initial connection transition');
 assert.equal(s.connected,true);assert.equal(disconnected,0);
 fail=true;await assert.rejects(api('/music',{auth:false,background:true}),/通信/);
 assert.equal(s.connected,false);assert.equal(disconnected,1);assert.equal(forgotten,1);
 const before=refreshes;fail=false;await api('/music',{auth:false,background:true});
 assert.equal(refreshes,before+2,'reconnection repaints self badges after restoring trusted identity');
 assert.equal(s.connected,true);
 console.log('PASS unchanged API success avoids duplicate badge traversal; payload updates, disconnect invalidation and reconnect repaint remain immediate.');
})().catch(error=>{console.error(error);process.exitCode=1;});
