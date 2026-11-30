import { AutoChampConfigController } from '@main/shards/auto-champ-config/auto-config-controller'
import { InGameSendExecutor } from '@main/shards/in-game-send/send-executor'
import { OngoingGameMatchHistoryLoader } from '@main/shards/ongoing-game/match-history-loader'
import { RespawnTimerController } from '@main/shards/respawn-timer/respawn-timer-controller'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@main/i18n', () => ({ i18next: { t: (s: string) => s } }))
const input = vi.hoisted(() => ({
  sendKey: vi.fn(async () => {}),
  sendString: vi.fn(async () => {})
}))
vi.mock('@main/native', () => ({
  NATIVE_SUPPORT: { nativeInput: { available: true } },
  nativeInput: { instance: input }
}))
vi.mock('@shared/utils/sleep', () => ({ sleep: async () => {} }))
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
afterEach(() => vi.useRealTimers())
describe('baseline defect regressions without contacting a game', () => {
  it('applies position spells without a rune preset', () => {
    const callbacks: Function[] = []
    const context: any = {
      settings: {
        enabled: true,
        runesV2: {},
        summonerSpells: { 1: { 'ranked-top': { spell1Id: 4, spell2Id: 12 } } }
      },
      mobxUtils: { reaction: (_: any, fn: Function) => callbacks.push(fn) },
      leagueClient: {
        data: {
          gameflow: {
            session: { gameData: { queue: { gameMode: 'CLASSIC', type: 'RANKED_FLEX_SR' } } }
          },
          champSelect: {
            session: { localPlayerCellId: 0, myTeam: [{ cellId: 0, assignedPosition: 'top' }] }
          }
        }
      }
    }
    const controller = new AutoChampConfigController(context)
    const apply = vi.spyOn(controller as any, '_applySummonerSpells').mockResolvedValue(undefined)
    controller.watch()
    callbacks[0]([1, true])
    expect(apply).toHaveBeenCalledWith({ spell1Id: 4, spell2Id: 12 }, expect.anything())
  })
  it('discards a respawn response arriving after disable', async () => {
    vi.useFakeTimers()
    let resolve!: (v: any) => void
    const state = { info: { isDead: false, timeLeft: 0, totalTime: 0 } }
    const context: any = {
      logger,
      state,
      leagueClient: {
        data: {
          gameflow: { phase: 'InProgress' },
          summoner: { me: { gameName: 'Self', tagLine: 'TEST' } }
        }
      },
      gameClient: { api: { getLiveClientDataPlayerList: () => new Promise((r) => (resolve = r)) } }
    }
    const controller = new RespawnTimerController(context)
    controller.applyEnabledSettingSideEffect(true)
    controller.applyEnabledSettingSideEffect(false)
    expect(state.info.isDead).toBe(false)
    resolve({ data: [{ riotId: 'Self#TEST', isDead: true, respawnTimer: 30 }] })
    await Promise.resolve()
    await Promise.resolve()
    expect(state.info.isDead).toBe(false)
    controller.dispose()
  })
  it('only one same-tick keyboard send owns the input', async () => {
    const context: any = {
      logger,
      settings: { sendInterval: 0 },
      ongoingGame: { state: { queryStage: { phase: 'in-game' } } },
      isGameClientForeground: async () => true
    }
    const sender = new InGameSendExecutor(context)
    expect(await Promise.all([sender.sendLines(['one']), sender.sendLines(['two'])])).toEqual([
      true,
      false
    ])
    expect(input.sendString).toHaveBeenCalledWith('one')
    expect(input.sendString).not.toHaveBeenCalledWith('two')
  })
  it('same numeric game ID after server change fetches new data', async () => {
    let region = 'first'
    const api = vi.fn(async () => ({ data: { region } }))
    const context: any = {
      logger,
      leagueClient: {
        state: { auth: { region: 'first', rsoPlatformId: 'a' } },
        data: { summoner: { me: { puuid: 'self' } }, gameflow: { session: null } }
      },
      state: {
        queryStage: { phase: 'in-game' },
        additionalGame: {},
        clear() {
          this.additionalGame = {}
        }
      },
      ipc: { sendEvent: vi.fn() },
      queueKeeper: {
        cancelAll: vi.fn(),
        hasTask: () => false,
        add: (_: any, __: any, fn: Function) => fn()
      },
      sgp: {
        state: { availability: { sgpServerId: 'first' } },
        api: { matchHistoryQuery: { getGameSummaryByGameId: api } }
      }
    }
    const loader = new OngoingGameMatchHistoryLoader(context)
    await loader.loadAdditionalGame([42], { apiSource: 'sgp' })
    context.state.additionalGame = {}
    region = 'second'
    context.leagueClient.state.auth.region = 'second'
    context.sgp.state.availability.sgpServerId = 'second'
    await loader.loadAdditionalGame([42], { apiSource: 'sgp' })
    expect(api).toHaveBeenCalledTimes(2)
    expect(context.state.additionalGame[42].data.region).toBe('second')
  })
})
