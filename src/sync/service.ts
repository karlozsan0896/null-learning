import { decodeWorkspace, encodeWorkspace } from './codec';
import { GitHubTransport, HeadMovedError } from './github';
import { blankWorkspace, mergeWorkspaces } from './merge';
import type { Checkpoint, SyncLocal, Workspace } from './types';
export interface SyncAccess {
  snapshot():Promise<SyncLocal>;
  checkpoint(binding:string):Promise<Checkpoint|undefined>;
  accept(start:Workspace,accepted:Workspace,checkpoint:Checkpoint,acknowledged:string[]):Promise<void>;
}
export async function synchronize(transport:GitHubTransport,access:SyncAccess):Promise<{head:string;conflicts:number;binaryVersions:number;lastSuccess:string}> {
  for(let retry=0;retry<3;retry++) {
    const local=await access.snapshot();
    const remote=await transport.read();
    const binding=`github:${remote.repoId}:${transport.config.branch}`;
    const checkpoint=await access.checkpoint(binding);
    const incoming=await decodeWorkspace(remote.files);
    const merged=await mergeWorkspaces(checkpoint?.workspace??blankWorkspace(),local.workspace,incoming);
    const files=await encodeWorkspace(merged);
    try {
      const head=await transport.write(remote,files),lastSuccess=new Date().toISOString();
      await access.accept(local.workspace,merged,{id:binding,head,lastSuccess,workspace:merged,config:transport.config},local.outbox.map(e=>e.operationId));
      return {head,lastSuccess,conflicts:merged.copies.length,binaryVersions:Object.keys(merged.state.databases??{}).length};
    }catch(error){if(error instanceof HeadMovedError&&retry<2)continue;throw error;}
  }
  throw new HeadMovedError();
}
