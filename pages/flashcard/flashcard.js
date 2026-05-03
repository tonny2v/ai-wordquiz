// pages/flashcard/flashcard.js
const { callFunction } = require('../../utils/cloud.js')
const audioManager = require('../../utils/audio.js')

Page({
  data: {
    openid: '',
    collectionName: 'default',
    words: [],
    currentIndex: 0,
    totalCount: 0,
    currentWord: {},
    showFront: true,
    cardAnim: {},
    knownCount: 0,
    unknownCount: 0,
    isAnimating: false,
    showConfetti: false,
    showResultPanel: false,
    confettiPieces: [],
    accuracy: 0
  },

  onLoad(options = {}) {
    const app = getApp()
    this.setData({ openid: 'demo_user' })
    this.setData({
      collectionName: options.collectionName || (app.globalData && app.globalData.vocabularyCollection) || 'default'
    })
    this.touchStartX = 0
    this.touchStartY = 0
    this.loadReviewWords()
  },

  async loadReviewWords() {
    try {
      wx.showLoading({ title: 'Loading...' })

      const res = await callFunction('getVocabulary', {
        keyword: '',
        category: '',
        difficulty: '',
        page: 1,
        limit: 30,
        collectionName: this.data.collectionName || 'default'
      })

      if (!res || !res.success || !res.list || res.list.length === 0) {
        throw new Error('No vocabulary data')
      }

      const words = res.list.slice(0, 15)
      this.setData({ words, totalCount: words.length })
      this.loadCurrentWord()
      wx.hideLoading()
    } catch (err) {
      console.error('Load failed, using demo data:', err)
      wx.hideLoading()
      this.useDemoData()
    }
  },

  useDemoData() {
    const demoWords = [
      { _id: 'demo1', word: 'adventure', meaning: 'n. 冒险，奇遇', phonetic: '/ədˈventʃər/', example: 'Life is an adventure.', translation: '生活是一场冒险。' },
      { _id: 'demo2', word: 'brave', meaning: 'adj. 勇敢的', phonetic: '/breɪv/', example: 'Be brave and face your fears.', translation: '勇敢面对你的恐惧。' },
      { _id: 'demo3', word: 'courage', meaning: 'n. 勇气', phonetic: '/ˈkʌrɪdʒ/', example: 'Don\'t lose your courage.', translation: '不要失去勇气。' },
      { _id: 'demo4', word: 'determine', meaning: 'v. 决定', phonetic: '/dɪˈtɜːmɪn/', example: 'Hard work determines success.', translation: '努力决定成功。' },
      { _id: 'demo5', word: 'excellent', meaning: 'adj. 优秀的', phonetic: '/ˈeksələnt/', example: 'You are excellent!', translation: '你很优秀！' },
      { _id: 'demo6', word: 'fantastic', meaning: 'adj. 极好的', phonetic: '/fænˈtæstɪk/', example: 'You did a fantastic job!', translation: '做得太棒了！' },
      { _id: 'demo7', word: 'generous', meaning: 'adj. 慷慨的', phonetic: '/ˈdʒenərəs/', example: 'Thank you for your help.', translation: '感谢你的帮助。' },
      { _id: 'demo8', word: 'honest', meaning: 'adj. 诚实的', phonetic: '/ˈɒnɪst/', example: 'Be honest with yourself.', translation: '对自己诚实。' },
      { _id: 'demo9', word: 'imagine', meaning: 'v. 想象', phonetic: '/ɪˈmædʒɪn/', example: 'Can you imagine the future?', translation: '你能想象未来吗？' },
      { _id: 'demo10', word: 'journey', meaning: 'n. 旅程', phonetic: '/ˈdʒɜːni/', example: 'Life is a journey.', translation: '生活是旅程。' },
      { _id: 'demo11', word: 'knowledge', meaning: 'n. 知识', phonetic: '/ˈnɒlɪdʒ/', example: 'Knowledge is power.', translation: '知识就是力量。' },
      { _id: 'demo12', word: 'laugh', meaning: 'v. 笑', phonetic: '/læf/', example: 'Laugh more every day.', translation: '每天多笑。' },
      { _id: 'demo13', word: 'motivate', meaning: 'v. 激励', phonetic: '/ˈmoʊtɪveɪt/', example: 'Music motivates me.', translation: '音乐激励我。' },
      { _id: 'demo14', word: 'notice', meaning: 'v. 注意', phonetic: '/ˈnoʊtɪs/', example: 'Did you notice?', translation: '你注意到了吗？' },
      { _id: 'demo15', word: 'opportunity', meaning: 'n. 机会', phonetic: '/ˌɒpərˈtuːnəti/', example: 'Every challenge is an opportunity.', translation: '每个挑战都是机会。' }
    ]

    this.setData({ words: demoWords, totalCount: demoWords.length })
    this.loadCurrentWord()
    wx.showToast({ title: 'Demo Mode', icon: 'none', duration: 1500 })
  },

  loadCurrentWord() {
    const word = this.data.words[this.data.currentIndex]
    this.setData({ currentWord: word, showFront: true })
  },

  flipCard() {
    if (this.data.isAnimating) return
    audioManager.play('click')
    this.setData({ showFront: !this.data.showFront })
  },

  onTouchStart(e) {
    this.touchStartX = e.touches[0].clientX
    this.touchStartY = e.touches[0].clientY
  },

  onTouchMove() {},

  onTouchEnd(e) {
    if (this.data.isAnimating) return
    const deltaX = e.changedTouches[0].clientX - this.touchStartX
    const deltaY = e.changedTouches[0].clientY - this.touchStartY
    const absDX = Math.abs(deltaX)
    const absDY = Math.abs(deltaY)

    if (absDX > 50 && absDX > absDY) {
      if (deltaX < 0) {
        this.markKnown()
      } else {
        this.markUnknown()
      }
    } else if (absDX < 10 && absDY < 10) {
      this.flipCard()
    }
  },

  async markKnown() {
    if (this.data.isAnimating) return
    this.setData({ isAnimating: true })

    if (this.data.openid === 'demo_user') {
      audioManager.play('correct')
      wx.vibrateShort({ type: 'light' })
      this.setData({ knownCount: this.data.knownCount + 1 })
      this.nextCard('left')
      return
    }

    try {
      await callFunction('updateFlashcard', {
        openid: this.data.openid,
        wordId: this.data.currentWord._id,
        status: 'known',
        collectionName: this.data.collectionName || 'default'
      })
      audioManager.play('correct')
      wx.vibrateShort({ type: 'light' })
      this.setData({ knownCount: this.data.knownCount + 1 })
      this.nextCard('left')
    } catch (err) {
      console.error('Mark known failed', err)
      this.setData({ knownCount: this.data.knownCount + 1 })
      this.nextCard('left')
    }
  },

  async markUnknown() {
    if (this.data.isAnimating) return
    this.setData({ isAnimating: true })

    if (this.data.openid === 'demo_user') {
      audioManager.play('wrong')
      wx.vibrateShort({ type: 'heavy' })
      this.setData({ unknownCount: this.data.unknownCount + 1 })
      this.nextCard('right')
      return
    }

    try {
      await callFunction('updateFlashcard', {
        openid: this.data.openid,
        wordId: this.data.currentWord._id,
        status: 'unknown',
        collectionName: this.data.collectionName || 'default'
      })
      audioManager.play('wrong')
      wx.vibrateShort({ type: 'heavy' })
      this.setData({ unknownCount: this.data.unknownCount + 1 })
      this.nextCard('right')
    } catch (err) {
      console.error('Mark unknown failed', err)
      this.setData({ unknownCount: this.data.unknownCount + 1 })
      this.nextCard('right')
    }
  },

  nextCard(direction) {
    if (this.data.currentIndex + 1 >= this.data.totalCount) {
      this.setData({ isAnimating: false })
      this.showSummary()
      return
    }

    const translateX = direction === 'left' ? -200 : 200

    // Step 1: animate card sliding out
    const slideOut = wx.createAnimation({ duration: 250, timingFunction: 'ease-in' })
    slideOut.translateX(translateX).opacity(0).step()
    this.setData({ cardAnim: slideOut.export() })

    // Step 2: after slide-out completes, swap content and snap off-screen on opposite side
    setTimeout(() => {
      const snapReset = wx.createAnimation({ duration: 0 })
      snapReset.translateX(-translateX).opacity(0).step()
      this.setData({
        cardAnim: snapReset.export(),
        currentIndex: this.data.currentIndex + 1
      })
      this.loadCurrentWord()

      // Step 3: animate card sliding in from the opposite side
      setTimeout(() => {
        const slideIn = wx.createAnimation({ duration: 250, timingFunction: 'ease-out' })
        slideIn.translateX(0).opacity(1).step()
        this.setData({ cardAnim: slideIn.export() })

        // Unlock after slide-in completes
        setTimeout(() => {
          this.setData({ isAnimating: false })
        }, 260)
      }, 50)
    }, 260)
  },

  showSummary() {
    const accuracy = this.data.totalCount > 0
      ? Math.round(this.data.knownCount / this.data.totalCount * 100)
      : 0

    const colors = ['#8B5CF6', '#14B8A6', '#F472B6', '#FFD700', '#3B82F6', '#EF4444']
    const confettiPieces = Array.from({ length: 30 }, (_, i) => ({
      left: Math.random() * 100,
      color: colors[i % colors.length],
      delay: Math.random() * 0.8,
      duration: 1.5 + Math.random() * 1.5
    }))

    this.setData({
      showConfetti: true,
      showResultPanel: true,
      confettiPieces,
      accuracy
    })

    audioManager.play('complete')
  },

  goBack() { wx.navigateBack() },

  onShareAppMessage() {
    return { title: 'Word Quiz - Flashcard Review', path: '/pages/flashcard/flashcard' }
  }
})
