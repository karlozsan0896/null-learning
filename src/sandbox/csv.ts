import type {TableResult} from '../engines/types';
export const quoteIdentifier=(s:string)=>'"'+s.replaceAll('"','""')+'"';
export const quoteValue=(s:string)=>"'"+s.replaceAll("'","''")+"'";
export function parseCsv(text:string):string[][]{
 if(new TextEncoder().encode(text).length>40000)throw Error('CSV: лимит 40 КБ. Для больших файлов импортируйте SQLite.');
 text=text.replace(/^\uFEFF/,'');if(!text)throw Error('CSV пуст.');
 const rows:string[][]=[];let row:string[]=[],value='',quoted=false,closed=false;
 const field=()=>{row.push(value);value='';closed=false;};const line=()=>{field();rows.push(row);row=[];};
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){value+='"';i++;}else{quoted=false;closed=true;}}else value+=c;continue;}
  if(c===','){field();continue;}if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;line();continue;}
  if(c==='"'&&!value&&!closed){quoted=true;continue;}if(c==='"'||closed)throw Error('CSV: кавычки или символы после закрывающей кавычки не соответствуют формату.');value+=c;
 }
 if(quoted)throw Error('CSV: не закрыта кавычка.');if(value||row.length||closed)line();
 if(!rows.length||rows.length>501||rows[0].length>100||rows.some(r=>r.length!==rows[0].length))throw Error('CSV: до 500 строк данных, 100 столбцов, одинаковое число полей в строках.');
 return rows;
}
export function csvSql(text:string,table:string,nullMarker=false){
 if(!table.trim()||table.length>100)throw Error('Укажите имя новой таблицы (до 100 символов).');
 const [header,...rows]=parseCsv(text);if(header.some(c=>!c.trim())||new Set(header.map(c=>c.toLowerCase())).size!==header.length)throw Error('Заголовки CSV должны быть непустыми и различаться без учёта регистра.');
 const create=`CREATE TABLE ${quoteIdentifier(table)} (${header.map(c=>quoteIdentifier(c)+' TEXT').join(',')});`;
 const insert=rows.length?`INSERT INTO ${quoteIdentifier(table)} VALUES ${rows.map(r=>'('+r.map(c=>nullMarker&&c==='\\N'?'NULL':quoteValue(c)).join(',')+')').join(',')};`:'';
 const sql=create+'\n'+insert;if(new TextEncoder().encode(sql).length>50000)throw Error('SQL импорта превышает 50 КБ; разбейте CSV или используйте SQLite.');return sql;
}
export function resultCsv(table:TableResult){const row=(r:unknown[])=>r.map(v=>'"'+(v===null?'\\N':v instanceof Uint8Array?'0x'+Array.from(v,b=>b.toString(16).padStart(2,'0')).join(''):String(v)).replaceAll('"','""')+'"').join(',');return [row(table.columns),...table.values.map(row)].join('\r\n')+'\r\n';}
