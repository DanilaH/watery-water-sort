import {campaign} from './campaign';
import {levels} from './session';

// The first three boards introduce ordinary pours, groups and undo.
// Further lessons follow the first appearance of the matching mechanic.
export const firstGoal=campaign.find(i=>levels[i].goal||levels[i].goals?.length);
export const firstMini=campaign.find(i=>levels[i].mini!==undefined);
export const firstIce=campaign.find(i=>levels[i].ice!==undefined);
export const firstHidden=campaign.find(i=>levels[i].hidden?.length);
export const lessonLevels=[...campaign.slice(0,3),firstGoal,firstMini,firstIce,firstHidden]
 .filter((i):i is number=>i!==undefined);
