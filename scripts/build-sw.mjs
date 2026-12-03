import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import {releaseInfo} from './release-info.mjs';
import {execFileSync} from 'node:child_process';
const root=path.resolve(process.argv[2]??'dist');
try{await readFile(path.join(root,'version.json'));}catch{const info=await releaseInfo();let build='local';try{build=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();}catch{/* Unpacked source. */}await writeFile(path.join(root,'version.json'),JSON.stringify({...info,build,cli:[]}));}
async function collect(dir) {
  const result=[];
  for(const item of await readdir(dir,{withFileTypes:true})) {
    const full=path.join(dir,item.name);
    if(item.isDirectory()&&item.name!=='cli'&&item.name!=='python-runtime')result.push(...await collect(full));
    else if(item.isFile()&&item.name!=='sw.js'&&item.name!=='version.json'&&!item.name.endsWith('.map'))result.push(full);
  }
  return result.sort();
}
const files=await collect(root),hash=createHash('sha256');
hash.update(await readFile(new URL(import.meta.url)));
for(const file of files)hash.update(await readFile(file));
const version=hash.digest('hex').slice(0,16);
const resources=files.map(file=>'./'+path.relative(root,file).replaceAll('\\','/'));
let release=null;try{release=JSON.parse(await readFile(path.join(root,'version.json'),'utf8'));}catch{/* Legacy build. */}
const source=`// Generated from all production assets, including editor, Worker and WASM.
const CACHE='null-shell-${version}';
const RELEASE=${JSON.stringify(release&&{version:release.version,build:release.build})};
const ROOT=new URL('./',self.location.href);
const RESOURCES=${JSON.stringify(resources)}.map(p=>new URL(p,ROOT).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
  try {const cache=await caches.open(CACHE);await cache.addAll(RESOURCES);}
  catch(error){await caches.delete(CACHE);throw error;}
})()));
// No automatic skipWaiting: an existing page decides after local writes finish.
self.addEventListener('message',event=>{if(event.data==='GET_RELEASE')event.ports[0]?.postMessage(RELEASE);if(event.data==='ACTIVATE_UPDATE')self.skipWaiting();});
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim();
  // Old assets are intentionally retained for tabs still running the old build.
  // CacheStorage and IndexedDB are independent; no progress is removed here.
})()));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==ROOT.origin||!url.pathname.startsWith(ROOT.pathname))return;
  if(request.mode==='navigate'){
    event.respondWith(caches.open(CACHE).then(cache=>cache.match(new URL('index.html',ROOT).href,{ignoreVary:true})).then(response=>response||fetch(request)));
  }else if(RESOURCES.includes(url.href)){
    // Only known public, same-origin build assets: headers such as Vary: Origin
    // must not prevent an offline hit for a module request after cache.addAll.
    event.respondWith(caches.open(CACHE).then(cache=>cache.match(request,{ignoreVary:true})).then(response=>response||fetch(request)));
  }
});
`;
await writeFile(path.join(root,'sw.js'),source);
console.log(`Offline shell ${version}: ${files.length} resources precached.`);
