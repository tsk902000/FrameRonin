import cv from '@techstark/opencv-js'

// Keep the Emscripten thenable inside a named export. Returning the raw module
// from a dynamic-import promise would recursively resolve it against itself.
export function openCvRuntime() {
  return cv
}
