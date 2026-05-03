const { callFunction } = require('../../utils/cloud.js')

function parseImportWords(rawText) {
  const text = String(rawText || '').trim()
  if (!text) {
    throw new Error('请输入词汇数据')
  }

  try {
    const parsed = JSON.parse(text)
    if (Array.isArray(parsed)) return { type: 'singleWords', words: parsed }
    if (parsed && Array.isArray(parsed.words)) return { type: 'singleWords', words: parsed.words }
    if (parsed && Array.isArray(parsed.collections)) return { type: 'multiCollections', collections: parsed.collections }
    throw new Error('JSON 格式应为数组、{words:[]} 或 {collections:[...]}')
  } catch (jsonErr) {
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    if (lines.length === 0) {
      throw new Error('未找到可导入数据')
    }

    const items = []
    for (const line of lines) {
      try {
        items.push(JSON.parse(line))
      } catch (err) {
        throw new Error('无法解析数据，请使用 JSON 数组或 NDJSON')
      }
    }
    return { type: 'singleWords', words: items }
  }
}

Page({
  data: {
    collections: [],
    activeCollectionName: 'default',
    importCollectionName: '',
    importText: '',
    overwrite: false,
    loading: false,
    importing: false
  },

  onLoad() {
    this.loadCollections()
  },

  onPullDownRefresh() {
    this.loadCollections().finally(() => wx.stopPullDownRefresh())
  },

  async loadCollections(options = {}) {
    try {
      this.setData({ loading: true })
      const res = await callFunction('listVocabularyCollections', options)

      if (!res || !res.success) {
        throw new Error(res?.message || '加载失败')
      }

      this.setData({
        collections: res.collections || [],
        activeCollectionName: res.activeCollectionName || 'default',
        loading: false
      })
    } catch (err) {
      console.error('loadCollections error:', err)
      this.setData({ loading: false })
      wx.showToast({ title: '加载词库失败', icon: 'none' })
    }
  },

  onCollectionNameInput(e) {
    this.setData({ importCollectionName: e.detail.value })
  },

  onImportTextInput(e) {
    this.setData({ importText: e.detail.value })
  },

  onOverwriteChange(e) {
    this.setData({ overwrite: !!e.detail.value })
  },

  async setActiveCollection(e) {
    const collectionName = e.currentTarget.dataset.name
    if (!collectionName || collectionName === this.data.activeCollectionName) {
      return
    }

    try {
      wx.showLoading({ title: '切换中...' })
      const res = await callFunction('setActiveVocabularyCollection', { collectionName })
      wx.hideLoading()

      if (!res || !res.success) {
        throw new Error(res?.message || '切换失败')
      }

      const app = getApp()
      app.globalData = app.globalData || {}
      app.globalData.vocabularyCollection = collectionName

      await this.loadCollections({ recount: true })
      wx.showToast({ title: '已切换词库', icon: 'success' })
    } catch (err) {
      wx.hideLoading()
      console.error('setActiveCollection error:', err)
      wx.showToast({ title: '切换失败', icon: 'none' })
    }
  },

  async importCollection() {
    const collectionName = String(this.data.importCollectionName || '').trim()

    let parsed
    try {
      parsed = parseImportWords(this.data.importText)
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' })
      return
    }

    if (parsed.type !== 'multiCollections' && !collectionName) {
      wx.showToast({ title: '请输入词库名称', icon: 'none' })
      return
    }

    try {
      this.setData({ importing: true })
      wx.showLoading({ title: '导入中...' })

      const payload = {
        overwrite: this.data.overwrite,
        setActive: true
      }

      if (parsed.type === 'multiCollections') {
        payload.collections = parsed.collections
      } else {
        payload.collectionName = collectionName
        payload.words = parsed.words
      }

      const res = await callFunction('importVocabularyCollection', payload)

      wx.hideLoading()
      this.setData({ importing: false })

      if (!res || !res.success) {
        throw new Error(res?.message || '导入失败')
      }

      const importedFirst = res.results && res.results[0] ? res.results[0].collectionName : collectionName
      const app = getApp()
      app.globalData = app.globalData || {}
      app.globalData.vocabularyCollection = importedFirst || 'default'

      this.setData({
        activeCollectionName: importedFirst || 'default',
        importText: ''
      })

      await this.loadCollections()
      wx.showToast({ title: `已导入 ${res.importedWordCount || 0} 个`, icon: 'success' })
    } catch (err) {
      wx.hideLoading()
      this.setData({ importing: false })
      console.error('importCollection error:', err)
      wx.showToast({ title: err.message || '导入失败', icon: 'none' })
    }
  }
})
