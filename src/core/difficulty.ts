import {extensionHard} from './extension';
import {levels} from './session';

// The marker belongs to a board, never to its slot in the map.
const challenges=new Set([
 'water-036','water-007','water-037','water-022','water-009','water-010','water-012',
 'water-045','water-050','water-055','water-060','water-065','water-070','water-075',
 'water-080','water-085','water-090','water-095','water-100',
 'water-164','water-174','water-221','water-244','water-249','water-252','water-277',
 'water-292','water-299','water-374','water-390','water-401'
]);
export function isHard(index:number,version=levels[index].version){
 const id=levels[index].id;
 return (id==='water-008'&&version<3)||challenges.has(id)||extensionHard(id);
}
