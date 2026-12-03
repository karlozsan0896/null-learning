import {useState} from 'react';
import {assignments} from '../../content/sql/assignments';
import {searchReference,dialectNotes} from '../../content/sql/reference';
import {DialectComparisons} from './DialectComparisons';
import {TheoryGuide} from './TheoryGuide';
export function SqlReference({initial='',choose,back}:{initial?:string;choose:(id:string)=>void;back:()=>void}){
 const [query,setQuery]=useState(initial),articles=searchReference(query);
 return <section className="panel tool-page"><h1>Справочник SQL</h1><p>Теория и проверяемые примеры на отдельных данных. Работает офлайн после загрузки приложения.</p><button className="secondary" onClick={back}>Вернуться к черновику</button><label className="search-label">Поиск по справочнику<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Например: LEFT JOIN, NULL, строки"/></label><p role="status">Найдено разделов: {articles.length}</p>
 <DialectComparisons query={query}/>
 {articles.map(article=><details className="reference-article" key={article.id}><summary>{article.title} · {article.guide.commands.map(c=>c.term).join(', ')}</summary><TheoryGuide id={article.id} reference/><h3>SQLite и PostgreSQL</h3><ul>{dialectNotes(article.id).map(n=><li key={n}>{n}</li>)}</ul><h3>Связанные задания</h3><div className="related-tasks">{article.related.map(id=><button className="secondary" key={id} onClick={()=>choose(id)}>{id} · {assignments.find(a=>a.id===id)!.title}</button>)}</div></details>)}
 {!articles.length&&<p>По этому сочетанию слов разделов нет. Попробуйте название SQL-конструкции.</p>}
 <details><summary>Официальные источники по диалектам</summary><a href="https://www.sqlite.org/lang_select.html" target="_blank" rel="noreferrer">SQLite SELECT</a> · <a href="https://www.sqlite.org/lang_corefunc.html" target="_blank" rel="noreferrer">SQLite функции</a> · <a href="https://www.postgresql.org/docs/current/functions-conditional.html" target="_blank" rel="noreferrer">PostgreSQL условные выражения</a> · <a href="https://www.postgresql.org/docs/current/functions-datetime.html" target="_blank" rel="noreferrer">PostgreSQL даты</a><p>Ссылки требуют сети; сами статьи и примеры доступны офлайн.</p></details>
 </section>;
}
