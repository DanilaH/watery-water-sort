import {renderResultStars} from './VictoryUI';

type Options={earned:number;total:number;reduced:boolean};

/** The total is already saved. Reveal only the stars in this result row. */
export class StarReward{
  private animations:Animation[]=[];
  private total=0;
  constructor(private result:HTMLElement,private counters:HTMLElement[]){}
  setTotal(total:number,display=total){
    this.total=total;
    this.counters.forEach(e=>e.textContent=String(display));
  }
  cancel(){
    for(const animation of this.animations){
      animation.onfinish=null;
      animation.cancel();
    }
    this.animations=[];
    this.counters.forEach(e=>e.textContent=String(this.total));
    this.result.classList.remove('revealing-stars');
    this.result.querySelectorAll('.result-star').forEach(e=>e.classList.add('lit'));
  }
  run({earned,total,reduced}:Options){
    this.cancel();
    this.setTotal(total);
    renderResultStars(this.result,earned);
    if(reduced||!earned)return;

    this.result.classList.add('revealing-stars');
    const stars=this.result.querySelectorAll<HTMLElement>('.result-star[data-filled=true]');
    stars.forEach((star,i)=>{
      star.classList.remove('lit');
      const animation=star.animate([
        {transform:'scale(.72)',opacity:0},
        {transform:'scale(1.08)',opacity:1,offset:.65},
        {transform:'scale(1)',opacity:1}
      ],{delay:150+i*100,duration:260,easing:'cubic-bezier(.2,.8,.2,1)'});
      this.animations.push(animation);
      animation.onfinish=()=>{
        star.classList.add('lit');
        if(i===stars.length-1)this.result.classList.remove('revealing-stars');
      };
    });
  }
}
