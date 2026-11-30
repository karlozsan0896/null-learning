import { useEffect, useState } from 'react';
import {datasetCatalog} from '../../datasets/catalog';
import briefs from '../../content/sql/task-briefs.json';
import {assignments} from '../../content/sql/assignments';
import { SqliteEngine } from '../engines/sqlite-client';
import type { TableResult } from '../engines/types';
import { ResultTable } from './ResultTable';
export function DatabaseExplorer({id='sql-001'}:{id?:string}) {
  const catalog=datasetCatalog(assignments.find(a=>a.id===id)?.dataset.version??1);
  const [open,setOpen]=useState(()=>window.innerWidth>=860);
  const relevant:string[]=briefs[id as keyof typeof briefs].tables;
  const [selected,setSelected]=useState(relevant[0]??'employees');
  const [tables,setTables]=useState<TableResult[]>([]);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    const engine=new SqliteEngine();let alive=true;setTables([]);setMessage('');setSelected(relevant[0]??'employees');
    engine.run(catalog.tables.map(t=>`SELECT * FROM ${t.name} ORDER BY id;`).join('\n'),undefined,id)
      .then(r=>{if(alive)setTables(r.tables);}).catch(e=>{if(alive)setMessage(String(e));});
    return ()=>{alive=false;engine.stop();};
  },[id]);
  async function copy(value:string) {
    try {await navigator.clipboard.writeText(value);setMessage(`Скопировано: ${value}`);}
    catch {setMessage(`Не удалось скопировать автоматически. Выделите имя: ${value}`);}
  }
  const index=catalog.tables.findIndex(t=>t.name===selected),table=catalog.tables[index];
  return <section className="panel database-explorer"><details open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><strong>База данных · {catalog.name}</strong><span>{relevant.length?'Для задания: '+relevant.join(', '):'Запрос без таблиц'} · структура и данные ▾</span></summary>
    <p className="muted">{catalog.description}</p>
    <div className="database-tabs">{catalog.tables.map((t,i)=><button key={t.name} className={t.name===selected?'secondary selected':'secondary'} onClick={()=>setSelected(t.name)}>{t.name}{relevant.includes(t.name)?' · для задания':''} · {tables[i]?.values.length??'…'} строк</button>)}</div>
    <h3 aria-label={table.name}>{table.name} <button className="text-button" aria-label={`Копировать ${table.name}`} onClick={()=>void copy(table.name)}>Копировать имя</button></h3><p>{table.description}</p><p className="schema-compact">{table.columns.map(c=><code key={c.name} title={c.description}>{c.name} · {c.type}{c.key?' · '+c.key:''}</code>)}</p><p className="muted">Связи: {catalog.relations.join(' · ')}</p>
    <details><summary>Столбцы {table.name} · типы, ключи и описания</summary><div className="table-scroll"><table><thead><tr><th>Столбец</th><th>Тип / ключ</th><th>Назначение</th></tr></thead><tbody>{table.columns.map(c=><tr key={c.name}><td><button className="copy-name" aria-label={`Копировать ${table.name}.${c.name}`} onClick={()=>void copy(c.name)}>{c.name} ⧉</button></td><td>{c.type}<br/><small>{c.key}</small></td><td className="description-cell">{c.description}</td></tr>)}</tbody></table></div></details>
    <details className="table-data"><summary>Содержимое {table.name} · {tables[index]?.values.length??'…'} строк</summary>{tables[index]?<ResultTable table={tables[index]}/>:<p>Загрузка данных…</p>}</details>
    <details><summary>Как связаны таблицы · PK и FK</summary><p>PK — первичный уникальный ключ. FK — внешний ключ, который ссылается на другую таблицу.</p>{catalog.relations.map(r=><p key={r}>{r}</p>)}<p>Одинаковый department_id у нескольких сотрудников — нормальная связь, а не дубликат сотрудника. Соединение сотрудника со сменами может увеличить число строк.</p></details>
    <small role="status">{message}</small>
  </details></section>;
}
