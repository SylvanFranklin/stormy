import type { GridNode } from '../contracts.ts';
import grid from './board-grid.json' with { type: 'json' };
import land from './board-land.json' with { type: 'json' };
export { seaRegions, seaNodeData } from './sea-data.ts';

// Edge IDs are independent of endpoint order and match the existing movement grid.
export const edgeId = (a: string, b: string) => [a, b].sort().join('|');
export const seaNodes: GridNode[] = grid.nodes;
const nodesById = new Map(seaNodes.map(node => [node.id, node]));
export const seaEdges = grid.edges.map(([a, b]) => ({id: edgeId(a, b), a: nodesById.get(a), b: nodesById.get(b)}));
export const landRegions = land.regions;
export const boardViewBox = `0 0 ${grid.width} ${grid.height}`;
