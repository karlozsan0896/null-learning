import type { LearningState, SavedCopy } from '../storage/model';
export interface SyncConfig {owner:string;repo:string;branch:string}
export interface Workspace {state:LearningState;copies:SavedCopy[]}
export interface Checkpoint {id:string;head:string;lastSuccess:string;workspace:Workspace;config:SyncConfig}
export interface OutboxEntry {id:string;operationId:string}
export interface SyncLocal {workspace:Workspace;outbox:OutboxEntry[]}
export type FileMap=Record<string,{content:string;binary?:boolean}>;
export const WORKSPACE_VERSION=1;
