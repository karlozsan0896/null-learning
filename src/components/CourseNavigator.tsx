import {useEffect,useRef} from 'react';
import {assignmentsFor,courseModules,moduleFor,practiceMeta} from '../../content/sql/course';
import {basicLessonTitles} from '../../content/sql/basics-lessons';
import type {Draft} from '../storage/model';
export function CourseNavigator({selectedId,drafts,choose}:{selectedId:string;drafts:Record<string,Draft>;choose:(id:string)=>void}){
  const current=moduleFor(selectedId),items=assignmentsFor(current);
  const tabs=useRef<HTMLDivElement>(null);
  useEffect(()=>{const parent=tabs.current,selected=parent?.querySelector<HTMLElement>('.selected');if(parent&&selected)parent.scrollLeft=Math.max(0,selected.offsetLeft-parent.offsetLeft-12);},[selectedId]);
  const lessons=[...new Set(items.flatMap(a=>practiceMeta[a.id]?[practiceMeta[a.id].lesson]:[]))];
  return <>
    <section className="panel course-navigation" aria-label="Структура курса">
      <label>Учебный модуль <select aria-label="Учебный модуль" value={current.id} onChange={e=>choose(courseModules.find(m=>m.id===Number(e.target.value))!.assignmentIds[0])}>{courseModules.filter(m=>m.assignmentIds.length).map(m=><option value={m.id} key={m.id}>{m.id}. {m.title} · {m.assignmentIds.length} заданий</option>)}</select></label>
      <p>{current.outcome}</p><p className="muted">Проверено в модуле: {items.filter(a=>drafts[a.id]?.passed).length} из {items.length}. Переходы свободны; зависимости рекомендуют порядок, но не блокируют обучение.</p>
      <button className="text-button" onClick={()=>choose(items[0].id)}>Начать модуль с первого задания</button>
      {lessons.length>0&&<details><summary>Уроки и последовательность практики</summary><p>Теория → разобранный пример → направляемая практика → самостоятельная работа → исправление ошибок → применение изученного → контроль. Теорию можно открыть в каждом задании.</p><ul>{lessons.map(lesson=><li key={lesson}><button className="text-button" onClick={()=>choose(items.find(a=>practiceMeta[a.id]?.lesson===lesson)!.id)}>{basicLessonTitles[lesson]}</button></li>)}</ul></details>}
      <details><summary>Карта курса · 12 модулей</summary><p>Сейчас полностью наполнены модули 1–3: 50 заданий. Ещё 6 прежних заданий доступны в последующих модулях. План полного курса — около 260 задач; следующие темы добавляются отдельными подэтапами.</p><ol className="course-map">{courseModules.map(m=><li key={m.id}><strong>{m.title}</strong> · {m.phase} · {m.assignmentIds.length} доступно / {m.target} в плане<p>{m.outcome}</p><p>Рекомендуется ранее: {m.dependsOn.map(id=>`модуль ${id}`).join(', ')||'не требуется'}.</p><ul>{m.topics.map(topic=><li key={topic}>{topic}</li>)}</ul>{m.assignmentIds.length>0&&<button className="secondary" onClick={()=>choose(m.assignmentIds[0])}>Открыть модуль {m.id}</button>}</li>)}</ol></details>
    </section>
    <div ref={tabs} className="lesson-tabs" aria-label="Задания">{items.map((item,index)=><button key={item.id} onClick={()=>choose(item.id)} className={selectedId===item.id?'lesson-chip selected':'lesson-chip'} title={item.title}>{drafts[item.id]?.passed?'✓':String(index+1).padStart(2,'0')}<span>{item.title}</span></button>)}</div>
  </>;
}
