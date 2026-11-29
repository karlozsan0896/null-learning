import type { useLearning } from '../storage/useLearning';
import { fromBase64 } from '../sync/codec';
export function downloadDatabase(bytes:Uint8Array,name:string) {
  const blob=new Blob([bytes as BlobPart],{type:'application/vnd.sqlite3'}),url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function DatabaseVersions({learning}:{learning:ReturnType<typeof useLearning>}) {
  const entries=Object.entries(learning.state.databases??{});
  return <details><summary>Сохранённые версии SQLite ({entries.length})</summary><p>Каждый файл хранится отдельно по хешу. Разные версии одного задания сохранены полностью; автоматического бинарного слияния нет. В редакторе их можно явно выбрать для выполнения, проверка задания использует исходную базу.</p>{entries.map(([key,db])=><div key={key} className="saved-copy"><p>{db.assignmentId} · {db.hash.slice(0,12)} · {db.createdAt} {learning.state.databaseHeads?.[db.assignmentId]===key?'· выбранная версия':''}</p><button className="secondary" onClick={()=>downloadDatabase(fromBase64(db.data),`${db.assignmentId}-${db.hash.slice(0,12)}.sqlite`)}>Скачать .sqlite</button><button className="secondary" onClick={()=>learning.change(old=>({...old,databaseHeads:{...old.databaseHeads,[db.assignmentId]:key}}),`database:${db.assignmentId}`)}>Выбрать эту SQLite-версию</button></div>)}</details>;
}
