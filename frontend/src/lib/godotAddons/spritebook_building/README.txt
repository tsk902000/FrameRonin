SpriteBook Building add-on (Godot 4.2 or later)

What it does
- SpriteBookBuilding (building_node.gd) is a StaticBody3D whose Inspector parameters are the recipe of the
  SpriteBook Building Generator: class (171 original classes in six styles), width, depth, floors, floor height,
  plinth, roof kind and pitch, overhang, eave curve, double eaves, curved eaves, windows, door, balcony, columns,
  signboard, chimney, lanterns, colours, an optional wall texture, night lighting and a footing for slopes.
- Changing a parameter rebuilds the building's meshes, collision shapes and lamps right away, in the editor and in
  the game. The generated children are not saved with the scene: the parameters are the source of truth.
- With the plugin enabled (Project > Project Settings > Plugins > SpriteBook Building) the Inspector also shows
  "Rebuild", "Use class defaults", "Copy recipe" and "Paste recipe". Paste accepts this add-on's recipe JSON, a
  Building Generator recipe or a saved layout JSON (its main class and parameters). Each is one undo step.
- Night lighting: window glow and lamps switch with the night property. Inside an exported town the building
  follows the town's TownLights node, which follows a SpriteBook world's time of day.

Getting buildings into a project
- In the SpriteBook Building Generator, turn on "Editable buildings (Godot add-on)" before "Export Godot scene":
  every building in settlement.tscn becomes a SpriteBookBuilding with its own parameters and the add-on is in
  the ZIP. Copy both addons/ and settlement.tscn into your project root.
- Or add a SpriteBookBuilding node yourself and pick a class.

Limits
- Landmarks, enclosures, gates and streets of an exported town stay plain meshes; only buildings are editable.
- Lamps are capped at 8 per building.
- Rebuilding a large building (temple, gate tower, courtyard) takes a moment in the editor.
