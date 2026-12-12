import test from 'node:test';
import assert from 'node:assert/strict';
import schedules from '../src/theme-schedules.json' with { type: 'json' };

test('alternative theme effects retain their separate play schedules', () => {
  const find = name => Object.entries(schedules).find(([path]) => path.endsWith(`-${name}.webp`))[1];
  assert.deepEqual(find('dioskouroi'), ['voyage', 'storm-resolution']);
  assert.deepEqual(find('kothar'), ['oracle', 'dice']);
  assert.deepEqual(find('intercept'), ['trade', 'voyage']);
  assert.deepEqual(find('divine-patroness'), ['voyage', 'dice']);
});

test('alternative schedule labels are readable on play buttons', async () => {
  const { scheduleLabel } = await import('../src/theme-implementation.ts');
  assert.deepEqual(schedules['/cards/theme/024-dioskouroi.webp'].map(scheduleLabel), ['Voyage', 'Storm-Resolution']);
  assert.deepEqual(schedules['/cards/theme/033-kothar.webp'].map(scheduleLabel), ['Oracle', 'Dice']);
});

test('dice timing follows unresolved rolls for every player', async () => {
  const { diceScheduleAvailable, themeScheduleAvailable } = await import('../src/theme-implementation.ts');
  const card = '/cards/theme/036-divine-patroness.webp';
  const storm = {stormEncounter:{stage:'result',roll:{dice:[2,4]}},themeSchedule:'storm-resolution'};
  assert.equal(diceScheduleAvailable(storm), true);
  assert.equal(themeScheduleAvailable(card,storm,schedules), true);
  assert.equal(diceScheduleAvailable({stormEncounter:{stage:'cargo',roll:{dice:[2,4]}}}), false);
  assert.equal(diceScheduleAvailable({stormGroup:{stage:'preparing',players:{blue:{stage:'roll'},red:{stage:'result',roll:{dice:[1,3]}}}}}), true);
  assert.equal(diceScheduleAvailable({stormGroup:{stage:'sweeping',players:{red:{stage:'result',roll:{dice:[1,3]}}}}}), false);
  for (const palaceChoice of ['diplomacy','sack']) {
    const game={phase:'hospitality',encounterStep:'hosting',palaceChoice,[palaceChoice]:{roll:{dice:[1,2]}}};
    assert.equal(diceScheduleAvailable(game), true);
    game[palaceChoice].loading=true;
    if (palaceChoice === 'sack') assert.equal(diceScheduleAvailable(game), false);
    game.encounterStep='helen';
    assert.equal(diceScheduleAvailable(game), false);
  }
  for (const roll of ['contestRoll','warriorPoetRoll']) {
    const game={phase:'hospitality',encounterStep:'hosting',palaceChoice:'hospitality',encounter:{drawPending:true,[roll]:[1,2]}};
    assert.equal(diceScheduleAvailable(game), true);
    game.encounter.drawPending=false;
    assert.equal(diceScheduleAvailable(game), false);
  }
  assert.equal(diceScheduleAvailable({phase:'voyage'}), false);
});

test('voyage timing highlights unfinished cards only in matching windows', async () => {
  const { highlightedThemeSchedule, isThemePlayable } = await import('../src/theme-implementation.ts');
  const pre = '/cards/theme/019-doldrums.webp';
  const inter = '/cards/theme/026-intercept.webp';
  const both = '/cards/theme/024-dioskouroi.webp';
  assert.equal(isThemePlayable(pre), true);
  assert.equal(isThemePlayable(inter), true);
  const window = {themeSchedule:'voyage',phase:'voyage',voyageStage:'inter-voyage'};
  // Every Voyage card shares the windows before week 1 and between weeks.
  for (const card of [pre, both, inter]) assert.equal(highlightedThemeSchedule(card,window,schedules), 'voyage');
  assert.equal(highlightedThemeSchedule(pre,{...window,preVoyage:true},schedules), 'voyage');
  assert.equal(highlightedThemeSchedule(pre,{...window,doldrums:true},schedules), null);
  assert.equal(highlightedThemeSchedule(pre,{...window,voyageStage:'select',themeSchedule:null},schedules), null);
  assert.equal(highlightedThemeSchedule(pre,{themeSchedule:'storm-resolution'},schedules), null);
  assert.equal(highlightedThemeSchedule(inter,{},schedules), null);
  assert.equal(highlightedThemeSchedule('/cards/theme/036-divine-patroness.webp',{stormEncounter:{stage:'result',roll:{dice:[1,2]}}},schedules), 'dice');
});

test('storm resolution timing highlights all matching cards throughout the schedule', async () => {
  const { highlightedThemeSchedule, isThemePlayable } = await import('../src/theme-implementation.ts');
  const cards = Object.keys(schedules).filter(path => schedules[path].includes('storm-resolution'));
  assert.equal(cards.length, 4);
  for (const card of cards) {
    assert.equal(isThemePlayable(card), card.endsWith('-sea-god.webp') || card.endsWith('-man-overboard.webp') || card.endsWith('-dioskouroi.webp') || card.endsWith('-kothar.webp') || card.endsWith('-kinyras.webp') || card.endsWith('-divine-patroness.webp'));
    assert.equal(highlightedThemeSchedule(card, {themeSchedule:'storm-resolution', stormEncounter:{stage:'roll'}}, schedules), 'storm-resolution');
    assert.equal(highlightedThemeSchedule(card, {themeSchedule:'voyage'}, schedules), null);
  }
  assert.equal(highlightedThemeSchedule('/cards/theme/019-doldrums.webp', {themeSchedule:'storm-resolution'}, schedules), null);
  assert.equal(highlightedThemeSchedule('/cards/theme/036-divine-patroness.webp', {themeSchedule:'voyage'}, schedules), 'voyage');
  assert.equal(highlightedThemeSchedule('/cards/theme/036-divine-patroness.webp', {themeSchedule:'storm-resolution', stormEncounter:{stage:'roll'}}, schedules), null);
  assert.equal(highlightedThemeSchedule('/cards/theme/036-divine-patroness.webp', {themeSchedule:'storm-resolution', stormEncounter:{stage:'result',roll:{dice:[1,2]}}}, schedules), 'dice');
});

test('Sea Peoples Raid highlights Sack Palace timing only before the attack roll', async () => {
  const { highlightedThemeSchedule, themeScheduleAvailable, isThemePlayable } = await import('../src/theme-implementation.ts');
  const cards=Object.keys(schedules).filter(path=>path.endsWith('-sea-peoples-raid.webp'));
  assert.equal(cards.length,2);
  const game={phase:'hospitality',encounterStep:'hosting',palaceChoice:'sack',sack:{roll:null},themeSchedule:'encounter'};
  for (const card of cards) {
    assert.deepEqual(schedules[card],['sack-palace']);
    assert.equal(isThemePlayable(card),true);
    assert.equal(themeScheduleAvailable(card,game,schedules),true);
    assert.equal(highlightedThemeSchedule(card,game,schedules),'sack-palace');
    for (const change of [{sack:{roll:{dice:[1,4]}}},{palaceChoice:'diplomacy'},{encounterStep:'helen'},{phase:'voyage'},{stormEncounter:{stage:'roll'}},{stormGroup:{stage:'preparing'}},{sack:null}]) {
      const other={...game,...change};
      assert.equal(themeScheduleAvailable(card,other,schedules),false);
      assert.equal(highlightedThemeSchedule(card,other,schedules),null);
    }
  }
});

test('only cards that use adjacent allies show ship-to-ally links', async () => {
  const { usesAdjacentAllies } = await import('../src/theme-implementation.ts');
  for (const name of ['famine-relief','military-aid','knowledge-sharing','sea-peoples-raid','news-from-teukros']) assert.equal(usesAdjacentAllies(`/cards/theme/001-${name}.webp`),true);
  for (const name of ['diplomatic-marriage','a-caution-to-all','master-shipwork']) assert.equal(usesAdjacentAllies(`/cards/theme/001-${name}.webp`),false);
  assert.equal(usesAdjacentAllies(null),false);
});

test('diplomacy cards are available only during diplomacy timing', async () => {
  const { themeScheduleAvailable } = await import('../src/theme-implementation.ts');
  for (const name of ['military-aid','famine-relief','knowledge-sharing','diplomatic-marriage']) {
    const cards=Object.keys(schedules).filter(path=>path.endsWith(`-${name}.webp`));
    assert.ok(cards.length);
    for (const card of cards) {
      assert.equal(themeScheduleAvailable(card,{themeSchedule:'diplomacy'},schedules),true);
      for (const timing of ['voyage','encounter','oracle',null]) assert.equal(
        themeScheduleAvailable(card,{themeSchedule:timing},schedules),false);
    }
  }
});

 test('Master Shipwork is scheduled for repair and Paris setup', async () => {
  const { themeScheduleAvailable } = await import('../src/theme-implementation.ts');
  const card='/cards/theme/043-master-shipwork.webp';
  assert.deepEqual(schedules[card],['repair','paris']);
  assert.equal(themeScheduleAvailable(card,{themeSchedule:'paris'},schedules),true);
  assert.equal(themeScheduleAvailable(card,{themeSchedule:'repair'},schedules),true);
  assert.equal(themeScheduleAvailable(card,{themeSchedule:'voyage'},schedules),false);
});

test('Dioskouroi permits its voyage window and real storm effects', async () => {
  const {isThemePlayable,isThemeImplemented,themeScheduleAvailable}=await import('../src/theme-implementation.ts');
  const card='/cards/theme/024-dioskouroi.webp';
  assert.equal(isThemeImplemented(card),true); assert.equal(isThemePlayable(card),true);
  assert.equal(themeScheduleAvailable(card,{themeSchedule:'voyage',phase:'voyage',voyageStage:'inter-voyage'},schedules),true);
  assert.equal(themeScheduleAvailable(card,{themeSchedule:'voyage',phase:'end'},schedules),false);
  assert.equal(themeScheduleAvailable(card,{themeSchedule:'storm-resolution',stormEncounter:{stage:'roll'}},schedules),true);
  assert.equal(themeScheduleAvailable(card,{themeSchedule:'storm-resolution',stormEncounter:{stage:'result'}},schedules),true);
  assert.equal(themeScheduleAvailable(card,{themeSchedule:'storm-resolution',stormEncounter:{stage:'cargo'}},schedules),false);
  assert.equal(themeScheduleAvailable(card,{themeSchedule:'storm-resolution',stormEncounter:{stage:'roll',source:'leviathan'}},schedules),false);
});

test('Kothar Oracle timing requires an eligible palace or an open dice window', async () => {
  const {isThemePlayable,isThemeImplemented,themeScheduleAvailable}=await import('../src/theme-implementation.ts');
  const card='/cards/theme/033-kothar.webp';
  assert.equal(isThemePlayable(card),true); assert.equal(isThemeImplemented(card),true);
  for (const palaceId of ['lapethos','enkomi','kition','paphos','kourion','byblos','sidon','tyre','kanopos','thebes','pelusium'])
    assert.equal(themeScheduleAvailable(card,{phase:'hospitality',encounterStep:'oracle',palaceId,themeSchedule:'oracle'},schedules),true,palaceId);
  for (const palaceId of ['ugarit','nerabos','ura','ashdod','libya','askalon','awarna','house-of-mopsos'])
    assert.equal(themeScheduleAvailable(card,{phase:'hospitality',encounterStep:'oracle',palaceId,themeSchedule:'oracle'},schedules),false,palaceId);
  assert.equal(themeScheduleAvailable(card,{phase:'hospitality',encounterStep:'hosting',palaceId:'tyre',themeSchedule:'encounter'},schedules),false);
  assert.equal(themeScheduleAvailable(card,{phase:'hospitality',encounterStep:'oracle',palaceId:'tyre',helenLook:{},themeSchedule:'oracle'},schedules),false);
  assert.equal(themeScheduleAvailable(card,{themeSchedule:'storm-resolution',stormEncounter:{stage:'result',roll:{dice:[1,2]}}},schedules),true);
});

test('Kinyras Oracle timing requires Cyprus, Hatti, or Syria or an open dice window', async () => {
  const {isThemePlayable,isThemeImplemented,themeScheduleAvailable}=await import('../src/theme-implementation.ts');
  const card='/cards/theme/034-kinyras.webp';
  assert.equal(isThemePlayable(card),true); assert.equal(isThemeImplemented(card),true);
  for (const palaceId of ['lapethos','enkomi','kition','paphos','kourion','house-of-mopsos','ura','nerabos','ugarit'])
    assert.equal(themeScheduleAvailable(card,{phase:'hospitality',encounterStep:'oracle',palaceId,themeSchedule:'oracle'},schedules),true,palaceId);
  for (const palaceId of ['byblos','sidon','tyre','kanopos','thebes','pelusium','ashdod','libya','askalon','awarna'])
    assert.equal(themeScheduleAvailable(card,{phase:'hospitality',encounterStep:'oracle',palaceId,themeSchedule:'oracle'},schedules),false,palaceId);
  assert.equal(themeScheduleAvailable(card,{phase:'hospitality',encounterStep:'hosting',palaceId:'ura'},schedules),false);
  assert.equal(themeScheduleAvailable(card,{phase:'hospitality',encounterStep:'oracle',palaceId:'ura',helenLook:{}},schedules),false);
  assert.equal(themeScheduleAvailable(card,{themeSchedule:'storm-resolution',stormEncounter:{stage:'result',roll:{dice:[1,2]}}},schedules),true);
});

test('Begging Off highlights only for holders answering an alliance attempt', async () => {
  const {highlightedThemeSchedule,isThemePlayable,themeScheduleAvailable}=await import('../src/theme-implementation.ts');
  const card='/cards/theme/001-begging-off.webp';
  const game={phase:'hospitality',encounterStep:'hosting',palaceChoice:'diplomacy',diplomacy:{roll:null},activePlayer:'blue',themeSchedule:'diplomacy',beggingResponse:{players:['red','green'],passed:['green']}};
  assert.deepEqual(schedules[card],['diplomacy']);
  assert.equal(isThemePlayable(card),true);
  assert.equal(highlightedThemeSchedule(card,game,schedules,'red'),'diplomacy');
  assert.equal(themeScheduleAvailable(card,game,schedules),true);
  for (const viewer of ['blue','green',undefined]) assert.equal(highlightedThemeSchedule(card,game,schedules,viewer),null);
  const {beggingResponse,...waiting}=game;
  assert.equal(highlightedThemeSchedule(card,waiting,schedules,'red'),null);
  assert.equal(themeScheduleAvailable(card,waiting,schedules),false);
});

test('Night Attack is available after hospitality gifts and before Helen', async () => {
  const {themeSchedule}=await import('../src/turn-game.ts');
  const {themeScheduleAvailable,highlightedThemeSchedule}=await import('../src/theme-implementation.ts');
  const card='/cards/theme/013-night-attack.webp';
  const game={phase:'hospitality',encounterStep:'hosting',palaceChoice:'hospitality',palaceId:'ugarit',encounter:{name:'Feast',drawPending:true,needsValue:false}};
  assert.deepEqual(schedules[card],['hospitality']);
  game.themeSchedule=themeSchedule(game); assert.equal(themeScheduleAvailable(card,game,schedules),false);
  game.encounter.drawPending=false; game.encounter.portPending=true; game.themeSchedule=themeSchedule(game);
  assert.equal(game.themeSchedule,'hospitality'); assert.equal(themeScheduleAvailable(card,game,schedules),true);
  assert.equal(highlightedThemeSchedule(card,game,schedules),'hospitality');
  game.encounter.portPending=false; assert.equal(themeScheduleAvailable(card,game,schedules),true);
  game.encounterStep='helen'; game.themeSchedule=themeSchedule(game); assert.equal(themeScheduleAvailable(card,game,schedules),false);
  game.encounterStep='hosting'; game.encounter.name='Ambush'; game.themeSchedule=themeSchedule(game); assert.equal(themeScheduleAvailable(card,game,schedules),false);
});

test('Storm Reverses is available only in a player’s storm response window', async () => {
  const { themeScheduleAvailable, highlightedThemeSchedule }=await import('../src/theme-implementation.ts');
  const card='/cards/theme/039-storm-reverses.webp';
  assert.deepEqual(schedules[card],['voyage']);
  assert.equal(themeScheduleAvailable(card,{themeSchedule:'voyage'},schedules),false);
  const game={themeSchedule:'voyage',stormResponse:{players:['red'],passed:[]}};
  assert.equal(themeScheduleAvailable(card,game,schedules),true);
  assert.equal(highlightedThemeSchedule(card,game,schedules,'red'),'voyage');
  assert.equal(highlightedThemeSchedule(card,game,schedules,'blue'),null);
  game.stormResponse.passed.push('red');
  assert.equal(highlightedThemeSchedule(card,game,schedules,'red'),null);
});

test('Oracle timing highlights eligible cards and respects regional and timing restrictions', async () => {
  const { highlightedThemeSchedule } = await import('../src/theme-implementation.ts');
  const game = {phase:'hospitality', encounterStep:'oracle', themeSchedule:'oracle', palaceId:'ugarit'};
  for (const card of Object.keys(schedules).filter(path => schedules[path].includes('oracle') && !/-(kothar|kinyras)\.webp$/.test(path))) {
    assert.equal(highlightedThemeSchedule(card, game, schedules, 'blue'), 'oracle', card);
    assert.equal(highlightedThemeSchedule(card, {...game, themeSchedule:'encounter'}, schedules, 'blue'), null, card);
  }
  const kothar = '/cards/theme/033-kothar.webp';
  assert.equal(highlightedThemeSchedule(kothar, game, schedules, 'blue'), null);
  assert.equal(highlightedThemeSchedule(kothar, {...game, palaceId:'tyre'}, schedules, 'blue'), 'oracle');
  assert.equal(highlightedThemeSchedule(kothar, {...game, palaceId:'tyre', helenLook:{}}, schedules, 'blue'), null);
});

test('Shifting Wind is highlighted only between voyages, never during a storm response', async () => {
  const { themeScheduleAvailable, highlightedThemeSchedule } = await import('../src/theme-implementation.ts');
  const card='/cards/theme/020-shifting-wind.webp';
  const game={phase:'voyage',voyageStage:'inter-voyage',themeSchedule:'voyage'};
  assert.equal(themeScheduleAvailable(card,game,schedules),true);
  assert.equal(highlightedThemeSchedule(card,game,schedules,'red'),'voyage');
  for (const change of [{voyageStage:'resolve'},{voyageStage:'select'},{stormResponse:{players:['green'],passed:[]}}]) {
    assert.equal(themeScheduleAvailable(card,{...game,...change},schedules),false);
    assert.equal(highlightedThemeSchedule(card,{...game,...change},schedules,'red'),null);
  }
});

test('voyage cards do not highlight while voyages are queued or resolved', async () => {
  const {themeSchedule}=await import('../src/turn-game.ts');
  const {highlightedThemeSchedule}=await import('../src/theme-implementation.ts');
  const cards=['/cards/theme/025-leviathan.webp','/cards/theme/026-intercept.webp','/cards/theme/052-repairs-at-sea.webp'];
  for (const voyageStage of ['select','resolve','fair-wind','inter-voyage']) {
    const game={phase:'voyage',voyageStage}; game.themeSchedule=themeSchedule(game);
    for (const card of cards) assert.equal(highlightedThemeSchedule(card,game,schedules,'blue'),voyageStage==='inter-voyage' ? 'voyage' : null,`${card}: ${voyageStage}`);
  }
  const game={phase:'end',roundPhase:'voyage',activePlayer:'blue',voyageFinish:{player:'blue',confirmed:false}};
  game.themeSchedule=themeSchedule(game);
  assert.equal(highlightedThemeSchedule(cards[0],game,schedules,'blue'),'voyage');
});
