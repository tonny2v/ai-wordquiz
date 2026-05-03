// cloudfunctions/getDailyChallenge/index.js
const cloud = require('wx-server-sdk')

const ENV = cloud.DYNAMIC_CURRENT_ENV || 'cloud1-5gtbigx9fbaf5be1'

cloud.init({ env: ENV })

const db = cloud.database({ env: ENV })
const _ = db.command

const DAILY_NEW_WORD_COUNT = 15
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
  const wxContext = cloud.getWXContext()
  const openid = event.openid || wxContext.OPENID

  try {
    const collectionName = await resolveCollectionName(event)
    const today = new Date().toISOString().split('T')[0] // YYYY-MM-DD

    // Try to get today's challenge
    const dailyRes = await db.collection('daily_challenges').where({
      openid,
      date: today,
      collectionName
    }).get()

    let todayProgress = {
      newWords: 0,
      reviewWords: 0,
      correctCount: 0,
      totalCount: 0
    }

    const vocabularyCountRes = await db.collection('vocabulary').where({
      isActive: true,
      collectionName
    }).count()
    const desiredNewWords = Math.max(1, event.newWordCount || vocabularyCountRes.total || DAILY_NEW_WORD_COUNT)

    const vocabularyRes = await db.collection('vocabulary')
      .where({ isActive: true, collectionName })
      .limit(desiredNewWords)
      .get()

    const newWords = vocabularyRes.data.map(word => ({
      wordId: word._id,
      word: word.word,
      phonetic: word.phonetic || '',
      meaning: word.meaning,
      example: word.example,
      translation: word.translation,
      partOfSpeech: word.partOfSpeech,
      difficulty: word.difficulty,
      audioUrl: word.audioUrl,
      collectionName
    }))

    // Get review words
    const reviewWords = await getReviewWords(openid, 10, collectionName)

    const existingChallenge = dailyRes.data[0]
    if (existingChallenge) {
      const updated = {
        newWords: newWords.length,
        reviewWords: reviewWords.length,
        totalCount: newWords.length + reviewWords.length,
        updatedAt: new Date().toISOString()
      }
      await db.collection('daily_challenges').doc(existingChallenge._id).update({ data: updated })
      todayProgress = {
        newWords: updated.newWords,
        reviewWords: updated.reviewWords,
        correctCount: existingChallenge.correctCount || 0,
        totalCount: updated.totalCount
      }
    } else {
      todayProgress = {
        newWords: newWords.length,
        reviewWords: reviewWords.length,
        correctCount: 0,
        totalCount: newWords.length + reviewWords.length
      }
    }

    return {
      date: today,
      newWords,
      reviewWords,
      todayProgress,
      collectionName
    }
  } catch (err) {
    console.error('getDailyChallenge error:', err)

    return {
      date: new Date().toISOString().split('T')[0],
      newWords: [],
      reviewWords: [],
      todayProgress: {
        newWords: 0,
        reviewWords: 0,
        correctCount: 0,
        totalCount: 0
      }
    }
  }
}

async function getReviewWords(openid, count, collectionName) {
  try {
    const now = new Date()
    const reviewRes = await db.collection('user_progress')
      .where({
        openid,
        nextReviewAt: _.lte(now.toISOString())
      })
      .limit(count)
      .get()

    const wordIds = reviewRes.data.map(p => p.wordId)

    if (wordIds.length === 0) return []

    const wordsRes = await db.collection('vocabulary')
      .where({
        _id: _.in(wordIds),
        collectionName
      })
      .get()

    return wordsRes.data.map(word => ({
      wordId: word._id,
      word: word.word,
      phonetic: word.phonetic || '',
      meaning: word.meaning,
      example: word.example,
      translation: word.translation,
      collectionName
    }))
  } catch (err) {
    console.error('getReviewWords error:', err)
    return []
  }
}
