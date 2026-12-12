import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import catalog from '../gifts.json' with {type:'json'};
import palaces from '../src/palaces.json' with {type:'json'};
import { boardSize } from '../src/board-sites.ts';
import { giftComponents, giftCount, giftFame, giftImage, giftStackInfo, canStackGifts, combineGifts, newGiftIds, isNewGift, hasStagingMerges } from '../src/gift-stacks.ts';
import { stackGifts, splitGift, autoMergeStaging } from '../src/gift-actions.ts';
import { paymentGift, paymentSelection, paymentReferences, selectedPaymentReferences, remainingPaymentCargo } from '../src/gift-payments.ts';
import { canPlaceCargo } from '../src/ship-slots.ts';
import { initializeTurnGame, flipCargo, flipUpkeepGift, moveUpkeepGift, moveCargo, giftPaymentValue, payGifts, clearCargo, transferCargo } from '../src/turn-game.ts';

function gift(id, key = 'vessel-red', face = 'front') {
  const source=catalog.find(g => g.stacking[face]?.key === key);
  assert.ok(source, `Missing ${key} ${face}`);
  return {...structuredClone(source), id, faceUp:face==='front', slot:null};
}
function room(cargo = []) {
  return {boardVersion:2,pieces:{},boardGifts:{},log:[],voyages:{},voyageInPlay:{},
    decks:{gifts:{draw:[],discard:[]},experts:{draw:[],discard:[]}},
    game:{turn:1,season:'winter',phase:'hospitality',activePlayer:'blue',players:{blue:{cargo,voyageHand:[],themeHand:[]}},helens:[],encounter:{portPending:true,drawnGiftIds:cargo.map(g=>g.id)}}};
}
function upkeep(r, rank = 2) {
  const palace=palaces.find(p=>p.rank===rank);
  r.game.phase='upkeep'; r.game.encounter=null;
  r.game.upkeep={index:0,palaces:[{palaceId:palace.id,giftIds:[]}]};
  r.game.alliances={[palace.id]:['blue']};
  r.pieces.blue={x:palace.x/boardSize.width,y:palace.y/boardSize.height};
  return palace;
}
function board(r, palace, token, area='circulating') {
  r.boardGifts[token.id]={...token,x:palace.x/boardSize.width,y:palace.y/boardSize.height,palaceArea:area};
}

test('the Baboon reverse retains its printed fame and medium weight', () => {
  const token = catalog.find(g => g.names.front === 'Cat' && g.names.back === 'Baboon');
  assert.ok(token);
  assert.equal(token.weights.back, 'medium');
  assert.equal(giftFame({...token, faceUp:false}), 8);
});

test('every stackable face has the correct highlighted image for every level', () => {
  for (const source of catalog) for (const face of ['front','back']) {
    const info=source.stacking[face];
    if (!info) continue;
    assert.ok(info.values.length>1);
    for (let count=1;count<=info.values.length+1;count++) {
      const token={...source,id:'root',faceUp:face==='front'};
      if (count>1) token.components=Array.from({length:count},(_,i)=>({...token,id:String(i)}));
      assert.equal(giftFame(token),info.values[Math.min(count,info.values.length)-1]);
      assert.equal(giftImage(token),info.images[Math.min(count,info.values.length)-1]);
      assert.ok(existsSync(new URL('../public'+giftImage(token),import.meta.url)));
    }
  }
});

test('stacking matches visible gift names across different physical fronts and backs', () => {
  const front=gift('front'), back=gift('back','vessel-red','back');
  assert.notEqual(front.front,back.front);
  assert.ok(canStackGifts(front,back));
  assert.equal(canStackGifts(front,gift('other','gold')),false);
  assert.equal(canStackGifts(front,front),false);
  const nonstack=catalog.find(g=>!g.stacking.front);
  assert.equal(canStackGifts({...nonstack,id:'a',faceUp:true},{...nonstack,id:'b',faceUp:true}),false);
  const combined=combineGifts(front,back);
  assert.equal(giftFame(combined),4);
  assert.equal(combined.fame.front,4);
  assert.deepEqual(giftComponents(combined).map(g=>[g.id,g.front,g.back,g.faceUp]),[front,back].map(g=>[g.id,g.front,g.back,g.faceUp]));
});

test('staged stacks merge recursively, split without flipping, and retain per-component flip permission', () => {
  const tokens=Array.from({length:4},(_,i)=>gift(String(i)));
  const r=room(tokens);
  r.game.encounter.drawnGiftIds=['0','2'];
  assert.ok(stackGifts(r,'0','1'));
  assert.ok(stackGifts(r,'2','3'));
  assert.ok(stackGifts(r,'1','3'));
  assert.equal(r.game.players.blue.cargo.length,1);
  assert.equal(giftCount(r.game.players.blue.cargo[0]),4);
  assert.equal(giftFame(r.game.players.blue.cargo[0]),10);
  assert.equal(flipCargo(r,'3'),false);
  assert.ok(splitGift(r,'3'));
  assert.equal(r.game.players.blue.cargo.length,4);
  for (const token of r.game.players.blue.cargo) {
    assert.equal(token.faceUp,true);
    assert.equal(flipCargo(r,token.id),['0','2'].includes(token.id));
  }
  assert.equal(new Set(r.game.players.blue.cargo.map(g=>g.id)).size,4);
});

test('a stack occupies one ship slot, merges into occupied slots, and only splits in staging', () => {
  const a={...gift('a'),slot:'gift-3'}, b={...gift('b'),slot:'gift-4'}, r=room([a,b]);
  r.game.phase='voyage'; r.game.encounter=null;
  assert.ok(moveCargo(r,'b','gift-3',false));
  assert.equal(r.game.players.blue.cargo.length,1);
  assert.equal(r.game.players.blue.cargo[0].slot,'gift-3');
  assert.equal(giftCount(r.game.players.blue.cargo[0]),2);
  assert.ok(canPlaceCargo(r.game.players.blue.cargo,gift('new'),'gift-4'));
  assert.equal(splitGift(r,'a'),false);
  assert.equal(moveCargo(r,'a',null,false),false);
  r.game.encounter={portPending:true}; r.game.phase='hospitality';
  assert.ok(moveCargo(r,'a',null));
  assert.ok(splitGift(r,'a'));
  assert.ok(r.game.players.blue.cargo.every(g=>!g.slot));
});

test('palace stacks count once, split excess into circulation, and newly drawn components still flip', () => {
  const r=room(), palace=upkeep(r);
  board(r,palace,gift('old'),'stored'); board(r,palace,gift('new'));
  board(r,palace,gift('blocker','gold'),'stored');
  r.game.upkeep.palaces[0].giftIds=['new'];
  assert.ok(stackGifts(r,'new','old'));
  assert.equal(Object.keys(r.boardGifts).length,2);
  assert.equal(r.boardGifts.old.palaceArea,'stored');
  assert.equal(flipUpkeepGift(r,'old'),false);
  assert.ok(splitGift(r,'old'));
  assert.equal(Object.values(r.boardGifts).filter(g=>g.palaceArea==='stored').length,2);
  assert.equal(r.boardGifts.new.palaceArea,'circulating');
  assert.equal(flipUpkeepGift(r,'old'),false);
  assert.ok(flipUpkeepGift(r,'new'));
});

test('allied upkeep trade stacks directly into a full ship slot and transports the entire stack', () => {
  const r=room([{...gift('aboard'),slot:'gift-3'}]), palace=upkeep(r);
  board(r,palace,gift('palace'));
  assert.ok(moveUpkeepGift(r,'palace','gift-3'));
  assert.equal(Object.keys(r.boardGifts).length,0);
  assert.equal(giftCount(r.game.players.blue.cargo[0]),2);
  assert.ok(moveUpkeepGift(r,'aboard','stored'));
  assert.equal(r.game.players.blue.cargo.length,0);
  assert.equal(giftCount(r.boardGifts.aboard),2);
});

test('palace previews can regroup gifts locally without allowing transfers to remote palaces or ships', () => {
  const r=room([{...gift('aboard'),slot:'gift-3'}]), palace=palaces[0], other=palaces[1];
  r.game.phase='voyage'; r.game.encounter=null;
  board(r,palace,gift('local-a')); board(r,palace,gift('local-b'));
  board(r,other,gift('remote'));
  assert.equal(stackGifts(r,'remote','local-a'),false);
  assert.equal(stackGifts(r,'local-a','aboard'),false);
  assert.ok(stackGifts(r,'local-b','local-a'));
  assert.equal(giftCount(r.boardGifts['local-a']),2);
  assert.ok(splitGift(r,'local-a'));
  assert.ok(r.boardGifts['local-a'] && r.boardGifts['local-b']);
});

test('stack actions reject remote palaces, other players, incompatible faces and inaccessible staging', () => {
  const r=room([gift('a'),gift('b')]), palace=upkeep(r);
  board(r,palaces.find(p=>p.id!==palace.id),gift('remote'));
  assert.equal(stackGifts(r,'remote','a'),false);
  assert.equal(stackGifts(r,'a','b','red'),false);
  r.game.alliances={};
  assert.equal(stackGifts(r,'a','b'),false);
  r.game.phase='voyage'; r.game.encounter=null;
  assert.equal(stackGifts(r,'a','b'),false);
});

test('stack payments use the curve and discard every physical component separately', () => {
  const r=room([{...gift('a'),slot:'gift-3'},{...gift('b'),slot:'gift-4'},{...gift('c'),slot:'gift-5'}]);
  assert.ok(stackGifts(r,'b','a')); assert.ok(stackGifts(r,'c','a'));
  assert.equal(giftPaymentValue(r,['a'],'diplomacy'),7);
  assert.equal(giftPaymentValue(r,['a'],'theme'),7);
  assert.ok(payGifts(r,['a'],5,'repair'));
  assert.equal(r.game.players.blue.cargo.length,0);
  assert.equal(r.decks.gifts.discard.length,3);
  assert.ok(r.decks.gifts.discard.every(g=>!g.components && !g.id && g.fame.front===2));
});

test('payment staging splits and recombines without moving cargo, supports partial spending and rejects overlaps', () => {
  const r=room([{...gift('a'),slot:'gift-3'},{...gift('b'),slot:'gift-4'},{...gift('c'),slot:'gift-5'}]);
  stackGifts(r,'b','a'); stackGifts(r,'c','a');
  const cargo=r.game.players.blue.cargo, refs=paymentReferences(cargo,'a');
  const singles=refs.map(ref=>paymentSelection([ref]));
  assert.equal(singles.reduce((sum,id)=>sum+giftFame(paymentGift(cargo,id)),0),6);
  assert.equal(giftFame(paymentGift(cargo,paymentSelection(refs))),7);
  assert.equal(selectedPaymentReferences(cargo,['a',singles[0]]),null);
  assert.equal(giftPaymentValue(r,['a',singles[0]],'repair'),null);
  assert.equal(giftPaymentValue(r,[paymentSelection([['missing','a']])],'repair'),null);
  assert.equal(remainingPaymentCargo(cargo,[singles[0]])[0].components.length,2);
  assert.equal(cargo.length,1); assert.equal(cargo[0].slot,'gift-3');
  assert.ok(payGifts(r,[singles[0]],1,'repair'));
  assert.equal(giftCount(cargo[0]),2); assert.equal(giftFame(cargo[0]),4);
  assert.equal(cargo[0].slot,'gift-3'); assert.equal(r.decks.gifts.discard.length,1);
});

test('combining separately slotted payment gifts scores the stack while validating component ownership', () => {
  const r=room([{...gift('a'),slot:'gift-3'},{...gift('b'),slot:'gift-4'}]);
  const combined=paymentSelection([['a','a'],['b','b']]);
  assert.equal(giftPaymentValue(r,[combined],'theme'),4);
  assert.ok(payGifts(r,[combined],3,'theme'));
  assert.equal(r.decks.gifts.discard.length,2);
  assert.equal(r.game.players.blue.cargo.length,0);
});

test('discard and shipwreck cleanup never turn a stack into a single draw-pile token', () => {
  const r=room([gift('a'),gift('b'),gift('c')]);
  stackGifts(r,'b','a'); stackGifts(r,'c','a');
  clearCargo(r);
  assert.equal(r.decks.gifts.discard.length,3);
  assert.equal(r.game.players.blue.cargo.length,0);
  assert.ok(r.decks.gifts.discard.every(g=>!g.components));
});

test('saved stacks retain identity, scoring and capacity across reconnection for all players and palace gifts', () => {
  const r=room([{...gift('a'),slot:'gift-3'},{...gift('b'),slot:'gift-4'}]);
  stackGifts(r,'b','a');
  r.game.players.red={cargo:[combineGifts({...gift('red1'),slot:'gift-3'},gift('red2'))],voyageHand:[],themeHand:[]};
  const palace=palaces[0]; board(r,palace,combineGifts(gift('p1'),gift('p2')),'stored');
  const saved=JSON.parse(JSON.stringify(r));
  initializeTurnGame(saved);
  for (const token of [saved.game.players.blue.cargo[0],saved.game.players.red.cargo[0],saved.boardGifts.p1]) {
    assert.equal(giftCount(token),2); assert.equal(giftFame(token),4);
    assert.equal(token.fame.front,4);
  }
  assert.equal(saved.game.players.blue.cargo[0].slot,'gift-3');
});

test('new indicators follow physical components through merging, loading, splitting and the end of drawing', () => {
  const r=room([gift('old'),gift('new')]);
  r.game.encounter.drawnGiftIds=['new'];
  assert.equal(isNewGift(r.game.players.blue.cargo[0],newGiftIds(r.game)),false);
  assert.equal(isNewGift(r.game.players.blue.cargo[1],newGiftIds(r.game)),true);
  stackGifts(r,'new','old');
  assert.equal(isNewGift(r.game.players.blue.cargo[0],newGiftIds(r.game)),true);
  transferCargo(r,'take');
  assert.equal(isNewGift(r.game.players.blue.cargo[0],newGiftIds(r.game)),true);
  transferCargo(r,'dump'); splitGift(r,'old');
  for (const token of r.game.players.blue.cargo) assert.equal(isNewGift(token,newGiftIds(r.game)),token.id==='new');
  r.game.encounter.portPending=false;
  assert.deepEqual(newGiftIds(r.game),[]);
  const palace=upkeep(r);
  r.game.upkeep.palaces[0].giftIds=['new'];
  const token={...gift('new'),id:undefined};
  board(r,palace,gift('new'));
  assert.equal(isNewGift(token,newGiftIds(r.game),'new'),true);
});

test('autoload merges staged stacks into matching cargo even when every heavy slot is full', () => {
  const aboard=combineGifts({...gift('a'),slot:'gift-3'},gift('b'));
  const staged=combineGifts(gift('c'),gift('d'));
  const blockers=['gift-4','gift-5','gift-6','gift-7'].map((slot,i)=>({...gift(`gold-${i}`,'gold'),slot}));
  const r=room([aboard,staged,...blockers]);
  assert.ok(transferCargo(r,'take'));
  const cargo=r.game.players.blue.cargo;
  assert.equal(cargo.length,5);
  assert.equal(giftCount(cargo.find(g=>g.id==='a')),4);
  assert.equal(cargo.find(g=>g.id==='a').fame.front,10);
  assert.equal(cargo.find(g=>g.id==='a').slot,'gift-3');
  assert.ok(blockers.every(g=>cargo.some(other=>other.id===g.id && other.slot===g.slot)));
  assert.equal(transferCargo(r,'take'),false);
});

test('autoload groups compatible staged gifts while filling a single new ship slot', () => {
  const r=room([gift('a'),gift('b'),gift('c')]);
  assert.ok(transferCargo(r,'take'));
  assert.equal(r.game.players.blue.cargo.length,1);
  assert.ok(r.game.players.blue.cargo[0].slot);
  assert.equal(giftCount(r.game.players.blue.cargo[0]),3);
});

test('storm autoload prioritizes damage and moves only the necessary heavy gifts to staging', () => {
  const heavy=['gift-3','gift-4','gift-5','gift-6','gift-7'].map((slot,i)=>({...gift(`heavy-${i}`,'gold'),slot}));
  const damage=id=>({id,kind:'damage',weights:{front:'heavy',back:'heavy'},faceUp:true,slot:null});
  const r=room([gift('staged','gold'),...heavy,damage('damage-1'),damage('damage-2')]);
  r.game.stormEncounter={stage:'cargo'};
  assert.ok(transferCargo(r,'take'));
  const cargo=r.game.players.blue.cargo;
  assert.ok(cargo.filter(g=>g.kind==='damage').every(g=>g.slot));
  assert.equal(heavy.filter(g=>!g.slot).length,2);
  assert.equal(new Set(cargo.filter(g=>g.slot).map(g=>g.slot)).size,5);
});

test('storm autoload uses free spaces first and does not displace existing damage', () => {
  const damage=(id,slot=null)=>({id,kind:'damage',weights:{front:'heavy',back:'heavy'},faceUp:true,slot});
  const r=room([gift('staged','gold'),damage('old','gift-4'),damage('new')]);
  r.game.stormEncounter={stage:'cargo'};
  assert.ok(transferCargo(r,'take'));
  assert.equal(r.game.players.blue.cargo.find(g=>g.id==='old').slot,'gift-4');
  assert.ok(r.game.players.blue.cargo.find(g=>g.id==='new').slot);
});

test('auto merge combines all legal staged groups without touching loaded cargo, damage or faces', () => {
  const aboard={...gift('aboard'),slot:'gift-3'};
  const a=gift('a'), b=gift('b','vessel-red','back'), c=gift('c');
  const gold1=gift('gold1','gold'), gold2=gift('gold2','gold');
  const damage={id:'damage',kind:'damage',slot:null,front:'/assets/tokens/damage.webp',back:'/assets/tokens/damage.webp'};
  const r=room([aboard,a,b,c,gold1,gold2,damage]);
  assert.ok(hasStagingMerges(r.game.players.blue.cargo));
  assert.ok(autoMergeStaging(r));
  const cargo=r.game.players.blue.cargo;
  assert.equal(cargo.length,4);
  assert.equal(cargo.find(g=>g.id==='aboard'),aboard);
  assert.equal(giftCount(cargo.find(g=>g.id==='a')),3);
  assert.equal(giftCount(cargo.find(g=>g.id==='gold1')),2);
  assert.equal(cargo.find(g=>g.id==='damage'),damage);
  assert.deepEqual(giftComponents(cargo.find(g=>g.id==='a')).map(g=>[g.id,g.faceUp]),[['a',true],['b',false],['c',true]]);
  assert.equal(hasStagingMerges(cargo),false);
  assert.equal(autoMergeStaging(r),false);
  r.game.encounter.portPending=false;
  cargo.push(gift('not-loadable'));
  assert.ok(autoMergeStaging(r));
});

test('Rope and Goat use special values only on their visible faces and specified payments', () => {
  for (const source of catalog.filter(item=>['Rope','Goat'].includes(item.names.front))) {
    const gift={...source,id:'special',slot:'gift-2',faceUp:true};
    const rope=source.names.front==='Rope';
    assert.equal(giftFame(gift),0);
    assert.equal(giftFame(gift,'diplomacy'),0);
    assert.equal(giftFame(gift,'repair'),rope ? 3 : 0);
    assert.equal(giftFame(gift,'theme'),rope ? 0 : 3);
    assert.equal(giftFame(gift,'look'),rope ? 0 : 3);
    gift.faceUp=false;
    assert.equal(giftFame(gift,'repair'),giftFame(gift));
    assert.equal(giftFame(gift,'look'),giftFame(gift));
    assert.equal(giftFame(gift,'theme'),giftFame(gift));
  }
});

test('Store all consolidates matching commodities into storage even at capacity', async () => {
  const {moveAllUpkeepGifts}=await import('../src/turn-game.ts');
  const {canStoreAllPalaceGifts}=await import('../src/palace-gifts.ts');
  const r=room(), palace=upkeep(r), other=palaces.find(p=>p.id!==palace.id);
  const stored=gift('stored','vessel-red','front'), storedMatch=gift('stored-match','vessel-red','back');
  const incoming=gift('incoming','vessel-red','front'), different=gift('different','gold','front');
  board(r,palace,stored,'stored'); board(r,palace,storedMatch,'stored');
  board(r,palace,incoming); board(r,palace,different);
  board(r,other,gift('remote','vessel-red'));
  const ship={...gift('aboard','vessel-red'),slot:'gift-3'}; r.game.players.blue.cargo.push(ship);
  r.game.upkeep.palaces[0].giftIds=['incoming'];
  assert.ok(canStoreAllPalaceGifts(Object.values(r.boardGifts).filter(g=>g.x===palace.x/boardSize.width && g.y===palace.y/boardSize.height),palace.rank));
  assert.ok(moveAllUpkeepGifts(r,palace.id,'stored'));
  const local=Object.values(r.boardGifts).filter(g=>g.x===palace.x/boardSize.width && g.y===palace.y/boardSize.height);
  const stack=local.find(g=>giftCount(g)===3);
  assert.ok(stack); assert.equal(stack.palaceArea,'stored'); assert.equal(giftFame(stack),7);
  assert.deepEqual(new Set(giftComponents(stack).map(g=>g.id)),new Set(['stored','stored-match','incoming']));
  assert.ok(isNewGift(stack,['incoming']));
  assert.equal(local.find(g=>g.id==='different').palaceArea,'stored');
  assert.equal(r.boardGifts.remote.palaceArea,'circulating'); assert.equal(r.game.players.blue.cargo[0],ship);
  assert.equal(moveAllUpkeepGifts(r,palace.id,'stored'),false);
});

test('Store all can merge into a full storage stack without an empty slot', async () => {
  const {moveAllUpkeepGifts}=await import('../src/turn-game.ts');
  const {canStoreAllPalaceGifts}=await import('../src/palace-gifts.ts');
  const r=room(), palace=upkeep(r);
  board(r,palace,gift('stored','vessel-red'),'stored'); board(r,palace,gift('full','gold'),'stored');
  board(r,palace,gift('incoming','vessel-red'));
  assert.ok(canStoreAllPalaceGifts(Object.values(r.boardGifts),palace.rank));
  assert.ok(moveAllUpkeepGifts(r,palace.id,'stored'));
  assert.equal(giftCount(r.boardGifts.stored),2); assert.equal(r.boardGifts.incoming,undefined);
  assert.equal(r.boardGifts.stored.palaceArea,'stored');
});

test('Rope repairs the chosen damage during cargo rearrangement', async () => {
  const { repairWithRope } = await import('../src/turn-game.ts');
  const source = catalog.find(g => g.names.front === 'Rope');
  for (const ropeSlot of [null, 'gift-1']) for (const damageSlot of [null, 'gift-2']) {
    const r = room([{...source,id:'rope',faceUp:true,slot:ropeSlot}, {id:'damage',kind:'damage',slot:damageSlot}, {id:'other',kind:'damage',slot:'gift-3'}]);
    assert.equal(repairWithRope(r,'rope','damage'),true);
    assert.deepEqual(r.game.players.blue.cargo.map(g => g.id),['other']);
    assert.equal(r.decks.gifts.discard.length,1);
    assert.equal(r.decks.gifts.discard[0].front,source.front);
    assert.equal(repairWithRope(r,'rope','other'),false);
  }
  const r = room([{...source,id:'rope',faceUp:false,slot:null}, {id:'damage',kind:'damage',slot:null}]);
  assert.equal(repairWithRope(r,'rope','damage'),false);
  r.game.players.blue.cargo[0].faceUp=true;
  assert.equal(repairWithRope(r,'damage','rope'),false);
  r.game.phase='voyage'; r.game.encounter=null;
  assert.equal(repairWithRope(r,'rope','damage'),false);
  assert.equal(r.game.players.blue.cargo.length,2);
});


test('Sea Peoples cannot be included in ordinary payments, even alongside sufficient fame', () => {
  const soldier={...catalog.find(g=>g.names.back==='Sea People'),id:'soldier',faceUp:false,slot:'gift-1'};
  const valuable={...catalog.find(g=>g.fame.front>=3),id:'valuable',faceUp:true,slot:'gift-2'};
  const r=room([soldier,valuable]);
  for (const purpose of ['fame','repair','look','theme','diplomacy']) {
    assert.equal(giftPaymentValue(r,['soldier','valuable'],purpose),null);
    assert.equal(payGifts(r,['soldier','valuable'],0,purpose),false);
  }
  assert.equal(r.game.players.blue.cargo.length,2);
});
