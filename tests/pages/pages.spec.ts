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
test('Pages subpath: общий Python и SQLite выполняются после офлайн-перезагрузки',async({page,context})=>{
 test.setTimeout(90000);const assets:string[]=[];page.on('request',r=>{if(r.url().includes('/python-runtime/'))assets.push(new URL(r.url()).pathname);});await page.goto('./');await page.getByRole('button',{name:'04 SQL + Python',exact:true}).click();await page.getByRole('button',{name:'Общая база и Python',exact:true}).click();await page.getByRole('button',{name:'Создать новую базу sales',exact:true}).click();await page.getByRole('button',{name:'Загрузить Python',exact:true}).click();await expect(page.getByText('Движок Python готов.',{exact:false})).toBeVisible({timeout:60000});expect(assets.length).toBeGreaterThan(3);expect(assets.every(p=>p.startsWith('/null-learning/python-runtime/'))).toBe(true);await page.getByRole('textbox',{name:'Python-код'}).fill('import sqlite3\nwith sqlite3.connect("data.sqlite") as db:\n    print("rows", db.execute("SELECT COUNT(*) FROM sales").fetchone()[0])');await expect(page.getByTestId('save-status')).toHaveText('Сохранено на этом устройстве');await expect(page.getByText('Офлайн-ресурсы готовы',{exact:false}).first()).toBeVisible();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await context.setOffline(true);await page.reload();await page.getByRole('button',{name:'04 SQL + Python',exact:true}).click();await page.getByRole('button',{name:'Общая база и Python',exact:true}).click();await expect(page.getByText('Движок Python готов.',{exact:false})).toBeVisible();await page.getByRole('button',{name:'Выполнить Python на общей копии',exact:true}).click();await expect(page.getByTestId('shared-python-stdout')).toContainText('rows 3',{timeout:60000});
});
