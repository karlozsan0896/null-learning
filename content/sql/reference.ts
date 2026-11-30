import {assignments} from './assignments';
import {guides} from './guides';
// These are curated course articles, not generated explanations of user SQL.
const groups=new Map<string,typeof assignments>();
for(const a of assignments){const key=guides[a.id].query+'\n'+guides[a.id].overview;groups.set(key,[...(groups.get(key)??[]),a]);}
export const referenceArticles=[...groups.values()].map(items=>{
 const a=items![0],guide=guides[a.id];return {id:a.id,title:a.topic,guide,related:items!.map(a=>a.id),search:[a.topic,...guide.commands.flatMap(c=>[c.term,c.meaning]),guide.overview,guide.template,...guide.recap].join(' ').toLocaleLowerCase('ru')};
});
export function searchReference(query:string){const words=query.toLocaleLowerCase('ru').trim().split(/\s+/).filter(Boolean);return referenceArticles.filter(a=>words.every(w=>a.search.includes(w)));}
export function dialectNotes(id:string):string[]{
 const text=guides[id].query+' '+guides[id].commands.map(c=>c.term).join(' '),notes:string[]=[];
 if(/julianday/i.test(text))notes.push('SQLite julianday возвращает дни числом. В PostgreSQL разность timestamp даёт interval; часы получают через EXTRACT(EPOCH FROM (finish-start))/3600. julianday не переносится напрямую.');
 if(/LIKE/i.test(text))notes.push('SQLite LIKE по умолчанию нечувствителен к регистру ASCII. В PostgreSQL LIKE чувствителен к регистру; для нечувствительного сравнения используется ILIKE. Поведение Unicode зависит от среды и сопоставления.');
 if(/UPPER|LOWER/i.test(text))notes.push('Стандартные UPPER/LOWER SQLite обрабатывают регистр ASCII; PostgreSQL учитывает выбранную локаль/сопоставление. Не обещайте одинаковую нормализацию Unicode.');
 if(/ROUND|CAST|\//i.test(text))notes.push('В обоих движках деление целых может отбросить дробь. SQLite допускает мягкие преобразования плохого текста в число; PostgreSQL обычно выдаёт ошибку. Для ROUND с двумя аргументами PostgreSQL используйте подходящий numeric-тип.');
 if(/ORDER BY/i.test(text))notes.push('При ASC SQLite по умолчанию ставит NULL раньше известных значений, PostgreSQL — позже. Задавайте NULLS FIRST/LAST явно, если порядок пропусков важен.');
 if(/GROUP BY|HAVING/i.test(text))notes.push('SQLite допускает некоторые неагрегированные поля вне GROUP BY; их значение может быть неоднозначным. PostgreSQL строже проверяет группировку (с оговорками для функциональных зависимостей). Перечисляйте ключи явно.');
 if(/CASE|COALESCE|NULLIF/i.test(text))notes.push('CASE, COALESCE и NULLIF есть в обоих движках. PostgreSQL требует совместимых типов ветвей/аргументов; гибкие типы SQLite не гарантируют переносимость смеси текста и чисел.');
 return [...notes,...(guides[id].limits??[]),...(notes.length?[]:['Показанная базовая конструкция есть в обоих движках; типы, ограничения схемы и сопоставления могут менять поведение. Пример и задания исполняются именно SQLite.'])];
}
