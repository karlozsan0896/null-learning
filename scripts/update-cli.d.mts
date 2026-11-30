export const managed:string[];
export function safeDirectory(p:string):string;
export function copyTree(source:string,destination:string):void;
export function backupInstallation(install:string,workspace:string):string;
export function restoreInstallation(install:string,backup:string):unknown;
export function validateManifest(m:unknown):any;
export function updateCli(options:{install:string;workspace:string;check?:boolean;rollback?:boolean;fetcher?:typeof fetch;base?:string;probeCli?:(cli:string,workspace:string,command:string)=>void;log?:(message:string)=>void}):Promise<any>;
