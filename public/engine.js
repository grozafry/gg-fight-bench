// Shared fight engine: characters, the move table, the rules text the brains read, and step resolution.
// Loaded by the browser (window.Engine) and by the server (require).
(function (root) {
  const ARENA = { W: 1000, WALL: 60, MIN_GAP: 60, START: [300, 700] };
  const MAX_HP = 100;
  const CHIP = 0.2, COUNTER = 1.25, ANTI_AIR = 1.5, WALL_SPLAT = 4;
  // Stamina: every move costs some; everyone recovers each step. Low stamina weakens attacks and guards.
  const MAX_STAMINA = 100, STAMINA_REGEN = 8;
  const MIN_POWER = 0.3;        // attack damage multiplier at 0 stamina (1.0 at full)
  const MAX_CHIP = 0.6;         // share of damage that leaks through a guard at 0 stamina (CHIP at full)
  const powerAt = (st) => MIN_POWER + (1 - MIN_POWER) * (st / MAX_STAMINA);
  const chipAt = (st) => CHIP + (MAX_CHIP - CHIP) * (1 - st / MAX_STAMINA);

  // Each character owns its full move table (movement and defence included), so any move can be tuned per character.
  // kind: move | guard | duck | parry | idle | attack | throw
  // h (attack height): high | mid | low | overhead | throw
  const CHARACTERS = {
    brawler: {
      name: 'Brawler', weapon: null, desc: 'Fights with fists and feet. Fast, short reach, can throw.',
      moves: {
        move_forward:  { kind: 'move', cost: 1, dx: 80, label: 'FWD', desc: 'step 80px toward the opponent' },
        move_backward: { kind: 'move', cost: 1, dx: -80, label: 'BACK', desc: 'step 80px away from the opponent' },
        dash_forward:  { kind: 'move', cost: 6, dx: 160, label: 'DASH', desc: 'rush 160px toward the opponent' },
        backdash:      { kind: 'move', cost: 6, dx: -150, label: 'BACKDASH', desc: 'quick 150px retreat' },
        jump:          { kind: 'move', cost: 5, dx: 0, air: true, label: 'JUMP', desc: 'jump straight up (airborne)' },
        jump_forward:  { kind: 'move', cost: 6, dx: 100, air: true, label: 'JUMP FWD', desc: 'jump 100px toward the opponent (airborne)' },
        jump_back:     { kind: 'move', cost: 6, dx: -100, air: true, label: 'JUMP BACK', desc: 'jump 100px away (airborne)' },
        block:         { kind: 'guard', cost: 2, guards: ['high', 'mid', 'overhead'], label: 'BLOCK', desc: 'standing guard: stops high, mid and overhead attacks' },
        low_block:     { kind: 'guard', cost: 2, guards: ['low', 'mid'], ducks: true, label: 'LOW BLOCK', desc: 'crouching guard: stops low and mid attacks, ducks under high attacks' },
        crouch:        { kind: 'duck', cost: 1, ducks: true, label: 'CROUCH', desc: 'duck: high attacks pass overhead; no guard' },
        parry:         { kind: 'parry', cost: 6, label: 'PARRY', desc: 'if an opponent strike (not a throw) connects this step, take no damage and stun the attacker for their next step' },
        wait:          { kind: 'idle', cost: 0, rest: 12, label: 'WAIT', desc: 'do nothing this step: stay in place, no attack, no defence; recover 12 extra stamina' },
        jab:           { kind: 'attack', cost: 4, h: 'high', range: 90, dmg: 5, speed: 4, label: 'JAB' },
        punch:         { kind: 'attack', cost: 6, h: 'high', range: 100, dmg: 8, speed: 3, label: 'PUNCH' },
        uppercut:      { kind: 'attack', cost: 10, h: 'mid', range: 90, dmg: 13, speed: 2, antiAir: true, label: 'UPPERCUT', note: 'anti-air' },
        low_kick:      { kind: 'attack', cost: 5, h: 'low', range: 105, dmg: 5, speed: 3, label: 'LOW KICK' },
        kick:          { kind: 'attack', cost: 9, h: 'mid', range: 125, dmg: 11, speed: 2, label: 'KICK' },
        high_kick:     { kind: 'attack', cost: 12, h: 'high', range: 135, dmg: 15, speed: 1, push: 55, label: 'HIGH KICK' },
        sweep:         { kind: 'attack', cost: 9, h: 'low', range: 120, dmg: 8, speed: 2, ducks: true, knockdown: true, label: 'SWEEP', note: 'the attacker is ducking during it; a clean hit knocks the target down' },
        double_kick:   { kind: 'attack', cost: 16, h: 'mid', range: 125, dmg: 18, speed: 1, push: 60, label: '2× KICK' },
        jump_kick:     { kind: 'attack', cost: 14, h: 'overhead', range: 100, dmg: 20, speed: 1, dx: 70, air: true, label: 'JUMP KICK', note: 'the attacker leaps 70px forward first and is airborne' },
        throw:         { kind: 'throw', cost: 12, h: 'throw', range: 75, dmg: 15, speed: 2, push: 80, label: 'THROW', note: 'unblockable: beats block, low_block and parry' },
      },
    },
    swordsman: {
      name: 'Swordsman', weapon: 'sword', desc: 'Fights with a sword. Long reach, mostly slower strikes.',
      moves: {
        move_forward:   { kind: 'move', cost: 1, dx: 80, label: 'FWD', desc: 'step 80px toward the opponent' },
        move_backward:  { kind: 'move', cost: 1, dx: -80, label: 'BACK', desc: 'step 80px away from the opponent' },
        dash_forward:   { kind: 'move', cost: 6, dx: 160, label: 'DASH', desc: 'rush 160px toward the opponent' },
        backdash:       { kind: 'move', cost: 6, dx: -150, label: 'BACKDASH', desc: 'quick 150px retreat' },
        jump:           { kind: 'move', cost: 5, dx: 0, air: true, label: 'JUMP', desc: 'jump straight up (airborne)' },
        jump_forward:   { kind: 'move', cost: 6, dx: 100, air: true, label: 'JUMP FWD', desc: 'jump 100px toward the opponent (airborne)' },
        jump_back:      { kind: 'move', cost: 6, dx: -100, air: true, label: 'JUMP BACK', desc: 'jump 100px away (airborne)' },
        block:          { kind: 'guard', cost: 2, guards: ['high', 'mid', 'overhead'], label: 'BLOCK', desc: 'standing guard with the blade: stops high, mid and overhead attacks' },
        low_block:      { kind: 'guard', cost: 2, guards: ['low', 'mid'], ducks: true, label: 'LOW BLOCK', desc: 'crouching guard with the blade: stops low and mid attacks, ducks under high attacks' },
        crouch:         { kind: 'duck', cost: 1, ducks: true, label: 'CROUCH', desc: 'duck: high attacks pass overhead; no guard' },
        parry:          { kind: 'parry', cost: 6, label: 'PARRY', desc: 'if an opponent strike (not a throw) connects this step, take no damage and stun the attacker for their next step' },
        wait:           { kind: 'idle', cost: 0, rest: 12, label: 'WAIT', desc: 'do nothing this step: stay in place, no attack, no defence; recover 12 extra stamina' },
        thrust:         { kind: 'attack', cost: 8, weapon: 'sword', h: 'mid', range: 165, dmg: 14, speed: 3, label: 'THRUST', note: 'long straight stab' },
        slash:          { kind: 'attack', cost: 10, weapon: 'sword', h: 'high', range: 145, dmg: 16, speed: 2, label: 'SLASH' },
        low_slash:      { kind: 'attack', cost: 9, weapon: 'sword', h: 'low', range: 140, dmg: 13, speed: 2, ducks: true, label: 'LOW SLASH', note: 'the attacker is ducking during it' },
        rising_slash:   { kind: 'attack', cost: 12, weapon: 'sword', h: 'mid', range: 120, dmg: 16, speed: 2, antiAir: true, label: 'RISING SLASH', note: 'anti-air' },
        overhead_slash: { kind: 'attack', cost: 18, weapon: 'sword', h: 'overhead', range: 140, dmg: 24, speed: 1, label: 'OVERHEAD', note: 'heavy downward chop' },
        spin_slash:     { kind: 'attack', cost: 18, weapon: 'sword', h: 'mid', range: 150, dmg: 22, speed: 1, push: 70, label: 'SPIN SLASH' },
        jump_slash:     { kind: 'attack', cost: 18, weapon: 'sword', h: 'overhead', range: 130, dmg: 20, speed: 1, dx: 70, air: true, label: 'JUMP SLASH', note: 'the attacker leaps 70px forward first and is airborne' },
        shoulder_bash:  { kind: 'attack', cost: 6, h: 'mid', range: 70, dmg: 6, speed: 4, push: 90, label: 'BASH', note: 'close-range shove that pushes the target far back' },
      },
    },
  };

  const charOf = (c) => CHARACTERS[c] || CHARACTERS.brawler;
  const movesOf = (c) => Object.keys(charOf(c).moves);
  const moveOf = (c, a) => charOf(c).moves[a] || null;
  const isAttackMove = (m) => !!m && (m.kind === 'attack' || m.kind === 'throw');
  const attacksOf = (c) => movesOf(c).filter((a) => isAttackMove(moveOf(c, a)));

  // Forced states that replace a planned move (not plannable).
  const FORCED = {
    get_up:  { label: 'GETTING UP', note: 'was knocked down and spent this step getting up (invulnerable, cannot act)' },
    stunned: { label: 'STUNNED', note: 'was stunned by a parry and could not act (defenceless)' },
  };

  // Every move name any character has (used to recognise move names in brain replies).
  const ACTIONS = [...new Set(Object.keys(CHARACTERS).flatMap(movesOf))];
  const labelOf = (a, c) => ((c && moveOf(c, a)) || Object.values(CHARACTERS).map((ch) => ch.moves[a]).find(Boolean) || FORCED[a] || {}).label || a;

  function moveLine(c, a) {
    const m = moveOf(c, a);
    if (isAttackMove(m)) return `- ${a}: ${m.h}, range ${m.range}, damage ${m.dmg}, speed ${m.speed}, stamina ${m.cost}${m.note ? ` — ${m.note}` : ''}`;
    return `- ${a}: ${m.desc} (stamina ${m.cost})`;
  }

  function moveList(c) {
    const of = (kinds) => movesOf(c).filter((a) => kinds.includes(moveOf(c, a).kind)).map((a) => moveLine(c, a));
    return [
      'Movement:', ...of(['move']),
      'Defence:', ...of(['guard', 'duck', 'parry']),
      'Other:', ...of(['idle']),
      'Attacks (height, range px, damage, speed, stamina cost):', ...of(['attack', 'throw']),
    ];
  }

  // Rules text for one brain: its own character's moves and the opponent's.
  function rulesText(mine = 'brawler', theirs = 'brawler') {
    const me = charOf(mine), them = charOf(theirs);
    const lines = [
      `CHARACTERS: you are a ${me.name} (${me.desc}) Your opponent is a ${them.name} (${them.desc})`,
      '',
      `YOUR MOVES (${me.name}; forward = toward the opponent)`, ...moveList(mine),
      '',
      `OPPONENT'S MOVES (${them.name})`, ...moveList(theirs),
      '',
      'RULES',
      '1. Each step both robots act at the same time. Movement resolves first; attacks are then checked at the new distance (an attack reaches if distance <= its range).',
      '2. Heights: high attacks miss ducking robots. Low attacks and throws miss airborne robots. Overhead attacks hit ducking robots.',
      '3. Guards: a guard stops the attack heights listed for it (a blocked attack still deals chip damage, see rule 9). Guards and parry do not stop throws.',
      '4. Parry: if an opponent strike connects during your parry, you take no damage and the attacker is stunned (cannot act, defenceless) for their next step.',
      `5. Trades, when both robots' attacks would land in the same step: a strike beats a throw; two throws cancel out; an anti-air attack beats an airborne attack; otherwise the higher speed wins and the slower attack is cancelled; equal speed means both land. The winner of a trade deals +${Math.round((COUNTER - 1) * 100)}% counter-hit damage.`,
      `6. Anti-air attacks deal x${ANTI_AIR} damage to airborne opponents.`,
      '7. Knockdown: attacks marked as knocking down put the opponent on the floor; their next step is spent getting up (invulnerable, cannot act).',
      `8. Stamina: max ${MAX_STAMINA}, both start full. Every move costs the stamina listed; everyone recovers ${STAMINA_REGEN} per step (wait recovers extra). A move always happens even with too little stamina; stamina just bottoms out at 0.`,
      `9. Stamina sets strength. Attack damage is multiplied by ${MIN_POWER} + ${1 - MIN_POWER} x (stamina/${MAX_STAMINA}) using the attacker's stamina at the start of the step (100% at full, ${MIN_POWER * 100}% at 0). Guards leak more when tired: a blocked attack deals ${CHIP * 100}% of its damage at full stamina, rising to ${MAX_CHIP * 100}% at 0 stamina (defender's stamina).`,
      `10. Clean hits push the opponent back; being pushed into a wall adds +${WALL_SPLAT} wall-splat damage.`,
      `11. Arena x runs from ${ARENA.WALL} to ${ARENA.W - ARENA.WALL}; robots start ${ARENA.START[1] - ARENA.START[0]}px apart. HP ${MAX_HP} each. Reduce the opponent to 0 HP to win. There is no points win when the regular moves run out: if nobody is at 0 HP, SUDDEN DEATH follows, where all damage is doubled and the fight goes on until a KO (only if a hard limit of extra moves is reached does the higher HP win). Moves used and remaining are given each turn.`,
    ];
    return lines.join('\n');
  }

  function newFighter(i, character = 'brawler') {
    return { x: ARENA.START[i], hp: MAX_HP, stamina: MAX_STAMINA, status: null, character };
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // fighters: [{x, hp, status, character}] ×2 (not mutated). planned: [action, action].
  function resolveStep(fighters, planned, opts = {}) {
    const f = fighters;
    const acts = [0, 1].map((i) => {
      if (f[i].status === 'down') return 'get_up';
      if (f[i].status === 'stunned') return 'stunned';
      return moveOf(f[i].character, planned[i]) ? planned[i] : 'wait';
    });
    const notes = acts.map((a) => (FORCED[a] ? `You ${FORCED[a].note}.` : ''));

    // Movement
    const x0 = f.map((x) => x.x);
    const dir = [Math.sign(x0[1] - x0[0]) || 1, Math.sign(x0[0] - x0[1]) || -1];
    const M = acts.map((a, i) => moveOf(f[i].character, a));   // each robot's move, from its own character's table
    const x1 = x0.map((x, i) => clamp(x + ((M[i] || {}).dx || 0) * dir[i], ARENA.WALL, ARENA.W - ARENA.WALL));
    const left = x0[0] <= x0[1] ? 0 : 1, right = 1 - left;
    const gap = x1[right] - x1[left];
    if (gap < ARENA.MIN_GAP) {
      const movers = [left, right].filter((i) => x1[i] !== x0[i]);
      const share = (ARENA.MIN_GAP - gap) / Math.max(movers.length, 1);
      for (const i of movers.length ? movers : [left, right]) x1[i] += i === left ? -share : share;
    }
    const dist = Math.abs(x1[0] - x1[1]);

    const air = M.map((m) => !!(m && m.air));
    const duck = M.map((m) => !!(m && m.ducks));
    const atk = M.map((m) => (isAttackMove(m) ? m : null));

    // Stage 1: does each attack physically reach?
    const reach = [null, null];
    for (let i = 0; i < 2; i++) {
      const j = 1 - i, k = atk[i];
      if (!k) continue;
      if (dist > k.range) reach[i] = 'range';
      else if (acts[j] === 'get_up') reach[i] = 'invuln';
      else if ((k.h === 'throw' || k.h === 'low') && air[j]) reach[i] = 'air';
      else if (k.h === 'high' && duck[j]) reach[i] = 'duck';
      else reach[i] = 'ok';
    }

    // Stage 2: trades between two landing attacks
    const interrupted = [false, false];
    let tech = false, tradeReason = '';
    if (reach[0] === 'ok' && reach[1] === 'ok') {
      const [A, B] = atk;
      const aAA = A.antiAir && air[1], bAA = B.antiAir && air[0];
      if (A.h === 'throw' && B.h === 'throw') tech = true;
      else if (A.h === 'throw' || B.h === 'throw') { interrupted[A.h === 'throw' ? 0 : 1] = true; tradeReason = 'strikes beat throws'; }
      else if (aAA !== bAA) { interrupted[aAA ? 1 : 0] = true; tradeReason = 'anti-air beats airborne attacks'; }
      else if (A.speed !== B.speed) { interrupted[A.speed < B.speed ? 0 : 1] = true; tradeReason = 'faster attack wins'; }
    }

    // Stage 3: apply. Strength comes from each robot's stamina at the start of the step.
    const sta = f.map((x) => (x.stamina ?? MAX_STAMINA));
    const power = sta.map(powerAt);
    const pct = (v) => `${Math.round(v * 100)}%`;
    const events = [], outcome = ['', ''], dmg = [0, 0], push = [0, 0], cleanPush = [false, false];
    const nextStatus = [null, null];
    for (let i = 0; i < 2; i++) {
      const j = 1 - i, k = atk[i];
      if (!k) continue;
      const weapon = k.weapon || null;
      const r = reach[i];
      if (r === 'range') { outcome[i] = `missed: out of range (distance ${Math.round(dist)}, range ${k.range})`; events.push({ type: 'whiff', by: i, weapon }); continue; }
      if (r === 'invuln') { outcome[i] = 'missed: opponent was getting up (invulnerable)'; events.push({ type: 'whiff', by: i, weapon }); continue; }
      if (r === 'air') { outcome[i] = 'missed: opponent was airborne'; events.push({ type: 'dodge', by: i, on: j, h: k.h, weapon }); continue; }
      if (r === 'duck') { outcome[i] = 'missed: opponent ducked under it'; events.push({ type: 'dodge', by: i, on: j, h: k.h, weapon }); continue; }
      if (tech) { outcome[i] = 'cancelled: both threw at once (throw tech)'; events.push({ type: 'tech', by: i }); continue; }
      if (interrupted[i]) { outcome[i] = `was interrupted by the opponent's ${acts[j]} (${tradeReason})`; events.push({ type: 'interrupt', by: i, weapon }); continue; }
      const def = M[j];
      const defWeapon = charOf(f[j].character).weapon;
      if (acts[j] === 'parry' && k.h !== 'throw') {
        nextStatus[i] = 'stunned';
        outcome[i] = 'was PARRIED: no damage, and you are stunned for your next step';
        events.push({ type: 'parry', by: i, on: j, h: k.h, weapon, defWeapon });
      } else if (def && def.kind === 'guard' && k.h !== 'throw' && def.guards.includes(k.h)) {
        const leak = chipAt(sta[j]);
        const d = Math.max(1, Math.round(k.dmg * power[i] * leak));
        dmg[j] += d; push[j] += 15;
        outcome[i] = `was blocked by ${acts[j]} (${d} chip damage; ${pct(leak)} leaked through their guard, your power ${pct(power[i])})`;
        events.push({ type: 'block', by: i, on: j, dmg: d, h: k.h, weapon, defWeapon, leak, power: power[i] });
      } else {
        const counter = interrupted[j];
        const antiAir = !!k.antiAir && air[j];
        const d = Math.max(1, Math.round(k.dmg * power[i] * (counter ? COUNTER : 1) * (antiAir ? ANTI_AIR : 1)));
        dmg[j] += d; push[j] += k.push || 40; cleanPush[j] = true;
        const tags = [counter && 'counter-hit', antiAir && 'anti-air', power[i] < 0.995 && `power ${pct(power[i])}`].filter(Boolean);
        outcome[i] = `HIT for ${d}${tags.length ? ` (${tags.join(', ')})` : ''}`;
        if (k.knockdown) { nextStatus[j] = 'down'; outcome[i] += ', knocked them down'; }
        events.push({ type: 'hit', by: i, on: j, dmg: d, counter, antiAir, h: k.h, move: acts[i], weapon, power: power[i] });
      }
    }

    const x2 = [...x1];
    for (let j = 0; j < 2; j++) {
      const away = j === left ? -1 : 1;
      const target = x1[j] + push[j] * away;
      x2[j] = clamp(target, ARENA.WALL, ARENA.W - ARENA.WALL);
      if (cleanPush[j] && target !== x2[j]) {
        dmg[j] += WALL_SPLAT;
        events.push({ type: 'splat', on: j, dmg: WALL_SPLAT });
        outcome[1 - j] += ` +${WALL_SPLAT} wall splat`;
      }
    }

    // Sudden death: every point of damage counts double (or opts.dmgMult).
    const mult = opts.dmgMult || 1;
    if (mult !== 1) {
      for (let j = 0; j < 2; j++) dmg[j] = Math.round(dmg[j] * mult);
      for (const e of events) if (typeof e.dmg === 'number') e.dmg = Math.round(e.dmg * mult);
    }

    // Pay for this step's move, then recover.
    const staAfter = [0, 1].map((i) => {
      const m = M[i] || {};
      return clamp(sta[i] - (m.cost || 0) + STAMINA_REGEN + (m.rest || 0), 0, MAX_STAMINA);
    });
    const after = [0, 1].map((i) => ({ x: x2[i], hp: Math.max(0, f[i].hp - dmg[i]), stamina: staAfter[i], status: nextStatus[i] }));
    return { planned: [...planned], acts, x0, x1, x2, dmg, events, outcome, notes, dist: Math.round(dist), interrupted, after };
  }

  const Engine = { ARENA, MAX_HP, MAX_STAMINA, powerAt, chipAt, FORCED, CHARACTERS, ACTIONS, movesOf, moveOf, attacksOf, isAttackMove, labelOf, rulesText, newFighter, resolveStep };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
  else root.Engine = Engine;
})(typeof window !== 'undefined' ? window : globalThis);
