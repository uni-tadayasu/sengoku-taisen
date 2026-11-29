'use strict';
// Deterministic flow geometry for mounted-dialog tests. Heights come from the
// displayed rows; layout corrections still run through the production DOM code.
function bindScrollGeometry(doc, scroller, list, selector, {before=()=>0,height=()=>100}={}) {
  doc.defaultView={...doc.defaultView,innerHeight:500,innerWidth:400};
  scroller.clientHeight=200;scroller.clientWidth=400;
  const empty=()=>({top:-1000,left:0,bottom:-1000,right:400,width:400,height:0});
  scroller.getBoundingClientRect=()=>({top:20,left:0,bottom:220,right:400,width:400,height:200});
  for(const node of scroller.querySelectorAll('*'))node.getBoundingClientRect=empty;
  for(const row of list.querySelectorAll(selector)) {
    const rectangle=(offset,size)=>{
      const rows=list.querySelectorAll(selector),index=rows.indexOf(row);
      const top=20+before()+rows.slice(0,index).reduce((sum,node)=>sum+height(node),0)-scroller.scrollTop+offset;
      return{top,left:0,bottom:top+size,right:400,width:400,height:size};
    };
    row.getBoundingClientRect=()=>rectangle(0,height(row));
    for(const node of row.querySelectorAll('*'))node.getBoundingClientRect=()=>rectangle(20,20);
  }
}
module.exports={bindScrollGeometry};
