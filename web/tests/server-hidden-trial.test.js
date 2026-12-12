import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer, receive } from './helpers/server.js';
import { gridNodes, normalizedNode, reachableNodes } from '../src/voyage.ts';
import { shipWater } from '../src/storm-resolution.ts';
import { createTrial } from '../src/trial-multiplayer.ts';
import catalog from '../cards.json' with {type:'json'};
const hidden=catalog.theme.find(card=>card.endsWith('-hidden.webp'));

const path='/cards/voyage/001-winter-01.webp';
const origin=gridNodes.find(node=>shipWater(normalizedNode(node)) && reachableNodes(normalizedNode(node),'winter-1',{},true).some(target=>target.route.length>2 && target.route.slice(1).every(id=>shipWater(normalizedNode(gridNodes.find(point=>point.id===id))))));
const destination=origin && reachableNodes(normalizedNode(origin),'winter-1',{},true).find(node=>node.route.length>2 && node.route.slice(1).every(id=>shipWater(normalizedNode(gridNodes.find(point=>point.id===id)))));
assert.ok(destination, 'a water route with an intermediate node exists');
const meetingNode=gridNodes.find(node=>node.id===destination.route[1]);
const player=cards=>({voyageHand:cards,cargo:[],themeHand:[],voyageSeas:[],voyageThemePending:true,voyageStarted:true,voyageDone:false});
function room(solo=false) {
  return {boardVersion:2,lobby:{started:true,solo,seats:['blue','red','green'].map(color=>({color,name:color,token:color}))},pieces:{blue:normalizedNode(origin),red:normalizedNode(meetingNode),green:normalizedNode(gridNodes.find(node=>node.id==='18,7'))},storm:{x:0.99,y:0.99},voyages:{blue:'winter-1'},voyageInPlay:{blue:path},game:{turn:7,season:'winter',phase:'voyage',roundPhase:'voyage',voyageStage:'resolve',voyageResolution:['blue','red','green'],voyageCommitted:{blue:path},activePlayer:'blue',playerOrder:['blue','red','green'],doldrums:true,players:{blue:player([path]),red:player([]),green:player([])},helens:[]}};
}

test('a challenged hero may play Hidden, accept, or decline for one fame token', async () => {
  const avoid=room(), accept=room(), decline=room();
  for (const r of [avoid,accept]) { r.game.players.red.themeHand=[hidden]; r.decks={theme:{draw:[],discard:[]}}; }
  await withServer({rooms:{avoid,accept,decline}},async server=>{
  let sockets=[];
  async function connect(id){for(const color of ['blue','red','green']) sockets.push((await server.open(`room=${id}&token=${color}`)).socket);}
  async function action(index,body){const updates=Promise.all(sockets.map(ws=>receive(ws)));sockets[index].send(JSON.stringify(body));return updates;}
  function close(){for(const ws of sockets) ws.terminate();sockets=[];}
    await connect('avoid');
    let states=await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    assert.equal(states[0].game.trialMeeting.stage,'choice');
    states=await action(0,{type:'trial-meeting-choice',choice:'yes'});
    assert.equal(states[0].game.trialMeeting.stage,'challenge'); assert.equal(states[0].game.trialMeeting.challenger,'blue'); assert.equal(states[0].trialCombat,undefined);
    sockets[0].send(JSON.stringify({type:'trial-challenge-response',choice:'hidden'}));
    states=await action(1,{type:'trial-challenge-response',choice:'hidden'});
    assert.equal(states[1].game.trialMeeting,undefined); assert.deepEqual(states[1].game.players.red.themeHand,[]);
    assert.deepEqual(states[1].decks.theme.discard,[hidden]); assert.deepEqual(states[1].game.trialChallenges ?? [],[]);
    assert.deepEqual(states[1].pieces.blue,normalizedNode(destination));
    close(); await connect('accept');
    await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    await action(0,{type:'trial-meeting-choice',choice:'yes'});
    states=await action(1,{type:'trial-challenge-response',choice:'accept'});
    assert.equal(states[1].game.trialMeeting.stage,'combat'); assert.deepEqual(states[1].game.trialChallenges,['blue>red']); assert.deepEqual(states[1].game.players.red.themeHand,[hidden]);
    // Declining gives the challenger one fame token (25 fame) and uses the challenge; the voyage goes on.
    close(); await connect('decline');
    await action(0,{type:'move-ship',ship:'blue',node:destination.id});
    await action(0,{type:'trial-meeting-choice',choice:'yes'});
    sockets[0].send(JSON.stringify({type:'trial-challenge-response',choice:'decline'}));
    states=await action(1,{type:'trial-challenge-response',choice:'decline'});
    const count=Object.keys(states[1].game.players).length-1;
    assert.equal(states[1].game.trialMeeting,undefined); assert.equal(states[1].trialCombat,undefined); assert.deepEqual(states[1].game.trialChallenges,['blue>red']);
    assert.deepEqual(states[1].game.players.red.fameTokens,Array(count-1).fill('red')); assert.deepEqual(states[1].game.players.blue.fameTokens,[...Array(count).fill('blue'),'red']);
    assert.equal(states[1].game.players.red.trialFame,-25); assert.equal(states[1].game.players.blue.trialFame,25);
    assert.deepEqual(states[1].pieces.blue,normalizedNode(destination));
  });
});
