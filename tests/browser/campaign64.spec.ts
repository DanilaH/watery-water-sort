import {test,expect,type Page} from '@playwright/test';
import {fresh,levels} from '../../src/core/session';
import {campaign} from '../../src/core/campaign';

async function lateMap(page:Page){
 const s=fresh();
 s.current=campaign[499];
 s.completed=campaign.slice(0,499).map(i=>levels[i].id);
 s.settings.theme='ice';
 await page.addInitScript(save=>{
  Object.defineProperty(Element.prototype,'replaceChildren',{value:undefined,configurable:true});
  localStorage.setItem('water-sort-v1',JSON.stringify(save));
 },s);
 await page.goto('/');
 await page.locator('#home-levels').click();
 await expect(page.locator('.levels button')).toHaveCount(50);
}

test('last range is readable and the current level remains tappable on a short screen',async({page})=>{
 await page.setViewportSize({width:568,height:320});
 await lateMap(page);
 const current=page.locator('.levels [aria-current=step]');
 await expect(current).toHaveAccessibleName(/^Уровень 500/);
 await expect(page.locator('.map-pages select')).toHaveValue('9');
 await expect(page.locator('.map-pages button').last()).toBeDisabled();
 await expect.poll(()=>current.evaluate(el=>{
  const r=el.getBoundingClientRect(),pager=document.querySelector('.map-pages')!.getBoundingClientRect();
  return r.top>=pager.bottom&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
 })).toBe(true);
 const colors=await page.locator('.map-pages').evaluate(el=>{
  const css=getComputedStyle(el);
  const light=(color:string)=>color.match(/\d+/g)!.slice(0,3).reduce((l,v,i)=>{
   const c=Number(v)/255;
   return l+[.2126,.7152,.0722][i]*(c<.04045?c/12.92:((c+.055)/1.055)**2.4);
  },.05);
  return light(css.backgroundColor)/light(css.color);
 });
 expect(Math.max(colors,1/colors)).toBeGreaterThan(4.5);
 await current.click();
 await expect(page.locator('#level-title')).toHaveText('Уровень 500');
});

test('keyboard navigation follows the grid and jumps ranges without changing the save',async({page})=>{
 await page.setViewportSize({width:320,height:480});
 await lateMap(page);
 const buttons=page.locator('.levels button'),jump=page.getByLabel('Диапазон уровней');
 await buttons.last().press('Home');
 await expect(buttons.first()).toBeFocused();
 await page.keyboard.press('ArrowRight');
 await page.keyboard.press('ArrowDown');
 await expect(buttons.nth(5)).toBeFocused();
 await page.keyboard.press('PageUp');
 await expect(jump).toHaveValue('8');
 await expect(buttons.first()).toBeFocused();
 await expect(buttons.first()).toHaveAccessibleName(/^Уровень 401.*из 3 звёзд/);
 await page.keyboard.press('End');
 await expect(buttons.last()).toBeFocused();
 await jump.selectOption('9');
 const active=page.locator('.levels [aria-current=step]');
 await expect(active).toBeInViewport();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('water-sort-v1')!).current)).toBe(499);
});
