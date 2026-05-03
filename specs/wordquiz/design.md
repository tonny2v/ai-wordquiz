# 技术方案设计

## 1. 系统架构

### 1.1 整体架构

```mermaid
graph TB
    subgraph "前端 - 微信小程序"
        A[小程序页面]
        B[WXML 视图层]
        C[WXSS 样式层]
        D[JS 逻辑层]
    end

    subgraph "后端 - 云开发"
        E[云函数]
        F[云数据库]
        G[云存储]
        H[云托管/静态托管]
    end

    A --> B
    A --> C
    A --> D
    D -->|云开发 SDK| E
    E --> F
    E --> G
    A --> G

    style A fill:#8B5CF6
    style E fill:#14B8A6
    style F fill:#F472B6
```

### 1.2 技术栈

| 层级 | 技术 |
|------|------|
| **前端框架** | 微信小程序原生框架 |
| **状态管理** | 小程序全局数据 + 云数据库实时监听 |
| **UI 组件** | 自定义组件 + WeUI |
| **后端服务** | 腾讯云开发 CloudBase |
| **云函数运行时** | Node.js 16.x |
| **数据库** | 云数据库 (MongoDB) |
| **文件存储** | 云存储 (图片、音频) |
| **认证** | 微信开放能力 (OPENID) |

## 2. 数据库设计

### 2.1 数据集合 (Collections)

```mermaid
erDiagram
    USERS ||--o{ USER_PROGRESS : has
    USERS ||--o{ DAILY_CHALLENGES : tracks
    VOCABULARY ||--o{ USER_PROGRESS : studied
    VOCABULARY ||--o{ WRONG_WORDS : contains
    USERS {
        string _id PK
        string openid UK "微信OPENID"
        string nickName "昵称"
        string avatarUrl "头像"
        number totalScore "总积分"
        number currentStreak "当前连续天数"
        number maxStreak "最大连续天数"
        number totalWords "已学单词数"
        number masteredWords "已掌握单词数"
        date lastStudyDate "最后学习日期"
        date createdAt "创建时间"
        date updatedAt "更新时间"
    }
    USER_PROGRESS {
        string _id PK
        string openid FK "用户OPENID"
        string wordId FK "单词ID"
        number correctCount "正确次数"
        number wrongCount "错误次数"
        number reviewCount "复习次数"
        string status "状态: learning/mastered"
        date lastReviewAt "最后复习时间"
        date nextReviewAt "下次复习时间"
        date createdAt "创建时间"
    }
    VOCABULARY {
        string _id PK
        string word UK "单词"
        string phonetic "音标"
        string meaning "中文释义"
        string example "例句"
        string translation "例句翻译"
        number difficulty "难度1-5"
        string category "分类: CET4/CET6/TOEFL/IELTS"
        string partOfSpeech "词性"
        string audioUrl "发音音频URL"
        boolean isActive "是否启用"
        date createdAt "创建时间"
    }
    WRONG_WORDS {
        string _id PK
        string openid FK "用户OPENID"
        string wordId FK "单词ID"
        number wrongCount "错误次数"
        date lastWrongAt "最后错误时间"
        boolean isResolved "是否已掌握"
        date resolvedAt "掌握时间"
        date createdAt "创建时间"
    }
    DAILY_CHALLENGES {
        string _id PK
        string openid FK "用户OPENID"
        string date UK "日期YYYY-MM-DD"
        number newWords "今日新词数"
        number reviewWords "今日复习数"
        number correctCount "正确数"
        number totalCount "总题数"
        number score "得分"
        boolean isCompleted "是否完成"
        date createdAt "创建时间"
    }
    ACHIEVEMENTS {
        string _id PK
        string openid FK "用户OPENID"
        string achievementId "成就ID"
        string name "成就名称"
        string description "描述"
        string icon "图标"
        date unlockedAt "解锁时间"
        date createdAt "创建时间"
    }
```

### 2.2 数据库索引设计

```javascript
// Users 集合索引
db.users.createIndex({ openid: 1 }, { unique: true })
db.users.createIndex({ currentStreak: -1 })

// UserProgress 集合索引
db.user_progress.createIndex({ openid: 1, wordId: 1 }, { unique: true })
db.user_progress.createIndex({ openid: 1, nextReviewAt: 1 })
db.user_progress.createIndex({ openid: 1, status: 1 })

// Vocabulary 集合索引
db.vocabulary.createIndex({ word: 1 }, { unique: true })
db.vocabulary.createIndex({ category: 1, difficulty: 1 })
db.vocabulary.createIndex({ difficulty: 1 })

// WrongWords 集合索引
db.wrong_words.createIndex({ openid: 1, wordId: 1 })
db.wrong_words.createIndex({ openid: 1, isResolved: 1, lastWrongAt: -1 })

// DailyChallenges 集合索引
db.daily_challenges.createIndex({ openid: 1, date: 1 }, { unique: true })

// Achievements 集合索引
db.achievements.createIndex({ openid: 1, achievementId: 1 }, { unique: true })
```

## 3. 云函数设计

### 3.1 云函数列表

| 函数名 | 功能 | HTTP路径 |
|--------|------|----------|
| `getUserInfo` | 获取/创建用户信息 | `/api/user` |
| `getDailyChallenge` | 获取每日挑战单词 | `/api/daily` |
| `submitQuizAnswer` | 提交选择题答案 | `/api/quiz` |
| `submitSpelling` | 提交拼写答案 | `/api/spelling` |
| `updateFlashcard` | 更新闪卡状态 | `/api/flashcard` |
| `getWrongWords` | 获取错词列表 | `/api/wrong-words` |
| `getStats` | 获取学习统计 | `/api/stats` |
| `getVocabulary` | 获取单词列表（搜索） | `/api/vocabulary` |

### 3.2 核心云函数设计

#### 3.2.1 getUserInfo - 用户信息获取
```javascript
// 输入
{}

// 输出
{
  openid: string,
  nickName: string,
  avatarUrl: string,
  totalScore: number,
  currentStreak: number,
  maxStreak: number,
  totalWords: number,
  isNewUser: boolean
}
```

#### 3.2.2 getDailyChallenge - 每日挑战
```javascript
// 输入
{}

// 输出
{
  date: string,          // YYYY-MM-DD
  newWords: Array<{      // 今日新词 (10-20个)
    wordId: string,
    word: string,
    phonetic: string,
    meaning: string,
    example: string,
    audioUrl: string
  }>,
  reviewWords: Array<{   // 复习词 (基于遗忘曲线)
    wordId: string,
    word: string,
    ...
  }>,
  isCompleted: boolean,
  todayProgress: {
    newWords: number,
    reviewWords: number,
    correctCount: number,
    totalCount: number
  }
}
```

#### 3.2.3 submitQuizAnswer - 选择题提交
```javascript
// 输入
{
  wordId: string,
  selectedOption: string,  // "A" | "B" | "C" | "D"
  mode: "daily" | "practice"
}

// 输出
{
  isCorrect: boolean,
  correctAnswer: string,
  meaning: string,
  scoreChange: number,
  newStreak: number,
  addToWrongWords: boolean
}
```

#### 3.2.4 submitSpelling - 拼写提交
```javascript
// 输入
{
  wordId: string,
  userSpelling: string,
  hintsUsed: number
}

// 输出
{
  isCorrect: boolean,
  correctSpelling: string,
  scoreChange: number,
  hintsUsed: number
}
```

#### 3.2.5 updateFlashcard - 闪卡更新
```javascript
// 输入
{
  wordId: string,
  result: "known" | "unknown"
}

// 输出
{
  success: boolean,
  newStatus: "learning" | "mastered",
  nextReviewAt: string
}
```

## 4. 小程序页面结构

```
pages/
├── index/              # 首页
│   ├── index.wxml
│   ├── index.wxss
│   └── index.js
├── quiz/               # 选择题模式
│   ├── quiz.wxml
│   ├── quiz.wxss
│   └── quiz.js
├── spelling/           # 拼写模式
│   ├── spelling.wxml
│   ├── spelling.wxss
│   └── spelling.js
├── flashcard/          # 闪卡模式
│   ├── flashcard.wxml
│   ├── flashcard.wxss
│   └── flashcard.js
├── profile/            # 个人中心
│   ├── profile.wxml
│   ├── profile.wxss
│   └── profile.js
└── wrong-words/        # 错词本
    ├── wrong-words.wxml
    ├── wrong-words.wxss
    └── wrong-words.js

components/
├── word-card/          # 单词卡片组件
├── option-button/      # 选项按钮组件
├── letter-slot/        # 字母槽组件
├── keyboard/           # 虚拟键盘组件
├── stat-card/          # 统计卡片组件
└── achievement-badge/  # 成就徽章组件
```

## 5. API 接口设计

### 5.1 RESTful API 规范

所有云函数通过 HTTP 触发，遵循 RESTful 规范：

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/user` | 获取用户信息 |
| GET | `/api/daily` | 获取每日挑战 |
| POST | `/api/quiz` | 提交选择题答案 |
| POST | `/api/spelling` | 提交拼写答案 |
| POST | `/api/flashcard` | 更新闪卡状态 |
| GET | `/api/wrong-words` | 获取错词列表 |
| GET | `/api/stats` | 获取学习统计 |
| GET | `/api/vocabulary` | 搜索单词 |

### 5.2 错误处理

```javascript
{
  code: string,          // 错误码
  message: string,       // 错误信息
  details: any           // 详细信息
}

// 错误码定义
const ERROR_CODES = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  WORD_NOT_FOUND: 'WORD_NOT_FOUND',
  INVALID_PARAMS: 'INVALID_PARAMS',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED'
}
```

## 6. 安全策略

### 6.1 数据库安全规则

```json
{
  "read": "auth.openid == doc.openid",
  "write": "auth.openid == doc.openid"
}
```

### 6.2 云函数安全

- 所有云函数验证 `openid` 身份
- 防刷题限制：每用户每小时最多答题 100 道
- 敏感操作记录日志

## 7. 性能优化

### 7.1 数据库优化
- 使用索引加速查询
- 分页加载错词列表
- 聚合查询减少请求次数

### 7.2 前端优化
- 图片/音频懒加载
- 单词数据缓存
- 防抖处理用户输入

## 8. 部署架构

```
┌─────────────────────────────────────────┐
│           微信小程序客户端                │
├─────────────────────────────────────────┤
│  CloudBase SDK (wx-server-sdk)         │
├─────────────────────────────────────────┤
│         云开发 HTTP 触发                 │
├─────────────────────────────────────────┤
│   Node.js 16.x 云函数                   │
│   ┌─────────┬─────────┬─────────┐      │
│   │ 业务逻辑 │ 数据层 │ 工具函数 │      │
│   └─────────┴─────────┴─────────┘      │
├─────────────────────────────────────────┤
│      云数据库 │ 云存储 │ 云托管         │
└─────────────────────────────────────────┘

环境: test-5g3bjhn08174618c
区域: ap-shanghai
```

## 9. 测试策略

### 9.1 单元测试
- 云函数逻辑测试
- 数据库操作测试
- 工具函数测试

### 9.2 集成测试
- API 接口测试
- 用户流程端到端测试

### 9.3 性能测试
- 云函数冷启动测试
- 并发用户测试

## 10. 运维监控

### 10.1 日志记录
- 用户行为日志
- 错误日志
- 性能日志

### 10.2 数据统计
- 日活用户 (DAU)
- 留存率
- 学习完成率
