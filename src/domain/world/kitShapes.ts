/**
 * The big builder's kit (D64): hundreds of pieces beyond the first 41, each
 * with how it behaves when the explorer walks into it. Pure rules: how a
 * piece looks is in src/render/kitModels.ts, what it is called and which
 * shelf it sits on is in src/content/catalog.ts (both are checked against
 * this list at compile time, so no piece can be missing a model or a name).
 *
 * - solid: fills its cell (stand on it, step up onto it);
 * - low:   fills the bottom half (a low wall, a sandbox, a fallen log);
 * - floor: a thin layer on the ground (paths, floors, a dock), walked on;
 * - walk:  can be walked through (flowers, open doors, small things).
 */
export type Collide = 'solid' | 'low' | 'floor' | 'walk';

export const KIT_SHAPES = {
  // ----- walls & doors: walls
  wall_half: 'low', wall_log: 'solid', wall_plank: 'solid', wall_brick: 'solid', wall_stone: 'solid', wall_timber: 'solid',
  wall_slit: 'solid', wall_porthole: 'solid', wall_four_panes: 'solid', wall_shutters_green: 'solid', wall_shutters_blue: 'solid',
  wall_shutters_red: 'solid', wall_vines: 'solid', wall_battlement: 'solid', wall_arrow_slit: 'solid', wall_corner: 'solid',
  wall_end: 'solid', wall_wattle: 'solid', wall_round_top: 'solid', wall_lattice: 'solid',
  // doors (all stand open, so they can be walked through)
  door_plank: 'walk', door_round_top: 'walk', door_double: 'walk', door_barn: 'walk', door_window: 'walk', door_stable: 'walk',
  doorway_stone: 'walk', doorway_curtain: 'walk', gate_picket: 'walk', gate_iron: 'walk', gate_castle: 'walk', door_sliding: 'walk',
  door_round: 'walk', door_knocker: 'walk', door_saloon: 'walk',
  // windows
  window_round: 'solid', window_arched: 'solid', window_small: 'solid', window_tall: 'solid', window_flowerbox: 'solid',
  window_shutters: 'solid', window_stained: 'solid', window_porthole: 'solid', window_diamond: 'solid', window_curtains: 'solid',
  window_cross: 'solid', window_gable: 'solid',
  // fences
  fence_picket: 'solid', fence_rail: 'solid', fence_stone: 'low', fence_iron: 'solid', fence_wattle: 'low', fence_rope: 'solid',
  fence_bamboo: 'solid', fence_log: 'solid', fence_corner: 'solid', fence_post: 'solid', fence_border: 'low', fence_lattice: 'solid',

  // ----- garden: flowers
  daisy: 'walk', rose: 'walk', sunflower: 'walk', lavender: 'walk', poppy: 'walk', bluebell: 'walk', daffodil: 'walk', lily: 'walk',
  cosmos: 'walk', marigold: 'walk', iris: 'walk', pansy: 'walk', forget_me_not: 'walk', foxglove: 'walk', clover: 'walk', flower_patch: 'walk',
  // plants
  fern: 'walk', tall_grass: 'walk', reeds: 'walk', cattails: 'walk', cactus: 'solid', succulent_pot: 'solid', ivy_patch: 'floor',
  hedge: 'solid', topiary_ball: 'solid', topiary_cone: 'solid', topiary_spiral: 'solid', bamboo_clump: 'solid', trellis_vine: 'solid',
  tomato_plant: 'walk', bean_pole: 'walk', corn: 'walk', berry_bush: 'solid', hydrangea: 'solid', rose_bush: 'solid', tall_bush: 'solid',
  // little trees
  tree_apple: 'solid', tree_pine: 'solid', tree_birch: 'solid', tree_cherry: 'solid', tree_palm: 'solid', tree_maple: 'solid',
  tree_willow: 'solid', tree_lemon_pot: 'solid',
  // crops and beds
  carrots: 'walk', cabbages: 'walk', lettuce: 'walk', strawberries: 'walk', watermelon: 'walk', raised_bed: 'low', herb_planter: 'low',
  potatoes: 'walk', onions: 'walk', pumpkin_patch: 'walk',
  // garden things
  watering_can: 'walk', wheelbarrow: 'solid', rake: 'walk', shovel: 'walk', flower_pot: 'low', basket_post: 'solid', bird_bath: 'solid',
  garden_gnome: 'low', scarecrow: 'solid', beehive: 'solid', compost_bin: 'solid', stepping_stone: 'floor', garden_rock: 'low',
  boulder: 'solid', tree_stump: 'low', fallen_log: 'low', mushroom_ring: 'walk', fountain_small: 'solid', bird_feeder: 'solid',
  rose_arch: 'walk', sundial: 'solid', seed_sacks: 'low',

  // ----- home: seats
  armchair: 'solid', sofa: 'solid', stool: 'solid', rocking_chair: 'solid', beanbag: 'low', footstool: 'low', throne: 'solid',
  high_chair: 'solid', cushion_bench: 'solid', round_stool: 'solid', egg_chair: 'solid', floor_cushions: 'floor',
  // tables
  table_round: 'solid', side_table: 'solid', coffee_table: 'low', desk: 'solid', picnic_table: 'solid', long_table: 'solid',
  dressing_table: 'solid', nightstand: 'solid', counter: 'solid', tea_table: 'low',
  // beds
  bunk_bed: 'solid', small_bed: 'low', crib: 'solid', big_bed: 'low', hammock: 'solid', sleeping_bag: 'floor', pet_bed: 'floor',
  // storage
  cupboard: 'solid', wardrobe: 'solid', treasure_chest: 'solid', dresser: 'solid', toy_box: 'solid', basket: 'walk', sack: 'low',
  jar_shelf: 'solid', wall_shelf: 'solid', spice_rack: 'solid', coat_rack: 'solid', umbrella_stand: 'low',
  // kitchen
  stove: 'solid', sink: 'solid', icebox: 'solid', cooking_pot: 'low', kettle: 'walk', teapot: 'walk', plate_stack: 'walk',
  fruit_bowl: 'walk', bread_board: 'walk', cake: 'walk', pie: 'walk', cookie_jar: 'walk', jam_jars: 'walk', honey_pot: 'walk',
  milk_jug: 'walk', apple_basket: 'walk', cups: 'walk', cheese: 'walk',
  // decorations
  picture_frame: 'walk', painting: 'walk', mirror: 'solid', wall_clock: 'walk', vase_flowers: 'walk', vase: 'walk', candle: 'walk',
  candlesticks: 'walk', candelabra: 'walk', fireplace: 'solid', curtains: 'walk', tapestry: 'walk', wreath: 'walk', garland: 'walk',
  hanging_plant: 'walk', globe: 'solid', telescope: 'solid', hourglass: 'walk', trophy: 'walk', book_stack: 'walk', book_stand: 'solid',
  music_box: 'walk', gramophone: 'solid', piano: 'solid', guitar: 'walk', drum: 'low', harp: 'solid', easel: 'solid', yarn_basket: 'walk',
  teddy_bear: 'walk', dollhouse: 'solid', rocking_horse: 'solid', toy_blocks: 'walk', toy_ball: 'walk', toy_train: 'walk', spinning_top: 'walk',
  // bath
  bathtub: 'low', washbasin: 'solid', towel_rack: 'solid', rubber_duck: 'walk', bucket: 'walk',
  // fabrics
  rug_round: 'floor', rug_runner: 'floor', rug_striped: 'floor', mat_welcome: 'floor', cushion_pile: 'low', blanket: 'floor', pillow: 'walk',
  // lamps
  floor_lamp: 'solid', table_lamp: 'walk', hanging_lamp: 'walk', chandelier: 'walk', wall_sconce: 'walk', oil_lamp: 'walk',
  moon_lamp: 'walk', string_lights: 'walk', candle_lamp: 'walk',
  // maths and study
  abacus: 'solid', balance_scale: 'solid', chalkboard: 'solid', number_blocks: 'walk', shape_sorter: 'walk', fraction_pie: 'walk',
  measuring_jug: 'walk', counting_beads: 'walk', map_scroll: 'walk', inkwell: 'walk',
  // pets
  dog_kennel: 'solid', fish_bowl: 'walk', bird_cage: 'solid', pet_bowl: 'walk', scratching_post: 'solid',
  // party
  gift_box: 'walk', jack_o_lantern: 'walk', bunting: 'walk', balloons: 'walk', party_cake: 'walk',

  // ----- paths & floors
  path_cobble: 'floor', path_flagstone: 'floor', path_brick: 'floor', path_gravel: 'floor', path_planks: 'floor', floor_checker: 'floor',
  floor_tiles: 'floor', floor_parquet: 'floor', path_moss: 'floor', path_sand: 'floor', stepping_logs: 'floor', floor_carpet: 'floor',
  // ----- lights
  street_lamp: 'solid', torch: 'walk', campfire: 'low', fire_pit: 'low', lantern_post: 'solid', paper_lantern: 'walk',
  glow_mushrooms: 'walk', firefly_jar: 'walk', candle_cluster: 'walk', glow_crystal: 'solid', star_lamp: 'walk', light_garland_post: 'solid',
  // ----- play & park
  swing: 'solid', slide: 'solid', seesaw: 'low', sandbox: 'low', climbing_frame: 'solid', roundabout: 'low', trampoline: 'low',
  hopscotch: 'floor', playhouse: 'solid', tire_swing: 'solid', balance_beam: 'low', play_tunnel: 'solid',
  // ----- village & market
  market_stall: 'solid', fruit_stall: 'solid', well: 'solid', water_pump: 'solid', mailbox: 'solid', signpost: 'solid',
  notice_board: 'solid', cart: 'solid', hay_bale: 'solid', flag_pole: 'solid', bell_frame: 'solid', statue: 'solid',
  apple_barrel: 'solid', crate_stack: 'solid', rope_coil: 'walk', anvil: 'low',
  // ----- water & boats
  water_tile: 'floor', lily_pads: 'floor', rowboat: 'low', dock: 'floor', ducks: 'walk', fishing_rod: 'walk', buoy: 'walk',
  sailboat: 'solid', mini_lighthouse: 'solid', fountain: 'solid',
} as const satisfies Record<string, Collide>;

export type KitShape = keyof typeof KIT_SHAPES;
export const KIT_SHAPE_IDS = Object.keys(KIT_SHAPES) as KitShape[];
const KIT_SET: ReadonlySet<string> = new Set(KIT_SHAPE_IDS);
export const isKitShape = (s: string): s is KitShape => KIT_SET.has(s);
