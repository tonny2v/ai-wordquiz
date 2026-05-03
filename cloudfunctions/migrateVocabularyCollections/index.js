const cloud = require('wx-server-sdk')

const ENV = cloud.DYNAMIC_CURRENT_ENV || 'cloud1-5gtbigx9fbaf5be1'

cloud.init({ env: ENV })

const db = cloud.database({ env: ENV })
const DEFAULT_COLLECTION = 'default'

function normalizeName(name) {
  return String(name || '').trim()
    .toLowerCase()
    .replace(/[^a-z0-9\-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function resolveCollectionNameByStrategy(word, strategy, defaultCollectionName, sourceField) {
  if (word.collectionName) return normalizeName(word.collectionName) || defaultCollectionName

  if (strategy === 'byCategory') {
    const cat = normalizeName(word.category)
    return cat || defaultCollectionName
  }

  if (strategy === 'byField') {
    const fieldValue = normalizeName(word[sourceField])
    return fieldValue || defaultCollectionName
  }

  return defaultCollectionName
}

async function upsertMeta(collectionName, ownerOpenid) {
  const countRes = await db.collection('vocabulary').where({ collectionName }).count()
  const existsRes = await db.collection('vocabulary_collections').where({ collectionName }).limit(1).get()

  if (existsRes.data.length > 0) {
    await db.collection('vocabulary_collections').doc(existsRes.data[0]._id).update({
      data: {
        wordCount: countRes.total,
        updatedAt: new Date().toISOString()
      }
    })
  } else {
    await db.collection('vocabulary_collections').add({
      data: {
        collectionName,
        displayName: collectionName,
        ownerOpenid,
        wordCount: countRes.total,
        isPublic: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    })
  }
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const openid = event.openid || wxContext.OPENID || 'system'

  const strategy = event.strategy || 'default' // default | byCategory | byField
  const sourceField = event.sourceField || 'category'
  const defaultCollectionName = normalizeName(event.defaultCollectionName || DEFAULT_COLLECTION) || DEFAULT_COLLECTION
  const dryRun = event.dryRun !== false
  const createMetadata = event.createMetadata !== false
  const batchSize = Math.max(1, Math.min(100, Number(event.batchSize || 50)))

  try {
    const targetRes = await db.collection('vocabulary').where({
      collectionName: db.command.exists(false)
    }).limit(batchSize).get()

    const targets = targetRes.data || []
    if (targets.length === 0) {
      return {
        success: true,
        dryRun,
        migratedCount: 0,
        message: 'No legacy flat words to migrate'
      }
    }

    const preview = targets.slice(0, 10).map(item => ({
      _id: item._id,
      word: item.word,
      category: item.category,
      targetCollectionName: resolveCollectionNameByStrategy(item, strategy, defaultCollectionName, sourceField)
    }))

    if (dryRun) {
      return {
        success: true,
        dryRun: true,
        candidateCount: targets.length,
        preview,
        message: 'Dry run only. Set dryRun=false to apply migration.'
      }
    }

    const touchedCollections = new Set()

    for (const item of targets) {
      const collectionName = resolveCollectionNameByStrategy(item, strategy, defaultCollectionName, sourceField)
      touchedCollections.add(collectionName)

      await db.collection('vocabulary').doc(item._id).update({
        data: {
          collectionName,
          updatedAt: new Date().toISOString()
        }
      })
    }

    if (createMetadata) {
      for (const collectionName of touchedCollections) {
        await upsertMeta(collectionName, openid)
      }
    }

    return {
      success: true,
      dryRun: false,
      migratedCount: targets.length,
      touchedCollections: Array.from(touchedCollections),
      hasMore: targets.length === batchSize,
      message: 'Migration batch completed'
    }
  } catch (err) {
    console.error('migrateVocabularyCollections error:', err)
    return {
      success: false,
      message: 'Migration failed',
      error: err.message
    }
  }
}
