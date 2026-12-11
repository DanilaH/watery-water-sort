import {test,expect} from '@playwright/test';
import {levels,fresh,attempt,knowledgeFor} from '../../src/core/session';
import {startGame} from './navigation';

test('finish the tutorial using semantic controls, including deselection, Undo and keyboard focus',async({page})=>{
 await startGame(page);const tubes=page.locator('.accessible-field button'),first=tubes.nth(0);
 await expect(tubes).toHaveCount(levels[0].initial.length);
 await first.focus();await page.keyboard.press('Enter');await expect(first).toHaveAttribute('aria-pressed','true');
 await page.keyboard.press('Space');await expect(first).toHaveAttribute('aria-pressed','false');
 const play=async(from:number,to:number)=>{await tubes.nth(from).focus();await page.keyboard.press('Enter');await tubes.nth(to).focus();await page.keyboard.press('Enter');await expect(page.locator('body')).not.toHaveClass(/pouring/);};
 const opening=levels[0].witness[0];await play(opening.from,opening.to);await expect(page.locator('.field-announcement')).toContainText('Ход 1');
 await page.locator('#undo').press('Enter');await expect(page.locator('.field-announcement')).toHaveText('Ход отменён.');await expect(page.locator('body')).not.toHaveClass(/pouring/);
 for(const m of levels[0].witness)await play(m.from,m.to);
 await expect(page.locator('#continue')).toBeFocused();await page.keyboard.press('Enter');await expect(page.locator('#level-title')).toHaveText('Уровень 2');
});
test('semantic names expose only visible layers and keep ordinary touch on canvas',async({page})=>{
 const s=fresh();s.current=levels.findIndex(l=>l.hidden?.length);
 await page.addInitScript(s=>localStorage.setItem('water-sort-v1',JSON.stringify(s)),s);await startGame(page);
 const a=attempt(s),view=knowledgeFor(s)!;
 const names=['голубой','жёлтый','фиолетовый','зелёный','розовый','синий','лимонный','оранжевый'];
 for(const [i,t] of a.board.entries())if(t.length){
  const layers=t.map((c,d)=>view.known.includes(view.ids[i][d])?names[c]:'скрытый слой').reverse().join(', ');
  const b=page.locator(`button[data-tube="${i}"]`);await expect(b).toHaveAccessibleName(new RegExp('сверху вниз: '+layers+'$'));
  const hit=await b.evaluate(e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.tagName;});expect(hit).toBe('CANVAS');
 }
});
