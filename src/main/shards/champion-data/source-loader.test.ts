import type { OpggHttpApiAxiosHelper } from '@shared/http-api-axios-helper/opgg'
import type { Qq101HttpApiAxiosHelper } from '@shared/http-api-axios-helper/qq101'
import { parseOpggMayhemBuildPage } from '@shared/http-api-axios-helper/opgg/mayhem-page'
import ahri from '@shared/http-api-axios-helper/opgg/fixtures/ahri.json'
import { describe, expect, it, vi } from 'vitest'

import {
  toOpggChampionDetailsViewModel,
  toOpggMayhemAugmentsViewModel
} from '../../../renderer/src-opgg-window/opgg/champion-data-view-model'
import type { AkariLogger } from '../logger-factory'
const html =
  '<script>self.__next_f.push([1,' +
  JSON.stringify(
    Object.entries(ahri)
      .map(([key, value]) => key + ':' + JSON.stringify(value) + '\n')
      .join('')
  ) +
  '])</script>'
const pageBuild = parseOpggMayhemBuildPage(html, 103)
import { ChampionDataMainSourceLoader } from './source-loader'

function setup() {
  const api = {
    getAramMayhemTiers: vi.fn().mockResolvedValue({
      data: { data: [{ champion_id: 103, id: 1, tier: 2, rank: 20 }] }
    }),
    getAramMayhemChampionAugments: vi.fn().mockResolvedValue({
      data: { data: [{ id: 1001, tier: 2, performance: 80, popular: 60 }] }
    }),
    getAramMayhemBuild: vi.fn().mockResolvedValue(structuredClone(pageBuild)),
    getChampion: vi.fn()
  }
  const logger = { warn: vi.fn() }
  const loader = new ChampionDataMainSourceLoader(
    logger as unknown as AkariLogger,
    api as unknown as OpggHttpApiAxiosHelper,
    {} as Qq101HttpApiAxiosHelper
  )
  return { api, logger, loader }
}

describe('Mayhem details and official page recommendations', () => {
  it('displays page recommendations without invented statistics and keeps the Mayhem ranking and augments', async () => {
    const { api, loader } = setup()
    const signal = new AbortController().signal
    const details = await loader.loadDetails(
      'opgg',
      { mode: 'aram_mayhem', patch: 'stale-ranked-patch', position: 'middle', region: 'kr' },
      103,
      { signal }
    )
    expect(api.getAramMayhemBuild).toHaveBeenCalledWith(103, { signal })
    expect(api.getChampion).not.toHaveBeenCalled()
    expect(details).toMatchObject({
      metadata: { mode: 'aram_mayhem', patch: '16.23' },
      recommendationUrl: pageBuild.url,
      summary: { performance: { strengthTier: 2, rank: 20, games: null, winRate: null } }
    })
    const view = toOpggChampionDetailsViewModel(details!)
    expect(view.data.summoner_spells?.[0].ids).toEqual(pageBuild.summonerSpells[0])
    expect(details?.sections.summonerSpells?.[0].performance).toMatchObject({
      games: null,
      winRate: null,
      pickRate: null
    })
    expect(view.data.core_items[0].ids).toEqual(pageBuild.coreItems[0])
    expect(view.data.starter_items[0].ids).toEqual(pageBuild.startingItems[0])
    expect(view.data.skill_masteries[0].builds[0].order).toEqual(pageBuild.levelOrder)
    expect(view.meta.mayhem_build_url).toBe(pageBuild.url)
    expect(view.data.runes).toBeUndefined()
    expect(view.data.counters).toEqual([])
    expect(toOpggMayhemAugmentsViewModel(details!, 'aram_mayhem')?.data[0].id).toBe(1001)
  })

  it('retains Mayhem augments when the Mayhem page fails', async () => {
    const { api, loader } = setup()
    api.getAramMayhemBuild.mockRejectedValue(new Error('offline'))
    const details = await loader.loadDetails('opgg', { mode: 'aram_mayhem' }, 103)
    expect(details?.sections.augments).toHaveLength(1)
    expect(details?.recommendationUrl).toBeUndefined()
    expect(details?.sections.itemBuilds).toBeUndefined()
  })

  it('retains builds when the independent augment endpoint fails', async () => {
    const { api, loader } = setup()
    api.getAramMayhemChampionAugments.mockRejectedValue(new Error('offline'))
    const details = await loader.loadDetails('opgg', { mode: 'aram_mayhem' }, 103)
    expect(details?.sections.augments).toEqual([])
    expect(details?.sections.summonerSpells?.[0].spellIds).toEqual([4, 32])
    expect(details?.recommendationUrl).toBe(pageBuild.url)
  })

  it('propagates cancellation instead of returning partial stale data', async () => {
    const { api, loader } = setup()
    const controller = new AbortController()
    api.getAramMayhemBuild.mockImplementation(async () => {
      controller.abort(new Error('cancelled'))
      throw controller.signal.reason
    })
    await expect(
      loader.loadDetails('opgg', { mode: 'aram_mayhem' }, 103, { signal: controller.signal })
    ).rejects.toThrow('cancelled')
  })

  it('rejects another champion’s build instead of showing the wrong items', async () => {
    const { api, loader } = setup()
    const response = { ...pageBuild, championId: 266 }
    api.getAramMayhemBuild.mockResolvedValue(response)
    await expect(loader.loadDetails('opgg', { mode: 'aram_mayhem' }, 103)).rejects.toThrow(
      'does not match'
    )
  })
})
