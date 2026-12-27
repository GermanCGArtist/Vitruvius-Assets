// Rich Minecraft block color, material, and geometry classification lookup.

import { shortId } from "../engine/block_utils.js";

const EXACT = {
  // Stone & masonry
  stone: [125, 125, 125],
  smooth_stone: [161, 161, 161],
  smooth_stone_slab: [161, 161, 161],
  cobblestone: [115, 115, 115],
  mossy_cobblestone: [98, 117, 94],
  stone_bricks: [122, 122, 122],
  mossy_stone_bricks: [104, 118, 96],
  cracked_stone_bricks: [110, 110, 110],
  chiseled_stone_bricks: [119, 119, 119],
  andesite: [136, 136, 137],
  polished_andesite: [132, 135, 134],
  diorite: [188, 188, 189],
  polished_diorite: [195, 196, 196],
  granite: [154, 108, 90],
  polished_granite: [157, 112, 94],
  calcite: [223, 224, 220],
  tuff: [108, 109, 102],
  polished_tuff: [98, 103, 98],
  tuff_bricks: [99, 103, 97],
  deepslate: [80, 80, 82],
  cobbled_deepslate: [77, 77, 80],
  polished_deepslate: [72, 72, 74],
  deepslate_bricks: [70, 70, 71],
  deepslate_tiles: [54, 54, 55],
  basalt: [74, 73, 78],
  polished_basalt: [88, 88, 91],
  smooth_basalt: [72, 72, 78],
  blackstone: [42, 36, 41],
  polished_blackstone: [53, 49, 56],
  polished_blackstone_bricks: [48, 43, 50],
  bedrock: [84, 84, 84],
  obsidian: [16, 12, 28],
  crying_obsidian: [34, 14, 62],
  bricks: [150, 97, 83],
  mud_bricks: [137, 103, 79],
  quartz_block: [235, 230, 223],
  smooth_quartz: [236, 231, 224],
  quartz_pillar: [234, 230, 223],
  sandstone: [216, 203, 155],
  smooth_sandstone: [223, 211, 165],
  red_sandstone: [186, 99, 29],
  prismarine: [99, 156, 151],
  prismarine_bricks: [99, 171, 158],
  dark_prismarine: [51, 91, 75],
  iron_block: [220, 220, 220],
  gold_block: [246, 208, 61],
  diamond_block: [98, 237, 228],
  emerald_block: [42, 203, 87],
  copper_block: [192, 107, 79],
  exposed_copper: [161, 125, 103],
  weathered_copper: [108, 153, 110],
  oxidized_copper: [82, 162, 132],
  iron_bars: [130, 133, 133],
  chain: [58, 65, 78],
  iron_chain: [58, 65, 78],

  // Dirt, grass, nature
  dirt: [134, 96, 67],
  coarse_dirt: [119, 85, 59],
  rooted_dirt: [144, 103, 76],
  podzol: [122, 87, 50],
  grass_block: [114, 156, 78],
  moss_block: [89, 109, 45],
  moss_carpet: [89, 109, 45],
  pale_moss_block: [134, 140, 131],
  pale_moss_carpet: [134, 140, 131],
  pale_hanging_moss: [126, 134, 122],
  mud: [60, 57, 61],
  packed_mud: [142, 106, 79],
  muddy_mangrove_roots: [70, 58, 45],
  mangrove_roots: [75, 60, 41],
  hanging_roots: [140, 102, 74],
  sand: [219, 207, 163],
  red_sand: [190, 102, 33],
  gravel: [131, 127, 126],
  clay: [160, 166, 179],
  snow_block: [249, 254, 254],
  snow: [249, 254, 254],
  water: [48, 112, 214],
  lava: [232, 92, 24],
  ice: [145, 183, 253],
  packed_ice: [141, 180, 250],
  blue_ice: [116, 167, 253],
  vine: [64, 112, 42],
  cave_vines: [90, 126, 52],
  cave_vines_plant: [86, 120, 48],
  glow_lichen: [112, 132, 116],
  brown_mushroom: [148, 112, 82],
  red_mushroom: [196, 52, 48],
  short_grass: [96, 142, 54],
  tall_grass: [96, 142, 54],
  fern: [76, 118, 46],
  dead_bush: [108, 78, 46],
  cobweb: [228, 232, 236],

  // Wood / bark
  oak_log: [109, 85, 50],
  oak_wood: [109, 85, 50],
  stripped_oak_wood: [177, 144, 86],
  stripped_oak_log: [177, 144, 86],
  oak_planks: [162, 130, 78],
  spruce_log: [58, 37, 16],
  spruce_wood: [58, 37, 16],
  stripped_spruce_wood: [115, 89, 52],
  spruce_planks: [114, 84, 48],
  birch_log: [216, 215, 210],
  birch_wood: [216, 215, 210],
  stripped_birch_wood: [196, 176, 118],
  birch_planks: [192, 175, 121],
  dark_oak_log: [60, 46, 26],
  dark_oak_wood: [60, 46, 26],
  stripped_dark_oak_wood: [96, 76, 49],
  dark_oak_planks: [66, 43, 20],
  jungle_wood: [85, 67, 25],
  jungle_planks: [160, 115, 80],
  acacia_wood: [103, 96, 86],
  acacia_planks: [168, 90, 50],
  mangrove_wood: [83, 66, 41],
  mangrove_planks: [117, 54, 48],
  cherry_wood: [54, 33, 44],
  cherry_planks: [226, 178, 172],
  pale_oak_wood: [92, 86, 84],
  pale_oak_log: [92, 86, 84],
  pale_oak_planks: [227, 217, 214],

  // Leaves
  oak_leaves: [78, 128, 44],
  spruce_leaves: [58, 92, 58],
  birch_leaves: [102, 146, 68],
  jungle_leaves: [64, 126, 36],
  acacia_leaves: [86, 128, 42],
  dark_oak_leaves: [62, 108, 38],
  mangrove_leaves: [88, 126, 44],
  azalea_leaves: [88, 118, 44],
  flowering_azalea_leaves: [122, 126, 72],
  cherry_leaves: [236, 174, 198],
  pale_oak_leaves: [118, 125, 115],

  // Functional & lights
  sea_lantern: [172, 220, 216],
  glowstone: [242, 198, 104],
  shroomlight: [240, 146, 70],
  redstone_lamp: [152, 92, 48],
  lantern: [244, 178, 76],
  soul_lantern: [92, 214, 228],
  torch: [255, 206, 86],
  wall_torch: [255, 206, 86],
  soul_torch: [96, 228, 240],
  soul_wall_torch: [96, 228, 240],
  // Redstone & storage components
  redstone_block: [188, 28, 20],
  redstone_wire: [180, 20, 14],
  redstone_torch: [255, 58, 36],
  redstone_wall_torch: [255, 58, 36],
  redstone_lamp: [110, 66, 36],
  observer: [96, 96, 102],
  dispenser: [128, 128, 132],
  dropper: [134, 130, 124],
  piston: [126, 122, 116],
  sticky_piston: [116, 152, 86],
  comparator: [168, 166, 168],
  repeater: [168, 166, 168],
  note_block: [116, 76, 44],
  target: [222, 198, 190],
  crafter: [138, 112, 92],
  lever: [124, 112, 98],
  slime_block: [112, 192, 84],
  honey_block: [240, 178, 52],
  tnt: [204, 58, 42],
  shulker_box: [148, 104, 156],
  copper_bulb: [184, 108, 76],
  waxed_oxidized_copper_bulb: [84, 162, 134],
  oxidized_copper_bulb: [84, 162, 134],
  chest: [164, 116, 46],
  trapped_chest: [164, 112, 44],
  ender_chest: [40, 58, 60],
  barrel: [134, 100, 62],
  crafting_table: [160, 112, 68],
  furnace: [112, 112, 112],
  blast_furnace: [92, 92, 96],
  smoker: [102, 92, 82],
  brewing_stand: [178, 152, 86],
  smithing_table: [56, 58, 72],
  cartography_table: [128, 92, 62],
  lectern: [170, 126, 76],
  loom: [148, 120, 88],
  anvil: [68, 68, 72],
  hopper: [66, 66, 72],
  bookshelf: [148, 114, 72],
  scaffolding: [212, 186, 126],
  rail: [150, 134, 108],
  powered_rail: [188, 142, 66],
  detector_rail: [156, 104, 88],
  activator_rail: [144, 108, 96],
  red_bed: [199, 52, 42],
  white_bed: [228, 230, 232],
  blue_bed: [54, 72, 172],
  glass: [196, 226, 238],
  tinted_glass: [48, 42, 54],

  // Concretes & terracottas
  white_concrete: [207, 213, 214],
  light_gray_concrete: [125, 125, 115],
  gray_concrete: [54, 57, 61],
  black_concrete: [8, 10, 15],
  brown_concrete: [96, 60, 32],
  red_concrete: [142, 33, 33],
  orange_concrete: [224, 97, 1],
  yellow_concrete: [241, 175, 21],
  lime_concrete: [94, 169, 25],
  green_concrete: [73, 91, 36],
  cyan_concrete: [21, 119, 136],
  light_blue_concrete: [36, 137, 199],
  blue_concrete: [45, 47, 143],
  purple_concrete: [100, 32, 156],
  magenta_concrete: [169, 48, 159],
  pink_concrete: [214, 101, 143],
  terracotta: [152, 94, 68],
  white_terracotta: [210, 178, 161],
  light_gray_terracotta: [135, 107, 98],
  gray_terracotta: [58, 42, 36],
  black_terracotta: [37, 22, 16],
  red_terracotta: [143, 61, 47],
  orange_terracotta: [161, 83, 37],
  yellow_terracotta: [186, 133, 35],
  blue_terracotta: [74, 59, 91],
  cyan_terracotta: [86, 91, 91],
};

const DYE_COLORS = {
  white: [228, 232, 234],
  light_gray: [154, 156, 158],
  gray: [84, 88, 94],
  black: [28, 30, 36],
  brown: [114, 72, 42],
  red: [182, 54, 48],
  orange: [232, 118, 36],
  yellow: [242, 198, 56],
  lime: [116, 196, 48],
  green: [86, 118, 46],
  cyan: [42, 144, 156],
  light_blue: [86, 172, 224],
  blue: [54, 72, 168],
  purple: [128, 52, 184],
  magenta: [192, 76, 184],
  pink: [234, 136, 168],
};

const EMISSIVE = new Set([
  "sea_lantern", "glowstone", "shroomlight", "torch", "wall_torch", "soul_torch",
  "soul_wall_torch", "lantern", "soul_lantern", "end_rod", "lava", "ochre_froglight",
  "verdant_froglight", "pearlescent_froglight", "magma_block", "jack_o_lantern",
]);

function hashColor(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return [90 + (h & 0x6f), 90 + ((h >> 8) & 0x6f), 90 + ((h >> 16) & 0x6f)];
}

export function blockColorRgb(state) {
  const s = shortId(state);
  if (EXACT[s]) return EXACT[s];

  const stripped = s
    .replace(/_(stairs|slab|wall|fence|fence_gate|trapdoor|door|button|pressure_plate|sign|wall_sign|hanging_sign|carpet|pane)$/, "");
  if (EXACT[stripped]) return EXACT[stripped];
  if (EXACT[stripped + "_planks"]) return EXACT[stripped + "_planks"];
  if (EXACT[stripped + "_bricks"]) return EXACT[stripped + "_bricks"];
  if (EXACT[stripped + "_block"]) return EXACT[stripped + "_block"];

  for (const [dye, rgb] of Object.entries(DYE_COLORS)) {
    if (s.startsWith(dye + "_")) {
      if (s.endsWith("_stained_glass") || s.endsWith("_stained_glass_pane") || s.endsWith("_concrete") || s.endsWith("_concrete_powder") || s.endsWith("_wool") || s.endsWith("_bed")) return rgb;
      if (s.endsWith("_terracotta")) return [Math.round(rgb[0] * 0.72 + 40), Math.round(rgb[1] * 0.62 + 30), Math.round(rgb[2] * 0.56 + 24)];
      return rgb;
    }
  }
  if (s.includes("stone")) return [126, 126, 126];
  if (s.includes("wood") || s.includes("oak") || s.includes("spruce") || s.includes("plank")) return [148, 114, 72];
  if (s.includes("moss") || s.includes("vine")) return [110, 126, 84];
  if (s.includes("leaves") || s.includes("grass")) return [84, 126, 52];
  if (s.includes("glass")) return [192, 224, 240];
  return hashColor(s);
}

export function blockColorHex(state) {
  const [r, g, b] = blockColorRgb(state);
  return "#" + [r, g, b].map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, "0")).join("");
}

export function classifyBlock(state) {
  const s = shortId(state);
  const emissive = EMISSIVE.has(s) || s.endsWith("froglight");
  if (s === "water" || s === "ice" || s === "frosted_ice") return { kind: "translucent", opacity: 0.56, emissive };
  if (s === "tinted_glass") return { kind: "translucent", opacity: 0.65, emissive };
  if (s.endsWith("stained_glass") || s === "glass" || s === "slime_block" || s === "honey_block") {
    return { kind: "translucent", opacity: 0.42, emissive };
  }
  if (s.endsWith("_leaves")) return { kind: "leaves", opacity: 1.0, emissive: false };
  if (s === "mangrove_roots") return { kind: "leaves", opacity: 1.0, emissive: false };
  if (s.endsWith("_stairs")) return { kind: "stairs", opacity: 1.0, emissive };
  if (s.endsWith("_slab")) return { kind: "slab", opacity: 1.0, emissive };
  if (s.endsWith("_bed")) return { kind: "bed", opacity: 1.0, emissive };
  if (s === "redstone_block") return { kind: "redstone_block", opacity: 1.0, emissive: false };
  if (s === "observer") return { kind: "observer", opacity: 1.0, emissive: false };
  if (s === "dispenser") return { kind: "dispenser", opacity: 1.0, emissive: false };
  if (s === "dropper") return { kind: "dropper", opacity: 1.0, emissive: false };
  if (s === "piston") return { kind: "piston", opacity: 1.0, emissive: false };
  if (s === "sticky_piston") return { kind: "sticky_piston", opacity: 1.0, emissive: false };
  if (s === "hopper") return { kind: "hopper", opacity: 1.0, emissive: false };
  if (s === "comparator") return { kind: "comparator", opacity: 1.0, emissive: false };
  if (s === "repeater") return { kind: "repeater", opacity: 1.0, emissive: false };
  if (s === "redstone_wire") return { kind: "redstone_wire", opacity: 1.0, emissive: false };
  if (s === "redstone_torch" || s === "redstone_wall_torch") return { kind: "redstone_torch", opacity: 1.0, emissive: false };
  if (s === "redstone_lamp") return { kind: "redstone_lamp", opacity: 1.0, emissive: false };
  if (s === "note_block") return { kind: "note_block", opacity: 1.0, emissive: false };
  if (s === "target") return { kind: "target", opacity: 1.0, emissive: false };
  if (s === "barrel") return { kind: "barrel", opacity: 1.0, emissive: false };
  if (s === "crafter") return { kind: "crafter", opacity: 1.0, emissive: false };
  if (s.endsWith("copper_bulb")) return { kind: "copper_bulb", opacity: 1.0, emissive: false };
  if (s === "shulker_box" || s.endsWith("_shulker_box")) return { kind: "shulker_box", opacity: 1.0, emissive: false };
  if (s === "lever") return { kind: "lever", opacity: 1.0, emissive: false };
  if (s === "chest" || s === "trapped_chest" || s === "ender_chest") return { kind: "chest", opacity: 1.0, emissive };
  if (s === "torch" || s === "wall_torch" || s === "soul_torch" || s === "soul_wall_torch") return { kind: "torch", opacity: 1.0, emissive: true };
  if (s === "lantern" || s === "soul_lantern") return { kind: "lantern", opacity: 1.0, emissive: true };
  if (s === "end_rod") return { kind: "rod", opacity: 1.0, emissive: true };
  if (s === "chain" || s === "iron_chain") return { kind: "chain", opacity: 1.0, emissive: false };
  if (s === "vine" || s === "glow_lichen") return { kind: "vine", opacity: 1.0, emissive: s === "glow_lichen" };
  if (s === "pale_hanging_moss" || s === "cave_vines" || s === "cave_vines_plant" || s === "hanging_roots" || s === "weeping_vines" || s === "weeping_vines_plant" || s === "twisting_vines" || s === "twisting_vines_plant") {
    return { kind: "hanging", opacity: 1.0, emissive: false };
  }
  if (s === "brown_mushroom" || s === "red_mushroom") return { kind: "mushroom", opacity: 1.0, emissive: false };
  if (s === "short_grass" || s === "tall_grass" || s === "fern" || s === "dead_bush" || s === "cobweb" || s.endsWith("_sapling") || s === "dandelion" || s === "poppy") {
    return { kind: "cross", opacity: 1.0, emissive: false };
  }
  if (s === "rail" || s === "powered_rail" || s === "detector_rail" || s === "activator_rail") return { kind: "rail", opacity: 1.0, emissive: false };
  if (s.endsWith("_carpet") || s.endsWith("_pressure_plate") || s === "snow") return { kind: "carpet", opacity: 1.0, emissive: false };
  if (s.endsWith("_wall_sign") || s.endsWith("_wall_hanging_sign")) return { kind: "wall_sign", opacity: 1.0, emissive: false };
  if (s.endsWith("_sign") || s.endsWith("_hanging_sign")) return { kind: "sign", opacity: 1.0, emissive: false };
  if (s.endsWith("_trapdoor")) return { kind: "trapdoor", opacity: 1.0, emissive: false };
  if (s.endsWith("_door")) return { kind: "door", opacity: 1.0, emissive: false };
  if (s === "ladder") return { kind: "ladder", opacity: 1.0, emissive: false };
  if (s.endsWith("_fence")) return { kind: "fence", opacity: 1.0, emissive: false };
  if (s.endsWith("_wall")) return { kind: "wall", opacity: 1.0, emissive: false };
  if (s === "iron_bars" || s.endsWith("_pane")) return { kind: "bars", opacity: 1.0, emissive: false };
  if (s === "brewing_stand") return { kind: "brewing_stand", opacity: 1.0, emissive: false };
  if (s === "furnace" || s === "blast_furnace" || s === "smoker") return { kind: "machine", opacity: 1.0, emissive: false };
  return { kind: "cube", opacity: 1.0, emissive };
}

export function isOpaqueFullCube(state) {
  const { kind } = classifyBlock(state);
  return kind === "cube" || kind === "machine" || kind === "redstone_block" || kind === "observer"
    || kind === "dispenser" || kind === "dropper" || kind === "note_block" || kind === "target"
    || kind === "barrel" || kind === "redstone_lamp" || kind === "crafter" || kind === "copper_bulb"
    || kind === "shulker_box" || kind === "piston" || kind === "sticky_piston";
}

export const COMMON_BLOCKS = [
  "minecraft:stone", "minecraft:smooth_stone", "minecraft:cobblestone", "minecraft:mossy_cobblestone",
  "minecraft:stone_bricks", "minecraft:mossy_stone_bricks", "minecraft:cracked_stone_bricks",
  "minecraft:polished_andesite", "minecraft:andesite", "minecraft:diorite", "minecraft:polished_diorite",
  "minecraft:granite", "minecraft:polished_granite", "minecraft:calcite", "minecraft:tuff",
  "minecraft:deepslate", "minecraft:deepslate_bricks", "minecraft:polished_deepslate", "minecraft:deepslate_tiles",
  "minecraft:basalt", "minecraft:polished_basalt", "minecraft:blackstone", "minecraft:polished_blackstone_bricks",
  "minecraft:bricks", "minecraft:mud_bricks", "minecraft:quartz_block", "minecraft:smooth_quartz",
  "minecraft:sandstone", "minecraft:red_sandstone", "minecraft:prismarine_bricks", "minecraft:dark_prismarine",
  "minecraft:coarse_dirt", "minecraft:dirt", "minecraft:grass_block", "minecraft:moss_block",
  "minecraft:sand", "minecraft:gravel", "minecraft:clay", "minecraft:snow_block",
  "minecraft:oak_planks", "minecraft:spruce_planks", "minecraft:birch_planks", "minecraft:dark_oak_planks",
  "minecraft:oak_wood", "minecraft:spruce_wood", "minecraft:birch_wood", "minecraft:dark_oak_wood",
  "minecraft:pale_oak_wood", "minecraft:cherry_planks", "minecraft:oak_leaves", "minecraft:spruce_leaves",
  "minecraft:birch_leaves", "minecraft:dark_oak_leaves", "minecraft:azalea_leaves", "minecraft:cherry_leaves",
  "minecraft:white_concrete", "minecraft:light_gray_concrete", "minecraft:gray_concrete", "minecraft:black_concrete",
  "minecraft:red_concrete", "minecraft:orange_concrete", "minecraft:yellow_concrete", "minecraft:lime_concrete",
  "minecraft:green_concrete", "minecraft:cyan_concrete", "minecraft:light_blue_concrete", "minecraft:blue_concrete",
  "minecraft:purple_concrete", "minecraft:magenta_concrete", "minecraft:pink_concrete",
  "minecraft:glass", "minecraft:tinted_glass", "minecraft:white_stained_glass", "minecraft:light_gray_stained_glass",
  "minecraft:gray_stained_glass", "minecraft:black_stained_glass", "minecraft:cyan_stained_glass",
  "minecraft:blue_stained_glass", "minecraft:light_blue_stained_glass",
  "minecraft:hopper", "minecraft:dropper", "minecraft:dispenser", "minecraft:observer",
  "minecraft:comparator", "minecraft:repeater", "minecraft:piston", "minecraft:sticky_piston",
  "minecraft:redstone_block", "minecraft:redstone_wire", "minecraft:redstone_torch", "minecraft:redstone_lamp",
  "minecraft:note_block", "minecraft:target", "minecraft:barrel", "minecraft:crafter",
  "minecraft:white_shulker_box", "minecraft:cyan_shulker_box", "minecraft:orange_shulker_box",
  "minecraft:light_blue_shulker_box", "minecraft:purple_shulker_box", "minecraft:oak_wall_sign",
  "minecraft:sea_lantern", "minecraft:glowstone", "minecraft:shroomlight", "minecraft:torch", "minecraft:lantern",
  "minecraft:stone_stairs", "minecraft:cobblestone_stairs", "minecraft:stone_brick_stairs",
  "minecraft:deepslate_brick_stairs", "minecraft:polished_andesite_stairs", "minecraft:polished_deepslate_stairs",
  "minecraft:oak_stairs", "minecraft:spruce_stairs", "minecraft:dark_oak_stairs", "minecraft:quartz_stairs",
  "minecraft:brick_stairs", "minecraft:mud_brick_stairs", "minecraft:sandstone_stairs", "minecraft:blackstone_stairs",
  "minecraft:brewing_stand", "minecraft:chest", "minecraft:iron_block", "minecraft:copper_block",
];
