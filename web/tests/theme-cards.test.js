import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridNodes, normalizedNode, reachableNodes } from '../src/voyage.ts';
import { recordVoyageRoute, recordVoyageSea, finishVoyageThemes, playThemeCard, selectSeaRepair, finishSeaRepair } from '../src/theme-cards.ts';

function room(hand=[]) {
  return {game:{players:{blue:{themeHand:[...hand],voyageSeas:[],voyageThemePending:true}}},decks:{theme:{draw:Array.from({length:20},(_,i)=>`card-${i}`),discard:[]}}};
}
test('a voyage counts unique seas crossed along the chosen route', () => {
  const r=room(), origin=gridNodes.find(node=>node.id==='8,1');
  const destination=reachableNodes(normalizedNode(origin),'winter-1').find(node=>node.id==='11,4');
  assert.deepEqual(destination.route,['8,1','9,2','10,3','11,4']);
  recordVoyageRoute(r,destination.route); recordVoyageRoute(r,destination.route);
  assert.deepEqual(r.game.players.blue.voyageTrail,[destination.route,destination.route]);
  assert.deepEqual(new Set(r.game.players.blue.voyageSeas),new Set(['lykion-pelagos','issikon-pelagos']));
  assert.ok(finishVoyageThemes(r)); assert.equal(r.game.players.blue.lastThemeDraw.requested,2);
  assert.equal(r.game.players.blue.themeHand.length,2); assert.equal(finishVoyageThemes(r),false);
});
test('voyage draws can exceed seven and require discarding before continuing', async () => {
  const {discardExcessTheme, needsThemeDiscard}=await import('../src/theme-cards.ts');
  const r=room(); assert.ok(finishVoyageThemes(r)); assert.equal(r.game.players.blue.themeHand.length,0);
  const q=room(['a','b','c','d','e','f','g']); q.game.activePlayer='blue'; q.game.phase='hospitality';
  recordVoyageSea(q,'lykion-pelagos'); recordVoyageSea(q,'issikon-pelagos');
  assert.ok(finishVoyageThemes(q)); assert.equal(q.game.players.blue.themeHand.length,9);
  assert.deepEqual(q.game.players.blue.lastThemeDraw,{regions:['lykion-pelagos','issikon-pelagos'],requested:2,drawn:2});
  assert.ok(needsThemeDiscard(q.game)); assert.equal(discardExcessTheme(q,-1),false);
  assert.ok(discardExcessTheme(q,0)); assert.deepEqual(q.decks.theme.discard,['a']);
  assert.ok(needsThemeDiscard(q.game)); assert.ok(discardExcessTheme(q,0));
  assert.equal(q.game.players.blue.themeHand.length,7); assert.equal(needsThemeDiscard(q.game),false); assert.equal(discardExcessTheme(q,0),false);
});
test('finishing at sea grants an extra card in addition to Odysseus’s bonus', () => {
  const r=room(['held-1','held-2','held-3','held-4','held-5','held-6']);
  r.game.players.red=r.game.players.blue; delete r.game.players.blue;
  r.game.activePlayer='red'; r.game.phase='end'; recordVoyageSea(r,'sea');
  assert.ok(finishVoyageThemes(r,'red',true));
  assert.equal(r.game.players.red.lastThemeDraw.requested,3);
  assert.equal(r.game.players.red.themeHand.length,9);
});
test('theme draw stops at deck exhaustion and reuses discarded cards', () => {
  const r=room(); r.decks.theme={draw:[],discard:['one','two']};
  recordVoyageSea(r,'one'); recordVoyageSea(r,'two'); recordVoyageSea(r,'three');
  assert.ok(finishVoyageThemes(r)); assert.equal(r.game.players.blue.themeHand.length,2); assert.equal(r.game.players.blue.lastThemeDraw.requested,3);
  assert.deepEqual(new Set(r.game.players.blue.themeHand),new Set(['one','two']));
});

test('unimplemented cards cannot be played or discarded', () => {
  const card='/cards/theme/001-begging-off.webp', r=room([card]);
  assert.equal(playThemeCard(r,'blue',card),false);
  assert.deepEqual(r.game.players.blue.themeHand,[card]);
  assert.deepEqual(r.decks.theme.discard,[]);
});

test('Rumors examines two distinct palace Helens and returns to the oracle', async () => {
  const {lookAtHelen, finishHelenLook} = await import('../src/turn-game.ts');
  const card='/cards/theme/048-rumors.webp', r=room([card]);
  Object.assign(r.game,{phase:'hospitality',encounterStep:'oracle',helens:[{id:'a',identity:'helen',palaceId:'paphos'},{id:'b',identity:'princess',palaceId:'tyre'}]});
  assert.ok(playThemeCard(r,'blue',card));
  assert.equal(finishHelenLook(r),false);
  assert.equal(lookAtHelen(r,'a').identity,'helen');
  assert.equal(lookAtHelen(r,'b').identity,'princess');
  assert.equal(r.game.helenLook.remaining,1);
  assert.equal(lookAtHelen(r,'a'),null);
  assert.ok(finishHelenLook(r));
  assert.equal(r.game.helenLook,null);
  assert.equal(r.game.encounterStep,'oracle');
  assert.deepEqual(r.decks.theme.discard,[card]);
  const empty=room([card]); empty.game.helens=[];
  assert.equal(playThemeCard(empty,'blue',card),false);
  assert.deepEqual(empty.game.players.blue.themeHand,[card]);
});

test('A Caution to All grants a bonus and each other player may privately look or skip before the roll', async () => {
  const {rollDiplomacy, lookAtHelen, finishHelenLook, choosePalaceAction} = await import('../src/turn-game.ts');
  const card='/cards/theme/002-a-caution-to-all.webp', r=room([card]);
  Object.assign(r.game,{activePlayer:'blue',playerOrder:['blue','red','green'],phase:'hospitality',encounterStep:'hosting',palaceChoice:'diplomacy',palaceId:'nerabos',diplomacy:{roll:null},helens:[{id:'h',identity:'princess-1',palaceId:'tyre'}]});
  r.game.players.blue.cargo=[]; r.game.players.red={themeHand:[]}; r.game.players.green={themeHand:[]};
  assert.ok(playThemeCard(r,'blue',card));
  assert.equal(r.game.helenLook.player,'red');
  assert.equal(rollDiplomacy(r,[],()=>1),false);
  assert.equal(choosePalaceAction(r,null),false);
  assert.equal(lookAtHelen(r,'h','green').identity,'princess-1');
  assert.equal(lookAtHelen(r,'h','red').identity,'princess-1');
  assert.ok(finishHelenLook(r,'green'));
  assert.equal(rollDiplomacy(r,[],()=>1),false);
  assert.equal(finishHelenLook(r,'green'),false);
  assert.ok(finishHelenLook(r,'red'));
  assert.equal(r.game.helenLook,null);
  assert.ok(rollDiplomacy(r,[],()=>1));
  assert.deepEqual(r.game.diplomacy.roll.modifiers,[{label:'A Caution to All',value:1},{label:'Talthybius',value:1}]);
  assert.equal(playThemeCard(r,'blue',card),false);
});

test('Helen transfers and compared swaps keep identities private', async () => {
  const {startHelen, swapHelens, publicRoom, revealHelens} = await import('../src/turn-game.ts');
  const r=room(); Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',palaceId:'nerabos',helens:[{id:'palace',identity:'princess-2',palaceId:'nerabos'},{id:'ship',identity:'illusion',owner:'blue'}]});
  r.game.players.blue.cargo=[];
  assert.ok(startHelen(r)); assert.equal(publicRoom(r).game.helens.find(t=>t.id==='ship').identity,undefined);
  assert.ok(swapHelens(r));
  assert.deepEqual(publicRoom(r).game.helens.find(t=>t.id==='palace'),{id:'palace',palaceId:null,owner:'blue',faceUp:false});
  assert.equal(publicRoom(r).game.helenResult,'The Helens were swapped.');
  assert.deepEqual(revealHelens(r,'nerabos','ship'),{tokenId:'palace',identity:'princess-2'});
  assert.deepEqual(revealHelens(r,'nerabos','palace'),{tokenId:'ship',identity:'illusion'});
  assert.equal(publicRoom(r).game.helens.find(t=>t.id==='ship').identity,undefined);
  const q=room(); Object.assign(q.game,{activePlayer:'blue',phase:'hospitality',palaceId:'nerabos',helens:[{id:'here',identity:'illusion',palaceId:'nerabos'},{id:'other',identity:'princess-3',palaceId:'paphos'}]}); q.game.players.blue.cargo=[];
  assert.ok(startHelen(q)); assert.equal(q.game.helens[1].faceUp,false); assert.equal(publicRoom(q).game.helens[1].identity,undefined);
});

test('Master Shipwork repairs damage and remains in play at a palace', async () => {
  const {palaces}=await import('../src/palaces.ts'); const {boardSize}=await import('../src/board-sites.ts');
  const card='/cards/theme/045-master-shipwork.webp', r=room([card]);
  Object.assign(r.game,{activePlayer:'blue',phase:'end',roundPhase:'end',palaceId:'tyre'});
  const palace=palaces.find(p=>p.id==='tyre'); r.pieces={}; r.pieces.blue={x:palace.x/boardSize.width,y:palace.y/boardSize.height};
  r.game.players.blue.cargo=[{id:'damage',kind:'damage'},{id:'gift',kind:'gift'}];
  assert.ok(playThemeCard(r,'blue',card));
  assert.deepEqual(r.game.players.blue.cargo.map(g=>g.id),['gift']);
  assert.equal(r.game.players.blue.masterShipwork,card);
  assert.deepEqual(r.game.players.blue.themeHand,[]);
  assert.deepEqual(r.decks.theme.discard,[]);
});

test('Master Shipwork can be played by Paris during setup', () => {
  const card='/cards/theme/043-master-shipwork.webp', r=room([card]);
  r.game.players.yellow=r.game.players.blue; r.game.players.yellow.cargo=[];
  Object.assign(r.game,{activePlayer:'yellow',phase:'paris'});
  assert.equal(playThemeCard(r,'blue',card),false);
  assert.ok(playThemeCard(r,'yellow',card));
  assert.equal(r.game.players.yellow.masterShipwork,card);
  assert.deepEqual(r.game.players.yellow.themeHand,[]);
  assert.equal(playThemeCard(r,'yellow',card),false);
});

test('Kothar draws three at a qualifying Oracle and enforces the hand limit', async () => {
  const {needsThemeDiscard,discardExcessTheme}=await import('../src/theme-cards.ts');
  const card='/cards/theme/033-kothar.webp', r=room([card,'held-1','held-2','held-3','held-4','held-5']);
  Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'oracle',palaceId:'tyre'});
  r.decks.theme={draw:['draw-1'],discard:['old-1','old-2']};
  assert.ok(playThemeCard(r,'blue',card));
  assert.equal(r.game.players.blue.themeHand.length,8); assert.equal(r.game.phase,'hospitality');
  assert.equal(r.game.encounterStep,'oracle'); assert.ok(needsThemeDiscard(r.game));
  assert.ok(r.decks.theme.discard.includes(card)); assert.ok(!r.game.players.blue.themeHand.includes(card));
  assert.ok(discardExcessTheme(r,0)); assert.equal(r.game.players.blue.themeHand.length,7); assert.equal(needsThemeDiscard(r.game),false);
});

test('Kothar rejects other regions, wrong timing, other players, and an empty deck', () => {
  const card='/cards/theme/033-kothar.webp';
  for(const [palaceId,phase,step] of [['ugarit','hospitality','oracle'],['tyre','hospitality','hosting'],['tyre','voyage','oracle']]) {
    const r=room([card]); Object.assign(r.game,{activePlayer:'blue',phase,encounterStep:step,palaceId});
    assert.equal(playThemeCard(r,'blue',card),false); assert.deepEqual(r.game.players.blue.themeHand,[card]);
  }
  const r=room([card]); Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'oracle',palaceId:'tyre'});
  r.decks.theme={draw:[],discard:[]}; assert.equal(playThemeCard(r,'blue',card),false);
  r.decks.theme.draw=['one']; assert.ok(playThemeCard(r,'blue',card));
  assert.deepEqual(r.game.players.blue.themeHand,['one']); assert.deepEqual(r.decks.theme.discard,[card]);
});

test('Kinyras draws three in its regions and requires discarding excess cards', async () => {
  const {needsThemeDiscard,discardExcessTheme}=await import('../src/theme-cards.ts');
  const card='/cards/theme/034-kinyras.webp', r=room([card,'held-1','held-2','held-3','held-4','held-5']);
  Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'oracle',palaceId:'ura'});
  r.decks.theme={draw:['draw-1'],discard:['old-1','old-2']};
  assert.ok(playThemeCard(r,'blue',card)); assert.equal(r.game.players.blue.themeHand.length,8);
  assert.equal(r.game.encounterStep,'oracle'); assert.ok(needsThemeDiscard(r.game));
  assert.ok(r.decks.theme.discard.includes(card)); assert.ok(!r.game.players.blue.themeHand.includes(card));
  assert.ok(discardExcessTheme(r,0)); assert.equal(r.game.players.blue.themeHand.length,7); assert.equal(needsThemeDiscard(r.game),false);
});

test('Kinyras rejects other regions, wrong timing and an empty deck', () => {
  const card='/cards/theme/034-kinyras.webp';
  for(const [palaceId,phase,step] of [['tyre','hospitality','oracle'],['ura','hospitality','hosting'],['ura','voyage','oracle']]) {
    const r=room([card]); Object.assign(r.game,{activePlayer:'blue',phase,encounterStep:step,palaceId});
    assert.equal(playThemeCard(r,'blue',card),false); assert.deepEqual(r.game.players.blue.themeHand,[card]);
  }
  const r=room([card]); Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'oracle',palaceId:'ura'});
  r.decks.theme={draw:[],discard:[]}; assert.equal(playThemeCard(r,'blue',card),false);
  r.decks.theme.draw=['one']; assert.ok(playThemeCard(r,'blue',card));
  assert.deepEqual(r.game.players.blue.themeHand,['one']); assert.deepEqual(r.decks.theme.discard,[card]);
});

test('News from Teukros spends one Sea Peoples from ship or a neighboring ally and examines three Helens', async () => {
  const {playNewsFromTeukros}=await import('../src/theme-cards.ts');
  const {lookAtHelen,finishHelenLook}=await import('../src/turn-game.ts');
  const {boardSize}=await import('../src/board-sites.ts');
  const palaces=(await import('../src/palaces.json',{with:{type:'json'}})).default;
  const gifts=(await import('../gifts.json',{with:{type:'json'}})).default;
  const soldier=gifts.find(g=>g.names.back==='Sea People'), card='/cards/theme/050-news-from-teukros.webp';
  for (const source of ['ship','ally']) {
    const r=room([card]), site=palaces.find(p=>p.id==='enkomi'), origin=palaces.find(p=>p.id==='ugarit');
    Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'oracle',alliances:{enkomi:['blue']},helens:['a','b','c','d'].map(id=>({id,identity:'helen',palaceId:'tyre'}))});
    r.pieces={blue:{x:origin.x/boardSize.width,y:origin.y/boardSize.height}};
    const one={...soldier,id:'one',faceUp:false}, two={...soldier,id:'two',faceUp:false};
    const stack={...one,id:'root',components:[one,two]};
    r.game.players.blue.cargo=source==='ship' ? [{...stack,slot:'gift-2'}] : [];
    r.boardGifts=source==='ally' ? {root:{...stack,x:site.x/boardSize.width,y:site.y/boardSize.height}} : {};
    r.decks.gifts={draw:[],discard:[]};
    assert.equal(playNewsFromTeukros(r,'blue',card,source,'root','missing'),false);
    assert.equal(r.game.helenLook,undefined); assert.deepEqual(r.decks.gifts.discard,[]);
    assert.ok(playNewsFromTeukros(r,'blue',card,source,'root','one'));
    assert.equal(r.decks.gifts.discard.length,1); assert.deepEqual(r.decks.theme.discard,[card]);
    const remaining=source==='ship' ? r.game.players.blue.cargo[0] : r.boardGifts.root;
    assert.equal(remaining.id,'two'); assert.equal(remaining.components,undefined);
    assert.equal(r.game.helenLook.remaining,3);
    for (const id of ['a','b','c']) assert.equal(lookAtHelen(r,id).tokenId,id);
    assert.equal(r.game.helenLook.remaining,1); assert.equal(lookAtHelen(r,'d'),null);
    assert.ok(finishHelenLook(r)); assert.equal(r.game.encounterStep,'oracle');
  }
});

test('News from Teukros rejects invalid owners, timing and unavailable Helens without payment', async () => {
  const {playNewsFromTeukros}=await import('../src/theme-cards.ts');
  const gifts=(await import('../gifts.json',{with:{type:'json'}})).default;
  const card='/cards/theme/050-news-from-teukros.webp', r=room([card]);
  const soldier={...gifts.find(g=>g.names.back==='Sea People'),id:'s',faceUp:false,slot:'gift-2'};
  Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'oracle',helens:[]}); r.game.players.blue.cargo=[soldier]; r.decks.gifts={draw:[],discard:[]};
  assert.equal(playNewsFromTeukros(r,'blue',card,'ship','s','s'),false);
  r.game.helens=[{id:'h',identity:'helen',palaceId:'tyre'}]; r.game.encounterStep='helen';
  assert.equal(playNewsFromTeukros(r,'blue',card,'ship','s','s'),false);
  r.game.encounterStep='oracle'; soldier.faceUp=true;
  assert.equal(playNewsFromTeukros(r,'blue',card,'ship','s','s'),false);
  assert.deepEqual(r.game.players.blue.themeHand,[card]); assert.deepEqual(r.decks.gifts.discard,[]);
});

test('News from Teukros rejects distant, opposing, and sacked allies', async () => {
  const {playNewsFromTeukros}=await import('../src/theme-cards.ts');
  const {teukrosPayments}=await import('../src/news-from-teukros.ts');
  const {boardSize}=await import('../src/board-sites.ts');
  const palaces=(await import('../src/palaces.json',{with:{type:'json'}})).default;
  const gifts=(await import('../gifts.json',{with:{type:'json'}})).default;
  const card='/cards/theme/050-news-from-teukros.webp', r=room([card]);
  const origin=palaces.find(p=>p.id==='ugarit'), near=palaces.find(p=>p.id==='enkomi'), far=palaces.find(p=>p.id==='libya');
  const soldier=gifts.find(g=>g.names.back==='Sea People'), pos=p=>({x:p.x/boardSize.width,y:p.y/boardSize.height});
  Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'oracle',alliances:{enkomi:['red'],libya:['blue']},helens:[{id:'h',identity:'helen',palaceId:'tyre'}]});
  r.pieces={blue:pos(origin)}; r.game.players.blue.cargo=[]; r.decks.gifts={draw:[],discard:[]};
  r.boardGifts={near:{...soldier,...pos(near),faceUp:false},far:{...soldier,...pos(far),faceUp:false}};
  for (const id of ['near','far']) assert.equal(playNewsFromTeukros(r,'blue',card,'ally',id,id),false);
  assert.deepEqual(teukrosPayments(r,'blue'),[]);
  r.game.alliances.enkomi=['blue']; r.game.sackedPalaces={enkomi:['red']};
  assert.equal(playNewsFromTeukros(r,'blue',card,'ally','near','near'),false);
  delete r.game.sackedPalaces.enkomi;
  assert.ok(playNewsFromTeukros(r,'blue',card,'ally','near','near'));
  assert.ok(r.boardGifts.far); assert.equal(r.boardGifts.near,undefined);
});

test('Sea Peoples Raid loads selected neighboring tokens into open ship slots before the sack roll', async () => {
  const {playSeaPeoplesRaid}=await import('../src/theme-cards.ts');
  const {rollSack}=await import('../src/turn-game.ts');
  const {boardSize}=await import('../src/board-sites.ts');
  const palaces=(await import('../src/palaces.json',{with:{type:'json'}})).default;
  const gifts=(await import('../gifts.json',{with:{type:'json'}})).default;
  const card='/cards/theme/015-sea-peoples-raid.webp', r=room([card]);
  const origin=palaces.find(p=>p.id==='ugarit'), ally=palaces.find(p=>p.id==='enkomi');
  const soldier=gifts.find(g=>g.names.back==='Sea People');
  const one={...soldier,id:'one',faceUp:false},two={...soldier,id:'two',faceUp:false};
  Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'hosting',palaceChoice:'sack',palaceId:'ugarit',sack:{roll:null},alliances:{enkomi:['blue']},helens:[]});
  r.pieces={blue:{x:origin.x/boardSize.width,y:origin.y/boardSize.height}};
  r.boardGifts={stack:{...one,id:'stack',components:[one,two],x:ally.x/boardSize.width,y:ally.y/boardSize.height,palaceArea:'stored'}};
  r.game.players.blue.cargo=[];
  const selected=[{rootId:'stack',partId:'one'},{rootId:'stack',partId:'two'}];
  assert.equal(playSeaPeoplesRaid(r,'blue',card,[selected[0],selected[0]]),false);
  assert.equal(r.game.players.blue.cargo.length,0); assert.equal(r.boardGifts.stack.components.length,2);
  assert.ok(playSeaPeoplesRaid(r,'blue',card,selected));
  assert.equal(r.boardGifts.stack,undefined); assert.deepEqual(r.decks.theme.discard,[card]);
  assert.equal(new Set(r.game.players.blue.cargo.map(g=>g.slot)).size,2);
  assert.deepEqual(r.game.players.blue.cargo.map(g=>g.id),['one','two']);
  assert.ok(rollSack(r,()=>1)); assert.equal(r.game.sack.roll.total,2);
  assert.equal(playSeaPeoplesRaid(r,'blue',card,selected),false);
});

test('Sea Peoples Raid rejects invalid timing, distant allies and filled cargo without changes', async () => {
  const {playSeaPeoplesRaid}=await import('../src/theme-cards.ts');
  const {boardSize}=await import('../src/board-sites.ts');
  const palaces=(await import('../src/palaces.json',{with:{type:'json'}})).default;
  const gifts=(await import('../gifts.json',{with:{type:'json'}})).default;
  const card='/cards/theme/015-sea-peoples-raid.webp', r=room([card]);
  const origin=palaces.find(p=>p.id==='ugarit'), ally=palaces.find(p=>p.id==='enkomi'), far=palaces.find(p=>p.id==='libya');
  const soldier=gifts.find(g=>g.names.back==='Sea People'), pos=p=>({x:p.x/boardSize.width,y:p.y/boardSize.height});
  Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'hosting',palaceChoice:'sack',palaceId:'ugarit',sack:{roll:null},alliances:{enkomi:['blue'],libya:['blue']},helens:[]});
  r.pieces={blue:pos(origin)}; r.game.players.blue.cargo=[];
  r.boardGifts={near:{...soldier,...pos(ally),faceUp:false},far:{...soldier,...pos(far),faceUp:false}};
  assert.equal(playSeaPeoplesRaid(r,'blue',card,[{rootId:'far',partId:'far'}]),false);
  const selection=[{rootId:'near',partId:'near'}];
  r.game.sack.roll={dice:[1,2]}; assert.equal(playSeaPeoplesRaid(r,'blue',card,selection),false); r.game.sack.roll=null;
  r.game.players.blue.cargo=['gift-3','gift-4','gift-5','gift-6','gift-7'].map((slot,i)=>({id:`filled-${i}`,slot}));
  assert.equal(playSeaPeoplesRaid(r,'blue',card,selection),false);
  assert.ok(r.boardGifts.near); assert.deepEqual(r.game.players.blue.themeHand,[card]); assert.deepEqual(r.decks.theme.discard,[]);
});

test('Bird Omen exchanges selected cards, supports zero, and enforces the hand limit', async () => {
  const {playBirdOmen, needsThemeDiscard, discardExcessTheme}=await import('../src/theme-cards.ts');
  const card='/cards/theme/047-bird-omen.webp';
  const setup=()=>{const r=room([card,'a','b','c','d','e','f','g']); Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'oracle'}); r.decks.theme={draw:['new-1','new-2','new-3'],discard:[]}; return r;};
  const r=setup();
  assert.equal(playThemeCard(r,'blue',card),false);
  for (const bad of [undefined,['missing'],[card],['a','a']]) assert.equal(playBirdOmen(r,'blue',card,bad),false);
  assert.equal(r.game.players.blue.themeHand.length,8); assert.deepEqual(r.decks.theme.discard,[]);
  assert.ok(playBirdOmen(r,'blue',card,['a','b']));
  assert.deepEqual(r.game.players.blue.themeHand,['c','d','e','f','g','new-3','new-2','new-1']);
  assert.deepEqual(r.decks.theme.discard,['a','b',card]); assert.ok(needsThemeDiscard(r.game));
  assert.ok(discardExcessTheme(r,0)); assert.equal(needsThemeDiscard(r.game),false);
  const zero=setup(); zero.game.players.blue.themeHand=[card]; assert.ok(playBirdOmen(zero,'blue',card,[]));
  assert.deepEqual(zero.game.players.blue.themeHand,['new-3']); assert.deepEqual(zero.decks.theme.discard,[card]);
  const recycle=setup(); recycle.game.players.blue.themeHand=[card,'a']; recycle.decks.theme={draw:[],discard:[]};
  assert.ok(playBirdOmen(recycle,'blue',card,['a'])); assert.deepEqual(recycle.game.players.blue.themeHand,['a']); assert.deepEqual(recycle.decks.theme.discard,[card]);
  const wrong=setup(); wrong.game.encounterStep='hosting'; assert.equal(playBirdOmen(wrong,'blue',card,[]),false);
  wrong.game.encounterStep='oracle'; wrong.game.activePlayer='red'; assert.equal(playBirdOmen(wrong,'blue',card,[]),false);
});

test('dice cards recalculate hospitality rolls and validate selections', async () => {
  const {playDiceTheme}=await import('../src/theme-cards.ts');
  const zeus='/cards/theme/031-will-of-zeus.webp', hermes='/cards/theme/037-hermes.webp', kothar='/cards/theme/033-kothar.webp', r=room([zeus,hermes,kothar]); r.log=[];
  Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'hosting',palaceChoice:'hospitality',encounter:{drawPending:true,contestRoll:[3,4],rank:2}});
  assert.equal(playDiceTheme(r,'blue',zeus,'blue',0,1),false);
  assert.equal(playDiceTheme(r,'blue',zeus,'blue',0,2),true);
  assert.deepEqual(r.game.encounter.contestRoll,[5,4]); assert.equal(r.game.encounter.requested,11);
  assert.ok(playDiceTheme(r,'blue',hermes,'blue',0,0,()=>6));
  assert.deepEqual(r.game.encounter.contestRoll,[6,6]);
  assert.ok(playDiceTheme(r,'blue',kothar,'blue',1,0,()=>3));
  assert.deepEqual(r.game.encounter.contestRoll,[6,3]);
  assert.deepEqual(r.decks.theme.discard,[zeus,hermes,kothar]);
});


test('dice card modifiers wrap around the six die faces', async () => {
  const {playDiceTheme}=await import('../src/theme-cards.ts');
  const patroness='/cards/theme/036-divine-patroness.webp', zeus='/cards/theme/031-will-of-zeus.webp', r=room([patroness,zeus]); r.log=[];
  Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'hosting',palaceChoice:'hospitality',encounter:{drawPending:true,contestRoll:[1,6],rank:2}});
  assert.ok(playDiceTheme(r,'blue',patroness,'blue',0,-1));
  assert.deepEqual(r.game.encounter.contestRoll,[6,6]);
  assert.equal(r.game.encounter.requested,14);
  assert.ok(playDiceTheme(r,'blue',zeus,'blue',1,2));
  assert.deepEqual(r.game.encounter.contestRoll,[6,2]);
  assert.equal(r.game.encounter.requested,10);
});

test('Shifting Wind can be played between voyages, lasts for all players, and a second play rotates the cards back', () => {
  const card='/cards/theme/020-shifting-wind.webp', r=room([card]);
  Object.assign(r.game,{activePlayer:'blue',phase:'upkeep'});
  assert.equal(playThemeCard(r,'blue',card),false);
  r.game.phase='voyage'; r.game.voyageStage='resolve';
  assert.equal(playThemeCard(r,'blue',card),false);
  r.game.voyageStage='inter-voyage';
  assert.equal(playThemeCard(r,'red',card),false);
  assert.ok(playThemeCard(r,'blue',card));
  assert.equal(r.game.shiftingWind,true);
  assert.deepEqual(r.decks.theme.discard,[card]);
  r.game.players.blue.themeHand.push(card);
  assert.ok(playThemeCard(r,'blue',card));
  assert.equal(r.game.shiftingWind,false);
  assert.deepEqual(r.decks.theme.discard,[card,card]);
});

test('Trickery discards itself and swaps both hands with another player at the oracle', async () => {
  const {playTrickery}=await import('../src/theme-cards.ts');
  const card='/cards/theme/044-trickery.webp', r=room([card,'theme-a']);
  Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'oracle'});
  r.game.players.blue.voyageHand=['voyage-a'];
  r.game.players.red={themeHand:['theme-b'],voyageHand:['voyage-b','voyage-c']};
  assert.equal(playThemeCard(r,'blue',card),false);
  assert.equal(playTrickery(r,'blue',card,'blue'),false);
  assert.equal(playTrickery(r,'blue',card,'missing'),false);
  r.game.encounterStep='helen'; assert.equal(playTrickery(r,'blue',card,'red'),false);
  r.game.encounterStep='oracle'; assert.equal(playTrickery(r,'red',card,'blue'),false);
  assert.equal(playTrickery(r,'blue',card,'red'),true);
  assert.deepEqual(r.game.players.blue.themeHand,['theme-b']);
  assert.deepEqual(r.game.players.red.themeHand,['theme-a']);
  assert.deepEqual(r.game.players.blue.voyageHand,['voyage-b','voyage-c']);
  assert.deepEqual(r.game.players.red.voyageHand,['voyage-a']);
  assert.deepEqual(r.decks.theme.discard,[card]);
});


test('Desertion returns rolled Sea Peoples from the chosen side before the sack', async () => {
  const {playDesertion}=await import('../src/theme-cards.ts');
  const {rollSack}=await import('../src/turn-game.ts');
  const {boardSize}=await import('../src/board-sites.ts');
  const palaces=(await import('../src/palaces.json',{with:{type:'json'}})).default;
  const gifts=(await import('../gifts.json',{with:{type:'json'}})).default;
  const soldier=gifts.find(g=>g.names.back==='Sea People'), palace=palaces.find(p=>p.id==='ugarit');
  for (const target of ['attacker','defender']) {
    const card='/cards/theme/017-desertion.webp', r=room([card]);
    Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'hosting',palaceChoice:'sack',palaceId:'ugarit',sack:{roll:null}});
    const parts=['one','two','three'].map(id=>({...soldier,id,faceUp:false}));
    r.game.players.blue.cargo=[{...parts[0],slot:'a',components:parts}];
    r.boardGifts={stack:{...parts[0],components:parts,x:palace.x/boardSize.width,y:palace.y/boardSize.height}};
    r.decks.gifts={discard:[]};
    assert.equal(playDesertion(r,'blue',card,'invalid',()=>1),false);
    assert.ok(playDesertion(r,'blue',card,target,()=>1));
    assert.deepEqual(r.game.sack.desertion,{target,dice:[1,1],removed:2});
    assert.equal(r.decks.gifts.discard.length,2);
    assert.ok(rollSack(r,()=>1));
    assert.equal(r.game.sack.roll.total,target==='attacker' ? 1-3 : 3-1);
    assert.equal(r.game.sack.defenders,target==='defender' ? 1 : 3);
    assert.equal(playDesertion(r,'blue',card,target,()=>1),false);
  }
});

test('Switching Sides turns rolled defenders into attackers for the sack roll only', async () => {
  const {playThemeCard}=await import('../src/theme-cards.ts');
  const {rollSack}=await import('../src/turn-game.ts');
  const {boardSize}=await import('../src/board-sites.ts');
  const palaces=(await import('../src/palaces.json',{with:{type:'json'}})).default;
  const gifts=(await import('../gifts.json',{with:{type:'json'}})).default;
  const soldier=gifts.find(g=>g.names.back==='Sea People'), palace=palaces.find(p=>p.id==='ugarit');
  const card='/cards/theme/051-switching-sides.webp', r=room([card]);
  Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'hosting',palaceChoice:'sack',palaceId:'ugarit',sack:{roll:null}});
  const parts=['one','two','three'].map(id=>({...soldier,id,faceUp:false}));
  r.boardGifts={stack:{...parts[0],components:parts,x:palace.x/boardSize.width,y:palace.y/boardSize.height}};
  r.game.players.blue.cargo=[];
  assert.equal(playThemeCard(r,'red',card),false);
  assert.ok(playThemeCard(r,'blue',card));
  const {dice,switched}=r.game.sack.switchingSides;
  assert.equal(switched,Math.min(dice[0]+dice[1],3)); assert.deepEqual(r.decks.theme.discard,[card]);
  assert.ok(rollSack(r,()=>1));
  assert.deepEqual(r.game.sack.roll.modifiers.filter(m=>/Switching|Defending/.test(m.label)),[{label:'Switching Sides',value:switched},...(3-switched ? [{label:'Defending Sea Peoples',value:-(3-switched)}] : [])]);
  assert.equal(r.game.sack.roll.total,switched-(3-switched));
  assert.equal(r.boardGifts.stack.components.length,3);
});

test('Hermes rearranges only palace Helens in the printed regions at Oracle timing', async () => {
  const {rearrangeHermes, adminMoveHelen}=await import('../src/theme-cards.ts');
  for (const [card,from,to,outside] of [
    ['/cards/theme/037-hermes.webp','paphos','ugarit','tyre'],
    ['/cards/theme/038-hermes.webp','tyre','thebes','paphos']
  ]) {
    const r=room([card]); Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'oracle',helens:[{id:'a',identity:'helen',palaceId:from},{id:'b',identity:'princess',palaceId:outside},{id:'c',identity:'phantom',owner:'blue'}]});
    assert.equal(rearrangeHermes(r,'blue',card,[{id:'a',palaceId:outside}]),false);
    assert.equal(rearrangeHermes(r,'blue',card,[]),false);
    assert.equal(rearrangeHermes(r,'blue',card,[{id:'a',palaceId:to},{id:'b',palaceId:to}]),false);
    r.game.encounterStep='helen'; assert.equal(rearrangeHermes(r,'blue',card,[{id:'a',palaceId:to}]),false);
    r.game.encounterStep='oracle'; assert.ok(rearrangeHermes(r,'blue',card,[{id:'a',palaceId:to}]));
    assert.equal(r.game.helens[0].palaceId,to); assert.equal(r.game.helens[1].palaceId,outside);
    assert.deepEqual(r.decks.theme.discard,[card]); assert.equal(rearrangeHermes(r,'blue',card,[{id:'a',palaceId:to}]),false);
    assert.ok(adminMoveHelen(r,'a',outside)); assert.equal(adminMoveHelen(r,'c',outside),false);
  }
});

test('Hermes rejects two Helens at one palace and permits distinct destinations', async () => {
  const {rearrangeHermes}=await import('../src/theme-cards.ts');
  const {hermesDestinationAvailable}=await import('../src/theme-implementation.ts');
  const card='/cards/theme/037-hermes.webp', r=room([card]);
  Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'oracle',helens:[{id:'a',palaceId:'paphos'},{id:'b',palaceId:'ugarit'}]});
  const moves={a:'paphos',b:'ugarit'};
  assert.equal(hermesDestinationAvailable(moves,'a','ugarit'),false);
  assert.equal(hermesDestinationAvailable(moves,'a','paphos'),true);
  assert.equal(hermesDestinationAvailable(moves,'a','enkomi'),true);
  assert.equal(rearrangeHermes(r,'blue',card,[{id:'a',palaceId:'ugarit'},{id:'b',palaceId:'ugarit'}]),false);
  assert.deepEqual(r.game.helens.map(token=>token.palaceId),['paphos','ugarit']);
  assert.ok(r.game.players.blue.themeHand.includes(card));
  assert.ok(rearrangeHermes(r,'blue',card,[{id:'a',palaceId:'ugarit'},{id:'b',palaceId:'paphos'}]));
  assert.deepEqual(r.game.helens.map(token=>token.palaceId),['ugarit','paphos']);
});

test('Diplomatic Marriage adds two to a normal roll at any palace without requiring a princess', async () => {
  const {rollDiplomacy}=await import('../src/turn-game.ts');
  const card='/cards/theme/007-diplomatic-marriage.webp', r=room([card]);
  Object.assign(r.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'hosting',palaceChoice:'diplomacy',palaceId:'nerabos',diplomacy:{roll:null},helens:[]});
  r.game.players.blue.cargo=[];
  assert.equal(playThemeCard(r,'blue',card),true);
  assert.equal(rollDiplomacy(r,[],()=>1),true);
  assert.ok(r.game.diplomacy.roll.modifiers.some(m=>m.label==='Diplomatic Marriage' && m.value===2));
  const q=room([card]); Object.assign(q.game,{activePlayer:'blue',phase:'hospitality',encounterStep:'hosting',palaceChoice:'diplomacy',palaceId:'nerabos',diplomacy:{roll:null},helens:[],palacePreviouslyVisited:true});
  assert.equal(playThemeCard(q,'blue',card),true);
});

test('Repairs at Sea lets the player choose up to two loaded damage tokens', async () => {
  const {themeScheduleAvailable, themeScheduleOptions}=await import('../src/theme-implementation.ts');
  const {finishInterVoyage, finishVoyage}=await import('../src/turn-game.ts');
  const card='/cards/theme/052-repairs-at-sea.webp';
  for (const count of [1,2,3]) {
    const r=room([card]);
    Object.assign(r.game,{activePlayer:'blue',phase:'voyage',voyageStage:'inter-voyage',themeSchedule:'inter-voyage'});
    r.game.players.blue.cargo=[{id:'gift',kind:'gift'},...Array.from({length:count},(_,i)=>({id:`damage-${i}`,kind:'damage',slot:`gift-${i+3}`}))];
    assert.ok(themeScheduleAvailable(card,r.game,themeScheduleOptions));
    assert.equal(playThemeCard(r,'red',card),false);
    assert.ok(playThemeCard(r,'blue',card));
    assert.equal(r.game.players.blue.cargo.filter(g=>g.kind==='damage').length,count);
    assert.equal(finishSeaRepair(r,'blue'),false);
    assert.equal(finishInterVoyage(r),false);
    assert.equal(finishVoyage(r),false);
    assert.equal(selectSeaRepair(r,'red','damage-0'),false);
    assert.equal(selectSeaRepair(r,'blue','gift'),false);
    assert.equal(selectSeaRepair(r,'blue',`damage-${count-1}`),true);
    if (count>1) { assert.equal(finishSeaRepair(r,'blue'),false); assert.equal(selectSeaRepair(r,'blue','damage-0'),true); }
    assert.equal(r.game.players.blue.cargo.filter(g=>g.kind==='damage').length,Math.max(0,count-2));
    assert.equal(selectSeaRepair(r,'blue','damage-0'),false);
    assert.equal(finishSeaRepair(r,'blue'),true);
    assert.deepEqual(r.decks.theme.discard,[card]);
  }
  const r=room([card]); Object.assign(r.game,{activePlayer:'blue',phase:'voyage',voyageStage:'inter-voyage'});
  r.game.players.blue.cargo=[]; assert.equal(playThemeCard(r,'blue',card),false);
  r.game.players.blue.cargo=[{id:'unstowed',kind:'damage'}]; assert.equal(playThemeCard(r,'blue',card),false);
  r.game.players.blue.cargo=[{id:'damage',kind:'damage',slot:'gift-3'}]; r.game.voyageStage='resolve';
  assert.equal(playThemeCard(r,'blue',card),false);
  r.game.voyageStage='inter-voyage'; r.game.stormEncounter={stage:'roll'};
  assert.equal(playThemeCard(r,'blue',card),false);
  assert.deepEqual(r.game.players.blue.themeHand,[card]);
});
