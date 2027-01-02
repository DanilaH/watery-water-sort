import {it,expect} from 'vitest';
import {bounds,layout,planPour,pourPose} from '../src/game/geometry';

it('grows sparse glassware without moving centres or clipping the tilted glass',()=>{
 for (const [width,height] of [[296,208],[336,448],[366,572],[456,161],[512,720]]){
  for(const count of [4,5]){
   const poses=layout(width,height,count);
   const rowCount=width===366&&count===5?2:1;
   const columns=Math.ceil(count/rowCount);
   expect(new Set(poses.map(p=>p.y)).size).toBe(rowCount);
   if(width===336&&count===4){
    expect(poses[0].w).toBeGreaterThan(52);
    expect(poses[0].h).toBeGreaterThan(240);
   }
   for(const [i,origin] of poses.entries()){
    const inRow=i>=columns?count-columns:columns;
    const pitch=(width-16)/columns;
    expect(origin.x).toBeCloseTo(width/2+(i%columns-(inRow-1)/2)*pitch);
    expect(origin.hitW).toBeGreaterThanOrEqual(48);
    expect(origin.hitW).toBeLessThan(pitch);
    for(const dest of poses){
     if(origin===dest)continue;
     const plan=planPour(origin,dest,width,height,4,2);
     for(let frame=0;frame<=32;frame++){
      const pose=pourPose(origin,dest,frame/32,width,height,-17,plan);
      const {left,top,right,bottom}=bounds(pose,pose.angle);
      const edge=Math.min(left,top,width-right,height-bottom);
      if(edge<4.99)throw Error(JSON.stringify({width,height,count,i,frame,edge}));
     }
    }
   }
  }
 }
});
