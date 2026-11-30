import {beforeAll,describe,it,expect} from 'vitest';
import init,{type SqlJsStatic} from 'sql.js';
import {assignments} from '../content/sql/assignments';
import briefs from '../content/sql/task-briefs.json';
import {guides,exampleSetup} from '../content/sql/guides';
import {referenceArticles,searchReference,dialectNotes} from '../content/sql/reference';
import {execute} from '../src/engines/sqlite-core';
import {seedSql} from '../datasets/workforce';
import {reviewPlan} from '../src/learning/review';
import {emptyState,makeBackup,parseBackup,type Attempt} from '../src/storage/model';
import {encodeWorkspace,decodeWorkspace} from '../src/sync/codec';
import {mergeWorkspaces,blankWorkspace} from '../src/sync/merge';
let SQL:SqlJsStatic;beforeAll(async()=>{SQL=await init();});
describe('5.3: условия и справочник',()=>{
 it('аудит покрывает ровно все 107 ID',()=>expect(Object.keys(briefs).sort()).toEqual(assignments.map(a=>a.id).sort()));
 it.each(assignments)('$id: таблицы и выходные столбцы соответствуют реальной базе всех вариантов',a=>{
  const b=briefs[a.id as keyof typeof briefs];expect(b.state).toBe(a.validation.mode==='state');expect(a.description.length).toBeGreaterThan(50);
  if(a.id!=='sql-014')expect(b.tables.length).toBeGreaterThan(0);
  const used=[...a.solution.matchAll(/\b(employees|departments|shifts)\b/g)].map(m=>m[1]);for(const table of used)expect(b.tables).toContain(table);
  for(const variant of [0,1,2]){const db=new SQL.Database();try{db.run(seedSql(variant,a.dataset.version));const result=execute(db,a.solution).tables.at(-1);expect(result?.columns??[]).toEqual(b.columns);}finally{db.close();}}
 });
 it('все изучаемые конструкции и задания доступны через справочник без нового контента',()=>{
  expect(new Set(referenceArticles.flatMap(a=>a.related)).size).toBe(107);
  for(const a of referenceArticles){expect(dialectNotes(a.id).length).toBeGreaterThan(0);for(const c of a.guide.commands)expect(searchReference(c.term).some(x=>x.id===a.id)).toBe(true);}
  for(const word of ['JOIN','HAVING','CASE','julianday','UPDATE','COUNT','LIKE','OFFSET','NULLIF'])expect(searchReference(word).length).toBeGreaterThan(0);
  expect(searchReference('несуществующая_конструкция')).toEqual([]);
 });
 it.each(referenceArticles)('$id: пример справочника исполняется с заявленным результатом',a=>{const db=new SQL.Database();try{db.run(a.guide.setup??exampleSetup);expect(db.exec(a.guide.query).at(-1)).toEqual(a.guide.result);}finally{db.close();}});
});
const attempt=(uid:string,time:string,kind:string):Attempt=>({uid,id:'sql-001',time,kind,code:kind==='Успешная проверка'?assignments[0].solution:'SELECT unknown FROM employees',message:kind==='Успешная проверка'?'Верно':'no such column: unknown'});
describe('5.3: повторение из синхронизируемой истории',()=>{
 it('не выдумывает ошибки и игнорирует обычные выполнения/неверную дату',()=>{const s=emptyState();s.history=[attempt('run','2026-11-01','Выполнение'),attempt('bad','not-a-date','Ошибка выполнения')];expect(reviewPlan(s)).toEqual([]);});
 it('ошибка, исправление, интервал и повторная ошибка',()=>{const s=emptyState();s.history=[attempt('e','2026-11-01T10:00:00Z','Ошибка выполнения')];expect(reviewPlan(s,Date.parse('2026-11-01T12:00:00Z'))[0]).toMatchObject({corrected:false,streak:0,dueNow:true});s.history.push(attempt('s','2026-11-01T11:00:00Z','Успешная проверка'));expect(reviewPlan(s,Date.parse('2026-11-01T12:00:00Z'))[0]).toMatchObject({corrected:true,streak:1,dueNow:false});s.history.push(attempt('s2','2026-11-02T11:00:00Z','Успешная проверка'));expect(reviewPlan(s)[0].due).toBe(Date.parse('2026-11-05T11:00:00Z'));s.history.push(attempt('e2','2026-11-03T11:00:00Z','Логическая ошибка'));expect(reviewPlan(s)[0]).toMatchObject({corrected:false,streak:0});});
 it('повторные проверки в тот же UTC день не увеличивают интервал',()=>{const s=emptyState();s.history=[attempt('s','2026-11-01T11:00:00Z','Успешная проверка'),attempt('s2','2026-11-01T12:00:00Z','Успешная проверка')];expect(reviewPlan(s)[0].streak).toBe(1);});
 it('история и расписание переживают backup, wire и независимое слияние двух устройств',async()=>{const s=emptyState();s.history=[attempt('e','2026-11-01T10:00:00Z','Ошибка выполнения')];const incoming=blankWorkspace();incoming.state.history=[attempt('s','2026-11-02T10:00:00Z','Успешная проверка')];const decoded=await decodeWorkspace(await encodeWorkspace({state:parseBackup(JSON.stringify(makeBackup(s))).state,copies:[]}));const merged=await mergeWorkspaces(blankWorkspace(),decoded,incoming);expect(reviewPlan(merged.state)[0]).toMatchObject({corrected:true,streak:1});expect(merged.state.history).toHaveLength(2);});
});
