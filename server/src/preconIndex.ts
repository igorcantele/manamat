/**
 * Accent-insensitive search normalization so "Éowyn" === "eowyn", "Clavileño" === "clavileno", etc.
 */
export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Curated face & backup commanders for popular official Commander precons so
 * searching by commander name (e.g. "Éowyn", "Sauron", "Frodo", "Pantlaza", "Mothman")
 * matches instantly without waiting for individual deck JSON fetches.
 * Any unlisted commander is also resolved dynamically via Scryfall + MTGJSON fallback.
 */
export const PRECON_COMMANDER_INDEX: Record<string, string[]> = {
  // Built-in Starter / Commander Precons
  'builtin-draconic-destruction': ['Atarka, World Render'],
  'builtin-grave-danger': ['Gisa and Geralf'],
  'builtin-token-triumph': ['Emmara, Soul of the Accord'],
  'builtin-izzet-spellslinger': ['Niv-Mizzet, Parun'],

  // Lord of the Rings: Tales of Middle-earth (LTC)
  RidersOfRohan_LTC: ['Éowyn, Shieldmaiden', 'Aragorn, King of Gondor'],
  FoodAndFellowship_LTC: ['Frodo, Adventurous Hobbit', 'Sam, Loyal Attendant', 'Merry, Warden of Isengard', 'Pippin, Warden of Isengard'],
  TheHostsOfMordor_LTC: ['Sauron, Lord of the Rings', 'Saruman, the White Hand'],
  ElvenCouncil_LTC: ['Galadriel, Elven-Queen', 'Gandalf, Westward Voyager'],

  // Fallout (PIP)
  MutantMenace_PIP: ['The Wise Mothman', 'The Master, Transcendent'],
  HailCaesar_PIP: ["Caesar, Legion's Emperor", 'Mr. House, President and CEO'],
  ScrappySurvivors_PIP: ['Dogmeat, Ever Loyal', 'Preston Garvey, Minuteman'],
  Science_PIP: ['Dr. Madison Li', 'Liberty Prime, Recharged'],

  // Warhammer 40,000 (40K)
  NecronDynasties_40K: ['Szarekh, the Silent King', 'Imotekh the Stormlord'],
  ForcesOfTheImperium_40K: ['Inquisitor Greyfax', 'Marneus Calgar'],
  TheRuinousPowers_40K: ['Abaddon the Despoiler', "Be'lakor, the Dark Master"],
  TyranidSwarm_40K: ['The Swarmlord', 'Magus Lucea Kane'],

  // Doctor Who (WHO)
  TimeyWimey_WHO: ['The Tenth Doctor', 'Rose Tyler', 'The Eleventh Doctor', 'The Ninth Doctor'],
  BlastFromThePast_WHO: ['The Fourth Doctor', 'Sarah Jane Smith'],
  ParadoxPower_WHO: ['The Thirteenth Doctor', 'Yasmin Khan'],
  MastersOfEvil_WHO: ['Davros, Dalek Creator', 'Missy'],

  // Lost Caverns of Ixalan (LCC)
  VelociRampTor_LCC: ['Pantlaza, Sun-Favored', 'Wayta, Trainer Prodigy'],
  ExplorersOfTheDeep_LCC: ['Hakbal of the Surging Soul', 'Xolatoyac, the Smiling Flood'],
  BloodRites_LCC: ['Clavileño, First of the Blessed', 'Carmen, Cruel Skymarcher'],
  AhoyMateys_LCC: ['Admiral Brass, Unsinkable', 'Don Andres, the Renegade'],

  // Bloomburrow (BLC)
  PeaceOffering_BLC: ['Ms. Bumbleflower', 'Mr. Foxglove'],
  SquirreledAway_BLC: ['Hazel of the Rootbloom', 'The Odd Acorn Gang'],
  AnimatedArmy_BLC: ['Bello, Bard of the Brambles', 'Wildsear, Scouring Maw'],
  FamilyMatters_BLC: ['Zinnia, Valley\'s Voice', 'Arthur, Marigold Knight'],

  // Modern Horizons 3 (M3C)
  EldraziIncursion_M3C: ['Ulalek, Fused Atrocity', 'Azlask, the Swelling Scourge'],
  CreativeEnergy_M3C: ['Satya, Aetherflux Genius', 'Cayth, Famed Mechanist'],
  GraveyardOverdrive_M3C: ['Disa the Restless', 'Coram, the Undertaker'],
  TrickyTerrain_M3C: ['Omo, Queen of Vesuva', 'Jyoti, Moag Ancient'],

  // Commander Masters (CMM)
  EldraziUnbound_CMM: ['Zhulodok, Void Gorger', 'Omarthis, Ghostfire Initiate'],
  SliverSwarm_CMM: ['Sliver Gravemother', 'Rukarumel, Biologist'],
  EnduringEnchantments_CMM: ['Anikthea, Hand of Erebos', 'Narci, Fable Singer'],
  PlaneswalkerParty_CMM: ['Commodore Guff', 'Leori, Sparktouched Hunter'],

  // Duskmourn (DSC)
  EndlessPunishment_DSC: ['Valgavoth, Harrower of Souls', 'The Lord of Pain'],
  JumpScare_DSC: ['Zimone, Mystery Unraveler', 'Kianne, Corrupted Memory'],
  MiracleWorker_DSC: ['Aminatou, Veil Piercer', 'The Master of Keys'],
  DeathToll_DSC: ['Winter, Cynical Opportunist', 'Rendmaw, Creaking Nest'],

  // Outlaws of Thunder Junction (OTC)
  QuickDraw_OTC: ['Stella Lee, Wild Card', 'Eris, Roar of the Storm'],
  GrandLarceny_OTC: ['Gonti, Canny Acquisitor', 'Felix Five-Boots'],
  MostWanted_OTC: ['Olivia, Opulent Outlaw', 'Vihaan, Goldwaker'],
  DesertBloom_OTC: ['Yuma, Proud Protector', 'Kirri, Talented Sprout'],

  // Iconic Classic Commander Precons
  VampiricBloodlust_C17: ['Edgar Markov', 'Licia, Sanguine Tribune'],
  DraconicDomination_C17: ['The Ur-Dragon', 'Ramos, Dragon Engine'],
  FelineFerocity_C17: ['Arahbo, Roar of the World', 'Mirri, Weatherlight Duelist'],
  ArcaneWizardry_C17: ['Inalla, Archmage Ritualist', 'Kess, Dissident Mage'],
  BreedLethality_C16: ["Atraxa, Praetors' Voice", 'Ishai, Ojutai Dragonspeaker', 'Reyhan, Last of the Abzan'],
  ElvenEmpire_KHC: ['Lathril, Blade of the Elves'],
  UndeadUnleashed_MIC: ['Wilhelt, the Rotcleaver'],
  ExitFromExile_CLB: ['Faldorn, Dread Wolf Herald'],
  PartyTime_CLB: ['Nalia de\'Arnise', 'Burakos, Party Leader'],
  CavalryCharge_MOC: ['Sidar Jabari of Zhalfir'],
  VirtueAndValor_WOC: ['Ellivere of the Wild Court'],
  FaeDominion_WOC: ['Tegwyll, Duke of Splendor', 'Alela, Cunning Conqueror'],
  UrzaSIronAlliance_BRC: ['Urza, Chief Artificer'],
  MishraSBurnishedBanner_BRC: ['Mishra, Eminent One'],
  RevenantRecon_MKC: ['Mirko, Obsessive Theorist'],
  DeepClueSea_MKC: ['Morska, Undersea Sleuth'],

  // Final Fantasy (FIC)
  LimitBreak_FIC: ['Cloud, Ex-SOLDIER', 'Tifa, Martial Artist'],
  CounterBlitz_FIC: ['Tidus, Yuna\'s Guardian', 'Yuna, Grand Summoner'],
  RevivalTrance_FIC: ['Terra, Herald of Hope', 'Celes, Rune Knight'],
  ScionsSpellcraft_FIC: ["Y'shtola, Night's Blessed", 'G\'raha Tia, Scion Reborn'],
};
