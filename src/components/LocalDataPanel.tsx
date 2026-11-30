import { useState } from 'react';
import { BACKUP_LIMIT, makeBackup, parseBackup, type Backup, type SavedCopy } from '../storage/model';
import type { useLearning } from '../storage/useLearning';
import type { usePwa } from '../pwa/usePwa';
import type { useSync } from '../sync/useSync';
import { SyncPanel } from './SyncPanel';
import { DatabaseVersions } from './DatabaseVersions';
function download(backup:Backup,name='null-backup') {
  const blob=new Blob([JSON.stringify(backup)],{type:'application/json'}),url=URL.createObjectURL(blob);
  const link=document.createElement('a');link.href=url;link.download=`${name}-${new Date().toISOString().replaceAll(':','-')}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function LocalDataPanel({learning,pwa,sync}:{learning:ReturnType<typeof useLearning>;pwa:ReturnType<typeof usePwa>;sync:ReturnType<typeof useSync>}) {
  const [preview,setPreview]=useState<Backup>();
  const [message,setMessage]=useState('');
  const [working,setWorking]=useState(false);
  async function exportFile(){try{download(await learning.exportBackup());setMessage('Резервная копия подготовлена для скачивания. Сохраните файл вне браузера.');}catch(e){setMessage(String(e));}}
  async function chooseFile(file?:File) {
    try{if(!file)return;if(file.size>BACKUP_LIMIT)throw new Error('Файл больше 20 МБ.');setPreview(parseBackup(await file.text()));setMessage('Файл проверен. Импорт ещё не выполнялся.');}catch(e){setPreview(undefined);setMessage(e instanceof Error?e.message:String(e));}
  }
  async function apply(){if(!preview)return;setWorking(true);try{setMessage(await learning.importBackup(preview));setPreview(undefined);}catch(e){setMessage(String(e));}finally{setWorking(false);}}
  async function restore(copy:SavedCopy,id:string){try{if(copy.value.sandboxes?.[id])await learning.restoreSandbox(copy,id);else await learning.restoreDraft(copy,id);setMessage(`Восстановлена выбранная версия ${id}; прежняя осталась в локальном снимке.`);}catch(e){setMessage(String(e));}}
  async function persistence(){try{const granted=await navigator.storage?.persist?.();setMessage(granted?'Браузер предоставил постоянное хранилище. Резервные копии всё равно нужны.':'Браузер не предоставил постоянное хранилище. Продолжайте создавать резервные копии.');}catch(e){setMessage(String(e));}}
  return <section className="panel local-data"><div className="panel-label">ЛОКАЛЬНЫЕ ДАННЫЕ И СИНХРОНИЗАЦИЯ <span>ЭТАП 03</span></div><div className="local-data-body">
    <SyncPanel learning={learning} sync={sync}/>
    <h2>Сохранение на этом устройстве</h2><p>{learning.status}. Черновики, заметки, подсказки, результаты и история находятся в IndexedDB этого браузера независимо от GitHub.</p>
    <p>Несинхронизированных локальных записей: {learning.pending}. Без токена данные не отправляются.</p>
    <div className="toolbar"><button className="primary" onClick={()=>void exportFile()}>Экспорт резервной копии</button><label className="secondary file-label">Выбрать резервную копию<input type="file" accept="application/json,.json" aria-label="Импорт резервной копии" onChange={e=>{void chooseFile(e.target.files?.[0]);e.target.value='';}}/></label><button className="secondary" onClick={()=>void persistence()}>Запросить постоянное хранилище</button></div>
    <p className="muted">Очистка данных сайта или браузера удалит локальный прогресс. localhost, 127.0.0.1, другой порт и другой браузер — разные хранилища. Резервный JSON не содержит токенов и не выполняет код при импорте.</p>
    {preview&&<div className="import-preview"><h3>Предпросмотр импорта</h3><p>Черновиков: {Object.keys(preview.state.drafts).length}; попыток: {preview.state.history.length}; сохранённых конфликтов: {preview.conflicts.length}.</p><p>Существующие отличающиеся черновики сохранятся. Импортированные версии попадут в список конфликтов; перед изменениями будет сделан локальный снимок.</p><button className="primary" disabled={working} onClick={()=>void apply()}>Объединить данные</button><button className="text-button" onClick={()=>setPreview(undefined)}>Отмена</button></div>}
    <h3>Установка и офлайн</h3><p>{pwa.status}. Сеть: {pwa.online?'доступна':'отключена'}.</p>
    {pwa.canInstall&&<button className="primary" onClick={()=>void pwa.install()}>Установить NULL</button>}
    <p>Windows: в Edge/Chrome откройте production-версию и выберите «Установить приложение» в адресной строке или меню. Android: откройте HTTPS-адрес в Chrome и выберите «Установить приложение» / «Добавить на главный экран». Кнопка появляется, когда браузер разрешает установку.</p>
    <p className="muted">На телефоне localhost относится к самому телефону. Обычный HTTP-адрес ПК в Wi-Fi не подходит для установки Service Worker. Для Android нужен HTTPS — например, бесплатный GitHub Pages на этапе 3 после вашего разрешения на публикацию. Приложение опубликовано на GitHub Pages; обновления проходят проверенный процесс.</p>
    <details><summary>Сохранённые конфликтные версии ({learning.copies.length})</summary>{learning.copies.map(copy=><div className="saved-copy" key={copy.id}><p>{copy.createdAt} · {copy.reason}</p><button className="secondary" onClick={()=>download(makeBackup(copy.value),'null-conflict')}>Скачать эту версию</button>{Object.keys(copy.value.sandboxes??{}).map(id=><details key={id}><summary>{copy.value.sandboxes![id].name} — SQL-пространство</summary><pre>{copy.value.sandboxes![id].code}</pre><button className="secondary" onClick={()=>void restore(copy,id)}>Использовать пространство {id}</button></details>)}{Object.keys(copy.value.drafts).map(id=><details key={id}><summary>{id} — посмотреть и выбрать</summary><pre>{copy.value.drafts[id].code}</pre><button className="secondary" onClick={()=>void restore(copy,id)}>Использовать эту версию {id}</button></details>)}</div>)}</details>
    <DatabaseVersions learning={learning}/>
    <details><summary>Снимки до импорта и миграции ({learning.backups.length})</summary>{learning.backups.map(copy=><p key={copy.id}>{copy.createdAt} · {copy.reason} <button className="secondary" onClick={()=>download(makeBackup(copy.value),'null-snapshot')}>Скачать снимок</button></p>)}</details>
    <p role="status">{message}</p>
  </div></section>;
}
