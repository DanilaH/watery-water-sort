import {expect,test} from 'vitest';
import {completionCork,FILL_BEATS,stepLift,rejectOffset,REJECT_MS} from '../src/game/liquid';
import {waveShape} from '../src/game/liquidSurface';

test('the lift follows the same spring at 30, 60 and 120 Hz and stops after a reversal',()=>{
 const states=[30,60,120].map(fps=>{
  const s={x:0,v:0};
  for(let i=0;i<fps/10;i++)stepLift(s,1/fps,-17,false);
  const peak=s.x;
  for(let i=0;i<fps;i++)stepLift(s,1/fps,0,false);
  expect(s).toEqual({x:0,v:0});
  return peak;
 });
 for(const x of states){
  expect(x).toBeCloseTo(states[0],8);
  expect(x).toBeLessThan(-17);
  expect(x).toBeGreaterThan(-18.1);
 }
});

test('the cork compresses at the existing contact and rebounds once within the existing window',()=>{
 const seat=FILL_BEATS[2];
 expect(completionCork(seat)).toMatchObject({compression:.075,opacity:1});
 expect(completionCork(seat+90).drop).toBeCloseTo(-4);
 expect(completionCork(seat+90).compression).toBe(0);
 expect(completionCork(seat+180).drop).toBeCloseTo(0,8);
});

test('lateral tilt rises at one wall and falls at the other, without extra ripples',()=>{
 for(let i=0;i<50;i++){
  const u=i/50;
  expect(waveShape(u)).toBeLessThan(waveShape(u+.02));
  expect(waveShape(u)).toBeCloseTo(-waveShape(1-u));
 }
});

test('error motion is bounded by vessel width and decorative motion can be disabled',()=>{
 for(const width of [18,32,68]){
  expect(rejectOffset(35,width,false)).toBeGreaterThan(0);
  expect(rejectOffset(100,width,false)).toBeLessThan(0);
  for(let t=0;t<=REJECT_MS;t++){
   expect(Math.abs(rejectOffset(t,width,false))).toBeLessThanOrEqual(width*.12);
   expect(rejectOffset(t,width,true)).toBe(0);
  }
  expect(rejectOffset(REJECT_MS,width,false)).toBe(0);
 }
 const selected={x:-4,v:-20};
 stepLift(selected,1/60,-17,true);
 expect(selected).toEqual({x:-17,v:0});
});
