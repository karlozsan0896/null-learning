import fs from 'node:fs';
import {pythonSandboxCommand} from './python-sandbox';
import {pythonCommand,pythonMaterials} from './python';
import {pythonAssignments} from '../content/python/course';
import {sandboxCommand} from './sandbox';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {seedSql} from '../datasets/workforce';
import {currentRelease} from '../content/release';
import {assignments} from '../content/sql/assignments';
import {courseModules,assignmentsFor} from '../content/sql/course';
import {explainSqlError} from '../src/validation/feedback';
import {decodeWorkspace,encodeWorkspace,fromBase64,stable,toBase64,verifyDatabases} from '../src/sync/codec';
import {blankWorkspace,mergeWorkspaces} from '../src/sync/merge';
import {makeBackup,parseBackup,mergeStates,validateState,type Attempt} from '../src/storage/model';
import type {Workspace,SyncConfig} from '../src/sync/types';
import {atomic,assertPrivateLocation,localJson,lock,readFiles,readWorkspace,safeFile,saveLocal,sha,writeWorkspace} from './files';
import {checkNative,native} from './native';
import {prepareMaterials} from './materials';
import {GitStore,parseRemote} from './git-store';
import {syncWorkspace} from './sync';
export interface Options {workspace:string;repo?:string;branch?:string;file?:string;output?:string;schema?:boolean;saved?:boolean;recover?:boolean;table?:string;nulls?:boolean;tool:string}
export const help=`NULL CLI — SQL и общее учебное пространство\n\nnode null-cli.mjs --workspace ПАПКА КОМАНДА [ID/файл] [параметры]\n\nstatus       состояние, версии SQLite и очередь\nlist         список заданий по модулям\npull         получить/объединить прогресс (--repo HTTPS_URL при первом запуске)\npush         отправить пакет без force\nopen [ID]    условие, теория, CSV, SQLite и задачи VS Code\nrun [ID]     выполнить solutions/sql/ID.sql на рабочей копии\nrun --schema показать структуру рабочей базы\ncheck [ID]   проверить на 3 исходных наборах, обновить общий прогресс\nreset [ID]   восстановить рабочую базу; SQL/заметки остаются\nbackup       JSON-копия, совместимая с PWA (--output ПУТЬ)\nrestore ФАЙЛ объединить JSON-копию, сохранив конфликты\nrestore --recover восстановиться после прерванной записи\nresolve COPY_ID явно принять конфликтную версию\n\nПараметры: --workspace, --repo, --branch, --file (SQL внутри workspace),\n--output, --schema, --saved (open/reset из выбранной сохранённой SQLite).\nПесочница: sandbox-new ИМЯ, sandbox-list, sandbox-open [ID], sandbox-run [ID],\nsandbox-import ID --file SQLITE, sandbox-export ID --output SQLITE,\nsandbox-csv ID --file CSV --table ИМЯ [--nulls]. sandbox-run --schema — структура.\nPython: py-list, py-open [ID], py-run [ID], py-check [ID]. Нативный код имеет обычные права ОС.\nSQL + Python: sandbox-py-new [ИМЯ], sandbox-py-open [ID], sandbox-py-run [ID], sandbox-py-save [ID]. Run готовит копию; save явно применяет результат.\nСначала сохраняйте файл в VS Code (Ctrl+S). Сеть нужна только pull/push.\n`;
const clean=(v:unknown)=>String(v).replace(/[\x00-\x1f\x7f-\x9f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const sqlError=(error:unknown)=>{const original=error instanceof Error?error.message:String(error);return `SQLite: ${original}\n${explainSqlError(original)}`;};
export function renderTables(tables:import('../src/engines/types').TableResult[]){
  return tables.map((t,i)=>{
    const rows=t.values.map(r=>r.map(v=>v===null?'NULL':v instanceof Uint8Array?`BLOB[${v.length}]`:clean(v)));
    const widths=t.columns.map((c,j)=>Math.min(60,Math.max(c.length,...rows.map(r=>r[j]?.length??0))));
    const row=(r:string[])=>r.map((v,j)=>(v.length>widths[j]?v.slice(0,widths[j]-1)+'…':v).padEnd(widths[j])).join(' | ');
    return `Таблица ${i+1} · ${rows.length} строк\n${row(t.columns)}\n${widths.map(w=>'-'.repeat(w)).join('-+-')}\n${rows.map(row).join('\n')}`;
  }).join('\n\n');
}
function assignment(id:string){const a=assignments.find(a=>a.id===id);if(!a)throw new Error('Неизвестное задание. Используйте list.');return a;}
function original(root:string,id:string){
  const version=assignment(id).dataset.version,record=version===1?'original':`original-v${version}`;
  const rel=`.null-local/original/workforce-v${version}.sqlite`,file=safeFile(root,rel);
  if(fs.existsSync(file)){
    const bytes=fs.readFileSync(file),meta=localJson<{hash:string}|null>(root,record,null);
    if(!meta||sha(bytes)!==meta.hash)throw new Error('Исходная SQLite-копия изменена. Сохраните её вне original и удалите повреждённый файл; CLI восстановит его из общего seed.');
    return bytes;
  }
  const bytes=native({code:'',seedSql:seedSql(0,version)}).database;atomic(root,rel,bytes);saveLocal(root,record,{hash:sha(bytes),datasetVersion:version});fs.chmodSync(file,0o444);return bytes;
}
async function ensureDraft(root:string,id:string,w:Workspace){
  const a=assignment(id);w.state.selectedId=id;if(w.state.selectedPython)w.state.lastLanguage='sql';
  w.state.drafts[id]??={code:a.starter,notes:'',hints:0,revealed:false,passed:false,assisted:false};
}
async function addDatabase(w:Workspace,id:string,bytes:Uint8Array){
  if(bytes.length>2_000_000)return false;
  const hash=sha(bytes),key=`${id}/${hash}`,next=structuredClone(w.state);next.databases??={};next.databaseHeads??={};
  next.databases[key]??={assignmentId:id,hash,data:toBase64(bytes),createdAt:new Date().toISOString()};next.databaseHeads[id]=key;
  try{validateState(next);}catch{return false;}
  await verifyDatabases(next);w.state=next;return true;
}
function record(w:Workspace,id:string,code:string,kind:string,message:string){const attempt:Attempt={uid:randomUUID(),id,time:new Date().toISOString(),code,kind,message};w.state.history.unshift(attempt);}
async function recover(root:string){
  const journal=localJson<{before:ReturnType<typeof makeBackup>;target:ReturnType<typeof makeBackup>}|null>(root,'journal',null);if(!journal)throw new Error('Незавершённая запись не найдена.');
  const before=parseBackup(JSON.stringify(journal.before)),target=parseBackup(JSON.stringify(journal.target)),currentFiles=readFiles(root);let current:Workspace;
  try{current=await decodeWorkspace(currentFiles);}catch{
    current={state:structuredClone(before.state),copies:structuredClone(before.conflicts)};
    if(before.state.sandboxes||target.state.sandboxes){current.state.sandboxes={...structuredClone(before.state.sandboxes),...structuredClone(target.state.sandboxes)};for(const [id,box]of Object.entries(current.state.sandboxes)){const previous=before.state.sandboxes?.[id];box.queries={...previous?.queries,...box.queries};const code=currentFiles[`solutions/sandbox/${id}/current.sql`]?.content;if(code!==undefined)box.code=code;const python=currentFiles[`solutions/sandbox/${id}/current.py`]?.content;if(python!==undefined)box.pythonCode=python;for(const [key,q]of Object.entries(box.queries)){const text=currentFiles[`solutions/sandbox/${id}/${key}.sql`]?.content;if(text!==undefined)q.code=text;}}if(target.state.selectedSandbox)current.state.selectedSandbox=target.state.selectedSandbox;}
    for(const a of [...assignments,...pythonAssignments]){const code=currentFiles[a.id.startsWith('py-')?`solutions/python/${a.id}.py`:`solutions/sql/${a.id}.sql`]?.content;if(code!==undefined)current.state.drafts[a.id]={...(current.state.drafts[a.id]??{hints:0,revealed:false,notes:''}),code,notes:currentFiles[`notes/${a.id}.md`]?.content??current.state.drafts[a.id]?.notes??'',passed:false};}
  }
  const intended=await mergeWorkspaces({state:before.state,copies:before.conflicts},current,{state:target.state,copies:target.conflicts});
  const merged=await mergeWorkspaces(blankWorkspace(),{state:before.state,copies:before.conflicts},intended);
  // Preserve raw partial files before recovery, even if their metadata is invalid.
  saveLocal(root,'recovery-raw-'+randomUUID(),currentFiles);
  saveLocal(root,'recovery-journal-'+randomUUID(),journal);
  await writeWorkspace(root,merged,currentFiles,true,current);return 'Восстановление выполнено; исходный и текущий код сохранены, возможные варианты — в конфликтах.';
}
export async function executeCommand(command:string,position:string|undefined,o:Options):Promise<{text:string;code?:number}>{
  const root=path.resolve(o.workspace);assertPrivateLocation(root);
  const release=lock(root);
  try {
    const pendingJournal=fs.existsSync(safeFile(root,'.null-local/journal.json'));
    if(command==='restore'&&o.recover)return {text:await recover(root)};
    if(pendingJournal&&command!=='status'&&command!=='backup')throw new Error('Запись была прервана. Выполните restore --recover; снимки сохранены в .null-local/backups.');
    if(command==='status'){
      if(pendingJournal)return {text:'Обнаружена прерванная запись: restore --recover. Резервные снимки сохранены.',code:1};
      const w=await readWorkspace(root),cp=localJson<any>(root,'checkpoint',null),current=await encodeWorkspace(w),base=cp?await encodeWorkspace(cp.workspace):{};
      const count=Object.keys(current).filter(p=>stable(current[p])!==stable(base[p])).length;
      const runner=native({code:'SELECT sqlite_version() AS version;'});
      return {text:`CLI ${currentRelease.version} · workspace v1 · backup v2\nWorkspace: ${root}\nУрок: ${w.state.selectedId}${w.state.selectedPython?"\nPython: "+w.state.selectedPython:""}\nЧерновиков: ${Object.keys(w.state.drafts).length}; попыток: ${w.state.history.length}; конфликтов: ${w.copies.length}\n${w.copies.map(c=>`Копия ${c.id}: ${Object.keys(c.value.drafts).join(', ')}`).join('\n')}\nSQLite локально: ${runner.engineVersion}; Python ${runner.pythonVersion}; Node ${process.versions.node}; runner: 1\nНесинхронизированных файлов: ${count}\nПоследний pull: ${cp?.lastPull??'нет'}\nПоследний push: ${cp?.lastPush??'нет'}\nПостоянные токены в workspace не хранятся.`};
    }
    if(command==='list')return {text:courseModules.filter(m=>m.assignmentIds.length).map(m=>`Модуль ${m.id}: ${m.title}\n`+assignmentsFor(m).map(a=>`${a.id} · ${a.title}`).join('\n')).join('\n\n')};
    if(command==='backup'&&pendingJournal){const journal=localJson<any>(root,'journal',null),out=o.output?path.resolve(o.output):safeFile(root,`.null-local/backups/null-before-interruption-${Date.now()}.json`);if(fs.existsSync(out))throw new Error('Backup уже существует.');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(journal.before),{flag:'wx'});return {text:`Снимок до прерванной записи: ${out}. Для текущих правок используйте restore --recover.`};}
    if(command==='pull'||command==='push'){
      const stored=localJson<SyncConfig|null>(root,'config',null),config=o.repo?parseRemote(o.repo,o.branch??stored?.branch??'main'):(stored&&o.branch?{...stored,branch:o.branch}:stored);
      if(!config)throw new Error('Первый pull требует --repo https://github.com/OWNER/null-progress.git.');
      if(stored&&stable(stored)!==stable(config))throw new Error('Для другого репозитория/ветки используйте отдельную папку workspace.');
      const result=await syncWorkspace(root,new GitStore(root,config),command==='push');saveLocal(root,'config',config);
      return {text:`${command==='push'?'Отправка':'Получение'} завершено. HEAD ${result.head.slice(0,12)}. Текстовых конфликтных версий: ${result.copies}. ${result.pending?'Есть локальные изменения для следующего push.':'Данные согласованы.'}`};
    }
    const files=readFiles(root),w=await decodeWorkspace(files),id=command==='restore'||command==='resolve'?w.state.selectedId:(position??w.state.selectedId);
    if(command.startsWith('py-'))return await pythonCommand(root,w,files,command,position,o);
    if(command.startsWith('sandbox-py-'))return await pythonSandboxCommand(root,w,files,command,position,o);
    if(command.startsWith('sandbox-'))return await sandboxCommand(root,w,files,command,position,o);
    if(command==='refresh'){prepareMaterials(root,w.state.selectedId,o.tool);if(w.state.selectedPython)pythonMaterials(root,w.state.selectedPython,o.tool);return {text:'Материалы и задачи VS Code обновлены. SQL и прогресс не изменены.'};}
    if(command==='backup'){
      const backup=pendingJournal?localJson<any>(root,'journal',null).before:makeBackup(w.state,w.copies);
      const output=o.output?path.resolve(o.output):safeFile(root,`.null-local/backups/null-backup-${Date.now()}.json`);
      if(fs.existsSync(output))throw new Error('Файл backup уже существует; укажите новое имя.');fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(backup),{flag:'wx'});return {text:`Резервная копия: ${output}`};
    }
    if(command==='restore'){
      if(!position)throw new Error('Укажите JSON-файл резервной копии.');const input=path.resolve(position);if(fs.statSync(input).size>20_000_000)throw new Error('Backup больше 20 МБ.');const backup=parseBackup(fs.readFileSync(input,'utf8'));await verifyDatabases(backup.state);
      const merged=mergeStates(w.state,backup.state),copies=[...w.copies,...backup.conflicts];if(merged.conflicting.length)copies.push({id:randomUUID(),createdAt:new Date().toISOString(),reason:'CLI: импорт конфликтной резервной копии',value:backup.state});
      await writeWorkspace(root,{state:merged.state,copies},files);return {text:`Копия объединена. Конфликтов: ${merged.conflicting.length}. Предыдущее состояние сохранено.`};
    }
    if(command==='resolve'){
      const copy=w.copies.find(c=>c.id===position);if(!copy)throw new Error('Не найдена конфликтная версия; её ID показан в status/open.');
      for(const [key,draft]of Object.entries(copy.value.drafts))w.state.drafts[key]=structuredClone(draft);
      if(copy.value.sandboxes){w.state.sandboxes={...w.state.sandboxes,...structuredClone(copy.value.sandboxes)};w.state.databases={...w.state.databases,...copy.value.databases};w.state.databaseHeads={...w.state.databaseHeads,...copy.value.databaseHeads};if(copy.value.selectedSandbox)w.state.selectedSandbox=copy.value.selectedSandbox;}
      await writeWorkspace(root,w,files);return {text:'Выбранная версия принята. Альтернативы и снимок прежнего состояния сохранены.'};
    }
    assignment(id);await ensureDraft(root,id,w);const workingRel=`.null-local/work/${id}.sqlite`,working=safeFile(root,workingRel);
    if(command==='open'||command==='reset'){
      const seed=original(root,id),key=w.state.databaseHeads?.[id];const bytes=o.saved&&key?fromBase64(w.state.databases![key].data):seed;
      if(o.saved&&!key)throw new Error('Для задания нет выбранной сохранённой SQLite-версии.');
      if(command==='reset'&&fs.existsSync(working))atomic(root,`.null-local/database-snapshots/${id}-${randomUUID()}.sqlite`,fs.readFileSync(working));
      if(command==='reset'||!fs.existsSync(working))atomic(root,workingRel,bytes);
      prepareMaterials(root,id,o.tool);await writeWorkspace(root,w,files);
      for(const copy of w.copies)if(copy.value.drafts[id]){atomic(root,`.null-local/conflicts/${copy.id}/${id}.sql`,copy.value.drafts[id].code);atomic(root,`.null-local/conflicts/${copy.id}/${id}.md`,copy.value.drafts[id].notes);}
      return {text:`${command==='reset'?'Рабочая база восстановлена; SQL и заметки сохранены.':'Задание подготовлено.'}\nУсловие: ${safeFile(root,`.null-local/lessons/${id}/assignment.md`)}\nSQL: ${safeFile(root,`solutions/sql/${id}.sql`)}\nБаза: ${working}\nОткройте ${safeFile(root,'NULL.code-workspace')} в VS Code → Терминал → Выполнить задачу → NULL.`};
    }
    let code=w.state.drafts[id].code;
    if(o.file){const absolute=path.resolve(root,o.file);if(!absolute.startsWith(root+path.sep)||!absolute.endsWith('.sql'))throw new Error('--file должен указывать на .sql внутри workspace.');safeFile(root,path.relative(root,absolute).replaceAll(path.sep,'/'));code=fs.readFileSync(absolute,'utf8');w.state.drafts[id].code=code;w.state.drafts[id].passed=false;}
    if(command==='run'){
      if(!fs.existsSync(working))atomic(root,workingRel,original(root,id));
      const query=o.schema?"SELECT name,type,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name;":code;
      let result:ReturnType<typeof native>;
      try{result=native({code:query,database:toBase64(fs.readFileSync(working))});}
      catch(error){record(w,id,code,'Ошибка выполнения',error instanceof Error?error.message:String(error));await writeWorkspace(root,w,files);return {text:sqlError(error),code:1};}
        if(o.schema)return {text:renderTables(result.tables)};
        atomic(root,workingRel,result.database);let shared=true;if(result.changed)shared=await addDatabase(w,id,result.database);
        record(w,id,code,'Выполнение',`Локальный SQLite ${result.engineVersion}: выполнено.${result.limited?' Показаны первые 500 строк.':''}`);await writeWorkspace(root,w,files);
        return {text:(result.tables.length?renderTables(result.tables):'Команды выполнены, результирующих таблиц нет.')+`\nSQLite ${result.engineVersion}. ${result.limited?'Вывод усечён до 500 строк. ':''}${!result.changed?'База не изменилась; попытка сохранена.':shared?'Рабочая копия сохранена; изменённая версия включена в общий workspace.':'Рабочая копия сохранена локально; превышен лимит синхронизации (2 МБ на версию / 6 МБ суммарно).'}`};
    }
    if(command==='check'){
      let result:ReturnType<typeof checkNative>;
      try{result=checkNative(id,code);}
      catch(error){w.state.drafts[id].passed=false;record(w,id,code,'Ошибка выполнения',error instanceof Error?error.message:String(error));await writeWorkspace(root,w,files);return {text:sqlError(error),code:1};}
        w.state.drafts[id].passed=result.passed;w.state.drafts[id].assisted=result.passed&&(w.state.drafts[id].hints>0||w.state.drafts[id].revealed);
        const proof={runnerVersion:1,assignmentVersion:assignment(id).version,datasetVersion:assignment(id).dataset.version,engine:'python-sqlite3',engineVersion:result.engineVersion,codeHash:sha(code),cases:result.cases,passed:result.passed};
        record(w,id,code,result.passed?'Успешная проверка':'Логическая ошибка',result.message+'\nNULL_CHECK_V1 '+stable(proof));await writeWorkspace(root,w,files);return {text:result.message+`\nSQLite ${result.engineVersion}. Общий прогресс сохранён; push отправит его в PWA.`,code:result.passed?0:2};
    }
    throw new Error('Неизвестная команда. Используйте --help.');
  }finally{release();}
}
