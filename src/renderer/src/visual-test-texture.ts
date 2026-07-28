import * as THREE from 'three'

export function createLensTestCanvas(width = 960, height = 640): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable.')

  context.fillStyle = '#07111e'
  context.fillRect(0, 0, width, height)

  const minor = 32
  for (let x = 0; x <= width; x += minor) {
    context.strokeStyle = x % (minor * 4) === 0 ? '#5fd7ff' : '#1e5672'
    context.lineWidth = x % (minor * 4) === 0 ? 2 : 1
    context.beginPath()
    context.moveTo(x + 0.5, 0)
    context.lineTo(x + 0.5, height)
    context.stroke()
  }
  for (let y = 0; y <= height; y += minor) {
    context.strokeStyle = y % (minor * 4) === 0 ? '#ffcf66' : '#735b2d'
    context.lineWidth = y % (minor * 4) === 0 ? 2 : 1
    context.beginPath()
    context.moveTo(0, y + 0.5)
    context.lineTo(width, y + 0.5)
    context.stroke()
  }

  context.fillStyle = '#f4f7fb'
  context.font = '700 24px "Segoe UI", sans-serif'
  context.textAlign = 'center'
  context.fillText('GRAVITY LENS — STRAIGHT LINES MUST BEND', width / 2, 42)

  context.font = '600 18px Consolas, monospace'
  for (let x = 128; x < width; x += 128) {
    for (let y = 128; y < height; y += 128) {
      context.fillStyle = (x + y) % 256 === 0 ? '#ffffff' : '#ff6d8a'
      context.fillText(`${x},${y}`, x, y - 8)
      context.fillRect(x - 4, y - 4, 8, 8)
    }
  }

  return canvas
}

export function createLensTestTexture(canvas = createLensTestCanvas()): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas)
  texture.flipY = false
  texture.colorSpace = THREE.SRGBColorSpace
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.wrapS = THREE.MirroredRepeatWrapping
  texture.wrapT = THREE.MirroredRepeatWrapping
  texture.needsUpdate = true
  return texture
}

export function createLensContrastTestCanvas(
  width = 960,
  height = 640
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable.')

  const middle = Math.round(width / 2)
  context.fillStyle = '#f7f7f4'
  context.fillRect(0, 0, middle, height)
  context.fillStyle = '#050608'
  context.fillRect(middle, 0, width - middle, height)

  for (let y = 24; y < height; y += 24) {
    context.lineWidth = y % 96 === 0 ? 2 : 1
    context.strokeStyle = y % 96 === 0 ? '#cf3f63' : '#b7bdc5'
    context.beginPath()
    context.moveTo(0, y + 0.5)
    context.lineTo(middle, y + 0.5)
    context.stroke()
    context.strokeStyle = y % 96 === 0 ? '#61d8ff' : '#303946'
    context.beginPath()
    context.moveTo(middle, y + 0.5)
    context.lineTo(width, y + 0.5)
    context.stroke()
  }

  context.textAlign = 'center'
  context.font = '800 34px "Segoe UI", sans-serif'
  context.fillStyle = '#111820'
  context.fillText('WHITE', middle - 150, height / 2 - 58)
  context.fillStyle = '#f5f7fa'
  context.fillText('BLACK', middle + 150, height / 2 - 58)

  context.lineWidth = 3
  context.strokeStyle = '#ff315f'
  context.beginPath()
  context.moveTo(middle - 0.5, 0)
  context.lineTo(middle - 0.5, height)
  context.stroke()

  return canvas
}

export function createLensDarkGrayTestCanvas(
  width = 960,
  height = 640
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable.')

  const gradient = context.createLinearGradient(0, 0, width, 0)
  gradient.addColorStop(0, '#171b21')
  gradient.addColorStop(0.5, '#343a43')
  gradient.addColorStop(1, '#171b21')
  context.fillStyle = gradient
  context.fillRect(0, 0, width, height)
  return canvas
}
