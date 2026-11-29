import { useEffect, useState } from 'react';
interface InstallPrompt extends Event {prompt():Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>}
export function usePwa() {
  const [status,setStatus]=useState(import.meta.env.PROD?'Подготовка офлайн-ресурсов…':'Режим разработки: PWA доступна в production-сборке');
  const [registration,setRegistration]=useState<ServiceWorkerRegistration>();
  const [waiting,setWaiting]=useState(false);
  const [prompt,setPrompt]=useState<InstallPrompt>();
  const [online,setOnline]=useState(navigator.onLine);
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
  async function install(){if(prompt){await prompt.prompt();await prompt.userChoice;setPrompt(undefined);}}
  async function applyUpdate(){
    if(!registration?.waiting)return;
    navigator.serviceWorker.addEventListener('controllerchange',()=>window.location.reload(),{once:true});
    registration.waiting.postMessage('ACTIVATE_UPDATE');
  }
  return {status,online,canInstall:!!prompt,waiting,install,applyUpdate};
}
