import type { AxiosInstance } from 'axios'
import { describe, expect, it, vi } from 'vitest'

import ahri from './fixtures/ahri.json'
import twistedfate from './fixtures/twistedfate.json'
import { OpggHttpApiAxiosHelper } from './index'
import { parseOpggMayhemBuildPage, readOpggMayhemChampionKeys } from './mayhem-page'

function page(records: Record<string, unknown>) {
  const stream = Object.entries(records)
    .map(([key, value]) => `${key}:${JSON.stringify(value)}\n`)
    .join('')
  // Real responses split JSON and references across arbitrary script chunks.
  return [stream.slice(0, 177), stream.slice(177)]
    .map((chunk) => `<script>self.__next_f.push([1,${JSON.stringify(chunk)}])</script>`)
    .join('')
}

describe('OP.GG Mayhem public build page', () => {
  it('reads the exact Chinese Twisted Fate page, including streamed skill and item rows', () => {
    const html = page(twistedfate)
    expect(readOpggMayhemChampionKeys(html).get(4)).toBe('twistedfate')
    const build = parseOpggMayhemBuildPage(html, 4)
    expect(build).toMatchObject({
      championId: 4,
      patch: '16.23',
      url: 'https://op.gg/lol/modes/aram-mayhem/twistedfate/build',
      summonerSpells: [
        [4, 6],
        [4, 32]
      ],
      startingItems: [[2031, 3802], [3802]],
      boots: [[3020], [3009]],
      abilityPriority: ['Q', 'W', 'E'],
      levelOrder: ['Q', 'W', 'E', 'Q', 'Q', 'R', 'Q', 'W', 'Q', 'W', 'R', 'W', 'W', 'E', 'E']
    })
    expect(build.coreItems).toHaveLength(5)
    expect(build.coreItems[0]).toEqual([6655, 3094, 3100])
  })

  it('reads the English Ahri page without using translated captions or CSS class names', () => {
    const build = parseOpggMayhemBuildPage(page(ahri), 103)
    expect(build.summonerSpells).toEqual([
      [4, 32],
      [4, 14]
    ])
    expect(build.abilityPriority).toEqual(['Q', 'W', 'E'])
    expect(build.coreItems.length).toBe(5)
    expect(build.levelOrder.length).toBe(15)
  })

  it('rejects wrong champions, wrong modes, missing rows and non-page responses', () => {
    expect(() => parseOpggMayhemBuildPage(page(twistedfate), 103)).toThrow('does not match')
    expect(() =>
      parseOpggMayhemBuildPage(page(twistedfate).replaceAll('aram_mayhem', 'aram'), 4)
    ).toThrow('does not match')
    expect(() =>
      parseOpggMayhemBuildPage(page(twistedfate).replaceAll('spell_table_', 'changed_'), 4)
    ).toThrow('incomplete')
    expect(() => parseOpggMayhemBuildPage('<html>temporarily unavailable</html>', 4)).toThrow(
      'unavailable'
    )
  })

  it('fetches only the Mayhem website and reuses its champion catalog', async () => {
    const get = vi.fn().mockResolvedValue({ data: page(ahri) })
    const api = new OpggHttpApiAxiosHelper({ defaults: {}, get } as unknown as AxiosInstance)
    const signal = new AbortController().signal
    await api.getAramMayhemBuild(103, { signal })
    await api.getAramMayhemBuild(103, { signal })
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      'https://op.gg/lol/modes/aram-mayhem/103/build',
      'https://op.gg/lol/modes/aram-mayhem/ahri/build',
      'https://op.gg/lol/modes/aram-mayhem/ahri/build'
    ])
    expect(get.mock.calls.every(([, options]) => options.signal === signal)).toBe(true)
  })

  it('does not start a second request after cancellation during catalog loading', async () => {
    const controller = new AbortController()
    const get = vi.fn().mockImplementation(async () => {
      controller.abort(new Error('cancelled'))
      return { data: page(ahri) }
    })
    const api = new OpggHttpApiAxiosHelper({ defaults: {}, get } as unknown as AxiosInstance)
    await expect(api.getAramMayhemBuild(103, { signal: controller.signal })).rejects.toThrow(
      'cancelled'
    )
    expect(get).toHaveBeenCalledTimes(1)
  })
})
