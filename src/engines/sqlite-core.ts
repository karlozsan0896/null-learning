import type { Database, SqlJsStatic } from 'sql.js';
import { seedSql, SEEDS } from '../../datasets/workforce';
import { assignments } from '../../content/sql/assignments';
import { equalTable } from '../validation/compare';
import { describeDifference } from '../validation/feedback';
import { LIMITS, type TableResult, type Execution, type Verdict } from './types';
export function execute(db: Database, code: string, finishAll=false): { tables: TableResult[]; limited: boolean } {
  if (new TextEncoder().encode(code).length > LIMITS.codeBytes) throw new Error('Код превышает лимит 50 КБ.');
  const tables: TableResult[] = [];
  let limited=false, count=0, rows=0;
  for (const statement of db.iterateStatements(code)) {
    if (++count>LIMITS.statements) throw new Error('Не более 100 SQL-команд за запуск.');
    const columns=statement.getColumnNames();
    const values: TableResult['values']=[];
    while(statement.step()) {
      if (++rows>LIMITS.rows) { limited=true;if(finishAll)continue;break; }
      const row=statement.get();
      if (row.some(v => (typeof v==='string' && v.length>LIMITS.textLength) || (v instanceof Uint8Array && v.length>LIMITS.textLength))) {
        throw new Error('Значение в результате превышает 2000 символов/байт. Уменьшите результат.');
      }
      values.push(row);
    }
    if(columns.length) tables.push({columns,values});
    if(limited&&!finishAll) break;
  }
  if(db.export().byteLength>LIMITS.databaseBytes) throw new Error('База превышает лимит 16 МБ.');
  return {tables,limited};
}
export function createDatabase(SQL: SqlJsStatic, variant=0,datasetVersion=1): Database {
  const db=new SQL.Database();
  db.run('PRAGMA max_page_count=3906; PRAGMA temp_store=MEMORY;');
  db.run(seedSql(variant,datasetVersion));
  return db;
}
export function getSchema(db: Database): TableResult[] {
  const names=db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")[0];
  return (names?.values ?? []).map(([name])=>({columns:['table','column','type','nullable','primary_key'],values:
    db.exec(`PRAGMA table_info("${String(name).replaceAll('"','""')}")`)[0].values.map(row=>[String(name),row[1],row[2],row[3]===1?'нет':'да',row[5]])}));
}
export function runSql(SQL: SqlJsStatic, code: string,base?:Uint8Array,datasetVersion=1): Execution {
  if(base&&base.byteLength>LIMITS.databaseBytes)throw new Error('SQLite-файл превышает 16 МБ.');
  const start=performance.now(), db=base?new SQL.Database(base):datasetVersion===0?new SQL.Database():createDatabase(SQL,0,datasetVersion);
  if(base||datasetVersion===0)db.run('PRAGMA foreign_keys=ON; PRAGMA max_page_count=3906;');
  if(!base&&datasetVersion===0)db.run('PRAGMA user_version=1;');
  try {
    const before=db.export(),result=execute(db,code,datasetVersion===0),schema=getSchema(db),database=db.export();
    const databaseChanged=before.length!==database.length||before.some((v,i)=>v!==database[i]);
    return {...result,schema,database,databaseChanged,elapsed:Math.round(performance.now()-start)};
  }
  finally { db.close(); }
}
export function checkSql(SQL: SqlJsStatic, code: string, assignmentId: string): Verdict {
  const a=assignments.find(x=>x.id===assignmentId);
  if(!a) throw new Error('Неизвестное задание.');
  for(const seed of SEEDS) {
    const actual=createDatabase(SQL,seed,a.dataset.version), expected=createDatabase(SQL,seed,a.dataset.version);
    try {
      if(a.validation.mode==='result') { actual.run('PRAGMA query_only=ON'); expected.run('PRAGMA query_only=ON'); }
      const result=execute(actual,code), reference=execute(expected,a.solution);
      let left=result.tables, right=reference.tables;
      if(a.validation.mode==='state') {
        left=a.validation.stateQueries!.flatMap(query=>actual.exec(query));
        right=a.validation.stateQueries!.flatMap(query=>expected.exec(query));
      }
      if(result.limited || left.length!==right.length || !left.every((t,i)=>equalTable(t,right[i],a.validation.ordered,a.validation.tolerance))) {
        const notes:string[]=[];
        if(result.limited) notes.push('Результат превышает лимит 500 строк: усечённые данные не принимаются.');
        if(left.length!==right.length)notes.push(`Таблиц результата: получено ${left.length}, ожидалось ${right.length}. Проверьте, не осталось ли лишних SELECT.`);
        left.forEach((table,i)=>{if(right[i]) {
          const details=describeDifference(table,right[i],a.validation.ordered,a.validation.tolerance);
          if(details.length)notes.push(`${a.validation.mode==='state'?'Состояние базы, проверка '+(i+1):'Таблица результата '+(i+1)}: ${details.join(' ')}`);
        }});
        return {passed:false,message:`Набор ${seed+1} из ${SEEDS.length}: решение пока не соответствует условию.\n${notes.join('\n')}\nЭто сравнение результатов, а не определение точной причины ошибки. Подсказки доступны по очереди.`,cases:seed+1};
      }
    } finally { actual.close(); expected.close(); }
  }
  return {passed:true,message:'Верно: решение прошло все 3 набора данных.',cases:SEEDS.length};
}
