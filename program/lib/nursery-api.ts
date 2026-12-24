import type {State} from './model';
import {emptyBook,identify,mayRead,type Principal} from './roles.ts';
import {applyCall,applyReview,gardenFacts,type CallLink} from './crm-calls.ts';
import {staffKey} from './crm-data.ts';
import {advisorFacts,advisorPeople} from './advisor.ts';
import {today} from './model.ts';
import {AccessDenied,applyAction,visibleState} from './role-state.ts';

const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const conflict=()=>json({error:'Данные изменились в другой вкладке. Обновите страницу и повторите.'},409);
export type Snapshot={state:State;version:number;exists:boolean};
export type NurseryStore={read:()=>Promise<Snapshot>;replace:(base:Snapshot,next:State)=>Promise<boolean>};

function principal(request:Request):Principal|null {
  const id=request.headers.get('oai-authenticated-user-id'),email=request.headers.get('oai-authenticated-user-email');
  return id&&email?{id,email}:null;
}
async function authorized(request:Request,store:NurseryStore,ownerEmail:string) {
  const person=principal(request);
  if(!person)return json({error:'Необходимо войти в аккаунт'},401);
  for(let attempt=0;attempt<4;attempt++){
    const base=await store.read(), access=identify(base.state,person,ownerEmail);
    if(access.viewer.kind==='none')return json({error:'Доступ ещё не назначен'},403);
    if(!access.needsBinding)return {base,viewer:access.viewer,person,ownerEmail};
    const book=base.state.access??=emptyBook();
    if(access.owner)book.ownerId=person.id;
    else if(access.member)access.member.userId=person.id;
    if(await store.replace(base,base.state))return {base:{...base,exists:true,version:base.version+1},viewer:access.viewer,person,ownerEmail};
  }
  return conflict();
}
export async function getState(request:Request,store:NurseryStore,ownerEmail:string){
  const session=await authorized(request,store,ownerEmail);
  if(session instanceof Response)return session;
  const {base,viewer}=session;
  return json({state:visibleState(base.state,viewer),version:base.version,viewer});
}
export async function changeState(request:Request,store:NurseryStore,ownerEmail:string){
  if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Недопустимый источник запроса'},403);
  if(Number(request.headers.get('content-length'))>100000)return json({error:'Слишком большой запрос'},413);
  const session=await authorized(request,store,ownerEmail);
  if(session instanceof Response)return session;
  try{
    const {base,viewer,person,ownerEmail}=session,body=await request.json() as any;
    if(!Number.isSafeInteger(body?.version)||typeof body.action?.type!=='string')return json({error:'Некорректный запрос'},400);
    if(base.version!==body.version)return conflict();
    const next=applyAction(base.state,viewer,body.action,person.id,ownerEmail);
    if(!await store.replace(base,next))return conflict();
    const refreshed=identify(next,person,ownerEmail).viewer;
    if(refreshed.kind==='none')return json({error:'Доступ ещё не назначен'},403);
    return json({state:visibleState(next,refreshed),version:base.version+1,viewer:refreshed});
  }catch(error){
    return json({error:error instanceof Error?error.message:'Ошибка сохранения'},error instanceof AccessDenied||['Заявка недоступна','Недостаточно прав для этого действия'].includes((error as Error).message)?403:400);
  }
}

/** For the calls service: what the signed-in user may see of the calls. leads — the leads that are his own (null: all). */
export async function callsAccess(request:Request,store:NurseryStore,ownerEmail:string){
  const session=await authorized(request,store,ownerEmail);
  if(session instanceof Response)return session;
  const {base,viewer}=session,admin=viewer.kind==='admin',me=staffKey(viewer);
  const sales=mayRead(viewer,'crm')||mayRead(viewer,'crmEnroll');
  return json({admin,sales:admin||sales,calls:admin||mayRead(viewer,'calls'),name:viewer.name,staffId:viewer.staffId??'',
    leads:admin?null:sales?(base.state.crm?.leads??[]).filter(l=>!l.mergedInto&&l.owner===me).map(l=>l.id):[]});
}
function fromCalls(request:Request,secret:string){
  const given=request.headers.get('x-namuna-calls')??'';
  return secret.length>=32&&given.length===secret.length&&given===secret;
}
export async function callsReference(request:Request,store:NurseryStore,secret:string){
  if(!fromCalls(request,secret))return json({error:'Не найдено'},404);
  // ?facts=1 — the kindergarten's numbers for the AI adviser: the totals, then every child, worker and request under a code;
  // names = the codes → names table, kept by the calls service on this server (it never goes to the AI)
  if(new URL(request.url).searchParams.get('facts')){const st=(await store.read()).state,day=today(),people=advisorPeople(st,day);return json({text:advisorFacts(st,day)+'\n'+people.text,names:people.names,ids:people.ids});}
  return json(gardenFacts((await store.read()).state));
}
/** The calls service tells what happened on the telephone: finished calls and what the AI heard in them. */
export async function callsHook(request:Request,store:NurseryStore,secret:string){
  // the body is read before refusing: the local worker runtime stalls the next request after an unread one
  if(!fromCalls(request,secret)){await request.text().catch(()=>'');return json({error:'Не найдено'},404);}
  const body=await request.json().catch(()=>null) as any;
  const events=body?.events;
  if(!Array.isArray(events)||events.length>50)return json({error:'Некорректный запрос'},400);
  for(let attempt=0;attempt<5;attempt++){
    const base=await store.read();
    let state=base.state;const results:CallLink[]=[];
    for(const e of events){
      if(e?.kind==='call'&&e.call){const r=applyCall(state,{...e.call,talk:Number(e.call.talk)||0,dir:e.call.dir==='out'?'out':'in',status:e.call.status==='answered'?'answered':'missed'});state=r.state;results.push(r.link);}
      else if(e?.kind==='review'&&e.call&&e.review){state=applyReview(state,String(e.call.id),e.review,body.actions!==false);results.push({});}
      else results.push({});
    }
    if(state===base.state||await store.replace(base,state))return json({results});
  }
  return conflict();
}
