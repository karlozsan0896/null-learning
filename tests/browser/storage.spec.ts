import {practice} from '../helpers/lesson';
import { test,expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const editor=(page:Page)=>page.getByRole('textbox',{name:'SQL-код'});
const saved=(page:Page)=>expect(page.getByTestId('save-status')).toHaveText('Сохранено на этом устройстве');
const settings=async(page:Page)=>page.getByRole('button',{name:'10 Настройки и синхронизация'}).click();
test('сохраняет черновики, выбранное задание, подсказки, ответ, заметки, прогресс и ошибки после закрытия вкладки',async({page,context,baseURL})=>{
  await page.goto('/');await practice(page);await editor(page).fill('SELECT id,name FROM employees ORDER BY id');
  await page.getByRole('button',{name:'Подсказка 1 из 4'}).click();
  await page.getByRole('button',{name:'Показать полное решение'}).click();
  await page.getByRole('textbox',{name:'Мои заметки'}).fill('Помнить порядок FROM → WHERE');
  await page.getByRole('button',{name:'Проверить решение'}).click();
  await expect(page.locator('.results .feedback')).toContainText('Верно');
  await page.getByRole('combobox',{name:'Учебный модуль'}).selectOption('2');await page.getByTitle('Кто ещё работает').click();await practice(page);await editor(page).fill('SELECT unknown FROM employees');
  await page.getByRole('button',{name:'▷ Выполнить',exact:true}).click();await expect(page.locator('.results .feedback')).toContainText('no such column');await saved(page);
  await page.close();const reopened=await context.newPage();await reopened.goto(baseURL!);await practice(reopened);
  await expect(reopened.getByRole('heading',{name:'Кто ещё работает'})).toBeVisible();await expect(editor(reopened)).toHaveText('SELECT unknown FROM employees');
  await reopened.getByText(/Сохранённая история попыток/).click();await expect(reopened.locator('.history')).toContainText('no such column: unknown');
  await reopened.getByRole('combobox',{name:'Учебный модуль'}).selectOption('1');await reopened.getByTitle('Первый срез данных').click();await practice(reopened);await expect(editor(reopened)).toHaveText('SELECT id,name FROM employees ORDER BY id');
  await expect(reopened.getByRole('textbox',{name:'Мои заметки'})).toHaveValue('Помнить порядок FROM → WHERE');
  await expect(reopened.getByRole('button',{name:'Подсказка 2 из 4'})).toBeVisible();await expect(reopened.locator('.solution')).toBeVisible();
  await reopened.getByRole('button',{name:'09 Прогресс обучения'}).click();await expect(reopened.locator('.progress-row').first()).toContainText('С помощью');
});
test('экспорт, предпросмотр, безопасный импорт и выбор обеих версий',async({page},testInfo)=>{
  await page.goto('/');await practice(page);await editor(page).fill('SELECT 1 AS original');await page.getByRole('textbox',{name:'Мои заметки'}).fill('Важная заметка');await saved(page);await settings(page);
  const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Экспорт резервной копии'}).click();
  const file=await downloading;const filePath=testInfo.outputPath('backup.json');await file.saveAs(filePath);
  const backup=JSON.parse(await readFile(filePath,'utf8'));expect(backup.state.drafts['sql-001'].code.trim()).toBe('SELECT 1 AS original');expect(backup).not.toHaveProperty('token');
  await page.getByRole('button',{name:'02 SQL',exact:true}).click();await practice(page);await editor(page).fill('SELECT 2 AS changed');await saved(page);await settings(page);
  await page.getByLabel('Импорт резервной копии').setInputFiles(filePath);await expect(page.getByRole('heading',{name:'Предпросмотр импорта'})).toBeVisible();
  await page.getByRole('button',{name:'Объединить данные'}).click();await expect(page.getByText(/Импорт выполнен. Конфликтов черновиков: 1/)).toBeVisible();
  await page.getByRole('button',{name:'02 SQL',exact:true}).click();await practice(page);await expect(editor(page)).toHaveText('SELECT 2 AS changed');await settings(page);
  await page.getByText(/Сохранённые конфликтные версии \(1\)/).click();await page.getByText('sql-001 — посмотреть и выбрать').click();await expect(page.locator('.saved-copy pre')).toHaveText('SELECT 1 AS original');
  await page.getByRole('button',{name:'Использовать эту версию sql-001'}).click();await saved(page);
  await page.getByRole('button',{name:'02 SQL',exact:true}).click();await practice(page);await expect(editor(page)).toHaveText('SELECT 1 AS original');
  await page.reload();await practice(page);await expect(editor(page)).toHaveText('SELECT 1 AS original');
});
test('отвергает повреждённую копию и будущую версию, не теряя черновик',async({page})=>{
  await page.goto('/');await practice(page);await editor(page).fill('SELECT 42');await saved(page);await settings(page);
  const input=page.getByLabel('Импорт резервной копии');
  await input.setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{broken')});await expect(page.getByText('Файл не является корректным JSON.')).toBeVisible();
  await input.setInputFiles({name:'future.json',mimeType:'application/json',buffer:Buffer.from('{"app":"NULL","schemaVersion":99}')});await expect(page.getByText(/Неподдерживаемый формат или версия/)).toBeVisible();
  await page.reload();await practice(page);await expect(editor(page)).toHaveText('SELECT 42');
});
test('восстанавливает резервную копию в чистом профиле',async({page})=>{
  const backup={app:'NULL',schemaVersion:1,exportedAt:new Date().toISOString(),conflicts:[],state:{selectedId:'sql-003',drafts:{'sql-003':{code:'SELECT id,name FROM employees WHERE department_id IS NULL ORDER BY id',hints:2,revealed:true,notes:'Восстановлено из файла',passed:true,assisted:true}},history:[{uid:'restore-attempt',id:'sql-003',time:new Date().toISOString(),kind:'Логическая ошибка',message:'Количество строк отличается',code:'SELECT 1'}]}};
  await page.goto('/');await practice(page);await settings(page);await page.getByLabel('Импорт резервной копии').setInputFiles({name:'restore.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});await page.getByRole('button',{name:'Объединить данные'}).click();await expect(page.getByText(/Импорт выполнен. Черновики и история объединены/)).toBeVisible();
  await page.getByRole('button',{name:'02 SQL',exact:true}).click();await practice(page);await expect(page.getByRole('heading',{name:'NULL не равен NULL'})).toBeVisible();await expect(page.getByRole('textbox',{name:'Мои заметки'})).toHaveValue('Восстановлено из файла');await expect(page.getByRole('button',{name:'Подсказка 3 из 4'})).toBeVisible();await page.reload();await practice(page);await expect(editor(page)).toHaveText(backup.state.drafts['sql-003'].code);
});
test('две вкладки сохраняют конфликт, не перезаписывая друг друга',async({page,context,baseURL})=>{
  await page.goto('/');await practice(page);await editor(page).fill('SELECT 1 AS base');await saved(page);
  const other=await context.newPage();await other.goto(baseURL!);await practice(other);await expect(editor(other)).toHaveText('SELECT 1 AS base');
  await editor(page).fill('SELECT 2 AS first_tab');await saved(page);
  await editor(other).fill('SELECT 3 AS second_tab');await expect(other.getByRole('alert')).toContainText('Данные изменены в другой вкладке');
  await page.reload();await practice(page);await expect(editor(page)).toHaveText('SELECT 2 AS first_tab');await settings(page);await page.getByText(/Сохранённые конфликтные версии \(1\)/).click();await page.getByText('sql-001 — посмотреть и выбрать').click();await expect(page.locator('.saved-copy pre')).toHaveText('SELECT 3 AS second_tab');
});
test('недоступная IndexedDB не маскируется успешным сохранением',async({page})=>{
  await page.addInitScript(()=>{Object.defineProperty(window,'indexedDB',{value:{open(){throw new Error('storage denied');}}});});
  await page.goto('/');await practice(page);await expect(page.getByTestId('save-status')).toHaveText('Сохранение недоступно');await expect(page.getByRole('alert')).toContainText('storage denied');await editor(page).fill('SELECT 7');
});
test('отказ транзакции не выдаётся за сохранение; текущий код можно экспортировать',async({page},testInfo)=>{
  await page.goto('/');await practice(page);await saved(page);
  await page.evaluate(()=>{
    const original=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(...args:Parameters<IDBObjectStore['put']>){const request=original.apply(this,args);if(this.name==='state')this.transaction.abort();return request;};
  });
  await editor(page).fill('SELECT 777 AS emergency');await expect(page.getByTestId('save-status')).toHaveText('Есть несохранённые изменения');await settings(page);
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'Экспорт резервной копии'}).click();const file=await download,path=testInfo.outputPath('emergency.json');await file.saveAs(path);expect(JSON.parse(await readFile(path,'utf8')).state.drafts['sql-001'].code.trim()).toBe('SELECT 777 AS emergency');
});
for(const priorVersion of [1,2])test(`миграция v${priorVersion} → v3 сохраняет черновик и создаёт снимок`,async({page})=>{
  await page.route('**/',route=>route.fulfill({contentType:'text/html',body:'<html>Migration setup</html>'}),{times:1});await page.goto('/');
  await page.evaluate(version=>new Promise<void>((resolve,reject)=>{
    const req=indexedDB.open('null-learning',version);
    req.onupgradeneeded=()=>{const db=req.result;db.createObjectStore('state',{keyPath:'key'});db.createObjectStore('meta',{keyPath:'id'});db.createObjectStore('outbox',{keyPath:'id'});if(version===2){db.createObjectStore('conflicts',{keyPath:'id'});db.createObjectStore('backups',{keyPath:'id'});}};
    req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result;const tx=db.transaction('state','readwrite');tx.objectStore('state').put({key:'workspace',revision:1,value:{selectedId:'sql-002',drafts:{'sql-002':{code:'SELECT 8 AS migrated',hints:2,revealed:false,notes:'v1'}},history:[]}});tx.oncomplete=()=>{db.close();resolve();};};
  }),priorVersion);
  await page.goto('/');await practice(page);await expect(editor(page)).toHaveText('SELECT 8 AS migrated');await expect(page.getByRole('heading',{name:'Кто ещё работает'})).toBeVisible();await settings(page);await expect(page.getByText('Снимки до импорта и миграции (1)')).toBeVisible();
});
