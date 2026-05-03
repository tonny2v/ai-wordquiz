// pages/quiz/quiz.js
const { callFunction } = require('../../utils/cloud.js')
const audioManager = require('../../utils/audio.js')

const LABELS = ['A', 'B', 'C', 'D']

const DEMO_WORDS = [
  { wordId: 'word1', word: 'adventure', meaning: 'n. 冒险，奇遇', phonetic: '/ədˈventʃər/' },
  { wordId: 'word2', word: 'brave', meaning: 'adj. 勇敢的', phonetic: '/breɪv/' },
  { wordId: 'word3', word: 'courage', meaning: 'n. 勇气', phonetic: '/ˈkʌrɪdʒ/' },
  { wordId: 'word4', word: 'determine', meaning: 'v. 决定', phonetic: '/dɪˈtɜːmɪn/' },
  { wordId: 'word5', word: 'excellent', meaning: 'adj. 优秀的', phonetic: '/ˈeksələnt/' },
  { wordId: 'word6', word: 'fantastic', meaning: 'adj. 极好的', phonetic: '/fænˈtæstɪk/' },
  { wordId: 'word7', word: 'generous', meaning: 'adj. 慷慨的', phonetic: '/ˈdʒenərəs/' },
  { wordId: 'word8', word: 'honest', meaning: 'adj. 诚实的', phonetic: '/ˈɒnɪst/' },
  { wordId: 'word9', word: 'imagine', meaning: 'v. 想象', phonetic: '/ɪˈmædʒɪn/' },
  { wordId: 'word10', word: 'journey', meaning: 'n. 旅程', phonetic: '/ˈdʒɜːni/' }
]

// Pool of wrong options for generating distractors
const WRONG_OPTIONS_POOL = [
  '广告，公告', '增加，添加', '建议，劝告', '冒险，奇遇',
  '勇敢的，无畏的', '勇气，胆量', '智慧，聪明', '机会，时机',
  '努力，奋斗', '成功，成就', '优秀的，杰出的', '极好的，出色的',
  '慷慨的，大方的', '诚实的，正直的', '想象，设想', '旅程，旅行',
  '知识，学问', '笑，大笑', '激励，激发', '注意，注意到',
  '耐心', '质量，品质', '韧性，适应力', '成功的',
  '真诚的', '理解，明白', '胜利', '智慧',
  '精彩的，极好的', '热情的，充满活力的', '相信，信任',
  '自信的', '奉献的，敬业的', '检查，测试', '领域，田野'
]

Page({
  data: {
    mode: 'practice',
    collectionName: 'default',
    words: [],
    currentIndex: 0,
    totalCount: 10,
    currentWord: {},
    optionList: [],     // [{label: 'A', text: '...'}, ...]
    selectedOption: null,
    answered: false,
    isCorrect: false,
    correctAnswer: 'A',
    score: 0,
    isDemoMode: false,
    showConfetti: false,
    showResultPanel: false,
    confettiPieces: [],
    resultData: { correctCount: 0, accuracy: 0 }
  },

  onLoad(options = {}) {
    if (options.collectionName) {
      this.setData({ collectionName: options.collectionName })
    }
    this.initQuiz()
  },

  onShow() {
    const app = getApp()
    const mode = (app.globalData && app.globalData.quizMode) || 'practice'
    const collectionName = (app.globalData && app.globalData.vocabularyCollection) || this.data.collectionName || 'default'
    if (mode !== this.data.mode || collectionName !== this.data.collectionName || this.data.words.length === 0) {
      this.setData({ mode, collectionName })
      this.initQuiz()
    }
  },

  initQuiz() {
    const app = getApp()
    const mode = (app.globalData && app.globalData.quizMode) || 'practice'
    const collectionName = (app.globalData && app.globalData.vocabularyCollection) || this.data.collectionName || 'default'
    this.setData({
      mode,
      collectionName,
      currentIndex: 0,
      score: 0,
      words: [],
      answered: false,
      selectedOption: null,
      optionList: []
    })
    this.loadWords()
  },

  async loadWords() {
    try {
      wx.showLoading({ title: '加载中...' })

      const res = await callFunction('getRandomWords', {
        count: this.data.mode === 'practice' ? 10 : undefined,
        collectionName: this.data.collectionName || 'default',
        useCollectionSize: this.data.mode === 'daily'
      })

      if (res && res.success && res.list && res.list.length > 0) {
        const words = res.list.map(w => {
          // Handle meaning that may be an object with text/content property
        let meaning = w.translation || w.meaning || ''
        if (typeof meaning === 'object') {
          meaning = meaning.text || meaning.content || meaning.value || JSON.stringify(meaning)
        }
          let word = w.word || ''
          if (typeof word === 'object') {
            word = word.text || word.content || word.value || JSON.stringify(word)
          }
          return {
            wordId: w._id,
            word: String(word),
            meaning: String(meaning),
            phonetic: String(w.phonetic || '')
          }
        })

        this.setData({ words, totalCount: words.length, isDemoMode: false })
        this.loadCurrentWord()
        wx.hideLoading()
        return
      }

      throw new Error('No vocabulary data')
    } catch (err) {
      console.error('Load words failed, using demo:', err)
      wx.hideLoading()

      this.setData({
        words: DEMO_WORDS,
        totalCount: DEMO_WORDS.length,
        isDemoMode: true
      })
      this.loadCurrentWord()
      wx.showToast({ title: 'Demo 模式', icon: 'none', duration: 1500 })
    }
  },

  loadCurrentWord() {
    const { words, currentIndex } = this.data
    if (currentIndex >= words.length) return

    const word = words[currentIndex]
    // Strip part-of-speech prefix (e.g. "n. ", "adj. ", "v. ") so options are consistent
    const stripPOS = (s) => String(s || '').replace(/^(n|v|adj|adv|prep|conj|pron|interj|art|num)\.\s*/i, '').trim()
    const correctMeaning = String(word.meaning || '').trim()
    const cleanCorrect = stripPOS(correctMeaning)

    // Generate 3 wrong options, ensure they are distinct from the correct answer
    const wrongOptions = WRONG_OPTIONS_POOL
      .filter(opt => stripPOS(opt) !== cleanCorrect)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)

    // Shuffle all 4 options - use the clean (no POS prefix) version for consistency
    const allOptions = [cleanCorrect, ...wrongOptions]
      .sort(() => Math.random() - 0.5)

    // Find correct answer label
    const correctIndex = allOptions.indexOf(cleanCorrect)
    const correctAnswer = LABELS[correctIndex]

    // Build optionList for WXML rendering - ensure all values are plain strings
    const optionList = allOptions.map((text, i) => ({
      label: LABELS[i],
      text: String(text || '')
    }))

    this.setData({
      currentWord: word,
      optionList,
      selectedOption: null,
      answered: false,
      isCorrect: false,
      correctAnswer
    })

    // Auto-play word pronunciation
    this.playPronunciation()
  },

  async selectOption(e) {
    if (this.data.answered) return

    const { option } = e.currentTarget.dataset
    audioManager.play('click')

    const isCorrect = option === this.data.correctAnswer

    this.setData({
      selectedOption: option,
      answered: true,
      isCorrect,
      score: this.data.score + (isCorrect ? 10 : 0)
    })

    audioManager.play(isCorrect ? 'correct' : 'wrong')
    wx.vibrateShort({ type: isCorrect ? 'light' : 'heavy' })

    // Submit to cloud if not demo
    if (!this.data.isDemoMode) {
      try {
        await callFunction('submitQuizAnswer', {
          wordId: this.data.currentWord.wordId,
          selectedOption: option,
          isCorrect,
          mode: this.data.mode,
          collectionName: this.data.collectionName || 'default'
        })
      } catch (err) {
        console.error('Submit answer failed:', err)
      }
    }
  },

  nextQuestion() {
    if (this.data.currentIndex + 1 >= this.data.totalCount) {
      this.showResult()
    } else {
      this.setData({ currentIndex: this.data.currentIndex + 1 })
      this.loadCurrentWord()
    }
  },

  showResult() {
    const correctCount = this.data.score / 10
    const accuracy = this.data.totalCount > 0
      ? Math.round(correctCount / this.data.totalCount * 100)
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
      resultData: { correctCount, accuracy }
    })

    audioManager.play('complete')
  },

  playPronunciation() {
    const word = this.data.currentWord.word
    if (!word) return
    const audioUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(word)}&type=1`
    audioManager.playWord(audioUrl)
  },

  goBack() {
    wx.switchTab({ url: '/pages/index/index' })
  },

  onShareAppMessage() {
    return {
      title: 'Word Quiz - 选择题',
      path: '/pages/quiz/quiz'
    }
  }
})
