// cloudfunctions/updateFlashcard/index.js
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
  const { wordId, status } = event // status: 'known' | 'unknown'
  const openid = event.openid || wxContext.OPENID

  try {
    const collectionName = await resolveCollectionName(event.collectionName, openid)
    const wordRes = await db.collection('vocabulary').doc(wordId).get()
    if (!wordRes.data) {
      return { success: false, message: '单词不存在' }
    }

    const wordData = wordRes.data

    const progressRes = await db.collection('user_progress').where({
      openid,
      wordId
    }).get()

    const progress = progressRes.data[0]
    let correctCount = progress ? progress.correctCount : 0
    let wrongCount = progress ? progress.wrongCount : 0
    let reviewCount = progress ? progress.reviewCount : 0

    reviewCount += 1

    let newStatus = 'learning'
    let nextReviewInterval = 1

    if (status === 'known') {
      correctCount += 1
      const intervals = [1, 3, 7, 15, 30]
      nextReviewInterval = intervals[Math.min(correctCount - 1, intervals.length - 1)]
      if (correctCount >= 3) newStatus = 'mastered'
    } else {
      correctCount = 0
      wrongCount += 1
      nextReviewInterval = 1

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

    const nextReviewDate = new Date()
    nextReviewDate.setDate(nextReviewDate.getDate() + nextReviewInterval)

    if (progress) {
      await db.collection('user_progress').doc(progress._id).update({
        data: {
          correctCount,
          wrongCount,
          reviewCount,
          status: newStatus,
          nextReviewAt: nextReviewDate.toISOString(),
          lastReviewAt: new Date().toISOString()
        }
      })
    } else {
      await db.collection('user_progress').add({
        data: {
          openid,
          wordId,
          correctCount,
          wrongCount,
          reviewCount,
          status: newStatus,
          nextReviewAt: nextReviewDate.toISOString(),
          lastReviewAt: new Date().toISOString()
        }
      })
    }

    const userRes = await db.collection('users').where({ openid }).get()
    if (userRes.data.length > 0) {
      const user = userRes.data[0]

      if (newStatus === 'mastered' && (!progress || progress.status !== 'mastered')) {
        await db.collection('users').doc(user._id).update({
          data: {
            masteredWords: _.inc(1)
          }
        })
      }

      const scoreChange = status === 'known' ? 3 : 0
      if (scoreChange > 0) {
        await db.collection('users').doc(user._id).update({
          data: {
            totalScore: _.inc(scoreChange)
          }
        })
      }
    }

    return {
      success: true,
      status: newStatus,
      correctCount,
      wrongCount,
      reviewCount,
      nextReviewIn: nextReviewInterval,
      nextReviewAt: nextReviewDate.toISOString(),
      message: status === 'known' ? `${nextReviewInterval}天后复习` : '已加入错词本'
    }

  } catch (err) {
    console.error('updateFlashcard error:', err)
    return {
      success: false,
      message: '更新失败',
      error: err.message
    }
  }
}
