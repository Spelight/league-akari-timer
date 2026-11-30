import { sleep } from '@shared/utils/sleep'

export interface KeyboardChatRequest {
  lines: string[]
  interval: number
  signal?: AbortSignal
  isForeground: () => Promise<boolean>
  input: {
    sendKey: (key: number, down: boolean) => Promise<unknown>
    sendString: (text: string) => Promise<unknown>
  }
}

/** One application-wide owner for synthetic chat input. Busy requests never queue stale text. */
export class KeyboardChatCoordinator {
  private _busy = false

  async send(request: KeyboardChatRequest): Promise<'sent' | 'busy' | 'interrupted'> {
    if (this._busy) return 'busy'
    this._busy = true // reserve before the first asynchronous foreground check
    let opened = false
    const ready = async () => !request.signal?.aborted && (await request.isForeground())
    const key = async (code: number) => {
      await request.input.sendKey(code, true)
      try {
        await sleep(20)
      } finally {
        await request.input.sendKey(code, false)
      }
    }
    try {
      for (const [index, line] of request.lines.entries()) {
        if (!(await ready())) return 'interrupted'
        await key(13)
        opened = true
        await sleep(20)
        if (!(await ready())) return 'interrupted'
        await request.input.sendString(line)
        await sleep(20)
        if (!(await ready())) return 'interrupted'
        await key(13)
        opened = false
        if (index < request.lines.length - 1) await sleep(request.interval)
      }
      return 'sent'
    } finally {
      try {
        // Close our unfinished chat only while the game still owns foreground input.
        if (opened && (await request.isForeground())) await key(27)
      } finally {
        this._busy = false
      }
    }
  }
}

export const keyboardChatCoordinator = new KeyboardChatCoordinator()
