import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import * as THREE from 'three'
import type {
  AppSettings,
  FilePreview,
  LensCaptureContext,
  TrashResult
} from '../../../shared/contracts'
import {
  ghosttyBlackHoleFragmentShader,
  ghosttyBlackHoleVertexShader
} from '../ghostty-blackhole-shader'

interface FallingItem extends FilePreview {
  id: string
  startX: number
  startY: number
  middleX: number
  middleY: number
  failed: boolean
}

function captureRotationForVideo(
  context: LensCaptureContext,
  video: HTMLVideoElement
): number {
  if (!video.videoWidth || !video.videoHeight) return 0
  const displayAspect = context.displayBounds.width / context.displayBounds.height
  const videoAspect = video.videoWidth / video.videoHeight
  const directDifference = Math.abs(displayAspect - videoAspect)
  const rotatedDifference = Math.abs(1 / displayAspect - videoAspect)
  return rotatedDifference + 0.02 < directDifference ? context.rotation : 0
}

function applyCaptureContext(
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
}

function sameCaptureSource(
  current: LensCaptureContext | undefined,
  next: LensCaptureContext
): boolean {
  return Boolean(
    current &&
      current.displayId === next.displayId &&
      current.captureActive === next.captureActive &&
      current.frameRate === next.frameRate &&
      current.scaleFactor === next.scaleFactor &&
      current.rotation === next.rotation &&
      current.displayBounds.x === next.displayBounds.x &&
      current.displayBounds.y === next.displayBounds.y &&
      current.displayBounds.width === next.displayBounds.width &&
      current.displayBounds.height === next.displayBounds.height
  )
}

function playAbsorbSound(): void {
  const AudioContextClass = window.AudioContext
  const context = new AudioContextClass()
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.setValueAtTime(170, context.currentTime)
  oscillator.frequency.exponentialRampToValueAtTime(38, context.currentTime + 0.58)
  gain.gain.setValueAtTime(0.0001, context.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.09, context.currentTime + 0.08)
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.66)
  oscillator.connect(gain).connect(context.destination)
  oscillator.start()
  oscillator.stop(context.currentTime + 0.7)
  oscillator.addEventListener('ended', () => void context.close())
}

export function BlackHoleWidget() {
  const hostRef = useRef<HTMLDivElement>(null)
  const materialRef = useRef<THREE.ShaderMaterial | null>(null)
  const fallbackTextureRef = useRef<THREE.DataTexture | null>(null)
  const captureContextRef = useRef<LensCaptureContext | undefined>(undefined)
  const [settings, setSettings] = useState<AppSettings>()
  const [captureContext, setCaptureContext] = useState<LensCaptureContext>()
  const [fileDragActive, setFileDragActive] = useState(false)
  const [fallingItems, setFallingItems] = useState<FallingItem[]>([])
  const [message, setMessage] = useState('拖入文件，坠入回收站')

  useEffect(() => {
    void Promise.all([window.gravityDesk.settings.get(), window.gravityDesk.capture.getContext()]).then(
      ([nextSettings, nextContext]) => {
        setSettings(nextSettings)
        setCaptureContext(nextContext)
      }
    )
    const removeSettings = window.gravityDesk.events.onSettingsChanged(setSettings)
    const removeCaptureContext = window.gravityDesk.events.onLensCaptureContext((next) => {
      captureContextRef.current = next
      applyCaptureContext(materialRef.current, next)
      setCaptureContext((current) => (sameCaptureSource(current, next) ? current : next))
    })
    return () => {
      removeSettings()
      removeCaptureContext()
    }
  }, [])

  useEffect(() => {
    captureContextRef.current = captureContext
    if (!captureContext) return
    applyCaptureContext(materialRef.current, captureContext)
  }, [captureContext])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: false,
      premultipliedAlpha: false
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25))
    renderer.setSize(host.clientWidth, host.clientHeight)
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    host.prepend(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const emptyDesktop = new THREE.DataTexture(
      new Uint8Array([0, 0, 0, 255]),
      1,
      1,
      THREE.RGBAFormat
    )
    emptyDesktop.needsUpdate = true
    fallbackTextureRef.current = emptyDesktop
    const initialDrawingBufferSize = renderer.getDrawingBufferSize(new THREE.Vector2())
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: ghosttyBlackHoleVertexShader,
      fragmentShader: ghosttyBlackHoleFragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        iChannel0: { value: emptyDesktop },
        iResolution: {
          value: new THREE.Vector3(
            initialDrawingBufferSize.x,
            initialDrawingBufferSize.y,
            1
          )
        },
        iTime: { value: 0 },
        iDate: { value: new THREE.Vector4(0, 0, 0, 0) },
        iTimeCursorChange: { value: 0 },
        iCurrentCursorColor: { value: new THREE.Vector4(0, 0, 0, 1) },
        iPreviousCursorColor: { value: new THREE.Vector4(0, 0, 0, 1) },
        uGravityCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uGravityShadowRadius: { value: 0.13 },
        uGravityIntensity: { value: 1 },
        uGravityTransparentOverlay: { value: 1 },
        uCaptureReady: { value: 0 },
        uCaptureRotation: { value: 0 },
        uWindowBounds: { value: new THREE.Vector4(0, 0, host.clientWidth, host.clientHeight) },
        uDisplayBounds: { value: new THREE.Vector4(0, 0, 1, 1) }
      }
    })
    materialRef.current = material
    if (captureContextRef.current) {
      applyCaptureContext(material, captureContextRef.current)
    }
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material))

    const clock = new THREE.Clock()
    let frame = 0
    let animationFrame = 0
    const render = () => {
      animationFrame = requestAnimationFrame(render)
      const targetFrameRate = captureContextRef.current?.frameRate ?? 30
      frame += 1
      if (targetFrameRate <= 15 && frame % 4 !== 0) return
      if (targetFrameRate <= 30 && frame % 2 !== 0) return
      material.uniforms.iTime.value = clock.getElapsedTime()
      const now = new Date()
      material.uniforms.iDate.value.set(
        now.getFullYear(),
        now.getMonth() + 1,
        now.getDate(),
        now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()
      )
      renderer.render(scene, camera)
    }
    render()

    const resizeObserver = new ResizeObserver(() => {
      renderer.setSize(host.clientWidth, host.clientHeight)
      const drawingBufferSize = renderer.getDrawingBufferSize(new THREE.Vector2())
      material.uniforms.iResolution.value.set(
        drawingBufferSize.x,
        drawingBufferSize.y,
        1
      )
    })
    resizeObserver.observe(host)
    return () => {
      cancelAnimationFrame(animationFrame)
      resizeObserver.disconnect()
      material.dispose()
      emptyDesktop.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      materialRef.current = null
      fallbackTextureRef.current = null
    }
  }, [])

  useEffect(() => {
    const material = materialRef.current
    if (!material) return
    const activeMaterial: THREE.ShaderMaterial = material
    let cancelled = false
    let stream: MediaStream | undefined
    let video: HTMLVideoElement | undefined
    let texture: THREE.VideoTexture | undefined
    activeMaterial.uniforms.uCaptureReady.value = 0
    activeMaterial.uniforms.uCaptureRotation.value = 0

    async function startCapture(): Promise<void> {
      if (!captureContext?.captureActive || captureContext.frameRate <= 0) return
      const allowed = await window.gravityDesk.capture.setLensCaptureDisplay(
        captureContext.displayId
      )
      if (!allowed || cancelled) return

      stream = await navigator.mediaDevices.getDisplayMedia({
        audio: false,
        video: {
          frameRate: {
            ideal: captureContext.frameRate,
            max: captureContext.frameRate
          },
          width: {
            ideal: Math.round(captureContext.displayBounds.width),
            max: Math.round(captureContext.displayBounds.width)
          },
          height: {
            ideal: Math.round(captureContext.displayBounds.height),
            max: Math.round(captureContext.displayBounds.height)
          }
        }
      })
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      video = document.createElement('video')
      video.autoplay = true
      video.muted = true
      video.playsInline = true
      video.srcObject = stream
      await video.play()
      if (cancelled) return

      texture = new THREE.VideoTexture(video)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.minFilter = THREE.LinearFilter
      texture.magFilter = THREE.LinearFilter
      texture.generateMipmaps = false
      texture.flipY = false
      activeMaterial.uniforms.iChannel0.value = texture
      activeMaterial.uniforms.uCaptureRotation.value = captureRotationForVideo(
        captureContext,
        video
      )
      activeMaterial.uniforms.uCaptureReady.value = 1
    }

    void startCapture().catch((error) => {
      if (!cancelled) {
        activeMaterial.uniforms.uCaptureReady.value = 0
        console.warn('GravityDesk lens capture is unavailable:', error)
      }
    })

    return () => {
      cancelled = true
      activeMaterial.uniforms.uCaptureReady.value = 0
      if (fallbackTextureRef.current) {
        activeMaterial.uniforms.iChannel0.value = fallbackTextureRef.current
      }
      stream?.getTracks().forEach((track) => track.stop())
      if (video) video.srcObject = null
      texture?.dispose()
    }
  }, [
    captureContext?.captureActive,
    captureContext?.displayBounds.height,
    captureContext?.displayBounds.width,
    captureContext?.displayId,
    captureContext?.frameRate,
    captureContext?.rotation,
    captureContext?.scaleFactor
  ])

  const consumeFiles = useCallback(
    async (files: FileList, clientX: number, clientY: number) => {
      const paths = window.gravityDesk.files.getDroppedPaths(Array.from(files))
      if (!paths.length) {
        setMessage('没有识别到本地文件')
        return
      }
      const previews = await window.gravityDesk.files.preview(paths)
      if (!previews.length) {
        setMessage('这些项目无法读取')
        return
      }
      const host = hostRef.current
      const centerX = (host?.clientWidth ?? 280) / 2
      const centerY = (host?.clientHeight ?? 280) / 2
      const items: FallingItem[] = previews.map((preview, index) => {
        const phase = index * 1.7
        return {
          ...preview,
          id: `${Date.now()}-${index}`,
          startX: clientX - centerX + Math.cos(phase) * index * 7,
          startY: clientY - centerY + Math.sin(phase) * index * 7,
          middleX: Math.cos(phase + 1.2) * (58 + index * 4),
          middleY: Math.sin(phase + 1.2) * (58 + index * 4),
          failed: false
        }
      })
      setFallingItems(items)
      setMessage(`正在吞噬 ${items.length} 个项目…`)

      await new Promise((resolve) => setTimeout(resolve, 480))
      const results = await window.gravityDesk.trash.commit(previews.map((item) => item.path))
      const failures = new Map(
        results.filter((result) => !result.ok).map((result) => [result.path.toLocaleLowerCase(), result])
      )
      setFallingItems((current) =>
        current.map((item) => ({
          ...item,
          failed: failures.has(item.path.toLocaleLowerCase())
        }))
      )
      const failedResults = results.filter((result): result is TrashResult & { error: string } => !result.ok)
      if (failedResults.length) {
        setMessage(
          failedResults.length === results.length
            ? failedResults[0].error
            : `${results.length - failedResults.length} 个已回收，${failedResults.length} 个失败`
        )
      } else {
        setMessage(`${results.length} 个项目已进入回收站`)
        if (settings?.soundEnabled) playAbsorbSound()
      }
      window.setTimeout(() => setFallingItems([]), failedResults.length ? 1500 : 650)
    },
    [settings?.soundEnabled]
  )

  return (
    <div
      ref={hostRef}
      className={`black-hole-widget ${fileDragActive ? 'is-dragging' : ''}`}
    >
      <div className="black-hole-native-drag-surface" aria-hidden="true" />
      <div
        className="black-hole-drop-zone"
        aria-label="拖入文件到回收站"
        onDragEnter={(event) => {
          event.preventDefault()
          setFileDragActive(true)
        }}
        onDragOver={(event) => {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setFileDragActive(false)
          }
        }}
        onDrop={(event) => {
          event.preventDefault()
          setFileDragActive(false)
          void consumeFiles(event.dataTransfer.files, event.clientX, event.clientY)
        }}
      />
      <div className="black-hole-target-ring" />

      {fallingItems.map((item) => {
        const style = {
          '--start-x': `${item.startX}px`,
          '--start-y': `${item.startY}px`,
          '--middle-x': `${item.middleX}px`,
          '--middle-y': `${item.middleY}px`
        } as CSSProperties
        return (
          <div
            className={`falling-file ${item.failed ? 'is-rejected' : ''}`}
            key={item.id}
            style={style}
          >
            {item.icon ? <img src={item.icon} alt="" /> : <span>◆</span>}
          </div>
        )
      })}

      <div className="black-hole-caption">
        <span className="caption-title">
          {fileDragActive ? '释放，送入回收站' : message}
        </span>
      </div>

      <button
        className="widget-icon-button black-hole-settings"
        type="button"
        aria-label="打开设置"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => void window.gravityDesk.widget.showSettings()}
      >
        ⚙
      </button>
    </div>
  )
}
