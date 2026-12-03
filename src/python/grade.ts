import type {PythonCase,PythonResponse} from './engine';
import {explainPythonError} from './feedback';
function equal(a:unknown,b:unknown):boolean {if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b));if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((v,i)=>equal(v,b[i]));if(a&&b&&typeof a==='object'&&typeof b==='object'){const x=a as Record<string,unknown>,y=b as Record<string,unknown>;return Object.keys(x).length===Object.keys(y).length&&Object.keys(y).every(k=>Object.hasOwn(x,k)&&equal(x[k],y[k]));}return a===b;}
export function gradePython(cases:PythonCase[],response:PythonResponse){
 if(!response.ok||response.runs.length!==cases.length)return {passed:false,message:response.error??'Не все наборы выполнены.'};
 for(let i=0;i<cases.length;i++){const c=cases[i],r=response.runs[i],prefix=`Набор ${i+1}: `;
  if(r.error)return {passed:false,message:prefix+explainPythonError(r.error)+'\nОригинальный traceback:\n'+r.error};
  for(const check of c.checks??[]){if(r.missing.includes(check.name))return {passed:false,message:prefix+`отсутствует переменная ${check.name}.`};if(check.type&&r.types[check.name]!==check.type)return {passed:false,message:prefix+`${check.name}: нужен тип ${check.type}, получен ${r.types[check.name]}.`};if(!equal(r.values[check.name],check.expected))return {passed:false,message:prefix+`значение ${check.name} отличается от ожидаемого. Получено: ${JSON.stringify(r.values[check.name])}. Проверьте условие и исходные данные.`};}
  if(c.call&&((c.call.type&&r.callType!==c.call.type)||!equal(r.call,c.call.expected)))return {passed:false,message:prefix+`результат ${c.call.name}(${c.call.args.map(x=>JSON.stringify(x)).join(', ')}) неверен. Получено: ${JSON.stringify(r.call)} (${r.callType}). return возвращает значение вызывающему коду; print только печатает.`};
  for(let n=0;n<(c.databaseChecks?.length??0);n++)if(!equal(r.databaseChecks?.[n],c.databaseChecks![n].expected))return {passed:false,message:prefix+'сохранённая SQLite-таблица отличается от условия. Проверено: '+c.databaseChecks![n].sql+'. Одного правильного вывода или JSON недостаточно.'};
  if(c.stdout!==undefined&&r.stdout.replaceAll('\r\n','\n')!==c.stdout)return {passed:false,message:prefix+'вывод print отличается. Проверьте текст, пробелы, порядок строк и лишнюю печать.'};
  for(const [name,expected]of Object.entries(c.expectedFiles??{})){if(r.files[name]===undefined)return {passed:false,message:prefix+`не создан файл ${name}.`};let value:unknown=r.files[name];try{if(expected.format==='json')value=JSON.parse(String(value));}catch{return {passed:false,message:prefix+`${name}: некорректный JSON.`};}if(!equal(value,expected.value))return {passed:false,message:prefix+`${name}: содержимое отличается от условия.`};}
 }
 return {passed:true,message:`Верно: решение прошло ${cases.length} набора данных. Проверены значения и типы, а не текст программы.`};
}
