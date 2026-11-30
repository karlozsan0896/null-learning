import {build} from 'vite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
export async function releaseInfo(){
 const dir=await mkdtemp(path.join(tmpdir(),'null-release-info-'));
 try{await build({configFile:false,publicDir:false,logLevel:'warn',build:{ssr:'content/release.ts',outDir:dir,emptyOutDir:false,target:'node22',minify:false,rolldownOptions:{output:{entryFileNames:'info.mjs'}}}});return (await import(pathToFileURL(path.join(dir,'info.mjs')).href)).currentRelease;}
 finally{if(path.dirname(path.resolve(dir))!==path.resolve(tmpdir())||!path.basename(dir).startsWith('null-release-info-'))throw Error('Unsafe cleanup');await rm(dir,{recursive:true});}
}
