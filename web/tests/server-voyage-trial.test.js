import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, receive } from './helpers/server.js';
import { gridNodes, normalizedNode, reachableNodes } from '../src/voyage.ts';
import { shipWater } from '../src/storm-resolution.ts';
import { createTrial } from '../src/trial-multiplayer.ts';
import catalog from '../cards.json' with {type:'json'};

const path='/cards/voyage/001-winter-01.webp';
const origin=gridNodes.find(node=>shipWater(normalizedNode(node)) && reachableNodes(normalizedNode(node),'winter-1',{},true).some(target=>target.route.length>2 && target.route.slice(1).every(id=>shipWater(normalizedNode(gridNodes.find(point=>point.id===id))))));
const destination=origin && reachableNodes(normalizedNode(origin),'winter-1',{},true).find(node=>node.route.length>2 && node.route.slice(1).every(id=>shipWater(normalizedNode(gridNodes.find(point=>point.id===id)))));
assert.ok(destination, 'a water route with an intermediate node exists');
const meetingNode=gridNodes.find(node=>node.id===destination.route[1]);
const player=cards=>({voyageHand:cards,cargo:[],themeHand:[],voyageSeas:[],voyageThemePending:true,voyageStarted:true,voyageDone:false});
function room(solo=false) {
  return {boardVersion:2,lobby:{started:true,solo,seats:['blue','red','green'].map(color=>({color,name:color,token:color}))},pieces:{blue:normalizedNode(origin),red:normalizedNode(meetingNode),green:normalizedNode(gridNodes.find(node=>node.id==='18,7'))},storm:{x:0.99,y:0.99},voyages:{blue:'winter-1'},voyageInPlay:{blue:path},game:{turn:7,season:'winter',phase:'voyage',roundPhase:'voyage',voyageStage:'resolve',voyageResolution:['blue','red','green'],voyageCommitted:{blue:path},activePlayer:'blue',playerOrder:['blue','red','green'],doldrums:true,players:{blue:player([path]),red:player([]),green:player([])},helens:[]}};
}

test('water meetings allow either hero to initiate combat or both to decline, then resume the route', async () => {
  const early=room(); early.game.turn=6; early.game.season='autumn';
  const finished=room(); finished.pieces.blue=normalizedNode(meetingNode);
  finished.game.trialMeeting={players:['blue','red'],declined:[],stage:'combat',turn:0,route:destination.route.slice(1),others:[],ignoreStorm:false};
  finished.trialCombat=createTrial(catalog.combat); finished.trialCombat.outcome='Trial over';
  const won=structuredClone(finished); won.trialCombat.winner=1;
  const exhausted=room(); exhausted.game.trialChallenges=['blue>red','red>blue'];
  const oneSided=room(); oneSided.game.trialChallenges=['blue>red'];
  won.game.players.blue.cargo=[{id:'spoil-1',front:'/gifts/a.webp',back:'/gifts/b.webp',weights:{front:'light',back:'light'},slot:'gift-1'}];
  const combat=room(), soloCombat=room(true); combat.advancedTrialCombat=true; soloCombat.advancedTrialCombat=true;
  const rooms={won,exhausted,oneSided,early,decline:room(),combat,solo:room(true),soloCombat,disabled:room(),disablePending:room(),finished};
  await withServer({rooms},async server=>{
  let sockets=[], lastAction='connect';
  server.child.stderr.on('data',data=>process.stderr.write(data));
  const recv=ws=>receive(ws,4000,`no update after ${lastAction}`);
  async function connect(id,colors=['blue','red','green']) {for(const color of colors){const {socket}=await server.open(`room=${id}&token=${color}`,4000);sockets.push(socket);}}
  async function action(index,body){lastAction=body.type;const updates=Promise.all(sockets.map(recv));sockets[index].send(JSON.stringify(body));return updates;}
  function close(){for(const ws of sockets) ws.terminate();sockets=[];}
  try {
    await connect('exhausted');
    let challengeStates=await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    assert.equal(challengeStates[0].game.trialMeeting,undefined); assert.deepEqual(challengeStates[0].pieces.blue,normalizedNode(destination));
    close(); await connect('oneSided');
    challengeStates=await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    assert.deepEqual(challengeStates[0].game.trialMeeting.declined,['blue']);
    sockets[0].send(JSON.stringify({type:'trial-meeting-choice',choice:'yes'}));
    challengeStates=await action(1,{type:'trial-meeting-choice',choice:'no'});
    assert.equal(challengeStates[0].game.trialMeeting,undefined);
    close(); await connect('early');
    let states=await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    assert.deepEqual(states[0].game.trialMeeting.players,['blue','red']);
    close(); await connect('disabled');
    sockets[1].send(JSON.stringify({type:'set-disable-trial-combat',enabled:true}));
    states=await action(0,{type:'set-disable-trial-combat',enabled:false});
    assert.equal(states[0].disableTrialCombat,false);
    states=await action(0,{type:'set-disable-trial-combat',enabled:true});
    assert.equal(states[1].disableTrialCombat,true);
    close(); await connect('disabled');
    states=await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    assert.equal(states[0].game.trialMeeting,undefined); assert.deepEqual(states[0].pieces.blue,normalizedNode(destination));
    close(); await connect('disablePending');
    await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    states=await action(0,{type:'set-disable-trial-combat',enabled:true});
    assert.equal(states[0].game.trialMeeting,undefined); assert.deepEqual(states[0].pieces.blue,normalizedNode(destination));
    close(); await connect('decline');
    states=await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    assert.deepEqual(states[0].game.trialMeeting.players,['blue','red']); assert.deepEqual(states[0].pieces.blue,normalizedNode(meetingNode));
    assert.deepEqual(states[0].game.players.blue.voyageHand,[path]);
    sockets[2].send(JSON.stringify({type:'trial-meeting-choice',choice:'yes'}));
    states=await action(1,{type:'trial-meeting-choice',choice:'no'}); assert.deepEqual(states[0].game.trialMeeting.declined,['red']);
    close(); await connect('decline');
    states=await action(0,{type:'trial-meeting-choice',choice:'no'});
    assert.equal(states[0].game.trialMeeting,undefined); assert.deepEqual(states[0].pieces.blue,normalizedNode(destination));
    assert.equal(states[0].game.players.blue.voyageFinishPending,undefined); assert.equal(states[0].game.players.blue.voyageDone,true);
    close(); await connect('combat');
    await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    await action(0,{type:'trial-meeting-choice',choice:'no'});
    states=await action(1,{type:'trial-meeting-choice',choice:'yes'});
    // The challenged hero answers before the combat starts.
    assert.equal(states[0].game.trialMeeting.stage,'challenge'); assert.equal(states[0].game.trialMeeting.challenger,'red'); assert.equal(states[0].trialCombat,undefined);
    sockets[1].send(JSON.stringify({type:'trial-challenge-response',choice:'accept'}));
    states=await action(0,{type:'trial-challenge-response',choice:'accept'});
    assert.equal(states[0].game.trialMeeting.stage,'combat'); assert.deepEqual(states[0].game.trialChallenges,['red>blue']); assert.equal(states[0].trialCombat.hands[0].length,3); assert.deepEqual(states[0].trialCombat.hands[1],['hidden','hidden','hidden']);
    assert.deepEqual(states[1].trialCombat.hands[0],['hidden','hidden','hidden']); assert.equal(states[1].trialCombat.hands[1].length,3); assert.deepEqual(states[2].trialCombat.hands,[['hidden','hidden','hidden'],['hidden','hidden','hidden']]);
    states=await action(0,{type:'trial-pass'}); assert.equal(states[0].trialCombat.turn,1);
    close(); await connect('finished');
    states=await action(1,{type:'trial-continue'}); assert.equal(states[0].game.trialMeeting,undefined); assert.equal(states[0].trialCombat,undefined); assert.deepEqual(states[0].pieces.blue,normalizedNode(destination));
    close(); await connect('won');
    states=await action(0,{type:'trial-continue'}); assert.equal(states[0].game.trialMeeting.stage,'spoils'); assert.equal(states[0].game.trialMeeting.winner,'red');
    states=await action(1,{type:'trial-take-spoil',id:'spoil-1'}); assert.deepEqual(states[0].game.players.blue.cargo,[]); assert.equal(states[0].game.players.red.cargo[0].slot,'gift-1');
    states=await action(1,{type:'trial-finish-spoils'}); assert.equal(states[0].game.trialMeeting,undefined); assert.deepEqual(states[0].pieces.blue,normalizedNode(destination));
    close(); await connect('soloCombat',['blue']);
    await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    await action(0,{type:'trial-meeting-choice',choice:'yes'});
    // The solo host also answers for the challenged hero.
    states=await action(0,{type:'trial-challenge-response',choice:'accept'}); assert.equal(states[0].game.trialMeeting.stage,'combat');
    assert.equal(states[0].trialCombat.hands[0].length,3); assert.deepEqual(states[0].trialCombat.hands[1],['hidden','hidden','hidden']);
    states=await action(0,{type:'trial-pass'}); assert.equal(states[0].trialCombat.turn,1);
    assert.deepEqual(states[0].trialCombat.hands[0],['hidden','hidden','hidden']); assert.equal(states[0].trialCombat.hands[1].length,3);
    close(); await connect('solo',['blue']);
    states=await action(0,{type:'move-ship',ship:'blue',node:destination.id}); assert.equal(states[0].game.trialMeeting.stage,'choice');
    states=await action(0,{type:'trial-meeting-choice',choice:'no'}); assert.deepEqual(states[0].game.trialMeeting.declined,['blue']);
    states=await action(0,{type:'trial-meeting-choice',choice:'no'}); assert.equal(states[0].game.trialMeeting,undefined); assert.deepEqual(states[0].pieces.blue,normalizedNode(destination));
  } finally {close();}
  });
});

test('simple trial combat rolls a 2d6 differential for each hero; dice cards change them before both confirm', async () => {
  const zeus='/cards/theme/031-will-of-zeus.webp';
  const simple=room(); simple.game.players.blue.themeHand=[zeus]; simple.decks={theme:{draw:[],discard:[]}}; simple.log=[];
  simple.game.players.red.cargo=[{id:'spoil-1',front:'/gifts/a.webp',back:'/gifts/b.webp',weights:{front:'light',back:'light'},slot:'gift-1'}];
  await withServer({rooms:{simple}},async server=>{
  let sockets=[], lastAction='connect';
  const recv=ws=>receive(ws,4000,`no update after ${lastAction}`);
  async function action(index,body){lastAction=body.type;const updates=Promise.all(sockets.map(recv));sockets[index].send(JSON.stringify(body));return updates;}
  try {
    for (const color of ['blue','red','green']) { const {socket}=await server.open(`room=simple&token=${color}`,4000); sockets.push(socket); }
    await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    await action(0,{type:'trial-meeting-choice',choice:'yes'});
    let states=await action(1,{type:'trial-challenge-response',choice:'accept'});
    const meeting=states[0].game.trialMeeting;
    assert.equal(meeting.stage,'combat'); assert.equal(states[0].trialCombat,undefined);
    for (const color of ['blue','red']) { const roll=meeting.simple.rolls[color]; assert.equal(roll.dice.length,2); assert.equal(roll.total,Math.abs(roll.dice[0]-roll.dice[1])); }
    states=await action(1,{type:'trial-done'}); assert.deepEqual(states[0].game.trialMeeting.simple.passed,['red']);
    // A dice card changes a die and asks both heroes to confirm again.
    const before=meeting.simple.rolls.red.dice[0];
    states=await action(0,{type:'play-dice-theme',path:zeus,target:'red',index:0,delta:2});
    const after=states[0].game.trialMeeting.simple;
    assert.equal(after.rolls.red.dice[0],(before+1)%6+1); assert.deepEqual(after.passed,[]); assert.deepEqual(states[0].game.players.blue.themeHand,[]);
    await action(0,{type:'trial-done'});
    states=await action(1,{type:'trial-done'});
    const result=states[0].game.trialMeeting.simple.result, [b,r]=['blue','red'].map(color=>after.rolls[color].total);
    assert.equal(result.winner,b>r ? 'blue' : r>b ? 'red' : null);
    if (result.winner) assert.equal(states[0].game.players[result.winner].trialFame,25);
    states=await action(0,{type:'trial-continue'});
    if (result.winner === 'blue') { assert.equal(states[0].game.trialMeeting.stage,'spoils'); assert.equal(states[0].game.trialMeeting.winner,'blue'); }
    else { assert.equal(states[0].game.trialMeeting,undefined); assert.deepEqual(states[0].pieces.blue,normalizedNode(destination)); }
  } finally { for (const ws of sockets) ws.terminate(); }
  });
});
