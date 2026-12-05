FrameRonin NPC Library add-on (Godot 4.2 or later)

What it does
- Enable it in Project > Project Settings > Plugins > FrameRonin NPC Library. An "NPC Library" dock appears.
- The dock lists every FrameRonin NPC under a folder (default res://npcs): folders holding an npc.json with
  schema "frameronin-npc/1" or "/2", a sprite.png and the exported scene <id>.2d.tscn and/or <id>.3d.tscn. It shows a
  thumbnail of the idle frame, the name, role and the available scenes. Search matches the name, id and tags.
- Drag an NPC from the dock into the 2D or 3D viewport: Godot places its scene under the mouse (in 3D on the
  ground the mouse points at). "Place as: Auto" picks the 3D scene in a 3D scene and the 2D scene in a 2D one.
- "Add to scene" (or a double-click) places the NPC at the centre of the view, under the selected node when it
  fits. Each placement is one undo step. "Save scene after placing" saves the edited scene right away.

Getting NPCs into a project
- Export NPCs from the FrameRonin NPC Library with "Include Godot editor add-on". The export contains both the 2D
  and the 3D scene of every NPC, the npc_runtime scripts and this add-on, already enabled.
- Library ZIPs (npc.json + sprite.png without scenes) are listed but greyed out: they need an exported scene.

Limits
- The dock places the scenes FrameRonin exported; it does not create new NPCs or edit npc.json.
- Thumbnails read sprite.png directly (up to 64 MB); very large libraries (over 1000 NPCs) are cut off.
