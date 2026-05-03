const cloud = require('wx-server-sdk')

const ENV = cloud.DYNAMIC_CURRENT_ENV || 'cloud1-5gtbigx9fbaf5be1'

cloud.init({ env: ENV })

const db = cloud.database({ env: ENV })

function normalizeCollectionName(name) {
  return String(name || '').trim()
}

function slugifyName(name) {
  return normalizeCollectionName(name)
    .toLowerCase()
    .replace(/[^a-z0-9\-_]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'default'
}

function normalizeWordDoc(item, collectionName) {
  return {
    word: String(item.word || '').trim(),
    phonetic: String(item.phonetic || '').trim(),
    meaning: String(item.meaning || '').trim(),
    example: String(item.example || '').trim(),
    translation: String(item.translation || '').trim(),
    difficulty: Number(item.difficulty || 1),
    category: String(item.category || 'custom').trim(),
    partOfSpeech: String(item.partOfSpeech || '').trim(),
    audioUrl: String(item.audioUrl || '').trim(),
    isActive: item.isActive !== false,
    collectionName,
    importedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
}

async function deleteCollectionWords(collectionName) {
  while (true) {
    const oldRes = await db.collection('vocabulary')
      .where({ collectionName })
      .field({ _id: true })
      .limit(20)
      .get()

    if (oldRes.data.length === 0) break

    const oldIds = oldRes.data.map(item => item._id)
    await db.collection('vocabulary').where({
      _id: db.command.in(oldIds)
    }).remove()
  }
}

async function upsertCollectionMeta(collectionName, openid, wordCount) {
  const existingMeta = await db.collection('vocabulary_collections').where({
    collectionName,
    ownerOpenid: openid
  }).limit(1).get()

  if (existingMeta.data.length > 0) {
    await db.collection('vocabulary_collections').doc(existingMeta.data[0]._id).update({
      data: {
        wordCount,
        updatedAt: new Date().toISOString()
      }
    })
  } else {
    await db.collection('vocabulary_collections').add({
      data: {
        collectionName,
        displayName: collectionName,
        ownerOpenid: openid,
        wordCount,
        isPublic: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    })
  }
}

function resolveImportGroups(event) {
  if (Array.isArray(event.collections) && event.collections.length > 0) {
    return event.collections.map(item => ({
      collectionName: normalizeCollectionName(item.collectionName),
      words: Array.isArray(item.words) ? item.words : [],
      overwrite: item.overwrite
    }))
  }

  // Single collection import (existing behavior)
  if (event.collectionName && Array.isArray(event.words)) {
    return [{
      collectionName: normalizeCollectionName(event.collectionName),
      words: event.words,
      overwrite: event.overwrite
    }]
  }

  // Flat mixed list where each word may include collectionName
  if (Array.isArray(event.words) && event.words.length > 0) {
    const grouped = {}
    for (const word of event.words) {
      const name = slugifyName(word.collectionName || event.defaultCollectionName || 'default')
      if (!grouped[name]) grouped[name] = []
      grouped[name].push(word)
    }
    return Object.entries(grouped).map(([collectionName, words]) => ({
      collectionName,
      words,
      overwrite: event.overwrite
    }))
  }

  return []
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const openid = event.openid || wxContext.OPENID || 'system'
  const setActive = event.setActive !== false

  const groups = resolveImportGroups(event)
  if (groups.length === 0) {
    return { success: false, message: 'No import data found. Use collectionName+words or collections[]' }
  }

  try {
    const results = []

    for (const group of groups) {
      const collectionName = slugifyName(group.collectionName)
      const overwrite = group.overwrite === undefined ? !!event.overwrite : !!group.overwrite
      const rawWords = Array.isArray(group.words) ? group.words : []

      if (rawWords.length === 0) {
        results.push({ collectionName, importedCount: 0, skipped: true, reason: 'empty words' })
        continue
      }

      const validWords = rawWords
        .map(item => normalizeWordDoc(item, collectionName))
        .filter(item => item.word && item.meaning)

      if (validWords.length === 0) {
        results.push({ collectionName, importedCount: 0, skipped: true, reason: 'no valid words' })
        continue
      }

      if (overwrite) {
        await deleteCollectionWords(collectionName)
      }

      for (const item of validWords) {
        await db.collection('vocabulary').add({ data: item })
      }

      await upsertCollectionMeta(collectionName, openid, validWords.length)

      results.push({
        collectionName,
        importedCount: validWords.length,
        overwrite
      })
    }

    const importedGroups = results.filter(r => !r.skipped)
    const importedTotal = importedGroups.reduce((sum, item) => sum + item.importedCount, 0)

    if (setActive && importedGroups.length > 0 && openid) {
      const activeName = importedGroups[0].collectionName
      const userRes = await db.collection('users').where({ openid }).limit(1).get()
      if (userRes.data.length > 0) {
        await db.collection('users').doc(userRes.data[0]._id).update({
          data: {
            activeCollectionName: activeName,
            updatedAt: new Date().toISOString()
          }
        })
      }
    }

    return {
      success: true,
      importedCollectionCount: importedGroups.length,
      importedWordCount: importedTotal,
      results,
      message: `Imported ${importedTotal} words into ${importedGroups.length} collections`
    }
  } catch (err) {
    console.error('importVocabularyCollection error:', err)
    return {
      success: false,
      message: 'Import failed',
      error: err.message
    }
  }
}
