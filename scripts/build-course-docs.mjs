import {build} from 'vite';
import {writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const dir=await mkdtemp(path.join(tmpdir(),'null-course-docs-'));
try {
 await build({configFile:false,publicDir:false,logLevel:'warn',build:{ssr:'content/sql/course.ts',outDir:dir,emptyOutDir:false,target:'node22',minify:false,rolldownOptions:{output:{entryFileNames:'course.mjs'}}}});
 const {courseMarkdown}=await import(pathToFileURL(path.join(dir,'course.mjs')).href);
 await writeFile('docs/COURSE-MAP.md',courseMarkdown());
 console.log('Карта курса обновлена из общих метаданных.');
}finally{
 if(path.dirname(path.resolve(dir))!==path.resolve(tmpdir())||!path.basename(dir).startsWith('null-course-docs-'))throw new Error('Unsafe cleanup');
 await rm(dir,{recursive:true});
}
