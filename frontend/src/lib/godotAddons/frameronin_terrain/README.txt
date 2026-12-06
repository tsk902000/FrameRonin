FrameRonin Terrain add-on (Godot 4.2 or later)

What it does
- FrameRoninTerrain (terrain_node.gd) is a Node3D that reads a FrameRonin terrain project (terrain.project.json,
  format frameronin-terrain-1 to -5: -4 adds flowers and plant assets, -5 up to 32 material slots) and builds the
  terrain mesh and the ground collision from it, in the editor and in the game. When the export made the Vegetation
  node from the file's plant list (metadata/frameronin_plant_list), the plants are shown from the file at load too,
  unless the file lists none; any other vegetation is left as the scene has it, and painting only adds or removes
  the instances of the plants it changes. Assign the exported terrain_splat.tres as its material to see the painted
  material slots.
  Add-on version 1.2.0 reads -4 and -5 and edits tint, wetness, holes, regions and plants; older copies refuse -4/-5.
- Terrain Editor, World Generator and Wuxia Dream exports with "Include Godot editor add-on" already use it:
  terrain/terrain.tscn, or the Terrain node of world/world.tscn (water, roads, sites, vegetation, navigation and a
  Wuxia town stay in place around it). A world export with the add-on is one terrain: it is never split into regions.
- With the plugin enabled (Project > Project Settings > Plugins > FrameRonin Terrain), select the node and use the
  brush toolbar above the 3D viewport: Raise, Lower, Smooth, Flatten, Paint material, Tint (colour and strength),
  Wetness, Holes, Plants (woodland mix, conifer, broadleaf, shrub, rock or flowers at a density per 100 m2) and
  Regions (drag a rectangle; rename or remove regions from the list). "Erase / fill" removes tint, wetness or plants
  and fills holes. Click and drag on the terrain. [ and ] change the radius, Ctrl+click picks the Flatten height.
  Every stroke, and every region edit, is one undo step.
- After sculpting, plants stand on the new ground, and site and hotspot markers (with their entrances), road and river
  paths (RoadPaths, RiverPaths) and any node in the "frameronin_ground_follow" group move with the ground under them.
  Undo moves them back. Turn follow_ground off on the node to leave markers and paths where they are.
- Saving the scene (or "Save terrain") writes the heights, the material, tint, wetness and hole layers, the regions and
  the plants back to terrain.project.json, in the lowest format that holds them (-1 heights only, -2 paint layers,
  -3 plants, -4 flowers or plant assets, -5 above 16 slots), and rewrites the control maps (control.png, control2.png,
  ..., or the one control_array.png Texture2DArray strip of an export with more than 16 slots) and the tint.png and
  wetness.png maps that the splat material reads. Reopen the same file in the FrameRonin Terrain Editor with
  "Load project" to keep editing it there. Godot does not tell add-ons which scene is being saved, so saving any
  scene writes every terrain with unsaved edits in the open scene tabs.
- Region edits update the Regions Area3D boxes of a terrain export; they are not rebuilt when a scene opens (the
  file's regions are what TerrainData.get_region reads in the game).

Scripting
- get_height(global_position), grid_point(global_position), ray_hit(from, direction), region_at(global_position)
- sculpt(grid_point, "raise" | "lower" | "smooth" | "flatten", radius_cells, strength_0_1, target_0_1)
- paint(grid_point, radius_cells, slot_index)
- paint_layer(grid_point, "tint" | "wetness" | "hole", radius_cells, strength_0_1, color, erase)
- paint_plants(grid_point, radius_cells, "mixed" | "conifer" | "broadleaf" | "shrub" | "rock" | "flower", density, erase)
- add_region(grid_a, grid_b, name), rename_region(id, name), remove_region(id)
- then end_stroke() to rebuild the collision and re-ground, and save() to write.
- sync_vegetation() rebuilds the whole Vegetation node from the plant list (instances the list does not hold go).
- heights, materials, tint, wetness, holes, regions and plants are replaced by every edit and shared with undo
  snapshots: read them, but do not change them in place.

Limits
- Brushes follow the web Terrain Editor: heights stay between 0 and 1 (times the relief), radius is in grid cells.
- Tint, wetness, holes, regions and plants need paint layers (format -2 or later); a heights-only file can be sculpted.
- heightmap.r16, heightmap16.png and terrain.glb in an export are snapshots from export time and are not rewritten.
  Export again from the Terrain Editor to refresh them. The road and water meshes of a world export (roads.glb,
  water.glb) are imported snapshots too: their centre lines (RoadPaths, RiverPaths) follow the ground, the meshes do not.
  The navigation mesh bakes from the edited ground when the game starts.
- Plants painted into a kind that uses an imported GLB or sprite take the asset's size; a kind without a stand-in in
  the scene uses the procedural FrameRonin plant.
- Very large grids (513 and up) rebuild the mesh more slowly while you sculpt.
- Add *.json to the export filter of your export preset so the game can read terrain.project.json.
