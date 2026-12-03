import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import initSqlJs,{type SqlJsStatic} from 'sql.js';
import {assignments} from '../content/sql/assignments';
import {checkSql,runSql} from '../src/engines/sqlite-core';
import {equalTable} from '../src/validation/compare';
import {blankWorkspace} from '../src/sync/merge';
import {decodeWorkspace,encodeWorkspace,stable,toBase64} from '../src/sync/codec';
import {makeBackup,parseBackup} from '../src/storage/model';
import {native,checkNative} from '../cli/native';
import {executeCommand,type Options} from '../cli/commands';
import {atomic,ConcurrentEdit,localJson,readFiles,readWorkspace,safeFile,saveLocal,sha,writeWorkspace} from '../cli/files';
import {GitStore,parseRemote,verifyPrivate} from '../cli/git-store';
import {syncWorkspace} from '../cli/sync';
import type {Workspace} from '../src/sync/types';
vi.mock('node:child_process',async importOriginal=>{
  const original=await importOriginal<typeof import('node:child_process')>();
  return {...original,spawnSync:vi.fn(original.spawnSync)};
});

let SQL:SqlJsStatic;
const testRoot=fs.mkdtempSync(path.join(os.tmpdir(),'null-cli-test-'));
let sequence=0;
function folder(){const p=path.join(testRoot,String(++sequence));fs.mkdirSync(p);return p;}
const draft=(code='SELECT id',notes='')=>({code,notes,hints:0,revealed:false,passed:false,assisted:false});
const options=(workspace:string):Options=>({workspace,tool:path.resolve('dist-cli/null-cli.mjs')});
const command=(root:string,cmd:string,id?:string,extra:Partial<Options>={})=>executeCommand(cmd,id,{...options(root),...extra});
const sqlFile=(root:string,id:string,code:string)=>atomic(root,`solutions/sql/${id}.sql`,code);
beforeAll(async()=>{SQL=await initSqlJs();});
afterAll(()=>{
  // Only remove the exact temporary directory created above; never follow junctions.
  const resolved=path.resolve(testRoot);
  if(path.dirname(resolved)!==path.resolve(os.tmpdir())||!path.basename(resolved).startsWith('null-cli-test-'))throw new Error('Unsafe test cleanup');
  function writable(dir:string){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isSymbolicLink())continue;if(e.isDirectory())writable(p);else fs.chmodSync(p,0o666);}}
  writable(resolved);fs.rmSync(resolved,{recursive:true});
});

describe('SQL.js и локальный SQLite: одна спецификация',()=>{
  it.each(assignments)('$id: эталон проходит в обоих движках на 3 наборах',a=>{
    expect(checkNative(a.id,a.solution)).toMatchObject({passed:true,cases:3});
    expect(checkSql(SQL,a.solution,a.id)).toMatchObject({passed:true,cases:3});
  });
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
  it.each(assignments.slice(0,alternatives.length).map((a,i)=>({id:a.id,code:alternatives[i]})))('$id: альтернативный SQL проходит в обоих движках',({id,code})=>{
    expect(checkNative(id,code)).toMatchObject({passed:true,cases:3});expect(checkSql(SQL,code,id)).toMatchObject({passed:true,cases:3});
  });
  const wrong=[
    ['sql-001','SELECT name,id FROM employees ORDER BY id'],
    ['sql-001','SELECT id,name FROM employees ORDER BY id DESC'],
    ['sql-001','SELECT id,name FROM employees UNION ALL SELECT id,name FROM employees ORDER BY id'],
    ['sql-003','SELECT id,name FROM employees WHERE department_id=NULL ORDER BY id'],
    ['sql-003',"SELECT 5 AS id,'Elena' AS name"],
    ['sql-005','SELECT e.id,e.name,d.name AS department FROM employees e JOIN departments d ON d.id=e.department_id ORDER BY e.id'],
    ['sql-010',assignments[9].solution+' DELETE FROM shifts;'],
    ['sql-010',assignments[9].solution+' CREATE TABLE extra(id);'],
    ['sql-001',assignments[0].solution+' SELECT 1;']
  ];
  it.each(wrong)('%s: неверный результат отвергается одинаково (%s)',(id,code)=>{
    const a=checkNative(id,code),b=checkSql(SQL,code,id);expect(a.passed).toBe(false);expect(a.cases).toBe(b.cases);expect(a.passed).toBe(b.passed);
  });
  it.each([
    "SELECT NULL AS n,1 AS x,'1' AS s,x'00ff' AS b UNION ALL SELECT NULL,1,'1',x'00ff'",
    "SELECT 'a;b' AS text; -- комментарий\nSELECT 1 AS n WHERE 0;",
    'SELECT 1.000001 AS value UNION ALL SELECT 1.0',
    'BEGIN; UPDATE employees SET salary=1; ROLLBACK; SELECT salary FROM employees ORDER BY id;'
  ])('значения, NULL, BLOB, дубли, порядок и несколько команд: %s',code=>{
    const a=native({code}),b=runSql(SQL,code);expect(a.tables).toHaveLength(b.tables.length);
    a.tables.forEach((t,i)=>expect(equalTable(t,b.tables[i],true,0.00001)).toBe(true));
    expect(runSql(SQL,'SELECT * FROM employees ORDER BY id',a.database).tables).toEqual(runSql(SQL,'SELECT * FROM employees ORDER BY id',b.database).tables);
  });
  it('числовой допуск и ошибки состояния используют общий comparator',()=>{
    const expected=runSql(SQL,'SELECT 1.0 AS value').tables[0];
    expect(equalTable(native({code:'SELECT 1.000001 AS value'}).tables[0],expected,true,0.00001)).toBe(true);
    expect(equalTable(native({code:'SELECT 1.01 AS value'}).tables[0],expected,true,0.00001)).toBe(false);
  });
  it('оба движка отклоняют незавершённую транзакцию записи',()=>{
    const code='BEGIN; '+assignments[9].solution;
    expect(()=>checkNative('sql-010',code)).toThrow(/busy|locked/);
    expect(()=>checkSql(SQL,code,'sql-010')).toThrow(/busy|locked/);
  });
  it('показывает исходную ошибку SQLite и ограничивает данные',()=>{
    expect(()=>native({code:'SELECT missing FROM employees'})).toThrow('no such column: missing');
    expect(native({code:'WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<501) SELECT x FROM n'})).toMatchObject({limited:true});
    expect(()=>native({code:' '.repeat(50001)})).toThrow('50 КБ');
    expect(()=>native({code:'SELECT zeroblob(2001)'})).toThrow('2000');
    expect(()=>native({code:Array(101).fill('SELECT 1;').join('')})).toThrow('100');
  });
  it('ограничивает время бесконечного вычисления',()=>{
    expect(()=>native({code:'WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n) SELECT sum(x) FROM n'})).toThrow(/interrupted|лимит времени/);
  },10000);
  it('не разрешает SQL доступ к файлам, расширениям и отключение query_only',()=>{
    const escape=path.join(testRoot,'escape.sqlite').replaceAll('\\','/');
    for(const code of [`ATTACH DATABASE '${escape}' AS outside`,`VACUUM INTO '${escape}'`,"SELECT load_extension('anything')",'PRAGMA writable_schema=ON','PRAGMA query_only=OFF'])expect(()=>native({code,readOnly:true})).toThrow();
    expect(fs.existsSync(escape)).toBe(false);
    expect(()=>native({code:'DELETE FROM employees',readOnly:true})).toThrow();
  });
  it('не передаёт токены и PYTHONPATH процессу SQLite',()=>{
    vi.stubEnv('GITHUB_TOKEN','FAKE_SECRET_ONLY');vi.stubEnv('PYTHONPATH','FAKE_INJECTION_ONLY');
    try{native({code:'SELECT 1'});const call=vi.mocked(spawnSync).mock.calls.at(-1)!;const env=(call[2] as any).env;expect(env.GITHUB_TOKEN).toBeUndefined();expect(env.PYTHONPATH).toBeUndefined();expect(JSON.stringify(call)).not.toContain('FAKE_SECRET_ONLY');expect(call[1]).toEqual(expect.arrayContaining(['-I','-S','-B']));}
    finally{vi.unstubAllEnvs();}
  });
});

describe('CLI офлайн, файлы и сохранность',()=>{
  it('готовит материалы, CSV, SQLite и process-задачи, сохраняя чужие задачи',async()=>{
    const root=folder();atomic(root,'.vscode/tasks.json',JSON.stringify({tasks:[{label:'My task',type:'process',command:'node'}]}));
    await command(root,'open','sql-005');
    for(const rel of ['assignment.md','theory.md','schema.md','check-spec.json','csv/employees.csv'])expect(fs.existsSync(safeFile(root,'.null-local/lessons/sql-005/'+rel))).toBe(true);
    const theory=fs.readFileSync(safeFile(root,'.null-local/lessons/sql-005/theory.md'),'utf8');expect(theory).toContain('Разбор');expect(theory).not.toContain(assignments[4].solution);
    expect((await readWorkspace(root)).state.selectedId).toBe('sql-005');
    const tasks=JSON.parse(fs.readFileSync(safeFile(root,'.vscode/tasks.json'),'utf8')).tasks;expect(tasks).toHaveLength(28);expect(tasks.some((t:any)=>t.label==='NULL: Песочница выполнить')).toBe(true);expect(tasks[0].label).toBe('My task');expect(tasks.slice(1).every((t:any)=>t.type==='process'&&t.args[2]==='${workspaceFolder}')).toBe(true);
    expect(fs.readFileSync(safeFile(root,'.null-local/lessons/sql-005/csv/employees.csv'),'utf8')).toContain('\\N');
    expect(fs.readFileSync(safeFile(root,'.null-local/work/sql-005.sqlite')).subarray(0,16).toString()).toBe('SQLite format 3\0');
    expect(Object.keys(readFiles(root)).some(p=>p.includes('.null-local')||p.includes('.vscode'))).toBe(false);
  });
  it('run сохраняет рабочую базу, общий SQLite и попытку, reset оставляет код',async()=>{
    const root=folder();await command(root,'open','sql-010');const original=fs.readFileSync(safeFile(root,'.null-local/original/workforce-v1.sqlite'));
    sqlFile(root,'sql-010','UPDATE employees SET salary=123 WHERE id=1; SELECT salary FROM employees WHERE id=1;');
    expect((await command(root,'run')).text).toContain('123');expect(fs.readFileSync(safeFile(root,'.null-local/original/workforce-v1.sqlite'))).toEqual(original);
    const w=await readWorkspace(root);expect(w.state.history).toHaveLength(1);expect(Object.keys(w.state.databases!)).toHaveLength(1);
    expect((await command(root,'run',undefined,{schema:true})).text).toContain('employees');
    await command(root,'reset');expect((await readWorkspace(root)).state.drafts['sql-010'].code).toContain('123');
    expect(fs.readdirSync(safeFile(root,'.null-local/database-snapshots'))).toHaveLength(1);
    expect(fs.readFileSync(safeFile(root,'.null-local/work/sql-010.sqlite'))).toEqual(original);
    await command(root,'reset',undefined,{saved:true});expect(fs.readFileSync(safeFile(root,'.null-local/work/sql-010.sqlite'))).not.toEqual(original);
  });
  it('check берёт исходные наборы, сохраняет общий passed и доказательство, правка сбрасывает passed',async()=>{
    const root=folder();await command(root,'open','sql-010');sqlFile(root,'sql-010',assignments[9].solution);await command(root,'run');
    expect((await command(root,'check')).code).toBe(0);const w=await readWorkspace(root);expect(w.state.drafts['sql-010'].passed).toBe(true);
    const proof=JSON.parse(w.state.history[0].message.split('NULL_CHECK_V1 ')[1]);expect(proof).toMatchObject({passed:true,cases:3,codeHash:sha(assignments[9].solution),assignmentVersion:1,datasetVersion:1,runnerVersion:1,engine:'python-sqlite3'});
    const shared=await decodeWorkspace(readFiles(root));expect(shared.state.drafts['sql-010'].passed).toBe(true);
    sqlFile(root,'sql-010','SELECT 1');expect((await readWorkspace(root)).state.drafts['sql-010'].passed).toBe(false);expect((await command(root,'check')).code).toBe(2);
    sqlFile(root,'sql-010','SELECT missing FROM employees');expect((await command(root,'run')).code).toBe(1);expect((await readWorkspace(root)).state.history[0].message).toContain('no such column: missing');
  });
  it('backup совместим с PWA и не содержит конфигурацию, восстановление сохраняет конфликт',async()=>{
    const root=folder();await command(root,'open','sql-001');sqlFile(root,'sql-001','SELECT 41');saveLocal(root,'config',{fakeCredential:'DO_NOT_EXPORT'});
    const output=path.join(testRoot,'backup-'+sequence+'.json');await command(root,'backup',undefined,{output});const text=fs.readFileSync(output,'utf8');expect(text).not.toContain('DO_NOT_EXPORT');expect(parseBackup(text).state.drafts['sql-001'].code).toBe('SELECT 41');
    const clean=folder();await command(clean,'restore',output);expect((await readWorkspace(clean)).state.drafts['sql-001'].code).toBe('SELECT 41');
    sqlFile(root,'sql-001','SELECT 42');await command(root,'restore',output);const w=await readWorkspace(root);expect(w.state.drafts['sql-001'].code).toBe('SELECT 42');expect(w.copies[0].value.drafts['sql-001'].code).toBe('SELECT 41');
    await command(root,'resolve',w.copies[0].id);expect((await readWorkspace(root)).state.drafts['sql-001'].code).toBe('SELECT 41');
  });
  it('не пишет при неверной версии backup и изменении файлов во время записи',async()=>{
    const root=folder();await command(root,'open','sql-001');const before=readFiles(root),w=await readWorkspace(root);
    const bad=path.join(testRoot,'bad.json');fs.writeFileSync(bad,JSON.stringify({...makeBackup(w.state),schemaVersion:99}));await expect(command(root,'restore',bad)).rejects.toThrow();expect(readFiles(root)).toEqual(before);
    sqlFile(root,'sql-001','SELECT 777');await expect(writeWorkspace(root,w,before)).rejects.toBeInstanceOf(ConcurrentEdit);expect((await readWorkspace(root)).state.drafts['sql-001'].code).toBe('SELECT 777');
  });
  it('восстанавливает прерванную запись с неполными метаданными, оставляя текущий SQL',async()=>{
    const root=folder();await command(root,'open','sql-001');const before=await readWorkspace(root);saveLocal(root,'journal',{before:makeBackup(before.state),target:makeBackup(before.state)});
    sqlFile(root,'sql-001','SELECT 888');atomic(root,'progress/assignments/sql-001.json','{broken');expect((await command(root,'status')).code).toBe(1);
    await expect(command(root,'open','sql-002')).rejects.toThrow('прервана');await command(root,'restore',undefined,{recover:true});const restored=await readWorkspace(root);
    expect([restored.state,...restored.copies.map(c=>c.value)].some(s=>s.drafts['sql-001']?.code==='SELECT 888')).toBe(true);expect(fs.existsSync(safeFile(root,'.null-local/journal.json'))).toBe(false);
  });
  it('отвергает публичный проект, path traversal, URL с секретом и junction',async()=>{
    await expect(command(path.resolve('.'),'open','sql-001')).rejects.toThrow('вне публичного');const root=folder();expect(()=>safeFile(root,'../outside')).toThrow();
    for(const url of ['https://token@github.com/me/null-progress.git','https://github.com/me/null-learning.git','https://example.com/me/null-progress.git'])expect(()=>parseRemote(url)).toThrow();
    const external=folder();fs.symlinkSync(external,path.join(root,'notes'),'junction');await expect(command(root,'open','sql-001')).rejects.toThrow('junction');
  });
});

const config={owner:'learner',repo:'null-progress',branch:'main'};
function git(args:string[],input?:string){return execFileSync('git',args,{input,encoding:'utf8',windowsHide:true,stdio:['pipe','pipe','pipe']}).trim();}
function remote(){
  const dir=path.join(folder(),'remote.git');git(['init','--bare','--object-format=sha1',dir]);
  const blob=git(['--git-dir',dir,'hash-object','-w','--stdin'],'Private progress');const tree=git(['--git-dir',dir,'mktree'],`100644 blob ${blob}\tREADME.md\n`);
  const head=git(['--git-dir',dir,'-c','user.name=Test','-c','user.email=test@localhost','commit-tree',tree], 'Initial\n');git(['--git-dir',dir,'update-ref','refs/heads/main',head]);return dir;
}
function store(root:string,origin:string,verify=async()=>123){return new GitStore(root,config,{remote:origin,verify});}
describe('Настоящий локальный Git: транспорт, приватность имитируется без GitHub',()=>{
  it('реальный verifier блокирует public/internal и скрывает тело ошибок с секретами',async()=>{
    const credential=()=> 'password=FAKE_SECRET_TEST_ONLY\n';
    try{
      for(const visibility of ['public','internal']){
        vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({id:123,private:visibility==='internal',visibility,full_name:'learner/null-progress'}),{status:200})));
        await expect(verifyPrivate(config,credential)).rejects.toThrow('приватный');
      }
      vi.stubGlobal('fetch',vi.fn(async()=>new Response('FAKE_SECRET_TEST_ONLY',{status:403})));
      let message='';try{await verifyPrivate(config,credential);}catch(e){message=String(e);}
      expect(message).toContain('403');expect(message).not.toContain('FAKE_SECRET_TEST_ONLY');
      vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({id:123,private:true,visibility:'private',full_name:'learner/null-progress'}),{status:200})));
      expect(await verifyPrivate(config,credential)).toBe(123);const call=vi.mocked(fetch).mock.calls[0];expect(call[0]).toBe('https://api.github.com/repos/learner/null-progress');expect(call[1]?.redirect).toBe('error');
    }finally{vi.unstubAllGlobals();}
  });
  it('модель Android → CLI check → модель Android, повторы и README',async()=>{
    const origin=remote(),phone=store(folder(),origin),pcRoot=folder(),pc=store(pcRoot,origin);
    const android=blankWorkspace();android.state.drafts['sql-001']=draft('SELECT id','с телефона');await phone.write(await phone.read(),android);
    await syncWorkspace(pcRoot,pc,false);expect((await readWorkspace(pcRoot)).state.drafts['sql-001'].notes).toBe('с телефона');
    sqlFile(pcRoot,'sql-001',assignments[0].solution);expect((await command(pcRoot,'check')).code).toBe(0);await syncWorkspace(pcRoot,pc,true);
    const received=await phone.read();expect(received.workspace.state.drafts['sql-001']).toMatchObject({code:assignments[0].solution,passed:true,notes:'с телефона'});expect(received.workspace.state.history).toHaveLength(1);
    expect((await syncWorkspace(pcRoot,pc,true)).head).toBe(received.head);expect(git(['--git-dir',origin,'show','main:README.md'])).toBe('Private progress');
    const tree=git(['--git-dir',origin,'ls-tree','-r','--name-only','main']);expect(tree).not.toContain('.null-local');expect(tree).not.toContain('.vscode');
  },30000);
  it('одновременный SQL сохраняет обе версии и сходится после обмена',async()=>{
    const origin=remote(),ar=folder(),br=folder(),a=store(ar,origin),b=store(br,origin);const initial=blankWorkspace();initial.state.drafts['sql-001']=draft('SELECT 0');await a.write(await a.read(),initial);
    await syncWorkspace(ar,a,false);await syncWorkspace(br,b,false);sqlFile(ar,'sql-001','SELECT 1');sqlFile(br,'sql-001','SELECT 2');await syncWorkspace(ar,a,true);await syncWorkspace(br,b,true);await syncWorkspace(ar,a,false);
    const aa=await readWorkspace(ar),bb=await readWorkspace(br);expect(aa.state).toEqual(bb.state);expect(aa.copies.map(c=>c.value.drafts['sql-001'].code).sort()).toEqual(['SELECT 1','SELECT 2']);
  },30000);
  it('повторяет слияние при гонке HEAD и сохраняет правку редактора во время сети',async()=>{
    const origin=remote(),root=folder(),other=store(folder(),origin),s=store(root,origin);await command(root,'open','sql-001');
    const originalWrite=s.write.bind(s);let raced=false;
    vi.spyOn(s,'write').mockImplementation(async(snapshot,w)=>{
      if(!raced){raced=true;const remote=await other.read();remote.workspace.state.drafts['sql-002']=draft('SELECT 99');await other.write(remote,remote.workspace);sqlFile(root,'sql-001','SELECT 123');}
      return originalWrite(snapshot,w);
    });
    await syncWorkspace(root,s,true);const result=await readWorkspace(root);expect(result.state.drafts['sql-001'].code).toBe('SELECT 123');expect(result.state.drafts['sql-002'].code).toBe('SELECT 99');expect((await other.read()).workspace.state.drafts['sql-001'].code).toBe('SELECT 123');
  },30000);
  it('при отказе проверки private не меняет локальный прогресс и удалённый HEAD',async()=>{
    const origin=remote(),root=folder();await command(root,'open','sql-001');const before=readFiles(root),head=git(['--git-dir',origin,'rev-parse','main']);
    await expect(syncWorkspace(root,store(root,origin,async()=>{throw new Error('public/internal запрещён');}),true)).rejects.toThrow('запрещён');expect(readFiles(root)).toEqual(before);expect(git(['--git-dir',origin,'rev-parse','main'])).toBe(head);
  });
  it('правка после отправки остаётся локально для следующего push',async()=>{
    const origin=remote(),root=folder(),s=store(root,origin);await command(root,'open','sql-001');sqlFile(root,'sql-001','SELECT 11');
    const send=s.write.bind(s);vi.spyOn(s,'write').mockImplementation(async(snapshot,w)=>{const head=await send(snapshot,w);sqlFile(root,'sql-001','SELECT 12');return head;});
    expect((await syncWorkspace(root,s,true)).pending).toBe(true);expect((await readWorkspace(root)).state.drafts['sql-001'].code).toBe('SELECT 12');expect((await s.read()).workspace.state.drafts['sql-001'].code).toBe('SELECT 11');
  },30000);
});


it('6.1: Python проходит настоящий локальный Git PWA-модель → CLI → PWA-модель',async()=>{
 const origin=remote(),phone=store(folder(),origin),pcRoot=folder(),pc=store(pcRoot,origin),initial=blankWorkspace();
 initial.state.selectedPython='py-004';initial.state.lastLanguage='python';initial.state.drafts['py-004']={code:'total = price * quantity',notes:'Начато на телефоне',hints:1,revealed:false};await phone.write(await phone.read(),initial);await syncWorkspace(pcRoot,pc,false);await command(pcRoot,'py-open');atomic(pcRoot,'solutions/python/py-004.py','total = quantity * price');await command(pcRoot,'py-check');await syncWorkspace(pcRoot,pc,true);const received=(await phone.read()).workspace;expect(received.state.drafts['py-004']).toMatchObject({passed:true,assisted:true,notes:'Начато на телефоне',code:'total = quantity * price'});expect(received.state.history).toHaveLength(1);expect(git(['--git-dir',origin,'show','main:README.md'])).toBe('Private progress');
},30000);

it('5.4: SQLite и SQL песочницы проходят настоящий локальный Git PWA-модель → CLI → PWA-модель',async()=>{
 const origin=remote(),phone=store(folder(),origin),pcRoot=folder(),pc=store(pcRoot,origin),initial=blankWorkspace();
 const id='sandbox-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',bytes=runSql(SQL,'CREATE TABLE n(id INTEGER);INSERT INTO n VALUES(1);',undefined,0).database!,hash=sha(bytes),key=id+'/'+hash;
 initial.state.sandboxes={[id]:{name:'С телефона',code:'SELECT * FROM n;',queries:{}}};initial.state.selectedSandbox=id;initial.state.databases={[key]:{assignmentId:id,hash,data:toBase64(bytes),createdAt:'2026-11-30T12:00:00Z'}};initial.state.databaseHeads={[id]:key};await phone.write(await phone.read(),initial);
 await syncWorkspace(pcRoot,pc,false);atomic(pcRoot,`solutions/sandbox/${id}/current.sql`,'INSERT INTO n VALUES(2);SELECT * FROM n ORDER BY id;');await command(pcRoot,'sandbox-run',id);await syncWorkspace(pcRoot,pc,true);
 const received=(await phone.read()).workspace;expect(received.state.sandboxes![id].code).toContain('INSERT INTO n');const data=received.state.databases![received.state.databaseHeads![id]];expect(native({code:'SELECT * FROM n ORDER BY id;',database:data.data}).tables[0].values).toEqual([[1],[2]]);expect(git(['--git-dir',origin,'show','main:README.md'])).toBe('Private progress');
},30000);

it('7.1: общий Python и SQLite проходят настоящий Git PWA-модель → CLI → PWA-модель',async()=>{
 const origin=remote(),phone=store(folder(),origin),pcRoot=folder(),pc=store(pcRoot,origin),initial=blankWorkspace();const id='sandbox-bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',bytes=native({code:'CREATE TABLE sales(amount INTEGER);INSERT INTO sales VALUES(4),(5);',seedSql:'PRAGMA user_version=1;'}).database,hash=sha(bytes),key=id+'/'+hash;
 initial.state.sandboxes={[id]:{name:'Общая база',code:'SELECT SUM(amount) FROM sales;',pythonCode:'import sqlite3\nwith sqlite3.connect("data.sqlite") as db:\n    db.execute("UPDATE sales SET amount=amount+1")',queries:{}}};initial.state.selectedSandbox=id;initial.state.databases={[key]:{assignmentId:id,hash,data:toBase64(bytes),createdAt:'2026-12-03T13:00:00Z'}};initial.state.databaseHeads={[id]:key};await phone.write(await phone.read(),initial);await syncWorkspace(pcRoot,pc,false);expect((await command(pcRoot,'sandbox-py-run',id)).code).toBe(0);expect((await command(pcRoot,'sandbox-py-save',id)).code).toBe(0);await syncWorkspace(pcRoot,pc,true);const received=(await phone.read()).workspace;expect(received.state.sandboxes![id].pythonCode).toContain('UPDATE sales');expect(native({database:received.state.databases![received.state.databaseHeads![id]].data,code:'SELECT SUM(amount) FROM sales;'}).tables[0].values).toEqual([[11]]);expect(received.state.history[0].id).toBe(id);expect(Object.keys(received.state.databases!)).toHaveLength(2);expect(git(['--git-dir',origin,'show','main:README.md'])).toBe('Private progress');
},30000);

it('7.2: SQL после Python восстанавливается как последний активный язык без потери черновика',async()=>{
 const root=folder();await command(root,'py-open','py-004');atomic(root,'solutions/python/py-004.py','total = quantity * price');expect((await readWorkspace(root)).state.lastLanguage).toBe('python');await command(root,'open','sql-003');const state=(await readWorkspace(root)).state;expect(state.selectedId).toBe('sql-003');expect(state.selectedPython).toBe('py-004');expect(state.lastLanguage).toBe('sql');expect(state.drafts['py-004'].code).toBe('total = quantity * price');await command(root,'py-open');expect((await readWorkspace(root)).state.lastLanguage).toBe('python');
});
