export interface SavedQuery {name:string;code:string}
export interface Sandbox {name:string;code:string;queries:Record<string,SavedQuery>;pythonCode?:string}
export const sandboxId=(id:string)=>/^sandbox-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
export const queryId=(id:string)=>/^q-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
export function validateSandboxes(value:unknown):asserts value is Record<string,Sandbox>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>16)throw Error('Некорректные пространства песочницы (не более 16).');
 let total=0,count=0;const code=(v:unknown)=>typeof v==='string'&&new TextEncoder().encode(v).length<=50000;
 for(const [id,s]of Object.entries(value)){
  if(!sandboxId(id)||!s||typeof s!=='object'||Array.isArray(s)||Object.keys(s).some(k=>!['name','code','queries','pythonCode'].includes(k))||typeof s.name!=='string'||!s.name.trim()||s.name.length>100||!code(s.code)||(s.pythonCode!==undefined&&!code(s.pythonCode))||!s.queries||typeof s.queries!=='object'||Array.isArray(s.queries))throw Error('Некорректное пространство SQL. Обновите все клиенты до 0.5.4+.');
  total+=s.code.length+(s.pythonCode?.length??0);
  for(const [key,q]of Object.entries(s.queries) as [string,SavedQuery][]){if(!queryId(key)||!q||Object.keys(q).some(k=>!['name','code'].includes(k))||typeof q.name!=='string'||!q.name.trim()||q.name.length>100||!code(q.code))throw Error('Некорректный сохранённый запрос.');total+=q.code.length;count++;}
 }
 if(count>100||total>1_000_000)throw Error('Песочница: не более 100 сохранённых запросов и 1 млн символов SQL суммарно. Экспортируйте крупные материалы отдельно.');
}
