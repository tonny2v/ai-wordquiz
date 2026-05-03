// utils/cloud.js - CloudBase SDK 封装
const env = 'cloud1-5gtbigx9fbaf5be1'

let initialized = false

function ensureCloudInit() {
  if (initialized) return
  if (!wx.cloud) {
    throw new Error('wx.cloud is not available')
  }

  // Force explicit env binding to avoid DevTools stale/default env issues.
  wx.cloud.init({
    env,
    traceUser: true
  })
  initialized = true
}

// 导出 CloudBase 数据库
const db = {
  collection(name) {
    ensureCloudInit()
    return wx.cloud.database({ env }).collection(name)
  }
}

const _ = null

// 封装云函数调用
const callFunction = (name, data = {}) => {
  ensureCloudInit()
  return wx.cloud.callFunction({
    name,
    config: { env },
    data
  }).then(res => res.result)
    .catch(err => {
      console.error(`Cloud function [${name}] error:`, err)
      throw err
    })
}

// 导出
module.exports = {
  db,
  _,
  callFunction,
  env
}
