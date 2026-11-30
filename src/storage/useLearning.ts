import { useEffect, useRef, useState } from 'react';
import { ConflictError, LocalRepository, openDatabase, type CommitOptions } from './repository';
import { emptyState, makeBackup, mergeStates, validateState, type Backup, type LearningState, type SavedCopy } from './model';
import type { Checkpoint, SyncConfig, SyncLocal, Workspace } from '../sync/types';
import { mergeWorkspaces } from '../sync/merge';
import { digest, stable, toBase64, verifyDatabases } from '../sync/codec';
export function useLearning() {
  const [state,setState]=useState<LearningState>(emptyState);
  const current=useRef(state);
  const repository=useRef<LocalRepository|null>(null);
  const [ready,setReady]=useState(false);
  const [status,setStatus]=useState('Открываем локальное хранилище…');
  const [failure,setFailure]=useState('');
  const [copies,setCopies]=useState<SavedCopy[]>([]);
  const [backups,setBackups]=useState<SavedCopy[]>([]);
  const [pending,setPending]=useState(0);
  const [syncConfig,setSyncConfig]=useState<SyncConfig>();
  const [lastSuccessfulSync,setLastSuccessfulSync]=useState('');
  const copiesRef=useRef<SavedCopy[]>([]);
  const blocked=useRef(false), jobs=useRef(0);
  useEffect(()=>{
    let alive=true;let local:LocalRepository|null=null;
    openDatabase().then(async db=>{
      local=new LocalRepository(db);const loaded=await local.load();
      if(!alive){local.close();return;}
      repository.current=local;current.current=loaded;setState(loaded);setReady(true);setStatus('Сохранено на этом устройстве');
      copiesRef.current=await local.copies('conflicts');setCopies(copiesRef.current);setBackups(await local.copies('backups'));setPending((await local.pending()).length);const config=await local.syncConfig();setSyncConfig(config);if(config)setLastSuccessfulSync(await local.lastSync(config));
    }).catch(e=>{if(alive){setFailure(`Локальное хранилище недоступно: ${e instanceof Error?e.message:String(e)}. Данные не будут сохраняться. Экспортируйте решения перед закрытием.`);setReady(true);setStatus('Сохранение недоступно');}});
    const guard=(event:BeforeUnloadEvent)=>{if(jobs.current||blocked.current){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',guard);
    return ()=>{alive=false;window.removeEventListener('beforeunload',guard);local?.close();};
  },[]);
  async function persist(next:LearningState,id:string,options?:CommitOptions) {
    current.current=next;setState(next);
    if(!repository.current||blocked.current)return;
    jobs.current++;setStatus('Сохраняем…');
    try {
      await repository.current.save(next,id,options);
      setPending((await repository.current.pending()).length);
      if(options){copiesRef.current=await repository.current.copies('conflicts');setCopies(copiesRef.current);setBackups(await repository.current.copies('backups'));}
    }catch(e){blocked.current=true;setStatus('Есть несохранённые изменения');setFailure(e instanceof Error?e.message:String(e));if(e instanceof ConflictError){copiesRef.current=await repository.current.copies('conflicts');setCopies(copiesRef.current);}}
    finally{if(--jobs.current===0&&!blocked.current)setStatus('Сохранено на этом устройстве');}
  }
  function change(transform:(old:LearningState)=>LearningState,id:string) {const next=transform(current.current);if(next!==current.current)void persist(next,id);}
  async function exportBackup():Promise<Backup> {
    try{await repository.current?.flush();}catch{/* Текущий код всё равно доступен для аварийного экспорта. */}
    let savedCopies=copies;
    try{if(repository.current)savedCopies=await repository.current.copies('conflicts');}catch{/* Аварийный экспорт памяти при недоступной IndexedDB. */}
    return makeBackup(current.current,savedCopies);
  }
  async function importBackup(backup:Backup):Promise<string> {
    if(blocked.current||!repository.current)throw new Error('Импорт недоступен, пока локальное сохранение не восстановлено. Сначала экспортируйте текущую версию и перезагрузите страницу.');
    await repository.current.flush();
    await verifyDatabases(backup.state);
    const before=current.current,{state:merged,conflicting}=mergeStates(before,backup.state);
    const preserved=[...backup.conflicts.map(copy=>({...copy,id:crypto.randomUUID()}))];
    if(conflicting.length)preserved.push({id:crypto.randomUUID(),createdAt:new Date().toISOString(),reason:`Импорт: отличаются задания ${conflicting.join(', ')}. Текущие версии сохранены, импортированные доступны для выбора.`,value:backup.state});
    await persist(merged,'import',{backup:before,copies:preserved});
    if(blocked.current)throw new Error('Импорт не завершён: проверьте сообщение хранилища.');
    return conflicting.length?`Импорт выполнен. Конфликтов черновиков: ${conflicting.length}. Обе версии сохранены; выберите нужную ниже.`:'Импорт выполнен. Черновики и история объединены, прежний снимок сохранён.';
  }
  async function restoreDraft(copy:SavedCopy,id:string) {
    if(!copy.value.drafts[id]||!repository.current||blocked.current)throw new Error('Выбор версии недоступен. Экспортируйте данные и перезагрузите страницу.');
    const before=current.current;
    await persist({...before,drafts:{...before.drafts,[id]:copy.value.drafts[id]}},`draft:${id}`,{backup:before});
    if(blocked.current)throw new Error('Версия не сохранена.');
  }
  function requireRepository(){if(!repository.current||blocked.current)throw new Error('Сначала восстановите локальное сохранение. Синхронизация не должна заменять резервную копию.');return repository.current;}
  async function saveDatabase(assignmentId:string,bytes:Uint8Array,expectedHead?:string,guard=false){
    if(bytes.length>2_000_000)throw new Error('Для синхронизации копия SQLite должна быть не больше 2 МБ. Скачайте крупный файл отдельно.');
    const hash=await digest(bytes),key=`${assignmentId}/${hash}`;
    requireRepository();const old=current.current;
    const file=old.databases?.[key]??{assignmentId,hash,data:toBase64(bytes),createdAt:new Date().toISOString()};
    const raced=guard&&old.databaseHeads?.[assignmentId]!==expectedHead;
    const next={...old,databases:{...old.databases,[key]:file},databaseHeads:raced?old.databaseHeads:{...old.databaseHeads,[assignmentId]:key}};
    validateState(next);await persist(next,`database:${assignmentId}`);if(blocked.current)throw new Error('Копия не сохранена.');if(raced)throw new Error('База изменилась параллельно. Обе версии сохранены; выберите нужную SQLite-версию в настройках.');
  }
  async function restoreSandbox(copy:SavedCopy,id:string){
    const box=copy.value.sandboxes?.[id];if(!box||blocked.current)throw Error('Версия пространства недоступна.');
    const before=current.current,head=copy.value.databaseHeads?.[id];
    const databases=Object.fromEntries(Object.entries(copy.value.databases??{}).filter(([,db])=>db.assignmentId===id));
    const next={...before,sandboxes:{...before.sandboxes,[id]:structuredClone(box)},selectedSandbox:id,databases:{...before.databases,...databases},databaseHeads:{...before.databaseHeads,...(head?{[id]:head}:{})}};
    validateState(next);await persist(next,'sandbox:'+id,{backup:before});if(blocked.current)throw Error('Версия не сохранена.');
  }
  async function snapshot():Promise<SyncLocal> {
    const repo=requireRepository();
    for(;;){const before=current.current;await repo.flush();const outbox=await repo.pending();if(before===current.current)return {workspace:{state:structuredClone(before),copies:structuredClone(copiesRef.current)},outbox};}
  }
  async function accept(start:Workspace,accepted:Workspace,checkpoint:Checkpoint,acknowledged:string[],stillActive=()=>true) {
    const repo=requireRepository();await repo.flush();
    for(;;){
      const before=current.current;
      const merged=await mergeWorkspaces(start,{state:before,copies:copiesRef.current},accepted);
      if(!stillActive())throw new Error('Синхронизация отключена.');
      if(before!==current.current)continue;
      const enqueue=stable(merged)!==stable(accepted);
      await persist(merged.state,'sync-merge',{copies:merged.copies,checkpoint,acknowledged,enqueue});
      if(blocked.current)throw new Error('GitHub принял данные, но локальное подтверждение не сохранено. Повторный обмен безопасен.');
      setLastSuccessfulSync(checkpoint.lastSuccess);
      return;
    }
  }
  async function configure(config:SyncConfig){const repo=requireRepository();await repo.saveSyncConfig(config);setSyncConfig(config);}
  async function getCheckpoint(binding:string){return requireRepository().checkpoint(binding);}
  async function prepareUpdate(){const repo=requireRepository();await repo.flush();const before=current.current;await repo.backupForUpdate();if(before!==current.current||jobs.current||blocked.current)throw new Error('Код изменился во время backup. Дождитесь сохранения и повторите обновление.');setBackups(await repo.copies('backups'));}
  return {state,ready,status,failure,copies,backups,pending,change,exportBackup,importBackup,restoreDraft,restoreSandbox,saveDatabase,snapshot,accept,configure,syncConfig,getCheckpoint,lastSuccessfulSync,currentState:()=>current.current,prepareUpdate};
}
