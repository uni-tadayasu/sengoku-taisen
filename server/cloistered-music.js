// The dedicated 法皇 BGM is retired. Keep an explicit inactive response for
// older clients so an already playing programme stops at their next poll.
// Reading it never consults or changes retirement, presence or gameplay data.
export async function readCloisteredMusic(){
 return{active:false,trackId:'cloistered-emperor',title:'法皇院政',holder:null,startedAt:null,expiresAt:null};
}
