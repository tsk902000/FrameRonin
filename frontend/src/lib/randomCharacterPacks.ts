import type { RandomSource } from './randomCharacter'
import { parseOption, RAW_FIELDS, type CharacterOption } from './randomCharacterPools'

// Original FrameRonin setting packs for the "regular" random character mode. Each pack keeps occupation, social role,
// world, era, home and every outfit field inside one coherent setting, so a wuxia jacket never meets canvas sneakers.
// Packs name options by their English text; the zh/en/ja wording comes from the shared pools (randomCharacterPools*).

export type SettingPackId = 'wuxia' | 'fantasy' | 'modern'

export interface SettingPack {
  id: SettingPackId
  fields: Readonly<Record<string, readonly CharacterOption[]>>
}

const PACK_KEYS: Readonly<Record<SettingPackId, Readonly<Record<string, readonly string[]>>>> = {
  wuxia: {
    occupation: ['wandering swordsman', 'caravan escort', 'martial school instructor', 'travelling physician', 'county constable', 'tavern runner',
      'ferry boatman', 'storyteller', 'herb gatherer', 'swordsmith', 'tea stall owner', 'academy scholar', 'embroiderer'],
    socialRole: ['commoner', 'sect disciple', 'scion of a martial clan', 'retired wanderer', 'merchant’s child', 'temple disciple',
      'newcomer to the jianghu', 'exile', 'town official', 'fallen noble', 'country squire’s child'],
    world: ['wuxia martial world', 'rival martial sects', 'southern water-town jianghu'],
    era: ['ancient times', 'golden age of a dynasty', 'age of turmoil'],
    environment: ['mountain village', 'canal town', 'bamboo grove hut', 'riverside ferry landing', 'mountain temple gate', 'courtyard of a wayside inn',
      'old walled town lanes', 'escort agency compound', 'herb valley', 'tea-terraced hills'],
    head: ['no headwear', 'bamboo hat', 'headband', 'cloth hair wrap', 'veiled bamboo hat', 'jade hairpin', 'wooden hairpin', 'scholar’s square cap',
      'small hair crown', 'embroidered forehead band', 'red headscarf'],
    body: ['short martial jacket', 'rough cloth robe', 'embroidered wrap top', 'narrow-sleeved archer coat', 'blue scholar’s gown', 'button-front short jacket',
      'Taoist robe', 'plain monk’s robe', 'long shirt with a high-collared vest', 'coarse short tunic', 'narrow-sleeved riding tunic', 'padded cotton jacket',
      'light leather under-armour'],
    pants: ['wrapped leggings', 'wide cloth trousers', 'pleated skirt', 'horse-face pleated skirt', 'ankle-tied trousers', 'long wrap skirt',
      'coarse cloth trousers', 'silk trousers', 'trousers with knee guards'],
    shoes: ['cloth shoes', 'straw sandals', 'black cloth ankle boots', 'embroidered slippers', 'thick-soled official boots', 'hemp shoes',
      'layered-sole cloth shoes', 'leather ankle boots', 'light running boots'],
    outerwear: ['no outerwear', 'straw rain cape', 'plain travel cloak', 'heavy wool mantle', 'short-sleeved over-jacket', 'fur-lined robe',
      'light silk shawl', 'gauze over-robe', 'quilted overcoat'],
    hands: ['bare hands', 'cloth hand wraps', 'leather bracers', 'wrist bindings', 'iron wrist guards', 'archer’s thumb ring', 'long sleeves over the hands',
      'thin silk gloves'],
    waist: ['cloth sash', 'jade pendant', 'knotted rope belt', 'sword tassel', 'scented sachet', 'brocade belt', 'coin purse', 'bronze-buckled belt',
      'wooden identity tag'],
    material: ['coarse linen', 'cotton', 'silk', 'kudzu cloth', 'ramie', 'brocade', 'homespun cotton', 'fine silk gauze'],
    backpack: ['nothing on the back', 'rolled bedroll', 'book case', 'herb basket', 'sword on the back', 'cloth bundle', 'bamboo pack basket',
      'zither in a cloth bag', 'spear slung on the back', 'oil-paper umbrella'],
    accessory: ['wine gourd', 'small bronze bell', 'braided bracelet', 'folding fan', 'jade bangle', 'prayer beads', 'bamboo flute', 'small abacus',
      'red string charm', 'calligraphy brush', 'bronze token'],
  },
  fantasy: {
    occupation: ['squire', 'mercenary swordsman', 'forest archer', 'apprentice mage', 'temple cleric', 'blacksmith', 'innkeeper', 'city gate guard',
      'bard', 'alchemist', 'cartographer', 'leatherworker', 'shepherd'],
    socialRole: ['commoner', 'fallen noble', 'merchant’s child', 'retired soldier', 'temple disciple', 'novice adventurer', 'exile', 'guild member',
      'knightly order trainee', 'village elder’s child', 'palace servant'],
    world: ['medieval sword and sorcery', 'frontier of a feudal kingdom', 'age of castles and knights'],
    era: ['middle ages', 'founding of the kingdom', 'years after a great war'],
    environment: ['royal capital', 'forest cabin', 'port town', 'border fortress', 'hilltop monastery', 'riverside mill', 'mining town', 'market square',
      'knight’s manor', 'lakeside fishing village'],
    head: ['no headwear', 'hood', 'leather cap', 'plain silver circlet', 'wide traveller’s hat', 'feathered beret', 'mail coif', 'iron helmet',
      'flower wreath', 'red headscarf'],
    body: ['linen shirt with a leather vest', 'mail shirt', 'belted tunic', 'apprentice robe', 'leather armour', 'wool doublet', 'homespun shirt',
      'trimmed surcoat', 'mage’s robe', 'steel breastplate', 'hunter’s leather jerkin', 'embroidered kirtle', 'shirt with a work apron'],
    pants: ['riding breeches', 'wool trousers', 'knee-length skirt', 'leather trousers', 'long wool skirt', 'cloth trousers with greaves', 'plaid kilt',
      'mail leggings', 'linen trousers'],
    shoes: ['leather boots', 'tall riding boots', 'laced soft boots', 'pointed soft shoes', 'fur-lined boots', 'wooden-soled shoes', 'iron sabatons',
      'strapped sandals', 'leather ankle boots'],
    outerwear: ['no outerwear', 'short cape', 'fur shawl', 'travel cloak', 'wool cloak', 'knight’s cape', 'long leather coat', 'oilcloth rain cape',
      'hooded mantle', 'felt overcoat'],
    hands: ['bare hands', 'leather bracers', 'metal vambraces', 'thick work gloves', 'leather gloves', 'mail gauntlets', 'archer’s finger tab', 'wool mittens'],
    waist: ['wide leather belt', 'belt with many pouches', 'cloth sash', 'sword belt', 'potion belt', 'chain belt', 'leather coin pouch', 'dagger sheath',
      'scroll case on the belt'],
    material: ['soft leather', 'wool', 'coarse linen', 'felt', 'steel rings', 'velvet', 'hardened leather', 'fine linen'],
    backpack: ['nothing on the back', 'travel backpack', 'rolled bedroll', 'quiver of arrows', 'round shield on the back', 'lute on the back',
      'leather knapsack', 'wooden staff', 'sword on the back'],
    accessory: ['amulet necklace', 'scarf', 'leather herb pouch', 'copper ring', 'quill pen', 'silver brooch', 'bone-bead necklace', 'monocle',
      'hunting horn', 'ring of old keys', 'rolled map'],
  },
  modern: {
    occupation: ['delivery rider', 'barista', 'university student', 'car mechanic', 'street painter', 'convenience store clerk', 'photographer',
      'programmer', 'nurse', 'firefighter', 'florist', 'bus driver', 'school teacher', 'parcel courier', 'gym trainer'],
    socialRole: ['office worker', 'student council member', 'part-time worker', 'shopkeeper’s child', 'retired soldier', 'community volunteer',
      'transfer student', 'video streamer', 'small business founder', 'new tenant'],
    world: ['modern city', 'seaside town of today', 'university district'],
    era: ['present day', 'a few years ago', 'the 1990s'],
    environment: ['apartment block', 'shopping street', 'suburban neighbourhood', 'port town', 'old town alleys', 'university dormitory', 'seaside town',
      'industrial district', 'high-rise flat', 'grandparents’ country house'],
    head: ['no headwear', 'baseball cap', 'wool knit cap', 'over-ear headphones', 'bucket hat', 'hair clips', 'hard hat', 'beret', 'sun visor',
      'bike helmet', 'sunglasses pushed up on the head', 'headband'],
    body: ['cotton hoodie', 'work jacket', 'striped sailor top', 'denim shirt', 'white T-shirt', 'plaid shirt', 'turtleneck sweater', 'school blazer',
      'track jacket', 'knit cardigan', 'polo shirt', 'shirt and tie', 'graphic tee'],
    pants: ['loose cargo trousers', 'jeans', 'pleated skirt', 'shorts with long socks', 'track pants', 'chinos', 'denim shorts', 'wide-leg trousers',
      'suit trousers', 'dungarees', 'ankle-length skirt'],
    shoes: ['canvas sneakers', 'running shoes', 'lace-up work boots', 'leather dress shoes', 'loafers', 'rain boots', 'flip-flops', 'high-top sneakers',
      'hiking boots', 'chunky ankle boots'],
    outerwear: ['no outerwear', 'denim jacket', 'trench coat', 'puffer vest', 'puffer jacket', 'casual blazer', 'rain shell jacket', 'leather jacket',
      'wool overcoat', 'zip-up hoodie', 'high-visibility vest', 'bomber jacket'],
    hands: ['bare hands', 'fingerless gloves', 'thick work gloves', 'leather gloves', 'knit gloves', 'cycling gloves', 'rubber gloves',
      'hair tie on the wrist', 'sweatband'],
    waist: ['wide leather belt', 'bum bag', 'canvas belt', 'woven belt', 'key ring on the belt loop', 'jacket tied around the waist', 'phone holster',
      'carabiner water bottle', 'nylon buckle belt'],
    material: ['cotton', 'canvas', 'denim', 'nylon', 'polyester', 'corduroy', 'knitwear', 'waterproof fabric', 'fleece'],
    backpack: ['nothing on the back', 'school backpack', 'crossbody bag', 'camera bag', 'guitar case', 'delivery thermal box', 'hiking pack',
      'canvas tote', 'skateboard on the back', 'laptop bag', 'instrument case'],
    accessory: ['scarf', 'round glasses', 'wristwatch', 'phone lanyard', 'wireless earbuds', 'enamel pins', 'sunglasses', 'ID badge on a lanyard',
      'beaded bracelet', 'plush keychain', 'fitness band', 'face mask pulled down to the chin'],
  },
}

const POOL_OPTIONS: ReadonlyMap<string, ReadonlyMap<string, CharacterOption>> = new Map(RAW_FIELDS.map(field => [
  field.key, new Map(field.pool.map(parseOption).map(option => [option.en, option])),
]))

/** The shared pool option a pack names; an unknown name stays usable as plain text (the pool spec flags it). */
function resolve(key: string, english: string): CharacterOption {
  return POOL_OPTIONS.get(key)?.get(english) ?? { zh: english, en: english, ja: english, exotic: false }
}

export const SETTING_PACKS: readonly SettingPack[] = (Object.keys(PACK_KEYS) as SettingPackId[]).map(id => ({
  id,
  fields: Object.fromEntries(Object.entries(PACK_KEYS[id]).map(([key, names]) => [key, names.map(name => resolve(key, name))])),
}))

/** Every option the packs offer for a field (undefined when no pack covers it), for the regular designer list. */
export function packOptions(key: string): readonly CharacterOption[] | undefined {
  const all = SETTING_PACKS.flatMap(pack => pack.fields[key] ?? [])
  if (!all.length) return undefined
  return all.filter((option, index) => all.findIndex(other => other.en === option.en) === index)
}

function matches(pack: SettingPack, key: string, value: string): boolean {
  const text = value.trim()
  return (pack.fields[key] ?? []).some(option => option.zh === text || option.en === text || option.ja === text)
}

/**
 * Picks the setting for a regular draw. Values that are kept (locked, or not being re-drawn) vote for the packs
 * containing them, so re-drawing one field stays in the setting of the rest; with no votes any pack may be drawn.
 */
export function choosePack(kept: Readonly<Record<string, string>>, random: RandomSource): SettingPack {
  const scores = SETTING_PACKS.map(pack => Object.entries(kept).filter(([key, value]) => matches(pack, key, value)).length)
  const best = Math.max(...scores)
  const candidates = SETTING_PACKS.filter((_, index) => scores[index] === best)
  return candidates[Math.floor(random() * candidates.length) % candidates.length]
}
