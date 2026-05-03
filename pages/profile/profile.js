// pages/profile/profile.js
const { callFunction } = require('../../utils/cloud.js')

Page({
  data: {
    openid: '',
    userInfo: {
      nickname: '学习者',
      avatarUrl: ''
    },
    userLevel: 1,
    stats: {
      totalWords: 0,
      masteredWords: 0,
      learningWords: 0,
      wrongWords: 0,
      currentStreak: 0,
      totalScore: 0,
      learningDays: 0,
      accuracy: 0
    },
    achievements: [],
    recent7Days: [],
    loading: true,
    activeCollectionName: 'default'
  },

  onLoad() {
    this.getUserInfo()
    this.loadStats()
  },

  onShow() {
    this.getUserInfo()
    if (this.data.openid) {
      this.loadStats()
    }
  },

  onPullDownRefresh() {
    this.loadStats().then(() => {
      wx.stopPullDownRefresh()
    })
  },

  async getUserInfo() {
    try {
      const res = await callFunction('getUserInfo', {})
      this.setData({
        openid: res.openid,
        activeCollectionName: res.activeCollectionName || 'default',
        userInfo: {
          nickname: res.nickname || '学习者',
          avatarUrl: res.avatarUrl || ''
        }
      })
    } catch (err) {
      console.error('Get user info failed:', err)
      this.setData({
        activeCollectionName: 'default',
        userInfo: {
          nickname: '游客',
          avatarUrl: ''
        }
      })
    }
  },

  async loadStats() {
    try {
      this.setData({ loading: true })

      const res = await callFunction('getStats', {
        openid: this.data.openid || ''
      })

      console.log('getStats response:', JSON.stringify(res))

      if (!res || !res.success) {
        // Not an error - just a new user with no data yet
        console.log('No stats available yet, using defaults')
        this.setData({ loading: false })
        this.generateDefault7Days()
        return
      }

      const { stats, achievements, recent7Days } = res

      this.setData({
        stats: {
          totalWords: stats?.totalWords || 0,
          masteredWords: stats?.masteredWords || 0,
          learningWords: stats?.learningWords || 0,
          wrongWords: stats?.wrongWords || 0,
          currentStreak: stats?.currentStreak || 0,
          totalScore: stats?.totalScore || 0,
          learningDays: stats?.learningDays || 0,
          accuracy: stats?.accuracy || 0
        },
        userLevel: Math.floor((stats?.totalWords || 0) / 50) + 1,
        achievements: achievements?.list || [],
        recent7Days: recent7Days || [],
        loading: false
      })
    } catch (err) {
      console.error('Load stats failed:', err)

      this.setData({ loading: false })
      this.generateDefault7Days()
    }
  },

  generateDefault7Days() {
    const days = []
    for (let i = 6; i >= 0; i--) {
      const date = new Date()
      date.setDate(date.getDate() - i)
      days.push({
        date: date.toISOString().split('T')[0],
        words: 0
      })
    }
    this.setData({ recent7Days: days })
  },

  goToWrongWords() {
    wx.navigateTo({
      url: '/pages/wrong-words/wrong-words'
    })
  },

  goToAchievements() {
    wx.showToast({
      title: 'Coming soon',
      icon: 'none'
    })
  },

  goToCollections() {
    wx.navigateTo({
      url: '/pages/collections/collections'
    })
  },

  goToStoryVocab() {
    wx.navigateTo({
      url: '/pages/story-vocab/story-vocab'
    })
  },

  onShareAppMessage() {
    return {
      title: 'I learned ' + this.data.stats.totalWords + ' words on Word Quiz!',
      path: '/pages/index/index'
    }
  }
})
