import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

import {
  parseDecklistText,
  exportDeckToText,
  createInitialRoomState,
  createPlayerState,
  applyTableAction,
  sanitizeRoomStateForPlayer,
  HIDDEN_CARD_DEF,
} from '../dist/shared/src/index.js';
import { RoomManager } from '../dist/server/src/roomManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

function makeCard(id, name, extra = {}) {
  return {
    id,
    name,
    manaCost: '{1}',
    cmc: 1,
    typeLine: 'Artifact',
    oracleText: 'Tap for mana.',
    colors: [],
    colorIdentity: [],
    imageUrl: `https://example.com/${id}.jpg`,
    ...extra,
  };
}

function makeSampleDeck() {
  return {
    id: 'deck-test-1',
    name: 'Test Commander Deck',
    format: 'commander',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    cards: [
      { card: makeCard('cmd-1', 'Atarka, World Render', { typeLine: 'Legendary Creature — Dragon' }), quantity: 1, board: 'commander' },
      { card: makeCard('c-1', 'Sol Ring'), quantity: 1, board: 'main' },
      { card: makeCard('c-2', 'Arcane Signet'), quantity: 1, board: 'main' },
      { card: makeCard('c-3', 'Forest', { typeLine: 'Basic Land — Forest' }), quantity: 6, board: 'main' },
      {
        card: makeCard('c-4', 'Delver of Secrets // Insectile Aberration', {
          typeLine: 'Creature — Human Wizard',
          backFace: {
            name: 'Insectile Aberration',
            imageUrl: 'https://example.com/delver-back.jpg',
            typeLine: 'Creature — Human Insect',
            manaCost: '',
            oracleText: 'Flying',
          },
        }),
        quantity: 2,
        board: 'main',
      },
      { card: makeCard('sb-1', 'Negate'), quantity: 2, board: 'sideboard' },
    ],
  };
}

test('deckParser handles Commander, Arena, Archidekt, Moxfield, Sideboard & roundtrip export', () => {
  const input = `
Commander
1 Atarka, World Render (SCD) 216 *CMDR*

Deck
1x Sol Ring (CMM) 972 [Ramp] *F*
4 Lightning Bolt (STA) 42
2 Delver of Secrets / Insectile Aberration (ISD) 51

Sideboard
SB: 2 Negate [Protection]
`;
  const parsed = parseDecklistText(input);
  assert.equal(parsed.length, 5);

  const cmd = parsed.find((c) => c.board === 'commander');
  assert.equal(cmd?.name, 'Atarka, World Render');
  assert.equal(cmd?.setCode, 'scd');
  assert.equal(cmd?.collectorNumber, '216');

  const sol = parsed.find((c) => c.name === 'Sol Ring');
  assert.equal(sol?.quantity, 1);
  assert.equal(sol?.setCode, 'cmm');

  const delver = parsed.find((c) => c.name.includes('Delver'));
  assert.equal(delver?.name, 'Delver of Secrets // Insectile Aberration');

  const sb = parsed.find((c) => c.board === 'sideboard');
  assert.equal(sb?.name, 'Negate');
  assert.equal(sb?.quantity, 2);

  const exported = exportDeckToText(makeSampleDeck());
  assert.match(exported, /Commander\n1 Atarka, World Render/);
  assert.match(exported, /Sideboard\n2 Negate/);
});

test('tableEngine manual operations and multiplayer privacy sanitizer', () => {
  let state = createInitialRoomState('TEST01', 'commander', 'p1', 'Alice');
  const bob = createPlayerState('p2', 'Bob', 1, 40);
  state = { ...state, players: [...state.players, bob] };

  // Alice loads deck (1 commander + 10 mainboard, sideboard stays out of library)
  state = applyTableAction(state, 'p1', {
    type: 'LOAD_DECK',
    deck: makeSampleDeck(),
    resetLife: true,
  });
  assert.equal(state.players[0].command.length, 1);
  assert.equal(state.players[0].library.length, 10);

  // Alice draws 3 cards
  state = applyTableAction(state, 'p1', { type: 'DRAW', count: 3 });
  assert.equal(state.players[0].hand.length, 3);
  assert.equal(state.players[0].library.length, 7);

  // Privacy check: Bob MUST NOT see Alice's hand or library cards
  const bobView1 = sanitizeRoomStateForPlayer(state, 'p2');
  assert.equal(bobView1.players[0].hand.length, 3);
  for (const c of bobView1.players[0].hand) {
    assert.equal(c.card.id, HIDDEN_CARD_DEF.id);
  }
  for (const c of bobView1.players[0].library) {
    assert.equal(c.card.id, HIDDEN_CARD_DEF.id);
  }

  // Alice plays a card face-down (morph) onto battlefield
  const playedCardId = state.players[0].hand[0].instanceId;
  state = applyTableAction(state, 'p1', {
    type: 'MOVE_CARD',
    instanceId: playedCardId,
    toZone: 'battlefield',
    faceDown: true,
    x: 40,
    y: 45,
  });
  assert.equal(state.players[0].battlefield.length, 1);
  assert.equal(state.players[0].battlefield[0].faceDown, true);

  // Alice sees real face-down card; Bob only sees hidden card back!
  const aliceView = sanitizeRoomStateForPlayer(state, 'p1');
  const bobView2 = sanitizeRoomStateForPlayer(state, 'p2');
  assert.notEqual(aliceView.players[0].battlefield[0].card.id, HIDDEN_CARD_DEF.id);
  assert.equal(bobView2.players[0].battlefield[0].card.id, HIDDEN_CARD_DEF.id);

  // Click to tap, add +1/+1 counters, turn face-up, clone
  state = applyTableAction(state, 'p1', { type: 'TAP_CARDS', instanceIds: [playedCardId] });
  assert.equal(state.players[0].battlefield[0].tapped, true);

  state = applyTableAction(state, 'p1', {
    type: 'UPDATE_COUNTER',
    instanceId: playedCardId,
    label: '+1/+1',
    delta: 2,
  });
  assert.equal(state.players[0].battlefield[0].counters[0].count, 2);

  state = applyTableAction(state, 'p1', { type: 'TOGGLE_FACE_DOWN', instanceId: playedCardId });
  const bobView3 = sanitizeRoomStateForPlayer(state, 'p2');
  assert.notEqual(bobView3.players[0].battlefield[0].card.id, HIDDEN_CARD_DEF.id);

  // Commander damage with life deduction
  state = applyTableAction(state, 'p2', {
    type: 'UPDATE_COMMANDER_DAMAGE',
    targetPlayerId: 'p2',
    fromPlayerId: 'p1',
    delta: 6,
    alsoAdjustLife: true,
  });
  assert.equal(state.players[1].commanderDamage['p1'], 6);
  assert.equal(state.players[1].life, 34);

  // Scry / peek top 3: put 1 bottom, 1 hand, 1 top
  const top3 = state.players[0].library.slice(0, 3);
  state = applyTableAction(state, 'p1', {
    type: 'REORDER_TOP_LIBRARY',
    peekCount: 3,
    dispositions: [
      { instanceId: top3[0].instanceId, destination: 'bottom' },
      { instanceId: top3[1].instanceId, destination: 'hand' },
      { instanceId: top3[2].instanceId, destination: 'top' },
    ],
  });
  assert.equal(state.players[0].library[0].instanceId, top3[2].instanceId);
  assert.equal(
    state.players[0].library[state.players[0].library.length - 1].instanceId,
    top3[0].instanceId
  );
});

test('Live HTTP API + 2-player WebSocket room sync & privacy', async () => {
  const testPort = 3491;
  const tmpStoreFile = path.join(os.tmpdir(), `manamat-test-${Date.now()}.json`);
  const serverEntry = path.join(rootDir, 'server/dist/server/src/index.js');
  const proc = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, PORT: String(testPort), DATA_FILE: tmpStoreFile },
    stdio: 'pipe',
  });

  let stderrBuf = '';
  proc.stderr.on('data', (c) => {
    stderrBuf += c.toString();
  });

  try {
    // Wait for server startup
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Server failed to start in time. stderr: ${stderrBuf}`)),
        8000
      );
      proc.stdout.on('data', (chunk) => {
        if (chunk.toString().includes('ManaMat server running')) {
          clearTimeout(timer);
          resolve();
        }
      });
      proc.on('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Server exited early with code ${code}. stderr: ${stderrBuf}`));
      });
    });

    // 1. Check /api/health (public) and verify unauthenticated protected routes return 401
    const health = await fetch(`http://127.0.0.1:${testPort}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);

    const unauthPrecons = await fetch(`http://127.0.0.1:${testPort}/api/precons`);
    assert.equal(unauthPrecons.status, 401);

    const unauthRooms = await fetch(`http://127.0.0.1:${testPort}/api/rooms`);
    assert.equal(unauthRooms.status, 401);

    // Helper to create test user accounts for authenticated API & WS play
    const registerUser = async (username, displayName) => {
      const r = await fetch(`http://127.0.0.1:${testPort}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: 'testpassword', displayName }),
      });
      assert.equal(r.status, 201);
      return r.json();
    };

    const aliceAcc = await registerUser('alice_p1', 'Alice');
    const bobAcc = await registerUser('bob_p2', 'Bob');
    const charlieAcc = await registerUser('charlie_p3', 'Charlie');
    const danaAcc = await registerUser('dana_p4', 'Dana');

    // 2. Check built-in precon endpoint (authenticated)
    const precon = await fetch(
      `http://127.0.0.1:${testPort}/api/precons/builtin-draconic-destruction`,
      { headers: { Authorization: `Bearer ${aliceAcc.token}` } }
    ).then((r) => r.json());
    assert.equal(precon.format, 'commander');
    assert.ok(precon.entries.length > 50);

    // 3. Connect Alice & Bob via WebSocket (first verify unauthenticated WS create is rejected!)
    const waitMessage = (ws, predicate) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('WS message timeout')), 5000);
        const handler = (raw) => {
          const msg = JSON.parse(raw.toString());
          if (predicate(msg)) {
            clearTimeout(timer);
            ws.off('message', handler);
            resolve(msg);
          }
        };
        ws.on('message', handler);
      });

    const guestWs = new WebSocket(`ws://127.0.0.1:${testPort}/ws`);
    await new Promise((res, rej) => { guestWs.once('open', res); guestWs.once('error', rej); });
    const guestErrP = waitMessage(guestWs, (m) => m.type === 'ERROR');
    guestWs.send(JSON.stringify({ type: 'CREATE_ROOM', playerName: 'Guest', format: 'commander' }));
    const guestErr = await guestErrP;
    assert.match(guestErr.message, /sign in/i);
    guestWs.close();

    const aliceWs = new WebSocket(`ws://127.0.0.1:${testPort}/ws`);
    await new Promise((res, rej) => {
      aliceWs.once('open', res);
      aliceWs.once('error', rej);
    });

    const joinedAlicePromise = waitMessage(aliceWs, (m) => m.type === 'ROOM_JOINED');
    aliceWs.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        playerName: 'Alice',
        format: 'commander',
        deck: makeSampleDeck(),
        authToken: aliceAcc.token,
      })
    );
    const joinedAlice = await joinedAlicePromise;
    assert.equal(joinedAlice.state.players.length, 1);

    // Check /api/rooms/:code summary
    const summary = await fetch(
      `http://127.0.0.1:${testPort}/api/rooms/${joinedAlice.roomCode}`,
      { headers: { Authorization: `Bearer ${aliceAcc.token}` } }
    ).then((r) => r.json());
    assert.equal(summary.playerCount, 1);

    const bobWs = new WebSocket(`ws://127.0.0.1:${testPort}/ws`);
    await new Promise((res, rej) => {
      bobWs.once('open', res);
      bobWs.once('error', rej);
    });
    const joinedBobPromise = waitMessage(bobWs, (m) => m.type === 'ROOM_JOINED');
    bobWs.send(
      JSON.stringify({
        type: 'JOIN_ROOM',
        roomCode: joinedAlice.roomCode,
        playerName: 'Bob',
        authToken: bobAcc.token,
      })
    );
    const joinedBob = await joinedBobPromise;
    assert.equal(joinedBob.state.players.length, 2);

    // Alice draws 2 cards; Bob receives sanitized STATE_UPDATE where Alice's hand is hidden
    const bobUpdatePromise = waitMessage(
      bobWs,
      (m) => m.type === 'STATE_UPDATE' && m.state.players[0].hand.length === 2
    );
    aliceWs.send(JSON.stringify({ type: 'ACTION', action: { type: 'DRAW', count: 2 } }));
    const bobUpdate = await bobUpdatePromise;
    assert.equal(bobUpdate.state.players[0].hand[0].card.id, HIDDEN_CARD_DEF.id);

    // 4. Open rooms API lists this public room
    const openRooms = await fetch(`http://127.0.0.1:${testPort}/api/rooms`, {
      headers: { Authorization: `Bearer ${aliceAcc.token}` },
    }).then((r) => r.json());
    assert.ok(openRooms.rooms.some((r) => r.roomCode === joinedAlice.roomCode && r.playerCount === 2));

    // 5. Players 3 & 4 (Charlie & Dana) join the same Commander pod
    const charlieWs = new WebSocket(`ws://127.0.0.1:${testPort}/ws`);
    await new Promise((res, rej) => { charlieWs.once('open', res); charlieWs.once('error', rej); });
    const joinedCharlieP = waitMessage(charlieWs, (m) => m.type === 'ROOM_JOINED');
    charlieWs.send(
      JSON.stringify({
        type: 'JOIN_ROOM',
        roomCode: joinedAlice.roomCode,
        playerName: 'Charlie',
        authToken: charlieAcc.token,
      })
    );
    const joinedCharlie = await joinedCharlieP;
    assert.equal(joinedCharlie.state.players.length, 3);

    const danaWs = new WebSocket(`ws://127.0.0.1:${testPort}/ws`);
    await new Promise((res, rej) => { danaWs.once('open', res); danaWs.once('error', rej); });
    const joinedDanaP = waitMessage(danaWs, (m) => m.type === 'ROOM_JOINED');
    danaWs.send(
      JSON.stringify({
        type: 'JOIN_ROOM',
        roomCode: joinedAlice.roomCode,
        playerName: 'Dana',
        authToken: danaAcc.token,
      })
    );
    const joinedDana = await joinedDanaP;
    assert.equal(joinedDana.state.players.length, 4);

    // 6. Alice disconnects and seamlessly reclaims her seat with her 2 drawn cards intact!
    aliceWs.close();
    await new Promise((r) => setTimeout(r, 120));
    const aliceWs2 = new WebSocket(`ws://127.0.0.1:${testPort}/ws`);
    await new Promise((res, rej) => { aliceWs2.once('open', res); aliceWs2.once('error', rej); });
    const rejoinedAliceP = waitMessage(aliceWs2, (m) => m.type === 'ROOM_JOINED');
    aliceWs2.send(
      JSON.stringify({
        type: 'JOIN_ROOM',
        roomCode: joinedAlice.roomCode,
        playerName: 'Alice',
        playerId: joinedAlice.playerId,
        authToken: aliceAcc.token,
      })
    );
    const rejoinedAlice = await rejoinedAliceP;
    assert.equal(rejoinedAlice.state.players.length, 4);
    assert.equal(rejoinedAlice.state.players[0].hand.length, 2);
    assert.notEqual(rejoinedAlice.state.players[0].hand[0].card.id, HIDDEN_CARD_DEF.id);

    // 7. Dana leaves voluntarily via LEAVE_ROOM -> pod drops cleanly back to 3 players
    const afterLeaveP = waitMessage(
      bobWs,
      (m) => m.type === 'STATE_UPDATE' && m.state.players.length === 3
    );
    danaWs.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
    const afterLeave = await afterLeaveP;
    assert.equal(afterLeave.state.players.length, 3);

    // 8. Non-host (Bob) cannot kick Charlie
    const nonHostErrP = waitMessage(bobWs, (m) => m.type === 'ERROR');
    bobWs.send(
      JSON.stringify({ type: 'KICK_PLAYER', targetPlayerId: joinedCharlie.playerId })
    );
    const nonHostErr = await nonHostErrP;
    assert.match(nonHostErr.message, /Only the room host/i);

    // 9. Host (Alice) kicks Charlie -> Charlie receives KICKED & room drops to 2 players
    const charlieKickedP = waitMessage(charlieWs, (m) => m.type === 'KICKED');
    const afterKickP = waitMessage(
      bobWs,
      (m) => m.type === 'STATE_UPDATE' && m.state.players.length === 2
    );
    aliceWs2.send(
      JSON.stringify({ type: 'KICK_PLAYER', targetPlayerId: joinedCharlie.playerId })
    );
    const [charlieKicked, afterKick] = await Promise.all([charlieKickedP, afterKickP]);
    assert.match(charlieKicked.reason, /kicked/i);
    assert.equal(afterKick.state.players.length, 2);

    // 10. Account registration, login, cloud deck sync, and logout
    const regRes = await fetch(`http://127.0.0.1:${testPort}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'igor_test', password: 'secretpassword', displayName: 'Igor' }),
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.ok(regData.token);
    assert.equal(regData.user.username, 'igor_test');

    // Duplicate username rejected
    const dupRes = await fetch(`http://127.0.0.1:${testPort}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'IGOR_TEST', password: 'secretpassword' }),
    });
    assert.equal(dupRes.status, 409);

    // Wrong password rejected
    const badLogin = await fetch(`http://127.0.0.1:${testPort}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'igor_test', password: 'wrongpassword' }),
    });
    assert.equal(badLogin.status, 401);

    // Valid login + save & read cloud deck
    const okLogin = await fetch(`http://127.0.0.1:${testPort}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'igor_test', password: 'secretpassword' }),
    });
    assert.equal(okLogin.status, 200);
    const loginData = await okLogin.json();
    const authHdr = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${loginData.token}`,
    };

    const sampleDeck = makeSampleDeck();
    const putDeck = await fetch(
      `http://127.0.0.1:${testPort}/api/decks/${encodeURIComponent(sampleDeck.id)}`,
      { method: 'PUT', headers: authHdr, body: JSON.stringify(sampleDeck) }
    );
    assert.equal(putDeck.status, 200);

    const listDecks = await fetch(`http://127.0.0.1:${testPort}/api/decks`, {
      headers: authHdr,
    }).then((r) => r.json());
    assert.equal(listDecks.decks.length, 1);
    assert.equal(listDecks.decks[0].name, sampleDeck.name);

    // 11. Friends, In-App Room Invite & Shared Game History between 2 accounts
    const regFriend = await fetch(`http://127.0.0.1:${testPort}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'friend_test', password: 'secretpassword', displayName: 'Elena' }),
    }).then((r) => r.json());
    const friendHdr = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${regFriend.token}`,
    };

    // Igor requests Elena -> Elena accepts -> both see accepted friendship
    const reqF = await fetch(`http://127.0.0.1:${testPort}/api/friends/request`, {
      method: 'POST',
      headers: authHdr,
      body: JSON.stringify({ username: 'friend_test' }),
    });
    assert.equal(reqF.status, 200);

    const accF = await fetch(`http://127.0.0.1:${testPort}/api/friends/respond`, {
      method: 'POST',
      headers: friendHdr,
      body: JSON.stringify({ userId: loginData.user.id, accept: true }),
    });
    assert.equal(accF.status, 200);

    // Igor creates a room authenticated, invites Elena in-app -> Elena sees invite on poll!
    const wsIgor = new WebSocket(`ws://127.0.0.1:${testPort}/ws`);
    await new Promise((res, rej) => { wsIgor.once('open', res); wsIgor.once('error', rej); });
    const igorJoinedP = waitMessage(wsIgor, (m) => m.type === 'ROOM_JOINED');
    wsIgor.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        playerName: 'Igor',
        format: 'commander',
        authToken: loginData.token,
      })
    );
    const igorJoined = await igorJoinedP;

    const invRes = await fetch(`http://127.0.0.1:${testPort}/api/invites`, {
      method: 'POST',
      headers: authHdr,
      body: JSON.stringify({ toUserId: regFriend.user.id, roomCode: igorJoined.roomCode }),
    });
    assert.equal(invRes.status, 201);

    const elenaSocial = await fetch(`http://127.0.0.1:${testPort}/api/social/poll`, {
      headers: friendHdr,
    }).then((r) => r.json());
    assert.equal(elenaSocial.friends.length, 1);
    assert.equal(elenaSocial.friends[0].status, 'accepted');
    assert.equal(elenaSocial.invites.length, 1);
    assert.equal(elenaSocial.invites[0].roomCode, igorJoined.roomCode);

    // Elena joins via WS with her authToken -> Igor saves game -> BOTH accounts get the match in history!
    const wsElena = new WebSocket(`ws://127.0.0.1:${testPort}/ws`);
    await new Promise((res, rej) => { wsElena.once('open', res); wsElena.once('error', rej); });
    const elenaJoinedP = waitMessage(wsElena, (m) => m.type === 'ROOM_JOINED');
    wsElena.send(
      JSON.stringify({
        type: 'JOIN_ROOM',
        roomCode: igorJoined.roomCode,
        playerName: 'Elena',
        authToken: regFriend.token,
      })
    );
    await elenaJoinedP;

    const histPost = await fetch(`http://127.0.0.1:${testPort}/api/history`, {
      method: 'POST',
      headers: authHdr,
      body: JSON.stringify({
        roomCode: igorJoined.roomCode,
        winnerName: 'Elena',
        notes: 'Great Commander game',
      }),
    });
    assert.equal(histPost.status, 201);

    const [igorHist, elenaHist] = await Promise.all([
      fetch(`http://127.0.0.1:${testPort}/api/history`, { headers: authHdr }).then((r) => r.json()),
      fetch(`http://127.0.0.1:${testPort}/api/history`, { headers: friendHdr }).then((r) => r.json()),
    ]);
    assert.equal(igorHist.history.length, 1);
    assert.equal(elenaHist.history.length, 1);
    assert.equal(elenaHist.history[0].winnerName, 'Elena');
    assert.equal(elenaHist.history[0].players.length, 2);

    wsIgor.close();
    wsElena.close();

    await fetch(`http://127.0.0.1:${testPort}/api/auth/logout`, {
      method: 'POST',
      headers: authHdr,
    });
    const afterLogout = await fetch(`http://127.0.0.1:${testPort}/api/auth/me`, {
      headers: authHdr,
    });
    assert.equal(afterLogout.status, 401);

    aliceWs2.close();
    bobWs.close();
    charlieWs.close();
    danaWs.close();
  } finally {
    proc.kill();
    try { fs.unlinkSync(tmpStoreFile); } catch {}
  }
});

test('RoomManager auto-kicks after 5-min inactivity and removes disconnected seats with host transfer', () => {
  const sent = new Map();
  const makeFakeWs = (label) => {
    sent.set(label, []);
    return {
      OPEN: 1,
      readyState: 1,
      send(raw) {
        sent.get(label).push(JSON.parse(raw));
      },
      close() {
        this.readyState = 3;
      },
    };
  };

  const rm = new RoomManager({
    inactivityTimeoutMs: 5 * 60 * 1000,
    disconnectGraceMs: 45 * 1000,
    sweepIntervalMs: 60_000,
  });

  try {
    const wsAlice = makeFakeWs('alice');
    const wsBob = makeFakeWs('bob');

    rm.createRoom(wsAlice, 'Alice', 'commander');
    const roomCode = sent.get('alice')[0].roomCode;
    rm.joinRoom(wsBob, roomCode, 'Bob');

    // Bob records activity at +4 min; Alice does nothing -> at +5m01s Alice (host) is auto-kicked and host transfers to Bob!
    const t0 = Date.now();
    // Simulate Bob staying active while Alice is idle past 5 min
    rm.recordActivity(wsBob);
    // Sweep at t0 + 5m01s: both idle if not refreshed; so advance Alice specifically by testing disconnect grace first
    rm.detachSocket(wsAlice);
    rm.sweepInactiveAndDisconnected(t0 + 46_000);

    const summaryAfterDisconnect = rm.getRoomSummary(roomCode);
    assert.equal(summaryAfterDisconnect?.playerCount, 1);
    assert.equal(summaryAfterDisconnect?.players[0].name, 'Bob');

    // Verify Bob became the new host
    const bobLatest = sent
      .get('bob')
      .filter((m) => m.type === 'STATE_UPDATE')
      .at(-1);
    assert.equal(bobLatest.state.hostId, bobLatest.state.players[0].id);

    // Now simulate Bob going AFK for > 5 minutes -> Bob gets KICKED and room cleans up completely!
    rm.sweepInactiveAndDisconnected(t0 + 5 * 60 * 1000 + 2000);
    assert.ok(sent.get('bob').some((m) => m.type === 'KICKED' && /inactivity/i.test(m.reason)));
    assert.equal(rm.getRoomSummary(roomCode), null);
  } finally {
    rm.dispose();
  }
});
