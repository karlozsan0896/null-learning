import { emptyState, validateState, type LearningState, type SavedCopy, type Snapshot } from './model';
import type { Checkpoint, OutboxEntry, SyncConfig } from '../sync/types';
export const DB_NAME='null-learning';
export const DB_VERSION=3;
const stores=['state','meta','outbox','conflicts','backups','sync'] as const;
export interface CommitOptions {backup?:LearningState;copies?:SavedCopy[];checkpoint?:Checkpoint;acknowledged?:string[];enqueue?:boolean}
const clone=<T,>(v:T):T=>structuredClone(v);
export class ConflictError extends Error {constructor(){super('Данные изменены в другой вкладке. Обе версии сохранены в разделе «Локальные данные». Экспортируйте текущую версию и перезагрузите страницу перед продолжением.');}}
export function openDatabase():Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    let blocked=false;
    const request=indexedDB.open(DB_NAME,DB_VERSION);
    request.onupgradeneeded=event=>{
      const db=request.result;
      for(const name of stores)if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:name==='state'?'key':'id'});
      // Аддитивная миграция v1 → v2. Снимок и изменение схемы атомарны.
      if(event.oldVersion>0&&event.oldVersion<3) {
        const tx=request.transaction!;
        const read=tx.objectStore('state').get('workspace');
        read.onsuccess=()=>{if(read.result?.value)tx.objectStore('backups').put({id:crypto.randomUUID(),createdAt:new Date().toISOString(),reason:`Перед миграцией v${event.oldVersion} → v3`,value:read.result.value});};
      }
    };
    request.onblocked=()=>{blocked=true;reject(new Error('Обновление хранилища заблокировано другой вкладкой. Закройте другие вкладки NULL и повторите.'));};
    request.onerror=()=>reject(request.error??new Error('Не удалось открыть IndexedDB.'));
    request.onsuccess=()=>{const db=request.result;if(blocked){db.close();return;}db.onversionchange=()=>db.close();resolve(db);};
  });
}
function read<T>(db:IDBDatabase,store:string,key?:IDBValidKey):Promise<T> {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(store,'readonly'),request=key===undefined?tx.objectStore(store).getAll():tx.objectStore(store).get(key);
    let value:T;request.onsuccess=()=>{value=request.result;};
    tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
}
export class LocalRepository {
  private revision=0;
  private deviceId='';
  private chain:Promise<unknown>=Promise.resolve();
  constructor(private db:IDBDatabase){}
  close(){this.db.close();}
  async load():Promise<LearningState> {
    const snapshot=await read<Snapshot|undefined>(this.db,'state','workspace');
    if(snapshot){validateState(snapshot.value);this.revision=snapshot.revision;}
    const device=await read<{id:string;value:string}|undefined>(this.db,'meta','device');
    this.deviceId=device?.value??crypto.randomUUID();
    if(!device)await new Promise<void>((resolve,reject)=>{
      const tx=this.db.transaction('meta','readwrite');const store=tx.objectStore('meta');
      const current=store.get('device');current.onsuccess=()=>{if(current.result)this.deviceId=current.result.value;else store.put({id:'device',value:this.deviceId});};
      tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
    });
    return clone(snapshot?.value??emptyState());
  }
  copies(store:'conflicts'|'backups'):Promise<SavedCopy[]>{return read(this.db,store);}
  pending():Promise<OutboxEntry[]>{return read(this.db,'outbox');}
  checkpoint(binding:string):Promise<Checkpoint|undefined>{return read(this.db,'sync',binding);}
  async lastSync(config:SyncConfig):Promise<string>{return (await read<Checkpoint[]>(this.db,'sync')).filter(c=>c.config?.owner===config.owner&&c.config.repo===config.repo&&c.config.branch===config.branch).map(c=>c.lastSuccess).sort().at(-1)??'';}
  async syncConfig():Promise<SyncConfig|undefined>{return (await read<{id:string;value:SyncConfig}|undefined>(this.db,'meta','sync-config'))?.value;}
  saveSyncConfig(config:SyncConfig):Promise<void> {
    const clean={owner:config.owner,repo:config.repo,branch:config.branch};
    return new Promise((resolve,reject)=>{const tx=this.db.transaction('meta','readwrite');tx.objectStore('meta').put({id:'sync-config',value:clean});tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);});
  }
  flush():Promise<unknown>{return this.chain;}
  async backupForUpdate():Promise<void>{
    await this.flush();
    return new Promise((resolve,reject)=>{
      const tx=this.db.transaction(['state','meta','outbox','conflicts','sync','backups'],'readwrite',{durability:'strict'});
      const raw:Record<string,unknown>={};
      for(const name of ['state','meta','outbox','conflicts','sync']){const request=tx.objectStore(name).getAll();request.onsuccess=()=>{raw[name]=request.result;};}
      const read=tx.objectStore('state').get('workspace');read.onsuccess=()=>{
        tx.objectStore('backups').put({id:crypto.randomUUID(),createdAt:new Date().toISOString(),reason:'Перед обновлением приложения',value:read.result?.value??emptyState(),raw});
      };
      tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??new Error('Не удалось сохранить backup перед обновлением.'));tx.onerror=()=>reject(tx.error);
    });
  }
  save(value:LearningState,changedId:string,options?:CommitOptions):Promise<void> {
    const snapshot=clone(value);validateState(snapshot);
    const job=this.chain.catch(()=>{}).then(()=>this.commit(snapshot,changedId,options));
    this.chain=job;return job;
  }
  private commit(value:LearningState,changedId:string,options?:CommitOptions):Promise<void> {
    return new Promise((resolve,reject)=>{
      const tx=this.db.transaction(['state','outbox','conflicts','backups','sync'],'readwrite',{durability:'strict'});
      let conflict=false;
      let failure:unknown;
      const get=tx.objectStore('state').get('workspace');
      get.onsuccess=()=>{
        try {
        const stored:Snapshot|undefined=get.result;
        if((stored?.revision??0)!==this.revision) {
          conflict=true;
          tx.objectStore('conflicts').put({id:crypto.randomUUID(),createdAt:new Date().toISOString(),reason:'Несогласованное изменение другой вкладкой; сохранена локальная версия',value});
          return;
        }
        const revision=this.revision+1;
        tx.objectStore('state').put({key:'workspace',revision,value});
        if(options?.enqueue!==false)tx.objectStore('outbox').put({id:changedId,operationId:crypto.randomUUID(),deviceId:this.deviceId,baseRevision:this.revision,revision,updatedAt:new Date().toISOString()});
        if(options?.checkpoint)tx.objectStore('sync').put(options.checkpoint);
        if(options?.acknowledged?.length){const entries=tx.objectStore('outbox').getAll();entries.onsuccess=()=>{for(const entry of entries.result)if(options.acknowledged!.includes(entry.operationId))tx.objectStore('outbox').delete(entry.id);};}
        if(options?.backup)tx.objectStore('backups').put({id:crypto.randomUUID(),createdAt:new Date().toISOString(),reason:'Перед импортом или выбором конфликтной версии',value:options.backup});
        for(const copy of options?.copies??[])tx.objectStore('conflicts').put(copy);
        }catch(error){failure=error;try{tx.abort();}catch{/* Транзакция уже прервана. */}}
      };
      tx.oncomplete=()=>{if(conflict)reject(new ConflictError());else{this.revision++;resolve();}};
      tx.onerror=()=>reject(failure??tx.error??new Error('Запись IndexedDB не выполнена.'));
      tx.onabort=()=>reject(failure??tx.error??new Error('Транзакция сохранения прервана.'));
    });
  }
}
