import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
const BASE='https://karlozsan0896.github.io/null-learning/';
export const managed=['null-cli.mjs','engine.py','null.cmd','README.md','VSCODE-ACCEPTANCE.md','UPDATE-051.md','Update-NULL.ps1','update-cli.mjs','release.json'];
const sha=b=>createHash('sha256').update(b).digest('hex');
function inside(base,p){return p.startsWith(path.resolve(base)+path.sep);}
export function safeDirectory(p){
 let current=path.resolve(p);for(;;){try{if(fs.lstatSync(current).isSymbolicLink())throw Error('Ссылки/junction запрещены в путях обновления.');}catch(e){if(e.code!=='ENOENT')throw e;}const parent=path.dirname(current);if(parent===current)break;current=parent;}
 return path.resolve(p);
}
export function copyTree(source,destination){
 safeDirectory(source);safeDirectory(destination);if(inside(source,path.resolve(destination)))throw Error('Backup не должен быть внутри источника.');
 fs.mkdirSync(destination,{recursive:true});
 for(const item of fs.readdirSync(source,{withFileTypes:true})){
  if(item.isSymbolicLink())throw Error('Backup остановлен: найдена ссылка/junction.');
  if(item.name==='cli.lock'||item.name.endsWith('.lock'))continue;
  const from=path.join(source,item.name),to=path.join(destination,item.name);
  if(item.isDirectory())copyTree(from,to);else if(item.isFile())fs.copyFileSync(from,to);else throw Error('Необычный тип файла в workspace.');
 }
}
function atomic(file,bytes){safeDirectory(path.dirname(file));if(fs.existsSync(file)&&fs.lstatSync(file).isSymbolicLink())throw Error('Symlink запрещён.');const tmp=file+'.tmp-'+randomUUID();fs.writeFileSync(tmp,bytes,{flag:'wx'});fs.renameSync(tmp,file);}
function workspaceLock(root){
 const dir=path.join(root,'.null-local');fs.mkdirSync(dir,{recursive:true});safeDirectory(dir);const lock=path.join(dir,'cli.lock');
 if(fs.existsSync(lock)){const old=JSON.parse(fs.readFileSync(lock,'utf8'));try{process.kill(old.pid,0);throw Error('Закройте выполняющуюся задачу CLI и повторите.');}catch(e){if(e.code!=='ESRCH')throw e;}fs.unlinkSync(lock);}
 const fd=fs.openSync(lock,'wx');fs.writeFileSync(fd,JSON.stringify({pid:process.pid}));return()=>{fs.closeSync(fd);fs.unlinkSync(lock);};
}
export function backupInstallation(install,workspace){
 install=safeDirectory(install);workspace=safeDirectory(workspace);
 if(install===workspace||inside(install,workspace)||inside(workspace,install))throw Error('CLI и workspace должны быть отдельными папками.');
 const existingLock=path.join(workspace,'.null-local','cli.lock');
 const own=fs.existsSync(existingLock)&&JSON.parse(fs.readFileSync(existingLock,'utf8')).pid===process.pid;
 const unlock=own?()=>{}:workspaceLock(workspace);
 try{
 const root=path.join(path.dirname(install),'updater-backups');safeDirectory(root);if(inside(workspace,root))throw Error('Небезопасный путь backup.');
 const backup=path.join(root,new Date().toISOString().replaceAll(':','-')+'-'+randomUUID());fs.mkdirSync(backup,{recursive:true});
 function fingerprint(dir,prefix=''){const entries={};for(const item of fs.readdirSync(dir,{withFileTypes:true})){if(item.name.endsWith('.lock'))continue;if(item.isSymbolicLink())throw Error('Ссылка в workspace.');const from=path.join(dir,item.name),key=prefix+item.name;if(item.isDirectory())Object.assign(entries,fingerprint(from,key+'/'));else entries[key]=sha(fs.readFileSync(from));}return entries;}
 const before=fingerprint(workspace);copyTree(workspace,path.join(backup,'workspace'));const stable=o=>JSON.stringify(Object.entries(o).sort(([a],[b])=>a.localeCompare(b)));
 if(stable(before)!==stable(fingerprint(workspace))||stable(before)!==stable(fingerprint(path.join(backup,'workspace'))))throw Error('Файлы менялись во время backup. Сохраните SQL и повторите обновление.');
 const files={};fs.mkdirSync(path.join(backup,'cli'));
 for(const name of managed){const f=path.join(install,name);if(fs.existsSync(f)){if(fs.lstatSync(f).isSymbolicLink())throw Error('Ссылка в CLI.');const bytes=fs.readFileSync(f);files[name]=sha(bytes);fs.writeFileSync(path.join(backup,'cli',name),bytes);}}
 fs.writeFileSync(path.join(backup,'index.json'),JSON.stringify({install,workspace,files}));return backup;
 }finally{unlock();}
}
export function restoreInstallation(install,backup){
 install=safeDirectory(install);backup=safeDirectory(backup);const allowed=path.join(path.dirname(install),'updater-backups');if(!inside(allowed,backup))throw Error('Backup вне каталога обновлений.');
 const index=JSON.parse(fs.readFileSync(path.join(backup,'index.json'),'utf8'));if(index.install!==install||Object.keys(index.files).some(n=>!managed.includes(n)))throw Error('Некорректный индекс backup.');
 for(const [name,hash] of Object.entries(index.files))if(sha(fs.readFileSync(path.join(backup,'cli',name)))!==hash)throw Error('Backup повреждён.');
 for(const name of managed){const dest=path.join(install,name);if(index.files[name])atomic(dest,fs.readFileSync(path.join(backup,'cli',name)));else if(fs.existsSync(dest)){if(fs.lstatSync(dest).isSymbolicLink())throw Error('Ссылка в CLI.');fs.unlinkSync(dest);}}
 // Personal data are deliberately never rolled back automatically.
 return index;
}
export function validateManifest(m){
 if(m?.app!=='NULL'||!/^\d+\.\d+\.\d+$/.test(m.version)||!/^[a-f0-9]{40}$/.test(m.build)||!m.formats||m.formats.workspace!==1||m.formats.backup!==2||m.formats.indexedDB!==3||m.formats.runner!==1||!m.assignments||Object.keys(m.assignments).length>1000||Object.entries(m.assignments).some(([id,v])=>!/^sql-\d{3}$/.test(id)||!Number.isInteger(v)||v<1))throw Error('Несовместимые сведения о выпуске. Данные не изменены.');
 if(!Array.isArray(m.cli)||m.cli.length!==managed.length-1||new Set(m.cli.map(f=>f.name)).size!==m.cli.length||m.cli.some(f=>!managed.includes(f.name)||f.name==='release.json'||!/^[a-f0-9]{64}$/.test(f.sha256)||!Number.isSafeInteger(f.size)||f.size<1||f.size>2_000_000))throw Error('Некорректный пакет CLI.');return m;
}
async function download(url,limit,fetcher){const r=await fetcher(url,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error(`Обновление недоступно (HTTP ${r.status}). Текущая версия сохранена.`);if(Number(r.headers.get('content-length'))>limit)throw Error('Слишком большой файл обновления.');const chunks=[];let total=0;for await(const chunk of r.body){total+=chunk.length;if(total>limit)throw Error('Лимит загрузки превышен.');chunks.push(chunk);}return Buffer.concat(chunks);}
function probe(cli,workspace,command){const env={};for(const key of ['PATH','SystemRoot','WINDIR','TEMP','TMP','NULL_PYTHON'])if(process.env[key])env[key]=process.env[key];const result=spawnSync(process.execPath,[cli,'--workspace',workspace,command],{encoding:'utf8',timeout:30000,windowsHide:true,env,maxBuffer:1_000_000});if(result.status!==0)throw Error('Новая CLI не прочитала workspace или не запустила SQLite. Установка отменена.');}
async function performUpdate({install,workspace,check=false,rollback=false,fetcher=fetch,base=BASE,probeCli=probe,log=console.log}){
 install=safeDirectory(install);workspace=safeDirectory(workspace);if(!fs.existsSync(install)||!fs.existsSync(workspace))throw Error('Нужны существующие папки CLI и workspace.');
 const journal=path.join(install,'.update-journal.json'),stateFile=path.join(install,'.update-state.json');
 if(fs.existsSync(journal)){const j=JSON.parse(fs.readFileSync(journal,'utf8'));restoreInstallation(install,j.backup);fs.unlinkSync(journal);log('Восстановлена CLI после прерванного обновления.');}
 if(rollback){const state=JSON.parse(fs.readFileSync(stateFile,'utf8'));const release=workspaceLock(workspace);try{const snapshot=backupInstallation(install,workspace);probeCli(path.join(state.backup,'cli','null-cli.mjs'),path.join(snapshot,'workspace'),'status');restoreInstallation(install,state.backup);log('Предыдущая CLI восстановлена; личные данные не заменены.');}finally{release();}return;}
 const manifest=validateManifest(JSON.parse((await download(new URL('version.json',base),500_000,fetcher)).toString('utf8')));
 const current=fs.existsSync(path.join(install,'release.json'))?JSON.parse(fs.readFileSync(path.join(install,'release.json'),'utf8')):null;
 if(current?.capabilities?.sandbox===1&&manifest.capabilities?.sandbox!==1)throw Error('Выпуск не поддерживает текущую SQL-песочницу; откат через обновление заблокирован.');
 const same=current?.build===manifest.build&&manifest.cli.every(f=>fs.existsSync(path.join(install,f.name))&&sha(fs.readFileSync(path.join(install,f.name)))===f.sha256);
 if(same){log(`CLI ${manifest.version}: актуальна.`);return {manifest,changed:false};}
 log(`Доступно обновление CLI ${manifest.version}. Сначала обновите PWA на Android и Windows; старые клиенты не знают новые задания.`);
 if(check)return {manifest,changed:true};
 const release=workspaceLock(workspace);let backup;
 try{
  backup=backupInstallation(install,workspace);log('Резервная копия: '+backup);const stage=path.join(backup,'stage');fs.mkdirSync(stage);
  for(const file of manifest.cli){const bytes=await download(new URL('cli/'+file.name,base),2_000_000,fetcher);if(bytes.length!==file.size||sha(bytes)!==file.sha256)throw Error('Хеш/размер CLI не совпал. Установка отменена.');fs.writeFileSync(path.join(stage,file.name),bytes);}
  probeCli(path.join(stage,'null-cli.mjs'),path.join(backup,'workspace'),'status');
  atomic(journal,JSON.stringify({backup}));
  try{for(const file of manifest.cli)atomic(path.join(install,file.name),fs.readFileSync(path.join(stage,file.name)));atomic(path.join(install,'release.json'),JSON.stringify(manifest));atomic(stateFile,JSON.stringify({backup,build:manifest.build,version:manifest.version}));fs.unlinkSync(journal);}
  catch(error){restoreInstallation(install,backup);if(fs.existsSync(journal))fs.unlinkSync(journal);throw error;}
 }finally{release();}
 try{probeCli(path.join(install,'null-cli.mjs'),workspace,'refresh');}catch{log('CLI установлена; автоматическое обновление материалов VS Code не удалось. Выполните open после проверки tasks.json. SQL и заметки сохранены.');}
 log(`Установлена CLI ${manifest.version}. Workspace и авторизация GCM сохранены.`);return {manifest,changed:true,backup};
}
export async function updateCli(options){
 const install=safeDirectory(options.install),file=path.join(install,'.update.lock');
 if(fs.existsSync(file)){const old=JSON.parse(fs.readFileSync(file,'utf8'));try{process.kill(old.pid,0);throw Error('Обновление CLI уже выполняется.');}catch(e){if(e.code!=='ESRCH')throw e;}fs.unlinkSync(file);}
 const fd=fs.openSync(file,'wx');fs.writeFileSync(fd,JSON.stringify({pid:process.pid}));
 try{return await performUpdate(options);}finally{fs.closeSync(fd);fs.unlinkSync(file);}
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 try{const args=process.argv.slice(2);const get=k=>args[args.indexOf(k)+1];if(!args.includes('--install')||!args.includes('--workspace'))throw Error('Нужны --install и --workspace.');await updateCli({install:get('--install'),workspace:get('--workspace'),check:args.includes('--check'),rollback:args.includes('--rollback')});}catch(e){console.error('NULL: '+e.message);process.exitCode=1;}
}
