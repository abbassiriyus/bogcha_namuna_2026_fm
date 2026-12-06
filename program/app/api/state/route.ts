import {env} from 'cloudflare:workers';
import {empty,type State} from '../../../lib/model';
import {getState,changeState,type Snapshot} from '../../../lib/nursery-api';

export const dynamic='force-dynamic';
async function snapshot():Promise<Snapshot>{
  const row=await env.DB!.prepare('SELECT data,version FROM nursery WHERE id=?').bind('main').first<{data:string;version:number}>();
  return {state:row?JSON.parse(row.data):empty(),version:row?.version??0,exists:Boolean(row)};
}
async function replace(base:Snapshot,state:State){
  const statement=base.exists
    ? env.DB!.prepare('UPDATE nursery SET data=?,version=version+1 WHERE id=? AND version=?').bind(JSON.stringify(state),'main',base.version)
    : env.DB!.prepare('INSERT OR IGNORE INTO nursery (id,data,version) VALUES (?,?,1)').bind('main',JSON.stringify(state));
  return (await statement.run()).meta.changes>0;
}
const store={read:snapshot,replace};
export function GET(request:Request){return getState(request,store,env.NAMUNA_OWNER_EMAIL??'');}
export function POST(request:Request){return changeState(request,store,env.NAMUNA_OWNER_EMAIL??'');}
