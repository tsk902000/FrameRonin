/**
 * Background Studio's library: joining the two ends of a layer so it repeats, cutting a generated sheet into layers,
 * how layers slide as the camera moves, the prompt and the scene presets.
 */
import { expect, test } from '@playwright/test'

type Paint = (x: number, y: number) => number[]
type Colours = Record<'sky' | 'far' | 'mid' | 'near' | 'key' | 'clear', number[]>

interface Px {
  /** An image painted pixel by pixel; `paint` returns red, green, blue and alpha. */
  image(width: number, height: number, paint: Paint): ImageData
  /** A sheet of four strips, 100 rows each: a sky, then three standing layers whose outlines are 40, 55 and 70 rows down. */
  fourStrips(c: Colours): Paint
  /** Every distinct colour as "r,g,b,a". */
  colours(image: ImageData): string[]
  /** Row of the first visible pixel in a column; the image's height when the column is empty. */
  top(image: ImageData, x: number): number
  rgba(image: ImageData, x: number, y: number): number[]
  canvas(image: ImageData): HTMLCanvasElement
  file(image: ImageData, name: string): Promise<File>
}
declare global { interface Window { px: Px } }

const LIB = '/src/lib/'
const C: Colours = {
  sky: [90, 150, 230, 255], far: [120, 140, 170, 255], mid: [60, 120, 80, 255], near: [30, 70, 40, 255],
  key: [255, 0, 255, 255], clear: [0, 0, 0, 0],
}
const text = (colour: number[]) => colour.join()
const ARGS = { lib: LIB, c: C }

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('spritebook_lang')) localStorage.setItem('spritebook_lang', 'en')
    const canvas = (image: ImageData) => {
      const element = document.createElement('canvas')
      element.width = image.width
      element.height = image.height
      element.getContext('2d')!.putImageData(image, 0, 0)
      return element
    }
    window.px = {
      image(width, height, paint) {
        const image = new ImageData(width, height)
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) image.data.set(paint(x, y).map(Math.round), (y * width + x) * 4)
        return image
      },
      fourStrips: c => (_, y) => {
        const strip = Math.floor(y / 100), row = y % 100
        if (strip === 0) return c.sky
        return row >= [0, 40, 55, 70][strip]! ? [c.far, c.mid, c.near][strip - 1]! : c.key
      },
      colours(image) {
        const found = new Set<string>()
        for (let i = 0; i < image.data.length; i += 4) found.add(image.data.slice(i, i + 4).join())
        return [...found]
      },
      top(image, x) {
        for (let y = 0; y < image.height; y++) if (image.data[(y * image.width + x) * 4 + 3]! >= 128) return y
        return image.height
      },
      rgba: (image, x, y) => [...image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)],
      canvas,
      file: (image, name) => new Promise(resolve => canvas(image).toBlob(blob => resolve(new File([blob!], name, { type: 'image/png' })), 'image/png')),
    }
  })
  await page.goto('/')
})

// ---- Joining the ends of a strip ----

test('a strip whose ends differ has a seam; one that repeats, or changes only from top to bottom, has none', async ({ page }) => {
  const [ramp, wave, rows] = await page.evaluate(async ({ lib }) => {
    const { horizontalSeam } = await import(/* @vite-ignore */ lib + 'textureSeams.ts')
    return [
      window.px.image(64, 16, x => [x * 4, 90, 60, 255]),
      window.px.image(64, 16, x => [128 + 100 * Math.sin(x / 64 * Math.PI * 2), 90, 60, 255]),
      window.px.image(64, 16, (_, y) => [60, y * 16, 90, 255]),
    ].map(image => horizontalSeam(image) as { ratio: number; visible: boolean })
  }, ARGS)
  expect(ramp!.visible).toBe(true)
  expect(ramp!.ratio).toBeGreaterThan(10)
  expect(wave!.visible).toBe(false)
  expect(rows).toEqual({ ratio: 0, visible: false })
})

test('overlapping the ends makes a strip a fifth narrower, keeps its height and adds no colours', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { overlapEnds } = await import(/* @vite-ignore */ lib + 'textureSeams.ts')
    const strip = window.px.image(100, 20, x => [Math.floor(x / 10) * 25, 90, 60, 255])
    const before = new Set(window.px.colours(strip))
    const joined = overlapEnds(strip)
    return { width: joined.image.width, height: joined.image.height, added: window.px.colours(joined.image).filter(colour => !before.has(colour)).length }
  }, ARGS)
  expect(result).toEqual({ width: 80, height: 20, added: 0 })
})

test('a skyline that repeats every four fifths of the strip is joined without a trace', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { horizontalSeam, overlapEnds } = await import(/* @vite-ignore */ lib + 'textureSeams.ts')
    const top = (x: number) => 20 + Math.round(8 * Math.sin(x / 80 * Math.PI * 2))
    const strip = window.px.image(100, 40, (x, y) => y >= top(x) ? c.mid : c.clear)
    const joined = overlapEnds(strip)
    return {
      drawn: horizontalSeam(strip).visible, ratio: joined.ratio, visible: joined.visible, after: horizontalSeam(joined.image).visible,
      same: Array.from({ length: 80 }, (_, x) => window.px.top(joined.image, x) === top(x)).every(Boolean),
    }
  }, ARGS)
  expect(result).toEqual({ drawn: true, ratio: 0, visible: false, after: false, same: true })
})

test('a skyline that only climbs cannot be joined cleanly, and says so; mirroring it leaves no seam', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { horizontalSeam, mirrorRepeat, overlapEnds } = await import(/* @vite-ignore */ lib + 'textureSeams.ts')
    const strip = window.px.image(100, 40, (x, y) => y >= 30 - Math.round(x * 20 / 99) ? c.mid : c.clear)
    const joined = overlapEnds(strip)
    return { visible: joined.visible, ratio: joined.ratio, mirrored: horizontalSeam(mirrorRepeat(strip)) }
  }, ARGS)
  expect(result.visible).toBe(true)
  expect(result.ratio).toBeGreaterThan(5)
  expect(result.mirrored).toEqual({ ratio: 0, visible: false })
})

test('the cut runs where the two ends agree: skylines that cross are joined at their crossing', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { overlapEnds } = await import(/* @vite-ignore */ lib + 'textureSeams.ts')
    // The left end falls from row 10 to row 29, the middle is level, and the right end climbs back from row 29 to row 10.
    const top = (x: number) => x < 20 ? 10 + x : x < 80 ? 29 : 29 - (x - 80)
    const strip = window.px.image(100, 40, (x, y) => y >= top(x) ? c.mid : c.clear)
    const joined = overlapEnds(strip)
    const tops = Array.from({ length: joined.image.width }, (_, x) => window.px.top(joined.image, x))
    const steps = tops.map((value, x) => Math.abs(value - tops[(x + 1) % tops.length]!))
    return { visible: joined.visible, largestStep: Math.max(...steps), lowest: Math.max(...tops), highest: Math.min(...tops), colours: window.px.colours(joined.image).sort() }
  }, ARGS)
  // Left as drawn, the strip would jump 19 rows where its right end meets its left.
  expect(result.visible).toBe(false)
  expect(result.largestStep).toBeLessThanOrEqual(2)
  expect(result.lowest).toBe(29)
  expect(result.highest).toBeGreaterThanOrEqual(19)
  expect(result.colours).toEqual([text(C.clear), text(C.mid)].sort())
})

test('a mirrored strip is twice as wide and reads the same from both ends', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { mirrorRepeat } = await import(/* @vite-ignore */ lib + 'textureSeams.ts')
    const strip = window.px.image(30, 6, (x, y) => [x * 8, y * 40, 60, 255])
    const out = mirrorRepeat(strip)
    let symmetric = true, kept = true
    for (let y = 0; y < 6; y++) for (let x = 0; x < 30; x++) {
      if (window.px.rgba(out, x, y).join() !== window.px.rgba(out, 59 - x, y).join()) symmetric = false
      if (window.px.rgba(out, x, y).join() !== window.px.rgba(strip, x, y).join()) kept = false
    }
    return { width: out.width, height: out.height, symmetric, kept }
  }, ARGS)
  expect(result).toEqual({ width: 60, height: 6, symmetric: true, kept: true })
})

test('a strip too narrow to overlap is returned as it is', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { overlapEnds } = await import(/* @vite-ignore */ lib + 'textureSeams.ts')
    const strip = window.px.image(3, 4, x => [x * 80, 0, 0, 255])
    const joined = overlapEnds(strip)
    return { same: joined.image === strip, width: joined.image.width }
  }, ARGS)
  expect(result).toEqual({ same: true, width: 3 })
})

test('noise has no seam after its ends are overlapped, and transparency stays all or nothing', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { overlapEnds } = await import(/* @vite-ignore */ lib + 'textureSeams.ts')
    let seed = 7
    const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    const strip = window.px.image(120, 40, (_, y) => {
      const level = Math.floor(random() * 4) * 60
      return y < 8 ? [0, 0, 0, 0] : [level, level / 2, 255 - level, 255]
    })
    const joined = overlapEnds(strip)
    const alphas = new Set<number>()
    for (let i = 3; i < joined.image.data.length; i += 4) alphas.add(joined.image.data[i]!)
    return { visible: joined.visible, alphas: [...alphas].sort((a, b) => a - b) }
  }, ARGS)
  expect(result).toEqual({ visible: false, alphas: [0, 255] })
})

test('a layer is kept as drawn when its ends meet and overlapped when they do not; each way of repeating reports its join', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { applyWrap, autoWrap } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const ramp = window.px.image(100, 10, x => [x * 2, 90, 60, 255])
    const wave = window.px.image(100, 10, x => [128 + 100 * Math.sin(x / 100 * Math.PI * 2), 90, 60, 255])
    const summary = (mode: string) => { const { image, ratio, visible } = applyWrap(ramp, mode); return { width: image.width, visible, seamless: ratio === 0 } }
    return { ramp: autoWrap(ramp), wave: autoWrap(wave), asDrawn: summary('asDrawn'), overlap: summary('overlap').width, mirror: summary('mirror') }
  }, ARGS)
  expect(result).toEqual({
    ramp: 'overlap', wave: 'asDrawn', asDrawn: { width: 100, visible: true, seamless: false }, overlap: 80,
    mirror: { width: 200, visible: false, seamless: true },
  })
})

// ---- Cutting a sheet into layers ----

test('the screen colour a model painted is measured, not assumed, and an image without a screen has none', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { hexRgb, measureKey } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const offKey = window.px.image(100, 100, x => x < 50 ? [240, 20, 230, 255] : c.mid)
    const noScreen = window.px.image(100, 100, () => c.mid)
    return { magenta: hexRgb('#ff00ff'), blue: hexRgb('#1e90ff'), measured: measureKey(offKey, [255, 0, 255]), none: measureKey(noScreen, [255, 0, 255]) }
  }, ARGS)
  expect(result).toEqual({ magenta: [255, 0, 255], blue: [30, 144, 255], measured: [240, 20, 230], none: null })
})

test('a sheet of four strips becomes four layers: an opaque backdrop and three cut-outs standing on the bottom edge', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { splitSheet } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const sheet = window.px.image(400, 400, window.px.fourStrips(c))
    const { layers, report } = splitSheet(sheet, ['fill', 'ground', 'ground', 'ground'], 100, '#ff00ff')
    return {
      sizes: layers.map((layer: ImageData) => [layer.width, layer.height]), report,
      colours: layers.map((layer: ImageData) => window.px.colours(layer).sort()),
      tops: layers.map((layer: ImageData) => [0, 200, 399].map(x => window.px.top(layer, x))),
    }
  }, ARGS)
  expect(result.sizes).toEqual([[400, 100], [400, 100], [400, 100], [400, 100]])
  expect(result.report).toEqual({ empty: [], solid: [] })
  expect(result.colours).toEqual([[text(C.sky)], ...[C.far, C.mid, C.near].map(colour => [text(C.clear), text(colour)].sort())])
  expect(result.tops).toEqual([[0, 0, 0], [40, 40, 40], [55, 55, 55], [70, 70, 70]])
})

test('a strip the model drew taller than its share is cut where its screen really ends', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { splitSheet, stripEdges } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    // The sky runs 10 rows into the second strip's share.
    const sheet = window.px.image(400, 400, (_, y) => {
      if (y < 110) return c.sky
      if (y < 200) return y >= 140 ? c.far : c.key
      if (y < 300) return y >= 255 ? c.mid : c.key
      return y >= 370 ? c.near : c.key
    })
    const kinds = ['fill', 'ground', 'ground', 'ground']
    const { layers } = splitSheet(sheet, kinds, 100, '#ff00ff')
    return { edges: stripEdges(sheet, kinds, [255, 0, 255]), sky: window.px.colours(layers[0]), far: window.px.colours(layers[1]).sort(), farTop: window.px.top(layers[1], 200) }
  }, ARGS)
  expect(result.edges).toEqual([0, 110, 200, 300, 400])
  expect(result.sky).toEqual([text(C.sky)])
  expect(result.far).toEqual([text(C.clear), text(C.far)].sort())
  expect(result.farTop).toBeGreaterThanOrEqual(32)
  expect(result.farTop).toBeLessThanOrEqual(34)
})

test('the tinted fringe a model blends along an outline is cleared, and the same hue inside the drawing is kept', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { cutKey } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const purple = [150, 60, 170, 255]
    const strip = window.px.image(200, 100, (x, y) => {
      if (y < 50) return c.key
      if (y === 50) return [158, 60, 168, 255] // halfway between the screen and the drawing
      return y >= 70 && y < 80 && x >= 50 && x < 60 ? purple : c.mid
    })
    const out = cutKey(strip, [255, 0, 255])
    return { top: window.px.top(out, 10), edges: [window.px.top(out, 0), window.px.top(out, 199)], colours: window.px.colours(out).sort(), purple: purple.join() }
  }, ARGS)
  expect(result.top).toBe(51)
  // The strip's first and last column are cleared like the rest: no pixel of fringe is left standing at an edge.
  expect(result.edges).toEqual([51, 51])
  expect(result.colours).toEqual([text(C.clear), text(C.mid), result.purple].sort())
})

test('an outline pixel that mixes the screen into the drawing takes the drawing’s colour, or goes when it is mostly screen', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { cutKey } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const leaf = [120, 200, 60, 255], ember = [255, 120, 0, 255], night = [60, 40, 120, 255], glint = [80, 90, 200, 255]
    // One outline row at y = 50, over three drawings side by side. The screen's hue is turned by what it mixes with,
    // so none of these rows is the screen's own tint.
    const strip = window.px.image(300, 100, (x, y) => {
      if (y < 50) return c.key
      if (x < 100) return y === 50 ? [161, 140, 119, 255] : leaf // 30% screen over a leaf
      if (x < 200) return y === 50 ? [255, 42, 166, 255] : ember // 65% screen over an ember
      return y === 50 ? glint : night // the drawing's own highlight, not on the way to the screen's colour
    })
    const out = cutKey(strip, [255, 0, 255])
    const grey = cutKey(window.px.image(100, 100, (_, y) => y < 50 ? [128, 128, 128, 255] : y === 50 ? [122, 186, 74, 255] : leaf), [128, 128, 128])
    return {
      colours: window.px.colours(out).sort(), tops: [50, 150, 250].map(x => window.px.top(out, x)), rim: window.px.rgba(out, 50, 50),
      highlight: window.px.rgba(out, 250, 50), expected: [c.clear, leaf, ember, night, glint].map(colour => colour.join()).sort(), leaf,
      greyRim: window.px.rgba(grey, 50, 50),
    }
  }, ARGS)
  expect(result.tops).toEqual([50, 51, 50])
  expect(result.rim).toEqual(result.leaf)
  expect(result.highlight).toEqual([80, 90, 200, 255])
  // No colour is invented: a mixed pixel takes a colour the drawing already has.
  expect(result.colours).toEqual(result.expected)
  // A grey screen has no tint to recognise it by, so a rim a fifth of the way towards it is the drawing's own shading and stays.
  expect(result.greyRim).toEqual([122, 186, 74, 255])
})

test('an outline darker than the drawing, with the screen blended into it, loses the screen and keeps its darkness, on any screen colour; the drawing’s own dark outline and a trim brighter than any blend stay', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { cutKey } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const green = [0, 255, 0], magenta = [255, 0, 255]
    const mix = (colour: number[], key: number[], share: number) => [...key.map((value, at) => colour[at]! + (value - colour[at]!) * share), 255]
    const shade = (colour: number[], by: number) => [...colour.slice(0, 3).map(value => value * by), 255]
    const wall = [97, 48, 216, 255], leaf = [120, 200, 60, 255], trim = [78, 166, 173, 255]
    const outline = shade(wall, 0.6)
    // One outline row at y = 50 over a night wall: a dark outline with 35% of the screen in it, the same outline as
    // drawn, and a neon trim that is lighter than any mix of the screen and the wall.
    const city = cutKey(window.px.image(300, 100, (x, y) => {
      if (y < 50) return [...green, 255]
      if (y > 50) return wall
      return x < 100 ? mix(outline, green, 0.35) : x < 200 ? outline : trim
    }), green)
    // A leaf's dark outline with a quarter of a magenta screen in it: a muddy mauve, not the screen's own hue.
    const forest = cutKey(window.px.image(100, 100, (_, y) => y < 50 ? [...magenta, 255] : y === 50 ? mix(shade(leaf, 0.5), magenta, 0.25) : leaf), magenta)
    // Three rows into a taller strip, deeper than any fringe: a dash of the screen's colour dimmed to two fifths, with
    // nothing of the wall below in it. That is no outline of the wall's, so it is not painted black.
    const dash = [0, 100, 0, 255]
    const tall = cutKey(window.px.image(60, 250, (x, y) => y < 50 ? [...green, 255] : y === 52 && x >= 20 && x < 40 ? dash : wall), green)
    return {
      dash: window.px.rgba(tall, 30, 52),
      tops: [50, 150, 250].map(x => window.px.top(city, x)), blended: window.px.rgba(city, 50, 50), drawn: window.px.rgba(city, 150, 50),
      trim: window.px.rgba(city, 250, 50), wall: window.px.rgba(city, 50, 51), mauve: window.px.rgba(forest, 50, 50),
    }
  }, { lib: LIB })
  const near = (colour: number[], wanted: number[]) => colour.every((value, at) => Math.abs(value - wanted[at]!) <= 2)
  expect(result.tops).toEqual([50, 50, 50])
  // The screen is taken out of the outline; what is left is the outline as it was drawn, not the wall behind it.
  expect(near(result.blended, [58, 29, 130, 255]), text(result.blended)).toBe(true)
  expect(near(result.mauve, [60, 100, 30, 255]), text(result.mauve)).toBe(true)
  expect(result.drawn).toEqual([58, 29, 130, 255])
  expect(result.trim).toEqual([78, 166, 173, 255])
  expect(result.wall).toEqual([97, 48, 216, 255])
  expect(result.dash).toEqual([0, 100, 0, 255])
})

test('a blend two pixels wide is taken out from the inside outwards; a speck of dulled screen inside the drawing goes and a flower in its hue stays', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { cutKey } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const leaf = [120, 200, 60, 255], dull = [200, 40, 190, 255], bloom = [170, 60, 170, 255], rimLight = [150, 190, 230, 255]
    const inside = (x: number, y: number, left: number, top: number, size: number) => x >= left && x < left + size && y >= top && y < top + size
    const strip = window.px.image(300, 300, (x, y) => {
      if (y < 50) return c.key
      if (x >= 200) return y === 50 ? rimLight : leaf // a cool rim light: shading that does not run towards the screen's colour
      if (y === 50) return [181, 110, 148, 255] // 45% screen over a leaf
      if (y === 51) return [147, 160, 99, 255] // 20% screen over a leaf
      // A speck that is more screen than drawing is the screen showing through; a small flower in its hue holds less of it and is the drawing's.
      return inside(x, y, 50, 150, 2) ? dull : inside(x, y, 120, 150, 3) ? bloom : leaf
    })
    const out = cutKey(strip, [255, 0, 255])
    return {
      rows: [50, 51, 52].map(y => window.px.rgba(out, 20, y)), top: window.px.top(out, 20), speck: window.px.rgba(out, 50, 150), flower: window.px.rgba(out, 121, 151),
      rimLight: window.px.rgba(out, 250, 50), colours: window.px.colours(out).length, leaf, dull, bloom,
    }
  }, ARGS)
  expect(result.top).toBe(50)
  expect(result.rows).toEqual([result.leaf, result.leaf, result.leaf])
  expect(result.speck).toEqual([0, 0, 0, 0])
  expect(result.flower).toEqual(result.bloom)
  expect(result.rimLight).toEqual([150, 190, 230, 255])
  // Clear, leaf, flower and rim light: the two blended rows and the speck are gone and nothing new came in.
  expect(result.colours).toBe(4)
})

test('a thin line the screen is blended into stays whole and takes its ink back, while a body’s fringe and a faint haze still go', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { cutKey } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const ink = [10, 4, 84], screen = [255, 0, 255]
    /** The ink with a share of the screen blended in, as a model paints a line narrower than its brush. */
    const blend = (share: number) => [...ink.map((value, channel) => value + share * (screen[channel]! - value)), 255]
    // A wire along row 30 that steps down to row 31 at x = 120. Half of it is solid ink; the other half is ink the
    // screen is blended into (40%), as are the two rows it shares at the step (45%). A row of blur (70%) runs along both sides.
    const wireRow = (x: number) => x < 120 ? 30 : 31
    const wire = (x: number, y: number): number[] | null => {
      if (x < 24 || x >= 210) return null
      const atStep = x >= 118 && x < 122
      const top = atStep ? 30 : wireRow(x), bottom = atStep ? 31 : wireRow(x)
      if (y >= top && y <= bottom) return atStep ? blend(0.45) : x % 12 < 6 ? [...ink, 255] : blend(0.4)
      return y === top - 1 || y === bottom + 1 ? blend(0.7) : null
    }
    // Two masts. The first has no solid pixel anywhere: a third of the screen is blended into its core, with blur on
    // both sides. The second is solid ink with half-blended sides, which are fringe like a body's.
    const mast = (x: number, y: number): number[] | null => {
      if (y < 50 || y >= 110) return null
      if (Math.abs(x - 40) <= 1) return blend(x === 40 ? 0.35 : 0.7)
      return Math.abs(x - 100) > 1 ? null : x === 100 ? [...ink, 255] : blend(0.5)
    }
    // A body with the fringe a model blends along its outline, and a faint line that is three quarters screen.
    const body = (x: number, y: number): number[] | null => x >= 150 && x < 200 && y >= 59 && y < 110 ? y === 59 ? [158, 60, 168, 255] : c.mid : null
    const haze = (x: number, y: number): number[] | null => y === 15 && x >= 20 && x < 220 ? blend(0.75) : null
    const strip = window.px.image(240, 120, (x, y) => wire(x, y) ?? mast(x, y) ?? body(x, y) ?? haze(x, y) ?? c.key)
    const out = cutKey(strip, screen)
    const seen = (x: number, y: number) => out.data[(y * out.width + x) * 4 + 3]! > 0
    const span = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => from + index)
    const colours = (columns: number[], rows: number[]) => [...new Set(columns.flatMap(x => rows.filter(y => seen(x, y)).map(y => window.px.rgba(out, x, y).join())))]
    const across = span(24, 210).map(x => span(26, 36).filter(y => seen(x, y)).length)
    /** The narrowest and the widest a mast is left, away from its ends. */
    const widths = (centre: number) => {
      const found = span(52, 108).map(y => span(centre - 4, centre + 5).filter(x => seen(x, y)).length)
      return [Math.min(...found), Math.max(...found)]
    }
    return {
      ink: [...ink, 255].join(), drawnCore: blend(0.35).map(Math.round).join(),
      wire: { broken: across.filter(count => count === 0).length, thickest: Math.max(...across), colours: colours(span(24, 210), span(26, 36)) },
      blended: { widths: widths(40), colours: colours([40], span(52, 108)) },
      solid: { widths: widths(100), colours: colours(span(96, 105), span(52, 108)) },
      // The body's blended top row goes as before, and the row under it stays.
      body: [seen(170, 59), seen(170, 60)], haze: span(20, 220).filter(x => seen(x, 15)).length,
    }
  }, ARGS)
  expect(result.wire.broken).toBe(0)
  expect(result.wire.thickest).toBeLessThanOrEqual(2)
  // Every pixel left of the wire has the colour of the ink drawn beside it: no colour is invented.
  expect(result.wire.colours).toEqual([result.ink])
  expect(result.solid).toEqual({ widths: [1, 1], colours: [result.ink] })
  // With no ink near to go by, a line keeps the colour it was drawn in, screen and all: a guess would be a colour nobody drew.
  expect(result.blended).toEqual({ widths: [1, 1], colours: [result.drawnCore] })
  expect(result.body).toEqual([false, true])
  expect(result.haze).toBe(0)
})

test('a thin line in the screen’s own hue stays as it was drawn, a slanting line and one from edge to edge hold, and a speck or the blend over a spire’s tip is no line', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { cutKey } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const screen = [0, 255, 0], twig = [40, 120, 40, 255], vine = [30, 150, 30, 255], ink = [20, 20, 20, 255], stone = [50, 50, 50, 255]
    const over = (colour: number[], share: number) => [...colour.slice(0, 3).map((value, channel) => value + share * (screen[channel]! - value)), 255]
    // A line running down to the right: four pixels of ink, then four with 40% of the screen in them, and so on.
    const slant = (x: number, y: number): number[] | null => x >= 100 && x < 160 && x - 100 === y - 20 ? (x - 100) % 8 < 4 ? ink : over(ink, 0.4) : null
    // A spire that widens by a pixel every two rows, with the screen blended over every pixel that touches it.
    const inSpire = (x: number, y: number) => y >= 71 && y < 130 && Math.abs(x - 200) <= Math.floor((y - 71) / 2)
    const spire = (x: number, y: number): number[] | null => {
      if (inSpire(x, y)) return stone
      return inSpire(x + 1, y) || inSpire(x - 1, y) || inSpire(x, y + 1) || inSpire(x, y - 1) ? over(stone, 0.4) : null
    }
    const strip = window.px.image(240, 140, (x, y) => {
      if (y === 20 && x >= 20 && x < 80) return twig // in the screen's hue, with nothing of the screen in it
      if ((x === 30 || x === 0) && y === 60) return over(ink, 0.4) // one blended pixel on its own, and one in the strip's first column
      // A bright vine that reads as half screen over the stone lying three pixels under it, which it does not touch.
      if (y === 100 && x >= 20 && x < 80) return vine
      if (x >= 40 && x < 43 && y >= 103 && y < 106) return stone
      // A wire from one edge of the strip to the other; the screen is blended into its first and last pixels.
      if (y === 136) return x < 3 || x >= 237 || x % 8 >= 4 ? over(ink, 0.4) : ink
      return slant(x, y) ?? spire(x, y) ?? [...screen, 255]
    })
    const out = cutKey(strip, screen)
    const seen = (x: number, y: number) => out.data[(y * out.width + x) * 4 + 3]! > 0
    const span = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => from + index)
    const distinct = (points: number[][]) => [...new Set(points.map(([x, y]) => window.px.rgba(out, x!, y!).join()))]
    const twigColumns = span(0, 90).filter(x => seen(x, 20))
    const onSlant = span(0, 60).map(step => [100 + step, 20 + step]).filter(([x, y]) => seen(x!, y!))
    const spireBox = span(160, 240).flatMap(x => span(60, 135).map(y => [x, y])) // down to the wire's rows, not into them
    return {
      twig: { columns: [twigColumns[0], twigColumns.at(-1), twigColumns.length], colours: distinct(twigColumns.map(x => [x, 20])) },
      slant: { pixels: onSlant.length, colours: distinct(onSlant), beside: span(100, 160).flatMap(x => span(20, 80).filter(y => x - 100 !== y - 20 && seen(x, y))).length },
      speck: [seen(30, 60), seen(0, 60)],
      vine: { pixels: span(0, 90).filter(x => seen(x, 100)).length, colours: distinct(span(0, 90).filter(x => seen(x, 100)).map(x => [x, 100])), vineColour: vine.join() },
      wire: { pixels: span(0, 240).filter(x => seen(x, 136)).length, colours: distinct(span(0, 240).filter(x => seen(x, 136)).map(x => [x, 136])) },
      spire: { left: spireBox.filter(([x, y]) => seen(x!, y!)).length, drawn: spireBox.filter(([x, y]) => inSpire(x!, y!)).length, top: window.px.top(out, 200) },
      twigColour: twig.join(), ink: ink.join(),
    }
  }, ARGS)
  // The twig keeps its own green; only the pixel at each end, which nothing continues, goes like any fringe.
  expect(result.twig).toEqual({ columns: [21, 78, 58], colours: [result.twigColour] })
  expect(result.slant).toEqual({ pixels: 60, colours: [result.ink], beside: 0 })
  expect(result.speck).toEqual([false, false])
  // Only what a line is joined to can be its ink: the stone is not, so the vine keeps its green.
  expect(result.vine).toEqual({ pixels: 58, colours: [result.vine.vineColour], vineColour: result.vine.vineColour })
  // A layer repeats sideways, so a line that reaches the strip's edge goes on there: its edge pixels are no loose ends.
  expect(result.wire).toEqual({ pixels: 240, colours: [result.ink] })
  expect(result.spire.left).toBe(result.spire.drawn)
  expect(result.spire.top).toBe(71)
})

test('ink runs along a thin line: a wire blended into the screen from end to end takes the colour of the post it hangs from, and a loose line or a cord in its own colour stays', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { cutKey } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const key = [0, 255, 0, 255], ink = [15, 10, 70, 255], red = [200, 30, 30, 255]
    const blend = (share: number) => ink.map((value, channel) => channel === 3 ? 255 : Math.round(value + share * (key[channel]! - value)))
    const strip = window.px.image(240, 140, (x, y) => {
      if (x >= 20 && x < 26 && y >= 30) return ink // a post, six pixels across
      // A wire hanging from the post, nowhere in pure ink: the screen is blended in all along it, in turns more and less.
      if (y === 50 && x >= 26 && x < 190) return blend(x % 20 < 10 ? 0.3 : 0.4)
      if (y === 80 && x >= 60 && x < 200) return blend(0.3) // the same blend joined to nothing purer
      if (y === 100 && x >= 26 && x < 120) return red // a cord tied to the post, no mix of the screen and the post's ink
      return key
    })
    const out = cutKey(strip, [0, 255, 0])
    const row = (y: number, from: number, to: number) => {
      const found = new Set<string>()
      let pixels = 0
      for (let x = from; x < to; x++) {
        const colour = window.px.rgba(out, x, y)
        if (colour[3]) { pixels++; found.add(colour.join()) }
      }
      return { pixels, colours: [...found] }
    }
    return { wire: row(50, 26, 240), loose: row(80, 26, 240), cord: row(100, 26, 240), ink: ink.join(), drawn: blend(0.3).join(), red: red.join() }
  }, ARGS)
  // Ink from the post reaches the far end, 164 pixels away, and the wire is one colour the drawing already had.
  expect(result.wire).toEqual({ pixels: 164, colours: [result.ink] })
  // Whether that blend is a tinted line or ink of its own cannot be told, so nothing is guessed.
  expect(result.loose).toEqual({ pixels: 140, colours: [result.drawn] })
  expect(result.cord).toEqual({ pixels: 94, colours: [result.red] })
})

test('the screen showing through a small gap is cleared with its blur, on any screen colour; a larger patch in the screen’s hue, or one the strip’s edge cuts off, is the drawing’s', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { cutKey } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const leaf = [120, 200, 60, 255], shade = [20, 60, 40, 255], gap = [175, 25, 184, 255], lamp = [175, 25, 184, 255]
    const within = (x: number, y: number, left: number, top: number, wide: number, high = wide) => x >= left && x < left + wide && y >= top && y < top + high
    const strip = window.px.image(300, 200, (x, y) => {
      if (y < 40) return c.key
      // A gap between leaves, blurred: three pixels each way of dulled screen and a ring where it is mixed into the leaf.
      if (within(x, y, 50, 100, 3)) return gap
      if (within(x, y, 49, 99, 5)) return [161, 140, 119, 255] // 30% screen over a leaf
      // A gap beside a dark outline: the screen dulled twice over, the darker half holding under half of its tint.
      if (within(x, y, 100, 100, 2, 1)) return x === 100 ? [190, 20, 200, 255] : [150, 30, 160, 255]
      if (within(x, y, 98, 99, 6, 3)) return shade
      // A wider gap, as between two boughs: eight pixels each way of the same dulled screen.
      if (within(x, y, 250, 60, 8)) return gap
      // Eleven pixels each way in the same colour as the gap: too large for a gap, so a lamp somebody drew.
      if (within(x, y, 200, 100, 11)) return lamp
      // The strip's edge cuts this one off, so how large it is cannot be seen.
      if (within(x, y, 0, 150, 2)) return lamp
      return leaf
    })
    const out = cutKey(strip, [255, 0, 255])
    // The same on a green screen: a gap in a trunk, and a patch too large to be one.
    const trunk = [110, 70, 40, 255], through = [50, 200, 60, 255]
    const green = cutKey(window.px.image(200, 200, (x, y) => {
      if (y < 40) return [0, 255, 0, 255]
      return within(x, y, 50, 100, 2) ? through : within(x, y, 120, 100, 11) ? through : trunk
    }), [0, 255, 0])
    const seen = (image: ImageData, x: number, y: number) => window.px.rgba(image, x, y)[3] === 255
    return {
      gap: [seen(out, 50, 100), seen(out, 51, 101), seen(out, 52, 102)], wide: [seen(out, 250, 60), seen(out, 253, 63), seen(out, 257, 67)], ring: [window.px.rgba(out, 49, 99), window.px.rgba(out, 51, 99), window.px.rgba(out, 53, 103)],
      outline: [seen(out, 100, 100), seen(out, 101, 100)], shade: window.px.rgba(out, 99, 100),
      lamp: [window.px.rgba(out, 200, 100), window.px.rgba(out, 205, 105), window.px.rgba(out, 210, 110)], atEdge: [window.px.rgba(out, 0, 150), window.px.rgba(out, 1, 151)],
      colours: window.px.colours(out).sort(), expected: [c.clear, leaf, shade, lamp].map(colour => colour.join()).sort(),
      green: [seen(green, 50, 100), seen(green, 51, 101), seen(green, 120, 100), seen(green, 130, 110)], leaf, shadeColour: shade, lampColour: lamp,
    }
  }, ARGS)
  expect(result.gap).toEqual([false, false, false])
  expect(result.wide).toEqual([false, false, false])
  // The ring takes the leaf's colour: no pink is left around the hole.
  expect(result.ring).toEqual([result.leaf, result.leaf, result.leaf])
  expect(result.outline).toEqual([false, false])
  expect(result.shade).toEqual(result.shadeColour)
  expect(result.lamp).toEqual([result.lampColour, result.lampColour, result.lampColour])
  expect(result.atEdge).toEqual([result.lampColour, result.lampColour])
  expect(result.colours).toEqual(result.expected)
  expect(result.green).toEqual([false, false, true, true])
})

test('a sliver of screen on a strip’s edge column is cleared when the strip’s other end is open screen there, since a layer repeats sideways; beside a drawn end, or when it is large, it stays', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { cutKey } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const wall = [20, 30, 90, 255], sliver = [190, 20, 200, 255], lamp = [175, 25, 184, 255]
    const within = (x: number, y: number, left: number, top: number, wide: number, high = wide) => x >= left && x < left + wide && y >= top && y < top + high
    const strip = window.px.image(300, 200, (x, y) => {
      // The left end is open screen down to row 120; the right end is a wall from row 60 down, open again in rows 170 to 179.
      if (y < 60 || (x < 40 && y < 120) || within(x, y, 260, 170, 40, 10)) return c.key
      // The model ran the screen on past the wall for one column: dulled, with a column of its blend beside it.
      if (within(x, y, 299, 80, 1, 10)) return sliver
      if (within(x, y, 298, 80, 1, 10)) return [126, 17, 164, 255] // 45% screen over the wall
      // The same sliver where the other end of the strip is drawn: how far it goes on cannot be seen.
      if (within(x, y, 299, 150, 1, 10)) return sliver
      // One on the left edge, starting a row below where the right end's opening stops: the two still touch at a corner.
      if (within(x, y, 0, 180, 1, 6)) return sliver
      // Eleven pixels each way on the edge beside open screen: too large for a gap, so a lamp somebody drew.
      if (within(x, y, 289, 100, 11)) return lamp
      return wall
    })
    const out = cutKey(strip, [255, 0, 255])
    const column = (x: number, top: number, rows: number) => Array.from({ length: rows }, (_, row) => window.px.rgba(out, x, top + row).join())
    return {
      sliver: [...new Set(column(299, 80, 10))], blend: [...new Set(column(298, 80, 10))], kept: [...new Set(column(299, 150, 10))],
      left: [...new Set(column(0, 180, 6))],
      lamp: [window.px.rgba(out, 289, 100), window.px.rgba(out, 299, 105), window.px.rgba(out, 299, 110)],
      colours: window.px.colours(out).sort(), expected: [c.clear, wall, sliver, lamp].map(colour => colour.join()).sort(),
      clear: c.clear.join(), sliverColour: sliver.join(), lampColour: lamp,
    }
  }, ARGS)
  expect(result.sliver).toEqual([result.clear])
  // The column of blend beside it is in the screen's hue too and goes with it: no violet edge is left.
  expect(result.blend).toEqual([result.clear])
  expect(result.kept).toEqual([result.sliverColour])
  expect(result.left).toEqual([result.clear])
  expect(result.lamp).toEqual([result.lampColour, result.lampColour, result.lampColour])
  expect(result.colours).toEqual(result.expected)
})

test('a standing layer the model stopped short of the bottom edge is carried down to it, and its gaps stay open', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { cutKey, settleStrip } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const strip = window.px.image(200, 100, (x, y) => y >= 40 && y < 97 && !(x >= 100 && x < 120) ? c.mid : c.key)
    const out = settleStrip(cutKey(strip, [255, 0, 255]), 'ground', [255, 0, 255])
    return { bottom: window.px.rgba(out, 10, 99), gap: window.px.rgba(out, 110, 99), top: window.px.top(out, 10) }
  }, ARGS)
  expect(result).toEqual({ bottom: C.mid, gap: C.clear, top: 40 })
})

test('a floating layer keeps clear of both edges: what the strips beside it spilled in is removed', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { cutKey, settleStrip } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const cloud = [240, 240, 250, 255]
    const strip = window.px.image(200, 100, (x, y) => {
      if (y === 0) return c.sky
      if (y === 99) return c.near
      return y >= 30 && y < 60 && x >= 40 && x < 160 ? cloud : c.key
    })
    const out = settleStrip(cutKey(strip, [255, 0, 255]), 'float', [255, 0, 255])
    return { colours: window.px.colours(out).sort(), cloud: cloud.join(), middle: window.px.rgba(out, 100, 45) }
  }, ARGS)
  expect(result.colours).toEqual([text(C.clear), result.cloud].sort())
  expect(result.middle.join()).toBe(result.cloud)
})

test('screen colour left in the lowest rows of a backdrop is painted over from above', async ({ page }) => {
  const colours = await page.evaluate(async ({ lib, c }) => {
    const { settleStrip } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const strip = window.px.image(200, 100, (_, y) => y >= 97 ? c.key : c.sky)
    return window.px.colours(settleStrip(strip, 'fill', [255, 0, 255]))
  }, ARGS)
  expect(colours).toEqual([text(C.sky)])
})

test('the screen of the strip below, blended into a layer’s lowest row, is painted over from above; the drawing’s own purple is not', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { cutKey, settleStrip } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const spilled = [164, 21, 195, 255], night = [70, 50, 130, 255] // the next strip's screen dulled by the row above it; a night scene's wall
    const strip = (ground: number[]) => window.px.image(200, 100, (_, y) => y < 40 ? c.key : y === 99 ? spilled : ground)
    const cut = (kind: string, ground: number[]) => settleStrip(kind === 'fill' ? strip(ground) : cutKey(strip(ground), [255, 0, 255]), kind, [255, 0, 255])
    const wall = settleStrip(cutKey(window.px.image(200, 100, (_, y) => y < 40 ? c.key : y >= 97 ? night : c.mid), [255, 0, 255]), 'ground', [255, 0, 255])
    // A dusk backdrop painted in the screen's hue down to its last row, and one whose last two rows the next strip spilled into.
    const horizon = [230, 100, 190, 255]
    const dusk = settleStrip(window.px.image(200, 100, (_, y) => y >= 90 ? horizon : c.sky), 'fill', [255, 0, 255])
    const twoRows = settleStrip(window.px.image(200, 100, (_, y) => y >= 98 ? spilled : c.sky), 'fill', [255, 0, 255])
    return {
      standing: window.px.rgba(cut('ground', c.mid), 10, 99), backdrop: window.px.rgba(settleStrip(window.px.image(200, 100, (_, y) => y === 99 ? spilled : c.sky), 'fill', [255, 0, 255]), 10, 99),
      wall: window.px.rgba(wall, 10, 99), dusk: [89, 90, 95, 99].map(y => window.px.rgba(dusk, 10, y).join()), twoRows: window.px.colours(twoRows), horizon: horizon.join(),
    }
  }, ARGS)
  expect(result.standing).toEqual(C.mid)
  expect(result.backdrop).toEqual(C.sky)
  expect(result.wall).toEqual([70, 50, 130, 255])
  expect(result.dusk).toEqual([text(C.sky), result.horizon, result.horizon, result.horizon])
  expect(result.twoRows).toEqual([text(C.sky)])
})

test('the next strip’s screen blended faintly into a layer’s lowest rows is painted over from above, on any screen colour; a band the drawing starts higher up and a few pebbles in the screen’s hue stay', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { cutKey, settleStrip } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const green = [0, 255, 0], magenta = [255, 0, 255], night = [46, 32, 104, 255]
    const mix = (colour: number[], key: number[], share: number) => [...key.map((value, at) => colour[at]! + (value - colour[at]!) * share), 255]
    /** A standing layer, 60 rows of one colour, with a share of the screen mixed into each row. */
    const standing = (ground: number[], key: number[], screen: (x: number, y: number) => number) =>
      settleStrip(cutKey(window.px.image(200, 100, (x, y) => y < 40 ? [...key, 255] : mix(ground, key, screen(x, y))), key), 'ground', key)
    // 30% of the screen in the last row is too dull to be the screen's own hue: on the wall it is a teal row, on the hill a mauve one.
    const lastRow = (_: number, y: number) => y === 99 ? 0.3 : 0
    const backdrop = settleStrip(window.px.image(200, 100, (x, y) => mix(c.sky, magenta, lastRow(x, y))), 'fill', magenta)
    const band = standing(c.mid, magenta, (_, y) => y >= 96 ? 0.3 : 0)
    const pebbles = standing(c.mid, magenta, (x, y) => y === 99 && x % 5 === 2 ? 0.3 : 0)
    return {
      hill: window.px.colours(standing(c.mid, magenta, lastRow)).sort(), wall: window.px.colours(standing(night, green, lastRow)).sort(), night: night.join(),
      // Two rows alike: the lower one leans to the screen only once the row above it has been painted over.
      twoRows: window.px.colours(standing(c.mid, magenta, (_, y) => y >= 98 ? 0.3 : 0)).sort(), backdrop: window.px.colours(backdrop),
      // A grey screen has no tint to tell a blend from shading by, so the row stays.
      grey: window.px.rgba(standing(night, [128, 128, 128], lastRow), 10, 99),
      band: [95, 96, 98, 99].map(y => window.px.rgba(band, 10, y).join()), pebbles: [1, 2].map(x => window.px.rgba(pebbles, x, 99).join()),
      blend: mix(c.mid, magenta, 0.3).map(Math.round).join(),
    }
  }, ARGS)
  expect(result.hill).toEqual([text(C.clear), text(C.mid)].sort())
  expect(result.wall).toEqual([text(C.clear), result.night].sort())
  expect(result.twoRows).toEqual([text(C.clear), text(C.mid)].sort())
  expect(result.grey).toEqual([71, 61, 111, 255])
  expect(result.backdrop).toEqual([text(C.sky)])
  expect(result.band).toEqual([text(C.mid), result.blend, result.blend, result.blend])
  expect(result.pebbles).toEqual([text(C.mid), result.blend])
})

test('a sheet that is already transparent is not keyed: its own magenta stays', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { splitSheet } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const sheet = window.px.image(200, 200, (x, y) => {
      if (y < 100) return c.sky
      if (y < 150) return c.clear
      return y >= 160 && y < 170 && x >= 50 && x < 60 ? c.key : c.mid
    })
    const { layers, report } = splitSheet(sheet, ['fill', 'ground'], 100, '#ff00ff')
    return { colours: window.px.colours(layers[1]).sort(), top: window.px.top(layers[1], 10), report }
  }, ARGS)
  expect(result.colours).toEqual([text(C.clear), text(C.key), text(C.mid)].sort())
  expect(result.top).toBe(50)
  expect(result.report).toEqual({ empty: [], solid: [] })
})

test('a strip the model left empty and a cut-out that came back solid are both reported', async ({ page }) => {
  const report = await page.evaluate(async ({ lib, c }) => {
    const { splitSheet } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const sheet = window.px.image(200, 300, (_, y) => y < 100 ? c.sky : y < 200 ? c.key : c.mid)
    return splitSheet(sheet, ['fill', 'ground', 'ground'], 100, '#ff00ff').report
  }, ARGS)
  expect(report).toEqual({ empty: [1], solid: [2] })
})

for (const [height, width, top] of [[50, 200, 20], [90, 360, 36], [200, 800, 80]] as const) {
  test(`layers are scaled to a ${height} px view with hard edges`, async ({ page }) => {
    const result = await page.evaluate(async ({ lib, c, height }) => {
      const { splitSheet } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
      const sheet = window.px.image(400, 400, window.px.fourStrips(c))
      const { layers } = splitSheet(sheet, ['fill', 'ground', 'ground', 'ground'], height, '#ff00ff')
      const alphas = new Set<number>()
      for (const layer of layers as ImageData[]) for (let i = 3; i < layer.data.length; i += 4) alphas.add(layer.data[i]!)
      return {
        sizes: [...new Set(layers.map((layer: ImageData) => `${layer.width}x${layer.height}`))], alphas: [...alphas].sort((a, b) => a - b),
        top: window.px.top(layers[1], 100), colours: window.px.colours(layers[1]).sort(),
      }
    }, { ...ARGS, height })
    expect(result.sizes).toEqual([`${width}x${height}`])
    expect(result.alphas).toEqual([0, 255])
    expect(Math.abs(result.top - top)).toBeLessThanOrEqual(1)
    expect(result.colours).toEqual([text(C.clear), text(C.far)].sort())
  })
}

test('own images become layers at one shared scale: the tallest fills the view and a low strip stays low', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { readLayers } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const files = await Promise.all([
      window.px.file(window.px.image(320, 180, () => c.sky), 'sky.png'),
      window.px.file(window.px.image(320, 60, (_, y) => y < 20 ? c.clear : c.mid), 'ground.png'),
      window.px.file(window.px.image(320, 180, (_, y) => y < 120 ? c.key : c.near), 'on-screen.png'),
    ])
    const layers = await readLayers(files, 90, '#ff00ff')
    return layers.map(({ image, kind }: { image: ImageData; kind: string }) => ({
      size: [image.width, image.height], kind, top: window.px.top(image, 80), colours: window.px.colours(image).sort(),
    }))
  }, ARGS)
  expect(result).toEqual([
    { size: [160, 90], kind: 'fill', top: 0, colours: [text(C.sky)] },
    { size: [160, 30], kind: 'ground', top: 10, colours: [text(C.clear), text(C.mid)].sort() },
    { size: [160, 90], kind: 'ground', top: 60, colours: [text(C.clear), text(C.near)].sort() },
  ])
})

test('a file that is no image, or too small for its strips, is refused with a reason', async ({ page }) => {
  const codes = await page.evaluate(async ({ lib, c }) => {
    const { readSheet } = await import(/* @vite-ignore */ lib + 'parallax/process.ts')
    const kinds = ['fill', 'ground', 'ground', 'ground']
    const code = (file: File) => readSheet(file, kinds, 100, '#ff00ff').then(() => 'accepted', (error: { code?: string }) => error.code ?? 'unknown')
    return Promise.all([
      code(new File([new Uint8Array([1, 2, 3, 4])], 'broken.png', { type: 'image/png' })),
      window.px.file(window.px.image(8, 8, () => c.sky), 'tiny.png').then(code),
      window.px.file(window.px.image(64, 64, () => c.sky), 'fine.png').then(code),
    ])
  }, ARGS)
  expect(codes).toEqual(['decode', 'small', 'accepted'])
})

// ---- Scrolling ----

test('a layer slides by its share of the camera’s travel, wraps at its width and drifts on its own', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { layerShift } = await import(/* @vite-ignore */ lib + 'parallax/view.ts')
    let inRange = true
    for (let n = 0; n < 200; n++) {
      const shift = layerShift(37 + n, (n % 9) / 4, (n % 5) - 2, n * 91 - 9000, n * 0.37)
      if (!(shift >= 0 && shift < 37 + n)) inRange = false
    }
    return {
      start: layerShift(100, 0.5, 0, 0, 0), half: layerShift(100, 0.5, 0, 100, 0), wrapped: layerShift(100, 0.5, 0, 300, 0),
      backwards: layerShift(100, 1, 0, -30, 0), fixed: layerShift(100, 0, 0, 1e6, 0),
      driftRight: layerShift(100, 0, 10, 0, 2), driftLeft: layerShift(100, 0, -10, 0, 2), inRange,
    }
  }, ARGS)
  expect(result).toEqual({ start: 0, half: 50, wrapped: 50, backwards: 70, fixed: 0, driftRight: 80, driftLeft: 20, inRange: true })
})

test('the view shows each layer at its own speed and repeats it across the whole width without a gap', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { drawView } = await import(/* @vite-ignore */ lib + 'parallax/view.ts')
    // Each column of the 50 px layer carries its own number in the red channel.
    const layer = (speed: number, drift = 0) => ({ canvas: window.px.canvas(window.px.image(50, 20, x => [x * 5, 0, 0, 255])), speed, drift })
    const view = document.createElement('canvas')
    view.width = 120
    view.height = 20
    const ctx = view.getContext('2d', { willReadFrequently: true })!
    const column = (x: number) => ctx.getImageData(x, 10, 1, 1).data[0]! / 5
    const show = (speed: number, camera: number, seconds = 0, drift = 0) => { drawView(ctx, [layer(speed, drift)], [120, 20], camera, seconds) }
    const covered = (camera: number) => {
      show(1, camera)
      const { data } = ctx.getImageData(0, 0, 120, 20)
      for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return false
      return true
    }
    const seen: Record<string, number> = {}
    show(1, 7); seen.world = column(0)
    show(0, 500); seen.fixed = column(0)
    show(0.5, 20); seen.half = column(0)
    show(1, 0); seen.lastOfCopy = column(49); seen.firstOfNext = column(50); seen.thirdCopy = column(100)
    show(0, 0, 1, 10); seen.drifted = column(10); seen.driftedEdge = column(0)
    return { seen, covered: [0, 13, 49, 50, 77.3, -5, 1234.5].map(covered) }
  }, ARGS)
  expect(result.seen).toEqual({ world: 7, fixed: 0, half: 10, lastOfCopy: 49, firstOfNext: 0, thirdCopy: 0, drifted: 0, driftedEdge: 40 })
  expect(result.covered).toEqual([true, true, true, true, true, true, true])
})

test('layers stand on the bottom of the view and later layers cover earlier ones', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { drawView } = await import(/* @vite-ignore */ lib + 'parallax/view.ts')
    const sky = { canvas: window.px.canvas(window.px.image(40, 30, () => c.sky)), speed: 0, drift: 0 }
    const ground = { canvas: window.px.canvas(window.px.image(40, 10, () => c.mid)), speed: 1, drift: 0 }
    const view = document.createElement('canvas')
    view.width = 40
    view.height = 30
    const ctx = view.getContext('2d', { willReadFrequently: true })!
    const at = (y: number) => [...ctx.getImageData(5, y, 1, 1).data]
    drawView(ctx, [sky, ground], [40, 30], 0, 0)
    const ordered = { upper: at(5), aboveGround: at(19), ground: at(20), bottom: at(29) }
    drawView(ctx, [ground, sky], [40, 30], 0, 0)
    return { ordered, reversed: at(25) }
  }, ARGS)
  expect(result.ordered).toEqual({ upper: C.sky, aboveGround: C.sky, ground: C.mid, bottom: C.mid })
  expect(result.reversed).toEqual(C.sky)
})

test('the flat picture is as wide as the layers when they all repeat at one width, and one view wide otherwise', async ({ page }) => {
  const result = await page.evaluate(async ({ lib, c }) => {
    const { flatCanvas } = await import(/* @vite-ignore */ lib + 'parallax/view.ts')
    const layer = (width: number, colour: number[], height = 30) => ({ canvas: window.px.canvas(window.px.image(width, height, () => colour)), speed: 0.5, drift: 0 })
    const size = (canvas: HTMLCanvasElement) => [canvas.width, canvas.height]
    const same = flatCanvas([layer(80, c.sky), layer(80, c.mid, 10)], [40, 30])
    const pixel = same.getContext('2d')!.getImageData(70, 25, 1, 1).data
    return { same: size(same), mixed: size(flatCanvas([layer(80, c.sky), layer(100, c.mid, 10)], [40, 30])), ground: [...pixel] }
  }, ARGS)
  expect(result).toEqual({ same: [80, 30], mixed: [40, 30], ground: C.mid })
})

// ---- Prompt and scenes ----

test('the sheet takes the image shape that keeps every strip about four times as wide as it is tall', async ({ page }) => {
  const shapes = await page.evaluate(async ({ lib }) => {
    const { sheetAspect } = await import(/* @vite-ignore */ lib + 'parallax/prompt.ts')
    return [1, 2, 3, 4, 5, 6].map(count => sheetAspect(count).join(':'))
  }, ARGS)
  expect(shapes).toEqual(['21:9', '16:9', '4:3', '1:1', '4:5', '2:3'])
})

test('the prompt lists the strips from the farthest down, with the layout, the screen colour, the theme and both references', async ({ page }) => {
  const prompt = await page.evaluate(async ({ lib }) => {
    const { parallaxPrompt } = await import(/* @vite-ignore */ lib + 'parallax/prompt.ts')
    const { sceneLayers } = await import(/* @vite-ignore */ lib + 'parallax/scenes.ts')
    return parallaxPrompt(sceneLayers('forest', 'en'), { theme: '  autumn dusk ', background: '#ff00ff', backgroundName: 'magenta', guide: true }, true) as string
  }, ARGS)
  for (const part of [
    'exactly 4 horizontal strips of equal height', 'aspect ratio 1:1', 'Reference 1 is a layout guide', 'Reference 2 shows the art style',
    'Theme for the whole scene: autumn dusk.', 'Strip 1 — backdrop: a soft daytime sky', 'Strip 2 — standing layer: distant rolling forested hills',
    'rises above 60% of the strip’s height', 'rises above 30% of the strip’s height', 'uniform magenta (#ff00ff)', 'repeats sideways without a seam',
    'meets it with a hard pixel edge',
  ]) expect(prompt).toContain(part)
  const order = ['Strip 1', 'Strip 2', 'Strip 3', 'Strip 4', 'Background:', 'Never draw'].map(part => prompt.indexOf(part))
  expect([...order].sort((a, b) => a - b)).toEqual(order)
  expect(prompt).not.toContain('..')
  expect(prompt).not.toContain('Strip 5')
})

test('the prompt leaves out what does not apply: no guide, no reference, no screen colour for a lone backdrop', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { parallaxPrompt } = await import(/* @vite-ignore */ lib + 'parallax/prompt.ts')
    const { sceneLayers, withExtraLayer } = await import(/* @vite-ignore */ lib + 'parallax/scenes.ts')
    const settings = { theme: '', background: '#00ff00', backgroundName: 'green', guide: false }
    const layers = sceneLayers('coast', 'en')
    return {
      plain: parallaxPrompt(layers, settings, false) as string, styled: parallaxPrompt(layers, settings, true) as string,
      backdrop: parallaxPrompt(layers.slice(0, 1), settings, false) as string,
      clouds: parallaxPrompt(withExtraLayer(layers, 'clouds', 'en'), settings, false) as string,
      ended: parallaxPrompt([{ ...layers[1], prompt: 'a line of hills.  ' }], settings, false) as string,
    }
  }, ARGS)
  expect(result.plain).not.toContain('Reference')
  expect(result.plain).not.toContain('Theme')
  expect(result.plain).toContain('uniform green (#00ff00)')
  expect(result.styled).toContain('Reference 1 shows the art style')
  expect(result.backdrop).toContain('one horizontal strip that fills it')
  expect(result.backdrop).toContain('aspect ratio 21:9')
  expect(result.backdrop).not.toContain('Background:')
  expect(result.clouds).toContain('exactly 5 horizontal strips')
  expect(result.clouds).toContain('Strip 2 — floating layer: a scattering of small and medium puffy clouds')
  expect(result.clouds).toContain('nothing touches the strip’s top or bottom edge')
  expect(result.ended).toContain('standing layer: a line of hills. It stands')
})

test('a standing layer is given a ceiling and no sky of its own, and the guide’s shapes are heights, not outlines to fill', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { parallaxPrompt } = await import(/* @vite-ignore */ lib + 'parallax/prompt.ts')
    const { SCENES, sceneLayers } = await import(/* @vite-ignore */ lib + 'parallax/scenes.ts')
    const settings = { theme: '', background: '#ff00ff', backgroundName: 'magenta', guide: true }
    const layers = sceneLayers('forest', 'en')
    const { MIN_RISE } = await import(/* @vite-ignore */ lib + 'parallax/types.ts')
    const { withExtraLayer } = await import(/* @vite-ignore */ lib + 'parallax/scenes.ts')
    const strips = (prompt: string) => prompt.split('\n').filter(line => line.startsWith('Strip '))
    // What a band too low or too solid for it cannot hold: anything that stands tall, hangs from above or floats free.
    const unfit = { near: /\b(trees?|trunks?|towers?|hanging|floating)\b/, mid: /\b(hanging|floating)\b/, far: /\b(hanging|floating)\b/ }
    return {
      guided: parallaxPrompt(layers, settings, false) as string,
      unguided: parallaxPrompt(layers, { ...settings, guide: false }, false) as string,
      full: parallaxPrompt([{ ...layers[1], rise: 1 }], settings, false) as string,
      lowest: parallaxPrompt([{ ...layers[1], rise: MIN_RISE }], settings, false) as string,
      rounded: parallaxPrompt([{ ...layers[1], rise: 0.286 }], settings, false) as string,
      others: strips(parallaxPrompt(withExtraLayer(layers, 'clouds', 'en'), settings, false)).slice(0, 2),
      backdropOnly: parallaxPrompt(layers.slice(0, 1), settings, false) as string,
      minRise: MIN_RISE as number,
      unfit: SCENES.flatMap((scene: { id: string; prompts: Record<string, string> }) =>
        Object.entries(unfit).filter(([role, words]) => words.test(scene.prompts[role]!)).map(([role]) => `${scene.id}/${role}`)) as string[],
    }
  }, ARGS)
  // A model that drew its hills lower than the guide's shape filled the gap with sky, which then covered the real sky.
  expect(result.guided).toContain('the grey shapes mark heights only')
  expect(result.unguided).not.toContain('grey shape')
  // A backdrop's strip is grey all over in the guide, and that one is filled; a lone backdrop has no heights to speak of.
  expect(result.guided).toContain('A strip that is grey all over is a backdrop, which fills it.')
  expect(result.backdropOnly).toContain('Reference 1 is a layout guide')
  expect(result.backdropOnly).not.toContain('heights only')
  // Without a backdrop there is no strip that is grey all over to explain.
  expect(result.lowest).toContain('The grey shapes mark heights only')
  expect(result.lowest).not.toContain('is a backdrop')
  // Far layers are told to look pale, which is not leave to paint haze around them.
  expect(result.guided).toContain('in the layer’s own colours')
  expect(result.guided.match(/with no sky, haze or air drawn above or behind them/g)).toHaveLength(3)
  // Asked only for a height, a model draws past it and hides the layer behind; a ceiling names what must stay empty.
  for (const [reach, empty] of [[60, 40], [45, 55], [30, 70]]) {
    expect(result.guided).toContain(`Nothing in it rises above ${reach}% of the strip’s height: the upper ${empty}% of the strip is nothing but the flat magenta.`)
  }
  expect(result.unguided).toContain('Nothing in it rises above 30% of the strip’s height')
  // A layer as tall as its strip has no empty part to describe.
  expect(result.full).toContain('It may reach the strip’s top edge.')
  expect(result.full).not.toContain('Nothing in it rises')
  expect(result.lowest).toContain(`Nothing in it rises above ${result.minRise * 100}% of the strip’s height: the upper ${100 - result.minRise * 100}% of the strip`)
  expect(result.rounded).toContain('Nothing in it rises above 29% of the strip’s height: the upper 71% of the strip')
  // Backdrops and floating layers have no ceiling.
  expect(result.others).toHaveLength(2)
  for (const strip of result.others) expect(strip).not.toContain('Nothing in it rises')
  // A low band cannot hold a tree, and a layer that is solid down to the bottom edge cannot hold what hangs or floats:
  // asked for trunks, the model drew them cut off flat at the top.
  expect(result.unfit).toEqual([])
})

interface SceneLayer { id: string; kind: string; prompt: string; rise: number; speed: number; drift: number; slug: string }

test('sixteen scenes, each with a backdrop and three standing layers that get nearer, lower and faster', async ({ page }) => {
  const scenes = await page.evaluate(async ({ lib }) => {
    const { SCENES, sceneLayers, sceneScreen } = await import(/* @vite-ignore */ lib + 'parallax/scenes.ts')
    const { parseBackground } = await import(/* @vite-ignore */ lib + 'customActions/reference.ts')
    type Screen = { input: string; hex: string; name: string }
    return {
      screens: Object.fromEntries(SCENES.map((scene: { id: string; screen: Screen }) => [scene.id, scene.screen.name])) as Record<string, string>,
      // What the studio's colour field makes of the screen a scene brings is that same screen.
      typed: SCENES.every((scene: { screen: Screen }) => JSON.stringify(parseBackground(scene.screen.input)) === JSON.stringify({ hex: scene.screen.hex, name: scene.screen.name })),
      unknownScreen: sceneScreen('nowhere').name as string, cityScreen: sceneScreen('city') as Screen,
      list: SCENES.map((scene: { id: string; names: Record<string, string> }) => ({ id: scene.id, names: Object.values(scene.names), layers: sceneLayers(scene.id, 'en') })) as
        { id: string; names: string[]; layers: SceneLayer[] }[],
      unknown: sceneLayers('nowhere', 'en')[0].prompt as string, first: sceneLayers(SCENES[0].id, 'en')[0].prompt as string,
      labels: { zh: sceneLayers('forest', 'zh').map((layer: { label: string }) => layer.label) as string[], ja: sceneLayers('forest', 'ja')[1].label as string },
    }
  }, ARGS)
  expect(scenes.list).toHaveLength(16)
  expect(new Set(scenes.list.map(scene => scene.id)).size).toBe(16)
  for (const scene of scenes.list) {
    expect(scene.names.filter(Boolean), scene.id).toHaveLength(3)
    expect(scene.layers.map(layer => layer.kind), scene.id).toEqual(['fill', 'ground', 'ground', 'ground'])
    expect(scene.layers.map(layer => layer.slug), scene.id).toEqual(['backdrop', 'far', 'middle', 'near'])
    for (const [index, layer] of scene.layers.entries()) {
      const where = `${scene.id} ${layer.id}`
      expect(layer.prompt.length, where).toBeGreaterThan(10)
      expect(layer.prompt.length, where).toBeLessThanOrEqual(300)
      expect(layer.prompt, where).not.toMatch(/[.\s]$/)
      expect(layer.drift, where).toBe(0)
      expect(layer.speed, where).toBeLessThanOrEqual(1)
      if (index > 0) expect(layer.speed, where).toBeGreaterThan(scene.layers[index - 1]!.speed)
      if (index > 1) expect(layer.rise, where).toBeLessThan(scene.layers[index - 1]!.rise)
    }
  }
  expect(scenes.unknown).toBe(scenes.first)
  expect(scenes.labels).toEqual({ zh: ['背景', '远景', '中景', '近景'], ja: '遠景' })
  // Scenes drawn in purples and reds stand on a green screen, which magenta would blend into; the others on magenta.
  const green = Object.keys(scenes.screens).filter(id => scenes.screens[id] === 'green')
  expect(green).toEqual(['city', 'volcano', 'space'])
  expect(Object.values(scenes.screens).filter(name => name === 'magenta')).toHaveLength(13)
  expect(scenes.typed).toBe(true)
  expect(scenes.cityScreen).toEqual({ input: '#00FF00', hex: '#00ff00', name: 'green' })
  expect(scenes.unknownScreen).toBe('magenta')
})

test('clouds go in just in front of the backdrop and drift; a foreground goes in front of everything and outruns the world', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { sceneLayers, withExtraLayer } = await import(/* @vite-ignore */ lib + 'parallax/scenes.ts')
    const { inFront } = await import(/* @vite-ignore */ lib + 'parallax/types.ts')
    const clouded = withExtraLayer(sceneLayers('forest', 'en'), 'clouds', 'en')
    const twice = withExtraLayer(clouded, 'clouds', 'en')
    const fronted = withExtraLayer(clouded, 'front', 'en')
    return {
      order: clouded.map((layer: { id: string }) => layer.id), clouds: { kind: clouded[1].kind, drift: clouded[1].drift, speed: clouded[1].speed },
      twice: twice.map((layer: { id: string }) => layer.id), last: { id: fronted.at(-1).id, kind: fronted.at(-1).kind, ahead: inFront(fronted.at(-1).speed) },
      behind: fronted.slice(0, -1).some((layer: { speed: number }) => inFront(layer.speed)), atWorldSpeed: inFront(1),
    }
  }, ARGS)
  expect(result.order).toEqual(['back', 'clouds', 'far', 'mid', 'near'])
  expect(result.clouds).toEqual({ kind: 'float', drift: -4, speed: 0.1 })
  // A second cloud layer also goes straight in front of the backdrop, behind the first.
  expect(result.twice).toEqual(['back', 'clouds-2', 'clouds', 'far', 'mid', 'near'])
  expect(result.last).toEqual({ id: 'front', kind: 'ground', ahead: true })
  expect(result.behind).toBe(false)
  expect(result.atWorldSpeed).toBe(false)
})

test('a layer of one’s own starts empty, standing, and a little faster than the layer behind it', async ({ page }) => {
  const result = await page.evaluate(async ({ lib }) => {
    const { sceneLayers, withCustomLayer, withExtraLayer } = await import(/* @vite-ignore */ lib + 'parallax/scenes.ts')
    const layers = sceneLayers('desert', 'en')
    const added = withCustomLayer(layers, 'Layer 5')
    const afterFront = withCustomLayer(withExtraLayer(layers, 'front', 'en'), 'Layer 6')
    const again = withCustomLayer(added, 'Layer 6')
    return { layer: added.at(-1), count: added.length, afterFront: afterFront.at(-1).speed, ids: again.slice(-2).map((layer: { id: string }) => layer.id), first: withCustomLayer([], 'Layer 1')[0].speed }
  }, ARGS)
  expect(result.layer).toEqual({ id: 'custom', label: 'Layer 5', slug: '', kind: 'ground', prompt: '', rise: 0.4, speed: 0.88, drift: 0 })
  expect(result.count).toBe(5)
  expect(result.afterFront).toBe(1)
  expect(result.ids).toEqual(['custom', 'custom-2'])
  expect(result.first).toBe(0.5)
})
