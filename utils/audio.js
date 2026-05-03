// utils/audio.js - 音效管理
const sounds = {
  correct: 'cloud://cloud1-5gtbigx9fbaf5be1/audio/correct.mp3',
  wrong: 'cloud://cloud1-5gtbigx9fbaf5be1/audio/wrong.mp3',
  complete: 'cloud://cloud1-5gtbigx9fbaf5be1/audio/complete.mp3',
  click: 'cloud://cloud1-5gtbigx9fbaf5be1/audio/click.mp3',
  word: '' // 单词发音 URL 动态获取
}

class AudioManager {
  constructor() {
    this.enabled = true
  }

  // 播放音效 — fire and forget, each call gets its own context
  play(type, url = null) {
    if (!this.enabled) return

    const soundUrl = url || sounds[type]
    if (!soundUrl) return

    const ctx = wx.createInnerAudioContext()
    ctx.onCanplay(() => { ctx.play() })
    ctx.onEnded(() => { ctx.destroy() })
    ctx.onError(() => { ctx.destroy() })
    ctx.src = soundUrl
  }

  // 播放单词发音
  playWord(audioUrl) {
    this.play('word', audioUrl)
  }

  // 开关音效
  toggle() {
    this.enabled = !this.enabled
    wx.setStorageSync('soundEnabled', this.enabled)
    return this.enabled
  }

  // 获取音效状态
  isEnabled() {
    return this.enabled
  }
}

module.exports = new AudioManager()
