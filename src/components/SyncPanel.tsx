import { useEffect, useState } from 'react';
import type { useLearning } from '../storage/useLearning';
import type { useSync } from '../sync/useSync';
export function SyncPanel({learning,sync}:{learning:ReturnType<typeof useLearning>;sync:ReturnType<typeof useSync>}) {
  const [owner,setOwner]=useState(''),[repo,setRepo]=useState('null-progress'),[branch,setBranch]=useState('main'),[token,setToken]=useState('');
  useEffect(()=>{if(learning.syncConfig){setOwner(learning.syncConfig.owner);setRepo(learning.syncConfig.repo);setBranch(learning.syncConfig.branch);}},[learning.syncConfig]);
  async function connect(){const secret=token;setToken('');await sync.connect({owner,repo,branch},secret);}
  return <section className="sync-panel"><h2>GitHub · приватный null-progress</h2><p>Сначала сохраняем на устройстве, затем обмениваемся пакетами через GitHub REST API. Публичные репозитории блокируются. SQL.js не получает токен.</p>
    <div className="sync-fields"><label>Имя владельца GitHub<input value={owner} autoComplete="off" disabled={sync.connected||sync.busy} onChange={e=>setOwner(e.target.value)}/></label><label>Приватный репозиторий<input value={repo} autoComplete="off" disabled={sync.connected||sync.busy} onChange={e=>setRepo(e.target.value)}/></label><label>Ветка<input value={branch} autoComplete="off" disabled={sync.connected||sync.busy} onChange={e=>setBranch(e.target.value)}/></label><label>Fine-grained PAT<input type="password" value={token} autoComplete="off" spellCheck={false} disabled={sync.connected||sync.busy} onChange={e=>setToken(e.target.value)}/></label></div>
    <p className="muted">Создайте fine-grained PAT только для null-progress, Contents: Read and write. Токен хранится только в памяти до перезагрузки или отключения. Постоянного хранения нет. Приложение не может перечислить все разрешения PAT: ограничение одним репозиторием задаётся при его создании.</p>
    <div className="toolbar"><button className="primary" disabled={sync.busy||sync.connected||!owner||!token} onClick={()=>void connect()}>Проверить подключение</button><button className="secondary" disabled={!sync.connected||sync.busy} onClick={()=>void sync.sync()}>Синхронизировать сейчас</button><button className="secondary" disabled={!sync.connected&&!sync.busy} onClick={()=>{sync.disconnect();setToken('');}}>Отключить синхронизацию</button></div>
    <p className="sync-status" aria-live="polite">{sync.message}</p><p>Последняя успешная синхронизация: {sync.lastSuccess?new Date(sync.lastSuccess).toLocaleString('ru-RU'):'ещё не выполнялась в выбранном подключении'}. Несинхронизированных записей: <strong data-testid="sync-pending">{learning.pending}</strong>.</p>
    {sync.nextRetry&&<p>Автоповтор не раньше {new Date(sync.nextRetry).toLocaleString('ru-RU')} при открытом активном приложении.</p>}
    <p className="muted">После ввода токена выполняется первый обмен. Далее: восстановление сети, возврат во вкладку и периодически во время работы, без коммита на каждый символ. После полной перезагрузки авторизацию нужно ввести заново. Конфликты доступны ниже; версии SQLite никогда не сливаются как текст.</p>
  </section>;
}
