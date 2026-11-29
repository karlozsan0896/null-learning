import { fromBase64, isManagedPath, safePath, toBase64 } from './codec';
import type { FileMap, SyncConfig } from './types';
export class GitHubError extends Error {
  constructor(message:string,readonly status=0,readonly retryAfterMs=0){super(message);}
}
export class HeadMovedError extends Error {constructor(){super('Ветка изменилась во время обмена. Изменения будут получены и объединены повторно.');}}
export function validateConfig(input:SyncConfig):SyncConfig {
  const config={owner:input.owner.trim(),repo:input.repo.trim(),branch:input.branch.trim()};
  if(!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(config.owner))throw new Error('Укажите корректное имя владельца GitHub.');
  if(config.repo!=='null-progress')throw new Error('Для личного прогресса разрешён только приватный репозиторий null-progress.');
  if(!config.branch||config.branch.length>100||/[^A-Za-z0-9_./-]/.test(config.branch)||config.branch.includes('..')||config.branch.includes('//')||config.branch.split('/').some(p=>!p||p.startsWith('.')||p.endsWith('.')||p.endsWith('.lock'))||config.branch.startsWith('-'))throw new Error('Некорректное имя ветки GitHub.');
  return config;
}
export interface RepositoryInfo {id:number;private:boolean;visibility:string;full_name:string;default_branch:string}
export interface RemoteSnapshot {head:string;tree:string;files:FileMap;repoId:number}
function requireSha(value:unknown):asserts value is string {if(typeof value!=='string'||!/^[a-f0-9]{40}$/.test(value))throw new GitHubError('GitHub вернул некорректный идентификатор Git-объекта.');}
export class GitHubTransport {
  readonly config:SyncConfig;
  private token:string;
  private abort=new AbortController();
  private cached?:RemoteSnapshot;
  private blobs=new Map<string,Uint8Array>();
  constructor(config:SyncConfig,token:string,private fetcher:typeof fetch=fetch) {
    this.config=validateConfig(config);
    if(!/^github_pat_[A-Za-z0-9_]+$/.test(token))throw new Error('Нужен fine-grained PAT (начинается с github_pat_). Токен хранится только в памяти.');
    this.token=token;
  }
  disconnect(){this.token='';this.abort.abort();}
  private get prefix(){return `/repos/${encodeURIComponent(this.config.owner)}/${encodeURIComponent(this.config.repo)}`;}
  private async request<T>(path:string,method='GET',body?:unknown):Promise<T> {
    if(!this.token||this.abort.signal.aborted)throw new GitHubError('Синхронизация отключена.');
    const controller=new AbortController();const cancel=()=>controller.abort();this.abort.signal.addEventListener('abort',cancel,{once:true});
    const timer=setTimeout(()=>controller.abort(),20000);
    try {
      const send=this.fetcher;
      const response=await send('https://api.github.com'+this.prefix+path,{method,redirect:'error',credentials:'omit',cache:'no-store',signal:controller.signal,headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${this.token}`,'X-GitHub-Api-Version':'2026-03-10',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
      if(!response.ok) {
        let secondary=false;
        if(response.status===403){try{const hint=await response.text();secondary=hint.length<10000&&hint.toLowerCase().includes('secondary rate limit');}catch{/* Не выводим тело ошибки и не включаем его в журнал. */}}
        const retry=Number(response.headers.get('Retry-After'))*1000;
        const reset=Number(response.headers.get('X-RateLimit-Reset'))*1000-Date.now();
        const limited=response.status===429||(response.status===403&&(response.headers.get('X-RateLimit-Remaining')==='0'||response.headers.has('Retry-After')||secondary));
        if(limited)throw new GitHubError('GitHub ограничил частоту запросов. Данные сохранены локально; повтор будет отложен.',response.status,Math.min(86400000,Math.max(60000,retry||reset||60000)));
        if(response.status===401)throw new GitHubError('Токен недействителен или истёк. Введите новый fine-grained PAT.',401);
        if(response.status===403)throw new GitHubError('Недостаточно прав GitHub. Нужны Contents: Read and write для null-progress; проверьте также правила ветки и разрешение организации.',403);
        if(response.status===404)throw new GitHubError('Репозиторий, ветка или файл не найден либо токен не имеет доступа. Инициализируйте приватный null-progress файлом README и проверьте ветку.',404);
        if(response.status===409||response.status===422)throw new GitHubError('GitHub отклонил изменение. Возможны конкурентный коммит, пустая ветка или ограничение репозитория.',response.status);
        throw new GitHubError(response.status>=500?'GitHub временно недоступен. Локальные данные и очередь сохранены.':`Запрос GitHub отклонён (HTTP ${response.status}).`,response.status);
      }
      const text=await response.text();if(text.length>30_000_000)throw new GitHubError('Ответ GitHub превышает безопасный лимит.');
      try{return JSON.parse(text) as T;}catch{throw new GitHubError('GitHub вернул некорректный ответ.');}
    }catch(error){
      if(error instanceof GitHubError)throw error;
      // Never echo fetch errors, headers, response bodies or credential-bearing URLs.
      throw new GitHubError(this.abort.signal.aborted?'Синхронизация отключена.':'Сетевая ошибка или таймаут GitHub. Изменения остаются локально.');
    }finally{clearTimeout(timer);this.abort.signal.removeEventListener('abort',cancel);}
  }
  async check():Promise<RepositoryInfo> {
    const repo=await this.request<RepositoryInfo>('');
    if(repo.private!==true||repo.visibility!=='private')throw new GitHubError('ОТПРАВКА ЗАПРЕЩЕНА: репозиторий null-progress должен быть приватным (visibility: private).');
    if(!Number.isSafeInteger(repo.id)||repo.full_name?.toLowerCase()!==`${this.config.owner}/${this.config.repo}`.toLowerCase())throw new GitHubError('Идентификатор репозитория не совпал с настройками.');
    return repo;
  }
  private async ref():Promise<string> {
    const result=await this.request<{object:{sha:string}}>(`/git/ref/heads/${this.config.branch.split('/').map(encodeURIComponent).join('/')}`);
    if(!/^[a-f0-9]{40}$/.test(result.object?.sha))throw new GitHubError('Некорректная ссылка ветки.');
    return result.object.sha;
  }
  async read():Promise<RemoteSnapshot> {
    const repo=await this.check(),head=await this.ref();
    if(this.cached?.head===head&&this.cached.repoId===repo.id)return this.cached;
    const commit=await this.request<{tree:{sha:string}}>(`/git/commits/${head}`);
    requireSha(commit.tree?.sha);
    const tree=await this.request<{truncated:boolean;tree:{path:string;type:string;mode:string;sha:string;size?:number}[]}>(`/git/trees/${commit.tree.sha}?recursive=1`);
    if(tree.truncated||!Array.isArray(tree.tree)||tree.tree.length>5000)throw new GitHubError('Дерево репозитория слишком велико или усечено. Обмен остановлен без записи.');
    const entries=tree.tree.filter(e=>e.type!=='tree'&&isManagedPath(e.path));
    if(entries.length>1500)throw new GitHubError('Слишком много файлов прогресса (лимит 1500).');
    let total=0;const files:FileMap={};
    for(const entry of entries) {
      if(!safePath(entry.path)||entry.type!=='blob'||entry.mode!=='100644'||!/^[a-f0-9]{40}$/.test(entry.sha)||!Number.isFinite(entry.size)||entry.size!>4_000_000)throw new GitHubError('Небезопасный путь, тип или размер файла прогресса.');
      total+=entry.size!;if(total>16_000_000)throw new GitHubError('Рабочее пространство больше 16 МБ. Используйте ручной экспорт крупных файлов.');
      let bytes=this.blobs.get(entry.sha);
      if(!bytes){
        const blob=await this.request<{encoding:string;content:string}>(`/git/blobs/${entry.sha}`);
        if(blob.encoding!=='base64'||typeof blob.content!=='string')throw new GitHubError('Неподдерживаемый формат Git blob.');
        bytes=fromBase64(blob.content.replace(/\s/g,''));this.blobs.set(entry.sha,bytes);
      }
      if(bytes.byteLength!==entry.size)throw new GitHubError('Размер Git blob не совпал.');
      files[entry.path]=entry.path.endsWith('.sqlite')?{content:toBase64(bytes),binary:true}:{content:new TextDecoder('utf-8',{fatal:true}).decode(bytes)};
    }
    return this.cached={head,tree:commit.tree.sha,files,repoId:repo.id};
  }
  async write(remote:RemoteSnapshot,files:FileMap):Promise<string> {
    if((await this.check()).id!==remote.repoId)throw new GitHubError('Репозиторий был заменён. Обмен остановлен.');
    const changes=Object.entries(files).filter(([path,file])=>!remote.files[path]||file.content!==remote.files[path].content||!!file.binary!==!!remote.files[path].binary);
    if(!changes.length)return remote.head;
    if(changes.length>1500)throw new GitHubError('Слишком большой пакет изменений.');
    let bytes=0;
    for(const [path,file]of changes) {
      if(!safePath(path)||!isManagedPath(path))throw new GitHubError('Небезопасный путь отправки.');
      const size=file.binary?fromBase64(file.content).length:new TextEncoder().encode(file.content).length;
      bytes+=size;if(size>4_000_000||bytes>16_000_000)throw new GitHubError('Пакет превышает лимит 4 МБ на файл / 16 МБ суммарно.');
    }
    const treeEntries:({path:string;mode:'100644';type:'blob'}&({sha:string}|{content:string}))[]=[];
    for(const [path,file]of changes) {
      if(file.binary){const blob=await this.request<{sha:string}>('/git/blobs','POST',{content:file.content,encoding:'base64'});requireSha(blob.sha);treeEntries.push({path,mode:'100644',type:'blob',sha:blob.sha});}
      else treeEntries.push({path,mode:'100644',type:'blob',content:file.content});
    }
    const tree=await this.request<{sha:string}>('/git/trees','POST',{base_tree:remote.tree,tree:treeEntries});
    requireSha(tree.sha);
    const commit=await this.request<{sha:string}>('/git/commits','POST',{message:'NULL: пакет локального прогресса',tree:tree.sha,parents:[remote.head]});
    requireSha(commit.sha);
    await this.check();
    if(await this.ref()!==remote.head)throw new HeadMovedError();
    try{await this.request(`/git/refs/heads/${this.config.branch.split('/').map(encodeURIComponent).join('/')}`,'PATCH',{sha:commit.sha,force:false});}
    catch(error){if(error instanceof GitHubError&&[409,422].includes(error.status))throw new HeadMovedError();throw error;}
    this.cached={...remote,head:commit.sha,tree:tree.sha,files:{...remote.files,...files}};
    return commit.sha;
  }
}
