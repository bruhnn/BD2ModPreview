import type { SupporterError, SupporterInfo } from "."

const API_URL = "https://shy-waterfall-2797.bruhnn.workers.dev"
const CACHE_KEY = "SUPPORTER_STATUS"
const WEEK = 7 * 24 * 60 * 60 * 1000

function redeemError(code: unknown): SupporterError {
  switch (code) {
    case "invalidCode": case "invalidCodeFormat": case "activationCodeNotFound": case "orderNotFound":
      return { type: "InvalidCode", details: {} }
    case "activationUnavailable": return { type: "ActivationUnavailable", details: {} }
    case "orderNotEligible": return { type: "OrderNotEligible", details: {} }
    default: return { type: "ActivationFailed", details: { code: typeof code === "string" ? code : "unknown" } }
  }
}

export function createWebSupporter(getMachineId: () => Promise<string>) {
  async function getSupporterInfo(): Promise<SupporterInfo> {
    const machineId = await getMachineId()
    try {
      const response = await fetch(`${API_URL}/check`, { headers: { "X-Machine-ID": machineId }, cache: "no-store" })
      if (response.ok) {
        const { is_supporter } = await response.json()
        localStorage.setItem(CACHE_KEY, JSON.stringify({ machineId, expiresAt: Date.now() + WEEK, isSupporter: is_supporter === true }))
      }
    } catch { }

    try {
      const cache = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null")
      if (cache?.machineId === machineId && cache.expiresAt > Date.now())
        return { is_supporter: cache.isSupporter === true, valid_until: new Date(cache.expiresAt).toISOString() }
    } catch { }
    return { is_supporter: false, valid_until: null }
  }

  return {
    getSupporterInfo,

    async redeemSupporterCode(code: string): Promise<SupporterInfo> {
      let response: Response
      try {
        response = await fetch(`${API_URL}/redeem`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: code.trim(), machineId: await getMachineId() }),
        })
      } catch {
        throw { type: "Network", details: { kind: "Connect" } } satisfies SupporterError
      }
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw body?.error
          ? redeemError(body.error)
          : ({ type: "BadStatus", details: { status: response.status } } satisfies SupporterError)
      }
      return getSupporterInfo()
    },
    onSupporterChanged: async (_callback: (info: SupporterInfo) => void) => () => { },
  }
}
