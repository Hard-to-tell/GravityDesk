import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import {
  ghosttyBlackHoleFragmentShader,
  ghosttyBlackHoleVertexShader
} from '../ghostty-blackhole-shader'
import { createLensTestCanvas, createLensTestTexture } from '../visual-test-texture'

export function ShaderBaselineView() {
  const hostRef = useRef<HTMLDivElement>(null)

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

    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const texture = createLensTestTexture(createLensTestCanvas())
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: ghosttyBlackHoleVertexShader,
      fragmentShader: ghosttyBlackHoleFragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        iChannel0: { value: texture },
        iResolution: {
          value: new THREE.Vector3(host.clientWidth, host.clientHeight, 1)
        },
        iTime: { value: 0 },
        iDate: { value: new THREE.Vector4(2026, 7, 28, 0) },
        iTimeCursorChange: { value: 0 },
        iCurrentCursorColor: { value: new THREE.Vector4(0xf5 / 255, 0xb0 / 255, 0, 1) },
        iPreviousCursorColor: { value: new THREE.Vector4(0xf5 / 255, 0xb0 / 255, 0, 1) },
        uGravityCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uGravityShadowRadius: { value: 0.105 },
        uGravityIntensity: { value: 1 },
        uGravityTransparentOverlay: { value: 1 },
        uCaptureReady: { value: 1 },
        uCaptureRotation: { value: 0 },
        uWindowBounds: {
          value: new THREE.Vector4(0, 0, host.clientWidth, host.clientHeight)
        },
        uDisplayBounds: {
          value: new THREE.Vector4(0, 0, host.clientWidth, host.clientHeight)
        }
      }
    })
    const geometry = new THREE.PlaneGeometry(2, 2)
    const backgroundMaterial = new THREE.MeshBasicMaterial({
      map: texture,
      depthTest: false,
      depthWrite: false
    })
    const backgroundMesh = new THREE.Mesh(geometry, backgroundMaterial)
    backgroundMesh.renderOrder = 0
    const blackHoleMesh = new THREE.Mesh(geometry, material)
    blackHoleMesh.renderOrder = 1
    scene.add(backgroundMesh, blackHoleMesh)

    const startedAt = performance.now()
    let animationFrame = 0
    const render = () => {
      material.uniforms.iTime.value = (performance.now() - startedAt) / 1000
      renderer.render(scene, camera)
      animationFrame = requestAnimationFrame(render)
    }
    render()

    const resizeObserver = new ResizeObserver(() => {
      const width = host.clientWidth
      const height = host.clientHeight
      renderer.setSize(width, height)
      material.uniforms.iResolution.value.set(width, height, 1)
      material.uniforms.uWindowBounds.value.set(0, 0, width, height)
      material.uniforms.uDisplayBounds.value.set(0, 0, width, height)
    })
    resizeObserver.observe(host)

    return () => {
      cancelAnimationFrame(animationFrame)
      resizeObserver.disconnect()
      geometry.dispose()
      backgroundMaterial.dispose()
      material.dispose()
      texture.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return (
    <main className="shader-baseline-page">
      <div className="shader-baseline-heading">
        <span>Gate 1</span>
        Pinned ghostty-blackhole · 48-step upstream physics · static grid
      </div>
      <div ref={hostRef} className="shader-baseline-canvas" />
    </main>
  )
}
