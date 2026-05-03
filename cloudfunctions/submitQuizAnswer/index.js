// cloudfunctions/submitQuizAnswer/index.js
const cloud = require('wx-server-sdk')

const ENV = cloud.DYNAMIC_CURRENT_ENV || 'cloud1-5gtbigx9fbaf5be1'

cloud.init({ env: ENV })
const db = cloud.database({ env: ENV })
const _ = db.command
const DEFAULT_COLLECTION = 'default'

async function resolveCollectionName(eventCollectionName, openid) {
  if (eventCollectionName && String(eventCollectionName).trim()) {
    return String(eventCollectionName).trim()
  }

  const userRes = await db.collection('users').where({ openid }).limit(1).get()
  return userRes.data[0]?.activeCollectionName || DEFAULT_COLLECTION
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const { wordId, selectedOption, mode } = event
  const openid = event.openid || wxContext.OPENID

  try {
    const collectionName = await resolveCollectionName(event.collectionName, openid)
    const wordRes = await db.collection('vocabulary').doc(wordId).get()
    const word = wordRes.data

    const isCorrect = selectedOption === 'A'

    let scoreChange = 0
    let addToWrongWords = false

    if (isCorrect) {
      scoreChange = 10
      await updateUserProgress(openid, wordId, true)
    } else {
      scoreChange = -5
      await addToWrongWords(openid, wordId, collectionName)
      addToWrongWords = true
    }

    if (mode === 'daily') {
      await updateDailyChallenge(openid, isCorrect, scoreChange, collectionName)
    }

    await db.collection('users').where({ openid }).update({
      data: {
        totalScore: _.inc(scoreChange),
        updatedAt: new Date()
      }
    })

    const userRes = await db.collection('users').where({ openid }).get()
    const user = userRes.data[0] || {}

    return {
      isCorrect,
      correctAnswer: 'A',
      meaning: word.meaning,
      scoreChange,
      newStreak: user.currentStreak || 0,
      addToWrongWords
    }
  } catch (err) {
    console.error('submitQuizAnswer error:', err)
    throw err
  }
}

async function updateUserProgress(openid, wordId, isCorrect) {
  const progressRes = await db.collection('user_progress').where({
    openid,
    wordId
  }).get()

  const now = new Date()

  if (progressRes.data.length === 0) {
    await db.collection('user_progress').add({
      data: {
        openid,
        wordId,
        correctCount: isCorrect ? 1 : 0,
        wrongCount: isCorrect ? 0 : 1,
        reviewCount: 1,
        status: 'learning',
        lastReviewAt: now,
        createdAt: now
      }
    })
  } else {
    const progress = progressRes.data[0]
    const newStatus = progress.correctCount + 1 >= 5 ? 'mastered' : 'learning'

    await db.collection('user_progress').doc(progress._id).update({
      data: {
        correctCount: _.inc(isCorrect ? 1 : 0),
        wrongCount: _.inc(isCorrect ? 0 : 1),
        reviewCount: _.inc(1),
        status: newStatus,
        lastReviewAt: now
      }
    })
  }
}

async function addToWrongWords(openid, wordId, collectionName) {
  const existingRes = await db.collection('wrong_words').where({
    openid,
    wordId,
    collectionName
  }).get()

  const now = new Date()

  if (existingRes.data.length === 0) {
    await db.collection('wrong_words').add({
      data: {
        openid,
        wordId,
        collectionName,
        wrongCount: 1,
        lastWrongAt: now,
        isResolved: false,
        createdAt: now
      }
    })
  } else {
    await db.collection('wrong_words').doc(existingRes.data[0]._id).update({
      data: {
        wrongCount: _.inc(1),
        lastWrongAt: now
      }
    })
  }
}

async function updateDailyChallenge(openid, isCorrect, scoreChange, collectionName) {
  const today = new Date().toISOString().split('T')[0]

  const res = await db.collection('daily_challenges').where({
    openid,
    date: today,
    collectionName
  }).get()

  if (res.data.length === 0) {
    await db.collection('daily_challenges').add({
      data: {
        openid,
        date: today,
        collectionName,
        newWords: 0,
        reviewWords: 0,
        correctCount: isCorrect ? 1 : 0,
        totalCount: 1,
        score: scoreChange,
        isCompleted: false,
        createdAt: new Date()
      }
    })
  } else {
    await db.collection('daily_challenges').doc(res.data[0]._id).update({
      data: {
        correctCount: _.inc(isCorrect ? 1 : 0),
        totalCount: _.inc(1),
        score: _.inc(scoreChange)
      }
    })
  }
}
