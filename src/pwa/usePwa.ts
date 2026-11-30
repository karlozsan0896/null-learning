import { useEffect, useState } from 'react';
import {currentRelease,releaseCompatibility,type ReleaseManifest} from '../../content/release';
interface InstallPrompt extends Event {prompt():Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>}
export function usePwa() {
  const [status,setStatus]=useState(import.meta.env.PROD?'Подготовка офлайн-ресурсов…':'Режим разработки: PWA доступна в production-сборке');
  const [registration,setRegistration]=useState<ServiceWorkerRegistration>();
  const [waiting,setWaiting]=useState(false);
  const [prompt,setPrompt]=useState<InstallPrompt>();
  const [online,setOnline]=useState(navigator.onLine);
  const [updateMessage,setUpdateMessage]=useState('');
  const [applying,setApplying]=useState(false);
  const [compatible,setCompatible]=useState(true);
  useEffect(()=>{
    let alive=true;
    const network=()=>setOnline(navigator.onLine);
    const install=(event:Event)=>{event.preventDefault();setPrompt(event as InstallPrompt);};
    window.addEventListener('online',network);window.addEventListener('offline',network);window.addEventListener('beforeinstallprompt',install);
    const installed=()=>{setPrompt(undefined);setStatus('Приложение установлено; офлайн-ресурсы готовы');};
    window.addEventListener('appinstalled',installed);
    if(import.meta.env.PROD) {
      if(!('serviceWorker'in navigator)||!window.isSecureContext)setStatus('Для PWA нужен HTTPS или localhost и браузер с Service Worker');
      else navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`,{scope:import.meta.env.BASE_URL,updateViaCache:'none'}).then(reg=>{
        if(!alive)return;setRegistration(reg);
        const refresh=()=>{if(alive){setWaiting(!!reg.waiting);if(reg.active)setStatus('Офлайн-ресурсы готовы');}};
        refresh();
        const watch=(worker:ServiceWorker|null)=>{worker?.addEventListener('statechange',()=>{
          refresh();if(alive&&worker.state==='redundant'&&!reg.active)setStatus('Не удалось подготовить офлайн-кеш. Подключитесь к сети и перезагрузите страницу.');
        });};
        watch(reg.installing);reg.addEventListener('updatefound',()=>watch(reg.installing));
        void navigator.serviceWorker.ready.then(()=>{if(alive)setStatus('Офлайн-ресурсы готовы');});
      }).catch(e=>{if(alive)setStatus(`Офлайн недоступен: ${e instanceof Error?e.message:String(e)}`);});
    }
    return ()=>{alive=false;window.removeEventListener('online',network);window.removeEventListener('offline',network);window.removeEventListener('beforeinstallprompt',install);window.removeEventListener('appinstalled',installed);};
  },[]);
  useEffect(()=>{
    if(!registration)return;let alive=true,running=false;
    const check=async()=>{if(running||!navigator.onLine||document.visibilityState==='hidden')return;running=true;
      try{await registration.update();const response=await fetch(`${import.meta.env.BASE_URL}version.json`,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)});if(!response.ok){if(alive)setCompatible(false);return;}const remote=await response.json() as ReleaseManifest;const compatible=releaseCompatibility(remote);if(alive)setCompatible(compatible.formats&&compatible.missing===0);if(alive&&(remote.version!==currentRelease.version||compatible.unknown||compatible.missing||!compatible.formats))setUpdateMessage(`Доступно обновление ${remote.version}. ${compatible.message}`);}
      catch{/* Offline never blocks learning. */}finally{running=false;}
    };void check();const timer=setInterval(()=>void check(),60000);window.addEventListener('online',check);document.addEventListener('visibilitychange',check);
    return()=>{alive=false;clearInterval(timer);window.removeEventListener('online',check);document.removeEventListener('visibilitychange',check);};
  },[registration]);
  async function install(){if(prompt){await prompt.prompt();await prompt.userChoice;setPrompt(undefined);}}
  async function applyUpdate(before?:()=>Promise<void>){
    if(!registration?.waiting)return;
    setApplying(true);
    try{
      if(!compatible)throw new Error('Несовместимое обновление. Сохраните внешний backup.');if(!before)throw new Error('Обновление требует резервную копию.');
      const response=await fetch(`${import.meta.env.BASE_URL}version.json`,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)});if(!response.ok)throw new Error('Не удалось подтвердить выпуск. Текущая версия сохранена.');
      const manifest=await response.json() as ReleaseManifest,c=releaseCompatibility(manifest);if(!c.formats||c.missing)throw new Error(c.message);
      const workerRelease=await new Promise<{build:string;version:string}>((resolve,reject)=>{const channel=new MessageChannel();const timer=setTimeout(()=>{channel.port1.close();reject(new Error('Worker обновления не подтвердил версию.'));},3000);channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();resolve(event.data);};registration.waiting!.postMessage('GET_RELEASE',[channel.port2]);});
      if(!workerRelease||workerRelease.build!==manifest.build||workerRelease.version!==manifest.version)throw new Error('Manifest и Service Worker разных выпусков. Повторите позже.');
      await before();navigator.serviceWorker.addEventListener('controllerchange',()=>window.location.reload(),{once:true});registration.waiting.postMessage('ACTIVATE_UPDATE');
    }
    catch(e){setUpdateMessage(e instanceof Error?e.message:String(e));setApplying(false);}
  }
  return {status,online,canInstall:!!prompt,waiting,install,applyUpdate,updateMessage,applying,compatible};
}
