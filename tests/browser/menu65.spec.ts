import {test,expect,type Page} from '@playwright/test';
import {campaign} from '../../src/core/campaign';
import {guideAttempt} from '../guide-fixtures';
import {attempt,fresh,levels,levelKey,levelFor,replay,mapLevel,type Save} from '../../src/core/session';

function cleared(missing?:number){
 const save=fresh();
 save.current=campaign[campaign.length-1];
 save.completed=levels.map(l=>l.id);
 for(const i of campaign){
  if(i!==missing)save.best![levelKey(i)]={history:levels[i].witness,extra:false};
 }
 return save;
}
async function load(page:Page,save:Save){
 await page.addInitScript(s=>{
  if(!localStorage.getItem('water-sort-v1'))localStorage.setItem('water-sort-v1',JSON.stringify(s));
 },save);
 await page.goto('/');
}

test('fresh menu hides empty stars and the map keeps locked tiles distinct',async({page})=>{
 await page.goto('/');
 await expect(page.locator('#home-play')).toHaveText('Играть');
 await expect(page.locator('#home-star-bank')).toBeHidden();
 await page.locator('#home-levels').click();
 await expect(page.locator('.levels button').first()).toBeEnabled();
 await expect(page.locator('.levels button').nth(1)).toBeDisabled();
});

test('completed profile focuses the first improvable score and preserves a live replay',async({page})=>{
 await page.setViewportSize({width:320,height:480});
 const save=cleared(campaign[71]);
 save.settings.theme='ice';
 await load(page,save);
 await expect(page.locator('#home-star-total')).toHaveText('1498');
 await expect(page.locator('#home-play')).toHaveText('Добрать звёзды');
 await expect(page.locator('#home-levels')).toBeHidden();
 await expect(page.locator('#home-challenge')).toBeHidden();
 await page.locator('#home-play').click();
 await expect(page.getByLabel('Диапазон уровней')).toHaveValue('1');
 const target=page.locator('.levels [aria-current=step]');
 await expect(target).toHaveAccessibleName(/^Уровень 72,.*1 из 3 звёзд/);
 await expect(target).toBeFocused();
 await expect(target).toBeInViewport();
 await target.click();
 await expect(page.locator('#level-title')).toHaveText('Уровень 72');
 const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('water-sort-v1')!));
 const replay=attempt(await saved());
 await page.reload();
 await expect(page.locator('#home-play')).toHaveText('Продолжить');
 await expect(page.locator('#home-levels')).toBeVisible();
 await page.locator('#home-play').click();
 await expect(page.locator('#level-title')).toHaveText('Уровень 72');
 expect(attempt(await saved())).toEqual(replay);
});

test('perfect campaign has one route to the map and returns cleanly to the menu',async({page})=>{
 await load(page,cleared());
 await expect(page.locator('#home-summary')).toHaveText('Все 500 уровней пройдены');
 await expect(page.locator('#home-play')).toHaveText('Выбрать уровень');
 await expect(page.locator('#home-star-total')).toHaveText('1500');
 await expect(page.locator('#home-levels')).toBeHidden();
 await page.locator('#home-play').click();
 await expect(page.locator('.levels [aria-current=step]')).toHaveAccessibleName(/^Уровень 500,.*3 из 3 звёзд/);
 await page.getByRole('button',{name:'В главное меню',exact:true}).click();
 await expect(page.locator('dialog')).toBeHidden();
 await expect(page.locator('#home-play')).toBeVisible();
});

test('the accessible map describes the actual old board until that attempt ends',async({page})=>{
 const save=guideAttempt('water-146@1');
 save.campaignVersion=2;
 const l=levelFor(save);
 save.attempts['water-146@1']=replay(l,l.witness.slice(0,1),false);
 await load(page,save);
 await page.locator('#home-levels').click();
 const tile=page.locator('[data-level="water-146"]');
 await expect(tile).toHaveAccessibleName(/^Уровень 147/);
 await expect(tile).not.toHaveAccessibleName(/большая бутылка/);
 await tile.click();
 await expect(page.locator('#moves')).toHaveText('Ходов: 1');
 expect(mapLevel(save,145).goal).toBeUndefined();
 save.attempts['water-146@1']=replay(l,l.witness,false);
 expect(mapLevel(save,145).goal).toBeDefined();
});
