const cloud = require('wx-server-sdk')

const ENV = cloud.DYNAMIC_CURRENT_ENV || 'cloud1-5gtbigx9fbaf5be1'

cloud.init({ env: ENV })

const db = cloud.database({ env: ENV })
const DEFAULT_COLLECTION = 'default'

function toMapByName(items) {
  const map = {}
  for (const item of items) {
    if (!item.collectionName) continue
    map[item.collectionName] = item
  }
  return map
}

async function buildCountMapFromVocabulary(limit = 5000) {
  const res = await db.collection('vocabulary')
    .where({ isActive: true })
    .field({ collectionName: true })
    .limit(limit)
    .get()

  const countMap = {}
  for (const item of res.data || []) {
    const name = item.collectionName || DEFAULT_COLLECTION
    countMap[name] = (countMap[name] || 0) + 1
  }
  return countMap
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const openid = event.openid || wxContext.OPENID || 'system'
  const recount = event.recount === true

  try {
    const userRes = await db.collection('users').where({ openid }).limit(1).get()
    const activeCollectionName = userRes.data[0]?.activeCollectionName || DEFAULT_COLLECTION

    const ownRes = await db.collection('vocabulary_collections').where({ ownerOpenid: openid }).get()
    const publicRes = await db.collection('vocabulary_collections').where({ isPublic: true }).get()

    const dedup = {
      ...toMapByName(ownRes.data || []),
      ...toMapByName(publicRes.data || [])
    }

    const countMap = await buildCountMapFromVocabulary()
    for (const [name, count] of Object.entries(countMap)) {
      if (!dedup[name]) {
        dedup[name] = {
          collectionName: name,
          displayName: name,
          wordCount: count,
          ownerOpenid: 'system',
          isPublic: true
        }
      } else if (recount) {
        dedup[name].wordCount = count
      }
    }

    if (!dedup[DEFAULT_COLLECTION]) {
      dedup[DEFAULT_COLLECTION] = {
        collectionName: DEFAULT_COLLECTION,
        displayName: 'default',
        wordCount: 0,
        ownerOpenid: 'system',
        isPublic: true
      }
    }

    const collections = Object.values(dedup)
      .sort((a, b) => String(a.displayName || a.collectionName).localeCompare(String(b.displayName || b.collectionName)))
      .map(item => ({
        collectionName: item.collectionName,
        displayName: item.displayName || item.collectionName,
        wordCount: item.wordCount || 0,
        isPublic: !!item.isPublic,
        isActive: item.collectionName === activeCollectionName
      }))

    return {
      success: true,
      activeCollectionName,
      collections
    }
  } catch (err) {
    console.error('listVocabularyCollections error:', err)
    return {
      success: false,
      message: 'List failed',
      error: err.message
    }
  }
}
