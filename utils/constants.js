// utils/constants.js - 常量定义
module.exports = {
  // 游戏模式
  GAME_MODE: {
    DAILY: 'daily',
    PRACTICE: 'practice',
    REVIEW: 'review'
  },

  // 单词状态
  WORD_STATUS: {
    LEARNING: 'learning',
    MASTERED: 'mastered'
  },

  // 题型
  QUESTION_TYPE: {
    QUIZ: 'quiz',
    SPELLING: 'spelling',
    FLASHCARD: 'flashcard'
  },

  // 答案选项
  OPTIONS: ['A', 'B', 'C', 'D'],

  // 成就类型
  ACHIEVEMENTS: {
    FIRST_DAY: 'first_day',
    WEEK_STREAK: 'week_streak',
    MONTH_STREAK: 'month_streak',
    PERFECT_SCORE: 'perfect_score',
    HUNDRED_WORDS: 'hundred_words',
    THOUSAND_WORDS: 'thousand_words',
    ALL_MASTERED: 'all_mastered'
  },

  // 每日题目数量
  DAILY_QUIZ_COUNT: 10,

  // 复习阈值 (连续答对次数移出错词)
  WRONG_WORD_THRESHOLD: 3,

  // 音效状态 key
  SOUND_ENABLED_KEY: 'soundEnabled',

  // 默认词库集合名
  DEFAULT_VOCAB_COLLECTION: 'default'
}
