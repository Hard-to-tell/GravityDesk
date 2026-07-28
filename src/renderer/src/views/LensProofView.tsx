import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { LensCaptureContext } from '../../../shared/contracts'
import { lensProofFragmentShader, lensProofVertexShader } from '../lens-proof-shaders'

function applyContext(
  material: THREE.ShaderMaterial | null,
  context: LensCaptureContext
): void {
  if (!material) return
  material.uniforms.uWindowBounds.value.set(
    context.windowBounds.x,
    context.windowBounds.y,
    context.windowBounds.width,
    context.windowBounds.height
  )
  material.uniforms.uDisplayBounds.value.set(
    context.displayBounds.x,
    context.displayBounds.y,
    context.displayBounds.width,
    context.displayBounds.height
  )
  material.uniforms.uCaptureRotation.value = context.rotation
}

export function LensProofView() {
  const hostRef = useRef<HTMLDivElement>(null)
  const materialRef = useRef<THREE.ShaderMaterial | null>(null)
  const contextRef = useRef<LensCaptureContext | undefined>(undefined)

  useEffect(() => {
    let disposed = false
    let stream: MediaStream | undefined
    let video: HTMLVideoElement | undefined
    let texture: THREE.VideoTexture | undefined

    async function start(): Promise<void> {
      const context = await window.gravityDesk.capture.getContext()
      if (disposed) return
      contextRef.current = context
      applyContext(materialRef.current, context)
      if (!context.captureActive) throw new Error('Lens proof capture is inactive.')
      const allowed = await window.gravityDesk.capture.setLensCaptureDisplay(context.displayId)
      if (!allowed || disposed) throw new Error('Lens proof display request was rejected.')

      stream = await navigator.mediaDevices.getDisplayMedia({
        audio: false,
        video: {
          frameRate: { ideal: 30, max: 30 },
          width: {
            ideal: Math.round(context.displayBounds.width),
            max: Math.round(context.displayBounds.width)
          },
          height: {
            ideal: Math.round(context.displayBounds.height),
            max: Math.round(context.displayBounds.height)
          }
        }
      })
      if (disposed) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      video = document.createElement('video')
      video.className = 'lens-proof-video'
      video.autoplay = true
      video.muted = true
      video.playsInline = true
      video.srcObject = stream
      hostRef.current?.append(video)
      await video.play()
      if (disposed || !materialRef.current) return

      texture = new THREE.VideoTexture(video)
      texture.flipY = false
      texture.colorSpace = THREE.SRGBColorSpace
      texture.minFilter = THREE.LinearFilter
      texture.magFilter = THREE.LinearFilter
      texture.generateMipmaps = false
      materialRef.current.uniforms.uDesktop.value = texture
    }

    const unsubscribe = window.gravityDesk.events.onLensCaptureContext((context) => {
      contextRef.current = context
      applyContext(materialRef.current, context)
    })
    void start().catch((error) => {
      document.body.dataset.lensProofError = String(error)
      console.error(error)
    })

    return () => {
      disposed = true
      unsubscribe()
      stream?.getTracks().forEach((track) => track.stop())
      if (video) {
        video.srcObject = null
        video.remove()
      }
      texture?.dispose()
    }
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: false,
      premultipliedAlpha: false
    })
    renderer.setPixelRatio(1)
    renderer.setSize(host.clientWidth, host.clientHeight)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    host.append(renderer.domElement)

    const fallback = new THREE.DataTexture(
      new Uint8Array([255, 0, 255, 255]),
      1,
      1,
      THREE.RGBAFormat
    )
    fallback.needsUpdate = true

    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: lensProofVertexShader,
      fragmentShader: lensProofFragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uDesktop: { value: fallback },
        uResolution: { value: new THREE.Vector2(host.clientWidth, host.clientHeight) },
        uWindowBounds: { value: new THREE.Vector4(0, 0, host.clientWidth, host.clientHeight) },
        uDisplayBounds: { value: new THREE.Vector4(0, 0, 1, 1) },
        uCaptureRotation: { value: 0 }
      }
    })
    materialRef.current = material
    if (contextRef.current) applyContext(material, contextRef.current)

    const geometry = new THREE.PlaneGeometry(2, 2)
    const scene = new THREE.Scene()
    scene.add(new THREE.Mesh(geometry, material))
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    let animationFrame = 0
    const render = () => {
      renderer.render(scene, camera)
      animationFrame = requestAnimationFrame(render)
    }
    render()

    const resizeObserver = new ResizeObserver(() => {
      const width = host.clientWidth
      const height = host.clientHeight
      renderer.setSize(width, height)
      material.uniforms.uResolution.value.set(width, height)
    })
    resizeObserver.observe(host)

    return () => {
      cancelAnimationFrame(animationFrame)
      resizeObserver.disconnect()
      geometry.dispose()
      material.dispose()
      fallback.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      materialRef.current = null
    }
  }, [])

  return <main ref={hostRef} className="lens-proof-page" />
}
