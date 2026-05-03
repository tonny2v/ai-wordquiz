// cloudfunctions/getVocabulary/index.js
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

function matchesKeyword(item, keyword) {
  if (!keyword) return true
  const lower = String(keyword).toLowerCase()
  const word = String(item.word || '').toLowerCase()
  const meaning = String(item.meaning || '').toLowerCase()
  return word.includes(lower) || meaning.includes(lower)
}

/**
 * 搜索单词
 * - 支持按单词、释义搜索
 * - 支持按难度、分类筛选
 * - 支持分页
 */
exports.main = async (event) => {
  const { keyword = '', category = '', difficulty = '', page = 1, limit = 20 } = event

  try {
    const collectionName = await resolveCollectionName(event)

    const whereCondition = {
      isActive: true,
      collectionName
    }

    if (category) {
      whereCondition.category = category
    }

    if (difficulty !== '' && difficulty !== undefined) {
      whereCondition.difficulty = parseInt(difficulty)
    }

    const baseRes = await db.collection('vocabulary')
      .where(whereCondition)
      .orderBy('difficulty', 'asc')
      .orderBy('word', 'asc')
      .limit(500)
      .get()

    const filtered = baseRes.data.filter(item => matchesKeyword(item, keyword))

    const skip = (page - 1) * limit
    const list = filtered.slice(skip, skip + limit)

    return {
      success: true,
      list,
      total: filtered.length,
      page,
      limit,
      hasMore: skip + list.length < filtered.length,
      collectionName
    }

  } catch (err) {
    console.error('getVocabulary error:', err)
    return {
      success: false,
      message: '搜索单词失败',
      error: err.message
    }
  }
}

/**
 * 获取随机单词（用于练习模式）
 */
exports.getRandomWords = async (event) => {
  const { count = 10, exclude = [], difficulty = '' } = event

  try {
    const collectionName = await resolveCollectionName(event)

    const whereCondition = {
      isActive: true,
      collectionName
    }

    if (exclude.length > 0) {
      whereCondition._id = db.command.nin(exclude)
    }

    if (difficulty !== '' && difficulty !== undefined) {
      whereCondition.difficulty = parseInt(difficulty)
    }

    const countRes = await db.collection('vocabulary').where(whereCondition).count()
    const total = countRes.total

    if (total === 0) {
      return {
        success: true,
        list: [],
        message: '没有更多单词了',
        collectionName
      }
    }

    const res = await db.collection('vocabulary')
      .where(whereCondition)
      .limit(Math.min(total, 500))
      .get()

    const list = res.data
      .sort(() => Math.random() - 0.5)
      .slice(0, count)

    return {
      success: true,
      list,
      total,
      collectionName
    }

  } catch (err) {
    console.error('getRandomWords error:', err)
    return {
      success: false,
      message: '获取随机单词失败',
      error: err.message
    }
  }
}

/**
 * 获取单词详情
 */
exports.getWordDetail = async (event) => {
  const { wordId } = event

  try {
    const collectionName = await resolveCollectionName(event)
    const res = await db.collection('vocabulary').doc(wordId).get()

    if (!res.data) {
      return {
        success: false,
        message: '单词不存在'
      }
    }

    const synonymsRes = await db.collection('vocabulary')
      .where({
        _id: db.command.neq(wordId),
        category: res.data.category,
        difficulty: db.command.gte(res.data.difficulty - 1).and(db.command.lte(res.data.difficulty + 1)),
        isActive: true,
        collectionName
      })
      .limit(5)
      .get()

    return {
      success: true,
      word: res.data,
      synonyms: synonymsRes.data,
      collectionName
    }

  } catch (err) {
    console.error('getWordDetail error:', err)
    return {
      success: false,
      message: '获取单词详情失败',
      error: err.message
    }
  }
}
