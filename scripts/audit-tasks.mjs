import {build} from 'vite';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {pathToFileURL} from 'node:url';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'null-task-audit-'));
try{await build({configFile:false,publicDir:false,logLevel:'warn',build:{ssr:'scripts/task-audit.ts',outDir:dir,emptyOutDir:false,target:'node22',minify:false,rolldownOptions:{output:{entryFileNames:'audit.mjs'}}}});
 await fs.copyFile('cli/engine.py',path.join(dir,'engine.py'));
 const {audit}=await import(pathToFileURL(path.join(dir,'audit.mjs')).href);await fs.writeFile('content/sql/task-briefs.json',JSON.stringify(audit(),null,2)+'\n');
}finally{if(path.dirname(path.resolve(dir))!==path.resolve(os.tmpdir())||!path.basename(dir).startsWith('null-task-audit-'))throw Error('Unsafe cleanup');await fs.rm(dir,{recursive:true});}
