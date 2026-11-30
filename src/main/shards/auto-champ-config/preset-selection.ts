/** A rune preset must never determine which summoner-spell preset is selected. */
export function selectChampionPreset<T>(
  presets: Record<string, T> | undefined,
  key: string
): T | undefined {
  return presets?.[key] ?? (key.startsWith('ranked-') ? presets?.['ranked-default'] : undefined)
}
