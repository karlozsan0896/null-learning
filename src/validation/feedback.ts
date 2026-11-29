import type { Cell, TableResult } from '../engines/types';
import { equalTable } from './compare';
const signature=(row:Cell[])=>JSON.stringify(row.map(v=>v instanceof Uint8Array?{blob:Array.from(v)}:v));
const duplicates=(t:TableResult)=>t.values.length-new Set(t.values.map(signature)).size;
export function describeDifference(actual:TableResult,expected:TableResult,ordered:boolean,tolerance:number):string[] {
  const notes:string[]=[];
  const missing=expected.columns.filter(c=>!actual.columns.includes(c));
  const extra=actual.columns.filter(c=>!expected.columns.includes(c));
  if(missing.length)notes.push(`Отсутствуют столбцы: ${missing.join(', ')}.`);
  if(extra.length)notes.push(`Лишние столбцы: ${extra.join(', ')}.`);
  if(!missing.length&&!extra.length&&JSON.stringify(actual.columns)!==JSON.stringify(expected.columns))notes.push('Имена совпадают, но порядок или количество столбцов отличается.');
  if(actual.values.length!==expected.values.length)notes.push(`Количество строк: получено ${actual.values.length}, ожидалось ${expected.values.length}.`);
  const a=duplicates(actual),b=duplicates(expected);
  if(a!==b)notes.push(`Повторных строк сверх первого вхождения: получено ${a}, ожидалось ${b}. Проверьте кратность связей и необходимость DISTINCT.`);
  if(ordered&&equalTable(actual,expected,false,tolerance)&&!equalTable(actual,expected,true,tolerance))notes.push('Значения и количество строк совпадают, но нарушен порядок. Проверьте ORDER BY и направление ASC/DESC.');
  if(!notes.length&&!equalTable(actual,expected,ordered,tolerance))notes.push('Столбцы и количество строк совпадают, но отличаются значения или их типы (включая NULL). Проверьте фильтрацию, вычисления и связи.');
  return notes;
}
export function explainSqlError(message:string):string {
  if(message.includes('остановлено')||message.includes('лимит'))return 'Можно изменить запрос и запустить его снова.';
  if(message.includes('no such column'))return 'Такого столбца нет в доступной области запроса. Сверьте имя с панелью базы. Текстовое значение берётся в одинарные кавычки, имя поля — обычно без них.';
  if(message.includes('no such table'))return 'Таблица не найдена. Проверьте имя в панели базы. Изменения предыдущего запуска не переносятся в новую учебную копию.';
  if(message.includes('ambiguous column'))return 'Имя столбца есть в нескольких таблицах. Добавьте имя таблицы или алиас: например, e.id.';
  if(message.includes('incomplete input'))return 'Команда не закончена: возможно, после SELECT нет полей, после WHERE нет условия или не закрыта скобка.';
  if(message.includes('syntax error'))return 'SQLite не разобрал синтаксис рядом с указанным фрагментом. Проверьте запятые между полями, скобки и порядок: SELECT → FROM → JOIN/ON → WHERE → GROUP BY → HAVING → ORDER BY → LIMIT. Точная причина по одному сообщению не гарантируется.';
  if(message.includes('misuse of aggregate'))return 'Агрегатная функция используется там, где ещё нет групп. Условия по COUNT/AVG/SUM обычно пишут в HAVING, а условия по отдельным строкам — в WHERE.';
  if(message.includes('UNIQUE constraint'))return 'Нарушена уникальность: такой ключ уже существует. Первичный ключ должен различать строки.';
  if(message.includes('FOREIGN KEY constraint'))return 'Внешний ключ ссылается на отсутствующую запись либо удаление нарушает существующую связь.';
  if(message.includes('readonly'))return 'В задании на чтение нельзя изменять базу. Для получения результата используйте запрос SELECT.';
  return 'Сообщение SQLite сохранено без изменений. Точная причина автоматически не определена; сверьте структуру базы и теорию.';
}
