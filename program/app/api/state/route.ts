import {getState,changeState} from '../../../lib/nursery-api';
import {store,ownerEmail} from '../../../lib/nursery-db';

export const dynamic='force-dynamic';
export function GET(request:Request){return getState(request,store,ownerEmail());}
export function POST(request:Request){return changeState(request,store,ownerEmail());}
