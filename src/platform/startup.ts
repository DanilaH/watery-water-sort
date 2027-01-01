/** The first visible menu already has its final skins, font, artwork and saved theme.
 * Only essential local UI assets participate; audio and level textures load independently.
 */
export async function revealStartup(heroReady:Promise<unknown>){
 const loaded=new Set<string>();
 const image=(name:string,path:string)=>new Promise<void>((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>{Promise.resolve().then(()=>img.decode?.()).then(()=>{loaded.add(name);resolve();},reject);};
  img.onerror=reject;img.src=path;
 });
 const work=[image('blue','art/ui/button-blue-29.svg'),image('gold','art/ui/button-gold-29.svg'),image('star','art/ui/star-gold-29.svg'),
  Promise.resolve().then(()=>document.fonts?.load('650 20px Rubik')).then(faces=>{if(faces?.length)loaded.add('font');}),heroReady];
 let deadline:ReturnType<typeof setTimeout>|undefined;
 // Broken/stalled files must not strand the user on an invisible menu.
 await Promise.race([Promise.all(work.map(asset=>asset.catch(()=>undefined))),new Promise<void>(resolve=>{deadline=setTimeout(resolve,2000);})]);
 clearTimeout(deadline);
 // Some factory engines load the variable font but collapse its bold glyph
 // advances. Reuse the same system-font fallback as a failed font download.
 const title=document.querySelector<HTMLElement>('#home h1');
 if(title&&title.offsetWidth<parseFloat(getComputedStyle(title).fontSize)*4)loaded.delete('font');
 for(const name of ['blue','gold','star','font'])if(!loaded.has(name))document.body.setAttribute(`data-${name}-fallback`,'');
 // Flush final font/style geometry before exposing it; no timer or extra
 // animation frames are needed, including in a sleeping WebView.
 void document.body.getBoundingClientRect();
 document.body.setAttribute('data-startup-ready','');
 document.body.removeAttribute('data-booting');document.body.inert=false;
}

declare global {
 interface Window { waterStartup?: { loading():void; ready():void } }
}

function visible(el:Element|null){
 if(!el)return false;
 const r=el.getBoundingClientRect(),style=getComputedStyle(el);
 return r.width>0&&r.height>0&&r.bottom>0&&r.right>0&&r.left<innerWidth&&r.top<innerHeight&&
  style.visibility==='visible'&&Number(style.opacity)>0;
}

/** Scene rendering and menu artwork load independently. Wait for both and a
 * paint opportunity, including when the user enters play immediately. */
export async function observeStartup(menu:Promise<void>,scene:Promise<void>){
 await Promise.all([menu,scene]);
 function inspect(){
  const canvas=document.querySelector<HTMLCanvasElement>('#board canvas');
  const dialog=document.querySelector('dialog[open]');
  const target=dialog??(document.body.classList.contains('home')?document.querySelector('#home'):canvas);
  if(!document.hidden&&canvas?.width&&canvas.height&&canvas.clientWidth&&canvas.clientHeight&&visible(target)){
   if(window.waterStartup)window.waterStartup.ready();
   else {
    document.body.setAttribute('data-app-ready','');
    document.documentElement.setAttribute('data-water-startup','first_frame');
   }
   return;
  }
  requestAnimationFrame(inspect);
 }
 requestAnimationFrame(()=>requestAnimationFrame(inspect));
}
