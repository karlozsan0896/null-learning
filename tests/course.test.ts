import {beforeAll,describe,expect,it} from 'vitest';
import initSqlJs,{type SqlJsStatic} from 'sql.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import legacy from './fixtures/legacy-assignments-v1.json';
import {assignments} from '../content/sql/assignments';
import {basicSpecs,basicsAssignments} from '../content/sql/basics';
import {basicLessons,basicLessonTitles} from '../content/sql/basics-lessons';
import {courseModules,moduleFor,practiceMeta,validateCourse} from '../content/sql/course';
import {exampleSetup,guides} from '../content/sql/guides';
import {checkSql} from '../src/engines/sqlite-core';
import {equalTable} from '../src/validation/compare';
import {checkNative,native} from '../cli/native';
import {blankWorkspace,mergeWorkspaces} from '../src/sync/merge';
import {decodeWorkspace,encodeWorkspace,stable} from '../src/sync/codec';
import {makeBackup,parseBackup} from '../src/storage/model';
import {validateContent} from '../src/validation/content';
import {executeCommand} from '../cli/commands';
import {readWorkspace,atomic,safeFile} from '../cli/files';
import {prepareMaterials} from '../cli/materials';
let SQL:SqlJsStatic;beforeAll(async()=>{SQL=await initSqlJs();});
const idOf=(s:typeof basicSpecs[number])=>`sql-${String(s.number).padStart(3,'0')}`;
describe('Карта курса и неизменность опубликованного контента',()=>{
 it('сохраняет все 10 опубликованных определений побайтно после JSON-сериализации',()=>{
   expect(JSON.stringify(assignments.slice(0,10))).toBe(JSON.stringify(legacy));
 });
 it('покрывает 56 заданий, 50 в первых трёх модулях и план около 260 без циклов',()=>{
   expect(assignments).toHaveLength(107);expect(basicSpecs).toHaveLength(46);expect(courseModules).toHaveLength(12);
   expect(courseModules.slice(0,3).map(m=>m.assignmentIds.length)).toEqual([16,20,14]);
   expect(courseModules.reduce((n,m)=>n+m.target,0)).toBe(260);expect(()=>validateCourse()).not.toThrow();expect(()=>validateContent(assignments)).not.toThrow();
   for(const m of courseModules.slice(0,3)){const stages=m.assignmentIds.flatMap(id=>practiceMeta[id]?[practiceMeta[id].stage]:[]);for(const stage of ['guided','practice','transfer','control'])expect(stages).toContain(stage);}
 });
 it('не допускает цикл предпосылок, неверные метаданные и неполную теорию',()=>{
   const copy=structuredClone(assignments);copy[0].prerequisites=['sql-002'];expect(()=>validateContent(copy)).toThrow('Цикл');
   expect(Object.keys(basicLessons)).toHaveLength(15);expect(Object.keys(basicLessonTitles).sort()).toEqual(Object.keys(basicLessons).sort());
 });
 it.each(Object.entries(basicLessons))('%s: подробное объяснение и настоящий пример',(_,g)=>{
   expect(g.overview.length).toBeGreaterThan(450);expect(g.commands.length).toBeGreaterThanOrEqual(3);expect(g.steps).toHaveLength(4);expect(g.mistakes.length).toBeGreaterThanOrEqual(3);expect(g.contrasts?.length).toBeGreaterThanOrEqual(3);expect(g.limits?.length).toBeGreaterThan(0);
   expect(g.writingOrder.length).toBeGreaterThan(100);expect(g.processingOrder.length).toBeGreaterThan(100);expect(g.recap).toHaveLength(3);
   const db=new SQL.Database();try{db.run(exampleSetup);const result=db.exec(g.query).at(-1)!;expect(equalTable(result,g.result,true,0.00001)).toBe(true);}finally{db.close();}
   expect(native({code:g.query,seedSql:exampleSetup}).tables).toEqual([g.result]);
 });
});
describe('Новые задания: альтернативы, ошибки и спецификация',()=>{
 it.each(basicSpecs)('$number: альтернативный запрос проходит обе проверки',s=>{
   const id=idOf(s);expect(checkSql(SQL,s.alternative,id)).toMatchObject({passed:true,cases:3});expect(checkNative(id,s.alternative)).toMatchObject({passed:true,cases:3});
 });
 it.each(basicSpecs)('$number: типичная неверная версия отвергается одинаково',s=>{
   const a=checkSql(SQL,s.wrong,idOf(s)),b=checkNative(idOf(s),s.wrong);expect(a.passed).toBe(false);expect(b.passed).toBe(false);expect(b.cases).toBe(a.cases);
 });
 it.each(basicsAssignments)('$id: материал, подсказки и версия доступны обоим клиентам',async a=>{
   expect(a.hints).toHaveLength(4);expect(new Set(a.hints).size).toBe(4);expect(a.hints.every(h=>h.length>20)).toBe(true);
   const g=guides[a.id];expect(a.theory).toBe(g.overview);expect(a.example).toBe(g.query);expect(g.query).not.toBe(a.solution);expect(g.query).not.toMatch(/employees|shifts|departments/);
   expect(a.validation.ordered).toBe(moduleFor(a.id).id===3);expect(a.validation.mode).toBe('result');
   const w=blankWorkspace();w.state.selectedId=a.id;w.state.drafts[a.id]={code:a.solution,notes:'заметка',hints:2,revealed:false,passed:true,assisted:true};
   const f=await encodeWorkspace(w);expect(JSON.parse(f[`assignments/${a.id}.json`].content)).toEqual(a);expect((await decodeWorkspace(f)).state).toEqual(w.state);
   expect(parseBackup(JSON.stringify(makeBackup(w.state))).state).toEqual(w.state);
 });
});
describe('Перенос прогресса и материалы VS Code',()=>{
 it('старый прогресс, заметки, подсказки, история и конфликт не теряются после нового задания',async()=>{
   const old=blankWorkspace();old.state.drafts['sql-001']={code:legacy[0].solution,notes:'С телефона',hints:1,revealed:true,passed:true,assisted:true};old.state.history=[{uid:'old-1',id:'sql-001',kind:'Ошибка',time:'2026-11-28',message:'no such column: x',code:'SELECT x'}];
   const incoming=structuredClone(old);incoming.state.selectedId='sql-056';incoming.state.drafts['sql-056']={code:assignments.find(a=>a.id==='sql-056')!.solution,notes:'На ПК',hints:0,revealed:false,passed:true,assisted:false};
   const merged=await mergeWorkspaces(old,old,incoming),roundtrip=await decodeWorkspace(await encodeWorkspace(merged));
   expect(roundtrip.state.drafts['sql-001']).toEqual(old.state.drafts['sql-001']);expect(roundtrip.state.history).toEqual(old.state.history);expect(roundtrip.state.selectedId).toBe('sql-056');expect(roundtrip.state.drafts['sql-056'].passed).toBe(true);
 });
 it('CLI готовит новую задачу, полный урок и pickString, не затрагивая старое решение',async()=>{
   const root=fs.mkdtempSync(path.join(os.tmpdir(),'null-course-'));
   try{
     const tool=path.resolve('dist-cli/null-cli.mjs');await executeCommand('open','sql-001',{workspace:root,tool});atomic(root,'solutions/sql/sql-001.sql',legacy[0].solution);
     await executeCommand('open','sql-056',{workspace:root,tool});const w=await readWorkspace(root);expect(w.state.selectedId).toBe('sql-056');expect(w.state.drafts['sql-001'].code).toBe(legacy[0].solution);
     expect(fs.readFileSync(safeFile(root,'.null-local/lessons/sql-056/theory.md'),'utf8')).toContain('OFFSET');expect(fs.readFileSync(safeFile(root,'.null-local/lessons/sql-056/theory.md'),'utf8')).toContain('Особенности SQLite');
     const tasks=JSON.parse(fs.readFileSync(safeFile(root,'.vscode/tasks.json'),'utf8'));expect(tasks.inputs[0].options).toHaveLength(107);expect(tasks.inputs[0].options.at(-1).value).toBe('sql-107');
     const spec=JSON.parse(fs.readFileSync(safeFile(root,'.null-local/lessons/sql-056/check-spec.json'),'utf8'));expect(spec).toMatchObject({id:'sql-056',assignmentVersion:1,runnerVersion:1,variants:[0,1,2]});
     atomic(root,'solutions/sql/sql-056.sql',assignments.find(a=>a.id==='sql-056')!.solution);expect((await executeCommand('check',undefined,{workspace:root,tool})).code).toBe(0);expect((await readWorkspace(root)).state.drafts['sql-056'].passed).toBe(true);
   }finally{
     if(path.dirname(path.resolve(root))!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('null-course-'))throw new Error('Unsafe cleanup');
     const original=safeFile(root,'.null-local/original/workforce-v1.sqlite');if(fs.existsSync(original))fs.chmodSync(original,0o666);fs.rmSync(root,{recursive:true});
   }
 },15000);
});
