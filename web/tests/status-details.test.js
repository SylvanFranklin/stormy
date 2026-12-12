import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatStatusDetail, statusDetail } from '../src/status-details.ts';

const players={blue:{},red:{},green:{}};
const base={phase:'hospitality',activePlayer:'blue',playerOrder:['blue','red','green'],players};

test('shared response, arrival and voyage windows list everyone still pending', () => {
  assert.deepEqual(statusDetail({...base,zeusResponse:{players:['blue','red','green'],passed:['red']}}),{players:['blue','green'],action:'respond',waiting:true,priority:true,compact:'response'});
  assert.deepEqual(statusDetail({...base,roundPhase:'encounter',arrivalDrawsPending:true,players:{blue:{voyageThemePending:true},red:{voyageThemePending:false},green:{voyageThemePending:true}}}),{players:['blue','green'],action:'drawing theme cards',compact:'arrival'});
  assert.deepEqual(statusDetail({...base,phase:'voyage',voyageStage:'inter-voyage',preVoyage:true,interVoyageQueue:['red','green']}),{players:['red','green'],action:'deciding whether to play a theme card',compact:'voyage cards'});
  assert.deepEqual(statusDetail({...base,phase:'voyage',voyageStage:'inter-voyage',interVoyageQueue:['blue','red']}),{players:['blue','red'],action:'deciding whether to play a theme card',compact:'voyage cards'});
  assert.deepEqual(statusDetail({...base,helenLook:{source:'caution',pendingPlayers:['red','green']}}),{players:['red','green'],action:'examining a Helen',priority:true,compact:'Helen'});
});

test('encounter and trade descriptions follow the current action', () => {
  assert.equal(statusDetail({...base,encounterStep:'hosting',palaceChoice:'hospitality'}).action,'receiving hospitality');
  assert.equal(statusDetail({...base,encounterStep:'hosting',palaceChoice:'diplomacy'}).action,'attempting an alliance');
  assert.equal(statusDetail({...base,encounterStep:'oracle'}).action,'consulting the oracle');
  assert.equal(statusDetail({...base,encounterStep:'helen'}).action,'resolving the Helen encounter');
  assert.equal(statusDetail({...base,encounter:{portPending:true}}).action,'loading gifts');
  assert.equal(statusDetail({...base,phase:'upkeep',upkeep:{stage:'generate',palaces:[{palaceId:'ugarit'}]},alliances:{ugarit:['red']}},'Ugarit').action,'generating gifts at Ugarit');
  assert.equal(statusDetail({...base,phase:'upkeep',upkeep:{stage:'trade',traders:['red'],trader:0,palaces:[{palaceId:'ugarit'}]},alliances:{ugarit:['red']}}).action,'trading');
  assert.equal(statusDetail({...base,phase:'upkeep',upkeep:{stage:'trade',traders:['red'],trader:0,offer:{from:'red',to:'blue'},palaces:[{palaceId:'ugarit'}]},alliances:{ugarit:['red']}}).players[0],'blue');
  assert.equal(statusDetail({...base,stormEncounter:{stage:'roll'}}),null);
});

test('shared status headings show names and a short phase label', () => {
  const names={blue:'Talthybius',red:'Odysseus',green:'Menelaos'};
  assert.equal(formatStatusDetail(statusDetail({...base,phase:'voyage',voyageStage:'inter-voyage',interVoyageQueue:['green']}),names),'Menelaos voyage cards');
  assert.equal(formatStatusDetail(statusDetail({...base,phase:'voyage',voyageStage:'inter-voyage',preVoyage:true,interVoyageQueue:['red','green']}),names),'Odysseus, Menelaos voyage cards');
  assert.equal(formatStatusDetail(statusDetail({...base,zeusResponse:{players:['blue','red','green'],passed:['red']}}),names),'Talthybius, Menelaos response');
  assert.equal(formatStatusDetail(statusDetail({...base,encounterStep:'oracle'}),names),'Talthybius is consulting the oracle');
});
