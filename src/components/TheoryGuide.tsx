import { exampleTables, guides } from '../../content/sql/guides';
import {lessonMetadata} from '../../content/sql/pedagogy';
import {DialectSyntax} from './DialectSyntax';
import { ResultTable } from './ResultTable';
export function TheoryGuide({id,reference=false}:{id:string;reference?:boolean}) {
  const guide=guides[id],meta=lessonMetadata(id),tables=guide.tables??exampleTables;
  return <div className="theory-guide">
    <details open><summary>Как это работает · синтаксис и порядок</summary>{reference&&<p>{guide.overview}</p>}
      <details open={reference}><summary>Назначение каждой конструкции</summary><dl>{guide.commands.map(item=><div key={item.term}><dt><code>{item.term}</code></dt><dd>{item.meaning}</dd></div>)}</dl></details>
      <h3>Обязательные элементы</h3><p>{meta.required}</p><h3>Необязательные элементы</h3><p>{meta.optional}</p><DialectSyntax id={id}/><p>{guide.writingOrder}</p>
      <h3>Как рассуждает база</h3><p>{guide.processingOrder}</p>
      {guide.contrasts&&<><h3>Похожие конструкции: в чём разница</h3><ul>{guide.contrasts.map(s=><li key={s}>{s}</li>)}</ul></>}
    </details>
    <details open={reference}><summary>Разобранный пример · другие данные</summary><p>{guide.exampleIntro??'Отдельная учебная база магазина: products — товары, shelves — полки, moves — перемещения. Это не данные текущего задания.'}</p>
      <details><summary>Исходные данные примера · {tables.length} таблиц</summary>{tables.map(({name,table})=><div key={name}><h3>{name}</h3><ResultTable table={table}/></div>)}</details>
      <pre>{guide.query}</pre><h3>Результат примера</h3><ResultTable table={guide.result}/>
      <h3>Разбираем по шагам</h3><ol>{guide.steps.map((s,i)=><li key={i}>{s}</li>)}</ol>
    </details>
    <details><summary>Типичные ошибки и почему они возникают</summary><ul>{guide.mistakes.map((s,i)=><li key={i}>{s}</li>)}</ul></details>
    <details><summary>Если нужно вспомнить предыдущие темы</summary><ul>{guide.recap.map((s,i)=><li key={i}>{s}</li>)}</ul></details>
    {guide.limits&&<details><summary>Особенности SQLite и ограничения</summary><ul>{guide.limits.map(s=><li key={s}>{s}</li>)}</ul></details>}
  </div>;
}
