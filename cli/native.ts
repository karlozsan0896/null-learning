import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
import {assignments} from '../content/sql/assignments';
import {seedSql,SEEDS} from '../datasets/workforce';
import {equalTable} from '../src/validation/compare';
import {describeDifference} from '../src/validation/feedback';
import type {TableResult} from '../src/engines/types';
import {fromBase64} from '../src/sync/codec';
export interface NativeResult {tables:TableResult[];state:TableResult[];limited:boolean;database:Uint8Array;changed:boolean;engineVersion:string;pythonVersion:string}
export interface NativeRequest {code:string;seedSql?:string;database?:string;readOnly?:boolean;finishAll?:boolean;stateQueries?:string[]}
const packaged=fileURLToPath(new URL('./engine.py',import.meta.url));
export function native(request:NativeRequest):NativeResult {
  const engine=existsSync(packaged)?packaged:fileURLToPath(new URL('../cli/engine.py',import.meta.url));
  const candidates=process.env.NULL_PYTHON?[{exe:process.env.NULL_PYTHON,args:[]}]:[{exe:'python',args:[]},{exe:'py',args:['-3']}];
  let output='';
  for(const candidate of candidates){
    const env:NodeJS.ProcessEnv={};for(const key of ['PATH','SystemRoot','WINDIR','TEMP','TMP'])if(process.env[key])env[key]=process.env[key];
    const result=spawnSync(candidate.exe,[...candidate.args,'-I','-S','-B',engine],{input:JSON.stringify({...request,seedSql:request.seedSql??seedSql(0)}),encoding:'utf8',timeout:5500,maxBuffer:32_000_000,windowsHide:true,env});
    if(result.error){if((result.error as NodeJS.ErrnoException).code==='ENOENT')continue;throw new Error('Локальный SQLite прерван: лимит времени 5 секунд или ошибка запуска Python.');}
    if(result.status!==0||!result.stdout)continue;
    output=result.stdout;break;
  }
  if(!output)throw new Error('Не найден Python 3.11+ со sqlite3. Установите Python для Windows или задайте NULL_PYTHON полным путём к python.exe.');
  let response:any;try{response=JSON.parse(output);}catch{throw new Error('Локальный Python вернул некорректный ответ.');}
  if(!response.ok)throw new Error(response.error);
  const decode=(tables:any[])=>tables.map(t=>({...t,values:t.values.map((r:any[])=>r.map(v=>v&&typeof v==='object'&&'blob'in v?new Uint8Array(v.blob):v&&typeof v==='object'&&'number'in v?(v.number==='inf'?Infinity:v.number==='-inf'?-Infinity:Number(v.number)):v))})) as TableResult[];
  return {...response,tables:decode(response.tables),state:decode(response.state),database:fromBase64(response.database)};
}
export function checkNative(id:string,code:string){
  const assignment=assignments.find(a=>a.id===id);if(!assignment)throw new Error('Неизвестное задание.');
  let engineVersion='';
  for(const variant of SEEDS){
    const request={seedSql:seedSql(variant,assignment.dataset.version),readOnly:assignment.validation.mode==='result',stateQueries:assignment.validation.stateQueries};
    const actual=native({...request,code}),expected=native({...request,code:assignment.solution});engineVersion=actual.engineVersion;
    const left=assignment.validation.mode==='state'?actual.state:actual.tables,right=assignment.validation.mode==='state'?expected.state:expected.tables;
    if(actual.limited||left.length!==right.length||!left.every((t,i)=>equalTable(t,right[i],assignment.validation.ordered,assignment.validation.tolerance))){
      const details=left.flatMap((t,i)=>right[i]?describeDifference(t,right[i],assignment.validation.ordered,assignment.validation.tolerance):[]);
      return {passed:false,cases:variant+1,engineVersion,message:`Набор ${variant+1}: результат не соответствует условию. ${actual.limited?'Превышен лимит 500 строк. ':''}${left.length!==right.length?'Количество результирующих таблиц отличается. ':''}${details.join(' ')}`};
    }
  }
  return {passed:true,cases:SEEDS.length,engineVersion,message:'Верно: решение прошло все 3 набора данных.'};
}
