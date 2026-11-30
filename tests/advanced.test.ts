import {beforeAll,describe,expect,it} from 'vitest';
import initSqlJs,{type SqlJsStatic} from 'sql.js';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import previous from './fixtures/legacy-051.json';
import seedV1 from './fixtures/workforce-v1-sql.json';
import {assignments} from '../content/sql/assignments';
import {advancedSpecs,advancedAssignments} from '../content/sql/advanced';
import {advancedLessons} from '../content/sql/advanced-lessons';
import {guides,exampleSetup} from '../content/sql/guides';
import {courseModules,validateCourse} from '../content/sql/course';
import {seedSql} from '../datasets/workforce';
import {checkSql,runSql} from '../src/engines/sqlite-core';
import {checkNative,native} from '../cli/native';
import {equalTable} from '../src/validation/compare';
import {blankWorkspace} from '../src/sync/merge';
import {decodeWorkspace,encodeWorkspace} from '../src/sync/codec';
import {executeCommand} from '../cli/commands';
import {atomic,readWorkspace,safeFile} from '../cli/files';
let SQL:SqlJsStatic;beforeAll(async()=>{SQL=await initSqlJs();});
const id=(n:number)=>'sql-'+String(n).padStart(3,'0');
describe('5.2: прежний курс и данные неизменны',()=>{
 it('сохраняет точные 56 определений и SQL всех трёх вариантов workforce v1',()=>{expect(assignments.slice(0,56)).toEqual(previous);for(const v of [0,1,2])expect(seedSql(v,1)).toBe(seedV1[v]);});
 it('добавляет 51 задачу и покрывает модули без потери старых ID',()=>{expect(assignments).toHaveLength(107);expect(advancedAssignments).toHaveLength(51);expect(courseModules.slice(3,6).map(m=>m.assignmentIds.length)).toEqual([18,18,18]);expect(()=>validateCourse()).not.toThrow();expect(new Set(assignments.map(a=>a.id)).size).toBe(107);});
 it('действительно использует нулевые/отрицательные суммы и грязный текст в v2',()=>{
  const q="SELECT id,name,salary FROM employees WHERE id IN (10,12,13) ORDER BY id";
  const r=runSql(SQL,q,undefined,2);expect(r.tables[0].values).toEqual([[10,'  Nora  ',0],[12,'',32000],[13,"O'Neil",-100]]);expect(runSql(SQL,q).tables[0].values).toEqual([]);
  expect(native({code:q,seedSql:seedSql(0,2)}).tables).toEqual(r.tables);
 });
 it.each(Object.entries(advancedLessons))('%s: полная теория и пример обоими движками',(_,g)=>{
  expect(g.overview.length).toBeGreaterThan(400);expect(g.commands.length).toBeGreaterThanOrEqual(3);expect(g.steps.length).toBeGreaterThanOrEqual(4);expect(g.mistakes.length).toBeGreaterThanOrEqual(3);expect(g.contrasts?.length).toBeGreaterThanOrEqual(3);expect(g.recap.length).toBeGreaterThanOrEqual(3);expect(g.limits?.length).toBeGreaterThan(0);
  const db=new SQL.Database();try{db.run(g.setup??exampleSetup);const actual=db.exec(g.query).at(-1)!;expect(equalTable(actual,g.result,true,0.00001)).toBe(true);}finally{db.close();}
  expect(native({code:g.query,seedSql:g.setup??exampleSetup}).tables).toEqual([g.result]);
 });
});
describe('Новые решения: результат вместо текста',()=>{
 it.each(advancedSpecs)('$number: другая корректная запись принимается SQL.js и native',s=>{expect(checkSql(SQL,s.alternative,id(s.number))).toMatchObject({passed:true,cases:3});expect(checkNative(id(s.number),s.alternative)).toMatchObject({passed:true,cases:3});});
 it.each(advancedSpecs)('$number: характерная ошибка не принимается',s=>{const a=checkSql(SQL,s.wrong,id(s.number)),b=checkNative(id(s.number),s.wrong);expect(a.passed).toBe(false);expect(b.passed).toBe(false);expect(a.cases).toBe(b.cases);});
 it.each(advancedAssignments)('$id: metadata, подсказки и roundtrip с datasetVersion 2',async a=>{
  expect(a.hints).toHaveLength(4);expect(new Set(a.hints).size).toBe(4);expect(a.hints.every(h=>h.length>20)).toBe(true);expect(a.explanation.length).toBeGreaterThan(70);expect(a.theory).toBe(guides[a.id].overview);expect(a.example).not.toMatch(/employees|departments|shifts/);expect(a.example).not.toBe(a.solution);
  const w=blankWorkspace();w.state.selectedId=a.id;w.state.drafts[a.id]={code:a.solution,notes:'Сохранить',hints:1,revealed:false,passed:true,assisted:true};const files=await encodeWorkspace(w);expect(JSON.parse(files[`progress/assignments/${a.id}.json`].content).datasetVersion).toBe(2);expect((await decodeWorkspace(files)).state).toEqual(w.state);
 });
 it('CLI создаёт отдельный v2 оригинал и не перезаписывает исходный v1',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'null-advanced-')),tool=path.resolve('dist-cli/null-cli.mjs');
  try{
   await executeCommand('open','sql-001',{workspace:root,tool});const v1=fs.readFileSync(safeFile(root,'.null-local/original/workforce-v1.sqlite'));
   await executeCommand('open','sql-107',{workspace:root,tool});expect(fs.readFileSync(safeFile(root,'.null-local/original/workforce-v1.sqlite'))).toEqual(v1);expect(fs.existsSync(safeFile(root,'.null-local/original/workforce-v2.sqlite'))).toBe(true);
   atomic(root,'solutions/sql/sql-107.sql',assignments.find(a=>a.id==='sql-107')!.solution);expect((await executeCommand('check',undefined,{workspace:root,tool})).code).toBe(0);const w=await readWorkspace(root);expect(w.state.drafts['sql-107'].passed).toBe(true);expect(JSON.parse(w.state.history[0].message.split('NULL_CHECK_V1 ')[1]).datasetVersion).toBe(2);
   expect(fs.readFileSync(safeFile(root,'.null-local/lessons/sql-107/assignment.md'),'utf8')).toContain('Столбцы результата: department_id, active_count, missing_salary_count');
   expect(JSON.parse(fs.readFileSync(safeFile(root,'.null-local/lessons/sql-107/check-spec.json'),'utf8')).datasetVersion).toBe(2);
   expect(fs.readFileSync(safeFile(root,'.null-local/lessons/sql-107/csv/employees.csv'),'utf8')).toContain('  Nora  ');
  }finally{if(path.dirname(path.resolve(root))!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('null-advanced-'))throw Error('Unsafe cleanup');for(const version of [1,2]){const file=safeFile(root,`.null-local/original/workforce-v${version}.sqlite`);if(fs.existsSync(file))fs.chmodSync(file,0o666);}fs.rmSync(root,{recursive:true});}
 },15000);
});
