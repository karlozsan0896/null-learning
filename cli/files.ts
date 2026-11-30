import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {decodeWorkspace,encodeWorkspace,fromBase64,isManagedPath,safePath,stable,toBase64} from '../src/sync/codec';
import {makeBackup} from '../src/storage/model';
import type {FileMap,Workspace} from '../src/sync/types';
export const sha=(bytes:string|Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
export class ConcurrentEdit extends Error {constructor(){super('Файлы изменились во время операции. Они не перезаписаны; повторите команду.');}}
export function safeFile(root:string,relative:string){
  if(!safePath(relative))throw new Error('Недопустимый относительный путь.');
  const base=path.resolve(root),full=path.resolve(base,relative);
  if(!full.startsWith(base+path.sep))throw new Error('Путь выходит за учебное пространство.');
  let cursor=base;
  for(const segment of relative.split('/')){
    cursor=path.join(cursor,segment);
    try{if(fs.lstatSync(cursor).isSymbolicLink())throw new Error('Ссылки/junction в рабочих путях не поддерживаются.');}
    catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
  }
  return full;
}
export function atomic(root:string,relative:string,bytes:string|Uint8Array){
  const dest=safeFile(root,relative);fs.mkdirSync(path.dirname(dest),{recursive:true});const tmp=dest+'.null-tmp-'+randomUUID();
  try{fs.writeFileSync(tmp,bytes,{flag:'wx'});fs.renameSync(tmp,dest);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
export function readFiles(root:string):FileMap {
  const result:FileMap={};let total=0;
  function walk(relative:string){
    const dir=safeFile(root,relative);
    if(!fs.existsSync(dir))return;
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      const rel=relative+'/'+entry.name,full=safeFile(root,rel);
      if(entry.isDirectory())walk(rel);
      else{const bytes=fs.readFileSync(full);total+=bytes.length;if(bytes.length>4_000_000||total>16_000_000||Object.keys(result).length>=1500)throw new Error('Рабочее пространство превышает лимиты синхронизации.');result[rel]=rel.endsWith('.sqlite')?{content:toBase64(bytes),binary:true}:{content:new TextDecoder('utf-8',{fatal:true}).decode(bytes)};}
    }
  }
  for(const dir of ['progress','solutions','assignments','databases','notes'])walk(dir);
  const manifest=safeFile(root,'workspace.json');if(fs.existsSync(manifest))result['workspace.json']={content:fs.readFileSync(manifest,'utf8')};
  return result;
}
export async function readWorkspace(root:string){return decodeWorkspace(readFiles(root));}
export function localJson<T>(root:string,name:string,fallback:T):T{const file=safeFile(root,`.null-local/${name}.json`);return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):fallback;}
export function saveLocal(root:string,name:string,data:unknown){atomic(root,`.null-local/${name}.json`,stable(data)+'\n');}
export function snapshot(root:string,workspace:Workspace,reason:string){
  const id=new Date().toISOString().replaceAll(':','-')+'-'+randomUUID();
  const file=`.null-local/backups/${id}.json`;atomic(root,file,JSON.stringify(makeBackup(workspace.state,workspace.copies)));
  saveLocal(root,'last-snapshot',{file,reason});return safeFile(root,file);
}
export async function writeWorkspace(root:string,workspace:Workspace,expected=readFiles(root),recover=false,recoveryBaseline?:Workspace){
  const journal=safeFile(root,'.null-local/journal.json');if(fs.existsSync(journal)&&!recover)throw new Error('Есть незавершённая запись. Сначала выполните restore --recover.');
  const desired=await encodeWorkspace(workspace);
  if(stable(readFiles(root))!==stable(expected))throw new ConcurrentEdit();
  const before=recoveryBaseline??await decodeWorkspace(expected);snapshot(root,before,'Перед изменением рабочего пространства');
  saveLocal(root,'journal',{before:makeBackup(before.state,before.copies),target:makeBackup(workspace.state,workspace.copies)});
  for(const [rel,file]of Object.entries(desired)){
    if(!isManagedPath(rel))throw new Error('Неуправляемый путь записи.');
    const dest=safeFile(root,rel),present=fs.existsSync(dest)?fs.readFileSync(dest):undefined;
    const old=expected[rel];const oldBytes=old?(old.binary?fromBase64(old.content):Buffer.from(old.content)):undefined;
    if(!!present!==!!oldBytes||(present&&oldBytes&&sha(present)!==sha(oldBytes)))throw new ConcurrentEdit();
    const bytes=file.binary?fromBase64(file.content):Buffer.from(file.content);
    if(!present||sha(present)!==sha(bytes))atomic(root,rel,bytes);
  }
  fs.unlinkSync(journal);
}
export function lock(root:string){
  fs.mkdirSync(root,{recursive:true});const file=safeFile(root,'.null-local/cli.lock');fs.mkdirSync(path.dirname(file),{recursive:true});
  if(fs.existsSync(file)){
    const old=JSON.parse(fs.readFileSync(file,'utf8'));let alive=true;try{process.kill(old.pid,0);}catch(e){if((e as NodeJS.ErrnoException).code==='ESRCH')alive=false;}
    if(alive)throw new Error('В этом пространстве уже работает CLI. Дождитесь завершения другой команды.');fs.unlinkSync(file);
  }
  const fd=fs.openSync(file,'wx');fs.writeFileSync(fd,JSON.stringify({pid:process.pid}));
  return ()=>{fs.closeSync(fd);if(fs.existsSync(file))fs.unlinkSync(file);};
}
export function assertPrivateLocation(root:string){
  let cursor=path.resolve(root);
  for(;;){
    if(fs.existsSync(path.join(cursor,'package.json'))){try{if(JSON.parse(fs.readFileSync(path.join(cursor,'package.json'),'utf8')).name==='null-learning')throw new Error('Личный workspace должен находиться вне публичного проекта null-learning.');}catch(e){if(e instanceof Error&&e.message.startsWith('Личный'))throw e;}}
    if(fs.existsSync(cursor)&&fs.lstatSync(cursor).isSymbolicLink())throw new Error('Workspace не должен находиться в ссылке/junction.');
    const parent=path.dirname(cursor);if(parent===cursor)break;cursor=parent;
  }
}
