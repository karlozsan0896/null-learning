import fs from 'node:fs';
import path from 'node:path';
import briefs from '../content/sql/task-briefs.json';
import {assignments} from '../content/sql/assignments';
import {moduleFor,practiceMeta,practiceLabels,stageLabels,courseMarkdown} from '../content/sql/course';
import {guides,exampleTables} from '../content/sql/guides';
import {datasetCatalog} from '../datasets/catalog';
import {seedSql} from '../datasets/workforce';
import type {TableResult} from '../src/engines/types';
import {atomic,safeFile} from './files';
import {native} from './native';
function table(t:TableResult){const row=(values:unknown[])=>'| '+values.map(v=>v===null?'NULL':String(v).replaceAll('|','\\|').replaceAll('\n','<br>')).join(' | ')+' |';return [row(t.columns),row(t.columns.map(()=>'---')),...t.values.map(row)].join('\n');}
export function theory(id:string){
  const g=guides[id];return `# Теория: ${assignments.find(a=>a.id===id)!.topic}\n\n${g.overview}\n\n## Конструкции\n\n${g.commands.map(c=>`- **${c.term}** — ${c.meaning}`).join('\n')}\n\n## Общая форма\n\n\`\`\`sql\n${g.template}\n\`\`\`\n\n${g.writingOrder}\n\n${g.processingOrder}\n\n## Похожие конструкции\n\n${(g.contrasts??[]).map(s=>'- '+s).join('\n')}\n\n## Особенности SQLite\n\n${(g.limits??[]).map(s=>'- '+s).join('\n')}\n\n## Отдельная база примера\n\n${(g.tables??exampleTables).map(t=>`### ${t.name}\n\n${table(t.table)}`).join('\n\n')}\n\n## Пример\n\n\`\`\`sql\n${g.query}\n\`\`\`\n\n${table(g.result)}\n\n## Разбор\n\n${g.steps.map((s,i)=>`${i+1}. ${s}`).join('\n')}\n\n## Ошибки\n\n${g.mistakes.map(s=>'- '+s).join('\n')}\n\n## Повторение\n\n${g.recap.map(s=>'- '+s).join('\n')}\n`;
}
export function schemaMarkdown(version=1){const catalog=datasetCatalog(version);return '# База '+catalog.name+'\n\n'+catalog.description+'\n\n'+catalog.tables.map(t=>`## ${t.name}\n\n${t.description}\n\n${table({columns:['Поле','Тип','Ключ','Назначение'],values:t.columns.map(c=>[c.name,c.type,c.key,c.description])})}`).join('\n\n')+'\n\n## Связи\n\n'+catalog.relations.map(s=>'- '+s).join('\n')+'\n';}
export function prepareMaterials(root:string,id:string,tool:string){
  const a=assignments.find(x=>x.id===id)!,catalog=datasetCatalog(a.dataset.version);
  atomic(root,'.null-local/COURSE.md',courseMarkdown());
  atomic(root,`.null-local/lessons/${id}/assignment.md`,`# ${a.id}. ${a.title}\n\n${a.description}\n\nТаблицы: ${briefs[id as keyof typeof briefs].tables.join(', ')||'не требуются'}.\nСтолбцы результата: ${briefs[id as keyof typeof briefs].columns.join(', ')||'проверяется состояние базы'}.\n\nМодуль ${moduleFor(id).id}: ${moduleFor(id).title}.\n\n${practiceMeta[id]?practiceLabels[practiceMeta[id].format]+' · '+stageLabels[practiceMeta[id].stage]:'Сохранённая практика предыдущих этапов'}.\n\nРанее: ${a.prerequisites.join(', ')||'не требуется'}. Переходы свободны.\n\nДиалект: ${a.dialect}. Версия: ${a.version}.\n\nSQL-черновик: solutions/sql/${id}.sql\nЗаметки: notes/${id}.md\nРабочая база: .null-local/work/${id}.sqlite\n\nТеория рядом в theory.md, описание базы — schema.md. Проверка всегда на свежих исходных вариантах.\n`);
  atomic(root,`.null-local/lessons/${id}/theory.md`,theory(id));atomic(root,`.null-local/lessons/${id}/schema.md`,schemaMarkdown(a.dataset.version));
  atomic(root,`.null-local/lessons/${id}/check-spec.json`,JSON.stringify({id,assignmentVersion:a.version,dataset:a.dataset,datasetVersion:a.dataset.version,runnerVersion:1,variants:[0,1,2],validation:a.validation},null,2));
  const data=native({seedSql:seedSql(0,a.dataset.version),code:catalog.tables.map(t=>`SELECT * FROM ${t.name} ORDER BY id;`).join('\n')});
  data.tables.forEach((t,i)=>{
    const csv=(values:unknown[])=>values.map(v=>{const s=v===null?'\\N':String(v);return '"'+s.replaceAll('"','""')+'"';}).join(',');
    atomic(root,`.null-local/lessons/${id}/csv/${catalog.tables[i].name}.csv`,[csv(t.columns),...t.values.map(csv)].join('\r\n')+'\r\n');
  });
  const taskFile=safeFile(root,'.vscode/tasks.json');let existing:any={};
  if(fs.existsSync(taskFile)){try{existing=JSON.parse(fs.readFileSync(taskFile,'utf8'));}catch{throw new Error('Существующий tasks.json не является JSON. Он не перезаписан; сохраните его отдельно и повторите open.');}}
  const tasks=[['Состояние','status'],['Список заданий','list'],['Получить с GitHub','pull'],['Отправить в GitHub','push'],['Открыть задание','open','${input:nullAssignment}'],['Выполнить SQL','run'],['Проверить решение','check'],['Структура рабочей базы','run','--schema'],['Сбросить рабочую базу','reset'],['Резервная копия','backup'],['Восстановить копию','restore','${input:nullBackup}']].map(([label,...args])=>({label:'NULL: '+label,type:'process',command:'node',args:[tool,'--workspace','${workspaceFolder}',...args],problemMatcher:[],presentation:{reveal:'always',panel:'shared'}}));
  atomic(root,'.vscode/tasks.json',JSON.stringify({...existing,version:'2.0.0',tasks:[...(existing.tasks??[]).filter((t:any)=>!String(t.label).startsWith('NULL: ')),...tasks],inputs:[...(existing.inputs??[]).filter((i:any)=>!['nullAssignment','nullBackup'].includes(i.id)),{id:'nullAssignment',type:'pickString',description:'Задание NULL',options:assignments.map(a=>({label:a.id+' · '+a.title,value:a.id}))},{id:'nullBackup',type:'promptString',description:'Полный путь к JSON резервной копии'}]},null,2));
  const settings=safeFile(root,'.vscode/settings.json');if(!fs.existsSync(settings))atomic(root,'.vscode/settings.json',JSON.stringify({'task.saveBeforeRun':'always'},null,2));
  const workspace=safeFile(root,'NULL.code-workspace');if(!fs.existsSync(workspace))atomic(root,'NULL.code-workspace',JSON.stringify({folders:[{path:'.'}]},null,2));
  atomic(root,'.null-local/README.md','# Локальные материалы NULL\n\nЗдесь рабочие/исходные SQLite, теория, CSV, резервные снимки и технический кеш Git. Они не отправляются в репозиторий прогресса. В CSV NULL обозначен \\N. solutions/sql, notes и progress — общие с PWA данные.\n\nPython-курс не подключён. Для будущего локального Python можно создать .venv через python -m venv .venv; сейчас pip/пакеты не нужны.\n');
}
