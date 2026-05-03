// CloudBase initialization
const cloud = require('wx-server-sdk')

// Initialize environment
const env = cloud.DYNAMIC_CURRENT_ENV || 'cloud1-5gtbigx9fbaf5be1'
cloud.init({ env })
const db = cloud.database({
  env
})
const _ = db.command

// Cloud function entry
exports.main = async (event, context) => {
  return {
    env,
    message: 'Word Quiz CloudBase initialized'
  }
}
