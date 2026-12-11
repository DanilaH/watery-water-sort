import data from './levels-extension.json' with {type:'json'};
import type {Level} from './session';
import type {Move} from './rules';

// Four nibbles per move: source, destination, units and colour. Decode on demand;
// the map/home screen needs board metadata and star thresholds but not 800 paths.
function unpack(path:string):Move[]{
 const out:Move[]=[];
 for(let i=0;i<path.length;i+=4){const v=parseInt(path.slice(i,i+4),16);out.push({from:v>>>12,to:v>>>8&15,amount:v>>>4&15,color:v&15});}
 return out;
}
export const extensions:Level[]=[];
const index=new Map<string,typeof data[number]>();
for(const row of data){
 const {path,extraPath,...base}=row;
 let witness:Move[]|undefined;
 extensions.push({...base,get witness(){return witness??=unpack(path);}} as Level);
 index.set(base.id+'@'+base.version,row);
}
export function extensionRoute(key:string,extra:boolean){const r=index.get(key);return r?unpack(extra?r.extraPath:r.path):undefined;}
export function extensionRating(key:string){
 const r=index.get(key);if(r){const three=r.path.length/4;return {three,two:three+Math.max(2,Math.ceil(three*.2))};}
}

export const extensionHard=(stage:number)=>data[stage-101]?.hard===true;
