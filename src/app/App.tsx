import {pythonAssignments} from '../../content/python/course';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {currentRelease} from '../../content/release';
import { assignments } from '../../content/sql/assignments';
import {moduleFor,practiceMeta,practiceLabels,stageLabels,validateCourse} from '../../content/sql/course';
import {CourseNavigator} from '../components/CourseNavigator';
import { validateContent } from '../validation/content';
import { SqliteEngine } from '../engines/sqlite-client';
import type { Execution } from '../engines/types';
import {TaskBrief} from '../components/TaskBrief';
import {SqlReference} from '../components/SqlReference';
import {SqlSandbox} from '../components/SqlSandbox';
import {ErrorReview} from '../components/ErrorReview';
import { ResultTable } from '../components/ResultTable';
import {StageNavigation,LessonContent} from '../components/LessonStages';
import {learningHints,type LessonStage} from '../../content/sql/pedagogy';
import type {Dialect} from '../components/DialectSyntax';
import { DatabaseExplorer } from '../components/DatabaseExplorer';
import { LocalDataPanel } from '../components/LocalDataPanel';
import { useLearning } from '../storage/useLearning';
import { usePwa } from '../pwa/usePwa';
import type { Draft } from '../storage/model';
import { explainSqlError } from '../validation/feedback';
import { useSync } from '../sync/useSync';
import { fromBase64 } from '../sync/codec';
import { downloadDatabase } from '../components/DatabaseVersions';
validateContent(assignments);
validateCourse();
const CombinedPage=lazy(()=>import('../components/CombinedPage').then(m=>({default:m.CombinedPage})));
const PythonPanel=lazy(()=>import('../components/PythonPanel').then(m=>({default:m.PythonPanel})));
const Editor=lazy(()=>import('../components/Editor').then(module=>({default:module.Editor})));
const navigation=['Продолжить обучение','SQL','Python','SQL + Python','Производственные инциденты','Работа над ошибками','Песочница','Справочник','Прогресс обучения','Настройки и синхронизация'];
export function App() {
  const learning=useLearning();
  const sync=useSync(learning);
  const pwa=usePwa();
  const [section,setSection]=useState('SQL');
  useEffect(()=>{if(learning.ready&&learning.state.lastLanguage==='python')setSection(pythonAssignments.find(a=>a.id===learning.state.selectedPython)?.topic==='sqlite'?'SQL + Python':'Python');},[learning.ready]);
  const [combinedWorkspace,setCombinedWorkspace]=useState(false);
  const [referenceQuery,setReferenceQuery]=useState('');
  const [phase,setPhase]=useState<{id:string;stage:LessonStage}>({id:'',stage:'Теория'});
  const [dialect,setDialect]=useState<Dialect>('sqlite');
  function openReference(id:string){setReferenceQuery(assignments.find(a=>a.id===id)!.topic);setSection('Справочник');}
  const {drafts,history}=learning.state;
  const selected=Math.max(0,assignments.findIndex(a=>a.id===learning.state.selectedId));
  const [result,setResult]=useState<Execution>();
  const [message,setMessage]=useState('');
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(false);
  const [useSaved,setUseSaved]=useState(false);
  const engine=useRef(new SqliteEngine());
  const generation=useRef(0);
  const a=assignments[selected];
  const stage=phase.id===a.id?phase.stage:'Теория';
  const introductory=['Теория','Синтаксис','Разобранные примеры'].includes(stage);
  const hints=learningHints(a.id);
  function setLessonStage(s:LessonStage){setPhase({id:a.id,stage:s});if(!['Теория','Синтаксис','Разобранные примеры'].includes(s))setDialect('sqlite');}
  const savedKey=learning.state.databaseHeads?.[a.id];
  const savedDatabase=savedKey?learning.state.databases?.[savedKey]:undefined;
  const draft=drafts[a.id]??{code:a.starter,hints:0,revealed:false,notes:''};
  useEffect(()=>{generation.current++;engine.current.stop();setBusy(false);setUseSaved(false);setResult(undefined);setMessage('');},[a.id]);
  function update(patch:Partial<Draft>) {learning.change(old=>({...old,drafts:{...old.drafts,[a.id]:{...(old.drafts[a.id]??{code:a.starter,hints:0,revealed:false,notes:''}),...patch}}}),`draft:${a.id}`);}
  function choose(index:number,nextStage:LessonStage='Теория') {
    setPhase({id:assignments[index].id,stage:nextStage});setDialect('sqlite');
    generation.current++;engine.current.stop();setBusy(false);setUseSaved(false);learning.change(old=>({...old,selectedId:assignments[index].id,...(old.selectedPython?{lastLanguage:'sql' as const}:{})}),'selected');setResult(undefined);setMessage('');setSection('SQL');
  }
  async function act(kind:'run'|'check') {
    if(dialect!=='sqlite'){setMessage('Для практики выберите SQLite; другие диалекты показаны только для сравнения.');return;}
    const token=++generation.current;
    setBusy(true);setError(false);setMessage('');
    if(kind==='run') setResult(undefined);
    try {
      if(kind==='run') {
        const r=await engine.current.run(draft.code,useSaved&&savedDatabase?fromBase64(savedDatabase.data):undefined,a.id);if(token!==generation.current)return;
        setResult(r);setMessage(r.limited?'Показаны первые 500 строк. Для проверки усечённый результат не принимается.':`Выполнено за ${r.elapsed} мс. Копия базы будет сброшена перед следующим запуском.`);
        record('Выполнение',r.limited?'Результат усечён до 500 строк.':'SQL выполнен без ошибки.');
      } else {
        const verdict=await engine.current.check(draft.code,a.id);if(token!==generation.current)return;
        setMessage(verdict.message);setError(!verdict.passed);
        const currentDraft=learning.currentState().drafts[a.id]??draft;
        if(currentDraft.code===draft.code)update({passed:verdict.passed,assisted:verdict.passed&&(currentDraft.revealed||currentDraft.hints>0)});
        else setMessage('Проверка относится к предыдущей версии кода. Получен новый черновик; проверьте его заново.');
        record(verdict.passed?'Успешная проверка':'Логическая ошибка',verdict.message);
      }
    } catch(e) {
      if(token!==generation.current)return;
      const raw=e instanceof Error?e.message:String(e);setError(true);setMessage(`${raw}\n${explainSqlError(raw)}`);
      record(/syntax error|incomplete input/.test(raw)?'Синтаксическая ошибка':'Ошибка выполнения',raw);
    } finally {if(token===generation.current)setBusy(false);}
  }
  function record(kind:string,text:string) {const uid=crypto.randomUUID();learning.change(old=>({...old,history:[{uid,id:a.id,time:new Date().toISOString(),kind,message:text,code:draft.code},...old.history]}),`attempt:${uid}`);}
  const isLearning=section==='SQL'||section==='Продолжить обучение';
  return <div className="app-shell">
    <aside className="sidebar"><a className="brand" href="#" onClick={e=>{e.preventDefault();setSection('Продолжить обучение');}}>NULL<span>учиться, чтобы делать</span></a>
      <nav aria-label="Разделы">{navigation.map((name,i)=><button key={name} disabled={!learning.ready} className={section===name?'nav-item active':'nav-item'} onClick={()=>{setSection(name);if(name==='SQL + Python')setCombinedWorkspace(false);if(['SQL','Продолжить обучение','Python','SQL + Python'].includes(name))learning.change(old=>name==='SQL + Python'?{...old,selectedPython:'py-028',lastLanguage:'python'}:name==='Python'?{...old,selectedPython:old.selectedPython??'py-001',lastLanguage:'python'}:old.selectedPython?{...old,lastLanguage:'sql'}:old,'language');}}><span className="nav-number">{String(i+1).padStart(2,'0')}</span>{name}{!['SQL','Продолжить обучение','Прогресс обучения','Настройки и синхронизация','Справочник','Работа над ошибками','Песочница','Python','SQL + Python'].includes(name)&&<span className="soon">позже</span>}</button>)}</nav>
      <div className="sidebar-bottom"><span className="status-dot"/> Локальное выполнение<br/><small>SQLite · версия {currentRelease.version}</small></div>
    </aside>
    <main><header className="topbar"><span>ЛИЧНАЯ ПРАКТИКА / {section.toUpperCase()}</span><span className="badge">ЭТАП {currentRelease.version.split('.').slice(1).join('.')}</span></header>
      <div className="session-notice" aria-live="polite"><strong data-testid="save-status">{learning.status}</strong> · {pwa.status}{learning.failure&&<p className="storage-error" role="alert">{learning.failure}</p>}<button className="text-button" onClick={()=>setSection('Настройки и синхронизация')}>Резервные копии и установка</button>{(pwa.waiting||pwa.updateMessage)&&<strong role="status">Доступно обновление. {pwa.updateMessage} Перед активацией сохраняется backup. PAT после перезапуска вводится заново.</strong>}{pwa.waiting&&<button className="secondary" disabled={!pwa.compatible||pwa.applying||learning.status!=='Сохранено на этом устройстве'} onClick={()=>void pwa.applyUpdate(learning.prepareUpdate)}>Обновить приложение</button>}</div>
      {!learning.ready?<p>Загрузка сохранённого прогресса…</p>:isLearning?<>
        <div className="page-heading"><div><div className="eyebrow">SQL / СИНТЕТИЧЕСКАЯ БАЗА WORKFORCE</div><h1>От запроса — к пониманию.</h1><p className="muted">Подробные объяснения. Настоящий SQL. Столько попыток, сколько нужно.</p></div><div className="course-count"><strong>{assignments.map(a=>drafts[a.id]).filter(x=>x?.passed).length}<span> / {assignments.length}</span></strong><small>заданий проверено</small></div></div>
        <CourseNavigator selectedId={a.id} drafts={drafts} choose={id=>choose(assignments.findIndex(item=>item.id===id))}/>
        <section className="panel lesson-context"><h2>{a.title}</h2><p>{a.topic} · {a.id} · задание: SQLite · движок: SQL.js/WASM (CLI: sqlite3)</p></section>
        <StageNavigation stage={stage} setStage={setLessonStage}/>
        <LessonContent id={a.id} stage={stage} drafts={drafts} choose={id=>choose(assignments.findIndex(a=>a.id===id),stage)} onDialect={setDialect}/>
        <div className="workspace-grid" hidden={introductory}><section className={'panel lesson '+(a.kind==='repair'?'repair-stage':a.kind==='independent'||a.kind==='control'?'independent-stage':'practice-stage')}><div className="assignment-header"><div className="panel-label">ЗАДАНИЕ {String(selected+1).padStart(2,'0')} <span>{a.kind==='repair'?'⚠ ИСПРАВЛЕНИЕ ОШИБКИ':a.kind==='control'?'◇ ЗАКРЕПЛЕНИЕ':a.kind==='independent'?'◇ САМОСТОЯТЕЛЬНО':'▷ ПРАКТИКА'}</span></div>
          <div className="tags"><span>{a.topic}</span><span>Сложность {a.difficulty}/3</span><span>{a.id} · модуль {moduleFor(a.id).id}</span>{practiceMeta[a.id]&&<><span>{practiceLabels[practiceMeta[a.id].format]}</span><span>{stageLabels[practiceMeta[a.id].stage]}</span></>}</div><TaskBrief id={a.id} reference={()=>openReference(a.id)}/><button className="secondary" onClick={()=>setLessonStage('Теория')}>Теория без потери черновика</button><button className="secondary" onClick={()=>setLessonStage('Синтаксис')}>Синтаксис без потери черновика</button></div>
          <details><summary>Перед началом и повторение</summary><p>Ранее: {a.prerequisites.map(id=>assignments.find(x=>x.id===id)?.title).join(', ')||'Не требуется'}.</p><p>Повторить: {a.reviewTopics.join(', ')}. Переходы между заданиями свободны.</p></details>
          <div className="hint-section"><h3>Если зашли в тупик</h3>{hints.slice(0,draft.hints).map((hint,i)=><p className="hint" key={i}><b>{i+1}.</b> {hint}</p>)}<button className="secondary" disabled={draft.hints===4} onClick={()=>update({hints:draft.hints+1})}>{draft.hints===4?'Все подсказки открыты':`Подсказка ${draft.hints+1} из 4`}</button>
            {!draft.revealed?<button className="text-button" onClick={()=>update({revealed:true})}>Показать полное решение</button>:<div className="solution"><pre>{a.solution}</pre><p>{a.explanation}</p><small>Выполнение после просмотра ответа будет отмечено отдельно.</small></div>}</div>
          <label className="notes-label">Мои заметки<textarea maxLength={100000} value={draft.notes} onChange={e=>update({notes:e.target.value})} placeholder="Что помогло понять задачу…"/></label>
        </section>
        <section className="coding-area"><DatabaseExplorer id={a.id}/><div className="panel code-panel" id="sql-editor"><div className="panel-label"><span>solution.sql</span><span>SQLITE · НОВАЯ КОПИЯ ПРИ ЗАПУСКЕ</span></div>{savedDatabase&&<label className="saved-db-toggle"><input type="checkbox" checked={useSaved} disabled={busy} onChange={e=>{setUseSaved(e.target.checked);setResult(undefined);}}/> Выполнять на сохранённой SQLite-копии {savedDatabase.hash.slice(0,8)}. Проверка всегда на исходных данных.</label>}<Suspense fallback={<p className="muted">Загрузка редактора…</p>}><Editor readOnly={busy||pwa.applying} value={draft.code} onChange={code=>update({code,passed:false})}/></Suspense><div className="toolbar"><button className="primary" disabled={busy||dialect!=='sqlite'||!draft.code.trim()} onClick={()=>void act('run')}>▷ Выполнить</button><button className="secondary" disabled={busy||dialect!=='sqlite'||!draft.code.trim()} onClick={()=>void act('check')}>Проверить решение</button>{busy&&<button className="stop" onClick={()=>engine.current.stop()}>Остановить</button>}<button className="text-button" disabled={busy} onClick={()=>{update({code:a.starter,passed:false});setResult(undefined);setMessage('');}}>Сбросить код</button></div></div>
          <section className="panel results"><div className="panel-label">РЕЗУЛЬТАТ <span>{busy?'ВЫПОЛНЯЕТСЯ…':result?`${result.tables.reduce((n,t)=>n+t.values.length,0)} СТРОК`:'ОЖИДАНИЕ ЗАПРОСА'}</span></div><div aria-live="polite">{message&&<p className={error?'feedback error':'feedback'}>{message}</p>}</div>{result?.database&&<div className="toolbar"><button className="secondary" onClick={()=>downloadDatabase(result.database!,a.id+".sqlite")}>Скачать SQLite</button>{result.databaseChanged&&<button className="secondary" onClick={()=>{void learning.saveDatabase(a.id,result.database!).then(()=>{setError(false);setMessage("Копия SQLite сохранена локально и поставлена в очередь синхронизации.");}).catch(e=>{setError(true);setMessage(String(e));});}}>Сохранить изменённую SQLite-копию</button>}</div>}{result?result.tables.length?result.tables.map((table,i)=><ResultTable key={i} table={table}/>):<p className="muted">Команды выполнены. Результирующих таблиц нет.</p>:<div className="empty-result"><span>⌁</span><p>Результат появится здесь</p><small>«Выполнить» показывает данные.<br/>«Проверить» проверяет условие на 3 наборах.</small></div>}</section>
        </section></div>
        <section className="panel history"><details><summary>Сохранённая история попыток и ошибок ({history.length})</summary>{history.slice(0,100).map((h,i)=><p key={i}><small>{new Date(h.time).toLocaleString("ru-RU")} · {h.id} · {h.kind}</small><br/>{h.message}</p>)}{!history.length&&<p className="muted">Проверок пока нет.</p>}</details></section>
      </>:section==='SQL + Python'?<Suspense fallback={<p>Загрузка SQL + Python…</p>}><CombinedPage learning={learning} applying={pwa.applying} initialWorkspace={combinedWorkspace} sql={()=>setSection('Песочница')}/></Suspense>:section==='Python'?<Suspense fallback={<p>Загрузка Python-урока…</p>}><PythonPanel learning={learning} applying={pwa.applying}/></Suspense>:section==='Песочница'?<SqlSandbox learning={learning} settings={()=>setSection('Настройки и синхронизация')} python={()=>{setCombinedWorkspace(true);setSection('SQL + Python');}}/>:section==='Справочник'?<SqlReference key={referenceQuery} initial={referenceQuery} choose={id=>choose(assignments.findIndex(a=>a.id===id))} back={()=>setSection('SQL')}/>:section==='Работа над ошибками'?<ErrorReview state={learning.state} choose={id=>{if(id.startsWith('py-')){learning.change(old=>({...old,selectedPython:id,lastLanguage:'python'}),'python-selection');setSection('Python');}else choose(assignments.findIndex(a=>a.id===id),'Исправление ошибок');}} reference={openReference}/>:section==='Прогресс обучения'?<section className="panel placeholder"><h1>Прогресс обучения</h1><p>Это результаты проверок, а не оценка полного освоения тем.</p>{assignments.map((item,i)=><button className="progress-row" key={item.id} onClick={()=>choose(i)}><span>{item.title}</span><span>{drafts[item.id]?.passed?drafts[item.id].assisted?'✓ С помощью':'✓ Самостоятельно':'Не проверено'}</span></button>)}<h2>Python</h2>{pythonAssignments.map(item=><button className="progress-row" key={item.id} onClick={()=>{learning.change(old=>({...old,selectedPython:item.id,lastLanguage:'python'}),'python-selection');setSection('Python');}}><span>{item.title}</span><span>{drafts[item.id]?.passed?drafts[item.id].assisted?'✓ С помощью':'✓ Самостоятельно':'Не проверено'}</span></button>)}</section>:section==="Настройки и синхронизация"?<LocalDataPanel learning={learning} pwa={pwa} sync={sync}/>:<section className="panel placeholder"><div className="eyebrow">В РАЗРАБОТКЕ</div><h1>{section}</h1><p>Этот раздел появится на следующих этапах. Сейчас доступны 107 заданий модулей 1–6 и сохранённых практик следующих тем.</p><button className="primary" onClick={()=>setSection('SQL')}>К заданиям SQL</button></section>}
      <footer>NULL / Без аккаунта. Без платных сервисов. С практикой.<span>SQLite · SQL.js · этап {currentRelease.version.split('.').slice(1).join('.')}</span></footer>
    </main>
  </div>;
}
