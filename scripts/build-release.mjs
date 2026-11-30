import {build} from 'vite';
import {mkdtemp,readFile,writeFile,mkdir,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const target=path.resolve(process.argv[2]??'dist-pages');
const dir=await mkdtemp(path.join(tmpdir(),'null-release-'));
try{
 await build({configFile:false,publicDir:false,logLevel:'warn',build:{ssr:'content/release.ts',outDir:dir,emptyOutDir:false,target:'node22',minify:false,rolldownOptions:{output:{entryFileNames:'release.mjs'}}}});
 const {currentRelease}=await import(pathToFileURL(path.join(dir,'release.mjs')).href);
 const files=['null-cli.mjs','engine.py','null.cmd','README.md','VSCODE-ACCEPTANCE.md','UPDATE-051.md','Update-NULL.ps1','update-cli.mjs'];
 const cli=[];await mkdir(path.join(target,'cli'),{recursive:true});
 for(const name of files){const bytes=await readFile(path.join('dist-cli',name));cli.push({name,sha256:createHash('sha256').update(bytes).digest('hex'),size:bytes.length});await copyFile(path.join('dist-cli',name),path.join(target,'cli',name));}
 const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
 await writeFile(path.join(target,'version.json'),JSON.stringify({...currentRelease,build:commit,cli},null,2)+'\n');
 execFileSync(process.execPath,['scripts/build-sw.mjs',target],{stdio:'inherit'});
 console.log(`Release ${currentRelease.version}, ${commit.slice(0,12)}: manifest + CLI`);
}finally{if(path.dirname(path.resolve(dir))!==path.resolve(tmpdir())||!path.basename(dir).startsWith('null-release-'))throw Error('Unsafe cleanup');await rm(dir,{recursive:true});}
