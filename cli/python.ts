import fs from 'node:fs';import path from 'node:path';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';import {randomUUID} from 'node:crypto';
import harness from '../content/python/harness.py?raw';
import {pythonAssignment,pythonAssignments,pythonTopics} from '../content/python/course';
import type {PythonRequest,PythonResponse} from '../src/python/engine';import {gradePython} from '../src/python/grade';
import type {Workspace,FileMap} from '../src/sync/types';import type {Options} from './commands';import {atomic,safeFile,writeWorkspace} from './files';
export function nativePython(request:PythonRequest):PythonResponse{
 const packaged=fileURLToPath(new URL('./engine.py',import.meta.url)),engine=fs.existsSync(packaged)?packaged:fileURLToPath(new URL('../cli/engine.py',import.meta.url));
 const env:NodeJS.ProcessEnv={};for(const key of ['PATH','SystemRoot','WINDIR','TEMP','TMP'])if(process.env[key])env[key]=process.env[key];
 const candidates=process.env.NULL_PYTHON?[{exe:process.env.NULL_PYTHON,args:[]}]:[{exe:'python',args:[]},{exe:'py',args:['-3']}];
 for(const c of candidates){const r=spawnSync(c.exe,[...c.args,'-I','-S','-B',engine],{input:JSON.stringify({...request,kind:'python',harness}),encoding:'utf8',timeout:5500,maxBuffer:8_000_000,windowsHide:true,env});if(r.error){if((r.error as NodeJS.ErrnoException).code==='ENOENT')continue;throw Error('Python остановлен: лимит 5 секунд или ошибка процесса.');}if(r.status!==0)throw Error('Python завершился аварийно.');try{return JSON.parse(r.stdout);}catch{throw Error('Некорректный ответ Python.');}}
 throw Error('Не найден Python 3.11+. Укажите NULL_PYTHON; дополнительные pip-пакеты не нужны.');
}
export function pythonTasks(root:string,tool:string){
 const file=safeFile(root,'.vscode/tasks.json');let value:any={};if(fs.existsSync(file))value=JSON.parse(fs.readFileSync(file,'utf8'));
 const labels=['NULL: Python список','NULL: Python открыть','NULL: Python выполнить','NULL: Python проверить'];
 const commands=[['py-list'],['py-open','${input:nullPython}'],['py-run'],['py-check']];
 const tasks=labels.map((label,i)=>({label,type:'process',command:'node',args:[tool,'--workspace','${workspaceFolder}',...commands[i]],problemMatcher:[],presentation:{reveal:'always',panel:'shared'}}));
 atomic(root,'.vscode/tasks.json',JSON.stringify({...value,version:'2.0.0',tasks:[...(value.tasks??[]).filter((t:any)=>!labels.includes(t.label)),...tasks],inputs:[...(value.inputs??[]).filter((v:any)=>v.id!=='nullPython'),{id:'nullPython',type:'pickString',description:'Python-задание NULL',options:pythonAssignments.map(a=>({value:a.id,label:a.id+' · '+a.title}))}]},null,2));
}
export function pythonMaterials(root:string,id:string,tool:string){const a=pythonAssignment(id),t=pythonTopics.find(t=>t.id===a.topic)!;
 atomic(root,`.null-local/python/${id}/lesson.md`, `# ${a.id} · ${a.title}\n\n${a.description}\n\n## Теория\n\n${t.overview}\n\nКогда применять: ${t.when}\n\n## Синтаксис\n\n${t.syntax}\n\n${t.parts.join('\n\n')}\n\nОбязательно: ${t.required}\n\nНеобязательно: ${t.optional}\n\nПорядок: ${t.order}\n\n## Отдельный пример\n\n${t.input}\n\n\`\`\`python\n${t.example}\n\`\`\`\n\nРезультат:\n\n\`\`\`text\n${t.output}\n\`\`\`\n\n${t.steps.join('\n\n')}\n\n## Ошибки\n\n${t.mistakes.join('\n\n')}\n\n${t.contrast}\n\nПовторение: ${t.recap}\n\n## Подсказки — открывайте по одной\n\n${a.hints.map((h,i)=>`<details><summary>Подсказка ${i+1}</summary>\n\n${h}\n\n</details>`).join('\n\n')}\n\n## Выполнение\n\nsolutions/python/${id}.py. Сохраните файл Ctrl+S, затем выполните задачу NULL: Python выполнить / проверить. Исходные переменные задания передаются CLI автоматически. Нативный код работает с обычными правами вашей учётной записи; запускайте только свой код. Авторизация в процесс не передаётся.\n`);
 pythonTasks(root,tool);
}
export async function pythonCommand(root:string,w:Workspace,files:FileMap,command:string,position:string|undefined,o:Options){
 if(command==='py-list')return {text:pythonTopics.map(t=>t.title+'\n'+pythonAssignments.filter(a=>a.topic===t.id).map(a=>a.id+' · '+a.title+' · '+a.kind).join('\n')).join('\n\n')};
 const id=position??w.state.selectedPython??'py-001',a=pythonAssignment(id);w.state.selectedPython=id;w.state.lastLanguage='python';
 const draft=w.state.drafts[id]??={code:a.starter,notes:'',hints:0,revealed:false};
 if(o.file){const absolute=path.resolve(root,o.file),relative=path.relative(root,absolute).replaceAll(path.sep,'/');if(!absolute.startsWith(root+path.sep)||!absolute.endsWith('.py'))throw Error('--file должен указывать .py внутри workspace.');draft.code=fs.readFileSync(safeFile(root,relative),'utf8');draft.passed=false;}
 if(command==='py-open'){pythonMaterials(root,id,o.tool);await writeWorkspace(root,w,files);return {text:`Python-задание подготовлено: ${safeFile(root,`solutions/python/${id}.py`)}\nТеория: ${safeFile(root,`.null-local/python/${id}/lesson.md`)}\nКод запускается только по вашему действию; нативный Python имеет обычные права ОС.`};}
 if(!['py-run','py-check'].includes(command))throw Error('Неизвестная Python-команда.');
 let message:string,passed=false,response:PythonResponse|undefined;
 try{response=nativePython({code:draft.code,cases:command==='py-check'?a.cases:[a.cases[0]]});if(command==='py-check'){const g=gradePython(a.cases,response);message=g.message;passed=g.passed;}else message=response.runs.map(r=>r.stdout+(r.error?'\n'+r.error:'')+'\nЗначения: '+JSON.stringify(r.values)).join('\n');}catch(e){message=String(e);}
 if(command==='py-check'){draft.passed=passed;draft.assisted=passed&&(draft.hints>0||draft.revealed);}
 const error=!response?.ok||response.runs.some(r=>r.error);w.state.history.unshift({uid:randomUUID(),id,time:new Date().toISOString(),code:draft.code,kind:command==='py-run'?error?'Ошибка выполнения Python':'Выполнение Python':passed?'Успешная проверка':'Логическая ошибка',message});
 await writeWorkspace(root,w,files);return {text:message+'\nПрогресс сохранён. push отправит его в PWA.',code:command==='py-check'&&!passed?2:error?1:0};
}
