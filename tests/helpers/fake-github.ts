import { createHash } from 'node:crypto';
import { stable } from '../../src/sync/codec';
import type { FileMap } from '../../src/sync/types';
const sha=(v:string|Uint8Array)=>createHash('sha1').update(v).digest('hex');
export class FakeGitHub {
  private blobs=new Map<string,Uint8Array>();
  private trees=new Map<string,Record<string,string>>();
  private commits=new Map<string,{tree:{sha:string};parents:string[]}>();
  head='';private serial=0;
  privateRepo=true;visibility?:string;failure=0;loseResponse=false;race?:()=>void;
  requests:{method:string;path:string;body:any}[]=[];
  constructor(){this.publish({'README.md':{content:'Private progress'}});}
  private blob(bytes:Uint8Array){const id=sha(bytes);this.blobs.set(id,bytes);return id;}
  private tree(files:Record<string,string>){const id=sha(stable(files));this.trees.set(id,files);return id;}
  private commit(tree:string,parents:string[]){const id=sha(tree+parents.join('')+this.serial++);this.commits.set(id,{tree:{sha:tree},parents});return id;}
  publish(files:FileMap){
    const current={...(this.head?this.trees.get(this.commits.get(this.head)!.tree.sha):{})};
    for(const [path,file]of Object.entries(files))current[path]=this.blob(file.binary?Buffer.from(file.content,'base64'):new TextEncoder().encode(file.content));
    this.head=this.commit(this.tree(current),this.head?[this.head]:[]);
  }
  files():FileMap {
    const result:FileMap={};for(const [path,id]of Object.entries(this.trees.get(this.commits.get(this.head)!.tree.sha)!)) {
      const bytes=this.blobs.get(id)!;result[path]=path.endsWith('.sqlite')?{content:Buffer.from(bytes).toString('base64'),binary:true}:{content:new TextDecoder().decode(bytes)};
    }return result;
  }
  get patches(){return this.requests.filter(r=>r.method==='PATCH').length;}
  readonly fetch:typeof fetch=async(input,init)=>{
    const url=new URL(String(input)),method=init?.method??'GET',body=init?.body?JSON.parse(String(init.body)):undefined,path=url.pathname.replace('/repos/learner/null-progress','');
    this.requests.push({method,path,body});
    const response=(value:any,status=200,headers?:Record<string,string>)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json',...headers}});
    if(url.origin!=='https://api.github.com')throw new Error('Unexpected destination');
    if(this.failure)return response({},this.failure,this.failure===429?{'Retry-After':'60'}:undefined);
    if(!new Headers(init?.headers).get('Authorization')?.startsWith('Bearer github_pat_'))return response({},401);
    if(init?.signal?.aborted)throw new DOMException('Aborted','AbortError');
    if(!path&&method==='GET')return response({id:7,private:this.privateRepo,visibility:this.visibility??(this.privateRepo?'private':'public'),full_name:'learner/null-progress',default_branch:'main'});
    if(path==='/git/ref/heads/main')return response({object:{sha:this.head}});
    if(method==='GET'&&path.startsWith('/git/commits/'))return response(this.commits.get(path.split('/').at(-1)!));
    if(method==='GET'&&path.startsWith('/git/trees/')) {
      const files=this.trees.get(path.split('/').at(-1)!)!;
      return response({truncated:false,tree:Object.entries(files).map(([path,id])=>({path,mode:'100644',type:'blob',sha:id,size:this.blobs.get(id)!.length}))});
    }
    if(method==='GET'&&path.startsWith('/git/blobs/'))return response({encoding:'base64',content:Buffer.from(this.blobs.get(path.split('/').at(-1)!)!).toString('base64')});
    if(method==='POST'&&path==='/git/blobs')return response({sha:this.blob(body.encoding==='base64'?Buffer.from(body.content,'base64'):new TextEncoder().encode(body.content))},201);
    if(method==='POST'&&path==='/git/trees') {
      const files={...this.trees.get(body.base_tree)};
      for(const entry of body.tree)files[entry.path]=entry.sha??this.blob(new TextEncoder().encode(entry.content));
      return response({sha:this.tree(files)},201);
    }
    if(method==='POST'&&path==='/git/commits')return response({sha:this.commit(body.tree,body.parents)},201);
    if(method==='PATCH'&&path==='/git/refs/heads/main') {
      if(body.force!==false)throw new Error('Force forbidden');
      if(this.race){const race=this.race;this.race=undefined;race();}
      if(this.commits.get(body.sha)!.parents[0]!==this.head)return response({},422);
      this.head=body.sha;
      if(this.loseResponse){this.loseResponse=false;throw new Error('Lost server response');}
      return response({object:{sha:this.head}});
    }
    return response({},404);
  };
}
