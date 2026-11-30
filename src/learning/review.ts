import {assignments} from '../../content/sql/assignments';
import type {LearningState,Attempt} from '../storage/model';
export const intervals=[1,3,7,14,30];
export const isFailure=(a:Attempt)=>/ошибка/i.test(a.kind);
export const isSuccess=(a:Attempt)=>a.kind==='Успешная проверка';
export function reviewPlan(state:LearningState,now=Date.now()){
 return assignments.flatMap(assignment=>{
  const attempts=state.history.filter(a=>a.id===assignment.id&&(isFailure(a)||isSuccess(a))&&Number.isFinite(Date.parse(a.time))).sort((a,b)=>a.time.localeCompare(b.time)||a.uid.localeCompare(b.uid));
  if(!attempts.length)return [];
  let streak=0,lastDay='';for(const a of attempts){if(isFailure(a)){streak=0;lastDay='';}else{const day=new Date(a.time).toISOString().slice(0,10);if(day!==lastDay){streak++;lastDay=day;}}}
  const last=attempts.at(-1)!,errors=attempts.filter(isFailure).reverse(),lastError=errors[0];
  const corrected=!!lastError&&attempts.some(a=>isSuccess(a)&&a.time>lastError.time);
  const due=isFailure(last)?Date.parse(last.time):Date.parse(last.time)+intervals[Math.min(streak-1,intervals.length-1)]*86400000;
  return [{assignment,attempts,errors,corrected,streak,due,dueNow:due<=now}];
 });
}
