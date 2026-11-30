import { beforeAll, describe, expect, it } from 'vitest';
import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { assignments } from '../content/sql/assignments';
import { validateContent } from '../src/validation/content';
import { checkSql, runSql } from '../src/engines/sqlite-core';
import { equalTable } from '../src/validation/compare';
import { guides, exampleSetup } from '../content/sql/guides';
import { describeDifference, explainSqlError } from '../src/validation/feedback';
import { emptyState, makeBackup, mergeStates, parseBackup } from '../src/storage/model';
let SQL: SqlJsStatic;
beforeAll(async()=>{SQL=await initSqlJs();});
describe('Учебный контент и настоящая SQLite',()=>{
  it('валидирует контент и отвергает повторные ID',()=>{expect(()=>validateContent(assignments)).not.toThrow();expect(()=>validateContent([...assignments,assignments[0]])).toThrow();});
  it.each(assignments)('$id: эталон проходит 3 набора',a=>{expect(checkSql(SQL,a.solution,a.id)).toMatchObject({passed:true,cases:3});});
  const alternatives=[
    'SELECT id,name FROM employees ORDER BY id ASC',
    'SELECT id,name FROM employees WHERE NOT active=0 AND salary>44999 ORDER BY id',
    'SELECT id,name FROM employees WHERE NOT (department_id IS NOT NULL) ORDER BY id',
    'SELECT salary FROM employees WHERE salary IS NOT NULL GROUP BY salary ORDER BY salary DESC LIMIT 3',
    'SELECT e.id,e.name,(SELECT name FROM departments d WHERE d.id=e.department_id) AS department FROM employees e ORDER BY e.id',
    'SELECT d.id AS department_id,(SELECT COUNT(*) FROM employees e WHERE e.department_id=d.id) AS employee_count FROM departments d ORDER BY d.id',
    'WITH x AS (SELECT department_id,AVG(salary) AS avg_salary FROM employees WHERE active=1 AND department_id IS NOT NULL GROUP BY department_id) SELECT * FROM x WHERE avg_salary>=50000 ORDER BY department_id',
    'SELECT id,(unixepoch(ended_at)-unixepoch(started_at))/3600.0 AS hours FROM shifts ORDER BY id',
    'SELECT e.id,(SELECT MAX(s.started_at) FROM shifts s WHERE s.employee_id=e.id) AS last_shift FROM employees e WHERE e.active=1 ORDER BY e.id',
    'UPDATE employees SET salary=salary+salary*0.1 WHERE department_id=1 AND active<>0'
  ];
  it.each(assignments.slice(0,alternatives.length).map((a,i)=>({id:a.id,code:alternatives[i]})))('$id: альтернативное решение на 3 наборах',({id,code})=>expect(checkSql(SQL,code,id)).toMatchObject({passed:true,cases:3}));
  it.each(assignments)('$id: теория полна, пример действительно даёт заявленный результат',a=>{
    const g=guides[a.id];expect(g).toBeDefined();expect(g.commands.length).toBeGreaterThan(2);expect(g.steps.length).toBeGreaterThan(2);expect(g.mistakes.length).toBeGreaterThan(2);expect(g.recap.length).toBeGreaterThan(2);
    expect(g.template).toContain('<');expect(g.writingOrder.length).toBeGreaterThan(50);expect(g.processingOrder.length).toBeGreaterThan(50);
    expect(g.query).not.toContain('employees');expect(g.query).not.toContain('shifts');expect(g.query).not.toBe(a.solution);
    const db=new SQL.Database();try{db.run(g.setup??exampleSetup);const result=db.exec(g.query);expect(equalTable(result[result.length-1],g.result,true,0.00001)).toBe(true);}finally{db.close();}
  });
  it('принимает другой правильный способ решения',()=>{expect(checkSql(SQL,'SELECT e.id, (SELECT MAX(s.started_at) FROM shifts s WHERE s.employee_id=e.id) AS last_shift FROM employees e WHERE e.active=1 ORDER BY e.id','sql-009').passed).toBe(true);});
  it('отклоняет ответ, захардкоженный под первую базу',()=>{expect(checkSql(SQL,"SELECT 5 AS id, 'Elena' AS name",'sql-003')).toMatchObject({passed:false,cases:2});});
  it('обнаруживает потерю сотрудников и ошибочный NULL',()=>{expect(checkSql(SQL,'SELECT e.id,e.name,d.name AS department FROM employees e INNER JOIN departments d ON e.department_id=d.id ORDER BY e.id','sql-005').passed).toBe(false);expect(checkSql(SQL,'SELECT id,name FROM employees WHERE department_id=NULL ORDER BY id','sql-003').passed).toBe(false);});
  it('состояние UPDATE проверяет побочные изменения',()=>{expect(checkSql(SQL,assignments[9].solution+' DELETE FROM shifts;','sql-010').passed).toBe(false);expect(checkSql(SQL,assignments[9].solution+' CREATE TABLE extra(id);','sql-010').passed).toBe(false);});
  it('каждый запуск изолирован',()=>{runSql(SQL,'DELETE FROM shifts;');expect(runSql(SQL,'SELECT COUNT(*) AS n FROM shifts').tables[0].values).toEqual([[5]]);});
  it('показывает исходное сообщение SQLite',()=>{expect(()=>runSql(SQL,'SELECT missing FROM employees')).toThrow('no such column: missing');});
  it('ограничивает вывод и размер кода',()=>{expect(runSql(SQL,'WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<501) SELECT x FROM n').limited).toBe(true);expect(()=>runSql(SQL,' '.repeat(50001))).toThrow('50 КБ');});
  it('показывает несколько SELECT и изменённую структуру',()=>{const r=runSql(SQL,'CREATE TABLE sample(id INTEGER); SELECT 1 AS n; SELECT 2 AS n;');expect(r.tables).toHaveLength(2);expect(r.schema.some(t=>t.values[0]?.[0]==='sample')).toBe(true);});
});
describe('Обратная связь без анализа текста решения',()=>{
  it('называет недостающие/лишние поля и строки',()=>{expect(describeDifference({columns:['x'],values:[]},{columns:['id'],values:[[1]]},true,0).join(' ')).toContain('Отсутствуют столбцы: id');expect(describeDifference({columns:['x'],values:[]},{columns:['id'],values:[[1]]},true,0).join(' ')).toContain('Лишние столбцы: x');});
  it('различает неправильный порядок и дубли',()=>{const t=(values:number[][])=>({columns:['id'],values});expect(describeDifference(t([[2],[1]]),t([[1],[2]]),true,0).join(' ')).toContain('нарушен порядок');expect(describeDifference(t([[1],[1]]),t([[1],[2]]),true,0).join(' ')).toContain('Повторных строк');});
  it('не выдаёт догадки за точную причину',()=>{expect(explainSqlError('near FROM: syntax error')).toContain('Точная причина');expect(explainSqlError('no such table: abc')).toContain('Таблица не найдена');});
});
describe('Резервные копии и объединение',()=>{
  const draft={code:'SELECT 1',hints:1,revealed:false,notes:'заметка'};
  it('круговой экспорт и импорт сохраняет все поля',()=>{const state=emptyState();state.drafts['sql-001']=draft;expect(parseBackup(JSON.stringify(makeBackup(state))).state).toEqual(state);});
  it('отклоняет неизвестные версии, неожиданные секреты и неизвестные ключи',()=>{const backup=makeBackup(emptyState());expect(()=>parseBackup(JSON.stringify({...backup,schemaVersion:99}))).toThrow();expect(()=>parseBackup(JSON.stringify({...backup,token:'secret'}))).toThrow();expect(()=>parseBackup('{bad json')).toThrow();expect(()=>parseBackup(JSON.stringify({...backup,state:{...emptyState(),drafts:JSON.parse('{"__proto__":{}}')}}))).toThrow();});
  it('проверяет ID, hints, типы и размер',()=>{const b=makeBackup(emptyState());for(const patch of [{hints:5},{revealed:'yes'},{code:'x'.repeat(50001)}])expect(()=>parseBackup(JSON.stringify({...b,state:{...b.state,drafts:{'sql-001':{...draft,...patch}}}}))).toThrow();expect(()=>parseBackup(JSON.stringify({...b,state:{...b.state,drafts:{'sql-999':draft}}}))).toThrow();});
  it('при конфликте не перезаписывает текущий черновик',()=>{const local=emptyState(),incoming=emptyState();local.drafts['sql-001']=draft;incoming.drafts['sql-001']={...draft,code:'SELECT 2'};incoming.drafts['sql-002']=draft;const merged=mergeStates(local,incoming);expect(merged.conflicting).toEqual(['sql-001']);expect(merged.state.drafts['sql-001'].code).toBe('SELECT 1');expect(merged.state.drafts['sql-002']).toEqual(draft);});
});
describe('Сравнение результатов',()=>{
  const t=(values:(string|number|null)[][])=>({columns:['value'],values});
  it('различает NULL, строку и число',()=>{expect(equalTable(t([[null]]),t([['NULL']]),false,0)).toBe(false);expect(equalTable(t([[1]]),t([['1']]),false,0)).toBe(false);});
  it('учитывает дубли и необязательный порядок',()=>{expect(equalTable(t([[2],[1],[1]]),t([[1],[2],[1]]),false,0)).toBe(true);expect(equalTable(t([[2],[1],[1]]),t([[1],[2],[2]]),false,0)).toBe(false);expect(equalTable(t([[2],[1]]),t([[1],[2]]),true,0)).toBe(false);});
  it('погрешность допускает взаимно однозначное сопоставление',()=>{expect(equalTable(t([[0.1],[0]]),t([[0],[0.2]]),false,0.11)).toBe(true);expect(equalTable(t([[1.000001]]),t([[1]]),true,0.00001)).toBe(true);});
  it('проверяет имена столбцов',()=>{expect(equalTable({columns:['wrong'],values:[[1]]},t([[1]]),true,0)).toBe(false);});
});
