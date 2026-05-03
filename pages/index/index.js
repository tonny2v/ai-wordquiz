// pages/index/index.js
const { callFunction } = require('../../utils/cloud.js')

Page({
  data: {
    streak: 0,
    dailyStats: {
      newWords: 0,
      accuracy: 0
    },
    userStats: {
      totalWords: 0,
      masteredWords: 0,
      wrongWords: 0
    },
    openid: 'demo_user',
    userInfo: null,
    isDemoMode: false,
    activeCollectionName: 'default'
  },

  onLoad() {
    // Skip cloud check - use demo mode
    this.setData({ isDemoMode: true })
  },

  onShow() {
    // Try to load real data when page shows
    this.loadUserData()
  },

  async loadUserData() {
    try {
      const res = await callFunction('getUserInfo', {})

      const { openid, userInfo, stats, currentStreak = 0, activeCollectionName = 'default' } = res
      const app = getApp()
      app.globalData = app.globalData || {}
      app.globalData.vocabularyCollection = activeCollectionName

      this.setData({
        openid,
        userInfo,
        activeCollectionName,
        streak: currentStreak || 0,
        userStats: {
          totalWords: stats.totalWords || 0,
          masteredWords: stats.masteredWords || 0,
          wrongWords: stats.wrongWords || 0
        },
        isDemoMode: false
      })

      // Load daily challenge data
      await this.loadDailyChallenge()
    } catch (err) {
      console.error('Load user data failed, using demo:', err)
      // Use demo values when cloud functions unavailable
      this.setData({
        isDemoMode: true,
        streak: 0,
        userStats: {
          totalWords: 0,
          masteredWords: 0,
          wrongWords: 0
        }
      })
      wx.showToast({
        title: 'Demo Mode',
        icon: 'none',
        duration: 1500
      })
    }
  },

  async loadDailyChallenge() {
    try {
      const res = await callFunction('getDailyChallenge', {
        collectionName: this.data.activeCollectionName || 'default'
      })
      const { todayProgress } = res

      this.setData({
        dailyStats: {
          newWords: todayProgress?.newWords || 0,
          accuracy: Math.round((todayProgress?.correctCount / Math.max(todayProgress?.totalCount || 1)) * 100) || 0
        }
      })
    } catch (err) {
      console.error('Load daily challenge failed:', err)
      // Use demo values
      this.setData({
        dailyStats: {
          newWords: 0,
          accuracy: 0
        }
      })
    }
  },

  goToDaily() {
    const app = getApp()
    app.globalData = app.globalData || {}
    app.globalData.quizMode = 'daily'
    app.globalData.vocabularyCollection = this.data.activeCollectionName || 'default'
    wx.switchTab({
      url: '/pages/quiz/quiz'
    })
  },

  goToQuiz() {
    const app = getApp()
    app.globalData = app.globalData || {}
    app.globalData.quizMode = 'practice'
    app.globalData.vocabularyCollection = this.data.activeCollectionName || 'default'
    wx.switchTab({
      url: '/pages/quiz/quiz'
    })
  },

  goToSpelling() {
    const collectionName = encodeURIComponent(this.data.activeCollectionName || 'default')
    wx.navigateTo({
      url: `/pages/spelling/spelling?collectionName=${collectionName}`
    })
  },

  goToFlashcard() {
    const collectionName = encodeURIComponent(this.data.activeCollectionName || 'default')
    wx.navigateTo({
      url: `/pages/flashcard/flashcard?collectionName=${collectionName}`
    })
  },

  onShareAppMessage() {
    return {
      title: 'Word Quiz - 单词大挑战',
      path: '/pages/index/index'
    }
  }
})
