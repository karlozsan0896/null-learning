// Classic bootstrap inside opaque iframe; Pyodide and asm are real dynamic ES imports.
// No vendor code is modified. No authorization, app storage or network bridge is supplied.
self.onmessage=async({data})=>{try{
 const {assets,request,harness,dataPackages}=data;
 for(const name of ['XMLHttpRequest','WebSocket','EventSource','WebTransport','RTCPeerConnection','Worker','SharedWorker','importScripts'])Object.defineProperty(globalThis,name,{value:undefined,writable:false,configurable:false});
 Object.defineProperty(globalThis,'fetch',{writable:false,configurable:false,value:async input=>{const url=String(input);if(!url.startsWith('https://runtime.invalid/'))throw Error('Сеть Python отключена.');const name=url.slice('https://runtime.invalid/'.length);if(!Object.hasOwn(assets,name))throw Error('Ресурс не загружен: '+name);return new Response(assets[name],{headers:{'Content-Type':name.endsWith('.wasm')?'application/wasm':'application/octet-stream'}});}});
 const moduleUrl=name=>URL.createObjectURL(new Blob([assets[name]],{type:'text/javascript'}));
 const {loadPyodide}=await import(moduleUrl('pyodide.mjs')),{default:createPyodideModule}=await import(moduleUrl('pyodide.asm.mjs'));
 const py=await loadPyodide({indexURL:'https://runtime.invalid/',packageBaseUrl:'https://runtime.invalid/',stdLibURL:'https://runtime.invalid/python_stdlib.zip',createPyodideModule,lockFileContents:JSON.parse(new TextDecoder().decode(assets['pyodide-lock.json'])),stdout:()=>{},stderr:()=>{}});
 if(dataPackages){const errors=[];await py.loadPackage(['numpy','pandas'],{messageCallback:()=>{},errorCallback:message=>errors.push(String(message))});if(!py.loadedPackages.numpy||!py.loadedPackages.pandas)throw Error('Не удалось подготовить библиотеки данных: '+errors.join('; '));}
 py.runPython(harness);py.globals.set('__null_request_json',JSON.stringify(request));self.postMessage({kind:'ready'});
 const result=py.runPython('run_request_json(__null_request_json)');self.postMessage({kind:'result',result:JSON.parse(result)});
}catch(error){self.postMessage({kind:'failure',message:String(error)});}};
