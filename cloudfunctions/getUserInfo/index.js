// cloudfunctions/getUserInfo/index.js
const cloud = require('wx-server-sdk')

const ENV = cloud.DYNAMIC_CURRENT_ENV || 'cloud1-5gtbigx9fbaf5be1'

cloud.init({ env: ENV })

const db = cloud.database({ env: ENV })
const DEFAULT_COLLECTION = 'default'

exports.main = async (event) => {
  let openid = event.openid

  if (!openid) {
    const wxContext = cloud.getWXContext()
    openid = wxContext.OPENID || ('demo_' + Date.now())
  }

  try {
    const userRes = await db.collection('users').where({ openid }).get()

    let user
    let isNewUser = false

    if (userRes.data.length > 0) {
      user = userRes.data[0]
      if (!user.activeCollectionName) {
        user.activeCollectionName = DEFAULT_COLLECTION
        await db.collection('users').doc(user._id).update({
          data: {
            activeCollectionName: DEFAULT_COLLECTION,
            updatedAt: new Date().toISOString()
          }
        })
      }
    } else {
      const newUser = {
        openid,
        nickName: '单词达人',
        avatarUrl: '',
        totalScore: 0,
        currentStreak: 0,
        maxStreak: 0,
        totalWords: 0,
        masteredWords: 0,
        activeCollectionName: DEFAULT_COLLECTION,
        lastStudyDate: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
      const res = await db.collection('users').add({ data: newUser })
      user = { ...newUser, _id: res.id || res._id }
      isNewUser = true
    }

    const totalWordsRes = await db.collection('user_progress').where({ openid }).count()
    const masteredWordsRes = await db.collection('user_progress').where({ openid, status: 'mastered' }).count()
    const wrongWordsRes = await db.collection('wrong_words').where({
      openid,
      isResolved: false,
      collectionName: user.activeCollectionName || DEFAULT_COLLECTION
    }).count()

    const stats = {
      totalWords: totalWordsRes.total || 0,
      masteredWords: masteredWordsRes.total || 0,
      wrongWords: wrongWordsRes.total || 0
    }

    return {
      openid: user.openid,
      nickname: user.nickName,
      avatarUrl: user.avatarUrl || '/assets/default-avatar.png',
      totalScore: user.totalScore || 0,
      currentStreak: user.currentStreak || 0,
      maxStreak: user.maxStreak || 0,
      totalWords: user.totalWords || 0,
      masteredWords: user.masteredWords || 0,
      activeCollectionName: user.activeCollectionName || DEFAULT_COLLECTION,
      stats,
      isNewUser,
      lastStudyDate: user.lastStudyDate
    }
  } catch (err) {
    console.error('getUserInfo error:', err)

    return {
      openid: 'demo_user',
      nickname: '游客',
      avatarUrl: '/assets/default-avatar.png',
      totalScore: 0,
      currentStreak: 0,
      maxStreak: 0,
      totalWords: 0,
      masteredWords: 0,
      activeCollectionName: DEFAULT_COLLECTION,
      stats: { totalWords: 0, masteredWords: 0, wrongWords: 0 },
      isNewUser: true,
      lastStudyDate: null
    }
  }
}
