import {taskClarification} from '../../content/sql/pedagogy';
import {assignments} from '../../content/sql/assignments';
import briefs from '../../content/sql/task-briefs.json';
export function TaskBrief({id,reference}:{id:string;reference:()=>void}){
 const a=assignments.find(a=>a.id===id)!,b=briefs[id as keyof typeof briefs];
 return <section className="task-brief" aria-label="Задание"><h3>Задание</h3><p>{a.description}</p>{taskClarification(id)&&<p>{taskClarification(id)}</p>}<dl>
 <dt>Таблицы</dt><dd>{b.tables.length?b.tables.join(', '):'Таблицы не нужны: вычислите строку из указанных в условии литералов'} · workforce v{a.dataset.version}</dd>
 <dt>{b.state?'Что изменить':'Столбцы результата, по порядку'}</dt><dd>{b.state?'Значения salary в employees согласно условию; остальные данные и схема неизменны.':b.columns.map((c,i)=><code key={i}>{i?', ':''}{c}</code>)}</dd>
 <dt>Требования к результату</dt><dd>{b.state?'Проверяется состояние всех таблиц, вывод SELECT не обязателен.':`Фильтры, вычисления, сортировка и кратность строк — как в условии выше. Имена и порядок столбцов должны совпасть; лишние столбцы не нужны. Погрешность чисел ${a.validation.tolerance}.`}</dd>
 </dl><button className="text-button" onClick={reference}>Открыть справочник по теме</button><a className="text-button" href="#sql-editor">К редактору ↓</a></section>;
}
