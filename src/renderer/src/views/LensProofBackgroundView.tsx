import { useEffect, useRef } from 'react'
import { createLensDarkGrayTestCanvas } from '../visual-test-texture'

export function LensProofBackgroundView() {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const canvas = createLensDarkGrayTestCanvas(host.clientWidth, host.clientHeight)
    canvas.className = 'lens-proof-background-canvas'
    host.append(canvas)
    return () => canvas.remove()
  }, [])

  return <main ref={hostRef} className="lens-proof-background-page" />
}
