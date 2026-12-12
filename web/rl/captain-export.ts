/** Round a checkpoint, or average several snapshots before rounding. Test the result on fresh seeds. */
import { readWeights, vector } from './captain-weights.ts';

const models = process.argv.slice(2).map(path => readWeights(path));
if (!models.length) throw Error('Pass one or more coefficient files');
const model = vector(key => +(models.reduce((sum,m) => sum+m[key],0)/models.length).toFixed(4));
console.log(JSON.stringify(model,null,2));
