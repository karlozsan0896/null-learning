import {decodeWorkspace,stable} from '../src/sync/codec';
import {blankWorkspace,mergeWorkspaces} from '../src/sync/merge';
import {HeadMovedError} from '../src/sync/github';
import type {Workspace} from '../src/sync/types';
import {ConcurrentEdit,localJson,readFiles,saveLocal,writeWorkspace} from './files';
import type {GitStore} from './git-store';
interface LocalCheckpoint {binding:string;head:string;workspace:Workspace;lastPull:string;lastPush?:string}
export async function syncWorkspace(root:string,store:GitStore,push:boolean){
  for(let attempt=0;attempt<3;attempt++){
    const startedFiles=readFiles(root),started=await decodeWorkspace(startedFiles),remote=await store.read();
    const binding=`github:${remote.repoId}:${store.config.branch}`,checkpoint=localJson<LocalCheckpoint|null>(root,'checkpoint',null);
    const base=checkpoint?.binding===binding?checkpoint.workspace:blankWorkspace();
    const merged=await mergeWorkspaces(base,started,remote.workspace);
    let accepted=remote.workspace,head=remote.head;
    if(push){try{head=await store.write(remote,merged);accepted=merged;}catch(error){if(error instanceof HeadMovedError&&attempt<2)continue;throw error;}}
    for(let retry=0;retry<3;retry++){
      const currentFiles=readFiles(root),current=await decodeWorkspace(currentFiles);
      const result=push?await mergeWorkspaces(started,current,accepted):await mergeWorkspaces(base,current,remote.workspace);
      try{await writeWorkspace(root,result,currentFiles);saveLocal(root,'checkpoint',{binding,head,workspace:accepted,lastPull:new Date().toISOString(),...(push?{lastPush:new Date().toISOString()}:checkpoint?.lastPush?{lastPush:checkpoint.lastPush}:{})});return {head,copies:result.copies.length,pending:stable(result)!==stable(accepted)};}
      catch(error){if(error instanceof ConcurrentEdit&&retry<2)continue;throw error;}
    }
  }
  throw new Error('Ветка или локальные файлы продолжают меняться. Данные сохранены; повторите обмен позже.');
}
