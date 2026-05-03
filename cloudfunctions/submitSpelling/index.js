// cloudfunctions/submitSpelling/index.js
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
  const { wordId, userInput, useHint = false } = event
  const openid = event.openid || wxContext.OPENID

  try {
    const collectionName = await resolveCollectionName(event.collectionName, openid)
    const wordRes = await db.collection('vocabulary').doc(wordId).get()
    if (!wordRes.data) {
      return { success: false, message: '单词不存在' }
    }

    const wordData = wordRes.data
    const correctWord = String(wordData.word || '').toLowerCase()
    const userInputLower = String(userInput || '').toLowerCase().trim()
    const isCorrect = userInputLower === correctWord

    let scoreChange = 0
    if (isCorrect) {
      scoreChange = 10
      if (useHint) scoreChange -= 5
      scoreChange += (wordData.difficulty || 1) * 2
    }

    const progressRes = await db.collection('user_progress').where({
      openid,
      wordId
    }).get()

    let newStatus = 'learning'
    let correctCount = 0
    let wrongCount = 0

    if (progressRes.data.length > 0) {
      const progress = progressRes.data[0]
      correctCount = progress.correctCount || 0
      wrongCount = progress.wrongCount || 0

      if (isCorrect) {
        correctCount += 1
        if (correctCount >= 3) newStatus = 'mastered'
      } else {
        wrongCount += 1
        correctCount = 0
      }

      await db.collection('user_progress').doc(progress._id).update({
        data: {
          correctCount,
          wrongCount,
          status: newStatus,
          lastReviewAt: new Date().toISOString()
        }
      })
    } else {
      if (isCorrect) {
        correctCount = 1
      } else {
        wrongCount = 1
      }

      await db.collection('user_progress').add({
        data: {
          openid,
          wordId,
          correctCount,
          wrongCount,
          reviewCount: 1,
          status: newStatus,
          nextReviewAt: new Date().toISOString()
        }
      })
    }

    const userRes = await db.collection('users').where({ openid }).get()

    if (userRes.data.length > 0) {
      const user = userRes.data[0]

      if (isCorrect) {
        await db.collection('users').doc(user._id).update({
          data: {
            totalScore: _.inc(scoreChange),
            masteredWords: newStatus === 'mastered' ? _.inc(1) : user.masteredWords
          }
        })
      } else {
        await db.collection('users').doc(user._id).update({
          data: {
            totalWords: _.inc(1)
          }
        })
      }
    }

    if (!isCorrect) {
      const wrongRes = await db.collection('wrong_words').where({
        openid,
        wordId,
        collectionName
      }).get()

      if (wrongRes.data.length > 0) {
        await db.collection('wrong_words').doc(wrongRes.data[0]._id).update({
          data: {
            wrongCount: _.inc(1),
            lastWrongAt: new Date().toISOString()
          }
        })
      } else {
        await db.collection('wrong_words').add({
          data: {
            openid,
            wordId,
            collectionName,
            word: wordData.word,
            meaning: wordData.meaning,
            wrongCount: 1,
            lastWrongAt: new Date().toISOString(),
            isResolved: false
          }
        })
      }
    }

    const today = new Date().toISOString().split('T')[0]
    const challengeRes = await db.collection('daily_challenges').where({
      openid,
      date: today,
      collectionName
    }).get()

    if (challengeRes.data.length > 0) {
      const challenge = challengeRes.data[0]
      await db.collection('daily_challenges').doc(challenge._id).update({
        data: {
          correctCount: isCorrect ? _.inc(1) : challenge.correctCount,
          totalCount: _.inc(1),
          score: _.inc(scoreChange)
        }
      })
    }

    return {
      success: true,
      isCorrect,
      correctWord: wordData.word,
      userInput,
      scoreChange,
      newStatus,
      message: isCorrect ? '拼写正确！' : `拼写错误，正确答案是：${wordData.word}`
    }

  } catch (err) {
    console.error('submitSpelling error:', err)
    return {
      success: false,
      message: '提交失败',
      error: err.message
    }
  }
}
