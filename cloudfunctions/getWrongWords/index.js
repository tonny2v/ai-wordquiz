// cloudfunctions/getWrongWords/index.js
const cloud = require('wx-server-sdk')

const ENV = cloud.DYNAMIC_CURRENT_ENV || 'cloud1-5gtbigx9fbaf5be1'

cloud.init({ env: ENV })

const db = cloud.database({ env: ENV })
const DEFAULT_COLLECTION = 'default'

async function resolveCollectionName(event) {
  if (event.collectionName && String(event.collectionName).trim()) {
    return String(event.collectionName).trim()
  }

  const wxContext = cloud.getWXContext()
  const openid = event.openid || wxContext.OPENID
  if (!openid) return DEFAULT_COLLECTION

  const userRes = await db.collection('users').where({ openid }).limit(1).get()
  return userRes.data[0]?.activeCollectionName || DEFAULT_COLLECTION
}

exports.main = async (event) => {
  const { openid, page = 1, limit = 20, keyword = '' } = event

  try {
    const collectionName = await resolveCollectionName(event)
    let whereCondition = { openid, isResolved: false, collectionName }

    if (keyword) {
      const vocabRes = await db.collection('vocabulary').where({
        collectionName,
        word: db.RegExp({
          regexp: keyword,
          options: 'i'
        })
      }).field({ _id: true }).get()

      const wordIds = vocabRes.data.map(v => v._id)
      whereCondition.wordId = db.command.in(wordIds)
    }

    const countRes = await db.collection('wrong_words').where(whereCondition).count()

    const skip = (page - 1) * limit
    const listRes = await db.collection('wrong_words')
      .where(whereCondition)
      .orderBy('lastWrongAt', 'desc')
      .skip(skip)
      .limit(limit)
      .get()

    const wordIds = listRes.data.map(w => w.wordId)
    let wordDetails = {}

    if (wordIds.length > 0) {
      const vocabRes = await db.collection('vocabulary')
        .where({
          _id: db.command.in(wordIds),
          collectionName
        })
        .get()

      wordDetails = vocabRes.data.reduce((acc, word) => {
        acc[word._id] = word
        return acc
      }, {})
    }

    const wrongWords = listRes.data.map(item => ({
      _id: item._id,
      wrongCount: item.wrongCount,
      lastWrongAt: item.lastWrongAt,
      isResolved: item.isResolved,
      word: wordDetails[item.wordId]?.word || item.word || '',
      meaning: wordDetails[item.wordId]?.meaning || item.meaning || '',
      phonetic: wordDetails[item.wordId]?.phonetic || '',
      difficulty: wordDetails[item.wordId]?.difficulty || 1
    }))

    return {
      success: true,
      list: wrongWords,
      total: countRes.total,
      page,
      limit,
      hasMore: skip + listRes.data.length < countRes.total,
      collectionName
    }

  } catch (err) {
    console.error('getWrongWords error:', err)
    return {
      success: false,
      message: '获取错词列表失败',
      error: err.message
    }
  }
}

exports.removeWrongWord = async (event) => {
  const { openid, wordId } = event

  try {
    const collectionName = await resolveCollectionName(event)

    await db.collection('wrong_words').where({
      openid,
      wordId,
      collectionName
    }).update({
      data: {
        isResolved: true
      }
    })

    return {
      success: true,
      message: '错词已移除'
    }
  } catch (err) {
    console.error('removeWrongWord error:', err)
    return {
      success: false,
      message: '移除失败',
      error: err.message
    }
  }
}
