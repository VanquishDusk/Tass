// Every fighter. dmg is what a clean hit does; knock is the shove, in metres
// per second, that it would give a normal-sized stickman.
const weapon = (gear, len, mass, dmg, knock, attacks, cool, extra) =>
  ({ gear, len, mass, dmg, knock, attacks, cool, snap: 1, ...extra });

export const GROUPS = [
  { id: 'rabble', name: 'Rabble' },
  { id: 'steel', name: 'Steel' },
  { id: 'ranged', name: 'Ranged' },
  { id: 'odd', name: 'Oddballs' },
];

const list = [
  { id: 'runt', group: 'rabble', name: 'Runt', cost: 30, hp: 50, size: 0.68, mass: 0.5, speed: 4.6,
    stance: 'fists', weapon: weapon(null, 0, 0, 9, 1.7, ['jab', 'hook'], 0.5), hat: 'propeller',
    blurb: 'Small, quick and furious. Best by the dozen.' },
  { id: 'brawler', group: 'rabble', name: 'Brawler', cost: 65, hp: 102, speed: 3.6,
    stance: 'fists', weapon: weapon(null, 0, 0, 15, 3.4, ['jab', 'hook', 'jab'], 0.62), hat: 'headband', gloves: true,
    blurb: 'Two fists and no plan.' },
  { id: 'clubber', group: 'rabble', name: 'Clubber', cost: 110, hp: 105, speed: 3.3,
    stance: 'one', weapon: weapon('club', 0.68, 0.13, 27, 5.2, ['chop', 'slash'], 1.15, { snap: 0.85 }), hat: 'bone',
    blurb: 'Bonk first. Launches people a decent way.' },
  { id: 'spearman', group: 'rabble', name: 'Spearman', cost: 120, hp: 88, speed: 3.3,
    stance: 'spear', weapon: weapon('spear', 1.35, 0.07, 35, 3, ['thrust'], 1.1), hat: 'straw',
    blurb: 'Out-reaches everyone. Hates being hugged.' },

  { id: 'swordsman', group: 'steel', name: 'Swordsman', cost: 220, hp: 125, speed: 3.4, armor: 0.12,
    stance: 'shield', weapon: weapon('sword', 0.82, 0.08, 34, 2.8, ['slash', 'chop'], 0.95), shield: { gear: 'round', arc: 0.35, soak: 0.7 }, hat: 'nasal',
    blurb: 'Sword, shield, sensible life choices.' },
  { id: 'bulwark', group: 'steel', name: 'Bulwark', cost: 230, hp: 190, mass: 1.6, speed: 2.4, armor: 0.2, poise: 1.8,
    stance: 'shield', weapon: weapon('shortsword', 0.5, 0.06, 20, 2.6, ['jab'], 0.95), shield: { gear: 'tower', arc: 0.1, soak: 0.88 }, hat: 'bucket',
    blurb: 'A door with legs. Arrows bounce right off.' },
  { id: 'berserker', group: 'steel', name: 'Berserker', cost: 310, hp: 170, speed: 4.7, poise: 1.4, leap: true,
    stance: 'dual', weapon: weapon('axe', 0.58, 0.09, 30, 3, ['flurry'], 0.95), dual: true, hat: 'horns',
    blurb: 'Two axes. Leaps in without looking.' },
  { id: 'knight', group: 'steel', name: 'Knight', cost: 480, hp: 300, mass: 2, speed: 2.7, armor: 0.32, poise: 2,
    stance: 'two', weapon: weapon('greatsword', 1.22, 0.16, 58, 6.5, ['cleave'], 1.35, { snap: 0.8 }), hat: 'helm', plate: true,
    blurb: 'Slow, shiny, and swings through a whole crowd.' },

  { id: 'archer', group: 'ranged', name: 'Archer', cost: 140, hp: 65, speed: 3.4,
    stance: 'bow', weapon: weapon(null, 0, 0, 10, 2, ['draw'], 1.9), bow: true, hat: 'feather',
    shot: { kind: 'arrow', speed: 24, range: 22, dmg: 29, knock: 2.2, spread: 0.028, gravity: 9 },
    blurb: 'Arrows arc, drop with distance and stay stuck in.' },
  { id: 'ninja', group: 'ranged', name: 'Ninja', cost: 270, hp: 92, speed: 5.4, leap: true,
    stance: 'throw', weapon: weapon(null, 0, 0, 12, 2, ['flick'], 0.85), hat: 'ninja',
    shot: { kind: 'star', speed: 21, range: 11, dmg: 12, knock: 1.2, spread: 0.05, gravity: 4, count: 3, fan: 0.09 },
    blurb: 'Three throwing stars at a time, always moving.' },
  { id: 'bomber', group: 'ranged', name: 'Bomber', cost: 320, hp: 75, speed: 3.2,
    stance: 'throw', weapon: weapon(null, 0, 0, 10, 2, ['toss'], 3), holds: 'bomb', hat: 'goggles',
    shot: { kind: 'bomb', speed: 12.5, range: 13, dmg: 62, knock: 10, spread: 0.06, gravity: 15, radius: 3, fuse: 1.6 },
    blurb: 'Bombs roll, bounce and do not check for friends.' },
  { id: 'musketeer', group: 'ranged', name: 'Musketeer', cost: 300, hp: 85, speed: 3,
    stance: 'gun', weapon: weapon('musket', 1, 0.08, 10, 2, ['aim'], 2.7), hat: 'tricorne',
    shot: { kind: 'ball', speed: 62, range: 24, dmg: 82, knock: 6.5, spread: 0.022, gravity: 3, recoil: 3 },
    blurb: 'One loud shot, then a long and awkward reload.' },
  { id: 'cannoneer', group: 'ranged', name: 'Cannoneer', cost: 560, hp: 140, mass: 1.5, speed: 2.2, poise: 0.8,
    stance: 'cannon', weapon: weapon('cannon', 0.85, 0.2, 10, 2, ['aim'], 4.2), hat: 'bicorne',
    shot: { kind: 'cannonball', speed: 27, range: 24, dmg: 85, knock: 13, spread: 0.02, gravity: 9, recoil: 9, pierce: 5 },
    blurb: 'Carries a ship’s cannon by hand. Falls over every shot.' },

  { id: 'medic', group: 'odd', name: 'Medic', cost: 180, hp: 100, speed: 3.6, role: 'medic',
    stance: 'staff', weapon: weapon('healstaff', 0.6, 0.05, 11, 2.4, ['chop'], 1.2), hat: 'nurse', heal: 30,
    blurb: 'Patches up whoever looks worst.' },
  { id: 'lancer', group: 'odd', name: 'Lancer', cost: 450, hp: 170, mass: 1.7, speed: 8.4, armor: 0.15, poise: 1.8, role: 'charge',
    stance: 'lance', weapon: weapon('lance', 1.7, 0.1, 62, 8.5, [], 0, { charge: true }), horse: true, hat: 'plume',
    blurb: 'Gallops on a stick horse. Cannot stop, will not stop.' },
  { id: 'windmage', group: 'odd', name: 'Wind mage', cost: 450, hp: 95, speed: 3.1,
    stance: 'staff', weapon: weapon('windstaff', 0.62, 0.05, 10, 2, ['cast'], 3.1), hat: 'wizard',
    shot: { kind: 'gust', speed: 13, range: 12, dmg: 13, knock: 10, spread: 0.03, gravity: 0, radius: 1.7 },
    blurb: 'Throws a whole crowd into the air. Lovely near a cliff.' },
  { id: 'giant', group: 'odd', name: 'Giant', cost: 1400, hp: 1250, size: 2.5, mass: 12, speed: 3, armor: 0.1, poise: 3,
    stance: 'one', weapon: weapon('trunk', 1.0, 0.1, 64, 13, ['smash'], 1.7, { snap: 0.62, radius: 0.16 }), hat: 'tuft',
    blurb: 'Swings a tree. Everyone goes flying.' },
  { id: 'king', group: 'odd', name: 'King', cost: 1850, hp: 1050, size: 1.6, mass: 5, speed: 3.5, armor: 0.3, poise: 3.5, leap: true,
    stance: 'two', weapon: weapon('kingsword', 1.3, 0.14, 88, 9, ['cleave', 'cleave', 'chop'], 1.05, { snap: 0.9 }), hat: 'crown', plate: true,
    blurb: 'Wears the crown. Wins the argument.' },
];

export const UNITS = {};
for (const u of list) {
  UNITS[u.id] = { size: 1, mass: 1, armor: 0, poise: 1, role: u.shot ? 'ranged' : 'melee', ...u };
}
export const UNIT_LIST = Object.values(UNITS);
