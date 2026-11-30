import type { CodeEngine, Execution, Verdict } from './types';
import { LIMITS } from './types';
export class SqliteEngine implements CodeEngine {
  private active?: { worker: Worker; reject: (error: Error)=>void; timer: ReturnType<typeof setTimeout> };
  stop(): void {
    if(this.active) { const {worker,reject,timer}=this.active; this.active=undefined; worker.terminate(); clearTimeout(timer); reject(new Error('Выполнение остановлено. База следующего запуска будет восстановлена.')); }
  }
  private request<T>(kind:'run'|'check'|'sandbox',code:string,assignmentId?:string,database?:Uint8Array): Promise<T> {
    this.stop();
    return new Promise((resolve,reject)=>{
      const worker=new Worker(new URL('./sql.worker.ts',import.meta.url),{type:'module'});
      const finish=()=>{ worker.terminate(); clearTimeout(timer); this.active=undefined; };
      const timer=setTimeout(()=>{finish();reject(new Error('Превышен лимит 5 секунд. Выполнение прервано.'));},LIMITS.timeMs);
      this.active={worker,reject,timer};
      worker.onmessage=event=>{ finish(); event.data.ok?resolve(event.data.value):reject(new Error(event.data.error)); };
      worker.onerror=()=>{finish();reject(new Error('Не удалось запустить SQLite Worker. Проверьте загрузку локального WASM.'));};
      worker.postMessage({kind,code,assignmentId,database});
    });
  }
  run(code:string,database?:Uint8Array,assignmentId?:string):Promise<Execution> {return this.request('run',code,assignmentId,database);}
  sandbox(code:string,database?:Uint8Array):Promise<Execution>{return this.request('sandbox',code,undefined,database);}
  check(code:string,assignmentId:string):Promise<Verdict> {return this.request('check',code,assignmentId);}
}
