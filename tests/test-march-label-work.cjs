'use strict';
const assert=require('node:assert/strict');
const {createLabelLayout,placeLabel}=require('../field-marches.js');
let checks=0;
function test(name,fn){fn();checks++;console.log('PASS '+name);}
const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.width,b.x+b.width+4)-Math.max(a.x,b.x-4))*Math.max(0,Math.min(a.y+a.height,b.y+b.height+4)-Math.max(a.y,b.y-4));
const near=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} differs from ${b}`);

test('a moving label retains smooth positioning with over 90% fewer candidate scores',()=>{
 let legacy=0,current=0;
 const beforeScore=()=>{legacy++;return 0;},afterScore=()=>{current++;return 0;},layout=createLabelLayout();
 for(let frame=0;frame<300;frame++){
  const point={x:400+frame/30,y:300+frame/90},options={width:1200,height:800};
  const expected=placeLabel(point,{...options,scoreObstacles:beforeScore}),actual=layout(point,{...options,scoreObstacles:afterScore});
  near(actual.x,expected.x);near(actual.y,expected.y);assert.equal(actual.width,expected.width);assert.equal(actual.height,expected.height);
 }
 assert(current<legacy*.1,`${current} current scores versus ${legacy} previous scores`);
});

test('current obstacles and preceding armies invalidate a formerly clear position',()=>{
 const layout=createLabelLayout(),point={x:400,y:300},obstacles=[];
 // Even a caller that mutates its score input cannot retain a newly blocked box.
 const score=box=>obstacles.reduce((sum,other)=>sum+overlap(box,other),0),options={width:1000,height:700,scoreObstacles:score};
 const first=layout(point,options);obstacles.push({...first});
 const second=layout({x:400.1,y:300.1},options);assert.equal(score(second),0);assert.notDeepEqual(second,first);
 const third=layout({x:400.2,y:300.2},{...options,occupied:[second]});
 assert.equal(score(third),0);assert.equal(overlap(third,second),0);
});

test('resize and changed obstacle geometry immediately use the current placement',()=>{
 const layout=createLabelLayout(),point={x:280,y:220},score=()=>0;
 layout(point,{width:1000,height:700,scoreObstacles:score});
 for(const [width,height,labelWidth]of [[360,420,144],[240,220,144],[1000,700,156]]){
  const next={width,height,labelWidth,scoreObstacles:()=>0},actual=layout(point,next);
  assert.deepEqual(actual,placeLabel(point,next));assert(actual.x>=8&&actual.x+actual.width<=width-8);assert(actual.y>=8&&actual.y+actual.height<=height-8);
 }
});

test('large time jumps re-evaluate and crowded maps retain the bounded fallback',()=>{
 const layout=createLabelLayout(),score=box=>overlap(box,{x:0,y:0,width:400,height:400}),options={width:400,height:400,scoreObstacles:score};
 for(const point of [{x:200,y:200},{x:201,y:201},{x:350,y:350},{x:20,y:20}])assert.deepEqual(layout(point,options),placeLabel(point,options));
});

test('an unavoidable obstacle uses subpixel continuity and rechecks after one pixel',()=>{
 const layout=createLabelLayout();let scores=0;
 const score=box=>{scores++;return overlap(box,{x:0,y:0,width:1000,height:700});},options={width:1000,height:700,scoreObstacles:score};
 const first=layout({x:400,y:300},options);scores=0;
 const fractional=layout({x:400.2,y:300.1},options);
 near(fractional.x-first.x,.2);near(fractional.y-first.y,.1);assert(scores<4,'Unavoidable crowding is not rescored at subpixel steps');
 scores=0;const moved=layout({x:402,y:301},options);assert(scores>10,'A moved fallback must reconsider the available placements');
 assert.deepEqual(moved,placeLabel({x:402,y:301},options));
});

test('three moving labels stay disjoint at map edges throughout their cached frames',()=>{
 const layouts=Array.from({length:3},createLabelLayout),score=()=>0;
 for(let frame=0;frame<300;frame++){
  const point={x:300+frame/90,y:340+frame/150},boxes=[];
  for(const layout of layouts){
   const box=layout(point,{width:600,height:400,scoreObstacles:score,occupied:boxes});
   assert(box.x>=8&&box.x+box.width<=592);assert(box.y>=8&&box.y+box.height<=392);
   for(const other of boxes)assert.equal(overlap(box,other),0,'cached movement cannot overlap another army label');
   boxes.push(box);
  }
 }
});

console.log(`${checks} march label work and layout-continuity checks passed.`);
