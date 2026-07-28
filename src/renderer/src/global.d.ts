import type { GravityDeskApi } from '../../shared/contracts'

declare global {
  interface Window {
    gravityDesk: GravityDeskApi
  }
}

export {}
