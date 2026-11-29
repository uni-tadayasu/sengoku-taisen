// SQLite counts the expanded depth of nested views as well as the WHERE
// expression. A long left-associated AND chain can exceed D1's depth limit
// when two players' court/estate guards are combined. Balance the tree while
// preserving every predicate, its binding order and SQL NULL semantics.
export function allSql(conditions){
 if(!conditions.length)return '1=1';
 const join=(start,end)=>{
  if(end-start===1)return '('+conditions[start]+')';
  const middle=start+Math.floor((end-start)/2);
  return '('+join(start,middle)+' AND '+join(middle,end)+')';
 };
 return join(0,conditions.length);
}
