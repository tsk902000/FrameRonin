FrameRonin Terrain add-on (Godot 4.2 or later)

What it does
- FrameRoninTerrain (terrain_node.gd) is a Node3D that reads a FrameRonin terrain project (terrain.project.json,
  format frameronin-terrain-1 to -5: -4 adds flowers and plant assets, -5 up to 32 material slots) and builds the
  terrain mesh and ground collision from it, in the editor and in the game. Assign the exported terrain_splat.tres as
  its material to see the painted material slots. Add-on version 1.1.0 reads -4 and -5; older copies refuse them.
- Terrain Editor, World Generator and Wuxia Dream exports with "Include Godot editor add-on" already use it:
  terrain/terrain.tscn, or the Terrain node of world/world.tscn (water, roads, sites, vegetation, navigation and a
  Wuxia town stay in place around it). A world export with the add-on is one terrain: it is never split into regions.
- With the plugin enabled (Project > Project Settings > Plugins > FrameRonin Terrain), select the node and use the
  brush toolbar above the 3D viewport: Raise, Lower, Smooth, Flatten and Paint material. Click and drag on the
  terrain. [ and ] change the radius, Ctrl+click picks the Flatten height. Every stroke is one undo step.
- Saving the scene (or "Save terrain") writes the heights and the material layer back to terrain.project.json and
  rewrites the control maps (control.png, control2.png, ..., or the one control_array.png Texture2DArray strip of an
  export with more than 16 slots) that the splat material reads. Reopen the same file
  in the FrameRonin Terrain Editor with "Load project" to keep editing it there.

Scripting
- get_height(global_position), grid_point(global_position), ray_hit(from, direction)
- sculpt(grid_point, "raise" | "lower" | "smooth" | "flatten", radius_cells, strength_0_1, target_0_1)
- paint(grid_point, radius_cells, slot_index), then end_stroke() to rebuild the collision and save() to write.

Limits
- Brushes follow the web Terrain Editor: heights stay between 0 and 1 (times the relief), radius is in grid cells.
- Tint, wetness, holes and regions are kept as they are; edit them in the web Terrain Editor.
- heightmap.r16, heightmap16.png and terrain.glb in an export are snapshots from export time and are not rewritten.
  Export again from the Terrain Editor to refresh them. In a world export, rivers, roads, plants and markers keep their
  exported heights; the navigation mesh bakes from the edited ground when the game starts.
- Very large grids (513 and up) rebuild the mesh more slowly while you sculpt.
- Add *.json to the export filter of your export preset so the game can read terrain.project.json.
