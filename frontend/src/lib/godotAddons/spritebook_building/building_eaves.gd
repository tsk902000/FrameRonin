@tool
extends RefCounted
## Curved, upturned eaves as one triangle mesh per roof: the alternative to the primitive eave skirts and corner
## pieces. The outline follows the roof edge, sags in the middle of each side and rises towards the corners.
## Meshes are {"positions", "normals", "triangles"} (flat arrays, triangles counter-clockwise seen from outside).

const ROWS := 3
const OUTLINE_SAMPLES := 32
const MIN_SIDE_SAMPLES := 3


static func _unit(x: float, z: float) -> Array:
	var l := sqrt(x * x + z * z)
	l = l if l != 0.0 else 1.0
	return [x / l, z / l]


static func _side_normal(a: Array, b: Array) -> Array:
	var n := _unit(b[1] - a[1], a[0] - b[0])
	return [-n[0], -n[1]] if n[0] * (a[0] + b[0]) + n[1] * (a[1] + b[1]) < 0.0 else n


static func _corner_frames(s: Dictionary) -> Array:
	var corners: Array = s["corners"]
	var n := corners.size()
	var sides := n if s["closed"] else n - 1
	var normals := []
	for i in sides:
		normals.append(_side_normal(corners[i], corners[(i + 1) % n]))
	var frames := []
	for i in n:
		var before: Array = normals[posmod(i - 1, sides)] if s["closed"] else normals[maxi(0, i - 1)]
		var after: Array = normals[i % sides] if s["closed"] else normals[mini(sides - 1, i)]
		var dir := _unit(before[0] + after[0], before[1] + after[1])
		frames.append({"dir": dir, "mitre": 1.0 / maxf(0.35, dir[0] * after[0] + dir[1] * after[1])})
	return frames


static func _outline(s: Dictionary) -> Array:
	var corners: Array = s["corners"]
	var n := corners.size()
	var sides := n if s["closed"] else n - 1
	var frames := _corner_frames(s)
	var steps := maxi(MIN_SIDE_SAMPLES, int(floorf(float(OUTLINE_SAMPLES) / sides + 0.5)))
	var outer := []
	for i in n:
		var f: Dictionary = frames[i]
		outer.append([corners[i][0] + f["dir"][0] * s["flare"] * f["mitre"], corners[i][1] + f["dir"][1] * s["flare"] * f["mitre"]])
	var samples := []
	for side in sides:
		var a := side
		var b := (side + 1) % n
		var last: bool = not s["closed"] and side == sides - 1
		for k in (steps + 1 if last else steps):
			var t := float(k) / steps
			var corner := pow(absf(2.0 * t - 1.0), 3.0)
			var near: Array = frames[a if t < 0.5 else b]["dir"]
			var ox: float = lerpf(outer[a][0], outer[b][0], t) + near[0] * s["reach"] * corner
			var oz: float = lerpf(outer[a][1], outer[b][1], t) + near[1] * s["reach"] * corner
			var ix := lerpf(corners[a][0], corners[b][0], t)
			var iz := lerpf(corners[a][1], corners[b][1], t)
			samples.append({"ix": ix, "iz": iz, "ox": ox, "oz": oz, "corner": corner, "out": _unit(ox - ix, oz - iz)})
	return samples


static func _height(s: Dictionary, r: float, corner: float) -> float:
	return s["y"] - s["drop"] * (2.0 * r - r * r) + s["lift"] * corner * r * r


static func _vertex(m: Dictionary, p: Array) -> int:
	(m["positions"] as Array).append_array(p)
	return (m["positions"] as Array).size() / 3 - 1


static func _point(m: Dictionary, i: int) -> Array:
	var positions: Array = m["positions"]
	return [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]


static func _sub(a: Array, b: Array) -> Array:
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]


static func _cross(a: Array, b: Array) -> Array:
	return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


## Two triangles for the quad a-b-c-d, wound so that their normals point along `want`.
static func _quad(m: Dictionary, a: int, b: int, c: int, d: int, want: Array) -> void:
	for tri: Array in [[a, b, c], [a, c, d]]:
		var n := _cross(_sub(_point(m, tri[1]), _point(m, tri[0])), _sub(_point(m, tri[2]), _point(m, tri[0])))
		var facing: float = n[0] * want[0] + n[1] * want[1] + n[2] * want[2]
		(m["triangles"] as Array).append_array([tri[0], tri[1], tri[2]] if facing >= 0.0 else [tri[0], tri[2], tri[1]])


static func _vertex_normals(m: Dictionary) -> Array:
	var positions: Array = m["positions"]
	var triangles: Array = m["triangles"]
	var sums := []
	sums.resize(positions.size())
	sums.fill(0.0)
	for t in range(0, triangles.size(), 3):
		var n := _cross(_sub(_point(m, triangles[t + 1]), _point(m, triangles[t])), _sub(_point(m, triangles[t + 2]), _point(m, triangles[t])))
		for v: int in [triangles[t], triangles[t + 1], triangles[t + 2]]:
			for k in 3:
				sums[v * 3 + k] += n[k]
	for v in range(0, sums.size(), 3):
		var l := sqrt(sums[v] * sums[v] + sums[v + 1] * sums[v + 1] + sums[v + 2] * sums[v + 2])
		l = l if l != 0.0 else 1.0
		for k in 3:
			sums[v + k] /= l
	return sums


static func _sheet(m: Dictionary, samples: Array, s: Dictionary, offset: float) -> Array:
	var grid := []
	for p: Dictionary in samples:
		var column := []
		for j in ROWS + 1:
			var r := float(j) / ROWS
			column.append(_vertex(m, [lerpf(p["ix"], p["ox"], r), _height(s, r, p["corner"]) - offset, lerpf(p["iz"], p["oz"], r)]))
		grid.append(column)
	return grid


static func _copy_row(m: Dictionary, grid: Array, row: int) -> Array:
	var out := []
	for column: Array in grid:
		out.append(_vertex(m, _point(m, column[row])))
	return out


static func _end_caps(m: Dictionary, samples: Array, top: Array, bottom: Array) -> void:
	var last := samples.size() - 1
	for pair: Array in [[0, 1], [last, last - 1]]:
		var end: int = pair[0]
		var next: int = pair[1]
		var along := [samples[end]["ix"] - samples[next]["ix"], 0.0, samples[end]["iz"] - samples[next]["iz"]]
		var upper := []
		var lower := []
		for v: int in top[end]:
			upper.append(_vertex(m, _point(m, v)))
		for v: int in bottom[end]:
			lower.append(_vertex(m, _point(m, v)))
		for j in ROWS:
			_quad(m, upper[j], upper[j + 1], lower[j + 1], lower[j], along)


static func eave_mesh(s: Dictionary) -> Dictionary:
	var samples := _outline(s)
	var m := {"positions": [], "triangles": []}
	var top := _sheet(m, samples, s, 0.0)
	var bottom := _sheet(m, samples, s, s["thickness"])
	var rim_top := _copy_row(m, top, ROWS)
	var rim_bottom := _copy_row(m, bottom, ROWS)
	var count := samples.size()
	var spans := count if s["closed"] else count - 1
	for k in spans:
		var k1 := (k + 1) % count
		var out: Array = samples[k]["out"]
		for j in ROWS:
			_quad(m, top[k][j], top[k1][j], top[k1][j + 1], top[k][j + 1], [0.0, 1.0, 0.0])
			_quad(m, bottom[k][j], bottom[k1][j], bottom[k1][j + 1], bottom[k][j + 1], [0.0, -1.0, 0.0])
		_quad(m, rim_top[k], rim_top[k1], rim_bottom[k1], rim_bottom[k], [out[0], 0.0, out[1]])
	if not s["closed"]:
		_end_caps(m, samples, top, bottom)
	return {"positions": m["positions"], "normals": _vertex_normals(m), "triangles": m["triangles"]}


## One curved eave as a "mesh" part of the curved eave set. `s` holds name, color, corners ([x, z] arrays),
## closed, y, flare, drop, lift, reach and thickness.
static func curved_eave(s: Dictionary) -> Dictionary:
	var mesh := eave_mesh(s)
	var positions: Array = mesh["positions"]
	var size := []
	for k in 3:
		var low := INF
		var high := -INF
		for i in range(k, positions.size(), 3):
			low = minf(low, positions[i])
			high = maxf(high, positions[i])
		size.append(maxf(0.01, high - low))
	return {"name": s["name"], "shape": "mesh", "x": 0.0, "y": 0.0, "z": 0.0, "w": size[0], "h": size[1], "d": size[2],
		"color": s["color"], "mesh": mesh, "eaves": "curved"}
