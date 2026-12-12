#!/usr/bin/env python3
"""Reviewed marker centers from the 2026 board, in 1829 × 1225 board pixels.

Palace centers were matched against the previous artwork, then checked visually.
The new storm spirals and departure box were located on the new artwork.
"""
import json
from pathlib import Path
root=Path(__file__).resolve().parents[1]
palaces=[(1453,125),(1698,125),(1204,208),(367,218),(1622,379),(1040,467),
 (1283,467),(1622,541),(1204,552),(869,632),(1124,632),(1603,632),
 (1548,730),(1536,970),(115,996),(1451,1048),(869,1080),(1035,1190),(1205,1140)]
oracle_indices=[0,4,6,7,9,11,13,14,15,17]
def points(pairs):return [{'x':x,'y':y} for x,y in pairs]
out={'width':1829,'height':1225,'layers':{'palace':points(palaces),
 'oracle':points([palaces[i] for i in oracle_indices]),
 'storm':points([(1204,302),(452,470),(1372,636),(284,723),(1120,889)]),
 'start':points([(33.85,302.31)])},'entryNode':'0,3'}
(root/'src/board-sites.json').write_text(json.dumps(out,indent=2)+'\n')
