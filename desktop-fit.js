/* The viewport is a layout boundary, never a scale factor for the interface.
 * Wide desktops retain their command deck and scroll only content panes. Narrow
 * windows and touch devices use document flow, including tablets with a mouse. */
(function(global){
'use strict';
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
// Compatibility helper for fitting illustrations. The UI itself never uses it.
function computeFit(naturalWidth,naturalHeight,availableWidth,availableHeight,maxScale=1){
  const width=Math.max(1,Number(naturalWidth)||1),height=Math.max(1,Number(naturalHeight)||1),aw=Math.max(1,Number(availableWidth)||1),ah=Math.max(1,Number(availableHeight)||1);
  const scale=Math.min(maxScale,aw/width,ah/height);
  return{scale,width:width*scale,height:height*scale,left:Math.max(0,(aw-width*scale)/2),top:Math.max(0,(ah-height*scale)/2)};
}
function planViewport(width,height,announcementHeight=0){
  const viewportWidth=Math.max(1,Number(width)||1),viewportHeight=Math.max(1,Number(height)||1),top=clamp(Number(announcementHeight)||0,0,Math.max(0,viewportHeight-1));
  const availableWidth=viewportWidth,availableHeight=Math.max(1,viewportHeight-top);
  return{viewportWidth,viewportHeight,top,availableWidth,availableHeight,layoutWidth:availableWidth,layoutHeight:availableHeight,mapHeight:clamp(availableHeight-370,300,850),townHeight:clamp(availableHeight-355,240,680)};
}
function desktopMode(finePointer,touchPoints=0,coarsePointer=false,viewportWidth=Infinity){return Number(viewportWidth)>1024&&Boolean(finePointer)&&!(Number(touchPoints)>0||coarsePointer);}
// Use the layout viewport and the device orientation, not the keyboard-sized
// visual viewport. An attached mouse must not turn a tablet into a desktop.
function tabletPortraitMode(width,height,touchPoints=0,coarsePointer=false,orientationType=''){
  const w=Number(width),h=Number(height);
  if(!Number.isFinite(w)||!Number.isFinite(h)||h<=0||w<600||w>1280||!(Number(touchPoints)>0||coarsePointer))return false;
  if(/^portrait(?:-|$)/.test(orientationType))return true;
  if(/^landscape(?:-|$)/.test(orientationType))return false;
  return h>w;
}
function tabletLandscapeMode(width,height,touchPoints=0,coarsePointer=false,orientationType='',screenShortSide=0){
  const w=Number(width),h=Number(height),shortSide=Number(screenShortSide);
  if(!Number.isFinite(w)||!Number.isFinite(h)||h<=0||w<960||w>1920||!(Number(touchPoints)>0||coarsePointer))return false;
  // Screen dimensions survive browser chrome and keyboard changes. Falling
  // back to the layout short side still excludes landscape phones without it.
  if((Number.isFinite(shortSide)&&shortSide>0?shortSide:Math.min(w,h))<600)return false;
  if(/^portrait(?:-|$)/.test(orientationType))return false;
  if(/^landscape(?:-|$)/.test(orientationType))return true;
  return w>h;
}
const root=global.document?.documentElement,doc=global.document;
let initialized=false,destroyed=false,pending=0,resizeObserver=null,mutationObserver=null,media=null,coarseMedia=null,status={active:false,mode:'flow',tabletPortrait:false,tabletLandscape:false,scale:1},listeners=[],navigationState='';
let mainInputSession=null;
const observedChrome=new Set();
// The resource ledger shares the viewport with the dock on small screens.
const ledgerKey='sengoku-ledger-display-v1';
let ledgerButton=null,balances=null,ledgerActions=null,groupLabel=null,ledgerPreference=null;
function readLedgerPreference(){
  try{const value=global.localStorage?.getItem(ledgerKey);return value==='expanded'||value==='collapsed'?value:null;}
  catch{return null;}
}
function mountLedger(){
  const header=doc.querySelector?.('#app .topbar');
  balances=header?.querySelector?.('.header-balances');ledgerActions=header?.querySelector?.('.header-actions');
  if(!balances||!ledgerActions)return;
  ledgerPreference=readLedgerPreference();groupLabel=ledgerActions.getAttribute('aria-label');
  ledgerButton=doc.createElement('button');ledgerButton.type='button';ledgerButton.className='ledger-disclosure';
  ledgerButton.innerHTML='資産<span>欄</span>';ledgerButton.hidden=true;
  ledgerButton.setAttribute('aria-controls','resources touch-header-status');
  ledgerActions.insertBefore(ledgerButton,ledgerActions.firstChild);
  listen(ledgerButton,'click',()=>{
    ledgerPreference=balances.hidden?'expanded':'collapsed';
    try{global.localStorage?.setItem(ledgerKey,ledgerPreference);}catch{/* Use the choice for this session. */}
    updateLedger(root.classList.contains('sengoku-desktop-fit'),global.innerHeight);refresh();
  });
  listen(global,'storage',event=>{
    if(event.key!==ledgerKey&&event.key!==null)return;
    ledgerPreference=readLedgerPreference();refresh();
  });
}
function updateLedger(desktop,height){
  if(!ledgerButton)return;
  const available=!desktop||height<=600;
  const expanded=!available||(ledgerPreference===null?height>480:ledgerPreference==='expanded');
  if(ledgerButton.hidden===available){
    if(!available&&doc.activeElement===ledgerButton)ledgerActions.querySelector('.icon-button')?.focus({preventScroll:true});
    ledgerButton.hidden=!available;
    if(available)ledgerActions.setAttribute('aria-label','資産・音声・設定');
    else if(groupLabel===null)ledgerActions.removeAttribute('aria-label');
    else ledgerActions.setAttribute('aria-label',groupLabel);
  }
  if(balances.hidden===expanded){
    if(!expanded&&balances.contains(doc.activeElement))ledgerButton.focus({preventScroll:true});
    balances.hidden=!expanded;
  }
  if(ledgerButton.getAttribute('aria-expanded')!==String(expanded)){
    ledgerButton.setAttribute('aria-expanded',String(expanded));
    ledgerButton.setAttribute('aria-label',expanded?'資産欄をたたむ':'資産欄を開く');
  }
}
const raf=callback=>global.requestAnimationFrame?global.requestAnimationFrame(callback):global.setTimeout(callback,16);
const caf=id=>global.cancelAnimationFrame?global.cancelAnimationFrame(id):global.clearTimeout(id);
function setVar(name,value){if(root.style.getPropertyValue(name)!==value)root.style.setProperty(name,value);}
function setStyle(node,name,value){if(node&&node.style[name]!==value)node.style[name]=value;}
function listen(node,event,handler,options){if(!node?.addEventListener)return;node.addEventListener(event,handler,options);listeners.push(()=>node.removeEventListener(event,handler,options));}
function watchViewportChrome(){
  if(!resizeObserver)return;
  const nodes=new Set(doc.querySelectorAll('#announcement-bar,.topbar,#app .sidebar-bottom,.social-launcher'));
  for(const node of observedChrome)if(!nodes.has(node)){resizeObserver.unobserve(node);observedChrome.delete(node);}
  for(const node of nodes)if(!observedChrome.has(node)){resizeObserver.observe(node);observedChrome.add(node);}
}
function clearLegacyGeometry(node){
  // Remove old whole-screen scaling during a live update or input-mode switch.
  for(const name of ['left','top','transform','minHeight'])setStyle(node,name,'');
  if(node?.dataset)delete node.dataset.desktopScale;
}
function updateMainInput(desktop,viewport,width,height){
  const focused=doc.activeElement;
  const editing=focused?.matches?.('#main textarea, #main input:not([type]), #main input:is([type=text],[type=search],[type=number],[type=email],[type=url],[type=tel],[type=password])');
  const action=focused?.matches?.('#main button, #main select, #main input:is([type=button],[type=submit],[type=reset])');
  // A button can take focus before the keyboard closes. Keep the same input
  // layout through its click, but never carry it into another view or dialog.
  if(desktop||(viewport?.scale??1)!==1||(!editing&&!(action&&mainInputSession?.compact))||mainInputSession?.input.isConnected===false)mainInputSession=null;
  if(mainInputSession&&mainInputSession.width!==width)mainInputSession=null;
  if(editing&&!desktop&&(viewport?.scale??1)===1){
    if(!mainInputSession)mainInputSession={input:focused,width,height:Math.max(global.innerHeight||height,height,status.viewportWidth===width?status.viewportHeight||0:0),lastHeight:height,compact:false};
    mainInputSession.input=focused;
  }
  let compact=false;
  if(mainInputSession){
    const keyboardOpen=(global.innerHeight||height)-height>=120||mainInputSession.height-height>=120;
    // Android may resize both viewports. Short landscape screens also need
    // room for typing; stop retaining a button once the visible area grows.
    compact=keyboardOpen||(height<=500&&(editing||height<=mainInputSession.lastHeight+1));
    mainInputSession.height=Math.max(mainInputSession.height,global.innerHeight||height,height);
    mainInputSession.lastHeight=height;mainInputSession.compact=compact;
    if(!compact&&!editing)mainInputSession=null;
  }
  root.classList.toggle('sengoku-compact-input',compact);
}
function revealNavigation(active){
  const navigation=doc.getElementById('navigation'),selected=navigation?.querySelector?.('.nav-item.active');
  if(!navigation||!selected){navigationState='';return;}
  // Reveal only when the destination or the menu size changes, so periodic
  // refreshes never undo a player's deliberate browsing of other entries.
  const key=(active?'rail:':'strip:')+(selected.dataset?.view||'')+':'+(active?navigation.clientHeight:navigation.clientWidth);
  if(key===navigationState)return;
  navigationState=key;
  // Move only the menu; scrollIntoView would also jump the page/header.
  const bounds=navigation.getBoundingClientRect(),item=selected.getBoundingClientRect();
  if(active){
    // The desktop rail scrolls vertically on short windows (e.g. 1366×768).
    if(!(navigation.scrollHeight>navigation.clientHeight))return;
    if(item.top<bounds.top+4)navigation.scrollTop+=item.top-bounds.top-4;
    else if(item.bottom>bounds.bottom-4)navigation.scrollTop+=item.bottom-bounds.bottom+4;
    return;
  }
  if(navigation.scrollWidth<=navigation.clientWidth)return;
  if(item.left<bounds.left+4)navigation.scrollLeft+=item.left-bounds.left-4;
  else if(item.right>bounds.right-4)navigation.scrollLeft+=item.right-bounds.right+4;
}
function update(){
  pending=0;if(destroyed||!root||!doc.body)return;
  watchViewportChrome();
  const viewport=global.visualViewport,viewportWidth=Math.min(global.innerWidth||Infinity,viewport?.width||Infinity),viewportHeight=Math.min(global.innerHeight||Infinity,viewport?.height||Infinity);
  if(!Number.isFinite(viewportWidth)||!Number.isFinite(viewportHeight)||viewportWidth<=0||viewportHeight<=0)return;
  const active=desktopMode(media?.matches,global.navigator?.maxTouchPoints,coarseMedia?.matches,viewportWidth);
  const orientationType=global.screen?.orientation?.type||(Number.isFinite(global.orientation)?(Math.abs(global.orientation)%180===0?'portrait-primary':'landscape-primary'):'');
  const tabletPortrait=tabletPortraitMode(global.innerWidth,global.innerHeight,global.navigator?.maxTouchPoints,coarseMedia?.matches,orientationType);
  const screenWidth=Number(global.screen?.width),screenHeight=Number(global.screen?.height);
  const screenShortSide=Number.isFinite(screenWidth)&&Number.isFinite(screenHeight)&&screenWidth>0&&screenHeight>0?Math.min(screenWidth,screenHeight):0;
  const tabletLandscape=tabletLandscapeMode(global.innerWidth,global.innerHeight,global.navigator?.maxTouchPoints,coarseMedia?.matches,orientationType,screenShortSide);
  root.classList.toggle('sengoku-desktop-fit',active);
  root.classList.toggle('sengoku-tablet-portrait',tabletPortrait);
  root.classList.toggle('sengoku-tablet-landscape',tabletLandscape);
  root.classList.toggle('sengoku-short-viewport',viewportHeight<=500);
  // A keyboard can reduce visualViewport.height while the device stays upright.
  updateLedger(active,global.innerHeight);
  updateMainInput(active,viewport,viewportWidth,viewportHeight);

  const offsetX=viewport?.offsetLeft||0,offsetY=viewport?.offsetTop||0,atTitle=doc.body.classList.contains('at-title');
  const announcement=doc.getElementById('announcement-bar'),announcementHeight=!atTitle&&announcement&&!announcement.hidden?announcement.offsetHeight:0;
  const plan=planViewport(viewportWidth,viewportHeight,announcementHeight);
  for(const [name,value]of Object.entries({'viewport-width':plan.viewportWidth,'viewport-height':plan.viewportHeight,'layout-width':plan.layoutWidth,'layout-height':plan.layoutHeight,'town-height':plan.townHeight,'offset-left':offsetX,'offset-top':offsetY+plan.top}))setVar('--desktop-'+name,value.toFixed(3)+'px');
  setVar('--visible-height',plan.viewportHeight.toFixed(3)+'px');
  const main=active&&!atTitle?doc.getElementById('main'):null;
  // The viewport default stays on <html> and only changes on resize. The
  // measured map/field height is kept on #main, where desktop-fit.css applies
  // it to those view roots alone: entering or leaving the map then restyles
  // neither the menu, the header nor open dialogs.
  setVar('--desktop-map-height',plan.mapHeight.toFixed(3)+'px');
  if(main?.dataset.view==='map'||main?.dataset.view==='field'){
    const panel=main.querySelector('.geographic-map-panel');
    if(panel){
      // Measure from the start of the document in this pane, even when the
      // player has scrolled down to castle results or another lord's details.
      const available=main.getBoundingClientRect().bottom-panel.getBoundingClientRect().top-main.scrollTop;
      plan.mapHeight=Math.max(300,available-(parseFloat(global.getComputedStyle(main).paddingBottom)||0));
      const value=plan.mapHeight.toFixed(3)+'px';
      if(main.style&&main.style.getPropertyValue('--desktop-view-map-height')!==value)main.style.setProperty('--desktop-view-map-height',value);
    }
  }
  for(const node of doc.querySelectorAll('#app,.launch-card,dialog:not(.game-loading)'))clearLegacyGeometry(node);
  // Sticky touch headers remain in document flow. Only their measured height
  // is needed to keep focus/anchor scrolling below the visible information.
  const touchHeader=!active&&!atTitle?doc.querySelector?.('#app .topbar'):null;
  const isSticky=node=>Boolean(node)&&(!global.getComputedStyle||global.getComputedStyle(node).position==='sticky');
  const touchHeaderHeight=isSticky(touchHeader)?Math.max(0,Number(touchHeader.getBoundingClientRect?.().height)||0):0;
  setVar('--touch-header-height',touchHeaderHeight.toFixed(3)+'px');
  setVar('--touch-announcement-height',(!active&&!atTitle&&isSticky(announcement)?announcementHeight:0).toFixed(3)+'px');
  // Reserve the actual fixed dock, including wrapped labels and safe-area
  // padding. The launcher can be taller than its neighboring quick actions.
  let dockClearance=0;
  if(!active&&!atTitle)for(const node of doc.querySelectorAll('#app .sidebar-bottom,.social-launcher')){
    const style=global.getComputedStyle(node);
    if(node.hidden||style.position!=='fixed'||style.display==='none'||style.visibility==='hidden')continue;
    const box=node.getBoundingClientRect(),bottom=offsetY+plan.viewportHeight;
    if(box.width>0&&box.height>0&&box.top<bottom&&box.bottom>offsetY)dockClearance=Math.max(dockClearance,bottom-box.top);
  }
  setVar('--compact-dock-clearance',dockClearance>0?dockClearance.toFixed(3)+'px':'');
  const app=doc.getElementById('app');if(active&&app)app.dataset.desktopScale='1.000';
  for(const dialog of doc.querySelectorAll('dialog[open]:not(.game-loading)'))if(active)dialog.dataset.desktopScale='1.000';
  revealNavigation(active);
  status={active,mode:active?'desktop':'flow',tabletPortrait,tabletLandscape,...plan,scale:1,naturalWidth:plan.layoutWidth,naturalHeight:plan.layoutHeight,visibleWidth:plan.availableWidth,visibleHeight:plan.availableHeight,atTitle};
}
function refresh(){if(!root||destroyed)return;if(!initialized)start();if(!pending)pending=raf(update);}
function start(){
  if(initialized||destroyed||!doc.body)return;initialized=true;
  media=global.matchMedia?.('(hover: hover) and (pointer: fine)');coarseMedia=global.matchMedia?.('(any-pointer: coarse)');
  mountLedger();
  listen(media,'change',refresh);listen(coarseMedia,'change',refresh);listen(global,'resize',refresh);listen(global,'orientationchange',refresh);listen(global.visualViewport,'resize',refresh);listen(global.visualViewport,'scroll',refresh);listen(doc,'focusin',refresh);listen(doc,'focusout',refresh);listen(doc,'visibilitychange',refresh);listen(doc,'fullscreenchange',refresh);
  listen(global.screen?.orientation,'change',refresh);
  if(global.ResizeObserver){resizeObserver=new global.ResizeObserver(refresh);watchViewportChrome();}
  if(global.MutationObserver){mutationObserver=new global.MutationObserver(records=>{
    if(records.some(record=>{
      // Resource, health and hint text updates do not change the viewport.
      // Real header size changes are handled by the ResizeObserver above.
      if(record.type==='childList'&&![...record.addedNodes,...record.removedNodes].some(child=>child.nodeType===1&&!child.matches?.('.ui-motion-layer,.ui-motion-clip,.ui-motion-wave')))return false;
      const node=record.target.nodeType===1?record.target:record.target.parentElement;
      if(node?.isConnected===false)return false;
      // Live panels re-assign unchanged hidden/class/open values every second.
      // A record whose old value equals the current one cannot move layout.
      if(record.type==='attributes'&&record.oldValue!==undefined&&typeof node?.getAttribute==='function'&&record.oldValue===node.getAttribute(record.attributeName))return false;
      if(node?.closest?.('.ui-motion-layer'))return false;
      // Loading/error artwork only changes an absolute overlay/background.
      // Hundreds of decoded portraits must not each remeasure the viewport.
      if(record.type==='attributes'&&record.attributeName==='class'&&typeof record.oldValue==='string'){
        const layoutClasses=value=>String(value||'').split(/\s+/).filter(name=>name&&name!=='art-ready'&&name!=='art-error').sort().join(' ');
        if(layoutClasses(record.oldValue)===layoutClasses(node.getAttribute?.('class')))return false;
      }
      // Hidden conversations retain their content for a quick reopen. Their
      // background changes have no effect on the visible game shell.
      const closingDialog=record.type==='attributes'&&record.attributeName==='open'&&node?.matches?.('dialog');
      if(!closingDialog&&node?.closest?.('dialog:not([open])'))return false;
      return !node?.closest?.('.sg-map,#calendar,#resources,#touch-header-status,[data-job-clock],[data-job-progress],#month-countdown,#month-progress');
    }))refresh();
  });mutationObserver.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeOldValue:true,attributeFilter:['class','hidden','open','data-view']});}
  doc.fonts?.ready?.then(refresh).catch(()=>{});refresh();
}
function destroy(){
  destroyed=true;if(pending)caf(pending);pending=0;for(const remove of listeners)remove();listeners=[];resizeObserver?.disconnect();mutationObserver?.disconnect();root?.classList.remove('sengoku-desktop-fit');root?.classList.remove('sengoku-tablet-portrait');root?.classList.remove('sengoku-tablet-landscape');root?.classList.remove('sengoku-compact-input');root?.classList.remove('sengoku-short-viewport');
  mainInputSession=null;
  observedChrome.clear();
  if(ledgerButton){balances.hidden=false;ledgerButton.remove();if(groupLabel===null)ledgerActions.removeAttribute('aria-label');else ledgerActions.setAttribute('aria-label',groupLabel);ledgerButton=null;}
  for(const node of doc?.querySelectorAll?.('#app,.launch-card,dialog[data-desktop-scale]')||[])clearLegacyGeometry(node);
  if(root)setVar('--touch-header-height','0px');
  if(root)setVar('--touch-announcement-height','0px');
  if(root)setVar('--compact-dock-clearance','');
  status={active:false,mode:'flow',tabletPortrait:false,tabletLandscape:false,scale:1};
}
const api={refresh,getStatus:()=>({...status}),destroy,computeFit,planViewport,desktopMode,tabletPortraitMode,tabletLandscapeMode};
global.SengokuDesktopFit=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(doc){if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',start,{once:true});else start();}
})(typeof window!=='undefined'?window:globalThis);
