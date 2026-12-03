import {pythonAssignments} from '../../content/python/course';
import { assignments } from '../../content/sql/assignments';
import { emptyState, parseBackup, validateState, type DatabaseFile } from '../storage/model';
import type { FileMap, Workspace } from './types';
export const stable=(value:unknown):string=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export async function digest(value:string|Uint8Array):Promise<string> {
  const bytes=typeof value==='string'?new TextEncoder().encode(value):value;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes as BufferSource)),b=>b.toString(16).padStart(2,'0')).join('');
}
export function toBase64(bytes:Uint8Array):string {
  let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text);
}
export const fromBase64=(text:string):Uint8Array=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
export async function verifyDatabases(state:import('../storage/model').LearningState):Promise<void> {
  for(const db of Object.values(state.databases??{})) {
    const bytes=fromBase64(db.data);
    if(bytes.length>2_000_000||new TextDecoder().decode(bytes.subarray(0,16))!=='SQLite format 3\0'||await digest(bytes)!==db.hash)throw new Error('Размер, заголовок или хеш SQLite не прошёл проверку. Данные не отправлены.');
  }
}
const json=(value:unknown)=>({content:stable(value)+'\n'});
export async function encodeWorkspace(workspace:Workspace):Promise<FileMap> {
  validateState(workspace.state);
  await verifyDatabases(workspace.state);
  const {state,copies}=workspace;
  const files:FileMap={'workspace.json':json({app:'NULL',schemaVersion:1,dialect:'sqlite',dataset:{id:'workforce',version:1},directories:['progress','solutions/sql','solutions/python','assignments','databases','notes']})};
  files['progress/current.json']=json({selectedId:state.selectedId});
  for(const [id,draft]of Object.entries(state.drafts)) {
    const {code,notes,...progress}=draft;
    if(id.startsWith('py-')){const a=pythonAssignments.find(a=>a.id===id)!;files[`solutions/python/${id}.py`]={content:code};files[`notes/${id}.md`]={content:notes};files[`progress/assignments/${id}.json`]=json({...progress,assignmentVersion:a.version,codeHash:await digest(code),runnerVersion:1,language:'python'});files[`assignments/${id}.json`]=json(a);continue;}
    const assignment=assignments.find(a=>a.id===id)!;
    files[`solutions/sql/${id}.sql`]={content:code};files[`notes/${id}.md`]={content:notes};
    files[`progress/assignments/${id}.json`]=json({...progress,assignmentVersion:assignment.version,datasetVersion:assignment.dataset.version,codeHash:await digest(code),runnerVersion:1});
    files[`assignments/${id}.json`]=json(assignment);
  }
  if(state.selectedPython)files['progress/python.json']=json({selectedId:state.selectedPython,...(state.lastLanguage?{lastLanguage:state.lastLanguage}:{})});
  files['progress/history.json']=json(state.history);
  if(state.sandboxes){files['progress/sandboxes.json']=json({selected:state.selectedSandbox,spaces:Object.fromEntries(Object.entries(state.sandboxes).map(([id,s])=>[id,{name:s.name,queries:Object.fromEntries(Object.entries(s.queries).map(([key,q])=>[key,{name:q.name}]))}]))});for(const [id,s]of Object.entries(state.sandboxes)){files[`solutions/sandbox/${id}/current.sql`]={content:s.code};if(s.pythonCode!==undefined)files[`solutions/sandbox/${id}/current.py`]={content:s.pythonCode};for(const [key,q]of Object.entries(s.queries))files[`solutions/sandbox/${id}/${key}.sql`]={content:q.code};}}
  for(const copy of copies)files[`progress/conflicts/${copy.id}.json`]=json(copy);
  for(const [key,db]of Object.entries(state.databases??{})) {
    files[`databases/${key}.sqlite`]={content:db.data,binary:true};
    files[`progress/databases/${key}.json`]=json({assignmentId:db.assignmentId,hash:db.hash,createdAt:db.createdAt});
  }
  if(Object.keys(state.databaseHeads??{}).length)files['progress/database-heads.json']=json(state.databaseHeads);
  files['progress/statistics.json']=json({passed:Object.values(state.drafts).filter(d=>d.passed).length,assisted:Object.values(state.drafts).filter(d=>d.passed&&d.assisted).length,attempts:state.history.length,topics:assignments.map(a=>({id:a.id,topic:a.topic,passed:!!state.drafts[a.id]?.passed,hintsUsed:state.drafts[a.id]?.hints??0,attempts:state.history.filter(h=>h.id===a.id).length,errors:state.history.filter(h=>h.id===a.id&&h.kind.toLowerCase().includes('ошибка')).length}))});
  for(const path of Object.keys(files))if(!safePath(path))throw new Error('Некорректный путь файла прогресса. Обмен остановлен.');
  return files;
}
function readJson(files:FileMap,path:string):any {
  try {return JSON.parse(files[path]?.content??'null');}catch{throw new Error(`Повреждён JSON рабочего пространства: ${path}. Ничего не перезаписано.`);}
}
export async function decodeWorkspace(files:FileMap):Promise<Workspace> {
  if(!files['workspace.json']) {
    if(Object.keys(files).length)throw new Error('В репозитории есть управляемые файлы без workspace.json. Исправьте структуру вручную; перезапись запрещена.');
    return {state:emptyState(),copies:[]};
  }
  const manifest=readJson(files,'workspace.json');
  if(manifest?.app!=='NULL'||manifest.schemaVersion!==1||manifest.dataset?.id!=='workforce'||manifest.dataset?.version!==1)throw new Error('Неизвестный формат или версия workspace.json. Обновите приложение; данные не изменены.');
  const state=emptyState();state.selectedId=readJson(files,'progress/current.json')?.selectedId??'sql-001';
  for(const assignment of assignments) {
    const id=assignment.id,source=files[`solutions/sql/${id}.sql`],progress=readJson(files,`progress/assignments/${id}.json`);
    if(!source&&!progress)continue;
    if(!source||!progress||progress.assignmentVersion!==assignment.version||progress.datasetVersion!==assignment.dataset.version||progress.runnerVersion!==1)throw new Error(`Неполное или несовместимое задание ${id}.`);
    if(stable(readJson(files,`assignments/${id}.json`))!==stable(assignment))throw new Error(`Определение ${id} изменено без смены версии. Перезапись остановлена.`);
    state.drafts[id]={code:source.content,notes:files[`notes/${id}.md`]?.content??'',hints:progress.hints,revealed:progress.revealed,passed:progress.passed===true&&progress.codeHash===await digest(source.content),assisted:progress.assisted===true};
  }
  if(files['progress/python.json']){const p=readJson(files,'progress/python.json');if(!p||Object.keys(p).some(k=>!['selectedId','lastLanguage'].includes(k)))throw Error('Некорректный выбор Python.');state.selectedPython=p.selectedId;if(p.lastLanguage!==undefined)state.lastLanguage=p.lastLanguage;}
  for(const a of pythonAssignments){const id=a.id,source=files[`solutions/python/${id}.py`],p=readJson(files,`progress/assignments/${id}.json`);if(!source&&!p)continue;if(!source||source.binary||!p||p.language!=='python'||p.assignmentVersion!==a.version||p.runnerVersion!==1||stable(readJson(files,`assignments/${id}.json`))!==stable(a))throw Error(`Неполное или несовместимое Python-задание ${id}. Обновите все клиенты.`);state.drafts[id]={code:source.content,notes:files[`notes/${id}.md`]?.content??'',hints:p.hints,revealed:p.revealed,passed:p.passed===true&&p.codeHash===await digest(source.content),assisted:p.assisted===true};}
  state.history=readJson(files,'progress/history.json')??[];
  if(files['progress/sandboxes.json']){const boxes=readJson(files,'progress/sandboxes.json');if(!boxes||!boxes.spaces||typeof boxes.spaces!=='object'||Array.isArray(boxes.spaces)||Object.keys(boxes).some(k=>!['selected','spaces'].includes(k)))throw Error('Некорректный список песочниц.');state.sandboxes={};if(boxes.selected!==undefined)state.selectedSandbox=boxes.selected;for(const [id,m]of Object.entries(boxes.spaces) as [string,any][]){if(!m||Object.keys(m).some(k=>!['name','queries'].includes(k))||!m.queries||typeof m.queries!=='object'||Array.isArray(m.queries))throw Error('Некорректные метаданные песочницы.');const source=files[`solutions/sandbox/${id}/current.sql`];if(!source||source.binary)throw Error('Отсутствует SQL песочницы.');const queries:Record<string,{name:string;code:string}>={};for(const [key,q]of Object.entries(m.queries) as [string,any][]){const code=files[`solutions/sandbox/${id}/${key}.sql`];if(!q||Object.keys(q).some(k=>k!=='name')||!code||code.binary)throw Error('Отсутствует сохранённый запрос.');queries[key]={name:q.name,code:code.content};}const py=files[`solutions/sandbox/${id}/current.py`];if(py?.binary)throw Error('Некорректный Python-файл пространства.');state.sandboxes[id]={name:m.name,code:source.content,queries,...(py?{pythonCode:py.content}:{})};}}
  const copies=Object.keys(files).filter(p=>p.startsWith('progress/conflicts/')).map(p=>readJson(files,p));
  const dbEntries=Object.keys(files).filter(p=>p.startsWith('progress/databases/'));
  for(const path of dbEntries) {
    const key=path.slice('progress/databases/'.length,-5),meta=readJson(files,path),binary=files[`databases/${key}.sqlite`];
    if(!binary?.binary||!meta)throw new Error('Не хватает бинарной версии SQLite.');
    const bytes=fromBase64(binary.content);
    if(await digest(bytes)!==meta.hash||key!==`${meta.assignmentId}/${meta.hash}`)throw new Error('Хеш SQLite-файла не совпал. Синхронизация остановлена.');
    (state.databases??={})[key]={...meta,data:binary.content} as DatabaseFile;
  }
  if(files['progress/database-heads.json'])state.databaseHeads=readJson(files,'progress/database-heads.json');
  // Same whitelist as manual backup; never execute imported SQL or SQLite.
  const checked=parseBackup(JSON.stringify({app:'NULL',schemaVersion:2,exportedAt:new Date().toISOString(),state,conflicts:copies}));
  // Unknown managed files must never disappear in the next write.
  const recognized=await encodeWorkspace({state:checked.state,copies:checked.conflicts});
  for(const path of Object.keys(files))if(!recognized[path])throw new Error(`Неизвестный управляемый файл: ${path}. Перезапись остановлена.`);
  return {state:checked.state,copies:checked.conflicts};
}
export function isManagedPath(path:string):boolean {
  return path==='workspace.json'||['progress/','solutions/','assignments/','databases/','notes/'].some(prefix=>path.startsWith(prefix));
}
export function safePath(path:string):boolean {
  return path.length<=220&&!path.includes('..')&&!/[\\\x00-\x1f]/.test(path)&&!path.startsWith('/')&&/^[A-Za-z0-9_./-]+$/.test(path);
}
