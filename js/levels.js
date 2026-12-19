/* Echoes of the Tide — dungeon maps.

   To add a dungeon, push another object onto LEVELS. Rows are ASCII:
     #  rock            =  one-way ledge (stand on it, jump or swim up through it)
     H  ladder          B  bank shrine (dry ledge: refill air, bank pearls)
     V  air vent        *  Echo Pearl spawn
     S  player spawn    1-3  lever for that channel
     x y z  gates on channel 1, 2, 3 (solid while the channel is closed)
     ~  outside the dungeon (solid, drawn as open sea: lets a map have any shape)
     O  hull breach (open tile drawn as a hole with sea pouring in)
   theme picks the look from THEMES in render.js (tiles, backdrop, water colour).
   With mirror:true you draw the left half and it is reflected to the right,
   which keeps versus maps fair. Water level L floods the bottom L tiers. */
'use strict';

const LEVELS = [
  {
    id: 'nave',
    theme: 'nave',
    name: 'The Drowned Nave',
    mirror: true,
    startLevel: 2, minLevel: 1, maxLevel: 4,
    channels: { 1: true, 2: false }, // true = open
    rows: [
      '####################',
      '#...................',
      '#...................',
      '#..S.B.....S......1.',
      '#=======H#####======',
      '#.......H...........',
      '#.......H...........',
      '#.*.....H.....*.....',
      '#####...H....####...',
      '#.......H===........',
      '#.......H...........',
      '#...........#####...',
      '#..*........#.*.....',
      '#===........#.......',
      '#.......H=======.yyy',
      '#.......H...........',
      '#.2.....H...........',
      '###.....H.....###...',
      '#.......H...........',
      '#====...H===.....===',
      '#.........*........x',
      '#............*.....x',
      '#...##.........##..x',
      '#.V.##...*.....##*.x',
      '####################',
    ],
  },
  {
    id: 'cistern',
    theme: 'cistern',
    name: 'The Twin Cisterns',
    mirror: true,
    startLevel: 2, minLevel: 1, maxLevel: 4,
    channels: { 1: false, 2: true },
    rows: [
      '####################',
      '#...................',
      '#...................',
      '#.B.S......S...1....',
      '#=====H###########==',
      '#.....H.............',
      '#.....H......*......',
      '#.....H....######...',
      '#..*..H.............',
      '###...H==.......====',
      '#.....H.............',
      '#.....H.....*.......',
      '#=====H...######..yy',
      '#.....H.............',
      '#2*...H.............',
      '###.......====......',
      '#.....H.............',
      '#.....H...*.........',
      '#.....H#####........',
      '#=====H........=====',
      '#........*..........',
      '#..........#####...x',
      '#....*.....#..*....x',
      '#.V........#.......x',
      '####################',
    ],
  },
  {
    id: 'spiral',
    theme: 'spiral',
    name: 'The Sunken Spiral',
    mirror: true,
    startLevel: 2, minLevel: 1, maxLevel: 4,
    channels: { 1: false },
    rows: [
      '~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~.............',
      '~#..~...............',
      '~.S...B.....S.......',
      '~=========H######===',
      '~~........H.........',
      '~.........H.........',
      '#..*......H....*....',
      '#=====....H...======',
      '~#........H.........',
      '~#....*...H.........',
      '#...======H===......',
      '#.........H.......1.',
      '#.*.......H.....====',
      '#=====....H.........',
      '~#........H.........',
      '~#........H...*.....',
      '#...====..H.=====...',
      '~.........H.........',
      '~~.*......H........x',
      '~~====....H........x',
      '~~~~......H.*......x',
      '~~~~..##..H....##...',
      '~~~~#V##.*H....##.*.',
      '~~~~~##~~~##########',
    ],
  },
  {
    id: 'gallery',
    theme: 'gallery',
    name: 'The Flooded Gallery',
    mirror: true,
    startLevel: 2, minLevel: 1, maxLevel: 4,
    channels: { 2: false },
    rows: [
      '~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~.............',
      '~~~.................',
      '#..B....S......S....',
      '#=====H#####...#####',
      '#.....H.............',
      '#.....H.......*.....',
      '#.....H..=======....',
      '#..*..H.............',
      '#=====H.............',
      '#.....H........2....',
      '#.....H....=========',
      '#.*...H.............',
      '#.....H.....*.......',
      '###...H...#####.....',
      '#.....H.............',
      '#.....H...........*.',
      '#=====H......yyyyyyy',
      '#.....H.............',
      '#..*..H.......*.....',
      '#.....H.===.........',
      '~#....H.......#.....',
      '~#....##......#..*..',
      '~#V...##..*...#..V..',
      '####################',
    ],
  },
  {
    id: 'shafts',
    theme: 'shafts',
    name: 'The Coral Shafts',
    mirror: true,
    startLevel: 2, minLevel: 1, maxLevel: 4,
    channels: { 3: true },
    rows: [
      '~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~.....~~~~',
      '~#.....~~~..........',
      '~.S..B......S.......',
      '~==H====##====H#####',
      '~~~H......#...H.....',
      '~~~H...*..#...H.....',
      '~~.H......#...H..*..',
      '~..H..=====...H.....',
      '~~.H..........H=====',
      '~*.H..........H.....',
      '~~=H==....##..H.....',
      '~~.H......##..H..3..',
      '~..H.*....##..H====.',
      '~~.H=====.....H.....',
      '~~~H..........H....z',
      '~~.H.....*....H....z',
      '~~.H..####....H....z',
      '~~~H..........H.....',
      '~~~H==....====H===..',
      '~~.H.........*H.....',
      '~#.H..........H...~~',
      '~..H..##......H*.~~~',
      '~.VH..##..*...H..~~~',
      '~################~~~',
    ],
  },
  {
    id: 'wreck',
    theme: 'wreck',
    name: 'The Sinking Galleon',
    mirror: true,
    startLevel: 2, minLevel: 1, maxLevel: 4,
    channels: { 1: false },
    rows: [
      '~~~~~~~~~~~~~~~~~~~~',
      '~~~.................',
      '~~~.................',
      '~~~.S..B..........S.',
      '~~##########H###==##',
      '~~#.........H.......',
      '~~#..*......H.......',
      '~~O.........H....*..',
      '~~#=====....H===....',
      '~~#.........H.......',
      '~~#....1....H.......',
      '~~#=========H===..xx',
      '~~#.........H.......',
      '~~~#..*.....H.......',
      '~~~#........H...*...',
      '~~~#===.....H.......',
      '~~~#.....==H==..====',
      '~~~~#......H........',
      '~~~~#..*...H...*....',
      '~~~~~#.....H##......',
      '~~~~~~#....H##..*...',
      '~~~~~~~#V..H........',
      '~~~~~~~~#..H........',
      '~~~~~~~~~#.H....*...',
      '~~~~~~~~~~##########',
    ],
  },
];

const TILE = { EMPTY: 0, ROCK: 1, LEDGE: 2, LADDER: 3, GATE: 4 };
const GATE_LETTERS = 'xyz';

/* Turn a level definition into a playable grid plus object lists. */
function buildLevel(def) {
  const rows = def.mirror ? def.rows.map(r => r + [...r].reverse().join('')) : def.rows.slice();
  const H = rows.length, W = rows[0].length;
  const lv = {
    def, W, H,
    tile: new Uint8Array(W * H), gateCh: new Uint8Array(W * H), outside: new Uint8Array(W * H),
    breaches: [],
    banks: [], vents: [], levers: [], spawns: [], spots: [], gates: [],
    minLevel: def.minLevel ?? 1, maxLevel: def.maxLevel ?? 4, startLevel: def.startLevel ?? 2,
  };
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const ch = rows[r][c] || '#', i = r * W + c;
      if (ch === '#') lv.tile[i] = TILE.ROCK;
      else if (ch === '~') { lv.tile[i] = TILE.ROCK; lv.outside[i] = 1; }
      else if (ch === 'O') lv.breaches.push({ c, r });
      else if (ch === '=') lv.tile[i] = TILE.LEDGE;
      else if (ch === 'H') lv.tile[i] = TILE.LADDER;
      else if (GATE_LETTERS.includes(ch)) {
        lv.tile[i] = TILE.GATE; lv.gateCh[i] = GATE_LETTERS.indexOf(ch) + 1;
        lv.gates.push({ c, r, ch: lv.gateCh[i] });
      }
      else if (ch === 'B') lv.banks.push({ c, r });
      else if (ch === 'V') lv.vents.push({ c, r });
      else if (ch === '*') lv.spots.push({ c, r, timer: 0, pearl: null });
      else if (ch === 'S') lv.spawns.push({ c, r });
      else if (ch >= '1' && ch <= '9') lv.levers.push({ c, r, ch: +ch, anim: 0 });
    }
  }
  // Vents blow up to the first rock above them.
  lv.vents.forEach((v, i) => {
    let top = v.r;
    while (top > 0 && lv.tile[(top - 1) * W + v.c] !== TILE.ROCK) top--;
    v.top = top; v.phase = i * 3.3;
  });
  // Spawn order alternates outer-left, outer-right, inner-left, inner-right.
  const s = lv.spawns.sort((a, b) => a.c - b.c), order = [];
  while (s.length) { order.push(s.shift()); if (s.length) order.push(s.pop()); }
  lv.spawns = order;
  return lv;
}
