import type { ImportedDeckPayload, PreconSummary } from '../../shared/src/index.js';
import { parseDecklistText } from '../../shared/src/index.js';

interface BuiltinPrecon {
  summary: PreconSummary;
  format: 'commander' | 'standard' | 'casual';
  decklist: string;
}

export const BUILTIN_PRECONS: BuiltinPrecon[] = [
  {
    summary: {
      code: 'SCD',
      fileName: 'builtin-draconic-destruction',
      name: 'Draconic Destruction (Starter Commander)',
      type: 'Commander Deck',
      releaseDate: '2022-12-02',
      source: 'builtin',
      description: 'Gruul (R/G) Dragons led by Atarka, World Render — ramp hard and swing with double-striking dragons.',
    },
    format: 'commander',
    decklist: `
Commander
1 Atarka, World Render

Deck
1 Dragonlord's Servant
1 Dragonspeaker Shaman
1 Llanowar Elves
1 Elvish Mystic
1 Beast Whisperer
1 Sakura-Tribe Elder
1 Wood Elves
1 Reclamation Sage
1 Drumhunter
1 Goreclaw, Terror of Qal Sisma
1 Savage Ventmaw
1 Scourge of Valkas
1 Steel Hellkite
1 Tyrant's Familiar
1 Utvara Hellkite
1 Verix Bladewing
1 Shivan Dragon
1 Flameblast Dragon
1 Furnace Whelp
1 Hoard-Smelter Dragon
1 Kilnmouth Dragon
1 Mordant Dragon
1 Opportunistic Dragon
1 Rapacious Dragon
1 Red Dragon
1 Green Dragon
1 Harbinger of the Hunt
1 Destructor Dragon
1 Loaming Shaman
1 Sol Ring
1 Arcane Signet
1 Gruul Signet
1 Talisman of Impulse
1 Mind Stone
1 Commander's Sphere
1 Dragon's Hoard
1 Swiftfoot Boots
1 Cultivate
1 Kodama's Reach
1 Rampant Growth
1 Farseek
1 Explosive Vegetation
1 Harmonize
1 Hunter's Insight
1 Return of the Wildspeaker
1 Shamanic Revelation
1 Beast Within
1 Chaos Warp
1 Blasphemous Act
1 Chain Reaction
1 Spit Flame
1 Sarkhan's Triumph
1 Crucible of Fire
1 Dragon Tempest
1 Elemental Bond
1 Garruk's Uprising
1 Frontier Siege
1 Rhythm of the Wild
1 Crucible of the Spirit Dragon
1 Haven of the Spirit Dragon
1 Command Tower
1 Path of Ancestry
1 Cinder Glade
1 Game Trail
1 Rootbound Crag
1 Gruul Turf
1 Rugged Highlands
1 Temple of Abandon
1 Kazandu Refuge
1 Myriad Landscape
1 Evolving Wilds
1 Terramorphic Expanse
14 Mountain
13 Forest
`,
  },
  {
    summary: {
      code: 'SCD',
      fileName: 'builtin-grave-danger',
      name: 'Grave Danger (Starter Commander)',
      type: 'Commander Deck',
      releaseDate: '2022-12-02',
      source: 'builtin',
      description: 'Dimir (U/B) Zombies led by Gisa and Geralf — fill your graveyard and reanimate an unstoppable undead horde.',
    },
    format: 'commander',
    decklist: `
Commander
1 Gisa and Geralf

Deck
1 Diregraf Captain
1 Death Baron
1 Cemetery Reaper
1 Lord of the Accursed
1 Undead Warchief
1 Diregraf Colossus
1 Cryptbreaker
1 Gravecrawler
1 Gray Merchant of Asphodel
1 Midnight Reaper
1 Plague Belcher
1 Fleshbag Marauder
1 Ravenous Rotbelly
1 Gleaming Overseer
1 Eternal Skylord
1 Lazotep Plating
1 Stitcher's Supplier
1 Mire Triton
1 Undead Augur
1 Havengul Runebinder
1 Forgotten Creation
1 Geralf's Mindcrusher
1 Butcher of Malakir
1 Liliana's Devotee
1 Tormod, the Desecrator
1 Cleaver Skaab
1 Corpse Augur
1 Wilhelt, the Rotcleaver
1 Champion of the Perished
1 Sol Ring
1 Arcane Signet
1 Dimir Signet
1 Talisman of Dominance
1 Charcoal Diamond
1 Sky Diamond
1 Commander's Sphere
1 Mind Stone
1 Wayfarer's Bauble
1 Lightning Greaves
1 Feed the Swarm
1 Go for the Throat
1 Murderous Rider
1 Counterspell
1 Negate
1 Fact or Fiction
1 Read the Bones
1 Sign in Blood
1 Distant Melody
1 Zombie Apocalypse
1 Living Death
1 Victimize
1 Dread Return
1 Buried Alive
1 Dark Salvation
1 Army of the Damned
1 Rooftop Storm
1 Endless Ranks of the Dead
1 Liliana's Mastery
1 Open the Graves
1 Dreadhorde Invasion
1 Command Tower
1 Path of Ancestry
1 Choked Estuary
1 Sunken Hollow
1 Darkwater Catacombs
1 Tainted Isle
1 Dimir Aqueduct
1 Dismal Backwater
1 Temple of Deceit
1 Unclaimed Territory
1 Mortuary Mire
1 Bojuka Bog
1 Evolving Wilds
14 Swamp
12 Island
`,
  },
  {
    summary: {
      code: 'SCD',
      fileName: 'builtin-token-triumph',
      name: 'Token Triumph (Starter Commander)',
      type: 'Commander Deck',
      releaseDate: '2022-12-02',
      source: 'builtin',
      description: 'Selesnya (G/W) Go-Wide Tokens led by Emmara, Soul of the Accord — flood the board with creatures and overrun.',
    },
    format: 'commander',
    decklist: `
Commander
1 Emmara, Soul of the Accord

Deck
1 Llanowar Elves
1 Avacyn's Pilgrim
1 Elvish Mystic
1 Soul Warden
1 Essence Warden
1 Mentor of the Meek
1 Selesnya Evangel
1 Trostani, Selesnya's Voice
1 Rhys the Redeemed
1 Maja, Bretagard Protector
1 Torens, Fist of the Angels
1 Cadira, Caller of the Small
1 Adeline, Resplendent Cathar
1 Queen Allenal of Ruadach
1 Hornet Queen
1 Avenger of Zendikar
1 Craterhoof Behemoth
1 Champion of Lambholt
1 Scute Swarm
1 Tireless Provisioner
1 Eternal Witness
1 Reclamation Sage
1 Wood Elves
1 Knight of Autumn
1 Jaspera Sentinel
1 Springleaf Drum
1 Sol Ring
1 Arcane Signet
1 Selesnya Signet
1 Talisman of Unity
1 Skullclamp
1 Idol of Oblivion
1 Swiftfoot Boots
1 Cultivate
1 Kodama's Reach
1 Rampant Growth
1 Farseek
1 Swords to Plowshares
1 Path to Exile
1 Generous Gift
1 Beast Within
1 Krosan Grip
1 Heroic Intervention
1 Rootborn Defenses
1 Unbreakable Formation
1 March of the Multitudes
1 Secure the Wastes
1 White Sun's Zenith
1 Martial Coup
1 Hour of Reckoning
1 Shamanic Revelation
1 Camaraderie
1 Overwhelming Stampede
1 Intangible Virtue
1 Collective Blessing
1 Beastmaster Ascension
1 Growing Rites of Itlimoc
1 Parallel Lives
1 Anointed Procession
1 Divine Visitation
1 Command Tower
1 Canopy Vista
1 Sunpetal Grove
1 Fortified Village
1 Temple of Plenty
1 Selesnya Sanctuary
1 Blossoming Sands
1 Gavony Township
1 Castle Ardenvale
1 Vitu-Ghazi, the City-Tree
1 Myriad Landscape
1 Evolving Wilds
14 Forest
13 Plains
`,
  },
  {
    summary: {
      code: 'CMD',
      fileName: 'builtin-izzet-spellslinger',
      name: 'Arcane Surge (Izzet Commander)',
      type: 'Commander Deck',
      releaseDate: '2024-04-19',
      source: 'builtin',
      description: 'Izzet (U/R) Spellslinger led by Niv-Mizzet, Parun — chain cantrips, draw cards, and burn the table.',
    },
    format: 'commander',
    decklist: `
Commander
1 Niv-Mizzet, Parun

Deck
1 Goblin Electromancer
1 Baral, Chief of Compliance
1 Guttersnipe
1 Young Pyromancer
1 Third Path Iconoclast
1 Talrand, Sky Summoner
1 Murmuring Mystic
1 Archmage Emeritus
1 Storm-Kiln Artist
1 Electrostatic Field
1 Firebrand Archer
1 Thermo-Alchemist
1 Veyran, Voice of Duality
1 Crackling Drake
1 Enigma Drake
1 Niv-Mizzet, the Firemind
1 Curiosity
1 Ophidian Eye
1 Tandem Lookout
1 Sol Ring
1 Arcane Signet
1 Izzet Signet
1 Talisman of Creativity
1 Mind Stone
1 Thought Vessel
1 Midnight Clock
1 Primal Amulet
1 Swiftfoot Boots
1 Lightning Greaves
1 Ponder
1 Preordain
1 Brainstorm
1 Opt
1 Consider
1 Serum Visions
1 Expressive Iteration
1 Faithless Looting
1 Frantic Search
1 Windfall
1 Wheel of Misfortune
1 Fact or Fiction
1 Dig Through Time
1 Treasure Cruise
1 Lightning Bolt
1 Abrade
1 Chaos Warp
1 Pongify
1 Rapid Hybridization
1 Reality Shift
1 Counterspell
1 Arcane Denial
1 Negate
1 Swan Song
1 An Offer You Can't Refuse
1 Dispel
1 Reverberate
1 Blasphemous Act
1 Vandalblast
1 Prismari Command
1 Jeska's Will
1 Thousand-Year Storm
1 Metallurgic Summonings
1 Shark Typhoon
1 Rhystic Study
1 Command Tower
1 Steam Vents
1 Sulfur Falls
1 Shivan Reef
1 Training Center
1 Cascade Bluffs
1 Frostboil Snarl
1 Izzet Boilerworks
1 Temple of Epiphany
1 Swiftwater Cliffs
1 Reliquary Tower
1 Mystic Sanctuary
12 Island
11 Mountain
`,
  },
  {
    summary: {
      code: 'STR',
      fileName: 'builtin-mono-red-aggro-60',
      name: 'Blazing Fury (60-Card Starter)',
      type: 'Starter Deck',
      releaseDate: '2024-07-05',
      source: 'builtin',
      description: 'Fast 60-card Mono-Red aggro & burn deck built for crisp 1v1 (20 life) matches.',
    },
    format: 'standard',
    decklist: `
Deck
4 Monastery Swiftspear
4 Goblin Guide
4 Eidolon of the Great Revel
4 Viashino Pyromancer
4 Bonecrusher Giant
4 Lightning Bolt
4 Lava Spike
4 Skewer the Critics
4 Searing Blaze
4 Light Up the Stage
2 Chandra, Torch of Defiance
18 Mountain

Sideboard
3 Smash to Smithereens
3 Roiling Vortex
3 Searing Blood
3 Skullcrack
3 Tormod's Crypt
`,
  },
  {
    summary: {
      code: 'STR',
      fileName: 'builtin-azorius-flyers-60',
      name: 'Skyward Tempo (60-Card Starter)',
      type: 'Starter Deck',
      releaseDate: '2024-07-05',
      source: 'builtin',
      description: 'Classic 60-card White/Blue Flyers & Tempo deck built for balanced 1v1 (20 life) duels.',
    },
    format: 'standard',
    decklist: `
Deck
4 Spectral Sailor
4 Mausoleum Wanderer
4 Empyrean Eagle
4 Supreme Phantom
4 Spell Queller
4 Brazen Borrower
2 Sephara, Sky's Blade
4 Swords to Plowshares
4 Counterspell
4 Opt
2 Rally of Wings
4 Hallowed Fountain
4 Glacial Fortress
4 Seachrome Coast
6 Island
6 Plains

Sideboard
3 Rest in Peace
3 Dovin's Veto
3 Disenchant
3 Mystical Dispute
3 Supreme Verdict
`,
  },
];

export function getBuiltinPreconPayload(fileName: string): ImportedDeckPayload | null {
  const found = BUILTIN_PRECONS.find((p) => p.summary.fileName === fileName);
  if (!found) return null;
  const parsed = parseDecklistText(found.decklist);
  return {
    name: found.summary.name,
    format: found.format,
    description: found.summary.description,
    entries: parsed.map((line) => ({
      quantity: line.quantity,
      name: line.name,
      setCode: line.setCode,
      collectorNumber: line.collectorNumber,
      board: line.board,
    })),
  };
}
