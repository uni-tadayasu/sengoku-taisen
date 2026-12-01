// Military rank is an additional office. It never changes court rank,
// household or combat multiplier, and only the server stores appointments.
export const MILITARY_RANKS=Object.freeze([
 Object.freeze({id:'konoe_shoso',name:'近衛将曹',level:1}),
 Object.freeze({id:'konoe_shogen',name:'近衛将監',level:2}),
 Object.freeze({id:'konoe_shosho',name:'近衛少将',level:3}),
 Object.freeze({id:'konoe_chujo',name:'近衛中将',level:4}),
 Object.freeze({id:'konoe_taisho',name:'近衛大将',level:5})
]);
export const DEFAULT_MILITARY_RANK='konoe_shoso';
export const militaryRank=value=>MILITARY_RANKS.find(rank=>rank.id===value)||null;
export function militaryRankFields(active,rankId){
 const rank=active?(militaryRank(rankId)||MILITARY_RANKS[0]):null;
 return{militaryRank:rank?.id??null,militaryRankName:rank?.name??null,militaryRankLevel:rank?.level??0};
}
