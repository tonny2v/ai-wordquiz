// pages/wrong-words/wrong-words.js
const { callFunction } = require('../../utils/cloud.js')

Page({
  data: {
    openid: '',
    wrongWords: [],
    page: 1,
    limit: 20,
    total: 0,
    hasMore: true,
    loading: false,
    keyword: ''
  },

  onLoad() {
    this.getUserInfo()
    this.loadWrongWords()
  },

  onPullDownRefresh() {
    this.setData({
      wrongWords: [],
      page: 1,
      hasMore: true
    })
    this.loadWrongWords().then(() => {
      wx.stopPullDownRefresh()
    })
  },

  // 获取用户信息
  async getUserInfo() {
    try {
      const res = await callFunction('getUserInfo', {})
      this.setData({ openid: res.openid })
    } catch (err) {
      console.error('获取用户信息失败', err)
      // 使用模拟 openid
      this.setData({ openid: 'mock_openid_for_demo' })
    }
  },

  // 加载错词列表
  async loadWrongWords() {
    if (this.data.loading || !this.data.hasMore) return

    try {
      this.setData({ loading: true })

      const res = await callFunction('getWrongWords', {
        openid: this.data.openid || '',
        page: this.data.page,
        limit: this.data.limit,
        keyword: this.data.keyword
      })

      const newWords = this.data.page === 1 ? res.list : [...this.data.wrongWords, ...res.list]

      this.setData({
        wrongWords: newWords,
        total: res.total,
        hasMore: res.hasMore,
        loading: false
      })
    } catch (err) {
      console.error('加载错词列表失败', err)
      this.setData({ loading: false })

      // 使用模拟数据
      const mockWrongWords = [
        {
          _id: 'wrong1',
          word: 'adventure',
          meaning: '冒险，奇遇',
          wrongCount: 3,
          lastWrongAt: new Date().toISOString()
        },
        {
          _id: 'wrong2',
          word: 'pronunciation',
          meaning: '发音，读法',
          wrongCount: 2,
          lastWrongAt: new Date().toISOString()
        }
      ]

      this.setData({
        wrongWords: mockWrongWords,
        total: mockWrongWords.length,
        hasMore: false
      })

      wx.showToast({
        title: '使用演示数据',
        icon: 'none',
        duration: 1500
      })
    }
  },

  // 触底加载更多
  onReachBottom() {
    if (this.data.hasMore && !this.data.loading) {
      this.setData({ page: this.data.page + 1 })
      this.loadWrongWords()
    }
  },

  // 搜索
  onSearchInput(e) {
    this.setData({ keyword: e.detail.value })
  },

  onSearchConfirm() {
    this.setData({
      wrongWords: [],
      page: 1,
      hasMore: true
    })
    this.loadWrongWords()
  },

  // 移除错词
  async removeWrongWord(e) {
    const { wordId, index } = e.currentTarget.dataset

    wx.showModal({
      title: '确认移除',
      content: '确定要将此单词从错词本中移除吗？',
      success: async (res) => {
        if (res.confirm) {
          try {
            // 调用移除接口
            await callFunction('updateFlashcard', {
              openid: this.data.openid,
              wordId,
              status: 'known'
            })

            // 从列表中移除
            const wrongWords = [...this.data.wrongWords]
            wrongWords.splice(index, 1)

            this.setData({
              wrongWords,
              total: this.data.total - 1
            })

            wx.showToast({ title: '已移除', icon: 'success' })
          } catch (err) {
            console.error('移除失败', err)
            wx.showToast({ title: '移除失败', icon: 'none' })
          }
        }
      }
    })
  },

  // 开始复习
  startReview() {
    if (this.data.wrongWords.length === 0) {
      wx.showToast({ title: '错词本为空', icon: 'none' })
      return
    }

    wx.navigateTo({
      url: `/pages/spelling/spelling?mode=review&words=${encodeURIComponent(JSON.stringify(this.data.wrongWords.map(w => w.wordId)))}`
    })
  },

  // 返回
  goBack() {
    wx.navigateBack()
  },

  onShareAppMessage() {
    return {
      title: 'Word Quiz - 错词复习',
      path: '/pages/wrong-words/wrong-words'
    }
  }
})
