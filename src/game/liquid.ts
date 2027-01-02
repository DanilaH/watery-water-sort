/** A continuous damped surface mode. New impulses change velocity, never phase/position. */
export type LiquidMotion={x:number;v:number};
function dampedMotion(s:LiquidMotion,dt:number,equilibrium:number,decay:number,omega:number){
 const damped=Math.sqrt(omega*omega-decay*decay);
 const x=s.x-equilibrium,b=(s.v+decay*x)/damped,e=Math.exp(-decay*dt),c=Math.cos(damped*dt),sin=Math.sin(damped*dt);
 s.x=equilibrium+e*(x*c+b*sin);
 s.v=e*((-decay*x+b*damped)*c+(-decay*b-x*damped)*sin);
}
export function stepLiquid(s:LiquidMotion,dt:number,force=0){
 dampedMotion(s,dt,force/(23*23),5.2,23);
}
/** One short rise and a ~1 px return, independent of the screen refresh rate. */
export function stepLift(s:LiquidMotion,dt:number,aim:number,reduced:boolean){
 if(reduced){s.x=aim;s.v=0;return;}
 dampedMotion(s,dt,aim,23,34);
 if(Math.abs(s.x-aim)<.04&&Math.abs(s.v)<.2){s.x=aim;s.v=0;}
}
export const REJECT_MS=210;
export function rejectOffset(age:number,width:number,reduced:boolean){
 if(reduced||age<=0||age>=REJECT_MS)return 0;
 const t=age/REJECT_MS;
 return Math.min(width*.12,4.5)*Math.sin(3*Math.PI*t)*(1-smooth(t));
}
export const smooth=(t:number)=>{const u=Math.max(0,Math.min(1,t));return u*u*u*(u*(u*6-15)+10);};
/** Width follows flow rate and reaches zero with a flat tangent at both ends. */
export function streamEnvelope(elapsed:number,flow:number){const u=Math.max(0,Math.min(1,elapsed/flow));return smooth(u/.16)*smooth((1-u)/.22);}

export const FILL_BEATS=[0,260,570] as const;
/** Cork ascent, return and seat share the same clock as the three tactile beats. */
export function completionCork(age:number){
 const after=age-FILL_BEATS[2];
 const drop=age<FILL_BEATS[1]?-28*smooth(age/FILL_BEATS[1]):after<0?-28*(1-smooth((age-FILL_BEATS[1])/(FILL_BEATS[2]-FILL_BEATS[1]))):-4*Math.sin(Math.PI*Math.min(1,after/180))**2;
 const compression=.075*smooth((after+36)/36)*(1-smooth(after/65));
 return {drop,compression,opacity:smooth((age-120)/90)};
}
