import { useEffect, useRef, useState } from 'react';
import type { useLearning } from '../storage/useLearning';
import { GitHubError, GitHubTransport } from './github';
import { synchronize } from './service';
import type { SyncConfig } from './types';
export function useSync(learning:ReturnType<typeof useLearning>) {
  const latest=useRef(learning);latest.current=learning;
  const transport=useRef<GitHubTransport|undefined>(undefined);
  const active=useRef(false),epoch=useRef(0),retries=useRef(0),retryAt=useRef(0);
  const [connected,setConnected]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('Синхронизация отключена. Токен не сохранён.');
  const [lastSuccess,setLastSuccess]=useState('');
  const [nextRetry,setNextRetry]=useState('');
  const serverLimit=useRef(0);
  useEffect(()=>{if(learning.lastSuccessfulSync)setLastSuccess(learning.lastSuccessfulSync);},[learning.lastSuccessfulSync]);
  function disconnect(){epoch.current++;transport.current?.disconnect();transport.current=undefined;setConnected(false);active.current=false;setBusy(false);setNextRetry('');setMessage('Синхронизация отключена. Токен удалён из памяти; локальный прогресс сохранён.');}
  async function sync(manual=false) {
    const client=transport.current;if(!client||active.current)return;
    if(Date.now()<serverLimit.current){setMessage('GitHub запросил паузу. Дождитесь указанного времени автоповтора.');return;}
    if(!navigator.onLine){setMessage('Нет сети. Изменения остаются локально; повтор — после восстановления соединения.');return;}
    if(!manual&&(Date.now()<retryAt.current||document.visibilityState!=='visible'))return;
    const generation=epoch.current;active.current=true;setBusy(true);setMessage('Синхронизация: проверка приватности, получение и объединение…');
    try {
      const outcome=await synchronize(client,{snapshot:()=>latest.current.snapshot(),checkpoint:id=>latest.current.getCheckpoint(id),accept:(...args)=>{if(generation!==epoch.current)throw new Error('Синхронизация отключена.');return latest.current.accept(...args,()=>generation===epoch.current);}});
      if(generation!==epoch.current)return;
      retries.current=0;retryAt.current=0;setNextRetry('');setLastSuccess(outcome.lastSuccess);setMessage(`Синхронизация завершена. Текстовых конфликтных версий: ${outcome.conflicts}. SQLite-версий: ${outcome.binaryVersions}; при нескольких версиях одного задания проверьте выбранную ниже. Реальная проверка на двух устройствах ещё требуется.`);
    }catch(error){
      if(generation!==epoch.current)return;
      const safe=error instanceof Error?error.message:'Не удалось завершить обмен. Локальные данные сохранены.';
      setMessage(safe);
      if(error instanceof GitHubError&&[401,403,404].includes(error.status)&&!error.retryAfterMs){client.disconnect();transport.current=undefined;setConnected(false);setNextRetry('');}
      else {
        if(error instanceof GitHubError&&error.retryAfterMs)serverLimit.current=Date.now()+error.retryAfterMs;
        retryAt.current=Date.now()+Math.max(error instanceof GitHubError?error.retryAfterMs:0,Math.min(300000,5000*2**Math.min(retries.current++,6)))+Math.floor(Math.random()*1000);
        setNextRetry(new Date(retryAt.current).toISOString());
      }
    }finally{if(generation===epoch.current){active.current=false;setBusy(false);}}
  }
  async function connect(config:SyncConfig,token:string) {
    disconnect();const generation=epoch.current;setBusy(true);setMessage('Проверяем репозиторий и доступ на чтение…');
    let client:GitHubTransport|undefined;
    try {
      client=new GitHubTransport(config,token);transport.current=client;active.current=true;const repo=await client.check();
      if(generation!==epoch.current){client.disconnect();return;}
      await latest.current.configure(client.config);
      if(generation!==epoch.current){client.disconnect();return;}
      const checkpoint=await latest.current.getCheckpoint(`github:${repo.id}:${client.config.branch}`);setLastSuccess(checkpoint?.lastSuccess??'');
      if(generation!==epoch.current){client.disconnect();return;}
      active.current=false;setConnected(true);setBusy(false);
      setMessage('Приватность и доступ на чтение подтверждены. Права записи будут проверены при отправке.');
      void sync(true);
    }catch(error){client?.disconnect();if(generation===epoch.current){transport.current=undefined;active.current=false;setConnected(false);setBusy(false);setMessage(error instanceof Error?error.message:'Подключение не удалось.');}}
  }
  useEffect(()=>{
    const online=()=>{void sync();},visible=()=>{if(document.visibilityState==='visible')void sync();};
    window.addEventListener('online',online);document.addEventListener('visibilitychange',visible);
    const timer=setInterval(()=>{void sync();},15000); // Polls eligibility; packages no more than once/minute when healthy.
    return ()=>{clearInterval(timer);window.removeEventListener('online',online);document.removeEventListener('visibilitychange',visible);epoch.current++;transport.current?.disconnect();};
  },[]);
  // Successful automatic work is throttled independently of typing.
  useEffect(()=>{if(lastSuccess)retryAt.current=Math.max(retryAt.current,Date.parse(lastSuccess)+60000);},[lastSuccess]);
  return {connected,busy,message,lastSuccess,nextRetry,connect,disconnect,sync:()=>sync(true)};
}
