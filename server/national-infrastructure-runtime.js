/* Public, server-issued regional works projections. Never serialize these
 * privileges into an individual save or read them from imported save fields. */
(function(root){
  'use strict';
  const games=new WeakMap(),states=new WeakMap(),boundStates=new WeakMap();
  const model=()=>root.SengokuInfrastructure;
  const copy=value=>JSON.parse(JSON.stringify(value));
  const elapsed=game=>Math.round((game.state?.turn||0)*60000+(game.state?.realtime?.elapsed||0)*1000);
  const empty=()=>model()?.emptyEffects()||{};
  function bind(game){
    if(!game?.state)return;
    const previous=boundStates.get(game);
    if(previous&&previous!==game.state&&states.get(previous)===game)states.delete(previous);
    states.set(game.state,game);boundStates.set(game,game.state);
  }
  function invalid(message='全国の設備情報を確認できませんでした。同期を更新してください。'){return{ok:false,message};}
  function set(game,raw){
    bind(game);
    if(raw==null){games.delete(game);return{ok:true};}
    const m=model(),integer=value=>Number.isSafeInteger(value)&&value>=0;
    if(!m||raw.version!==1||!integer(raw.revision)||!integer(raw.serverNow)||!integer(raw.elapsedMs)||![1,2,4].includes(raw.speed)||!Array.isArray(raw.projects)||raw.projects.length>m.MAX_PROJECTS)
      return invalid();
    const prior=games.get(game);
    if(prior&&(raw.revision<prior.value.revision||raw.revision===prior.value.revision&&raw.serverNow<prior.value.serverNow))return{ok:true,ignored:true};
    const running=raw.running??true,coverage=raw.clockCoverageFrom??0,clockEvents=[];
    if(typeof running!=='boolean'||!integer(coverage)||coverage>raw.serverNow||raw.clockEvents!==undefined&&(!Array.isArray(raw.clockEvents)||raw.clockEvents.length>1024))return invalid();
    for(const event of raw.clockEvents||[]){
      const last=clockEvents[clockEvents.length-1];
      if(!event||!integer(event.realMs)||!integer(event.elapsedMs)||event.realMs>raw.serverNow||typeof event.running!=='boolean'||![1,2,4].includes(event.speed)||last&&(event.realMs<=last.realMs||event.elapsedMs<last.elapsedMs))return invalid('共通時計と設備の有効期間を確認できませんでした。');
      clockEvents.push({realMs:event.realMs,elapsedMs:event.elapsedMs,running:event.running,speed:event.speed});
    }
    const projects=[],seen=new Set(),regions=new Map(),boundaries=new Set([coverage]);
    for(const source of raw.projects){
      const p=m.normalizeProject(source);if(!p)return{ok:false,message:'全国の設備記録を確認できませんでした。'};
      const key=p.region+':'+p.facilityId;if(seen.has(key))return{ok:false,message:'全国の設備記録が重複しています。'};
      seen.add(key);projects.push(p);
      const group=regions.get(p.region)||[];group.push(p);regions.set(p.region,group);
      for(const interval of m.projectIntervals(p)){boundaries.add(interval.from);boundaries.add(interval.until);}
    }
    const value={version:1,revision:raw.revision,serverNow:raw.serverNow,elapsedMs:raw.elapsedMs,speed:raw.speed,running,clockEvents,clockCoverageFrom:coverage,projects};
    const record={value,regions,boundaries:[...boundaries].sort((a,b)=>a-b),cache:new Map()};
    // Real-time construction/maintenance boundaries must be converted using
    // the speed and pause segment in force then, rather than today's speed.
    const elapsedBoundaries=new Set(clockEvents.map(event=>event.elapsedMs));
    for(const boundary of record.boundaries){const at=atElapsed(record,boundary);if(Number.isSafeInteger(at)&&at>=0)elapsedBoundaries.add(at);}
    record.elapsedBoundaries=[...elapsedBoundaries].sort((a,b)=>a-b);
    games.set(game,record);
    return{ok:true};
  }
  function get(game){return games.has(game)?copy(games.get(game).value):null;}
  function lastBefore(list,key,value){let low=0,high=list.length;while(low<high){const middle=(low+high)>>>1;if(list[middle][key]<=value)low=middle+1;else high=middle;}return list[low-1]||null;}
  function atWall(record,at){
    const v=record.value;if(!Number.isFinite(at)||at<0)return null;
    // Multiple real instants share the same elapsed value while paused. A
    // current action uses the authoritative current real instant, not the
    // beginning of the pause. Historical running work uses its recorded segment.
    if(at>=v.elapsedMs)return v.serverNow+(v.running?(at-v.elapsedMs)/v.speed:0);
    if(v.clockEvents.length){const event=lastBefore(v.clockEvents,'elapsedMs',at);return event&&event.running?event.realMs+(at-event.elapsedMs)/event.speed:null;}
    return Math.max(0,v.serverNow+(at-v.elapsedMs)/v.speed);
  }
  function atElapsed(record,wall){
    const v=record.value;if(!Number.isFinite(wall)||wall<v.clockCoverageFrom)return null;
    if(wall>=v.serverNow)return Math.round(v.elapsedMs+(v.running?(wall-v.serverNow)*v.speed:0));
    if(v.clockEvents.length){const event=lastBefore(v.clockEvents,'realMs',wall);return event?Math.round(event.elapsedMs+(event.running?(wall-event.realMs)*event.speed:0)):null;}
    return Math.max(0,Math.round(v.elapsedMs+(wall-v.serverNow)*v.speed));
  }
  function regionFor(game,castleId){
    const id=castleId||game.domesticBaseId?.()||game.state?.home;
    return (root.SENGOKU_DATA?.castles||[]).find(c=>c.id===id)?.region||'';
  }
  function effects(game,castleId,at=elapsed(game)){
    const record=games.get(game),m=model();if(!record||!m||!record.value.projects.length)return empty();
    const region=regionFor(game,castleId),wall=atWall(record,at),cached=record.cache.get(region);
    if(wall===null||wall<record.value.clockCoverageFrom)return empty();
    if(cached&&wall>=cached.from&&wall<cached.until)return cached.effects;
    let from=0,until=Infinity;
    for(const boundary of record.boundaries){if(boundary<=wall)from=boundary;else{until=boundary;break;}}
    const value=m.regionalEffects(record.regions.get(region)||[],region,Math.floor(wall));
    record.cache.set(region,{from,until,effects:Object.freeze(value)});return value;
  }
  function forState(state,castleId,atElapsed){const game=states.get(state);return game?effects(game,castleId,atElapsed):empty();}
  function patrolExperience(state,castleId,startedElapsedMs,count,intervalMs,xpPerInterval){
    // A completed patrol unit earns the support present when that unit began.
    // Reopening the room, a late renewal, or expiry cannot reprice earlier units.
    const base=count*xpPerInterval,game=states.get(state);
    if(!game||!games.has(game)||!Number.isSafeInteger(count)||count<0||count>40||!Number.isSafeInteger(intervalMs)||intervalMs<=0||!Number.isSafeInteger(startedElapsedMs)||startedElapsedMs<0)return base;
    let bonus=0;
    for(let i=0;i<count;i++)bonus+=xpPerInterval*(effects(game,castleId,startedElapsedMs+i*intervalMs).heroExperience||0);
    return Math.floor(base+bonus+1e-9);
  }
  function boundaryAfter(game,at){
    const record=games.get(game);if(!record)return Infinity;
    const next=record.elapsedBoundaries.find(value=>value>at+.00001);
    return next===undefined?Infinity:next;
  }
  function travel(game,route){
    if(!route)return route;
    const reduction=effects(game,route.sourceCastleId).marchReduction||0;
    if(!reduction)return route;
    return root.SengokuTravel?.plan({...route,infrastructureReduction:reduction})||route;
  }
  const api={bind,set,get,effects,forState,patrolExperience,boundaryAfter,travel,regionFor};
  root.SengokuInfrastructureRuntime=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
