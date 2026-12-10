// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import type { SupporterError, SupporterInfo } from "."
import { apiFetch } from "../utils/api"

const CACHE_KEY = "SUPPORTER_STATUS"
const WEEK = 7 * 24 * 60 * 60 * 1000
const FRESH = 15 * 60 * 1000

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
  function isFresh(machineId: string) {
    try {
      const cache = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null")
      const age = Date.now() - cache?.checkedAt

      return cache?.machineId === machineId && age >= 0 && age < FRESH
    } catch {
      return false
    }
  }

  async function fetchStatus(machineId: string) {
    const response = await apiFetch("/check", { headers: { "X-Machine-ID": machineId }, cache: "no-store" })
    if (!response.ok) throw { type: "BadStatus", details: { status: response.status } } satisfies SupporterError

    const body = await response.json()
    const accessUntil = typeof body.access_until === "number" || body.access_until === null ? body.access_until : undefined
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      machineId,
      checkedAt: Date.now(),
      expiresAt: Math.min(Date.now() + WEEK, accessUntil ?? Infinity),
      isSupporter: body.is_supporter === true,
      accessUntil,
    }))
  }

  function savedStatus(machineId: string): SupporterInfo {
    try {
      const cache = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null")
      if (cache?.machineId === machineId && cache.expiresAt > Date.now())
        return { is_supporter: cache.isSupporter === true, valid_until: new Date(cache.expiresAt).toISOString(), access_until: cache.accessUntil }
    } catch { }
    return { is_supporter: false, valid_until: null }
  }

  async function getSupporterInfo(force = false): Promise<SupporterInfo> {
    const machineId = await getMachineId()
    if (force || !isFresh(machineId)) await fetchStatus(machineId).catch(() => { })
    return savedStatus(machineId)
  }

  return {
    getSupporterInfo: () => getSupporterInfo(),

    async checkSupporter(): Promise<SupporterInfo> {
      const machineId = await getMachineId()
      try {
        await fetchStatus(machineId)
      } catch (error) {
        throw (error as SupporterError)?.type ? error : ({ type: "Network", details: { kind: "Connect" } } satisfies SupporterError)
      }
      return savedStatus(machineId)
    },

    async redeemSupporterCode(code: string): Promise<SupporterInfo> {
      let response: Response
      try {
        response = await apiFetch("/redeem", {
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
      return getSupporterInfo(true)
    },
    onSupporterChanged: async (_callback: (info: SupporterInfo) => void) => () => { },
  }
}
