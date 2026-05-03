const cloud = require('wx-server-sdk')

const ENV = cloud.DYNAMIC_CURRENT_ENV || 'cloud1-5gtbigx9fbaf5be1'

cloud.init({ env: ENV })

const db = cloud.database({ env: ENV })

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const openid = event.openid || wxContext.OPENID
  const collectionName = String(event.collectionName || '').trim()

  if (!collectionName) {
    return { success: false, message: 'collectionName is required' }
  }

  try {
    const userRes = await db.collection('users').where({ openid }).limit(1).get()
    if (userRes.data.length === 0) {
      return { success: false, message: 'User not found' }
    }

    await db.collection('users').doc(userRes.data[0]._id).update({
      data: {
        activeCollectionName: collectionName,
        updatedAt: new Date().toISOString()
      }
    })

    return {
      success: true,
      activeCollectionName: collectionName
    }
  } catch (err) {
    console.error('setActiveVocabularyCollection error:', err)
    return {
      success: false,
      message: 'Set active collection failed',
      error: err.message
    }
  }
}
