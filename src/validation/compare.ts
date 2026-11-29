import type { Cell, TableResult } from '../engines/types';
function equalCell(a: Cell, b: Cell, tolerance: number): boolean {
  if (a instanceof Uint8Array && b instanceof Uint8Array) return a.length===b.length && a.every((v,i)=>v===b[i]);
  if (typeof a === 'number' && typeof b === 'number') return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<=tolerance;
  return a === b;
}
export function equalTable(actual: TableResult, expected: TableResult, ordered: boolean, tolerance: number): boolean {
  if (JSON.stringify(actual.columns)!==JSON.stringify(expected.columns) || actual.values.length!==expected.values.length) return false;
  const matches = (a: Cell[], b: Cell[]) => a.length===b.length && a.every((v,i)=>equalCell(v,b[i],tolerance));
  if (ordered) return actual.values.every((row,i)=>matches(row,expected.values[i]));
  // Паросочетание сохраняет кратность дублей и корректно работает с погрешностью.
  const owners = new Array<number>(expected.values.length).fill(-1);
  function find(i: number, seen: Set<number>): boolean {
    for (let j=0;j<expected.values.length;j++) if (!seen.has(j) && matches(actual.values[i],expected.values[j])) {
      seen.add(j);
      if (owners[j]===-1 || find(owners[j],seen)) { owners[j]=i; return true; }
    }
    return false;
  }
  return actual.values.every((_,i)=>find(i,new Set()));
}
