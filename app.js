// app.js
App({
  globalData: {
    quizMode: 'practice',
    vocabularyCollection: 'default'
  },

  onLaunch() {
    // 初始化云开发环境
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力')
    } else {
      wx.cloud.init({
        env: 'cloud1-5gtbigx9fbaf5be1',
        traceUser: true
      })
      console.log('CloudBase initialized successfully')
    }
  },

  onShow() {
    // 小程序显示时的逻辑
  },

  onHide() {
    // 小程序隐藏时的逻辑
  }
})
