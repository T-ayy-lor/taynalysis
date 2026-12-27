/* Talebound map data.
   box = [x0, y0, x1, y1] of the image, in the game's map tiles (map 2910, "Tales of the Storyteller").
   Nothing here has a position: the maps start blank and the admin places every pin on the page (saved in pins.json).
   pin = the marker's picture in img/pins (the game's own icons: the bosses use their Talebound achievement's icon).
   Stages and counts come from the game's scenario table; directions are from community guides. */
const YT = (id, t) => `https://www.youtube.com/watch?v=${id}&t=${t}s`;
const TALES = [
  {
    id: 'darkhaven', name: 'Darkhaven', img: 'img/darkhaven.webp', box: [6.45, 4.65, 7.6, 5.4], scrollPin: 'page-darkhaven',
    pages: 16, pageName: 'Dark-Cursed Page', achievement: 'The Story of Darkhaven',
    sweep: 'Check both sides of the streets, open buildings and dead ends in town, the side paths on the way to Konrad, then the route to Alexandre.',
    stages: [
      { id: 't1', pin: 'templar', n: 1, name: 'The One Who Knocks', goal: 'Defeat the 3 Sanctified Templars' },
      { id: 't2', pin: 'konrad', n: 2, name: 'Righteous Cruelty', goal: 'Defeat Konrad von Sonnesheim' },
      { id: 't3', pin: 'bishop', n: 3, name: 'Sanguine Onslaught', goal: 'Confront the Bishop 3 times', how: 'A story event on the way to the last boss.' },
      { id: 't4', pin: 'alexandre', n: 4, name: 'Unholy Abomination', goal: 'Defeat Alexandre Dozsenc' }
    ],
    puzzles: [
      { id: 'mirror1', pin: 'mirror', name: 'First Darkhaven Mirror', kind: 'Mirror', how: 'Before you enter town, follow the outside approach and look along its left-hand edge for the mirror grid.' },
      { id: 'crate1', pin: 'crate', name: 'First Blood Crate', kind: 'Blood Crate', how: 'Go into town and check the building on your right.' },
      { id: 'mirror2', pin: 'mirror', name: 'Second Darkhaven Mirror', kind: 'Mirror', how: 'A raised stone platform along the outer wall, near the last boss. Seen during Righteous Cruelty.', video: YT('KVLzyH4hPNQ', 81) },
      { id: 'crate2', pin: 'crate', name: 'Second Blood Crate', kind: 'Blood Crate', how: 'Down in the crypts, between the stone walls. Seen during Unholy Abomination, before Alexandre dies.', video: YT('KVLzyH4hPNQ', 96) },
      { id: 'crate3', pin: 'crate', name: 'Third Blood Crate', kind: 'Blood Crate', how: "Go back to Konrad's chapel, climb to the upper-left wing and walk through the red mirror. Players say the mirror appears after the first two crates." }
    ]
  },
  {
    id: 'greenthistle', name: 'Greenthistle Wood', img: 'img/greenthistle.webp', box: [19.3, 27.3, 20.75, 28.2], scrollPin: 'page-greenthistle',
    pages: 11, pageName: 'Wood-Lost Page', achievement: 'The Stories of Greenthistle Wood',
    sweep: 'Look up as well as down: players report pages on hut roofs and lower platforms in both villages, and in clearings off the main road.',
    stages: [
      { id: 't1', pin: 'mobog', n: 1, name: 'Wilderness Reclaimed', goal: 'Defeat Mobog', how: 'The three bosses can be killed in any order.' },
      { id: 't2', pin: 'granny', n: 1, name: 'Wilderness Reclaimed', goal: 'Defeat Granny Greenthumb', how: 'The three bosses can be killed in any order.' },
      { id: 't3', pin: 'ylska', n: 1, name: 'Wilderness Reclaimed', goal: 'Defeat Ylska Vilefang', how: 'The three bosses can be killed in any order.' }
    ],
    puzzles: [
      { id: 'garden1', pin: 'garden', name: 'First Garden Trails', kind: 'Flowers', how: 'Take the dirt path west from the cobbled road. The plot is in the yellow-flower clearing on the right.', video: YT('WrOy9iU8zxA', 21) },
      { id: 'garden2', pin: 'garden', name: 'Second Garden Trails', kind: 'Flowers', how: 'Find the clearing with glowing green rings, follow its edge to the mossy rocks and go just down the slope. Orange mushrooms mark it.', video: YT('WrOy9iU8zxA', 111) },
      { id: 'vines1', pin: 'mushroom', name: 'First Vines Out', kind: 'Mushrooms', how: 'From the yellow-flower clearing, cross the cobbled road by the blue-lit post and head into the trees. It is beside dark boulders.', video: YT('WrOy9iU8zxA', 165) },
      { id: 'vines2', pin: 'mushroom', name: 'Second Vines Out', kind: 'Mushrooms', how: 'In the east village, go past the open shelter with the blue roof. The chest is against the big dark roots.', video: YT('WrOy9iU8zxA', 263) },
      { id: 'garden3', pin: 'garden', name: 'Third Garden Trails', kind: 'Flowers', how: 'The big 11×11 plot. Cross the carved bridge, keep the water on your left and follow the bank.', video: YT('WrOy9iU8zxA', 321) },
      { id: 'vines3', pin: 'mushroom', name: 'Third Vines Out', kind: 'Mushrooms', how: 'The square 6×6 patch straight ahead after the short wooden bridge in the west village.', video: YT('WrOy9iU8zxA', 652) }
    ]
  },
  {
    id: 'greywake', name: "Greywake's Expedition", img: 'img/greywake.webp', box: [33.75, 25.72, 35.15, 26.5], scrollPin: 'page-greywake',
    pages: 20, pageName: 'Whispering Expedition Page', achievement: "The Story of Greywake's Expedition",
    sweep: "Before Zzyg'th: the shoreline, the raised ground and the side paths by the naga sanctums. After Zzyg'th: the side paths around the eldritch sanctums.",
    stages: [
      { id: 't1', pin: 'naga', n: 1, name: 'Torrential Power', goal: 'Clear 2 naga sanctums' },
      { id: 't2', pin: 'zzygth', n: 2, name: 'Defy the Abyss', goal: "Defeat Zzyg'th, the Hadal Tyrant", how: 'Appears once both naga sanctums are clear.' },
      { id: 't3', pin: 'eldritch', n: 3, name: 'Sinister Forces', goal: 'Clear 3 eldritch sanctums' },
      { id: 't4', pin: 'chathoa', n: 4, name: 'Oppose the Unknown', goal: 'Defeat Chathoa, the Herald from Beyond', how: 'Appears once all three eldritch sanctums are clear.' }
    ],
    puzzles: [
      { id: 'pipe1', pin: 'pipe', name: 'First Leaky Pipe', kind: 'Pipes', how: 'A stone wall on the way to the first naga sanctum; the smallest board.' },
      { id: 'totem1', pin: 'totem', name: 'First Purifying Totem', kind: 'Totem', how: 'Follow the beach to the water at the cave mouth. Do it before Zzyg’th.' },
      { id: 'pipe2', pin: 'pipe', name: 'Second Leaky Pipe', kind: 'Pipes', how: 'Inside the naga sanctum route after the first clear. Look for candles and purple pipes.' },
      { id: 'pipe3', pin: 'pipe', name: 'Third Leaky Pipe', kind: 'Pipes', how: "The widest board, indoors in the eldritch sanctums. After Zzyg'th, before Chathoa." },
      { id: 'totem2', pin: 'totem', name: 'Second Purifying Totem', kind: 'Totem', how: "From the Watcher's Chest, take the path down behind it to the water and the cave with purple fields." },
      { id: 'totem3', pin: 'totem', name: 'Third Purifying Totem', kind: 'Totem', how: "From the Watcher's Chest, go up the stairs to the round stone platform and turn right. Kill the mini-boss first." },
      { id: 'watcher', pin: 'chest', name: "Watcher's Puzzle", kind: "Watcher's Chest", how: 'The three-eyed chest beside a brazier, on the raised path by the beach stairs. Close all three eyes, then open it.', video: YT('NR613cGpON8', 2) }
    ],
    extras: [
      { id: 'eye1', pin: 'eye', name: 'Eye 1: above the cave', how: 'From the first totem, chain the water uphill to the rock just above the cave mouth, on its right side.', video: YT('NR613cGpON8', 26) },
      { id: 'eye2', pin: 'eye', name: 'Eye 2: behind the chest', how: 'From the second totem, run the water around the purple field to the big boulder on the cliff edge.', video: YT('NR613cGpON8', 40) },
      { id: 'eye3', pin: 'eye', name: 'Eye 3: up the stairs, then right', how: 'From the third totem, use the floating totems to reach the upper rock by the room entrance.', video: YT('NR613cGpON8', 68) }
    ]
  },
  {
    id: 'grove', name: 'Grove of the Night Court', img: 'img/grove.webp', box: [28.4, 42.35, 29.3, 43], scrollPin: 'page-grove',
    pages: 5, pageName: 'Fae-Touched Page', achievement: 'The Verses of the Court of Night',
    sweep: 'Forest paths, raised platforms and side branches. The pages here look like cloth and use a different cursor, so hover over anything floating.',
    stages: [
      { id: 't1', pin: 'princes', n: 1, name: 'Malevolents', goal: 'Defeat the 3 Unseelie Princes' },
      { id: 't2', pin: 'maernok', n: 2, name: 'Crown of Horrors', goal: 'Defeat Maernok, the Nightmare King' },
      { id: 't3', pin: 'tilywth', n: 3, name: 'A Curious Court', goal: 'Defeat Tilywth, the Fairy Queen' }
    ],
    puzzles: [
      { id: 'jumper1', pin: 'frog', name: 'First Dream Jumper', kind: 'Lily pads', how: 'From the entry side of the giant trunk bridge, look left to a lower platform. Click the Mystic Jumper frog and hop the lily pads.', video: YT('v9U3o_wmu_k', 19) },
      { id: 'jumper2', pin: 'frog', name: 'Second Dream Jumper', kind: 'Lily pads', how: 'From the same side of the bridge, take the narrow branch on the right to the frog.', video: YT('v9U3o_wmu_k', 36) },
      { id: 'cube1', pin: 'cube', name: 'First Rubies Cube', kind: 'Gem cube', how: 'From the last landing of the second Dream Jumper, ride the whirlwind and Evade forward onto the platform above the first mini-boss.', video: YT('v9U3o_wmu_k', 48) },
      { id: 'match1', pin: 'flower', name: 'First Flower Match', kind: 'Match three', how: 'Ground level, at the end farthest from the entrance. After the first mini-boss.', video: YT('v9U3o_wmu_k', 106) },
      { id: 'cube2', pin: 'cube', name: 'Second Rubies Cube', kind: 'Gem cube', how: 'Take the ramp up from the first Flower Match board to the second tier.', video: YT('v9U3o_wmu_k', 133) },
      { id: 'match2', pin: 'flower', name: 'Second Flower Match', kind: 'Match three', how: 'From the second Rubies Cube, cross to the opposite side of the upper tier.', video: YT('v9U3o_wmu_k', 173) }
    ]
  },
  {
    id: 'quillgrave', name: 'Final Confrontation', img: 'img/quillgrave.webp', box: [49.8, 55.8, 50.6, 56.5],
    pages: 0,
    stages: [
      { id: 't1', pin: 'outfitter', n: 1, name: 'Old Friends', goal: 'Defeat the Outfitter' },
      { id: 't2', pin: 'scribe', n: 1, name: 'Old Friends', goal: 'Defeat the Scribe' },
      { id: 't3', pin: 'arcanist', n: 1, name: 'Old Friends', goal: 'Defeat the Arcanist' },
      { id: 't4', pin: 'storyteller', n: 2, name: 'Vanquish War', goal: 'Defeat the Storyteller' },
      { id: 't5', pin: 'antiquarian', n: 3, name: 'Old Foes', goal: 'Defeat the Antiquarian' },
      { id: 't6', pin: 'storyteller', n: 4, name: 'Confront Death', goal: 'Defeat the Storyteller' }
    ],
    puzzles: []
  }
];
