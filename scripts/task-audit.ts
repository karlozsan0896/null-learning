import {assignments} from '../content/sql/assignments';
import {native} from '../cli/native';
import {seedSql} from '../datasets/workforce';
export function audit(){return Object.fromEntries(assignments.map(a=>{
 const tables=[...new Set([...a.solution.matchAll(/\b(?:FROM|JOIN|UPDATE|INTO)\s+(employees|departments|shifts)\b/gi)].map(m=>m[1].toLowerCase()))];
 const result=native({code:a.solution,seedSql:seedSql(0,a.dataset.version)});
 return [a.id,{tables,columns:result.tables.at(-1)?.columns??[],state:a.validation.mode==='state'}];
}));}
