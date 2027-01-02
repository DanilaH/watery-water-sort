/** Presentation only. The wallet is committed before any coin is created. */
export class CoinReward{
 private effects:Animation[]=[];
 private timers:ReturnType<typeof setTimeout>[]=[];
 private nodes:HTMLElement[]=[];
 private version=0;

 constructor(private source:HTMLElement,private target:HTMLElement,private arrive:()=>void){}
 cancel(){
  this.version++;
  for(const t of this.timers)clearTimeout(t);
  for(const a of this.effects)a.cancel();
  for(const n of this.nodes)n.remove();
  this.timers=[];this.effects=[];this.nodes=[];
  this.source.hidden=true;
 }
 run(delta:number,reduced:boolean){
  this.cancel();
  if(delta<=0)return;
  const version=this.version;
  this.source.textContent=`+${delta}`;
  this.source.hidden=false;
  const active=()=>version===this.version&&!document.hidden;
  this.timers.push(setTimeout(()=>{if(version===this.version)this.source.hidden=true;},1700));

  const count=Math.min(3,Math.ceil(delta/12));
  const start=240,stagger=95,duration=500;
  const target=this.target.querySelector('.coin-icon')??this.target;
  const a=this.source.getBoundingClientRect(),b=target.getBoundingClientRect();
  if(reduced||!b.width||!b.height||getComputedStyle(target).visibility!=='visible'){
   // Keep the same single audio cue after the victory sound, without movement.
   this.timers.push(setTimeout(()=>{if(active())this.arrive();},start+(count-1)*stagger+duration));
   return;
  }
  const x=a.x+a.width/2,y=a.y+a.height/2,dx=b.x+b.width/2-x,dy=b.y+b.height/2-y;
  const frames=Array.from({length:13},(_,i)=>{
   const t=i/12;
   return {
    transform:`translate(${x+dx*t}px,${y+dy*t-Math.sin(Math.PI*t)*26}px) translate(-50%,-50%) scale(${.75-.28*t}) rotate(${t*220}deg)`,
    opacity:t>.85?.86-(t-.85)*4:.86
   };
  });
  for(let i=0;i<count;i++)this.timers.push(setTimeout(()=>{
   if(!active())return;
   const coin=document.createElement('span');
   coin.className='coin-flight coin-icon';
   coin.setAttribute('aria-hidden','true');
   document.body.append(coin);
   this.nodes.push(coin);
   const animation=coin.animate(frames,{duration,easing:'cubic-bezier(.2,.5,.4,1)',fill:'both'});
   this.effects.push(animation);
   animation.onfinish=()=>{
    coin.remove();
    if(!active()||i!==count-1)return;
    this.arrive();
    this.effects.push(target.animate([{transform:'scale(1.14)'},{transform:'scale(1)'}],{duration:150}));
   };
  },start+i*stagger));
 }
}
