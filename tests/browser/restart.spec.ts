import {practice} from '../helpers/lesson';
import {test,expect,chromium} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
test('профиль сохраняется после полного перезапуска браузера',async({baseURL},testInfo)=>{
  test.setTimeout(45000);
  const tempRoot=path.resolve(tmpdir());
  const profile=await mkdtemp(path.join(tempRoot,'null-pwa-'));
  let context=await chromium.launchPersistentContext(profile,{channel:process.env.NULL_BROWSER_CHANNEL==='chromium'?undefined:'msedge',headless:true});
  try {
    let page=await context.newPage();await page.goto(baseURL!);await practice(page);
    await page.getByRole('combobox',{name:'Учебный модуль'}).selectOption('2');await page.getByTitle('NULL не равен NULL').click();await practice(page);await page.getByRole('textbox',{name:'SQL-код'}).fill('SELECT id,name FROM employees WHERE department_id IS NULL ORDER BY id;');
    await page.getByRole('textbox',{name:'Мои заметки'}).fill('После перезапуска браузера');await expect(page.getByTestId('save-status')).toHaveText('Сохранено на этом устройстве');
    if(baseURL!.includes('4175')){
      await expect(page.getByText('Офлайн-ресурсы готовы',{exact:false}).first()).toBeVisible({timeout:15000});
      const protocol=await context.newCDPSession(page);
      expect((await protocol.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([]);
      await page.reload();await practice(page);
    }
    await context.close();
    context=await chromium.launchPersistentContext(profile,{channel:process.env.NULL_BROWSER_CHANNEL==='chromium'?undefined:'msedge',headless:true});
    if(baseURL!.includes('4175'))await context.setOffline(true);
    page=await context.newPage();await page.goto(baseURL!);await practice(page);
    await expect(page.getByRole('heading',{name:'NULL не равен NULL'})).toBeVisible();await expect(page.getByRole('textbox',{name:'Мои заметки'})).toHaveValue('После перезапуска браузера');
    await page.getByRole('button',{name:'Проверить решение'}).click();await expect(page.locator('.results .feedback')).toContainText('Верно');
  }finally{await context.close();if(path.dirname(profile)!==tempRoot||!path.basename(profile).startsWith('null-pwa-'))throw new Error('Unsafe temporary profile path');await rm(profile,{recursive:true,force:true,maxRetries:3});}
});
