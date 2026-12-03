import {useState} from 'react';
import {guides} from '../../content/sql/guides';
import {referenceArticles} from '../../content/sql/reference';
import variants from '../../content/sql/dialect-examples.json';
export const dialectLabels={sqlite:'SQLite',postgres:'PostgreSQL',mysql:'MySQL 8.4',tsql:'Microsoft SQL Server / T-SQL'};
export type Dialect=keyof typeof dialectLabels;
export function dialectVariant(id:string,dialect:Dialect){const canonical=referenceArticles.find(a=>a.related.includes(id))!.id;return variants[canonical as keyof typeof variants][dialect];}
export function DialectSyntax({id,onDialect}:{id:string;onDialect?:(d:Dialect)=>void}){
 const [dialect,setDialect]=useState<Dialect>('sqlite'),entry=dialectVariant(id,dialect);
 return <section className="syntax-panel" aria-label="Синтаксис"><h3>Синтаксис</h3><label>Диалект примера<select aria-label="Диалект примера" value={dialect} onChange={e=>{const d=e.target.value as Dialect;setDialect(d);onDialect?.(d);}}>{Object.entries(dialectLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><p className="engine-notice">{dialect==='sqlite'?'Практические задания выполняются только SQLite: SQL.js/WASM в браузере, sqlite3 в CLI.':'Сравнительный материал. Этот движок не подключён: код здесь не запускается и не отправляется в SQLite.'}</p><h3>Общая конструкция</h3><pre>{entry.syntax}</pre><p>{guides[id].writingOrder}</p><h3>Пример на других данных · {dialectLabels[dialect]}</h3><pre>{entry.example}</pre><p>{entry.behavior}</p>{dialect!=='sqlite'&&<p>Показанный код предназначен для соответствующей СУБД с адаптированными типами исходных таблиц. Таблица результатов ниже относится только к проверенному примеру SQLite.</p>}</section>;
}
