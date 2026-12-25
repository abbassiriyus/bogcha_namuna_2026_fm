import {callsHook,callsReference} from '../../../lib/nursery-api';
import {store,callsSecret,ownerEmail} from '../../../lib/nursery-db';

export const dynamic='force-dynamic';
// the calls service's own door (never open to the internet: the front proxy does not pass it, and it needs the shared word)
export function GET(request:Request){return callsReference(request,store,callsSecret(),ownerEmail());}
export function POST(request:Request){return callsHook(request,store,callsSecret(),ownerEmail());}
