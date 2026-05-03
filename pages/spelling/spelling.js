// pages/spelling/spelling.js
const { callFunction } = require('../../utils/cloud.js')
const audioManager = require('../../utils/audio.js')
const GAME_MODE = require('../../utils/constants').GAME_MODE

Page({
  data: {
    mode: 'practice',
    collectionName: 'default',
    openid: 'demo_user',
    words: [],
    currentIndex: 0,
    totalCount: 0,
    currentWord: {},
    userInput: '',
    letterSlots: [],
    keyboard: [
      ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
      ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
      ['⌫', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', '✓']
    ],
    hintUsed: false,
    hintLetter: '',
    isCorrect: false,
    isWrong: false,
    showResult: false,
    correctAnswer: '',
    score: 0,
    showConfetti: false,
    showSummaryPanel: false,
    confettiPieces: [],
    accuracy: 0
  },

  onLoad(options) {
    const app = getApp()
    const { mode = 'practice', collectionName } = options
    this.setData({
      mode,
      collectionName: collectionName || (app.globalData && app.globalData.vocabularyCollection) || 'default'
    })
    // Use demo mode - skip getUserInfo call
    this.loadWords()
  },

  async loadWords() {
    try {
      wx.showLoading({ title: 'Loading...' })

      // Try to get random words from database
      const res = await callFunction('getRandomWords', {
        count: 10,
        collectionName: this.data.collectionName || 'default'
      })

      console.log('getRandomWords response:', JSON.stringify(res))

      if (!res || !res.success || !res.list || res.list.length === 0) {
        throw new Error('No vocabulary available')
      }

      this.setData({
        words: res.list,
        totalCount: res.list.length
      })
      this.startNewRound()
      wx.hideLoading()
    } catch (err) {
      console.error('Load words failed:', err)
      wx.hideLoading()

      // Use demo words
      const demoWords = [
        { _id: 'demo1', word: 'adventure', meaning: 'n. 冒险', phonetic: '', letters: ['A', 'D', 'V', 'E', 'N', 'T', 'U', 'R'] },
        { _id: 'demo2', word: 'brave', meaning: 'adj. 勇敢', phonetic: '', letters: ['B', 'R', 'A', 'V', 'E'] },
        { _id: 'demo3', word: 'create', meaning: 'v. 创造', phonetic: '', letters: ['C', 'R', 'E', 'A', 'T', 'E'] },
        { _id: 'demo4', word: 'dream', meaning: 'n. 梦想', phonetic: '', letters: ['D', 'R', 'E', 'A', 'M'] },
        { _id: 'demo5', word: 'energy', meaning: 'n. 能量', phonetic: '', letters: ['E', 'N', 'E', 'R', 'G', 'Y'] },
        { _id: 'demo6', word: 'future', meaning: 'n. 未来', phonetic: '', letters: ['F', 'U', 'T', 'U', 'R', 'E'] },
        { _id: 'demo7', word: 'great', meaning: 'adj.  伟大的', phonetic: '', letters: ['G', 'R', 'E', 'A', 'T'] },
        { _id: 'demo8', word: 'happy', meaning: 'adj. 快乐的', phonetic: '', letters: ['H', 'A', 'P', 'P', 'Y'] },
        { _id: 'demo9', word: 'inspire', meaning: 'v. 渴望', phonetic: '', letters: ['I', 'N', 'S', 'P', 'I', 'R', 'E'] },
        { _id: 'demo10', word: 'joy', meaning: 'n. 快乐', phonetic: '', letters: ['J', 'O', 'Y'] }
      ]

      this.setData({
        words: demoWords,
        totalCount: demoWords.length
      })
      this.startNewRound()
      wx.showToast({ title: 'Demo Mode', icon: 'none', duration: 1500 })
    }
  },

  startNewRound() {
    const word = this.data.words[this.data.currentIndex]
    const letters = (word.word || '').toUpperCase().split('')
    const slots = letters.map(l => ({ letter: '', correctLetter: l, revealed: false }))

    this.setData({
      currentWord: word,
      userInput: '',
      letterSlots: slots,
      hintUsed: false,
      hintLetter: '',
      isCorrect: false,
      isWrong: false,
      showResult: false,
      correctAnswer: word.word || '',
      score: 0
    })
  },

  onKeyPress(e) {
    const key = e.currentTarget.dataset.key

    if (key === '⌫') {
      // Backspace - remove last filled letter
      const slots = [...this.data.letterSlots]
      let lastFilledIndex = -1
      for (let i = slots.length - 1; i >= 0; i--) {
        if (slots[i].letter && !slots[i].hint) {
          lastFilledIndex = i
          break
        }
      }
      if (lastFilledIndex >= 0) {
        slots[lastFilledIndex] = { ...slots[lastFilledIndex], letter: '', revealed: false }
        const userInput = this.data.userInput.slice(0, -1)
        this.setData({ letterSlots: slots, userInput })
      }
      return
    }

    if (key === '✓') {
      this.checkAnswer()
      return
    }

    // Letter key - find first empty slot
    const slots = [...this.data.letterSlots]
    const emptyIndex = slots.findIndex(s => !s.letter)

    if (emptyIndex !== -1) {
      slots[emptyIndex] = { ...slots[emptyIndex], letter: key, revealed: true }
      const userInput = this.data.userInput + key
      this.setData({ letterSlots: slots, userInput })

      // Auto-check if all slots filled
      const allFilled = slots.every(s => !!s.letter)
      if (allFilled) {
        this.checkAnswer()
      }
    }
  },

  useHint() {
    if (this.data.hintUsed) return

    const slots = this.data.letterSlots.map(s => ({ ...s }))
    const emptyIndices = []
    slots.forEach((s, i) => { if (!s.letter) emptyIndices.push(i) })
    if (emptyIndices.length === 0) return

    const randomIdx = emptyIndices[Math.floor(Math.random() * emptyIndices.length)]
    slots[randomIdx] = { ...slots[randomIdx], letter: slots[randomIdx].correctLetter, revealed: true, hint: true }

    this.setData({
      letterSlots: slots,
      hintUsed: true,
      hintLetter: slots[randomIdx].correctLetter
    })
  },

  checkAnswer() {
    const userAnswer = this.data.letterSlots.map(s => s.letter).join('').toUpperCase()
    const correctAnswer = this.data.correctAnswer.toUpperCase()

    if (userAnswer === correctAnswer) {
      this.handleCorrect()
    } else {
      this.handleWrong()
    }
  },

  handleCorrect() {
    audioManager.play('correct')
    wx.vibrateShort({ type: 'light' })
    this.setData({
      isCorrect: true,
      showResult: true,
      score: this.data.score + Math.max(1, Math.floor(10 / (this.data.currentIndex + 1)))
    })

    setTimeout(() => {
      this.nextWord()
    }, 1000)
  },

  handleWrong() {
    audioManager.play('wrong')
    wx.vibrateShort({ type: 'heavy' })
    this.setData({
      isWrong: true,
      showResult: true
    })

    setTimeout(() => {
      this.showCorrectAnswer()
    }, 1000)
  },

  showCorrectAnswer() {
    this.setData({
      letterSlots: this.data.letterSlots.map(s => ({ ...s, letter: s.correctLetter, revealed: true })),
      showResult: false
    })
  },

  nextQuestion() {
    if (this.data.currentIndex + 1 >= this.data.totalCount) {
      this.showSummary()
    } else {
      this.setData({ currentIndex: this.data.currentIndex + 1 })
      this.startNewRound()
    }
  },

  nextWord() {
    if (this.data.currentIndex + 1 >= this.data.totalCount) {
      this.showSummary()
    } else {
      this.setData({ currentIndex: this.data.currentIndex + 1 })
      this.startNewRound()
    }
  },

  showSummary() {
    const { score, totalCount } = this.data
    const accuracy = totalCount > 0 ? Math.round((score / totalCount) * 100) : 0

    const colors = ['#8B5CF6', '#14B8A6', '#F472B6', '#FFD700', '#3B82F6', '#EF4444']
    const confettiPieces = Array.from({ length: 30 }, (_, i) => ({
      left: Math.random() * 100,
      color: colors[i % colors.length],
      delay: Math.random() * 0.8,
      duration: 1.5 + Math.random() * 1.5
    }))

    this.setData({
      showConfetti: true,
      showSummaryPanel: true,
      confettiPieces,
      accuracy
    })

    audioManager.play('complete')
  },

  goBack() {
    wx.navigateBack()
  },

  onShareAppMessage() {
    return { title: 'Word Quiz - 拼写练习', path: '/pages/spelling/spelling' }
  }
})
