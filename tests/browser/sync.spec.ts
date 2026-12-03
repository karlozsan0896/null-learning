import {practice} from '../helpers/lesson';
import {test,expect,type BrowserContext,type Page,type Request} from '@playwright/test';
import {FakeGitHub} from '../helpers/fake-github';
const TOKEN='github_pat_BROWSER_MOCK_ONLY';
async function mock(context:BrowserContext,git:FakeGitHub,delay?:(request:Request)=>Promise<void>){
  await context.route('https://api.github.com/**',async route=>{
    const r=route.request();
    if(r.method()==='OPTIONS'){await route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization,Content-Type,X-GitHub-Api-Version,Accept','Access-Control-Allow-Methods':'GET,POST,PATCH,OPTIONS'}});return;}
    const response=await git.fetch(r.url(),{method:r.method(),headers:r.headers(),...(r.postData()?{body:r.postData()!}:{})});
    await delay?.(r);
    await route.fulfill({status:response.status,headers:{...Object.fromEntries(response.headers.entries()),'Access-Control-Allow-Origin':'*'},body:await response.text()});
  });
}
const editor=(page:Page)=>page.getByRole('textbox',{name:'SQL-код'});
const saved=(page:Page)=>expect(page.getByTestId('save-status')).toHaveText('Сохранено на этом устройстве');
const settings=(page:Page)=>page.getByRole('button',{name:'10 Настройки и синхронизация'}).click();
async function connect(page:Page){await settings(page);await page.getByLabel('Имя владельца GitHub').fill('learner');await page.getByLabel('Fine-grained PAT',{exact:true}).fill(TOKEN);await page.getByRole('button',{name:'Проверить подключение',exact:true}).click();await expect(page.locator('.sync-status')).toContainText('Синхронизация завершена');}
async function manual(page:Page){await page.getByRole('button',{name:'Синхронизировать сейчас'}).click();await expect(page.locator('.sync-status')).toContainText('Синхронизация завершена');}

test('Python-черновик, подсказки и заметки синхронизируются между двумя профилями',async({page,context,browser,baseURL})=>{
 const git=new FakeGitHub();await mock(context,git);await page.goto('/');await page.getByRole('button',{name:'03 Python',exact:true}).click();await page.getByRole('combobox',{name:'Python-задание'}).selectOption('py-004');await page.getByRole('button',{name:'4. Направляемая практика',exact:true}).click();await page.getByRole('textbox',{name:'Python-код'}).fill('total = price * quantity');await page.getByRole('textbox',{name:'Заметки Python'}).fill('Начато в другом профиле');await page.getByRole('button',{name:'Подсказка 1 из 4',exact:true}).click();await saved(page);await connect(page);expect(git.files()['solutions/python/py-004.py'].content.trim()).toBe('total = price * quantity');
 const other=await browser.newContext({baseURL});await mock(other,git);const pc=await other.newPage();try{await pc.goto('/');await connect(pc);await pc.getByRole('button',{name:'03 Python',exact:true}).click();await expect(pc.getByRole('combobox',{name:'Python-задание'})).toHaveValue('py-004');await pc.getByRole('button',{name:'4. Направляемая практика',exact:true}).click();await expect(pc.getByRole('textbox',{name:'Python-код'})).toHaveText('total = price * quantity');await expect(pc.getByRole('textbox',{name:'Заметки Python'})).toHaveValue('Начато в другом профиле');await expect(pc.getByRole('button',{name:'Подсказка 2 из 4',exact:true})).toBeVisible();}finally{await other.close();}
});
test('подключение, пакет SQL/заметок, перезагрузка без токена, отключение',async({page,context},info)=>{
  const git=new FakeGitHub();await mock(context,git);await page.goto('/');await practice(page);await editor(page).fill('SELECT id,name FROM employees ORDER BY id');await page.getByRole('textbox',{name:'Мои заметки'}).fill('Заметка для GitHub');await saved(page);await connect(page);
  await expect(page.getByTestId('sync-pending')).toHaveText('0');expect(git.files()['solutions/sql/sql-001.sql'].content.trim()).toBe('SELECT id,name FROM employees ORDER BY id');expect(git.files()['notes/sql-001.md'].content).toBe('Заметка для GitHub');expect(git.patches).toBe(1);
  const persisted=await page.evaluate(()=>new Promise<string>((resolve,reject)=>{const req=indexedDB.open('null-learning');req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,stores=Array.from(db.objectStoreNames),tx=db.transaction(stores,'readonly'),values:unknown[]=[];for(const store of stores){const read=tx.objectStore(store).getAll();read.onsuccess=()=>values.push(read.result);}tx.oncomplete=()=>{db.close();resolve(JSON.stringify(values));};tx.onabort=()=>reject(tx.error);};}));
  expect(persisted).not.toContain(TOKEN);
  await manual(page);expect(git.patches).toBe(1);
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'Экспорт резервной копии'}).click();const file=await download,path=info.outputPath('sync-backup.json');await file.saveAs(path);const fs=await import('node:fs/promises');expect(await fs.readFile(path,'utf8')).not.toContain(TOKEN);
  await page.getByRole('button',{name:'Отключить синхронизацию'}).click();await expect(page.locator('.sync-status')).toContainText('Токен удалён');const calls=git.requests.length;
  await page.reload();await practice(page);await settings(page);await expect(page.getByLabel('Имя владельца GitHub')).toHaveValue('learner');await expect(page.getByLabel('Fine-grained PAT',{exact:true})).toHaveValue('');await expect(page.locator('.sync-panel')).not.toContainText('ещё не выполнялась');expect(git.requests.length).toBe(calls);
});
test('изменение кода во время отправки не теряется и остаётся в очереди',async({page,context})=>{
  const git=new FakeGitHub();let hold=false,release=()=>{},started=()=>{};
  const startedPromise=new Promise<void>(r=>{started=r;}),gate=new Promise<void>(r=>{release=r;});
  await mock(context,git,async r=>{if(hold&&r.method()==='PATCH'){started();await gate;}});
  await page.goto('/');await practice(page);await editor(page).fill('SELECT 1 AS initial');await saved(page);await connect(page);
  await page.getByRole('button',{name:'02 SQL',exact:true}).click();await practice(page);await editor(page).fill('SELECT 2 AS sent');await saved(page);await settings(page);hold=true;
  await page.getByRole('button',{name:'Синхронизировать сейчас'}).click();await startedPromise;
  await page.getByRole('button',{name:'02 SQL',exact:true}).click();await practice(page);await editor(page).fill('SELECT 3 AS typed_during_sync');await saved(page);hold=false;release();
  await settings(page);await expect(page.locator('.sync-status')).toContainText('Синхронизация завершена');await expect(page.getByTestId('sync-pending')).not.toHaveText('0');
  expect(git.files()['solutions/sql/sql-001.sql'].content.trim()).toBe('SELECT 2 AS sent');
  await manual(page);expect(git.files()['solutions/sql/sql-001.sql'].content.trim()).toBe('SELECT 3 AS typed_during_sync');await expect(page.getByTestId('sync-pending')).toHaveText('0');
});
test('Retry-After ограничивает и ручные повторные запросы',async({page,context})=>{
  const git=new FakeGitHub();await mock(context,git);await page.goto('/');await practice(page);await editor(page).fill('SELECT 1');await saved(page);await connect(page);
  git.failure=429;await page.getByRole('button',{name:'Синхронизировать сейчас'}).click();await expect(page.locator('.sync-status')).toContainText('частоту запросов');const count=git.requests.length;
  await page.getByRole('button',{name:'Синхронизировать сейчас'}).click();await expect(page.locator('.sync-status')).toContainText('запросил паузу');expect(git.requests.length).toBe(count);
});
test('отключение во время проверки подключения не возобновляет обмен',async({page,context})=>{
  const git=new FakeGitHub();let release=()=>{},started=()=>{};
  const gate=new Promise<void>(r=>{release=r;}),first=new Promise<void>(r=>{started=r;});
  await mock(context,git,async()=>{started();await gate;});await page.goto('/');await practice(page);await editor(page).fill('SELECT 9');await saved(page);await settings(page);await page.getByLabel('Имя владельца GitHub').fill('learner');await page.getByLabel('Fine-grained PAT',{exact:true}).fill(TOKEN);await page.getByRole('button',{name:'Проверить подключение',exact:true}).click();await first;
  await page.getByRole('button',{name:'Отключить синхронизацию'}).click();release();await expect(page.locator('.sync-status')).toContainText('Токен удалён');await expect(page.getByRole('button',{name:'Синхронизировать сейчас'})).toBeDisabled();expect(git.patches).toBe(0);
});
test('публичный репозиторий и истёкший токен не отправляют прогресс',async({page,context})=>{
  const git=new FakeGitHub();git.privateRepo=false;await mock(context,git);await page.goto('/');await practice(page);await editor(page).fill('SELECT 123');await saved(page);await settings(page);await page.getByLabel('Имя владельца GitHub').fill('learner');await page.getByLabel('Fine-grained PAT',{exact:true}).fill(TOKEN);await page.getByRole('button',{name:'Проверить подключение',exact:true}).click();await expect(page.locator('.sync-status')).toContainText('приватным');expect(git.requests.some(r=>r.method!=='GET')).toBe(false);
  git.privateRepo=true;git.failure=401;await page.getByLabel('Fine-grained PAT',{exact:true}).fill(TOKEN);await page.getByRole('button',{name:'Проверить подключение',exact:true}).click();await expect(page.locator('.sync-status')).toContainText('истёк');expect(git.patches).toBe(0);
});
test('два независимых профиля сохраняют конфликтующие офлайн-черновики',async({page,context,browser,baseURL})=>{
  const git=new FakeGitHub();await mock(context,git);await page.goto('/');await practice(page);await editor(page).fill('SELECT 1 AS base');await saved(page);await connect(page);
  const phoneContext=await browser.newContext({baseURL});await mock(phoneContext,git);const phone=await phoneContext.newPage();
  try {
    await phone.goto('/');await practice(phone);await connect(phone);await phone.getByRole('button',{name:'02 SQL',exact:true}).click();await practice(phone);await expect(editor(phone)).toHaveText('SELECT 1 AS base');
    await page.getByRole('button',{name:'02 SQL',exact:true}).click();await practice(page);await context.setOffline(true);await phoneContext.setOffline(true);await editor(page).fill('SELECT 2 AS pc');await editor(phone).fill('SELECT 3 AS phone');await saved(page);await saved(phone);
    await context.setOffline(false);await settings(page);await manual(page);await phoneContext.setOffline(false);await settings(phone);await manual(phone);await manual(page);
    await expect(page.getByText('Сохранённые конфликтные версии (2)')).toBeVisible();await page.getByText('Сохранённые конфликтные версии (2)').click();await expect(page.locator('.saved-copy')).toHaveCount(2);expect(Object.keys(git.files()).filter(p=>p.startsWith('progress/conflicts/'))).toHaveLength(2);
  }finally{await phoneContext.close();}
});
test('503 сохраняет очередь, восстановление сети и периодический запуск отправляют пакет',async({page,context})=>{
  const git=new FakeGitHub();await mock(context,git);await page.clock.install();await page.goto('/');await practice(page);await editor(page).fill('SELECT 1');await saved(page);await connect(page);
  await page.getByRole('button',{name:'02 SQL',exact:true}).click();await practice(page);await context.setOffline(true);await editor(page).fill('SELECT 55 AS offline');await saved(page);await settings(page);await page.getByRole('button',{name:'Синхронизировать сейчас'}).click();await expect(page.locator('.sync-status')).toContainText('Нет сети');
  git.failure=503;await context.setOffline(false);await page.getByRole('button',{name:'Синхронизировать сейчас'}).click();await expect(page.locator('.sync-status')).toContainText('временно недоступен');await expect(page.getByTestId('sync-pending')).not.toHaveText('0');
  git.failure=0;await page.clock.setSystemTime((await page.evaluate(()=>Date.now()))+75000);await page.bringToFront();await page.clock.runFor(15000);await expect.poll(()=>git.files()['solutions/sql/sql-001.sql'].content.trim()).toBe('SELECT 55 AS offline');await expect(page.getByTestId('sync-pending')).toHaveText('0');
});
test('сохранённая SQLite передаётся как бинарный файл и открывается явно',async({page,context})=>{
  const git=new FakeGitHub();await mock(context,git);await page.goto('/');await practice(page);await page.getByRole('combobox',{name:'Учебный модуль'}).selectOption('10');await page.getByTitle('Повышение без побочного ущерба').click();await practice(page);await editor(page).fill('UPDATE employees SET salary=123 WHERE id=1;');await page.getByRole('button',{name:'▷ Выполнить',exact:true}).click();await page.getByRole('button',{name:'Сохранить изменённую SQLite-копию'}).click();await expect(page.locator('.results .feedback')).toContainText('Копия SQLite сохранена');await saved(page);await connect(page);
  const binaries=Object.keys(git.files()).filter(p=>p.endsWith('.sqlite'));expect(binaries).toHaveLength(1);expect(Buffer.from(git.files()[binaries[0]].content,'base64').subarray(0,16).toString()).toBe('SQLite format 3\0');
  await page.getByRole('button',{name:'02 SQL',exact:true}).click();await practice(page);await page.getByRole('checkbox',{name:/Выполнять на сохранённой SQLite-копии/}).check();await editor(page).fill('SELECT salary FROM employees WHERE id=1;');await page.getByRole('button',{name:'▷ Выполнить',exact:true}).click();await expect(page.locator('.results').getByRole('cell',{name:'123',exact:true})).toBeVisible();
});




test('5.4: два профиля передают сохранённую песочницу через существующий GitHub-транспорт',async({page,context,browser,baseURL})=>{
 const git=new FakeGitHub();await mock(context,git);await page.goto('/');await practice(page);await page.getByRole('button',{name:'07 Песочница'}).click();await page.getByRole('textbox',{name:'Название нового пространства',exact:true}).fill('Общая база');await page.getByRole('button',{name:'Создать пространство',exact:true}).click();await editor(page).fill('CREATE TABLE n(id INTEGER);INSERT INTO n VALUES(54);');await page.getByRole('button',{name:'Выполнить в песочнице',exact:true}).click();await expect(page.locator('.sandbox>.feedback')).toContainText('База сохранена');await saved(page);await connect(page);expect(Object.keys(git.files()).some(p=>p.startsWith('solutions/sandbox/'))).toBe(true);
 const second=await browser.newContext();try{await mock(second,git);const p=await second.newPage();await p.goto(baseURL!);await practice(p);await connect(p);await p.getByRole('button',{name:'07 Песочница'}).click();await expect(p.getByRole('textbox',{name:'Название пространства',exact:true})).toHaveValue('Общая база');await editor(p).fill('SELECT * FROM n;');await p.getByRole('button',{name:'Выполнить в песочнице',exact:true}).click();await expect(p.locator('.sandbox-results')).toContainText('54');}finally{await second.close();}
});
