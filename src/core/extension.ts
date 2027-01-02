import data from './levels-extension.json' with {type:'json'};
import mastery from './levels-mastery.json' with {type:'json'};
import short from './levels-short.json' with {type:'json'};
import type {Level} from './session';
import type {Move} from './rules';

// Four nibbles per move: source, destination, units and colour. Decode on demand;
// the map/home screen needs board metadata and star thresholds but not 800 paths.
function unpack(path:string):Move[]{
 const out:Move[]=[];
 for(let i=0;i<path.length;i+=4){const v=parseInt(path.slice(i,i+4),16);out.push({from:v>>>12,to:v>>>8&15,amount:v>>>4&15,color:v&15});}
 return out;
}
type Packed=Omit<Level,'witness'>&{path:string;extraPath:string;hard?:boolean};
const index=new Map<string,Packed>();
const latest=new Map<string,Level>();
const hardIds=new Set<string>();
export const archivedExtensions:Level[]=[];
// The second revision replaces a slot in the map, not the first revision in saves.
for(const row of [...data,...mastery,...short] as Packed[]){
 const {path,extraPath,hard,...base}=row;
 const previous=latest.get(base.id);
 if(previous)archivedExtensions.push(previous);
 let witness:Move[]|undefined;
 latest.set(base.id,{...base,get witness(){return witness??=unpack(path);}});
 if(hard)hardIds.add(base.id);else hardIds.delete(base.id);
 index.set(base.id+'@'+base.version,row);
}
export const extensions=[...latest.values()];
export function extensionRoute(key:string,extra:boolean){const r=index.get(key);return r?unpack(extra?r.extraPath:r.path):undefined;}
export function extensionRating(key:string){
 const r=index.get(key);if(r){const three=r.path.length/4;return {three,two:three+Math.max(2,Math.ceil(three*.2))};}
}

export const extensionHard=(id:string)=>hardIds.has(id);
