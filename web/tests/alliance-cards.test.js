import {test} from 'node:test';
import assert from 'node:assert/strict';
import gifts from '../gifts.json' with {type:'json'};
import palaces from '../src/palaces.json' with {type:'json'};
import {boardSize} from '../src/board-sites.ts';
import {giftFame} from '../src/gift-stacks.ts';
import {payAllianceCard, playThemeCard} from '../src/theme-cards.ts';
import {rollDiplomacy} from '../src/turn-game.ts';

const paths={'Foodstuffs':'003-famine-relief','Military':'005-military-aid','Knowledge and Ritual':'009-knowledge-sharing','Luxury Industrial':'011-international-style'};
const path=slug=>`/cards/theme/${slug}.webp`;
const at=id=>{const p=palaces.find(p=>p.id===id);return {x:p.x/boardSize.width,y:p.y/boardSize.height};};
function setup(cards) {
  return {game:{activePlayer:'blue',playerOrder:['blue','red'],phase:'hospitality',encounterStep:'hosting',palaceChoice:'diplomacy',palaceId:'nerabos',diplomacy:{roll:null},helens:[],alliances:{ugarit:['blue'],tyre:['red']},players:{blue:{themeHand:cards,cargo:[]},red:{themeHand:[]}}},pieces:{blue:at('nerabos')},boardGifts:{},decks:{theme:{draw:[],discard:[]},gifts:{draw:[],discard:[]}}};
}
for (const [category,slug] of Object.entries(paths)) test(`${slug} includes matching gifts in a regular roll`,()=>{
  const card=path(slug), r=setup([card]);
  const gift=gifts.find(g=>g.allianceCategories.front===category), other=gifts.find(g=>g.allianceCategories.front!==category);
  const light=gifts.find(g=>g.weights.front==='light' && g.fame.front>=3);
  r.game.players.blue.cargo=[{...gift,id:'gift',faceUp:true,slot:'gift-0'},{...other,id:'other',faceUp:true,slot:'gift-1'},{...light,id:'light',faceUp:true,slot:'gift-2'}];
  assert.equal(payAllianceCard(r,card,['other'],''),false);
  assert.equal(payAllianceCard(r,card,['gift','gift'],''),false);
  assert.equal(payAllianceCard(r,card,['gift'],''),true);
  assert.equal(r.game.diplomacy.roll,null); assert.equal(r.game.players.blue.cargo.length,3);
  assert.equal(rollDiplomacy(r,['gift'],()=>1),false,'cannot spend the same token twice');
  assert.equal(rollDiplomacy(r,['light'],()=>1),true);
  assert.equal(r.game.diplomacy.spent,giftFame({...gift,faceUp:true})+light.fame.front);
  assert.equal(r.game.diplomacy.roll.modifiers[0].value,Math.floor((gift.fame.front+light.fame.front)/3));
  assert.equal(r.decks.gifts.discard.length,2); assert.deepEqual(r.game.players.blue.cargo.map(g=>g.id),['other']);
});

test('adjacent allies offer selected components and preserve the rest of a stack',()=>{
  const card=path(paths.Foodstuffs), r=setup([card]);
  const food=gifts.find(g=>g.allianceCategories.front==='Foodstuffs');
  const light=gifts.find(g=>g.weights.front==='light' && g.fame.front>=3);
  r.game.players.blue.cargo=[{...light,id:'light',faceUp:true,slot:'gift-0'}];
  r.boardGifts={stack:{...food,...at('ugarit'),faceUp:true,palaceArea:'stored',components:[{...food,id:'a',faceUp:true},{...food,id:'b',faceUp:true}]},rival:{...food,...at('tyre'),id:'rival',faceUp:true}};
  assert.equal(payAllianceCard(r,card,[],'',[{rootId:'rival',partId:'rival'}]),false);
  assert.equal(payAllianceCard(r,card,[],'',[{rootId:'stack',partId:'a'},{rootId:'stack',partId:'a'}]),false);
  assert.equal(payAllianceCard(r,card,[],'',[{rootId:'stack',partId:'a'}]),true);
  assert.equal(rollDiplomacy(r,['light'],()=>1),true);
  assert.equal(r.boardGifts.stack.id,'b'); assert.equal(r.boardGifts.stack.palaceArea,'stored');
  assert.equal(r.decks.gifts.discard.length,2); assert.ok(r.boardGifts.rival);
});

test('Begging Off returns played alliance cards and leaves staged gifts untouched',()=>{
  const card=path(paths.Military), marriage=path('007-diplomatic-marriage'), begging=path('001-begging-off'), r=setup([card,marriage]);
  const gift=gifts.find(g=>g.allianceCategories.front==='Military' && g.fame.front>=3);
  r.game.players.blue.cargo=[{...gift,id:'cargo',faceUp:true,slot:'gift-0'}]; r.game.players.red.themeHand=[begging];
  assert.equal(payAllianceCard(r,card,['cargo'],''),true); assert.equal(playThemeCard(r,'blue',marriage),true);
  r.game.beggingResponse={players:['red'],passed:[],actor:'blue',action:{type:'roll-diplomacy',giftIds:[]}};
  assert.equal(playThemeCard(r,'red',begging),true);
  assert.deepEqual(new Set(r.game.players.blue.themeHand),new Set([card,marriage]));
  assert.ok(r.game.players.blue.cargo.some(g=>g.id==='cargo')); assert.equal(r.decks.gifts.discard.length,0);
  assert.equal(r.game.diplomacy.roll,null); assert.equal(r.game.diplomacy.beggedOff,'red');
});

test('multiple cards combine their staged fame and allow undo without spending',async()=>{
  const {undoAlliancePayment}=await import('../src/theme-cards.ts');
  const food=path(paths.Foodstuffs), military=path(paths.Military), r=setup([food,military]);
  const a=gifts.find(g=>g.allianceCategories.front==='Foodstuffs'), b=gifts.find(g=>g.allianceCategories.front==='Military' && g.fame.front>=3);
  r.game.players.blue.cargo=[{...a,id:'food',faceUp:true,slot:'gift-0'},{...b,id:'military',faceUp:true,slot:'gift-1'}];
  assert.equal(payAllianceCard(r,food,['food'],''),true);
  assert.equal(payAllianceCard(r,military,['food'],''),false);
  assert.equal(payAllianceCard(r,military,['military'],''),true);
  assert.equal(undoAlliancePayment(r,food),true);
  assert.deepEqual(r.game.players.blue.themeHand,[food]); assert.equal(r.game.players.blue.cargo.length,2);
  assert.equal(rollDiplomacy(r,[],()=>1),true);
  assert.equal(r.game.diplomacy.spent,b.fame.front);
  assert.ok(r.decks.theme.discard.includes(military)); assert.ok(!r.decks.theme.discard.includes(food));
  assert.equal(undoAlliancePayment(r,military),false);
});

for (const [category,slug] of Object.entries(paths)) test(`${slug} activates its category before selecting diplomacy gifts`,()=>{
  const card=path(slug), r=setup([card]);
  const gift=gifts.find(g=>g.allianceCategories.front===category && g.weights.front!=='light');
  const light=gifts.find(g=>g.weights.front==='light' && g.fame.front>=3);
  r.game.players.blue.cargo=[{...gift,id:'gift',faceUp:true,slot:'gift-0'},{...light,id:'light',faceUp:true,slot:'gift-1'}];
  assert.equal(rollDiplomacy(r,['gift'],()=>1),false);
  assert.equal(playThemeCard(r,'blue',card),true);
  assert.deepEqual(r.game.diplomacy.allianceCards,[card]);
  assert.equal(r.game.players.blue.cargo.length,2);
  assert.equal(rollDiplomacy(r,['gift','light'],()=>1),true);
  assert.equal(r.game.diplomacy.spent,giftFame({...gift,faceUp:true})+giftFame({...light,faceUp:true}));
  assert.deepEqual(r.decks.theme.discard,[card]);
});

test('played alliance cards combine ship and neighboring ally payments at the roll',()=>{
  const food=path(paths.Foodstuffs), military=path(paths.Military), r=setup([food,military]);
  const a=gifts.find(g=>g.allianceCategories.front==='Foodstuffs'), b=gifts.find(g=>g.allianceCategories.front==='Military' && g.fame.front>=3);
  r.game.players.blue.cargo=[{...b,id:'military',faceUp:true,slot:'gift-0'}];
  r.boardGifts={food:{...a,id:'food',...at('ugarit'),faceUp:true,palaceArea:'stored'}};
  assert.ok(playThemeCard(r,'blue',food)); assert.ok(playThemeCard(r,'blue',military));
  assert.equal(rollDiplomacy(r,['military'],()=>1,[{rootId:'food',partId:'food'},{rootId:'food',partId:'food'}]),false);
  assert.ok(rollDiplomacy(r,['military'],()=>1,[{rootId:'food',partId:'food'}]));
  assert.equal(r.game.diplomacy.spent,giftFame({...a,faceUp:true})+giftFame({...b,faceUp:true}));
  assert.equal(r.game.players.blue.cargo.length,0); assert.equal(r.boardGifts.food,undefined);
});

test('Military Aid accepts Sea Peoples from the ship and a neighboring ally',()=>{
  const card=path(paths.Military), r=setup([card]);
  const soldier=gifts.find(g=>g.names.back==='Sea People');
  r.game.players.blue.cargo=[{...soldier,id:'aboard',faceUp:false,slot:'gift-0'}];
  r.boardGifts={ally:{...soldier,id:'ally',...at('ugarit'),faceUp:false,palaceArea:'stored'}};
  assert.equal(rollDiplomacy(r,['aboard'],()=>1),false);
  assert.ok(playThemeCard(r,'blue',card));
  assert.ok(rollDiplomacy(r,['aboard'],()=>1,[{rootId:'ally',partId:'ally'}]));
  assert.equal(r.game.diplomacy.spent,4);
  assert.equal(r.game.diplomacy.roll.modifiers.find(m=>m.label==='Gifts').value,1);
  assert.equal(giftFame({...soldier,faceUp:false}),0);
  assert.equal(r.game.players.blue.cargo.length,0); assert.equal(r.boardGifts.ally,undefined);
  assert.equal(r.decks.gifts.discard.length,2);
});

test('Military Aid values previously staged Sea Peoples at two fame each',()=>{
  const card=path(paths.Military), r=setup([card]);
  const soldier=gifts.find(g=>g.names.back==='Sea People');
  r.game.players.blue.cargo=[{...soldier,id:'one',faceUp:false,slot:'gift-0'},{...soldier,id:'two',faceUp:false,slot:'gift-1'}];
  assert.ok(payAllianceCard(r,card,['one','two'],''));
  assert.ok(rollDiplomacy(r,[],()=>1));
  assert.equal(r.game.diplomacy.spent,4);
});

test('Military Aid multiplies selected copper and tin across ship and allied payments', async () => {
  const {diplomacyPaymentTotal}=await import('../src/alliance-payment.ts');
  const card=path(paths.Military), r=setup([card]);
  const copper=gifts.find(g=>g.names.front==='Copper Ingot'), tin=gifts.find(g=>g.names.front==='Tin Ingot');
  const make=(gift,id)=>({...gift,id,faceUp:true});
  const copperStack={...make(copper,'c1'),slot:'gift-0',components:[make(copper,'c1'),make(copper,'c2')]};
  const tinStack={...make(tin,'t1'),...at('ugarit'),palaceArea:'stored',components:[make(tin,'t1'),make(tin,'t2')]};
  r.game.players.blue.cargo=[copperStack]; r.boardGifts={tin:tinStack};
  assert.equal(diplomacyPaymentTotal([{gift:copperStack,cards:[card]},{gift:tinStack,cards:[card]}]),30);
  assert.equal(diplomacyPaymentTotal([{gift:copperStack,cards:[card]}]),5);
  assert.ok(payAllianceCard(r,card,['c1'],'',[{rootId:'tin',partId:'t1'}]));
  assert.ok(rollDiplomacy(r,[],()=>1));
  assert.equal(r.game.diplomacy.spent,15);
  assert.equal(r.game.diplomacy.roll.modifiers.find(m=>m.label==='Gifts').value,5);
  assert.equal(r.boardGifts.tin.id,'t2');
});

test('Military Aid multiplies metals selected after activating the card', () => {
  const card=path(paths.Military), r=setup([card]);
  const copper=gifts.find(g=>g.names.front==='Copper Ingot'), tin=gifts.find(g=>g.names.front==='Tin Ingot');
  r.game.players.blue.cargo=[{...copper,id:'c',slot:'gift-0',faceUp:true},{...tin,id:'t',slot:'gift-1',faceUp:true}];
  assert.ok(playThemeCard(r,'blue',card));
  assert.ok(rollDiplomacy(r,['c','t'],()=>1));
  assert.equal(r.game.diplomacy.spent,6);
  assert.equal(r.game.diplomacy.roll.modifiers.find(m=>m.label==='Gifts').value,2);
});

test('staged copper multiplies tin selected for the same alliance roll', () => {
  const card=path(paths.Military), r=setup([card]);
  const copper=gifts.find(g=>g.names.front==='Copper Ingot'), tin=gifts.find(g=>g.names.front==='Tin Ingot');
  r.game.players.blue.cargo=[{...copper,id:'c',slot:'gift-0',faceUp:true},{...tin,id:'t',slot:'gift-1',faceUp:true}];
  assert.ok(payAllianceCard(r,card,['c'],''));
  assert.ok(rollDiplomacy(r,['t'],()=>1));
  assert.equal(r.game.diplomacy.spent,6);
});
