import {currentRelease} from '../content/release';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import {executeCommand,help} from './commands';
try{
  const {values,positionals}=parseArgs({allowPositionals:true,options:{workspace:{type:'string',default:process.cwd()},repo:{type:'string'},branch:{type:'string'},file:{type:'string'},output:{type:'string'},schema:{type:'boolean'},table:{type:'string'},nulls:{type:'boolean'},saved:{type:'boolean'},recover:{type:'boolean'},help:{type:'boolean',short:'h'},version:{type:'boolean'}}});
  if(values.version)console.log('NULL CLI '+currentRelease.version);
  else if(values.help||!positionals[0])console.log(help);
  else{const result=await executeCommand(positionals[0],positionals[1],{...values,workspace:values.workspace!,tool:fileURLToPath(import.meta.url)});console.log(result.text);process.exitCode=result.code??0;}
}catch(error){console.error('NULL: '+(error instanceof Error?error.message:'Команда не выполнена.'));process.exitCode=1;}
