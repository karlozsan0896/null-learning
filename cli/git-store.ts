import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {decodeWorkspace,encodeWorkspace,fromBase64,isManagedPath,safePath,toBase64} from '../src/sync/codec';
import {validateConfig,HeadMovedError} from '../src/sync/github';
import type {SyncConfig,Workspace,FileMap} from '../src/sync/types';
import {safeFile} from './files';
export function parseRemote(url:string,branch='main'):SyncConfig {
  const match=/^https:\/\/github\.com\/([A-Za-z0-9-]+)\/null-progress(?:\.git)?\/?$/.exec(url);
  if(!match)throw new Error('Нужен HTTPS URL существующего private GitHub-репозитория OWNER/null-progress.git, без токена в адресе.');
  return validateConfig({owner:match[1],repo:'null-progress',branch});
}
function environment(extra:NodeJS.ProcessEnv={}){
  const env:NodeJS.ProcessEnv={...process.env,...extra,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'};
  for(const key of Object.keys(env))if(/^(GIT_TRACE|GIT_CURL_VERBOSE|GCM_TRACE)/.test(key))delete env[key];
  return env;
}
export async function verifyPrivate(config:SyncConfig,credential=()=>execFileSync('git',['credential','fill'],{input:`protocol=https\nhost=github.com\npath=${config.owner}/null-progress.git\n\n`,encoding:'utf8',windowsHide:true,timeout:20000,env:environment(),stdio:['pipe','pipe','pipe']})):Promise<number>{
  let token='';
  try {
    const credentials=credential();
    token=credentials.split(/\r?\n/).find(line=>line.startsWith('password='))?.slice(9)??'';
    if(!token||/\s/.test(token)||token.length>1024)throw new Error('credentials');
  }catch{throw new Error(`Нет авторизации GitHub для Git. Выполните в обычном терминале: git credential-manager github login --username ${config.owner} --device. Не записывайте токен в файлы.`);}
  try {
    const response=await fetch(`https://api.github.com/repos/${config.owner}/null-progress`,{headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${token}`,'X-GitHub-Api-Version':'2026-03-10'},redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw new Error(`Проверка GitHub отклонена (HTTP ${response.status}). Проверьте вход, доступ к private null-progress и сеть.`);
    const info=await response.json() as {id:number;private:boolean;visibility:string;full_name:string};
    if(info.private!==true||info.visibility!=='private'||info.full_name.toLowerCase()!==`${config.owner}/null-progress`.toLowerCase()||!Number.isSafeInteger(info.id))throw new Error('Передача запрещена: нужен именно приватный null-progress (public/internal не допускаются).');
    return info.id;
  }catch(error){if(error instanceof Error&&/^(Проверка|Передача)/.test(error.message))throw error;throw new Error('Не удалось проверить приватность через GitHub API. Сеть/авторизация недоступны; файлы остаются локально.');}
  finally{token='';}
}
export interface GitSnapshot {head:string;repoId:number;workspace:Workspace;files:FileMap}
export class GitStore {
  readonly dir:string;
  private remote:string;
  constructor(readonly root:string,readonly config:SyncConfig,private options:{verify?:(config:SyncConfig)=>Promise<number>;remote?:string}={}){
    validateConfig(config);this.dir=safeFile(root,'.null-local/git');this.remote=options.remote??`https://github.com/${config.owner}/null-progress.git`;
  }
  private git(args:string[],input?:string|Uint8Array,extra:NodeJS.ProcessEnv={}):Buffer {
    try{return execFileSync('git',['--git-dir',this.dir,...args],{input,windowsHide:true,timeout:45000,maxBuffer:24_000_000,env:environment(extra),stdio:['pipe','pipe','pipe']});}
    catch{throw new Error(`Git: операция ${args[0]} не выполнена. Проверьте сеть, авторизацию и права. Локальные данные не удалены; force push не используется.`);}
  }
  private async verify(){return (this.options.verify??verifyPrivate)(this.config);}
  private initialize(){
    if(!fs.existsSync(this.dir)){
      fs.mkdirSync(path.dirname(this.dir),{recursive:true});
      try{execFileSync('git',['init','--bare','--object-format=sha1',this.dir],{windowsHide:true,stdio:'pipe'});}catch{throw new Error('Не найден Git для Windows или не удалось создать локальный кеш.');}
      this.git(['remote','add','origin',this.remote]);
    }else if(this.git(['remote','get-url','origin']).toString().trim()!==this.remote)throw new Error('Источник Git-кеша отличается. Выберите отдельное учебное пространство.');
  }
  private filesAt(head:string):FileMap {
    const listing=this.git(['ls-tree','-rz',head]).toString('utf8').split('\0').filter(Boolean);
    if(listing.length>5000)throw new Error('Слишком большое Git-дерево.');
    const files:FileMap={};let total=0;
    for(const line of listing){
      const tab=line.indexOf('\t'),name=line.slice(tab+1),[mode,type,sha]=line.slice(0,tab).split(' ');
      if(!isManagedPath(name))continue;
      if(mode!=='100644'||type!=='blob'||!safePath(name))throw new Error('Недопустимый путь, symlink или тип файла в progress.');
      const size=Number(this.git(['cat-file','-s',sha]).toString());total+=size;
      if(size>4_000_000||total>16_000_000||Object.keys(files).length>=1500)throw new Error('Превышены лимиты файлов синхронизации.');
      const bytes=this.git(['cat-file','blob',sha]);files[name]=name.endsWith('.sqlite')?{content:toBase64(bytes),binary:true}:{content:new TextDecoder('utf-8',{fatal:true}).decode(bytes)};
    }return files;
  }
  async read():Promise<GitSnapshot>{
    const repoId=await this.verify();this.initialize();
    this.git(['fetch','--no-tags','origin',`refs/heads/${this.config.branch}:refs/remotes/origin/${this.config.branch}`]);
    const head=this.git(['rev-parse',`refs/remotes/origin/${this.config.branch}`]).toString().trim();
    const files=this.filesAt(head);return {head,repoId,files,workspace:await decodeWorkspace(files)};
  }
  private remoteHead(){return this.git(['ls-remote','origin',`refs/heads/${this.config.branch}`]).toString().trim().split(/\s/)[0];}
  async write(snapshot:GitSnapshot,workspace:Workspace):Promise<string>{
    if(await this.verify()!==snapshot.repoId)throw new Error('ID репозитория изменился. Обмен остановлен.');
    const files=await encodeWorkspace(workspace);
    const changes=Object.entries(files).filter(([name,file])=>snapshot.files[name]?.content!==file.content||!!snapshot.files[name]?.binary!==!!file.binary);
    if(!changes.length)return snapshot.head;
    const index=safeFile(this.root,`.null-local/index-${crypto.randomUUID()}`),env={GIT_INDEX_FILE:index};
    try {
      this.git(['read-tree',snapshot.head],undefined,env);
      let size=0;
      for(const [name,file]of changes){
        const bytes=file.binary?fromBase64(file.content):Buffer.from(file.content);size+=bytes.length;
        if(bytes.length>4_000_000||size>16_000_000)throw new Error('Превышен лимит пакета GitHub.');
        const sha=this.git(['hash-object','-w','--stdin'],bytes).toString().trim();
        this.git(['update-index','--add','--cacheinfo',`100644,${sha},${name}`],undefined,env);
      }
      const tree=this.git(['write-tree'],undefined,env).toString().trim();
      const commit=this.git(['-c','user.name=NULL CLI','-c','user.email=null-cli@localhost','commit-tree',tree,'-p',snapshot.head],'NULL CLI: пакет учебного прогресса\n').toString().trim();
      if(await this.verify()!==snapshot.repoId)throw new Error('Репозиторий изменился.');
      if(this.remoteHead()!==snapshot.head)throw new HeadMovedError();
      try{this.git(['push','origin',`${commit}:refs/heads/${this.config.branch}`]);}
      catch(error){if(this.remoteHead()!==snapshot.head)throw new HeadMovedError();throw error;}
      return commit;
    }finally{if(fs.existsSync(index))fs.unlinkSync(index);if(fs.existsSync(index+'.lock'))fs.unlinkSync(index+'.lock');}
  }
}
