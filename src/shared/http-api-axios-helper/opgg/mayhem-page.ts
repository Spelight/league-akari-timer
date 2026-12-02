import type { OpggMayhemPageBuild } from '@shared/types/opgg'

type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
type Props = { [key: string]: Json }

function object(value: Json | undefined): value is Props {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function element(value: Json): value is [string, string, string | null, Props] {
  return Array.isArray(value) && value[0] === '$' && object(value[3])
}

/** Read JSON from the public page's Flight stream; never execute remote scripts. */
class MayhemPage {
  private readonly _records = new Map<string, Json>()

  constructor(html: string) {
    const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)]
    const stream = chunks.map((match) => JSON.parse(match[1]) as string).join('')
    for (const line of stream.split('\n')) {
      const match = /^([\da-f]+):([\[{].*)$/.exec(line)
      if (!match) continue
      try {
        this._records.set(match[1], JSON.parse(match[2]))
      } catch {
        // Flight also contains non-JSON protocol records, which are not recommendations.
      }
    }
    if (!this._records.size) throw new Error('OP.GG Mayhem page data is unavailable')
  }

  private _resolve(value: Json, depth = 0): Json {
    if (typeof value !== 'string' || depth > 40) return value
    const match = /^\$L?([\da-f]+)((?::[\w]+)*)$/.exec(value)
    if (!match) return value
    let result = this._records.get(match[1])
    for (const key of match[2].split(':').filter(Boolean)) {
      if (result === undefined) return null
      result = this._resolve(result, depth + 1)
      if (key === 'props' && element(result)) result = result[3]
      else if (Array.isArray(result) && /^\d+$/.test(key)) result = result[Number(key)]
      else if (object(result) && Object.hasOwn(result, key)) result = result[key]
      else return null
    }
    return result === undefined ? value : this._resolve(result, depth + 1)
  }

  walk(root: Json, visit: (value: Json) => void) {
    const seen = new Set<object>()
    let count = 0
    const walk = (value: Json, depth: number) => {
      if (depth > 256 || ++count > 500_000) throw new Error('Invalid OP.GG page structure')
      value = this._resolve(value)
      if (value && typeof value === 'object') {
        if (seen.has(value)) return
        seen.add(value)
      }
      visit(value)
      if (element(value)) walk(value[3], depth + 1)
      else if (Array.isArray(value)) value.forEach((child) => walk(child, depth + 1))
      else if (object(value)) Object.values(value).forEach((child) => walk(child, depth + 1))
    }
    walk(root, 0)
  }

  all(visit: (value: Json) => void) {
    this.walk([...this._records.values()], visit)
  }

  championKeys() {
    const keys = new Map<number, string>()
    this.all((value) => {
      if (
        object(value) &&
        typeof value.champion_id === 'number' &&
        typeof value.key === 'string' &&
        /^[a-z0-9]+$/.test(value.key)
      )
        keys.set(value.champion_id, value.key)
    })
    return keys
  }

  build(championId: number): OpggMayhemPageBuild {
    const championKey = this.championKeys().get(championId)
    let selectedKey: Json = null
    let patch: string | null = null
    let isMayhem = false
    const rows = new Map<string, Json>()
    let skills: Json = null
    this.all((value) => {
      if (object(value)) {
        if (typeof value.championName === 'string') selectedKey = value.championName
        if (value.sub === 'aram_mayhem') {
          isMayhem = true
          if (object(value.params) && typeof value.params.game_patch_version === 'string') {
            patch = value.params.game_patch_version
          }
        }
      }
      if (!element(value)) return
      if (
        typeof value[2] === 'string' &&
        /^(spell_table|starter_items|boots|core_items)_\d+$/.test(value[2])
      ) {
        rows.set(value[2], value)
      }
      if (value[1] === 'caption' && value[3].children === 'SkillOrder Table') {
        // Locate the containing table below, rather than relying on generated CSS classes.
        skills = value
      }
    })
    if (!isMayhem || !championKey || selectedKey !== championKey) {
      throw new Error('OP.GG Mayhem page does not match the requested champion or mode')
    }
    if (skills) {
      this.all((value) => {
        if (!element(value) || typeof value[1] !== 'string' || !value[1].startsWith('$L')) return
        const children = this._resolve(value[3].children ?? null)
        if (
          Array.isArray(children) &&
          children.some((child) => {
            const caption = this._resolve(child)
            return (
              element(caption) &&
              caption[1] === 'caption' &&
              caption[3].children === 'SkillOrder Table'
            )
          })
        )
          skills = value
      })
    }
    const ids = (prefix: string, type: string) =>
      [...rows.entries()]
        .filter(([key]) => key.startsWith(prefix + '_'))
        .sort(([a], [b]) => Number(a.split('_').at(-1)) - Number(b.split('_').at(-1)))
        .map(([, row]) => {
          const result: number[] = []
          this.walk(row, (value) => {
            if (prefix === 'starter_items') {
              if (!element(value) || typeof value[2] !== 'string' || !/^\d+-\d+$/.test(value[2]))
                return
              let itemId = 0
              let quantity = 1
              this.walk(value[3].children ?? null, (child) => {
                if (object(child) && child.metaType === 'item' && typeof child.metaId === 'number')
                  itemId = child.metaId
                if (element(child) && child[1] === 'div' && typeof child[3].children === 'number')
                  quantity = child[3].children
              })
              if (itemId > 0 && Number.isInteger(quantity) && quantity > 0 && quantity <= 10) {
                result.push(...Array<number>(quantity).fill(itemId))
              }
              return
            }
            if (
              object(value) &&
              value.metaType === type &&
              Number.isInteger(value.metaId) &&
              Number(value.metaId) > 0
            ) {
              result.push(Number(value.metaId))
            }
          })
          return result
        })
    const priority: string[] = []
    const order: string[] = []
    this.walk(skills, (value) => {
      if (!element(value)) return
      if (value[3].metaType === 'skill' && typeof value[3].extraData === 'string') {
        priority.push(value[3].extraData)
      }
      if (value[1] === 'span' && typeof value[2] === 'string' && /^\d+$/.test(value[2])) {
        this.walk(value[3].children ?? null, (child) => {
          if (
            element(child) &&
            child[1] === 'strong' &&
            typeof child[3].children === 'string' &&
            /^[QWER]$/.test(child[3].children)
          ) {
            order[Number(value[2])] = child[3].children
          }
        })
      }
    })
    const result: OpggMayhemPageBuild = {
      championId,
      patch,
      url: `https://op.gg/lol/modes/aram-mayhem/${championKey}/build`,
      summonerSpells: ids('spell_table', 'spell'),
      startingItems: ids('starter_items', 'item'),
      boots: ids('boots', 'item'),
      coreItems: ids('core_items', 'item'),
      abilityPriority: priority,
      levelOrder: order
    }
    if (
      !result.summonerSpells.length ||
      result.summonerSpells.some((pair) => pair.length !== 2) ||
      !result.startingItems.length ||
      !result.coreItems.length ||
      [...result.startingItems, ...result.boots, ...result.coreItems].some(
        (items) => !items.length
      ) ||
      !priority.length ||
      order.length < 3 ||
      Array.from(order).some((skill) => !skill)
    ) {
      throw new Error('OP.GG Mayhem page recommendations are incomplete')
    }
    return result
  }
}

export function readOpggMayhemChampionKeys(html: string) {
  return new MayhemPage(html).championKeys()
}

export function parseOpggMayhemBuildPage(html: string, championId: number) {
  return new MayhemPage(html).build(championId)
}
