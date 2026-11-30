export type Cell = string | number | null | Uint8Array;
export interface TableResult { columns: string[]; values: Cell[][] }
export interface Execution { tables: TableResult[]; schema: TableResult[]; elapsed: number; limited: boolean;database?:Uint8Array;databaseChanged?:boolean }
export interface Verdict { passed: boolean; message: string; cases: number }
export interface CodeEngine {
  run(code: string,database?:Uint8Array,assignmentId?:string): Promise<Execution>;
  check(code: string, assignmentId: string): Promise<Verdict>;
  stop(): void;
}
export const LIMITS = { timeMs: 5000, rows: 500, codeBytes: 50_000, databaseBytes: 16_000_000, statements: 100, textLength: 2000 } as const;
