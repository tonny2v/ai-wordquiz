const { callFunction } = require('../../utils/cloud.js')
const API_KEY_STORAGE = 'story_vocab_api_key'
const BASE_URL_STORAGE = 'story_vocab_base_url'
const MODEL_STORAGE = 'story_vocab_model'
const REMEMBER_KEY_STORAGE = 'story_vocab_remember_key'
let localAIConfig = {}

try {
  localAIConfig = require('../../utils/ai.local.js')
} catch (err) {
  localAIConfig = {}
}

function parseImportWords(rawText) {
  const text = String(rawText || '').trim()
  if (!text) {
    throw new Error('请输入词汇数据')
  }

  const parsed = JSON.parse(text)
  if (Array.isArray(parsed)) return { type: 'singleWords', words: parsed }
  if (parsed && Array.isArray(parsed.words)) return { type: 'singleWords', words: parsed.words }
  if (parsed && Array.isArray(parsed.collections)) return { type: 'multiCollections', collections: parsed.collections }
  throw new Error('JSON 格式应为数组、{words:[]} 或 {collections:[...]}')
}

function stripCodeFence(text) {
  const trimmed = String(text || '').trim()
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return match ? match[1] : trimmed
}

function normalizeWords(words) {
  return (Array.isArray(words) ? words : [])
    .map(item => ({
      word: String(item.word || '').trim().toLowerCase(),
      meaning: String(item.meaning || '').trim(),
      phonetic: String(item.phonetic || '').trim(),
      example: String(item.example || '').trim(),
      translation: String(item.translation || '').trim(),
      partOfSpeech: String(item.partOfSpeech || '').trim(),
      difficulty: Math.max(1, Math.min(5, Number(item.difficulty || 3))),
      category: String(item.category || 'story').trim() || 'story',
      isActive: item.isActive !== false
    }))
    .filter(item => item.word && item.meaning)
}

function pickWordsFromPayload(payload) {
  if (!payload || typeof payload !== 'object') return []
  if (Array.isArray(payload.collections) && payload.collections[0]) {
    const first = payload.collections[0]
    if (Array.isArray(first.words)) return first.words
    if (Array.isArray(first.items)) return first.items
    if (Array.isArray(first.vocabulary)) return first.vocabulary
  }
  if (Array.isArray(payload.words)) return payload.words
  if (Array.isArray(payload.items)) return payload.items
  if (Array.isArray(payload.vocabulary)) return payload.vocabulary
  return []
}

function remapWordFields(item) {
  return {
    word: item.word || item.term || item.lemma || item.expression || item.phrase || '',
    meaning: item.meaning || item.definition || item.cn || item.chinese || item.translation || '',
    phonetic: item.phonetic || item.pronunciation || '',
    example: item.example || item.exampleSentence || item.sentence || '',
    translation: item.translation || item.exampleTranslation || item.cnExample || '',
    partOfSpeech: item.partOfSpeech || item.pos || '',
    difficulty: item.difficulty || item.level || 3,
    category: item.category || 'story',
    isActive: item.isActive !== false
  }
}

Page({
  data: {
    collectionName: '',
    storyText: '',
    wordCount: 30,
    wordCountEdited: false,
    extraPrompt: '',
    apiKey: '',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    rememberKey: false,
    generatedJson: '',
    overwrite: false,
    generating: false,
    importing: false
  },

  onLoad() {
    const rememberKey = !!wx.getStorageSync(REMEMBER_KEY_STORAGE)
    const storedApiKey = wx.getStorageSync(API_KEY_STORAGE) || ''
    const apiKey = rememberKey ? (storedApiKey || localAIConfig.apiKey || '') : (localAIConfig.apiKey || '')
    const baseUrl = wx.getStorageSync(BASE_URL_STORAGE) || localAIConfig.baseUrl || this.data.baseUrl
    const model = wx.getStorageSync(MODEL_STORAGE) || localAIConfig.model || this.data.model
    this.setData({
      rememberKey,
      apiKey,
      baseUrl,
      model
    })
  },

  onCollectionNameInput(e) {
    this.setData({ collectionName: e.detail.value })
  },

  onStoryTextInput(e) {
    this.setData({ storyText: e.detail.value })
  },

  onWordCountInput(e) {
    const num = Number(e.detail.value || '')
    const safe = Number.isFinite(num) && num > 0 ? num : ''
    this.setData({ wordCount: safe, wordCountEdited: !!safe })
  },

  onExtraPromptInput(e) {
    this.setData({ extraPrompt: e.detail.value })
  },

  onApiKeyInput(e) {
    this.setData({ apiKey: e.detail.value })
  },

  onBaseUrlInput(e) {
    this.setData({ baseUrl: e.detail.value })
  },

  onModelInput(e) {
    this.setData({ model: e.detail.value })
  },

  onRememberKeyChange(e) {
    const rememberKey = !!e.detail.value
    this.setData({ rememberKey })
    wx.setStorageSync(REMEMBER_KEY_STORAGE, rememberKey)
    if (!rememberKey) {
      wx.removeStorageSync(API_KEY_STORAGE)
    }
  },

  onGeneratedJsonInput(e) {
    this.setData({ generatedJson: e.detail.value })
  },

  onOverwriteChange(e) {
    this.setData({ overwrite: !!e.detail.value })
  },

  async requestAIWords(storyText, collectionName, desiredCount) {
    const apiKey = String(this.data.apiKey || '').trim()
    const baseUrl = String(this.data.baseUrl || '').trim().replace(/\/+$/, '')
    const model = String(this.data.model || 'qwen-plus').trim()

    if (!apiKey) {
      throw new Error('请输入 API Key')
    }
    if (!baseUrl) {
      throw new Error('请输入 Base URL')
    }

    wx.setStorageSync(BASE_URL_STORAGE, baseUrl)
    wx.setStorageSync(MODEL_STORAGE, model)
    if (this.data.rememberKey) {
      wx.setStorageSync(API_KEY_STORAGE, apiKey)
    }

    const extraPrompt = String(this.data.extraPrompt || '').trim()
    const prompt = [
      `Words beyond the 2000-word level are preferred. Return at least ${desiredCount} vocabulary entries and align with story richness.`,
      'Follow this JSON example:',
      '{"collections":[{"collectionName":"' + collectionName + '","words":[{"word":"","meaning":"","phonetic":"","example":"","translation":"","partOfSpeech":"","difficulty":3,"category":"story","isActive":true}]}]}',
      '',
      'Requirements:',
      '- Focus on vocabulary richer than most primary-school learners know.',
      '- Only include words/phrases that appear verbatim in the provided story text.',
      '- Output exactly JSON, no markdown.',
      '- Make sure the returned schema matches the example above.',
      '- The collectionName must be "' + collectionName + '".',
      extraPrompt ? `- Extra user requirement: ${extraPrompt}` : '',
      '',
      'Story:',
      storyText
    ]
      .filter(Boolean)
      .join('\n')

    return new Promise((resolve, reject) => {
      wx.request({
        url: `${baseUrl}/chat/completions`,
        method: 'POST',
        timeout: 60000,
        header: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        data: {
          model,
          temperature: 0.2,
          messages: [
            { role: 'system', content: 'You are an English vocabulary extraction assistant. Output JSON only.' },
            { role: 'user', content: prompt }
          ]
        },
        success: (res) => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            const apiMsg = res.data?.error?.message || res.data?.message || ''
            reject(new Error(`AI 请求失败: HTTP ${res.statusCode}${apiMsg ? ` - ${apiMsg}` : ''}`))
            return
          }
          try {
            const content = res.data?.choices?.[0]?.message?.content
            if (!content) {
              throw new Error('AI 返回内容为空')
            }

            let parsed
            try {
              parsed = JSON.parse(stripCodeFence(content))
            } catch (jsonErr) {
              // Try to recover JSON block from mixed text
              const raw = String(content)
              const start = raw.indexOf('{')
              const end = raw.lastIndexOf('}')
              if (start >= 0 && end > start) {
                parsed = JSON.parse(raw.slice(start, end + 1))
              } else {
                throw jsonErr
              }
            }

            const rawWords = pickWordsFromPayload(parsed)
            const words = normalizeWords(rawWords.map(remapWordFields))
            if (!words.length) {
              console.warn('AI raw content (first 600 chars):', String(content).slice(0, 600))
              throw new Error('AI 返回格式可解析，但未包含可用词条')
            }
            resolve({
              collections: [
                {
                  collectionName,
                  words
                }
              ]
            })
          } catch (err) {
            reject(new Error(`解析 AI 返回失败: ${err.message}`))
          }
        },
        fail: (err) => {
          const msg = String(err?.errMsg || '网络请求失败')
          if (/url not in domain list|合法域名|SSL|TLS|certificate/i.test(msg)) {
            reject(new Error('请求被小程序网络策略拦截：请在小程序后台配置 request 合法域名 dashscope.aliyuncs.com，并确保 HTTPS/TLS 可用'))
            return
          }
          reject(new Error(msg))
        }
      })
    })
  },

  async generateWords() {
    const storyText = String(this.data.storyText || '').trim()
    const collectionName = String(this.data.collectionName || '').trim()

    if (!collectionName) {
      wx.showToast({ title: '请输入词库名称', icon: 'none' })
      return
    }
    if (!storyText) {
      wx.showToast({ title: '请输入英文故事内容', icon: 'none' })
      return
    }

    try {
      const storyLength = storyText.length
      const baseCount = Math.max(10, Math.min(80, Math.floor(storyLength / 60)))
      const requested =
        this.data.wordCountEdited && Number.isFinite(Number(this.data.wordCount)) && Number(this.data.wordCount) > 0
          ? Number(this.data.wordCount)
          : baseCount
      const normalizedCount = Math.max(10, Math.min(80, requested))

      this.setData({ generating: true })
      const payload = await this.requestAIWords(storyText, collectionName, normalizedCount)
      const words = payload.collections[0].words
      if (!words.length) {
        throw new Error('AI 未提取到有效词')
      }

      this.setData({
        generatedJson: JSON.stringify(payload, null, 2),
        generating: false
      })
      wx.showToast({ title: `AI 已生成 ${words.length} 词`, icon: 'success' })
    } catch (err) {
      this.setData({ generating: false })
      console.error('generateWords error:', err)
      wx.showModal({
        title: 'AI 生成失败',
        content: String(err && err.message ? err.message : '未知错误'),
        showCancel: false
      })
    }
  },

  async importGenerated() {
    let parsed
    try {
      parsed = parseImportWords(this.data.generatedJson)
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' })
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
        payload.collectionName = String(this.data.collectionName || '').trim() || 'story-generated'
        payload.words = parsed.words
      }

      const res = await callFunction('importVocabularyCollection', payload)
      wx.hideLoading()
      this.setData({ importing: false })

      if (!res || !res.success) {
        throw new Error(res?.message || '导入失败')
      }

      const importedFirst = res.results && res.results[0] ? res.results[0].collectionName : payload.collectionName
      const app = getApp()
      app.globalData = app.globalData || {}
      app.globalData.vocabularyCollection = importedFirst || 'default'

      wx.showToast({ title: `已导入 ${res.importedWordCount || 0} 个`, icon: 'success' })
    } catch (err) {
      wx.hideLoading()
      this.setData({ importing: false })
      wx.showToast({ title: err.message || '导入失败', icon: 'none' })
    }
  }
})
