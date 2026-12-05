import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import {
  GEM_8DIR_TOPDOWN_URL,
  GEM_CHAR_V23OT_URL,
  GEM_HORIZONTAL_CHAR_URL,
  GEM_HORSE_RIDING_URL,
  GEM_ILLUST_URL,
  GEM_MONSTER_ZOMBIE_B1,
  GEM_MONSTER_ZOMBIE_B2,
  GEM_ONE_IMAGE_ALL_ACTIONS_2_URL,
  GEM_ONE_IMAGE_ALL_ACTIONS_URL,
  GEM_PIXEL_BIRD_MONSTER_URL,
  GEM_PIXEL_DOG_URL,
  GEM_PIXEL_HORIZONTAL_SWORDSMAN_XIAOSU_URL,
  GEM_PIXEL_JIKUN_URL,
  GEM_PIXEL_RPG_HORSE_QIANMO_URL,
  GEM_PIXEL_RPGMAKER_VX_URL,
  GEM_PIXEL_RPGMAKER_XP_URL,
  GEM_PIXEL_TUNSHITIANDI_S_URL,
  GEM_RPGMAKER_URL_V1,
  GEM_RPGMAKER_URL_V1_1,
  GEM_RPGMAKER_URL_V3,
  GEM_SCENE_URL,
  GEM_SCENE_URL_2,
  GEM_SCENE_URL_3,
  GEM_SCENE_URL_4,
  GEM_V2_URL,
  GEM_V2_URL_2,
  GEM_V3_URL,
  GEM_V4TX3_URL,
} from './gemPixelUrls'

function spriteSheet(description: string, layout: string): string {
  return `${description} ${layout}\n\nReturn one transparent PNG. Use equal cells with clear gutters, consistent scale and anchor points, crisp pixel edges, and no text, guides, or decorative border.`
}

export const zombieB1Climb = spriteSheet(
  'Create an original top-down pixel zombie enemy with a hunched posture and a simple torn outfit.',
  'Use three columns and four action rows. Rows 1–3 show walking down, right and up. Row 4 shows a back-facing ladder climb: reach with the left hand and raise the right knee, transfer weight through the center pose, then reach with the right hand and raise the left knee. Keep this cycle in place for looping. Draw the whole body with visible hands and feet. Keep the character on transparency for compositing over a separate ladder tile.',
)

// Editable starting prompts based on the public preset descriptions and FrameRonin layouts.
const gemImagePrompts: Readonly<Partial<Record<string, string>>> = {
  [GEM_RPGMAKER_URL_V1]: spriteSheet(
    'Create an original chibi RPG Maker character sprite sheet of a traveling merchant.',
    'Use a 3-column by 4-row grid. The rows show down, left, right, and up. Each row shows left step, standing, and right step in that order.',
  ),
  [GEM_RPGMAKER_URL_V1_1]: spriteSheet(
    'Create an original chibi RPG Maker character sprite sheet of a village cartographer for the V1.1 row-mirroring workflow.',
    'Use a 3-column by 3-row grid. The rows show down, one side profile, and up. Use a symmetric outfit so FrameRonin can mirror the side row. Each row shows left step, standing, and right step.',
  ),
  [GEM_RPGMAKER_URL_V3]: spriteSheet(
    'Create an original RPG Maker pixel character sheet of a traveling alchemist.',
    'Use a square canvas divided into a 4-column by 4-row grid. Put down, left, right, and up in separate rows and a four-pose walking cycle in each row. Keep all sixteen poses aligned for grid rearranging.',
  ),
  [GEM_V2_URL]: spriteSheet(
    'Create a pixel RPG character sheet of an original traveling knight.',
    'Use a 5-column by 5-row grid. The rows show walking up, walking down, walking right, falling down, and attacking. Show each action in five left-to-right frames.',
  ),
  [GEM_V2_URL_2]: spriteSheet(
    'Create a small top-down pixel RPG character sheet of an original traveling ranger.',
    'Use a 5-column by 5-row grid. The rows show up walk, down walk, right walk, a fall, and a quick attack. Keep the palette compact and maintain a fixed foot anchor throughout the walking rows.',
  ),
  [GEM_V3_URL]: spriteSheet(
    'Create a top-down pixel RPG character sheet of an original explorer.',
    'Use an 8-column by 8-row grid for walking up, down, right, up-right, and down-right, plus falling, attacking, and climbing a ladder. Put each action on its own row and draw only the climb poses in the ladder row.',
  ),
  [GEM_MONSTER_ZOMBIE_B1]: spriteSheet(
    'Create an original top-down pixel zombie enemy with a hunched posture and a simple torn outfit.',
    'Use four action rows for walk down, walk right, walk up, and lunge. Show three sequential frames per row and keep the pose silhouette readable at small sizes.',
  ),
  [GEM_MONSTER_ZOMBIE_B2]: spriteSheet(
    'Create an original pixel zombie enemy with a bulky silhouette and a ragged coat.',
    'Use four action rows for idle, shamble, attack, and collapse. Use four frames per row with a consistent ground line. Keep the artwork stylized and non-graphic.',
  ),
  [GEM_CHAR_V23OT_URL]: spriteSheet(
    'Create a top-down sprite sheet of an original adventurer with large, chunky pixels.',
    'Use tall frame cells twice as high as they are wide, like a 32 by 64 logical pixel frame. Use six frames per row and separate rows for down walk, right walk, up walk, and attack.',
  ),
  [GEM_SCENE_URL]:
    'Create an original pixel-art village scene viewed straight on. Show a readable ground plane and a row of distinct shop fronts, doors, and sign shapes. Keep verticals upright, use a limited palette, and return a clean landscape PNG without captions or a border.',
  [GEM_SCENE_URL_2]:
    'Create an original pixel-art village plaza from a 45-degree elevated viewpoint. Keep the same diagonal ground axes across every building, pathway, and prop. Use coherent shadows, crisp edges, and a landscape composition with open space to move through.',
  [GEM_SCENE_URL_3]:
    'Create an original side-view pixel-art environment for a sandbox adventure. Show layered grassy ground, roots, rock, and an accessible cave cutaway. Keep terrain bands easy to separate, use a consistent pixel scale, and leave out characters and UI.',
  [GEM_SCENE_URL_4]:
    'Create an original arcade-style pixel-art backdrop for a side-scrolling stage. Include a wide, uninterrupted foreground for characters to walk on, a readable midground, and a quieter backdrop with parallax-friendly layers. Leave out characters, score text, and UI.',
  [GEM_ILLUST_URL]:
    'Create an original full-body standing character illustration of a traveling herbalist for a dialogue screen. Use a clear silhouette, readable costume details, a relaxed expression, and even lighting. Show the whole figure from head to feet on a transparent background, with no lettering or border.',
  [GEM_V4TX3_URL]: spriteSheet(
    'Create a continuous-action sprite sheet for an original pixel-art adventurer. Select one action set: A0 movement, A1 agility, or A2 combat. Use A0 by default.',
    'Put three compatible actions from the selected set on separate rows and use four chronological frames per row. Example A0 rows are idle, walk, and run.',
  ),
  [GEM_HORIZONTAL_CHAR_URL]: spriteSheet(
    'Create a side-view platformer character sheet of an original courier facing right.',
    'Use one row each for idle, run, jump, and landing, with eight chronological frames per row. Keep the floor line consistent and leave space above jumps.',
  ),
  [GEM_8DIR_TOPDOWN_URL]: spriteSheet(
    'Create an original top-down pixel-art character for an eight-direction game.',
    'Use eight rows for south, southwest, west, northwest, north, northeast, east, and southeast. Put six sequential walk frames in each row and keep the same viewing angle across directions.',
  ),
  [GEM_HORSE_RIDING_URL]: spriteSheet(
    'Create an original pixel-art mounted rider sprite sheet. The rider and horse should remain one coherent silhouette in each frame.',
    'Show side-view idle, trot, and gallop on separate rows with six sequential poses per row. Keep hooves, reins, and rider motion synchronized.',
  ),
  [GEM_ONE_IMAGE_ALL_ACTIONS_URL]: spriteSheet(
    'Create one transparent pixel-art action atlas for an original side-view adventurer.',
    'Show idle, walk, run, jump, melee attack, hit reaction, and fall. Put each action in its own row with four chronological frames. Use the same facing and clothes in every row.',
  ),
  [GEM_ONE_IMAGE_ALL_ACTIONS_2_URL]: spriteSheet(
    'Create a follow-up action atlas for an original side-view adventurer. Describe the previous sheet’s character, palette, and scale here when matching a series.',
    'Use separate rows for dodge, guard, heavy attack, item use, and recovery. Use four chronological frames per row and preserve left-to-right facing and a common anchor point.',
  ),
  [GEM_PIXEL_DOG_URL]: spriteSheet(
    'Create an original pixel-art dog companion sprite sheet with a distinctive spotted coat.',
    'Use separate rows for idle, walk, run, and sit. Show six frames per row from a consistent side view.',
  ),
  [GEM_PIXEL_BIRD_MONSTER_URL]: spriteSheet(
    'Create an original, small pixel-art bird monster with oversized wings and a readable beak silhouette.',
    'Use separate rows for perch, takeoff, flight, and dive. Use four frames per row and keep the same side-facing direction.',
  ),
  [GEM_PIXEL_JIKUN_URL]: spriteSheet(
    'Create an original comic pixel-art rooster with a bold red comb and an exaggerated strut.',
    'Show idle, strut, peck, and hop in separate rows of four frames each. Keep the feather patterns consistent and return editable game art without a scene.',
  ),
  [GEM_PIXEL_TUNSHITIANDI_S_URL]: spriteSheet(
    'Create an original warrior for a retro historical-fantasy arcade game, with lamellar armor and a distinctive banner motif.',
    'Use separate side-view rows for idle, walk, slash, and recoil. Show four sequential frames per row with readable arcade-era pixel shapes.',
  ),
  [GEM_PIXEL_RPG_HORSE_QIANMO_URL]: spriteSheet(
    'Create a top-down RPG sprite atlas of an original mounted scout and their horse.',
    'Put down, left, right, and up in separate rows. Include four sequential riding poses per row. Fit the whole mount and rider inside every cell.',
  ),
  [GEM_PIXEL_RPGMAKER_XP_URL]: spriteSheet(
    'Create an original RPG Maker XP walking character for FrameRonin’s XP row-mirroring workflow.',
    'Use four walk frames across each of three rows: down, one side profile, and up. Use a symmetric outfit so the missing side can be mirrored. Leave padding at the left and right edges of each cell.',
  ),
  [GEM_PIXEL_RPGMAKER_VX_URL]: spriteSheet(
    'Create an original RPG Maker VX character source sheet for the FrameRonin VX workflow.',
    'Use a square 4-column by 4-row grid. Use separate down, left, right, and up rows. Put left step, standing, and right step in the first three columns and leave column four transparent for cropping.',
  ),
  [GEM_PIXEL_HORIZONTAL_SWORDSMAN_XIAOSU_URL]: spriteSheet(
    'Create an original side-view pixel-art swordsman with a simple outfit and a readable sword silhouette.',
    'Use separate rows for idle, run, jump, slash, and recovery, with four sequential poses per row. Keep the sword and effects inside their cells.',
  ),
}

export function useGemImagePreset() {
  const { openGenerator } = useAgentImageGenerator()
  const { t } = useLanguage()

  return (geminiUrl: string, labelKey: string) => {
    openGenerator({ initialPrompt: gemImagePrompts[geminiUrl], title: t(labelKey), geminiUrl })
  }
}
