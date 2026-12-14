import {callsAccess} from '../../../lib/nursery-api';
import {store,ownerEmail} from '../../../lib/nursery-db';

export const dynamic='force-dynamic';
// asked by the calls service for the signed-in user: may he see the calls, and which leads are his
export function GET(request:Request){return callsAccess(request,store,ownerEmail());}
