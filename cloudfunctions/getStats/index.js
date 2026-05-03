// cloudfunctions/getStats/index.js
const cloud = require('wx-server-sdk')

const ENV = cloud.DYNAMIC_CURRENT_ENV || 'cloud1-5gtbigx9fbaf5be1'

cloud.init({ env: ENV })

const db = cloud.database({ env: ENV })
const _ = db.command

/**
 * 获取学习统计数据
 * - 学习天数、已学单词数、已掌握单词数
 * - 正确率、连续学习天数
 * - 成就系统
 */
exports.main = async (event, context) => {
  const { openid } = event

  try {
    // 1. 获取用户基本信息
    const userRes = await db.collection('users').where({ openid }).get()
    if (userRes.data.length === 0) {
      return {
        success: false,
        message: '用户不存在'
      }
    }

    const user = userRes.data[0]

    // 2. 统计学习进度数据
    const progressRes = await db.collection('user_progress').where({ openid }).get()

    let totalCorrect = 0
    let totalWrong = 0
    let learningCount = 0
    let masteredCount = 0

    progressRes.data.forEach(p => {
      totalCorrect += p.correctCount || 0
      totalWrong += p.wrongCount || 0
      if (p.status === 'learning') learningCount++
      if (p.status === 'mastered') masteredCount++
    })

    const totalAttempts = totalCorrect + totalWrong
    const accuracy = totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : 0

    // 3. 统计错词数量
    const wrongRes = await db.collection('wrong_words').where({
      openid,
      isResolved: false
    }).count()

    // 4. 统计每日学习天数
    const today = new Date()
    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(today.getDate() - 30)

    const challengesRes = await db.collection('daily_challenges')
      .where({
        openid,
        date: _.gte(thirtyDaysAgo.toISOString().split('T')[0])
      })
      .get()

    const learningDays = challengesRes.data.filter(c => c.isCompleted).length

    // 5. 获取成就列表
    const achievementRes = await db.collection('achievements')
      .where({ openid })
      .orderBy('unlockedAt', 'desc')
      .get()

    // 6. 检查并解锁新成就
    const newAchievements = []
    const allAchievements = [
      { id: 'first_day', name: '初学者', description: '完成第一天学习', icon: '🌱', condition: learningDays >= 1 },
      { id: 'week_learner', name: '周学者', description: '连续学习7天', icon: '📅', condition: user.currentStreak >= 7 },
      { id: 'month_learner', name: '月学者', description: '连续学习30天', icon: '🏆', condition: user.currentStreak >= 30 },
      { id: 'hundred_words', name: '百词达人', description: '学习100个单词', icon: '📚', condition: user.totalWords >= 100 },
      { id: 'master_50', name: '掌握者', description: '掌握50个单词', icon: '⭐', condition: user.masteredWords >= 50 },
      { id: 'perfect_score', name: '满分达人', description: '单次练习满分', icon: '💯', condition: totalAttempts > 0 && accuracy === 100 },
      { id: 'streak_master', name: '连胜王者', description: '连续学习100天', icon: '👑', condition: user.currentStreak >= 100 },
      { id: 'thousand_words', name: '千词行者', description: '学习1000个单词', icon: '🎖️', condition: user.totalWords >= 1000 }
    ]

    const existingAchievementIds = achievementRes.data.map(a => a.achievementId)

    for (const achievement of allAchievements) {
      if (achievement.condition && !existingAchievementIds.includes(achievement.id)) {
        // 解锁新成就
        await db.collection('achievements').add({
          data: {
            openid,
            achievementId: achievement.id,
            name: achievement.name,
            description: achievement.description,
            icon: achievement.icon,
            unlockedAt: new Date().toISOString()
          }
        })
        newAchievements.push(achievement)
      }
    }

    // 7. 获取最近7天的学习数据（用于图表）
    const last7Days = []
    for (let i = 6; i >= 0; i--) {
      const date = new Date()
      date.setDate(date.getDate() - i)
      const dateStr = date.toISOString().split('T')[0]

      const dayRes = await db.collection('daily_challenges').where({
        openid,
        date: dateStr
      }).get()

      last7Days.push({
        date: dateStr,
        words: dayRes.data[0]?.newWords || 0,
        reviews: dayRes.data[0]?.reviewWords || 0,
        correct: dayRes.data[0]?.correctCount || 0,
        score: dayRes.data[0]?.score || 0
      })
    }

    return {
      success: true,
      stats: {
        totalScore: user.totalScore || 0,
        totalWords: user.totalWords || 0,
        masteredWords: user.masteredWords || 0,
        learningWords: learningCount,
        wrongWords: wrongRes.total,
        currentStreak: user.currentStreak || 0,
        maxStreak: user.maxStreak || 0,
        learningDays,
        accuracy,
        totalAttempts,
        totalCorrect,
        totalWrong
      },
      achievements: {
        total: allAchievements.length,
        unlocked: achievementRes.data.length + newAchievements.length,
        list: [...newAchievements, ...achievementRes.data]
      },
      recent7Days: last7Days,
      newAchievements
    }

  } catch (err) {
    console.error('getStats error:', err)
    return {
      success: false,
      message: '获取统计数据失败',
      error: err.message
    }
  }
}
