import {test,expect} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
test.beforeEach(async({baseURL})=>{test.skip(!baseURL?.includes('4175'),'Service Worker регистрируется только в production.');});
test('manifest, полный precache и SQL после офлайн-перезагрузки',async({page,context})=>{
  page.on('pageerror',error=>console.log('PWA page error:',error.message));
  page.on('requestfailed',request=>console.log('PWA request failed:',request.url(),request.failure()?.errorText));
  await page.goto('/');await expect(page.getByText('Офлайн-ресурсы готовы',{exact:false}).first()).toBeVisible({timeout:15000});
  const manifest=await page.evaluate(async()=>{const url=document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href;return (await fetch(url)).json();});expect(manifest.display).toBe('standalone');expect(manifest.icons.map((i:{sizes:string})=>i.sizes)).toContain('512x512');
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.getByRole('textbox',{name:'SQL-код'}).fill('SELECT id,name FROM employees ORDER BY id;');await expect(page.getByTestId('save-status')).toHaveText('Сохранено на этом устройстве');
  await context.setOffline(true);await page.reload();await expect(page.getByRole('textbox',{name:'SQL-код'})).toHaveText('SELECT id,name FROM employees ORDER BY id;');
  await page.getByTitle('Ночь не заканчивается в полночь').click();
  await page.getByRole('textbox',{name:'SQL-код'}).fill('SELECT id,(julianday(ended_at)-julianday(started_at))*24 AS hours FROM shifts ORDER BY id');
  await page.getByRole('button',{name:'Проверить решение'}).click();await expect(page.locator('.results .feedback')).toContainText('Верно');
  await page.getByRole('button',{name:'▷ Выполнить',exact:true}).click();await expect(page.locator('.results table')).toBeVisible();
  expect(await page.evaluate(async()=>{const cache=await caches.open((await caches.keys()).find(k=>k.startsWith('null-shell-'))!);return(await cache.keys()).some(r=>r.url.endsWith('.wasm'));})).toBe(true);
});
test('обновление Service Worker сохраняет код и заметки',async({page})=>{
  const original=await readFile('dist/sw.js','utf8');
  try {
    await page.goto('/');await expect(page.getByText('Офлайн-ресурсы готовы',{exact:false}).first()).toBeVisible({timeout:15000});await page.reload();
    await page.getByRole('textbox',{name:'SQL-код'}).fill('SELECT 99 AS before_update');await page.getByRole('textbox',{name:'Мои заметки'}).fill('Сохранить при обновлении');await expect(page.getByTestId('save-status')).toHaveText('Сохранено на этом устройстве');
    await writeFile('dist/sw.js',original+'\n// update-test-'+Date.now());
    await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg!.update();});
    const update=page.getByRole('button',{name:'Обновить приложение'});await expect(update).toBeVisible({timeout:15000});
    await Promise.all([page.waitForEvent('load'),update.click()]);
    await expect(page.getByRole('textbox',{name:'SQL-код'})).toHaveText('SELECT 99 AS before_update');await expect(page.getByRole('textbox',{name:'Мои заметки'})).toHaveValue('Сохранить при обновлении');
  }finally{await writeFile('dist/sw.js',original);}
});
