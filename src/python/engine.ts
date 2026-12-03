import workerSource from './isolated-worker.js?raw';
import harness from '../../content/python/harness.py?raw';
import {pythonAssets} from './runtime';
export interface PythonCase {context?:Record<string,unknown>;checks?:{name:string;expected:unknown;type?:string}[];call?:{name:string;args:unknown[];expected:unknown;type?:string};stdout?:string;files?:Record<string,string>;expectedFiles?:Record<string,{format:'text'|'json';value:unknown}>;setupSql?:string;databaseChecks?:{sql:string;expected:unknown[][]}[]}
export interface PythonRequest {code:string;cases:PythonCase[];database?:string}
export interface PythonRun {values:Record<string,unknown>;types:Record<string,string>;missing:string[];stdout:string;error:string;files:Record<string,string>;database?:string;call?:unknown;callType?:string;databaseChecks?:unknown[][][];python:string;sqlite:string}
export interface PythonResponse {ok:boolean;runs:PythonRun[];error?:string}
export class PythonEngine {
 private cancel?:()=>void;
 private serial=0;
 stop(){this.serial++;this.cancel?.();}
 async run(request:PythonRequest,dataPackages=false):Promise<PythonResponse>{this.stop();const serial=this.serial,assets=await pythonAssets(dataPackages);if(serial!==this.serial)throw Error('Выполнение Python остановлено. Предыдущие сохранённые данные не изменены.');if(new TextEncoder().encode(request.code).length>50000)throw Error('Python-код превышает 50 КБ.');return new Promise((resolve,reject)=>{
  const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts');frame.setAttribute('aria-hidden','true');frame.style.display='none';let ready=false,finished=false;
  let timer:ReturnType<typeof setTimeout>;const cleanup=()=>{clearTimeout(timer);window.removeEventListener('message',onMessage);frame.contentWindow?.postMessage({kind:'stop'},'*');setTimeout(()=>frame.remove(),0);this.cancel=undefined;};
  const fail=(message:string)=>{if(finished)return;finished=true;cleanup();reject(Error(message));};this.cancel=()=>fail('Выполнение Python остановлено. Предыдущие сохранённые данные не изменены.');timer=setTimeout(()=>fail('Не удалось подготовить Python за 60 секунд.'),60000);
  const onMessage=(e:MessageEvent)=>{if(e.source!==frame.contentWindow)return;const m=e.data;if(m?.kind==='frame-ready')frame.contentWindow!.postMessage({kind:'start',workerSource,assets,request,harness,dataPackages},'*');else if(m?.kind==='ready'&&!ready){ready=true;clearTimeout(timer);timer=setTimeout(()=>fail('Превышен лимит Python 5 секунд. Выполнение прервано.'),5000);}else if(m?.kind==='failure')fail(String(m.message).slice(0,20000));else if(m?.kind==='result'&&!finished){finished=true;cleanup();if(!m.result||!Array.isArray(m.result.runs))reject(Error('Неверный ответ Python.'));else resolve(m.result as PythonResponse);}};
  window.addEventListener('message',onMessage);frame.srcdoc=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; connect-src 'none';"><script>let worker;onmessage=e=>{if(e.source!==parent)return;if(e.data.kind==='stop'){worker?.terminate();return;}if(e.data.kind!=='start')return;worker=new Worker(URL.createObjectURL(new Blob([e.data.workerSource],{type:'text/javascript'})));worker.onmessage=e=>parent.postMessage(e.data,'*');worker.onerror=e=>parent.postMessage({kind:'failure',message:e.message||'Ошибка запуска изолированного Python'},'*');worker.postMessage(e.data);};parent.postMessage({kind:'frame-ready'},'*');<\/script>`;document.body.append(frame);
 });}
}
