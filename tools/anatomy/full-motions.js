import { upperMotions } from './motions/upper.js';
import { lowerMotions } from './motions/lower.js';
import { recoveryMotions } from './motions/recovery.js';
import { v3Motions } from './motions/v3.js';
import {additions} from './motions/arm-accessories.js';
export const fullMotions = {...upperMotions,...lowerMotions,...recoveryMotions,...v3Motions,...additions};

const count=[upperMotions,lowerMotions,recoveryMotions,v3Motions,additions].reduce((n,group)=>n+Object.keys(group).length,0);
if (Object.keys(fullMotions).length!==count) throw Error('Duplicate anatomy ID');
