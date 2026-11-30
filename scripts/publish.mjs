import fs from 'node:fs';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {backupInstallation,updateCli} from './update-cli.mjs';
const root=process.cwd(),OWNER='karlozsan0896',REPO='null-learning',URL=`https://${OWNER}.github.io/${REPO}/`;
const args=process.argv.slice(2),value=k=>args[args.indexOf(k)+1],install=path.resolve(value('--install')),workspace=path.resolve(value('--workspace'));
const stateFile=path.join(path.dirname(install),'publication-state.json');
const sha=b=>createHash('sha256').update(b).digest('hex');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function git(args){try{return execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never',GIT_TRACE:'0',GCM_TRACE:'0'}}).trim();}catch{throw Error('Git: '+args[0]+' не выполнен. Force push не используется; проверьте актуальность ветки и авторизацию.');}}
function runScript(name){const p=spawnSync(process.platform==='win32'?'cmd.exe':'npm',process.platform==='win32'?['/d','/s','/c',`npm.cmd run ${name}`]:['run',name],{cwd:root,stdio:'inherit',windowsHide:true,timeout:900000});if(p.status!==0)throw Error('Не пройдена проверка: '+name);}
function sourceFiles(){
 const files=git(['ls-files','--cached','--others','--exclude-standard','-z']).split('\0').filter(Boolean);
 const roots=new Set(['.github','cli','content','datasets','docs','public','scripts','src','tests']);
 const approved=/^(\.gitignore|AGENTS\.md|README\.md|ROADMAP\.md|package(?:-lock)?\.json|tsconfig\.json|vite\.config\.ts|playwright(?:\.[a-z]+)?\.config\.ts|index\.html)$/;
 for(const file of files){if(file.includes('\\')||file.includes('..')||(!roots.has(file.split('/')[0])&&!approved.test(file))||/(^|\/)(node_modules|\.git|\.null-local|null-progress|progress|solutions|backups|test-results)(\/|$)|\.sqlite3?$|(^|\/)\.env|(?:null-backup|null-snapshot).*\.json$/i.test(file))throw Error('Публикация остановлена: неожиданный путь '+file);
   if(fs.existsSync(file)){if(fs.lstatSync(file).isSymbolicLink())throw Error('Ссылка в исходниках: '+file);const bytes=fs.readFileSync(file);if(bytes.length>4_000_000)throw Error('Неожиданный большой файл: '+file);if(!/\.(png|wasm)$/.test(file)&&/(?:github_pat_|gh[pousr]_)[A-Za-z0-9_]{30,}/.test(bytes.toString()))throw Error('Возможный секрет в '+file);}
 }return files;
}
async function main(){
 if(git(['remote','get-url','origin'])!==`https://github.com/${OWNER}/${REPO}.git`)throw Error('Разрешён только существующий публичный null-learning.');
 let credentials;try{credentials=execFileSync('git',['credential','fill'],{input:`protocol=https\nhost=github.com\nusername=${OWNER}\npath=${OWNER}/${REPO}.git\n\n`,encoding:'utf8',stdio:['pipe','pipe','pipe'],windowsHide:true,env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'}});}catch{throw Error(`Выполните git credential-manager github login --username ${OWNER} --device в обычном терминале.`);}
 let token=credentials.split(/\r?\n/).find(line=>line.startsWith('password='))?.slice(9);credentials='';if(!token)throw Error('Нужен вход GitHub через GCM.');
 const api=async(suffix,method='GET',body)=>{let response;try{response=await fetch(`https://api.github.com/repos/${OWNER}/${REPO}${suffix}`,{method,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2026-03-10'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(30000)});}catch{throw Error('GitHub API недоступен. Локальные данные сохранены.');}if(!response.ok)throw Error(`GitHub ${method}: HTTP ${response.status}. Проверьте права Actions/workflow и сеть.`);return response.status===204?null:response.json();};
 try{
  const repo=await api(''),pages=await api('/pages');if(repo.private!==false||repo.default_branch!=='main'||!repo.permissions?.push||pages.build_type!=='workflow'||pages.html_url!==URL)throw Error('Неожиданная конфигурация публичного репозитория/Pages.');
  git(['fetch','origin','main']);const previous=git(['rev-parse','origin/main']);git(['merge-base','--is-ancestor','origin/main','HEAD']);
  const backup=backupInstallation(install,workspace);console.log('Резервная копия перед публикацией: '+backup);
  const previousHTML=await fetch(URL,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});const previousHTMLHash=previousHTML.ok?sha(Buffer.from(await previousHTML.arrayBuffer())):null;
  if(args.includes('--rollback-release')){
    const state=JSON.parse(fs.readFileSync(stateFile,'utf8'));if(previous!==state.build||git(['rev-parse','HEAD'])!==state.build||git(['status','--porcelain']))throw Error('Откат требует чистую ветку на последнем опубликованном коммите. Личные данные не откатываются.');
    const probe=spawnSync(process.execPath,[path.join(state.backup,'cli','null-cli.mjs'),'--workspace',path.join(backup,'workspace'),'status'],{encoding:'utf8',windowsHide:true,timeout:30000});if(probe.status!==0)throw Error('Предыдущая CLI не понимает текущий прогресс. Откат заблокирован; выпустите исправление без удаления данных.');
    git(['-c','user.name=NULL publisher','-c','user.email=null-publisher@localhost','revert','--no-edit',state.build]);
  }
  const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));console.log('Проверка версии '+pkg.version);
  for(const name of ['docs:course','typecheck','test','build','build:cli','test:browser','test:production','build:pages','test:pages'])if(pkg.scripts[name])runScript(name);
  const files=sourceFiles();console.log(`Проверен список публикации: ${files.length} исходных файлов. Личных данных нет.`);
  git(['add','--',...files]);if(git(['diff','--cached','--name-only']))git(['-c','user.name=NULL publisher','-c','user.email=null-publisher@localhost','commit','-m',`NULL ${pkg.version}: verified course and safe updates`]);
  const commit=git(['rev-parse','HEAD']);git(['fetch','origin','main']);if(git(['rev-parse','origin/main'])!==previous)throw Error('Удалённая main изменилась во время проверок. Получите изменения; публикация остановлена без force.');
  git(['push','origin','HEAD:refs/heads/main']);
  const started=Date.now()-2000;await api('/actions/workflows/pages.yml/dispatches','POST',{ref:'main'});console.log('Actions запущен: '+commit.slice(0,12));
  let completed,runId;const deadline=Date.now()+20*60000;
  while(Date.now()<deadline){const {workflow_runs:runs}=await api('/actions/workflows/pages.yml/runs?event=workflow_dispatch&branch=main&per_page=30');const run=runs.find(r=>r.head_sha===commit&&Date.parse(r.created_at)>=started);if(run){if(runId!==run.id){runId=run.id;console.log(run.html_url);}if(run.status==='completed'){if(run.conclusion!=='success')throw Error('GitHub Actions завершился: '+run.conclusion+'. Предыдущая CLI сохранена; смотрите run '+run.html_url);completed=run;break;}}await delay(10000);}
  if(!completed)throw Error('Истёк срок ожидания Actions. Проверьте запуск; CLI пока не обновлена.');
  let manifest;for(let i=0;i<40;i++){try{const r=await fetch(URL+'version.json?build='+commit,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});if(r.ok){const m=await r.json();if(m.build===commit&&m.version===pkg.version){manifest=m;break;}}else if(args.includes('--rollback-release')&&!fs.existsSync('scripts/build-release.mjs')){const r2=await fetch(URL+'?build='+commit,{cache:'no-store'});if(r2.ok&&sha(Buffer.from(await r2.arrayBuffer()))===JSON.parse(fs.readFileSync(stateFile,'utf8')).previousHTMLHash){manifest={version:pkg.version,build:commit,legacy:true};break;}}}catch{/* CDN may lag the deployment. */}await delay(10000);}
  if(!manifest)throw Error('Actions успешен, но Pages ещё не подтвердил нужную сборку. CLI не заменена; повторите проверку позже.');
  if(!manifest.legacy)for(const f of manifest.cli){const r=await fetch(URL+'cli/'+f.name+'?build='+commit,{cache:'no-store',redirect:'error'});const bytes=Buffer.from(await r.arrayBuffer());if(!r.ok||bytes.length!==f.size||sha(bytes)!==f.sha256)throw Error('Проверка опубликованной CLI не прошла.');}
  fs.writeFileSync(stateFile,JSON.stringify({build:commit,previous,previousHTMLHash,version:pkg.version,run:completed.html_url,backup,url:URL,at:new Date().toISOString()},null,2));
  console.log(`Публикация подтверждена: ${URL}, версия ${pkg.version}.`);
  await updateCli({install,workspace,rollback:!!manifest.legacy});
 }finally{token='';}
}
main().catch(e=>{console.error('NULL: '+e.message);process.exitCode=1;});
