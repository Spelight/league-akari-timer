import type { OpggHttpApiAxiosHelper } from '@shared/http-api-axios-helper/opgg'
import type { Qq101HttpApiAxiosHelper } from '@shared/http-api-axios-helper/qq101'
import type { OpggChampionBuildResponse } from '@shared/types/opgg'
import { describe, expect, it, vi } from 'vitest'

import {
  toOpggChampionDetailsViewModel,
  toOpggMayhemAugmentsViewModel
} from '../../../renderer/src-opgg-window/opgg/champion-data-view-model'
import type { AkariLogger } from '../logger-factory'
import aramBuild from './fixtures/opgg-aram-ahri.json'
import { ChampionDataMainSourceLoader } from './source-loader'

function setup() {
  const api = {
    getAramMayhemTiers: vi.fn().mockResolvedValue({
      data: { data: [{ champion_id: 103, id: 1, tier: 2, rank: 20 }] }
    }),
    getAramMayhemChampionAugments: vi.fn().mockResolvedValue({
      data: { data: [{ id: 1001, tier: 2, performance: 80, popular: 60 }] }
    }),
    getChampion: vi.fn().mockResolvedValue({ data: structuredClone(aramBuild) })
  }
  const logger = { warn: vi.fn() }
  const loader = new ChampionDataMainSourceLoader(
    logger as unknown as AkariLogger,
    api as unknown as OpggHttpApiAxiosHelper,
    {} as Qq101HttpApiAxiosHelper
  )
  return { api, logger, loader }
}

describe('Mayhem details and ARAM build references', () => {
  it('displays real build data with its source and keeps the Mayhem ranking and augments', async () => {
    const { api, loader } = setup()
    const signal = new AbortController().signal
    const details = await loader.loadDetails(
      'opgg',
      { mode: 'aram_mayhem', patch: 'stale-ranked-patch', position: 'middle', region: 'kr' },
      103,
      { signal }
    )
    expect(api.getChampion).toHaveBeenCalledWith('global', 'aram', 103, 'none', {
      tier: 'all',
      signal
    })
    expect(details).toMatchObject({
      metadata: { mode: 'aram_mayhem', patch: null },
      buildReference: { source: 'opgg', mode: 'aram', patch: '16.23' },
      summary: { performance: { strengthTier: 2, rank: 20, games: null, winRate: null } }
    })
    const view = toOpggChampionDetailsViewModel(details!)
    expect(view.data.summoner_spells?.[0]).toEqual(aramBuild.data.summoner_spells[0])
    expect(view.data.core_items[0]).toEqual(aramBuild.data.core_items[0])
    expect(view.data.starter_items[0]).toEqual(aramBuild.data.starter_items[0])
    expect(view.data.skill_masteries[0].builds[0].order).toEqual(
      aramBuild.data.skill_masteries[0].builds[0].order
    )
    expect(view.meta.build_reference).toEqual({ mode: 'aram', version: '16.23' })
    expect(view.data.runes).toBeUndefined()
    expect(view.data.counters).toEqual([])
    expect(toOpggMayhemAugmentsViewModel(details!, 'aram_mayhem')?.data[0].id).toBe(1001)
  })

  it('retains Mayhem augments when the build reference fails', async () => {
    const { api, loader } = setup()
    api.getChampion.mockRejectedValue(new Error('offline'))
    const details = await loader.loadDetails('opgg', { mode: 'aram_mayhem' }, 103)
    expect(details?.sections.augments).toHaveLength(1)
    expect(details?.buildReference).toBeUndefined()
    expect(details?.sections.itemBuilds).toBeUndefined()
  })

  it('retains builds when the independent augment endpoint fails', async () => {
    const { api, loader } = setup()
    api.getAramMayhemChampionAugments.mockRejectedValue(new Error('offline'))
    const details = await loader.loadDetails('opgg', { mode: 'aram_mayhem' }, 103)
    expect(details?.sections.augments).toEqual([])
    expect(details?.sections.summonerSpells?.[0].spellIds).toEqual([4, 32])
    expect(details?.buildReference?.mode).toBe('aram')
  })

  it('propagates cancellation instead of returning partial stale data', async () => {
    const { api, loader } = setup()
    const controller = new AbortController()
    api.getChampion.mockImplementation(async () => {
      controller.abort(new Error('cancelled'))
      throw controller.signal.reason
    })
    await expect(
      loader.loadDetails('opgg', { mode: 'aram_mayhem' }, 103, { signal: controller.signal })
    ).rejects.toThrow('cancelled')
  })

  it('rejects another champion’s build instead of showing the wrong items', async () => {
    const { api, loader } = setup()
    const response = structuredClone(aramBuild) as unknown as OpggChampionBuildResponse
    response.data.summary.id = 266
    api.getChampion.mockResolvedValue({ data: response })
    await expect(loader.loadDetails('opgg', { mode: 'aram_mayhem' }, 103)).rejects.toThrow(
      'does not match'
    )
  })
})
