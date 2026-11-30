import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {assignments} from '../../content/sql/assignments';
const editor=(page:Page)=>page.getByRole('textbox',{name:'SQL-код'});
const moduleSelect=(page:Page)=>page.getByRole('combobox',{name:'Учебный модуль'});
const saved=(page:Page)=>expect(page.getByTestId('save-status')).toHaveText('Сохранено на этом устройстве');
const a=(id:string)=>assignments.find(a=>a.id===id)!;
test('модули, старая заметка и новый успешный черновик сохраняются после перезагрузки',async({page},info)=>{
 await page.goto('/');await editor(page).fill('SELECT id,name FROM employees -- мой черновик');await page.getByRole('textbox',{name:'Мои заметки'}).fill('Сохранить при переходе');await saved(page);
 await moduleSelect(page).selectOption('2');await expect(page.locator('.lesson-chip')).toHaveCount(20);await page.getByTitle(a('sql-037').title).click();await editor(page).fill(a('sql-037').solution);await page.getByRole('button',{name:'Проверить решение',exact:true}).click();await expect(page.locator('.results .feedback')).toContainText('все 3 набора');await saved(page);
 await page.reload();await expect(page.getByRole('heading',{name:a('sql-037').title})).toBeVisible();await expect(editor(page)).toHaveText(a('sql-037').solution);
 await moduleSelect(page).selectOption('1');await page.getByTitle('Первый срез данных').click();await expect(editor(page)).toHaveText('SELECT id,name FROM employees -- мой черновик');await expect(page.getByRole('textbox',{name:'Мои заметки'})).toHaveValue('Сохранить при переходе');
 await page.getByRole('button',{name:'Начать модуль с первого задания',exact:true}).click();await expect(page.getByRole('heading',{name:a('sql-011').title})).toBeVisible();await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:info.outputPath('course-desktop.png')});
});
test('новое задание и старые данные проходят реальный backup/import в чистый профиль',async({page,context,browser,baseURL},info)=>{
 await page.goto('/');await editor(page).fill('SELECT 9 AS old_draft');await page.getByRole('button',{name:'Подсказка 1 из 4'}).click();await saved(page);
 await moduleSelect(page).selectOption('3');await page.getByTitle(a('sql-056').title).click();await editor(page).fill(a('sql-056').solution);await page.getByRole('button',{name:'Проверить решение',exact:true}).click();await expect(page.locator('.results .feedback')).toContainText('Верно');await saved(page);
 await page.getByRole('button',{name:'10 Настройки и синхронизация'}).click();const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Экспорт резервной копии',exact:true}).click();const download=await pending;const file=info.outputPath('stage51-backup.json');await download.saveAs(file);
 const backup=JSON.parse(await readFile(file,'utf8'));expect(backup.state.drafts['sql-001'].code.trim()).toBe('SELECT 9 AS old_draft');expect(backup.state.drafts['sql-001'].hints).toBe(1);expect(backup.state.drafts['sql-056'].passed).toBe(true);
 const clean=await browser.newContext();try{const restored=await clean.newPage();await restored.goto(baseURL!);await restored.getByRole('button',{name:'10 Настройки и синхронизация'}).click();await restored.getByLabel('Импорт резервной копии').setInputFiles(file);await restored.getByRole('button',{name:'Объединить данные',exact:true}).click();await restored.getByRole('button',{name:'02 SQL',exact:true}).click();await expect(restored.getByRole('heading',{name:a('sql-056').title})).toBeVisible();await expect(editor(restored)).toHaveText(a('sql-056').solution);await restored.getByRole('button',{name:'09 Прогресс обучения'}).click();await expect(restored.locator('.progress-row').last()).toContainText('Самостоятельно');}finally{await clean.close();}
});
test('узкий экран, карта курса и задания сортировки не обрезают страницу',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');await moduleSelect(page).selectOption('3');await page.getByTitle(a('sql-048').title).click();await editor(page).fill(a('sql-048').solution);await page.getByRole('button',{name:'▷ Выполнить',exact:true}).click();await expect(page.locator('.results table')).toBeVisible();
 await page.getByText('Карта курса · 12 модулей',{exact:true}).click();await expect(page.getByRole('button',{name:'Открыть модуль 10',exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);await page.getByText('Карта курса · 12 модулей',{exact:true}).click();await page.screenshot({path:info.outputPath('course-mobile.png'),fullPage:true});
});
test('новый урок и проверка доступны без сети после production-кеширования',async({page,context,baseURL})=>{
 test.skip(!baseURL?.includes('4175'),'Офлайн проверяется в production.');await page.goto('/');await expect(page.getByText('Офлайн-ресурсы готовы',{exact:false}).first()).toBeVisible();await page.evaluate(()=>navigator.serviceWorker.ready);await context.setOffline(true);await page.reload();await moduleSelect(page).selectOption('2');await page.getByTitle(a('sql-040').title).click();await expect(page.getByRole('heading',{name:'Общая конструкция'})).toBeVisible();await editor(page).fill(a('sql-040').solution);await page.getByRole('button',{name:'Проверить решение',exact:true}).click();await expect(page.locator('.results .feedback')).toContainText('Верно');
});
