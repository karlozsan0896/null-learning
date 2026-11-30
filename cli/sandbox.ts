import fs from 'node:fs';import path from 'node:path';import {randomUUID} from 'node:crypto';
import {native} from './native';import {atomic,safeFile,sha,writeWorkspace} from './files';
import {prepareMaterials} from './materials';
import type {Options} from './commands';import type {FileMap,Workspace} from '../src/sync/types';
import {fromBase64,toBase64,verifyDatabases} from '../src/sync/codec';import {validateState} from '../src/storage/model';
import {csvSql,resultCsv} from '../src/sandbox/csv';
export async function sandboxCommand(root:string,w:Workspace,files:FileMap,command:string,position:string|undefined,o:Options){
 if(command==='sandbox-list')return {text:Object.entries(w.state.sandboxes??{}).map(([id,s])=>id+' · '+s.name).join('\n')||'Пространств пока нет: sandbox-new ИМЯ.'};
 if(command==='sandbox-new'){const id='sandbox-'+randomUUID();w.state.sandboxes??={};w.state.sandboxes[id]={name:position?.trim()||'Моя база',code:'-- Независимая SQLite. Успешные изменения сохраняются.\n',queries:{}};w.state.selectedSandbox=id;validateState(w.state);await writeWorkspace(root,w,files);prepareMaterials(root,w.state.selectedId,o.tool);return {text:'Создано '+id+'\nSQL: '+safeFile(root,`solutions/sandbox/${id}/current.sql`)};}
 const id=position??w.state.selectedSandbox,box=id?w.state.sandboxes?.[id]:undefined;if(!id||!box)throw Error('Неизвестное пространство. Выполните sandbox-list или sandbox-new ИМЯ.');
 const head=w.state.databaseHeads?.[id],db=head?w.state.databases?.[head]:undefined;
 const request={finishAll:true,seedSql:'PRAGMA user_version=1;',database:db?.data};
 if(command==='sandbox-open'){
  const data=db?fromBase64(db.data):native({...request,code:''}).database,relative=`.null-local/sandbox/${id}/${sha(data)}.sqlite`,file=safeFile(root,relative);
  if(fs.existsSync(file)&&sha(fs.readFileSync(file))!==sha(data))throw Error('Локальная SQLite-копия изменена; сохраните её отдельно.');if(!fs.existsSync(file))atomic(root,relative,data);
  w.state.selectedSandbox=id;await writeWorkspace(root,w,files);prepareMaterials(root,w.state.selectedId,o.tool);return {text:`SQL: ${safeFile(root,`solutions/sandbox/${id}/current.sql`)}\nSQLite-копия для просмотра: ${file}\nИзменяйте SQL и используйте задачу NULL: Песочница выполнить. Прямые изменения копии импортируются явно.`};
 }
 if(command==='sandbox-export'){if(!o.output)throw Error('Укажите --output для SQLite.');const out=path.resolve(o.output);if(fs.existsSync(out))throw Error('Файл уже существует. Выберите другое имя.');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,db?fromBase64(db.data):native({...request,code:''}).database,{flag:'wx'});return {text:'Экспорт SQLite: '+out};}
 let result;
 if(command==='sandbox-import'){
  if(!o.file)throw Error('Укажите --file SQLite.');if(fs.statSync(path.resolve(o.file)).size>2_000_000)throw Error('SQLite превышает 2 МБ.');const bytes=fs.readFileSync(path.resolve(o.file));if(bytes.length>2_000_000)throw Error('SQLite превышает 2 МБ.');result=native({code:'PRAGMA quick_check;',database:toBase64(bytes)});if(result.tables[0]?.values[0]?.[0]!=='ok')throw Error('SQLite quick_check не прошла.');
 }else if(command==='sandbox-csv'){
  if(!o.file||!o.table)throw Error('Укажите --file CSV и --table новое_имя.');if(fs.statSync(path.resolve(o.file)).size>40000)throw Error('CSV превышает 40 КБ.');const bytes=fs.readFileSync(path.resolve(o.file));if(bytes.length>40000)throw Error('CSV превышает 40 КБ.');result=native({...request,code:csvSql(new TextDecoder('utf-8',{fatal:true}).decode(bytes),o.table,o.nulls)});
 }else if(command==='sandbox-run'){
  if(o.output&&fs.existsSync(path.resolve(o.output)))throw Error('Файл CSV уже существует.');
  const code=o.schema?"SELECT name,type,sql FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name;":box.code;
  result=native({...request,code});if(o.schema)return {text:JSON.stringify(result.tables,null,2)};
 }else throw Error('Неизвестная команда песочницы.');
 if(result.database.length>2_000_000)throw Error('Результирующая база больше 2 МБ. Предыдущая версия не заменена.');
 const hash=sha(result.database),key=id+'/'+hash;w.state.databases??={};w.state.databases[key]??={assignmentId:id,hash,data:toBase64(result.database),createdAt:new Date().toISOString()};w.state.databaseHeads={...w.state.databaseHeads,[id]:key};w.state.selectedSandbox=id;
 validateState(w.state);await verifyDatabases(w.state);await writeWorkspace(root,w,files);
 if(o.output&&result.tables.length){const out=path.resolve(o.output);fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,resultCsv(result.tables.at(-1)!),{flag:'wx'});}
 return {text:JSON.stringify(result.tables,null,2)+(result.limited?'\nПоказаны первые 500 строк; остальные команды SQL-пакета выполнены.':'')+'\nБаза песочницы сохранена. GitHub push передаст её PWA; учебная база не изменена.'};
}
