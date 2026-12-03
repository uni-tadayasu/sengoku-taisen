// Memoize only the small public rank/commander/home projection. Callers still
// read every database row and perform every access check for every request.
// Exact source values and time-boundary inputs, never a revision alone or a
// TTL, decide reuse. No parsed gameplay state or authorization is retained.
const databases=new WeakMap();
const copyProjection=value=>({evaluation:value.evaluation?{...value.evaluation}:null,commander:value.commander?{...value.commander}:null,home:value.home?{...value.home}:null});
const same=(left,right)=>left.length===right.length&&left.every((value,index)=>Object.is(value,right[index]));

export function createPublicEvaluationCache({maxEntries=128,maxBytes=8*1024*1024}={}){
 const entries=new Map();let bytes=0;
 return{
  get size(){return entries.size;},get bytes(){return bytes;},
  read(row,boundaries,compute){
   // Include field names as well as values: newly added projection inputs are
   // invalidators automatically, including unchanged-revision save repairs.
   const signature=[...Object.entries(row).flat(),...boundaries],prior=entries.get(row.id);
   if(prior&&same(prior.signature,signature)){
    entries.delete(row.id);entries.set(row.id,prior);
    return copyProjection(prior.value);
   }
   const value=compute(),size=signature.reduce((sum,item)=>sum+16+(typeof item==='string'?item.length*2:8),0)+1024;
   if(prior){entries.delete(row.id);bytes-=prior.size;}
   if(size<=maxBytes&&maxEntries>0){
    while(entries.size&&(entries.size>=maxEntries||bytes+size>maxBytes)){
     const first=entries.keys().next().value;bytes-=entries.get(first).size;entries.delete(first);
    }
    entries.set(row.id,{signature,value:copyProjection(value),size});bytes+=size;
   }
   return copyProjection(value);
  }
 };
}

export function readPublicEvaluation(db,row,boundaries,compute){
 let cache=databases.get(db);
 if(!cache){cache=createPublicEvaluationCache();databases.set(db,cache);}
 return cache.read(row,boundaries,compute);
}
