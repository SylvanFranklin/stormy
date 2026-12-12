import weights from './captain-weights.json' with {type:'json'};

/** Sparse linear action policy. Only the coefficients and this dot product are needed on the client. */
export type Coefficients = typeof weights;
export type Features = Partial<Coefficients>;
export const captainWeights: Readonly<Coefficients> = weights;
// Only a client with the room server's coefficients should answer after an update.
export const modelVersion = (model: Coefficients) => JSON.stringify(model, Object.keys(model).sort()).split('')
  .reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
export const captainVersion = modelVersion(weights);

export function scoreMoves(rows: Features[], model = captainWeights): number[] {
  return rows.map(row => {
    let score = 0;
    for (const key in row) score += row[key as keyof Features]! * model[key as keyof Features];
    return score;
  });
}
