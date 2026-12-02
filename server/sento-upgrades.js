// Sento construction has its own ledger. The personal estate and its already
// paid queues remain available for a later return from the imperial residence.
import './game-runtime.js';
import {retainsKagoshima} from './operator-access.js';

export function assertSentoUpgradeTransition(before,after,user,fail){
 const rules=globalThis.SENGOKU_DATA.sentoRules,ids=new Set(rules.facilityIds);
 const old=before?.state||before||{},next=after?.state||after||{},active=!!user.is_sento&&!user.is_admin;
 const sameCampaign=!!old.walking?.campaignId&&old.walking.campaignId===next.walking?.campaignId;
 const prior=sameCampaign?old.sentoDevelopment:null,development=next.sentoDevelopment;
 const reject=()=>fail(409,'SENTO_UPGRADE_LIMIT','仙洞御所で強化できるのは専用の12種類の施設です。最新版を開き、最新の保存を読み込んでください。');
 const changed=()=>fail(409,'SENTO_DEVELOPMENT_CHANGED','仙洞御所の普請が更新されています。最新の保存を読み込んでください。');
 if(!prior&&development&&!active)fail(403,'SENTO_ENTITLEMENT_REQUIRED','仙洞御所の普請は現在の上皇・法皇の専用です。');
 if(prior&&!development)changed();
 if(development){
  const paid=new Map((prior?.jobs||[]).map(job=>[job.id+':'+job.targetLevel,job]));
  const ceiling=new Map(Object.entries(prior?.buildings||{}));
  for(const job of paid.values())ceiling.set(job.id,Math.max(ceiling.get(job.id)||0,job.targetLevel));
  for(const [id,level] of Object.entries(development.buildings)){
   if(!ids.has(id)||!Number.isSafeInteger(level)||level<1||level>rules.limit)reject();
   if(level<(prior?.buildings[id]||1)||!active&&level>(ceiling.get(id)||1))changed();
  }
  const pending=new Set();
  for(const job of development.jobs){
   const key=job.id+':'+job.targetLevel;pending.add(key);
   if(job.kind!=='building'||!ids.has(job.id)||!Number.isSafeInteger(job.targetLevel)||job.targetLevel<2||job.targetLevel>rules.limit)reject();
   if(!active&&!paid.has(key))changed();
  }
  // A queue may disappear only after its paid level has completed. This also
  // prevents a stale cached save from silently discarding unfinished work.
  for(const [key,job] of paid)if(!pending.has(key)&&development.buildings[job.id]<job.targetLevel)changed();
 }
 if(!active||!before||!sameCampaign)return;
 // Older clients discard this castle's paid queue during role normalization.
 // While the title remains active, only completion may remove that work.
 const castleId=globalThis.SENGOKU_DATA.retiredBaseId,castleLevel=next.castles?.[castleId]?.level??1;
 const castleChanged=()=>fail(409,'SENTO_CASTLE_CHANGED','仙洞御所の城郭強化が更新されています。最新版を開き、最新の保存を読み込んでください。');
 if(castleLevel<(old.castles?.[castleId]?.level??1))castleChanged();
 for(const job of old.jobs||[])if(job.kind==='castle'&&job.id===castleId&&castleLevel<job.targetLevel&&!(next.jobs||[]).some(pending=>pending.kind==='castle'&&pending.id===castleId&&pending.targetLevel===job.targetLevel))castleChanged();
 const paid=new Map();
 if(sameCampaign)for(const job of old.jobs||[])if(job.kind==='building')paid.set(job.id+':'+job.targetLevel,job);
 // Both towns retain their own completed stages and paid work. A cached
 // client must not erase new Kagoshima work even when it has a current lease.
 const personalChanged=()=>fail(409,'PERSONAL_DEVELOPMENT_CHANGED','保持している城下町の普請が更新されています。最新版を開き、最新の保存を読み込んでください。');
 for(const [id,level] of Object.entries(old.buildings||{}))if((next.buildings?.[id]??0)<level)personalChanged();
 for(const [key,job] of paid)if((next.buildings?.[job.id]??0)<job.targetLevel&&!(next.jobs||[]).some(pending=>pending.kind==='building'&&pending.id+':'+pending.targetLevel===key))personalChanged();
 // This exception follows the authenticated current appointment and both
 // saved holdings, never a client role flag or its selected town screen.
 const deputyBase=globalThis.SENGOKU_DATA.deputyBaseId;
 if(retainsKagoshima(user)&&old.castles?.[deputyBase]?.owner===old.clan&&next.castles?.[deputyBase]?.owner===next.clan)return;
 const ceiling=new Map(Object.entries(old.buildings||{}));
 for(const job of paid.values())ceiling.set(job.id,Math.max(ceiling.get(job.id)||0,job.targetLevel));
 for(const [id,level] of Object.entries(next.buildings||{}))if(level>(ceiling.get(id)||0))reject();
 for(const job of next.jobs||[])if(job.kind==='building'&&!paid.has(job.id+':'+job.targetLevel))reject();
}
