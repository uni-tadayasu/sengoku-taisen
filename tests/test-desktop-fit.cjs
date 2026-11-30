'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {planViewport,desktopMode,tabletPortraitMode,tabletLandscapeMode}=require('../desktop-fit.js');
const {setup}=require('./helpers/dom-model.cjs');
const source=fs.readFileSync(path.join(__dirname,'../desktop-fit.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'../desktop-fit.css'),'utf8'),responsive=fs.readFileSync(path.join(__dirname,'../responsive-layout.css'),'utf8');
let count=0;function test(name,fn){fn();count++;console.log('PASS '+name);}
function harness({width=1366,height=936,touch=0,fine=true,coarse=false,announcement=37,storage=null}={}){
 const classes=new Set(),vars=new Map(),frames=new Map(),mutations=[],resizes=[];let nextFrame=0;
 const classList={contains:name=>classes.has(name),toggle(name,on){if(on)classes.add(name);else classes.delete(name);},remove(name){classes.delete(name);}};
 const root={classList,style:{getPropertyValue:name=>vars.get(name)||'',setProperty:(name,value)=>vars.set(name,value)}};
 const makeNode=()=>({style:{left:'125px',top:'70px',transform:'scale(.37)',minHeight:'1400px'},dataset:{desktopScale:'.370'}});
 const app=makeNode(),launch=makeNode(),dialog=makeNode(),bodyPane={scrollTop:170};
 const header={position:'sticky',getBoundingClientRect:()=>({height:164})},announcementNode={hidden:false,offsetHeight:announcement,position:'sticky'};
 const selected={dataset:{view:'town'},left:0,right:100,getBoundingClientRect(){return{left:this.left-navigation.scrollLeft,right:this.right-navigation.scrollLeft};}};
 const navigation={clientWidth:360,scrollWidth:900,scrollLeft:0,querySelector:()=>selected,getBoundingClientRect:()=>({left:0,right:360})};
 // Long forms and hundreds of messages must never determine the scale factor.
 for(const node of [app,launch,dialog])for(const property of ['offsetWidth','offsetHeight','scrollWidth','scrollHeight'])Object.defineProperty(node,property,{get(){throw Error('Natural-content measurement would shrink readable UI');}});
 dialog.open=true;dialog.querySelector=()=>bodyPane;
 const queries=[],docks=[];
 const document={documentElement:root,body:{classList:{contains:()=>false}},readyState:'loading',addEventListener(){},removeEventListener(){},getElementById:id=>({app,'announcement-bar':announcementNode,navigation}[id]||null),querySelector:selector=>selector==='#app .topbar'?header:null,querySelectorAll(selector){queries.push(selector);if(selector.startsWith('#app,'))return[app,launch,dialog];if(selector.startsWith('dialog[open]'))return[dialog];if(selector==='#announcement-bar,.topbar,#app .sidebar-bottom,.social-launcher')return[announcementNode,header,...docks];if(selector==='#app .sidebar-bottom,.social-launcher')return docks;return[];}};
 const media={matches:fine,addEventListener(){},removeEventListener(){}},coarseMedia={...media,matches:coarse};
 const environment={document,navigator:{maxTouchPoints:touch},innerWidth:width,innerHeight:height,visualViewport:{width,height,offsetLeft:0,offsetTop:0,addEventListener(){},removeEventListener(){}},getComputedStyle:node=>({position:node.position||'static',display:node.display||'block',visibility:node.visibility||'visible'}),matchMedia:q=>q==='(any-pointer: coarse)'?coarseMedia:media,addEventListener(){},removeEventListener(){},requestAnimationFrame(callback){frames.set(++nextFrame,callback);return nextFrame;},cancelAnimationFrame:id=>frames.delete(id),module:{exports:{}}};
 for(const [name,list]of [['MutationObserver',mutations],['ResizeObserver',resizes]])environment[name]=class{constructor(callback){this.callback=callback;this.observed=[];list.push(this);}observe(node,options){this.observed.push({node,options});}unobserve(node){this.observed=this.observed.filter(entry=>entry.node!==node);}disconnect(){this.observed=[];}};
 // Mount the real ledger elements around stable game-owned resources.
 const fixture=setup();
 fixture.host.innerHTML='<header><div class="header-balances"><div id="resources"></div><button id="touch-header-status"></button></div><div class="header-actions" aria-label="音声と設定"><button class="icon-button"></button></div></header>';
 const balances=fixture.$('.header-balances'),actions=fixture.$('.header-actions'),sound=fixture.$('.icon-button');
 balances.hidden=false;
 header.querySelector=selector=>fixture.$(selector);
 document.createElement=name=>fixture.doc.createElement(name);
 Object.defineProperty(document,'activeElement',{get:()=>fixture.doc.activeElement,set:node=>{fixture.doc.activeElement=node;}});
 environment.localStorage=storage;
 const events=new Map();
 environment.addEventListener=(type,fn)=>events.set(type,fn);
 environment.removeEventListener=(type,fn)=>{if(events.get(type)===fn)events.delete(type);};
 const resize=(w,h)=>{environment.innerWidth=w;environment.innerHeight=h;Object.assign(environment.visualViewport,{width:w,height:h});refresh();};
 vm.runInNewContext(source,environment);const api=environment.module.exports;
 function flush(){let turns=0;while(frames.size){assert(++turns<10,'Responsive refresh must settle without a feedback loop');const queued=[...frames.values()];frames.clear();queued.forEach(callback=>callback());}}
 function refresh(){api.refresh();flush();}
 return{api,environment,app,launch,dialog,bodyPane,vars,classes,media,coarseMedia,header,announcementNode,navigation,selected,balances,actions,sound,events,docks,resize,refresh,flush,mutations,resizes,pendingFrames:()=>frames.size};
}
test('desktop uses every available CSS pixel through 200 percent browser zoom',()=>{
 for(const [w,h]of [[1920,1080],[1440,900],[1366,936],[1280,720]])for(const zoom of [1,1.25,1.5,1.75,2]){
  const p=planViewport(w/zoom,h/zoom,37);assert.equal(p.layoutWidth,w/zoom);assert.equal(p.layoutHeight,h/zoom-37);assert.equal(p.availableWidth,p.viewportWidth);assert.equal(p.availableHeight,p.layoutHeight);
 }
 assert.equal(planViewport(683,468,37).layoutWidth,683,'A zoomed PC must not keep an invisible 1100px canvas');
});
test('announcement cannot produce a negative or offscreen content rectangle',()=>{
 assert.equal(planViewport(320,240,800).layoutHeight,1);assert.equal(planViewport(320,240,-8).top,0);
 const p=planViewport(1366,936,37);assert.equal(p.top+p.layoutHeight,p.viewportHeight);
});
test('touch tablets retain document flow with an attached fine pointer',()=>{
 assert.equal(desktopMode(true,0,false),true);assert.equal(desktopMode(false,0,false),false);assert.equal(desktopMode(true,5,false),false);assert.equal(desktopMode(true,0,true),false);assert.equal(desktopMode(false,5,true),false);
});
test('portrait tablet selection requires both a tablet width and touch input',()=>{
 for(const [width,height]of [[600,960],[768,1024],[820,1180],[1024,1366],[1280,1920]]){
  assert.equal(tabletPortraitMode(width,height,5,false),true,width+'px tablet with a mouse');
  assert.equal(tabletPortraitMode(width,height,0,true),true,width+'px coarse pointer');
  assert.equal(tabletPortraitMode(width,height,0,false),false,width+'px mouse-only window');
 }
 for(const [width,height]of [[390,844],[430,932],[599,960],[1281,1920],[1440,1920],[1024,768],[1180,820],[820,820]]){
  assert.equal(tabletPortraitMode(width,height,5,true),false,width+'×'+height+' excluded');
 }
});
test('device orientation keeps a portrait tablet selected while its keyboard reduces the layout height',()=>{
 for(const orientation of ['portrait-primary','portrait-secondary'])assert.equal(tabletPortraitMode(820,480,5,true,orientation),true,orientation);
 for(const orientation of ['landscape-primary','landscape-secondary'])assert.equal(tabletPortraitMode(820,1180,5,true,orientation),false,orientation);
 assert.equal(tabletPortraitMode(390,480,5,true,'portrait-primary'),false,'Orientation must not admit a phone');
 assert.equal(tabletPortraitMode(820,1180,0,false,'portrait-primary'),false,'Orientation must not admit a mouse-only PC');
 assert.equal(tabletPortraitMode(820,1180,5,true,''),true,'Older browsers can use the layout dimensions');
 assert.equal(tabletPortraitMode(1180,820,5,true,''),false);
});
test('portrait tablets retain native scale and document flow with or without an attached mouse',()=>{
 for(const [width,height]of [[600,960],[768,1024],[820,1180],[1024,1366]])for(const fine of [false,true]){
  const h=harness({width,height,touch:5,fine,coarse:!fine});h.refresh();
  assert(h.classes.has('sengoku-tablet-portrait'),width+'×'+height);
  assert(!h.classes.has('sengoku-desktop-fit'));
  assert.equal(h.api.getStatus().tabletPortrait,true);assert.equal(h.api.getStatus().tabletLandscape,false);assert.equal(h.api.getStatus().mode,'flow');assert.equal(h.api.getStatus().scale,1);
  assert.equal(h.app.style.transform,'');assert.equal(h.app.dataset.desktopScale,undefined);
  const state=JSON.stringify(h.api.getStatus());for(let i=0;i<5;i++)h.refresh();
  assert.equal(JSON.stringify(h.api.getStatus()),state);assert.equal(h.bodyPane.scrollTop,170);
 }
});
test('phone, landscape tablet, and mouse-only windows never receive the portrait tablet layout',()=>{
 for(const options of [
  {width:390,height:844,touch:5,fine:false,coarse:true},
  {width:430,height:932,touch:5,fine:false,coarse:true},
  {width:1180,height:820,touch:5,fine:false,coarse:true},
  {width:1366,height:1024,touch:5,fine:true,coarse:false},
  {width:768,height:1024,touch:0,fine:true,coarse:false},
  {width:1024,height:1366,touch:0,fine:true,coarse:false},
  {width:1440,height:900,touch:0,fine:true,coarse:false}
 ]){
  const h=harness(options);h.refresh();assert(!h.classes.has('sengoku-tablet-portrait'),JSON.stringify(options));
  assert.equal(h.api.getStatus().tabletPortrait,false);
 }
});
test('keyboard and visual viewport resizing preserve the tablet layout and focused input',()=>{
 const h=harness({width:820,height:1180,touch:5,fine:false,coarse:true});
 const input={value:'入力途中の検索',selectionStart:3,matches:selector=>selector.includes('#main input')};
 h.environment.document.activeElement=input;h.refresh();assert(h.classes.has('sengoku-tablet-portrait'));
 h.environment.visualViewport.height=480;h.refresh();
 assert(h.classes.has('sengoku-tablet-portrait'),'Visual viewport height alone does not rotate the device');
 assert(h.classes.has('sengoku-compact-input'));assert.equal(h.vars.get('--visible-height'),'480.000px');
 h.environment.screen={orientation:{type:'portrait-primary'}};
 h.environment.innerHeight=480;h.refresh();
 assert(h.classes.has('sengoku-tablet-portrait'),'Device orientation also protects against layout viewport resizing');
 assert(h.classes.has('sengoku-compact-input'),'Resizing both viewports must still leave room for the focused input');
 assert.equal(h.environment.document.activeElement,input);assert.equal(input.value,'入力途中の検索');assert.equal(input.selectionStart,3);assert.equal(h.bodyPane.scrollTop,170);
 h.resize(820,1180);assert(h.classes.has('sengoku-tablet-portrait'));assert(!h.classes.has('sengoku-compact-input'));
});
test('tablet rotation, split view, and destroy remove the dedicated class without stale geometry',()=>{
 const h=harness({width:820,height:1180,touch:5,fine:true,coarse:false});
 h.environment.screen={orientation:{type:'portrait-primary'}};h.refresh();assert(h.classes.has('sengoku-tablet-portrait'));
 h.environment.screen.orientation.type='landscape-primary';h.resize(1180,820);assert(!h.classes.has('sengoku-tablet-portrait'));
 h.environment.screen.orientation.type='portrait-primary';h.resize(820,1180);assert(h.classes.has('sengoku-tablet-portrait'));
 h.resize(500,1180);assert(!h.classes.has('sengoku-tablet-portrait'),'Narrow tablet split view uses the phone flow');
 h.resize(768,1024);assert(h.classes.has('sengoku-tablet-portrait'));assert.equal(h.app.style.transform,'');assert.equal(h.bodyPane.scrollTop,170);
 h.api.destroy();assert(!h.classes.has('sengoku-tablet-portrait'));assert.equal(h.api.getStatus().tabletPortrait,false);
 h.api.refresh();assert(!h.classes.has('sengoku-tablet-portrait'),'A destroyed viewport controller cannot re-enable the mode');
});
test('legacy device orientation keeps keyboard resizing distinct from rotation',()=>{
 const h=harness({width:768,height:1024,touch:5,fine:false,coarse:true});
 h.environment.orientation=0;h.refresh();assert(h.classes.has('sengoku-tablet-portrait'));
 h.resize(768,420);assert(h.classes.has('sengoku-tablet-portrait'));
 h.environment.orientation=90;h.resize(1024,768);assert(!h.classes.has('sengoku-tablet-portrait'));
 h.environment.orientation=180;h.resize(768,1024);assert(h.classes.has('sengoku-tablet-portrait'));
});
test('landscape tablets require touch input and enough physical screen width and height',()=>{
 for(const [width,height,shortSide]of [[960,600,600],[1024,768,768],[1180,820,820],[1366,1024,1024],[1920,1200,1200]]){
  assert.equal(tabletLandscapeMode(width,height,5,false,'landscape-primary',shortSide),true,width+'px tablet with a mouse');
  assert.equal(tabletLandscapeMode(width,height,0,true,'landscape-primary',shortSide),true,width+'px coarse pointer');
  assert.equal(tabletLandscapeMode(width,height,0,false,'landscape-primary',shortSide),false,width+'px mouse-only PC');
  assert.equal(tabletLandscapeMode(width,height,5,true),true,width+'px without a screen API');
 }
 assert.equal(tabletLandscapeMode(960,520,5,true,'landscape-primary',600),true,'Browser chrome can reduce a 600px screen below 600px of content');
});
test('landscape tablet boundaries exclude phones, narrow windows, portrait devices, and invalid dimensions',()=>{
 for(const [width,height,orientation,shortSide]of [
  [959,700,'landscape-primary',768],
  [1921,1200,'landscape-primary',1200],
  [960,700,'landscape-primary',599],
  [1000,700,'landscape-primary',430],
  [1024,768,'portrait-primary',768],
  [1024,768,'portrait-secondary',768],
  [844,390,'landscape-primary',390],
  [932,430,'landscape-primary',430],
  [1024,1366,'',1024],
  [1024,1024,'',1024],
  [1024,0,'landscape-primary',768],
  [NaN,768,'landscape-primary',768],
  [Infinity,768,'landscape-primary',768],
  [1024,Infinity,'landscape-primary',768]
 ])assert.equal(tabletLandscapeMode(width,height,5,true,orientation,shortSide),false,String([width,height,orientation,shortSide]));
 for(const shortSide of [0,-1,NaN,Infinity]){
  assert.equal(tabletLandscapeMode(1024,768,5,true,'landscape-primary',shortSide),true,'Invalid screen size falls back to the layout viewport');
  assert.equal(tabletLandscapeMode(1024,430,5,true,'landscape-primary',shortSide),false,'An unknown screen must not promote a short phone viewport');
 }
});
test('known landscape orientation and screen dimensions survive a software keyboard',()=>{
 for(const orientation of ['landscape-primary','landscape-secondary'])assert.equal(tabletLandscapeMode(1180,300,5,true,orientation,820),true,orientation);
 assert.equal(tabletLandscapeMode(1180,300,5,true,'portrait-primary',820),false,'A portrait tablet with a keyboard must stay in its portrait layout');
 assert.equal(tabletLandscapeMode(1180,300,5,true,'landscape-primary',430),false,'Orientation does not turn a phone into a tablet');
 assert.equal(tabletLandscapeMode(1180,300,5,true,'',820),true,'Stable screen size also supports browsers without an orientation API');
});
test('landscape tablets use native-scale flow with touch alone or an attached fine pointer',()=>{
 for(const [width,height,screenHeight]of [[960,520,600],[1024,768,768],[1180,820,820],[1194,834,834],[1280,800,800],[1366,1024,1024],[1920,1200,1200]])for(const fine of [false,true]){
  const h=harness({width,height,touch:5,fine,coarse:!fine});
  h.environment.screen={width,height:screenHeight,orientation:{type:'landscape-primary'}};h.refresh();
  assert(h.classes.has('sengoku-tablet-landscape'),width+'×'+height);assert(!h.classes.has('sengoku-tablet-portrait'));assert(!h.classes.has('sengoku-desktop-fit'));
  assert.equal(h.api.getStatus().tabletLandscape,true);assert.equal(h.api.getStatus().tabletPortrait,false);assert.equal(h.api.getStatus().mode,'flow');assert.equal(h.api.getStatus().scale,1);
  assert.equal(h.app.style.transform,'');assert.equal(h.app.dataset.desktopScale,undefined);
  const state=JSON.stringify(h.api.getStatus());for(let i=0;i<5;i++)h.refresh();
  assert.equal(JSON.stringify(h.api.getStatus()),state);assert.equal(h.bodyPane.scrollTop,170);
 }
});
test('landscape runtime uses both valid screen dimensions and otherwise falls back to layout dimensions',()=>{
 for(const screen of [{width:1000,height:430},{width:430,height:1000}]){
  const h=harness({width:1000,height:700,touch:5,fine:false,coarse:true});
  h.environment.screen={...screen,orientation:{type:'landscape-primary'}};h.refresh();
  assert(!h.classes.has('sengoku-tablet-landscape'),'Known phone screen is excluded even when its viewport is large');assert.equal(h.api.getStatus().tabletLandscape,false);
 }
 for(const screen of [{width:1024,height:0},{width:1024},{width:0,height:768},{width:NaN,height:768},{width:1024,height:Infinity},{}]){
  const h=harness({width:1024,height:768,touch:5,fine:false,coarse:true});
  h.environment.screen={...screen,orientation:{type:'landscape-primary'}};h.refresh();assert(h.classes.has('sengoku-tablet-landscape'));
  h.resize(1024,430);assert(!h.classes.has('sengoku-tablet-landscape'),'A partial screen API is not enough to override the short-side fallback');
 }
});
test('landscape keyboard resizing preserves the mode, draft, selection, and document reading position',()=>{
 const h=harness({width:1180,height:820,touch:5,fine:false,coarse:true});
 h.environment.screen={width:1180,height:820,orientation:{type:'landscape-primary'}};
 const input={value:'同盟の作戦を入力中',selectionStart:4,matches:selector=>selector.includes('#main input')};
 h.environment.document.activeElement=input;h.refresh();assert(h.classes.has('sengoku-tablet-landscape'));
 h.environment.visualViewport.height=310;h.refresh();
 assert(h.classes.has('sengoku-tablet-landscape'));assert(h.classes.has('sengoku-compact-input'));assert.equal(h.vars.get('--visible-height'),'310.000px');
 h.environment.innerHeight=310;h.refresh();assert(h.classes.has('sengoku-tablet-landscape'),'A keyboard resizing the layout viewport retains the screen-based mode');
 assert(h.classes.has('sengoku-compact-input'),'Fixed actions stay hidden when the layout viewport catches up to the keyboard');
 assert(!h.classes.has('sengoku-tablet-portrait'));assert.equal(h.environment.document.activeElement,input);assert.equal(input.value,'同盟の作戦を入力中');assert.equal(input.selectionStart,4);assert.equal(h.bodyPane.scrollTop,170);
 h.resize(1180,820);assert(h.classes.has('sengoku-tablet-landscape'));assert(!h.classes.has('sengoku-compact-input'));
});
test('tablet modes are exclusive across rotation, split view, and destruction',()=>{
 const h=harness({width:1024,height:1366,touch:5,fine:true,coarse:false});
 h.environment.screen={width:1024,height:1366,orientation:{type:'portrait-primary'}};h.refresh();
 assert(h.classes.has('sengoku-tablet-portrait'));assert(!h.classes.has('sengoku-tablet-landscape'));
 h.environment.screen.orientation.type='landscape-primary';h.resize(1366,1024);
 assert(h.classes.has('sengoku-tablet-landscape'));assert(!h.classes.has('sengoku-tablet-portrait'));
 h.resize(900,1024);assert(!h.classes.has('sengoku-tablet-landscape'));assert(!h.classes.has('sengoku-tablet-portrait'),'Narrow landscape split view keeps the general compact flow');
 h.resize(1366,1024);assert(h.classes.has('sengoku-tablet-landscape'));assert.equal(h.app.style.transform,'');assert.equal(h.bodyPane.scrollTop,170);
 h.environment.screen.orientation.type='portrait-primary';h.resize(1024,1366);assert(h.classes.has('sengoku-tablet-portrait'));assert(!h.classes.has('sengoku-tablet-landscape'));
 h.environment.screen.orientation.type='landscape-primary';h.resize(1366,1024);h.api.destroy();
 assert(!h.classes.has('sengoku-tablet-landscape'));assert(!h.classes.has('sengoku-tablet-portrait'));assert.equal(h.api.getStatus().tabletLandscape,false);assert.equal(h.api.getStatus().tabletPortrait,false);
 h.api.refresh();assert(!h.classes.has('sengoku-tablet-landscape'));
});
test('legacy landscape orientation retains keyboard handling and defers to the modern orientation API',()=>{
 const h=harness({width:1024,height:768,touch:5,fine:false,coarse:true});
 h.environment.screen={width:1024,height:768};h.environment.orientation=90;h.refresh();assert(h.classes.has('sengoku-tablet-landscape'));
 h.resize(1024,300);assert(h.classes.has('sengoku-tablet-landscape'));
 h.environment.orientation=-90;h.refresh();assert(h.classes.has('sengoku-tablet-landscape'));
 h.environment.orientation=0;h.resize(768,1024);assert(h.classes.has('sengoku-tablet-portrait'));assert(!h.classes.has('sengoku-tablet-landscape'));
 h.environment.orientation=90;h.environment.screen.orientation={type:'portrait-primary'};h.resize(1024,700);
 assert(h.classes.has('sengoku-tablet-portrait'));assert(!h.classes.has('sengoku-tablet-landscape'),'Modern orientation wins over a stale legacy angle');
});
test('phone and tablet widths use the same compact layout with a desktop mouse',()=>{
 for(const width of [320,360,390,430,768,820,1024]){
  const h=harness({width});h.refresh();assert.equal(h.api.getStatus().mode,'flow',width+'px');assert(!h.classes.has('sengoku-desktop-fit'));assert.equal(h.app.dataset.desktopScale,undefined);assert.equal(h.app.style.transform,'');
 }
 for(const width of [1025,1280,1440,1920]){const h=harness({width});h.refresh();assert.equal(h.api.getStatus().mode,'desktop',width+'px');assert.equal(h.api.getStatus().tabletLandscape,false);}
});
test('game text entry releases fixed navigation only when the keyboard occupies the visual viewport',()=>{
 const h=harness({width:390,height:844,touch:1,fine:false,coarse:true});
 h.environment.document.activeElement={matches:selector=>selector.includes('#main input')};
 h.environment.visualViewport.height=844;h.refresh();assert(!h.classes.has('sengoku-compact-input'));
 h.environment.visualViewport.height=480;h.refresh();assert(h.classes.has('sengoku-compact-input'));
 h.environment.visualViewport.scale=1.5;h.refresh();assert(!h.classes.has('sengoku-compact-input'));
 h.environment.visualViewport.scale=1;h.environment.document.activeElement={matches:()=>false};h.refresh();assert(!h.classes.has('sengoku-compact-input'));
});
test('both viewport resize modes retain main input controls through button focus and release on recovery',()=>{
 for(const resizeLayout of [false,true]){
  const h=harness({width:390,height:844,touch:5,fine:false,coarse:true});
  const input={isConnected:true,value:'出陣兵数の入力中',selectionStart:3,matches:selector=>selector.startsWith('#main textarea')};
  const button={matches:selector=>selector.startsWith('#main button')};
  h.environment.document.activeElement=input;h.refresh();
  h.environment.visualViewport.height=310;if(resizeLayout)h.environment.innerHeight=310;h.refresh();
  assert(h.classes.has('sengoku-compact-input'),'The keyboard can shrink either visual or both viewports');
  h.environment.document.activeElement=button;h.refresh();
  assert(h.classes.has('sengoku-compact-input'),'Focus transfer during a tap must not restore fixed actions before click');
  for(let i=0;i<5;i++)h.refresh();
  assert(h.classes.has('sengoku-compact-input'),'Ordinary background refreshes preserve the input layout');
  assert.equal(h.environment.document.activeElement,button);assert.equal(input.value,'出陣兵数の入力中');assert.equal(input.selectionStart,3);
  h.resize(390,844);assert(!h.classes.has('sengoku-compact-input'),'The recovered viewport restores navigation');
 }
});
test('a large tablet keyboard can resize both viewports without crossing the short-screen threshold',()=>{
 const h=harness({width:1024,height:1366,touch:5,fine:false,coarse:true});
 h.environment.screen={orientation:{type:'portrait-primary'}};
 const input={isConnected:true,matches:selector=>selector.startsWith('#main textarea')};
 h.refresh();h.environment.document.activeElement=input;
 h.environment.innerHeight=700;h.environment.visualViewport.height=700;h.refresh();
 assert(h.classes.has('sengoku-compact-input'),'Use the previous same-width viewport even when focus and resize share a frame');
 h.resize(1024,1366);assert(!h.classes.has('sengoku-compact-input'));
});
test('short landscape input has room to type and restores navigation after its button and keyboard finish',()=>{
 const h=harness({width:844,height:390,touch:5,fine:false,coarse:true});
 const input={isConnected:true,matches:selector=>selector.startsWith('#main textarea')};
 const button={matches:selector=>selector.startsWith('#main button')};
 h.refresh();assert(!h.classes.has('sengoku-compact-input'),'A short screen alone does not hide the dock');
 h.environment.document.activeElement=input;h.refresh();assert(h.classes.has('sengoku-compact-input'));
 h.environment.innerHeight=180;h.environment.visualViewport.height=180;h.refresh();
 h.environment.document.activeElement=button;h.refresh();assert(h.classes.has('sengoku-compact-input'));
 h.resize(844,390);assert(!h.classes.has('sengoku-compact-input'),'Landscape keyboard recovery restores actions even below 500px');
 h.environment.document.activeElement=input;h.refresh();assert(h.classes.has('sengoku-compact-input'));
 h.environment.document.activeElement={matches:()=>false};h.refresh();assert(!h.classes.has('sengoku-compact-input'),'Leaving the input restores actions without requiring a resize');
});
test('main input state cannot leak to a replaced view, another dialog, or a rotated viewport',()=>{
 const h=harness({width:390,height:844,touch:5,fine:false,coarse:true});
 const input={isConnected:true,matches:selector=>selector.startsWith('#main textarea')};
 const button={matches:selector=>selector.startsWith('#main button')};
 function begin(){input.isConnected=true;h.environment.document.activeElement=input;h.resize(390,844);h.environment.visualViewport.height=310;h.refresh();assert(h.classes.has('sengoku-compact-input'));}
 begin();h.environment.document.activeElement=button;input.isConnected=false;h.refresh();assert(!h.classes.has('sengoku-compact-input'),'A different view cannot inherit a detached input');
 begin();h.environment.document.activeElement={matches:()=>false};h.refresh();assert(!h.classes.has('sengoku-compact-input'),'Dialog and non-main focus use their own layout');
 begin();h.environment.document.activeElement=button;h.resize(844,390);assert(!h.classes.has('sengoku-compact-input'),'Rotation clears the old height reference');
 begin();h.api.destroy();assert(!h.classes.has('sengoku-compact-input'));
});
test('phone ledger remembers the choice locally without replacing resources or focus',()=>{
 const values=new Map(),storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
 const h=harness({width:320,height:568,storage});h.refresh();
 const trigger=h.actions.firstChild,resource=h.balances.firstChild;
 assert.equal(trigger.textContent,'資産欄');assert.equal(trigger.hidden,false);assert.equal(trigger.getAttribute('aria-expanded'),'true');
 trigger.focus();trigger.dispatchEvent({type:'click'});h.flush();
 assert.equal(h.balances.hidden,true);assert.equal(trigger.getAttribute('aria-expanded'),'false');assert.equal(h.environment.document.activeElement,trigger);
 h.refresh();assert.equal(h.actions.firstChild,trigger);assert.equal(h.balances.firstChild,resource);
 const next=harness({width:768,height:1024,storage});next.refresh();
 assert.equal(next.balances.hidden,true);assert.equal(next.actions.firstChild.getAttribute('aria-label'),'資産欄を開く');
 values.clear();next.events.get('storage')({key:null});next.flush();assert.equal(next.balances.hidden,false);
});
test('landscape automatically folds the ledger and preserves keyboard access across rotation',()=>{
 const h=harness({width:768,height:1024});h.refresh();
 h.balances.querySelector('button').focus();h.resize(844,390);
 const trigger=h.actions.firstChild;assert.equal(h.balances.hidden,true);assert.equal(h.environment.document.activeElement,trigger);
 trigger.dispatchEvent({type:'click'});h.flush();assert.equal(h.balances.hidden,false);
 trigger.dispatchEvent({type:'click'});h.flush();assert.equal(h.balances.hidden,true);
 h.resize(1366,900);
 assert.equal(trigger.hidden,true);assert.equal(h.balances.hidden,false);assert.equal(h.environment.document.activeElement,h.sound);assert.equal(h.actions.getAttribute('aria-label'),'音声と設定');
 h.resize(1366,560);assert.equal(trigger.hidden,false);assert.equal(h.balances.hidden,true);
 h.api.destroy();assert.equal(h.actions.firstChild,h.sound);assert.equal(h.balances.hidden,false);
});
test('keyboard-only resizing keeps the ledger while dialogs can adapt to the visible height',()=>{
 const storage={getItem(){throw Error('Unavailable');},setItem(){throw Error('Unavailable');}};
 const h=harness({width:390,height:844,touch:1,storage});h.refresh();assert.equal(h.balances.hidden,false);
 h.environment.visualViewport.height=345;h.refresh();assert.equal(h.balances.hidden,false);assert(h.classes.has('sengoku-short-viewport'));
 h.actions.firstChild.dispatchEvent({type:'click'});h.flush();assert.equal(h.balances.hidden,true);
 h.environment.visualViewport.height=844;h.refresh();assert(!h.classes.has('sengoku-short-viewport'));
});
test('actual runtime removes a legacy scale without reading long-page dimensions',()=>{
 const h=harness();h.refresh();const s=h.api.getStatus();assert.equal(s.active,true);assert.equal(s.mode,'desktop');assert.equal(s.scale,1);assert.equal(s.visibleWidth,1366);assert.equal(s.visibleHeight,899);assert.equal(h.vars.get('--desktop-layout-width'),'1366.000px');assert.equal(h.vars.get('--desktop-offset-top'),'37.000px');
 for(const n of [h.app,h.launch,h.dialog]){assert.equal(n.style.transform,'');assert.equal(n.style.left,'');assert.equal(n.style.top,'');assert.equal(n.style.minHeight,'');}assert.equal(h.app.dataset.desktopScale,'1.000');assert.equal(h.dialog.dataset.desktopScale,'1.000');assert.equal(h.bodyPane.scrollTop,170,'Refreshing the viewport must not reset a form/history reader');
});
test('zoom, viewport offsets, and repeated refresh keep native scale',()=>{
 const h=harness();h.refresh();h.environment.innerWidth=683;h.environment.innerHeight=468;Object.assign(h.environment.visualViewport,{width:683,height:468,offsetLeft:7,offsetTop:9});h.refresh();const first=JSON.stringify(h.api.getStatus());
 assert.equal(h.vars.get('--desktop-layout-width'),'683.000px');assert.equal(h.vars.get('--desktop-layout-height'),'431.000px');assert.equal(h.vars.get('--desktop-offset-left'),'7.000px');assert.equal(h.vars.get('--desktop-offset-top'),'46.000px');assert.equal(h.api.getStatus().scale,1);
 for(let i=0;i<10;i++)h.refresh();assert.equal(JSON.stringify(h.api.getStatus()),first);
});
test('switching to touch clears desktop geometry and retains keyboard viewport height',()=>{
 const h=harness();h.refresh();h.environment.navigator.maxTouchPoints=5;h.environment.visualViewport.height=310;h.refresh();assert(!h.classes.has('sengoku-desktop-fit'));assert.equal(h.api.getStatus().mode,'flow');assert.equal(h.vars.get('--visible-height'),'310.000px');assert.equal(h.app.dataset.desktopScale,undefined);assert.equal(h.app.style.transform,'');
});
test('resizing a desktop to compact width and back preserves normal desktop geometry',()=>{
 const h=harness();h.refresh();h.environment.innerWidth=390;h.environment.visualViewport.width=390;h.refresh();assert.equal(h.api.getStatus().mode,'flow');assert.equal(h.app.dataset.desktopScale,undefined);
 h.environment.innerWidth=1440;h.environment.visualViewport.width=1440;h.refresh();assert.equal(h.api.getStatus().mode,'desktop');assert.equal(h.app.dataset.desktopScale,'1.000');assert.equal(h.vars.get('--desktop-layout-width'),'1440.000px');assert.equal(h.bodyPane.scrollTop,170);
});
test('horizontal menu reveals a new selection without resetting deliberate menu or form scrolling',()=>{
 const h=harness({width:390});h.selected.dataset.view='army';h.selected.left=650;h.selected.right=750;h.refresh();assert.equal(h.navigation.scrollLeft,394);assert.equal(h.bodyPane.scrollTop,170);
 h.navigation.scrollLeft=20;h.refresh();assert.equal(h.navigation.scrollLeft,20,'Periodic refresh must let the player browse other menu entries');
 h.selected.dataset.view='covert';h.selected.left=420;h.selected.right=520;h.refresh();assert.equal(h.navigation.scrollLeft,164);
});
test('desktop rail reveals the current destination vertically without fighting deliberate browsing',()=>{
 const h=harness({width:1366,height:768}),nav=h.navigation,item=h.selected;
 Object.assign(nav,{clientHeight:190,scrollHeight:1130,scrollTop:0,getBoundingClientRect:()=>({left:0,right:200,top:375,bottom:565})});
 item.getBoundingClientRect=function(){return{left:0,right:200,top:this.top-nav.scrollTop,bottom:this.bottom-nav.scrollTop};};
 item.dataset.view='council';item.top=1145;item.bottom=1187;h.refresh();
 assert.equal(h.api.getStatus().mode,'desktop');assert.equal(nav.scrollTop,626,'the active destination is scrolled just inside the rail');assert.equal(nav.scrollLeft,0);assert.equal(h.bodyPane.scrollTop,170);
 nav.scrollTop=40;h.refresh();assert.equal(nav.scrollTop,40,'Periodic refresh must let the player browse other menu entries');
 item.dataset.view='town';item.top=400;item.bottom=442;h.refresh();assert.equal(nav.scrollTop,21,'an entry above the visible rail is revealed at its top edge');
 nav.scrollHeight=180;item.dataset.view='army';item.top=900;item.bottom=942;h.refresh();assert.equal(nav.scrollTop,21,'a rail without overflow is never scrolled');
});
test('short-window headers reserve scroll space only while they are sticky',()=>{
 const h=harness({width:820,height:390});h.refresh();assert.equal(h.vars.get('--touch-header-height'),'164.000px');assert.equal(h.vars.get('--touch-announcement-height'),'37.000px');
 h.header.position='relative';h.announcementNode.position='relative';h.refresh();assert.equal(h.vars.get('--touch-header-height'),'0.000px');assert.equal(h.vars.get('--touch-announcement-height'),'0.000px');assert.equal(h.api.getStatus().mode,'flow');
});
test('routine text-only updates do not schedule viewport measurements',()=>{
 const h=harness();h.refresh();const target={nodeType:1,closest:()=>null};
 const records=Array.from({length:100},()=>({type:'childList',target,addedNodes:[{nodeType:3}],removedNodes:[{nodeType:3}]}));
 h.mutations[0].callback(records);assert.equal(h.pendingFrames(),0,'health, army, economy and hint numbers must not trigger whole-page geometry');
 h.mutations[0].callback([{type:'childList',target,addedNodes:[],removedNodes:[{nodeType:3}]}]);assert.equal(h.pendingFrames(),0);
});
test('real structure, view and dialog visibility changes still schedule layout',()=>{
 const h=harness();h.refresh();const target={nodeType:1,closest:()=>null};
 for(const change of [
  {type:'childList',addedNodes:[{nodeType:1}],removedNodes:[]},
  {type:'childList',addedNodes:[],removedNodes:[{nodeType:1}]},
  {type:'attributes',attributeName:'open'},
  {type:'attributes',attributeName:'hidden'},
  {type:'attributes',attributeName:'class'},
  {type:'attributes',attributeName:'data-view'}
 ]){h.mutations[0].callback([{target,...change}]);assert.equal(h.pendingFrames(),1,change.attributeName||'Element structure');h.flush();}
});
test('re-assigning an unchanged attribute does not remeasure the viewport',()=>{
 const h=harness();h.refresh();const attributes={hidden:'',class:'travel-launcher',open:null};
 const target={nodeType:1,closest:()=>null,getAttribute:name=>name in attributes?attributes[name]:null};
 for(const [attributeName,oldValue] of [['hidden',''],['class','travel-launcher'],['open',null]]){
  h.mutations[0].callback([{type:'attributes',target,attributeName,oldValue}]);assert.equal(h.pendingFrames(),0,attributeName+' kept its value');
 }
 h.mutations[0].callback([{type:'attributes',target,attributeName:'hidden',oldValue:null}]);assert.equal(h.pendingFrames(),1,'a real hidden change still measures');h.flush();
});
test('button ripple layers do not remeasure the whole viewport',()=>{
 const h=harness();h.refresh();const target={nodeType:1,closest:()=>null},wave={nodeType:1,matches:selector=>selector.includes('.ui-motion-wave')};
 for(const record of [{target,addedNodes:[wave],removedNodes:[]},{target,addedNodes:[],removedNodes:[wave]},{target:{nodeType:1,closest:()=>({})},addedNodes:[{nodeType:1}],removedNodes:[]}]){
  h.mutations[0].callback([{type:'childList',...record}]);assert.equal(h.pendingFrames(),0);
 }
 h.mutations[0].callback([{type:'childList',target,addedNodes:[wave,{nodeType:1,matches:()=>false}],removedNodes:[]}]);assert.equal(h.pendingFrames(),1,'A real content insertion in the same batch still updates the viewport');
});
test('decoded artwork changes no viewport geometry while meaningful classes still do',()=>{
 const h=harness();h.refresh();let classes='painted-art art-ready';
 const target={nodeType:1,isConnected:true,closest:()=>null,getAttribute:name=>name==='class'?classes:null};
 h.mutations[0].callback(Array.from({length:100},()=>({type:'attributes',attributeName:'class',oldValue:'painted-art',target})));
 assert.equal(h.pendingFrames(),0,'A batch of completed portraits needs no shell measurement');
 classes='art-error painted-art';h.mutations[0].callback([{type:'attributes',attributeName:'class',oldValue:'painted-art art-ready',target}]);assert.equal(h.pendingFrames(),0);
 classes='painted-art art-ready expanded';h.mutations[0].callback([{type:'attributes',attributeName:'class',oldValue:'painted-art art-ready',target}]);assert.equal(h.pendingFrames(),1,'A class affecting real layout still refreshes');h.flush();
});
test('closed dialog changes stay idle but opening and closing still update shell geometry',()=>{
 const h=harness();h.refresh();
 const dialog={nodeType:1,isConnected:true,matches:selector=>selector==='dialog',closest:selector=>selector==='dialog:not([open])'?dialog:null};
 const target={nodeType:1,isConnected:true,matches:()=>false,closest:selector=>selector==='dialog:not([open])'?dialog:null};
 h.mutations[0].callback([{type:'childList',target,addedNodes:[{nodeType:1}],removedNodes:[]}]);assert.equal(h.pendingFrames(),0);
 h.mutations[0].callback([{type:'attributes',target,attributeName:'class'}]);assert.equal(h.pendingFrames(),0);
 h.mutations[0].callback([{type:'attributes',target:dialog,attributeName:'open'}]);assert.equal(h.pendingFrames(),1,'A close event still clears visible modal geometry');h.flush();
 dialog.closest=()=>null;h.mutations[0].callback([{type:'attributes',target:dialog,attributeName:'open'}]);assert.equal(h.pendingFrames(),1,'An open event still fits the newly visible modal');h.flush();
});
test('text-caused header resizing still updates viewport through ResizeObserver',()=>{
 const h=harness({width:820});h.refresh();const observer=h.resizes[0];
 assert(observer.observed.some(entry=>entry.node===h.header));assert(observer.observed.some(entry=>entry.node===h.announcementNode));
 h.announcementNode.offsetHeight=61;observer.callback([{target:h.announcementNode}]);assert.equal(h.pendingFrames(),1);h.flush();
 assert.equal(h.vars.get('--desktop-offset-top'),'61.000px');assert.equal(h.vars.get('--touch-announcement-height'),'61.000px');
});
test('fixed dock clearance follows wrapped labels, launcher height, and safe-area space',()=>{
 const h=harness({width:390,height:844,touch:5,fine:false,coarse:true});
 const dock={position:'fixed',top:720,getBoundingClientRect(){return{width:390,height:844-this.top,top:this.top,bottom:844};}};
 const launcher={position:'fixed',top:742,getBoundingClientRect(){return{width:80,height:810-this.top,top:this.top,bottom:810};}};
 h.docks.push(dock,launcher);h.refresh();
 assert.equal(h.vars.get('--compact-dock-clearance'),'124.000px','The dock border box already includes its bottom safe-area padding');
 launcher.top=680;h.resizes[0].callback([{target:launcher}]);h.flush();
 assert.equal(h.vars.get('--compact-dock-clearance'),'164.000px','A taller launcher also reserves the space below it');
 dock.top=650;h.resizes[0].callback([{target:dock}]);h.flush();
 assert.equal(h.vars.get('--compact-dock-clearance'),'194.000px','Wrapped quick-action labels cannot cover the document ending');
 dock.visibility='hidden';launcher.hidden=true;h.refresh();
 assert.equal(h.vars.get('--compact-dock-clearance'),'','Hidden keyboard chrome releases the measurement to the CSS fallback');
});
test('dock observers reconnect replaced controls once and release them on desktop or destroy',()=>{
 const h=harness({width:390,height:844});
 const makeDock=top=>({position:'fixed',getBoundingClientRect:()=>({width:390,height:844-top,top,bottom:844})});
 const first=makeDock(760),second=makeDock(720);h.docks.push(first);h.refresh();
 const observer=h.resizes[0];for(let i=0;i<20;i++)h.refresh();
 assert.equal(observer.observed.filter(entry=>entry.node===first).length,1,'Repeated refresh must not add duplicate observations');
 h.docks.splice(0,1,second);h.refresh();
 assert(!observer.observed.some(entry=>entry.node===first));assert.equal(observer.observed.filter(entry=>entry.node===second).length,1);
 assert.equal(h.vars.get('--compact-dock-clearance'),'124.000px');
 h.resize(1440,900);assert.equal(h.vars.get('--compact-dock-clearance'),'','The desktop rail must not reserve a mobile dock');
 h.resize(390,844);assert.equal(h.vars.get('--compact-dock-clearance'),'124.000px');
 h.environment.document.body.classList.contains=name=>name==='at-title';h.refresh();assert.equal(h.vars.get('--compact-dock-clearance'),'','The title has no fixed game dock');
 h.api.destroy();assert.equal(observer.observed.length,0);assert.equal(h.vars.get('--compact-dock-clearance'),'');
});
test('dock measurement uses the visible viewport bottom after keyboard panning',()=>{
 const h=harness({width:390,height:844,touch:5,fine:false,coarse:true});
 h.docks.push({position:'fixed',getBoundingClientRect:()=>({width:390,height:74,top:360,bottom:434})});
 Object.assign(h.environment.visualViewport,{height:310,offsetTop:124});h.refresh();
 assert.equal(h.vars.get('--compact-dock-clearance'),'74.000px','Visible offsets must not reserve the obscured layout viewport');
});
test('destroy removes legacy geometry and releases desktop overflow mode',()=>{
 const h=harness();h.refresh();h.api.destroy();assert(!h.classes.has('sengoku-desktop-fit'));assert.equal(h.app.dataset.desktopScale,undefined);assert.equal(h.api.getStatus().active,false);h.api.refresh();assert.equal(h.api.getStatus().active,false);
});
function block(text,selector){const escaped=selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),match=text.match(new RegExp(escaped+'\\{([^}]+)\\}'));assert(match,'Missing rule: '+selector);return match[1];}
test('desktop shell fixes the viewport while main content can scroll at readable size',()=>{
 const app=block(css,'.sengoku-desktop-fit #app.game-shell');assert(app.includes('height:var(--desktop-layout-height,100dvh)'));assert(app.includes('grid-template-rows:auto minmax(0,1fr) auto'));assert(app.includes('transform:none'));
 assert(block(css,'.sengoku-desktop-fit .workspace').includes('display:contents'));assert(block(css,'.sengoku-desktop-fit .topbar').includes('grid-column:1/-1'));const main=block(css,'.sengoku-desktop-fit #main');assert(main.includes('overflow-y:auto'));assert(main.includes('min-height:0'));assert(main.includes('container-type:inline-size'));
 assert(block(css,'.sengoku-desktop-fit .input,.sengoku-desktop-fit .select').includes('font-size:16px'));
});
test('dialogs have bounded middle panes and never scale long histories',()=>{
 for(const selector of ['.sengoku-desktop-fit .modal','.sengoku-desktop-fit .social-dialog']){const b=block(css,selector);assert(b.includes('transform:none'));assert(b.includes('max-height:calc(var(--visible-height'));assert(b.includes('overflow:hidden'));assert(b.includes('margin:auto'));}
 assert(block(css,'.sengoku-desktop-fit .modal-body').includes('overflow-y:auto'));assert(block(css,'.sengoku-desktop-fit .social-body').includes('overflow-y:auto'));assert(block(css,'.sengoku-desktop-fit .social-message-list').includes('overflow-y:auto'));assert(block(css,'.sengoku-desktop-fit .social-confirm-card .social-actions').includes('position:sticky'));
 assert(responsive.includes('.sengoku-desktop-fit .social-staff-layout{grid-template-columns:1fr}'),'Narrow dialogs must reflow instead of scaling a 940px form');
});
test('touch navigation, map controls, and footer reserve safe touch areas',()=>{
 assert(block(responsive,'html:not(.sengoku-desktop-fit) #app.game-shell').includes('flex-direction:column'));assert(block(responsive,'html:not(.sengoku-desktop-fit) #main').includes('overflow:visible'));const nav=block(responsive,'html:not(.sengoku-desktop-fit) .navigation .nav-item');assert(nav.includes('min-height:54px'));
 const map=block(responsive,'html:not(.sengoku-desktop-fit) .sg-map-control');assert(map.includes('height:44px!important'));assert(map.includes('width:44px!important'));assert(block(responsive,'html:not(.sengoku-desktop-fit) .sidebar-bottom').includes('env(safe-area-inset-bottom)'));assert(block(responsive,'html:not(.sengoku-desktop-fit) .game-footer').includes('92px + env(safe-area-inset-bottom)'));
});
test('map views fill the visible pane across toolbar wraps and ordinary result scrolling',()=>{
 const h=harness({width:1920,height:1440}),doc=h.environment.document;
 let panelTop=280;
 const mainVars=new Map();
 const main={dataset:{view:'map'},scrollTop:0,style:{getPropertyValue:name=>mainVars.get(name)||'',setProperty:(name,value)=>mainVars.set(name,value)},getBoundingClientRect:()=>({bottom:1390}),
   querySelector:()=>({getBoundingClientRect:()=>({top:panelTop-main.scrollTop})})};
 const byId=doc.getElementById;
 doc.getElementById=id=>id==='main'?main:byId(id);
 const computed=h.environment.getComputedStyle;
 h.environment.getComputedStyle=node=>node===main?{paddingBottom:'12px'}:computed(node);
 h.refresh();
 assert.equal(h.api.getStatus().mapHeight,1098);
 main.scrollTop=280;h.refresh();
 assert.equal(mainVars.get('--desktop-view-map-height'),'1098.000px');
 assert.equal(h.vars.get('--desktop-map-height'),'850.000px','the document default follows only the viewport');
 main.dataset.view='field';panelTop=352;h.refresh();
 assert.equal(h.api.getStatus().mapHeight,1026);assert.equal(mainVars.get('--desktop-view-map-height'),'1026.000px');
 panelTop=1250;h.refresh();
 assert.equal(h.api.getStatus().mapHeight,300);
 main.dataset.view='town';h.refresh();
 assert.equal(mainVars.get('--desktop-view-map-height'),'300.000px','other views leave the map-only value untouched');
 assert.equal(h.vars.get('--desktop-map-height'),'850.000px');
 const css=fs.readFileSync(path.join(__dirname,'..','desktop-fit.css'),'utf8');
 assert(css.includes('html.sengoku-desktop-fit #main :is(.world-layout-real,.sengoku-field){--map-height:var(--desktop-view-map-height,var(--desktop-map-height,480px))}'),'only the map and field roots read the measured height');
});
console.log(count+' responsive viewport checks passed.');
