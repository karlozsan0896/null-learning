import {validateSandboxes,type Sandbox} from '../sandbox/model';
import {pythonAssignments} from '../../content/python/course';
import { assignments } from '../../content/sql/assignments';

export interface Draft {code:string; hints:number; revealed:boolean; notes:string; passed?:boolean; assisted?:boolean}
export interface Attempt {uid:string; id:string; time:string; kind:string; message:string; code:string}
export interface DatabaseFile {assignmentId:string;hash:string;data:string;createdAt:string}
export interface LearningState {selectedId:string; drafts:Record<string,Draft>; history:Attempt[];databases?:Record<string,DatabaseFile>;databaseHeads?:Record<string,string>;sandboxes?:Record<string,Sandbox>;selectedSandbox?:string;selectedPython?:string;lastLanguage?:'sql'|'python'}
export interface Snapshot {key:'workspace'; revision:number; value:LearningState}
export interface SavedCopy {id:string; createdAt:string; reason:string; value:LearningState}
export interface Backup {app:'NULL'; schemaVersion:1|2; exportedAt:string; state:LearningState; conflicts:SavedCopy[]}
export const emptyState=():LearningState=>({selectedId:'sql-001',drafts:{},history:[]});
export const BACKUP_LIMIT=20_000_000;
const sqlIds=new Set(assignments.map(a=>a.id));
const pyIds=new Set(pythonAssignments.map(a=>a.id));
const ids=new Set([...sqlIds,...pyIds]);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const keys=(v:Record<string,unknown>,allowed:string[])=>Object.keys(v).every(k=>allowed.includes(k));
const str=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max;
export function validateState(value:unknown):asserts value is LearningState {
  if(!object(value)||!keys(value,['selectedId','drafts','history','databases','databaseHeads','sandboxes','selectedSandbox','selectedPython','lastLanguage'])||!sqlIds.has(String(value.selectedId))||!object(value.drafts)||!Array.isArray(value.history)||value.history.length>100000)throw new Error('Некорректная структура прогресса.');
  for(const [id,d] of Object.entries(value.drafts)) {
    if(!ids.has(id)||!object(d)||!keys(d,['code','hints','revealed','notes','passed','assisted'])||!str(d.code,50000)||new TextEncoder().encode(String(d.code)).length>50000||!str(d.notes,100000)||!Number.isInteger(d.hints)||Number(d.hints)<0||Number(d.hints)>4||typeof d.revealed!=='boolean'||(d.passed!==undefined&&typeof d.passed!=='boolean')||(d.assisted!==undefined&&typeof d.assisted!=='boolean'))throw new Error(`Некорректный черновик ${id}.`);
  }
  if(value.selectedPython!==undefined&&!pyIds.has(String(value.selectedPython)))throw Error('Неизвестный Python-урок.');
  if(value.lastLanguage!==undefined&&(!['sql','python'].includes(String(value.lastLanguage))||!pyIds.has(String(value.selectedPython))))throw Error('Неизвестный язык урока или отсутствует выбор Python.');
  const seen=new Set<string>();
  for(const h of value.history) {
    if(!object(h)||!keys(h,['uid','id','time','kind','message','code'])||!str(h.uid,100)||!h.uid||seen.has(String(h.uid))||!(ids.has(String(h.id))||(object(value.sandboxes)&&Object.hasOwn(value.sandboxes,String(h.id))))||!str(h.time,100)||!str(h.kind,100)||!str(h.message,30000)||!str(h.code,50000))throw new Error('Некорректная или повторная попытка.');
    seen.add(String(h.uid));
  }
  if(value.sandboxes!==undefined)validateSandboxes(value.sandboxes);
  if(value.selectedSandbox!==undefined&&(!object(value.sandboxes)||!value.sandboxes[String(value.selectedSandbox)]))throw Error('Отсутствует выбранное пространство SQL.');
  const owner=(id:string)=>ids.has(id)||(object(value.sandboxes)&&Object.hasOwn(value.sandboxes,id));
  let binaryBytes=0;
  if(value.databases!==undefined) {
    if(!object(value.databases))throw new Error('Некорректный список SQLite.');
    for(const [key,db]of Object.entries(value.databases)) {
      if(!object(db)||!keys(db,['assignmentId','hash','data','createdAt'])||!owner(String(db.assignmentId))||!str(db.hash,64)||!/^[a-f0-9]{64}$/.test(String(db.hash))||key!==`${db.assignmentId}/${db.hash}`||!str(db.data,2800000)||!str(db.createdAt,100)||!/^[A-Za-z0-9+/]*={0,2}$/.test(String(db.data)))throw new Error('Некорректная бинарная версия SQLite.');
      binaryBytes+=String(db.data).length*0.75;
    }
  }
  if(binaryBytes>6_000_000)throw new Error('Сохранённые версии SQLite превышают суммарный лимит 6 МБ. Скачайте крупную базу отдельно.');
  if(value.databaseHeads!==undefined) {
    if(!object(value.databaseHeads))throw new Error('Некорректные указатели SQLite.');
    for(const [id,key]of Object.entries(value.databaseHeads))if(!owner(id)||typeof key!=='string'||!object(value.databases)||!value.databases[key]||!key.startsWith(id+'/'))throw new Error('Отсутствует выбранная версия SQLite.');
  }
}
export function parseBackup(text:string):Backup {
  if(new TextEncoder().encode(text).length>BACKUP_LIMIT)throw new Error('Резервная копия больше 20 МБ.');
  let data:unknown;try{data=JSON.parse(text);}catch{throw new Error('Файл не является корректным JSON.');}
  if(!object(data)||!keys(data,['app','schemaVersion','exportedAt','state','conflicts'])||data.app!=='NULL'||![1,2].includes(Number(data.schemaVersion))||typeof data.schemaVersion!=='number'||!str(data.exportedAt,100)||!Array.isArray(data.conflicts))throw new Error('Неподдерживаемый формат или версия резервной копии. Локальные данные не изменены.');
  validateState(data.state);
  if(data.conflicts.length>1000)throw new Error('Слишком много конфликтных версий.');
  for(const copy of data.conflicts) {
    if(!object(copy)||!keys(copy,['id','createdAt','reason','value'])||!str(copy.id,100)||!copy.id||!str(copy.createdAt,100)||!str(copy.reason,1000))throw new Error('Некорректная конфликтная версия.');
    validateState(copy.value);
  }
  return data as unknown as Backup;
}
export function makeBackup(state:LearningState,conflicts:SavedCopy[]=[]):Backup {
  const backup:Backup={app:'NULL',schemaVersion:2,exportedAt:new Date().toISOString(),state,conflicts};
  return parseBackup(JSON.stringify(backup));
}
export function mergeStates(local:LearningState,incoming:LearningState):{state:LearningState;conflicting:string[]} {
  const state=structuredClone(local),conflicting:string[]=[];
  if(!Object.keys(local.drafts).length&&!local.history.length)state.selectedId=incoming.selectedId;
  for(const [id,draft] of Object.entries(incoming.drafts)) {
    if(!state.drafts[id])state.drafts[id]=structuredClone(draft);
    else if(JSON.stringify(state.drafts[id])!==JSON.stringify(draft))conflicting.push(id);
  }
  const history=new Map(state.history.map(h=>[h.uid,h]));
  for(const attempt of incoming.history) {
    if(history.has(attempt.uid)&&JSON.stringify(history.get(attempt.uid))!==JSON.stringify(attempt))throw new Error('Одинаковый ID попытки содержит разные данные. Импорт отменён.');
    history.set(attempt.uid,attempt);
  }
  state.history=[...history.values()].sort((a,b)=>b.time.localeCompare(a.time));
  if(incoming.databases)state.databases={...incoming.databases,...state.databases};
  if(incoming.databaseHeads)state.databaseHeads={...incoming.databaseHeads,...state.databaseHeads};
  if(incoming.sandboxes){state.sandboxes??={};for(const [id,box]of Object.entries(incoming.sandboxes)){if(!state.sandboxes[id])state.sandboxes[id]=structuredClone(box);else if(JSON.stringify(state.sandboxes[id])!==JSON.stringify(box))conflicting.push(id);}if(!state.selectedSandbox&&incoming.selectedSandbox)state.selectedSandbox=incoming.selectedSandbox;}
  if(!state.selectedPython&&incoming.selectedPython)state.selectedPython=incoming.selectedPython;
  if(!state.lastLanguage&&incoming.lastLanguage)state.lastLanguage=incoming.lastLanguage;
  validateState(state);
  return {state,conflicting};
}
