import type { Cell, TableResult } from '../engines/types';
function display(value:Cell):string {return value===null?'NULL':value instanceof Uint8Array?`BLOB (${value.length} байт)`:String(value);}
export function ResultTable({table}:{table:TableResult}) {
  return <div className="table-scroll" tabIndex={0}><table><thead><tr>{table.columns.map((name,i)=><th key={i}>{name}</th>)}</tr></thead><tbody>{table.values.map((row,i)=><tr key={i}>{row.map((cell,j)=><td className={cell===null?'null':''} key={j}>{display(cell)}</td>)}</tr>)}</tbody></table>{!table.values.length&&<p className="muted">Нет строк</p>}</div>;
}
