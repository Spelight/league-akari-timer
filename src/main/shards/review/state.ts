import { makeAutoObservable } from 'mobx'

export class ReviewSettings {
  enabled = true
  bookmarkEnabled = true
  bookmarkShortcut: string | null = 'Control+Alt+M'
  cacheLimitMb = 2048
  setEnabled(value: boolean) {
    this.enabled = value
  }
  setBookmarkEnabled(value: boolean) {
    this.bookmarkEnabled = value
  }
  setBookmarkShortcut(value: string | null) {
    this.bookmarkShortcut = value
  }
  setCacheLimitMb(value: number) {
    this.cacheLimitMb = value
  }
  constructor() {
    makeAutoObservable(this)
  }
}
