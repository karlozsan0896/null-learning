import { emptyState, type Draft, type SavedCopy } from '../storage/model';
import { digest, stable } from './codec';
import type { Workspace } from './types';
const same=(a:unknown,b:unknown)=>stable(a)===stable(b);
function choose<T>(base:T|undefined,local:T,remote:T):{value:T;conflict:boolean} {
  if(same(local,remote)||same(remote,base))return {value:local,conflict:false};
  if(same(local,base))return {value:remote,conflict:false};
  return {value:stable(local)<stable(remote)?local:remote,conflict:true};
}
export const blankWorkspace=():Workspace=>({state:emptyState(),copies:[]});
export async function mergeWorkspaces(base:Workspace,local:Workspace,remote:Workspace):Promise<Workspace> {
  const state=emptyState();
  const copies=new Map<string,SavedCopy>();
  for(const copy of [...base.copies,...local.copies,...remote.copies]) {
    const old=copies.get(copy.id);
    if(old&&!same(old.value,copy.value))throw new Error('Разные конфликтные версии имеют один ID. Обмен остановлен без перезаписи.');
    if(!old||copy.createdAt<old.createdAt)copies.set(copy.id,copy);
  }
  state.selectedId=choose(base.state.selectedId,local.state.selectedId,remote.state.selectedId).value;
  const py=choose(base.state.selectedPython,local.state.selectedPython,remote.state.selectedPython).value;if(py)state.selectedPython=py;
  const language=choose(base.state.lastLanguage,local.state.lastLanguage,remote.state.lastLanguage).value;if(language)state.lastLanguage=language;
  const ids=new Set([...Object.keys(local.state.drafts),...Object.keys(remote.state.drafts)]);
  for(const id of ids) {
    const l=local.state.drafts[id],r=remote.state.drafts[id],b=base.state.drafts[id];
    if(!l||!r){const d=structuredClone(l??r);state.drafts[id]={...d,passed:!!d.passed,assisted:!!d.passed&&!!d.assisted};continue;}
    const code=choose(b?.code,l.code,r.code),notes=choose(b?.notes,l.notes,r.notes);
    const matches=[l,r].filter(d=>d.code===code.value);
    const passed=matches.some(d=>d.passed);
    state.drafts[id]={code:code.value,notes:notes.value,hints:Math.max(l.hints,r.hints),revealed:l.revealed||r.revealed,passed,assisted:passed&&matches.filter(d=>d.passed).every(d=>d.assisted)};
    if(code.conflict||notes.conflict)for(const draft of [l,r]) {
      const hash=await digest(stable(draft));
      const value=emptyState();if(id.startsWith('py-'))value.selectedPython=id;else value.selectedId=id;value.drafts[id]=structuredClone(draft);
      const copy:SavedCopy={id:`sync-${id}-${hash}`,createdAt:new Date().toISOString(),reason:`GitHub: конфликт ${id}. Обе версии сохранены; активная выбрана детерминированно.`,value};
      if(!copies.has(copy.id))copies.set(copy.id,copy);
    }
  }
  const attempts=new Map<string,typeof state.history[number]>();
  for(const attempt of [...local.state.history,...remote.state.history]) {
    if(attempts.has(attempt.uid)&&!same(attempts.get(attempt.uid),attempt))throw new Error('Разные попытки имеют один ID. Обе локальные версии остаются; обмен остановлен.');
    attempts.set(attempt.uid,attempt);
  }
  state.history=[...attempts.values()].sort((a,b)=>b.time.localeCompare(a.time)||a.uid.localeCompare(b.uid));
  if(local.state.sandboxes||remote.state.sandboxes){
    state.sandboxes={};
    for(const id of new Set([...Object.keys(local.state.sandboxes??{}),...Object.keys(remote.state.sandboxes??{})])){
      const l=local.state.sandboxes?.[id],r=remote.state.sandboxes?.[id],b=base.state.sandboxes?.[id];
      if(!l||!r){state.sandboxes[id]=structuredClone((l??r)!);continue;}
      const name=choose(b?.name,l.name,r.name),code=choose(b?.code,l.code,r.code);const python=choose(b?.pythonCode,l.pythonCode,r.pythonCode);let conflict=name.conflict||code.conflict||python.conflict;
      const queries:typeof l.queries={};for(const key of new Set([...Object.keys(l.queries),...Object.keys(r.queries)])){const q=choose(b?.queries[key],l.queries[key],r.queries[key]);queries[key]=structuredClone(q.value);conflict ||= q.conflict;}
      state.sandboxes[id]={name:name.value,code:code.value,queries,...(python.value!==undefined?{pythonCode:python.value}:{})};
      if(conflict)for(const source of [local,remote]){const box=source.state.sandboxes![id],value=emptyState();value.sandboxes={[id]:structuredClone(box)};value.selectedSandbox=id;const databases=Object.fromEntries(Object.entries(source.state.databases??{}).filter(([,db])=>db.assignmentId===id));if(Object.keys(databases).length)value.databases=databases;const head=source.state.databaseHeads?.[id];if(head)value.databaseHeads={[id]:head};const hash=await digest(stable(value));copies.set('sandbox-'+hash,{id:'sandbox-'+hash,createdAt:new Date().toISOString(),reason:'GitHub: конфликт SQL-пространства. Обе версии сохранены.',value});}
    }
    const selected=choose(base.state.selectedSandbox,local.state.selectedSandbox,remote.state.selectedSandbox).value;
    if(selected&&state.sandboxes[selected])state.selectedSandbox=selected;
  }
  const databases={...local.state.databases};
  for(const [key,db]of Object.entries(remote.state.databases??{})) {
    if(databases[key]&&databases[key].data!==db.data)throw new Error('Бинарные версии с одинаковым ID отличаются. Обмен остановлен.');
    if(!databases[key]||db.createdAt<databases[key].createdAt)databases[key]=db;
  }
  if(Object.keys(databases).length)state.databases=databases;
  const heads:Record<string,string>={};
  for(const id of new Set([...Object.keys(local.state.databaseHeads??{}),...Object.keys(remote.state.databaseHeads??{})])) {
    const l=local.state.databaseHeads?.[id],r=remote.state.databaseHeads?.[id];
    heads[id]=l&&r?choose(base.state.databaseHeads?.[id],l,r).value:(l??r)!;
  }
  if(Object.keys(heads).length)state.databaseHeads=heads;
  return {state,copies:[...copies.values()].sort((a,b)=>a.id.localeCompare(b.id))};
}
