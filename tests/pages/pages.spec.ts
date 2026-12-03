import {practice} from '../helpers/lesson';
import {test,expect} from '@playwright/test';
test('Pages subpath: manifest, Worker/WASM, PWA offline и сохранение',async({page,context})=>{
  const failed:string[]=[];page.on('requestfailed',r=>failed.push(r.url()));
  await page.goto('./');await practice(page);await expect(page.getByRole('textbox',{name:'SQL-код'})).toBeVisible();
  expect(await page.locator('link[rel=manifest]').getAttribute('href')).toBe('/null-learning/manifest.webmanifest');
  await page.getByRole('textbox',{name:'SQL-код'}).fill('SELECT id,name FROM employees ORDER BY id');
  await expect(page.getByTestId('save-status')).toHaveText('Сохранено на этом устройстве');
  await expect(page.getByText('Офлайн-ресурсы готовы',{exact:false}).first()).toBeVisible();
  await context.setOffline(true);await page.reload();await practice(page);await expect(page.getByRole('textbox',{name:'SQL-код'})).toHaveText('SELECT id,name FROM employees ORDER BY id');
  await page.getByRole('button',{name:'Проверить решение'}).click();await expect(page.locator('.results .feedback')).toContainText('Верно');
  await page.getByRole('button',{name:'▷ Выполнить',exact:true}).click();await expect(page.locator('.results').getByRole('cell',{name:'Anna',exact:true})).toBeVisible();expect(failed).toEqual([]);
});
