import {env} from 'cloudflare:workers';
import {empty,type State} from './model';
import type {NurseryStore,Snapshot} from './nursery-api';

async function read():Promise<Snapshot>{
  const row=await env.DB!.prepare('SELECT data,version FROM nursery WHERE id=?').bind('main').first<{data:string;version:number}>();
  return {state:row?JSON.parse(row.data):empty(),version:row?.version??0,exists:Boolean(row)};
}
async function replace(base:Snapshot,state:State){
  const statement=base.exists
    ? env.DB!.prepare('UPDATE nursery SET data=?,version=version+1 WHERE id=? AND version=?').bind(JSON.stringify(state),'main',base.version)
    : env.DB!.prepare('INSERT OR IGNORE INTO nursery (id,data,version) VALUES (?,?,1)').bind(JSON.stringify(state));
  return (await statement.run()).meta.changes>0;
}
export const store:NurseryStore={read,replace};
export const ownerEmail=()=>env.NAMUNA_OWNER_EMAIL??'';
/** The word the calls service proves itself with; empty — the telephone's door is shut. */
export const callsSecret=()=>env.NAMUNA_CALLS_SECRET??'';
