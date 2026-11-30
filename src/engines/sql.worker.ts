import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { runSql, checkSql } from './sqlite-core';
import {assignments} from '../../content/sql/assignments';
const ready=initSqlJs({locateFile:()=>wasmUrl});
self.onmessage=async (event: MessageEvent<{kind:'run'|'check'|'sandbox';code:string;assignmentId?:string;database?:Uint8Array}>)=>{
  try {
    const SQL=await ready;
    const {kind,code,assignmentId,database}=event.data;
    self.postMessage({ok:true,value:kind==='sandbox'?runSql(SQL,code,database,0):kind==='run'?runSql(SQL,code,database,assignments.find(a=>a.id===assignmentId)?.dataset.version??1):checkSql(SQL,code,assignmentId!)});
  } catch(error) { self.postMessage({ok:false,error:error instanceof Error?error.message:String(error)}); }
};
