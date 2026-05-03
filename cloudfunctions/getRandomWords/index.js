// cloudfunctions/getRandomWords/index.js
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
  const { count = 10, useCollectionSize = false } = event

  try {
    const collectionName = await resolveCollectionName(event)

    const totalRes = await db.collection('vocabulary')
      .where({
        isActive: true,
        collectionName
      })
      .count()
    const total = totalRes.total

    if (total === 0) {
      return {
        success: false,
        error: `No vocabulary found for collection: ${collectionName}`
      }
    }

    const desiredCount = useCollectionSize
      ? total
      : Math.max(1, Math.min(total, count))

    const queryLimit = Math.min(total, 500)
    const res = await db.collection('vocabulary')
      .where({
        isActive: true,
        collectionName
      })
      .limit(queryLimit)
      .get()

    const words = res.data
      .sort(() => Math.random() - 0.5)
      .slice(0, desiredCount)
      .map(word => ({
        _id: word._id,
        word: word.word,
        meaning: word.meaning,
        phonetic: word.phonetic || '',
        letters: (word.word || '').toUpperCase().split(''),
        collectionName
      }))

    return {
      success: true,
      list: words,
      collectionName
    }
  } catch (err) {
    console.error('getRandomWords error:', err)
    return {
      success: false,
      error: err.message || 'Failed to get random words'
    }
  }
}
