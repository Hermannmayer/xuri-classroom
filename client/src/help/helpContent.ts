// 由 npm run docs:gen 从 docs/guide/*.md 生成；不要手改。
// 文档站与系统帮助中心共用这一份来源。

export type HelpAudience = 'admin' | 'teacher' | 'student';

export interface HelpSection {
  heading?: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface HelpTopic {
  id: string;
  title: string;
  summary: string;
  category: string;
  audience: HelpAudience[];
  keywords: string[];
  permission?: string;
  sections: HelpSection[];
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    "id": "admin-管理员-用户-角色与权限",
    "title": "管理员：用户、角色与权限",
    "summary": "新建老师/学员、分配角色、控制菜单和操作权限。",
    "category": "管理员指南",
    "audience": [
      "admin"
    ],
    "keywords": [
      "管理员",
      "用户",
      "角色",
      "权限",
      "老师",
      "学员",
      "账号"
    ],
    "permission": "system:user:list",
    "sections": [
      {
        "heading": "用户与角色",
        "paragraphs": [],
        "bullets": [
          "进入「系统管理 → 用户与权限」维护用户、角色和用户组。",
          "新增老师/学员时选择对应角色；权限决定能看到哪些菜单和按钮。",
          "权限变更后让对方退出重登，确保新权限生效。"
        ]
      }
    ]
  },
  {
    "id": "admin-管理员-系统设置-ai-与导出密码",
    "title": "管理员：系统设置、AI 与导出密码",
    "summary": "系统名称、AI 模型、导出密码、存储和版本升级都在系统设置里。",
    "category": "管理员指南",
    "audience": [
      "admin"
    ],
    "keywords": [
      "系统设置",
      "AI",
      "模型",
      "导出密码",
      "存储",
      "升级",
      "备份",
      "版本"
    ],
    "permission": "system:setting:update",
    "sections": [
      {
        "heading": "系统设置",
        "paragraphs": [],
        "bullets": [
          "「系统设置」里可改系统名称、登录页、导出密码、AI 服务商和模型。",
          "AI 模型要在「模型目录 → 能力」里勾选输入类型；需要图片题时勾「图片」。",
          "导出密码开启后，题库/答卷/试卷导出都会要求输入密码。"
        ]
      },
      {
        "heading": "升级与备份",
        "paragraphs": [],
        "bullets": [
          "版本升级请走系统设置里的升级入口，升级前先看版本说明。",
          "数据库和附件备份由运维策略负责；普通管理员不要直接改数据库。"
        ]
      }
    ]
  },
  {
    "id": "admin-管理员-公告发布与归档",
    "title": "管理员：公告发布与归档",
    "summary": "面向全体、老师、学员或班级发通知，并管理已发布公告。",
    "category": "管理员指南",
    "audience": [
      "admin"
    ],
    "keywords": [
      "公告",
      "通知",
      "发布",
      "归档",
      "班级",
      "管理员"
    ],
    "permission": "notice:manage:system",
    "sections": [
      {
        "heading": "发布公告",
        "paragraphs": [],
        "bullets": [
          "进入「系统管理 → 公告管理」新建公告，选择投放范围和有效期。",
          "发布后会出现在对应角色的公告中心；过期后不再展示，数据仍保留。",
          "删除公告前确认不再需要，删除后师生都看不到。"
        ]
      }
    ]
  },
  {
    "id": "admin-管理员-操作日志与问题排查",
    "title": "管理员：操作日志与问题排查",
    "summary": "谁在什么时候改了什么、导出了什么，都可以在操作日志里查。",
    "category": "管理员指南",
    "audience": [
      "admin"
    ],
    "keywords": [
      "日志",
      "审计",
      "排查",
      "导出",
      "谁改的",
      "管理员"
    ],
    "permission": "system:log:list",
    "sections": [
      {
        "heading": "查日志",
        "paragraphs": [],
        "bullets": [
          "进入「系统管理 → 操作日志」，按操作人、动作或时间筛选。",
          "导入、导出、权限变更都会留下记录；排查争议时先看日志再改数据。"
        ]
      }
    ]
  },
  {
    "id": "admin-管理员-角色-用户组与学员专属权限",
    "title": "管理员：角色、用户组与学员专属权限",
    "summary": "自定义角色、用户组有效期和学员专属权限怎么配。",
    "category": "管理员指南",
    "audience": [
      "admin"
    ],
    "keywords": [
      "角色",
      "用户组",
      "权限",
      "学员专属",
      "有效期",
      "菜单",
      "管理员"
    ],
    "permission": "system:role:list",
    "sections": [
      {
        "heading": "角色与用户组",
        "paragraphs": [],
        "bullets": [
          "权限点按功能分组，角色勾选后决定菜单和按钮；内置管理员拥有全部权限。",
          "用户组负责成员、绑定角色和有效期；一个人可以属于多个组。",
          "学员专属权限默认不自动给管理员/老师，需要按角色精确开启。"
        ]
      },
      {
        "heading": "排错",
        "paragraphs": [],
        "bullets": [
          "用户看不到菜单：先看角色权限，再看用户组是否过期、用户是否重新登录。",
          "不要直接改数据库权限串；用「用户与权限」页面保存，系统会同步前端缓存和审计。"
        ]
      }
    ]
  },
  {
    "id": "admin-管理员-内容保护-水印与导出密码",
    "title": "管理员：内容保护、水印与导出密码",
    "summary": "防复制、水印、导出密码和附件清理的安全设置。",
    "category": "管理员指南",
    "audience": [
      "admin"
    ],
    "keywords": [
      "水印",
      "防复制",
      "导出密码",
      "安全",
      "附件",
      "清理",
      "存储"
    ],
    "permission": "system:setting:update",
    "sections": [
      {
        "heading": "内容保护",
        "paragraphs": [],
        "bullets": [
          "系统设置里可开启全站水印和防复制；水印用于溯源，不是绝对防泄密。",
          "导出密码开启后，题库/答卷/试卷导出都要输入密码；密码不要发给无关人员。"
        ]
      },
      {
        "heading": "文件与附件",
        "paragraphs": [],
        "bullets": [
          "题目图片、答卷附件会登记文件引用；未引用的临时图片由清理任务定期处理。",
          "删除项目/题库前确认附件是否还需要；清理后不可恢复。"
        ]
      }
    ]
  },
  {
    "id": "admin-管理员-系统升级-备份与回滚",
    "title": "管理员：系统升级、备份与回滚",
    "summary": "升级前备份什么、通过哪个入口升级、失败怎么回滚。",
    "category": "管理员指南",
    "audience": [
      "admin"
    ],
    "keywords": [
      "升级",
      "备份",
      "回滚",
      "版本",
      "恢复",
      "数据库",
      "附件"
    ],
    "permission": "system:setting:update",
    "sections": [
      {
        "heading": "升级",
        "paragraphs": [],
        "bullets": [
          "先到「系统设置 → 备份」下载整站 ZIP（数据库 + 附件），再通过升级入口升级；不要直接替换数据库文件。",
          "升级后查看版本号和公告，抽查登录、答题、导出三条链路。"
        ]
      },
      {
        "heading": "整站备份与恢复",
        "paragraphs": [],
        "bullets": [
          "「备份」页签的「立即生成并下载」会打包 database.sql、files/ 和 manifest.json；不需要数据库命令行。",
          "「上传备份并恢复」可上传同一格式的 ZIP，自动导入数据库和附件；恢复前必须勾选确认并输入 RESTORE。",
          "恢复会覆盖当前数据库和附件，操作前先下载一份最新备份；恢复完成后按提示重启服务，重启前不要继续录入数据。"
        ]
      },
      {
        "heading": "回滚",
        "paragraphs": [],
        "bullets": [
          "代码回滚和数据库回滚分开处理；升级脚本失败时按发布说明恢复上一版程序和备份。",
          "不确定时先停止升级并联系运维，不要在线上直接执行 init-mysql.sql。"
        ]
      }
    ]
  },
  {
    "id": "admin-管理员-首页看板与数据口径",
    "title": "管理员：首页看板与数据口径",
    "summary": "首页数字从哪里来、为什么和列表数量可能不完全一致。",
    "category": "管理员指南",
    "audience": [
      "admin"
    ],
    "keywords": [
      "首页",
      "看板",
      "统计",
      "平均分",
      "及格率",
      "进行中",
      "数据口径"
    ],
    "permission": "project:report",
    "sections": [
      {
        "heading": "看板",
        "paragraphs": [],
        "bullets": [
          "首页按管理员/老师/学员三种视角显示不同卡片；点击卡片可跳到对应列表。",
          "平均分、及格率和趋势按已交卷/已批改数据计算；待批改会单独标记。",
          "统计有筛选范围，和首页默认口径可能不同；核对数字时先看时间范围和班级。"
        ]
      }
    ]
  },
  {
    "id": "admin-管理员-第三方登录接入-微信-企微-钉钉-qq-飞书",
    "title": "管理员：第三方登录接入（微信/企微/钉钉/QQ/飞书）",
    "summary": "配置系统外部访问地址，获取各平台应用凭证并完成回调授权域名配置。",
    "category": "管理员指南",
    "audience": [
      "admin"
    ],
    "keywords": [
      "第三方登录",
      "OAuth",
      "微信",
      "企业微信",
      "钉钉",
      "QQ",
      "飞书",
      "回调地址"
    ],
    "permission": "system:role:list",
    "sections": [
      {
        "heading": "接入步骤",
        "paragraphs": [],
        "bullets": [
          "入口：左侧菜单「系统管理 → 第三方登录」（或进入「系统设置 → 第三方登录」页签）。",
          "第一步：填写「系统外部访问地址」（支持一键填入当前浏览器地址，需为 http:// 或 https:// 根地址）。",
          "第二步：展开要开启的平台，面板内提供「前往开放平台」与「官方文档」直达链接，按步骤创建应用并将系统生成的回调地址/回调域名复制到平台后台。",
          "第三步：回填 AppID（或 CorpID/AgentID）与密钥并打开开关保存；保存后登录页和个人中心「第三方账号绑定」会自动启用对应入口。"
        ]
      },
      {
        "heading": "平台门槛说明",
        "paragraphs": [],
        "bullets": [
          "微信网站应用（PC 扫码）与 QQ 互联通常要求已备案公网域名；微信开放平台还需企业主体认证。",
          "企业微信、钉钉、飞书支持免费创建企业自建/内部应用，联调和内网部署最快。",
          "微信公众号（微信内打开）需已认证服务号；开发阶段可先用微信公众平台测试号联调。"
        ]
      }
    ]
  },
  {
    "id": "ai-and-mcp-一-配置大模型接口",
    "title": "一、配置大模型接口",
    "summary": "1. 管理员登录后台，进入 系统设置 → AI 配置。",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "1. 管理员登录后台，进入 系统设置 → AI 配置。",
          "2. 填入任意兼容 OpenAI Chat Completions 协议的接口地址（如 DeepSeek、通义千问、OpenAI 或局域网自建 Ollama / vLLM）、API Key 与模型名。",
          "3. 保存后点击连通性测试，确认返回正常即可生效。"
        ],
        "bullets": []
      }
    ]
  },
  {
    "id": "ai-and-mcp-二-内置-ai-助手能力",
    "title": "二、内置 AI 助手能力",
    "summary": "在对应业务页面打开右下角 AI 助手或工具栏入口即可使用：",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "在对应业务页面打开右下角 AI 助手或工具栏入口即可使用：",
          "| 场景 | 所在页面 | 说明 |",
          "| :--- | :--- | :--- |",
          "| AI 智能录题 | 题库导入 | 解析 Word / 文本，自动结构化为单选、多选、判断、简答等题型 |",
          "| 题库体检与补解析 | 题库题目页 | 扫描缺解析、缺难度/章节标签与疑似重复题，勾选后批量写回 |",
          "| 智能组卷与试卷质检 | 试卷编辑器 | 按题型配比从题库抽题，或检查整卷缺分值、无答案与重复题 |",
          "| 主观题辅助批改 | 答卷管理 | 批量给未判分主观题打分并给出置信度，支持一键撤销 |",
          "| 学情总结与错题重练 | 学情报表 | 按考场/班级总结薄弱知识点，并从题库抽取针对性重练题 |"
        ],
        "bullets": []
      }
    ]
  },
  {
    "id": "ai-and-mcp-三-通过-mcp-协议接入外部工具",
    "title": "三、通过 MCP 协议接入外部工具",
    "summary": "旭日云课堂内置原生 MCP Server（支持 Cursor、VS Code、Codex 等客户端）：",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "旭日云课堂内置原生 MCP Server（支持 Cursor、VS Code、Codex 等客户端）：",
          "1. 管理员或具备权限的账号在后台签发个人 API 令牌，并按最小权限勾选允许调用的工具白名单。",
          "2. 在客户端 MCP 配置中指向服务端的 /api/mcp 端点并携带 Bearer Token。",
          "3. 首次连接可先调用 sk_capabilities 查看当前令牌可用工具与限制；所有写工具（建卷、改卷、发布）均强制要求携带 idempotencyKey 防止重复写入，且每次调用都会写入审计日志。",
          "需要查看协议细节、工具清单或二次开发扩展？请参阅开发者文档中的 AI 助手服务 与 MCP 协议服务端。"
        ],
        "bullets": []
      }
    ]
  },
  {
    "id": "common-第一次使用-先看这张地图",
    "title": "第一次使用：先看这张地图",
    "summary": "用 1 分钟认识首页、教学、题库、问卷和系统管理分别在哪里。",
    "category": "快速开始",
    "audience": [
      "admin",
      "teacher",
      "student"
    ],
    "keywords": [
      "新手",
      "入口",
      "菜单",
      "首页",
      "地图",
      "怎么用"
    ],
    "sections": [
      {
        "heading": "常用入口",
        "paragraphs": [],
        "bullets": [
          "首页：查看待办、近期考试、公告和快捷入口。",
          "教学：老师管理试卷、班级和学情；学员会在「我的任务」里看到待完成考试。",
          "问卷：创建和查看普通问卷。",
          "题库中心：维护题目、从题库组卷、导入导出题目。",
          "系统管理：管理员维护用户、权限、公告、系统设置和操作日志。"
        ]
      },
      {
        "heading": "右上角工具栏",
        "paragraphs": [],
        "bullets": [
          "「缩放」调整界面大小，适合投影或视力不好的老师。",
          "月亮/太阳图标切换暗色/亮色模式。",
          "问号图标打开帮助中心，可搜索功能说明。",
          "头像菜单可进入账号设置或退出登录。"
        ]
      }
    ]
  },
  {
    "id": "common-登录-账号与界面显示",
    "title": "登录、账号与界面显示",
    "summary": "登录失败、修改密码、缩放界面、切换主题时看这里。",
    "category": "账号与界面",
    "audience": [
      "admin",
      "teacher",
      "student"
    ],
    "keywords": [
      "登录",
      "密码",
      "账号",
      "缩放",
      "暗色",
      "主题",
      "头像",
      "退出"
    ],
    "sections": [
      {
        "heading": "登录",
        "paragraphs": [],
        "bullets": [
          "使用管理员或老师分配的账号登录；忘记密码请联系管理员重置。",
          "登录页提示“账号或密码错误”时，先确认大小写和输入法，不要连续多次尝试。"
        ]
      },
      {
        "heading": "界面缩放与主题",
        "paragraphs": [],
        "bullets": [
          "右上角 90% / 100% / 115% / 130% 可直接切换，设置会跟随账号保存。",
          "暗色模式适合夜间使用；切换后刷新页面仍会保留。"
        ]
      }
    ]
  },
  {
    "id": "common-公告中心-系统通知在哪里看",
    "title": "公告中心：系统通知在哪里看",
    "summary": "版本更新、考试安排和校内通知都会出现在右上角公告铃铛里。",
    "category": "公告与通知",
    "audience": [
      "admin",
      "teacher",
      "student"
    ],
    "keywords": [
      "公告",
      "通知",
      "铃铛",
      "未读",
      "更新",
      "版本"
    ],
    "sections": [
      {
        "heading": "查看公告",
        "paragraphs": [],
        "bullets": [
          "点击右上角铃铛打开公告中心，未读数量会显示在图标上。",
          "公告可能按全体、老师、学员或班级投放；看不到某条公告时先确认自己的角色和班级。"
        ]
      }
    ]
  },
  {
    "id": "common-常见问题-图片-手机显示和导出",
    "title": "常见问题：图片、手机显示和导出",
    "summary": "图片太大、手机上错位、导出文档没图时先看这几条。",
    "category": "常见问题",
    "audience": [
      "admin",
      "teacher",
      "student"
    ],
    "keywords": [
      "图片",
      "太大",
      "错位",
      "手机",
      "导出",
      "Word",
      "没有图片",
      "放大"
    ],
    "sections": [
      {
        "heading": "图片显示",
        "paragraphs": [],
        "bullets": [
          "题干/选项图片在页面上会按卡片宽度缩放；点击图片可看大图。",
          "手机上图片会自动换行；如果仍然错位，刷新页面或换最新浏览器。"
        ]
      },
      {
        "heading": "导出文档",
        "paragraphs": [],
        "bullets": [
          "Word 导出会内嵌题干、选项和描述图片；如果原图已被清理，文档里会缺这张图。",
          "JSON 备份会尽量内嵌图片（Base64，有大小上限），跨服务器迁移通常不再需要单独搬附件；图片特别多时建议同时保留整站备份。"
        ]
      }
    ]
  },
  {
    "id": "common-帮助中心-搜索和反馈问题",
    "title": "帮助中心：搜索和反馈问题",
    "summary": "怎么快速搜到功能说明，找不到时该找谁。",
    "category": "快速开始",
    "audience": [
      "admin",
      "teacher",
      "student"
    ],
    "keywords": [
      "帮助",
      "搜索",
      "反馈",
      "联系管理员",
      "文档",
      "找不到"
    ],
    "sections": [
      {
        "heading": "搜索",
        "paragraphs": [],
        "bullets": [
          "右上角问号打开帮助中心，输入“导出”“图片”“批改”“权限”等关键词。",
          "先在当前角色的分类里找；搜不到时换同义词（例如“分数/成绩”“切屏/防作弊”）。",
          "帮助内容按角色过滤；找不到某项功能可能是当前账号没有对应权限。"
        ]
      },
      {
        "heading": "反馈",
        "paragraphs": [],
        "bullets": [
          "系统故障、权限缺失或文档写错，先截图记录页面和操作步骤，再联系管理员/运维。",
          "不要把自己的账号密码、学员答卷内容直接发到公开群里。"
        ]
      }
    ]
  },
  {
    "id": "common-浏览器-手机和打印建议",
    "title": "浏览器、手机和打印建议",
    "summary": "推荐浏览器、手机布局差异和打印入口。",
    "category": "账号与界面",
    "audience": [
      "admin",
      "teacher",
      "student"
    ],
    "keywords": [
      "浏览器",
      "手机",
      "平板",
      "打印",
      "截图",
      "兼容"
    ],
    "sections": [
      {
        "heading": "浏览器",
        "paragraphs": [],
        "bullets": [
          "推荐最新版 Chrome、Edge 或同内核浏览器；考试前关闭无关插件和自动翻译。",
          "手机/平板用系统浏览器或 Chrome；答题时保持网络稳定，不要频繁切换应用。"
        ]
      },
      {
        "heading": "打印",
        "paragraphs": [],
        "bullets": [
          "老师可在试卷编辑器点「打印」生成打印页；答题页的「提交」不要用浏览器打印代替。",
          "打印前先用「预览答题页」检查分页和图片；图片导出 Word 时会内嵌，JSON 只保存引用。"
        ]
      }
    ]
  },
  {
    "id": "file-cabinet-v3-migration-一句话-升级即迁移-不用手工操作",
    "title": "一句话：升级即迁移，不用手工操作",
    "summary": "搬迁逻辑已写成幂等数据库迁移 V2.6.2__file_folder_migrate.sql，",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "搬迁逻辑已写成幂等数据库迁移 V2.6.2__file_folder_migrate.sql，",
          "应用启动时按 db/schema.json 的版本探测自动执行。不需要登录数据库手工跑脚本。"
        ],
        "bullets": []
      }
    ]
  },
  {
    "id": "file-cabinet-v3-migration-它做了什么",
    "title": "它做了什么",
    "summary": "| 步骤 | 行为 | 影响 |",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "| 步骤 | 行为 | 影响 |",
          "|---|---|---|",
          "| 1 | 把「名字末尾带（短码）」的 owner_type=system 自动目录，改判为 biz 业务归档目录 | 只改 owner_type/biz_type/biz_id 三个字段 |",
          "| 2 | 按短码匹配 t_project / t_repo，建立业务关联 | 匹配不到则保持原样，不猜测 |",
          "| 3 | 把 origin=personal 且无业务归属的个人文件，收进各自的「我的文件」 | 只改 folder_id |",
          "不动的东西（可反复核对）："
        ],
        "bullets": [
          "不移动、不删除任何物理文件；",
          "不改 t_file 的 file_path/storage_platform/sha256；",
          "不碰回收站里的行（is_deleted=1）；",
          "不改系统抽屉（考试附件/题目图片/试卷与题库/… 这些固定名字的目录）；",
          "匹配不到业务对象的目录一律不改，交给每日孤儿清理任务处理，绝不误删。"
        ]
      }
    ]
  },
  {
    "id": "file-cabinet-v3-migration-幂等性",
    "title": "幂等性",
    "summary": "脚本每一步都用 NOT EXISTS / 条件 JOIN 判断，重复执行结果一致。",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "脚本每一步都用 NOT EXISTS / 条件 JOIN 判断，重复执行结果一致。",
          "已在生产数据上连续执行两次验证：两次输出完全相同。"
        ],
        "bullets": []
      }
    ]
  },
  {
    "id": "file-cabinet-v3-migration-回滚",
    "title": "回滚",
    "summary": "手工脚本目录 scripts/nas/migrate/ 提供：",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "手工脚本目录 scripts/nas/migrate/ 提供：",
          "| 文件 | 用途 |",
          "|---|---|",
          "| 02_p4_preview.sql | 只读预览：列出会被改判的目录、会被收编的文件、风险检查（悬空 folder_id、同名 biz 目录冲突） |",
          "| 03_p4_apply.sql | 手工搬迁（与 V2.6.2 等价），带 _p4_backup 回滚表 |",
          "| 99_p4_rollback.sql | 回滚：按 _p4_backup 还原 folder_id，并把业务对象已不存在的孤儿 biz 目录打回 system |",
          "执行前建议先备份：",
          "bash",
          "cd /deploy/nas/live",
          "docker compose exec -T db sh -c 'mysqldump -uroot -p\"$MYSQL_ROOT_PASSWORD\" \\",
          "--single-transaction --routines --triggers --databases surveyking' | gzip > /path/p4-before-$(date +%Y%m%d-%H%M%S).sql.gz"
        ],
        "bullets": []
      }
    ]
  },
  {
    "id": "file-cabinet-v3-migration-验证过的场景-2-6-2-实测",
    "title": "验证过的场景（2.6.2 实测）",
    "summary": "| 场景 | 结果 |",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "| 场景 | 结果 |",
          "|---|---|",
          "| 正常升级（目录已是 biz） | 幂等，无变化 |",
          "| 目录被还原成 system 后再跑迁移 | 正确改回 biz/project/，文件仍可用 |",
          "| 连续执行两次 | 输出完全一致 |",
          "| 回滚后再次迁移 | 可恢复到迁移后状态 |",
          "| 空业务对象的孤儿目录 | 保持 system 不动，无文件时由清理任务处理 |",
          "| 回收站里的文件 | 完全不受影响 |"
        ],
        "bullets": []
      }
    ]
  },
  {
    "id": "file-cabinet-v3-migration-常见疑问",
    "title": "常见疑问",
    "summary": "Q：升级后文件会不会「不见」？",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "Q：升级后文件会不会「不见」？",
          "不会。搬迁只改 folder_id（指向哪个目录），物理文件按 file_path 存，读文件不依赖目录归属。",
          "Q：目录名里的短码匹配不上怎么办？",
          "那说明对应的考试/题库已被删除。目录保持 system 不动；若目录是空的，每日 03:47 的清理任务会把它软删。",
          "Q：能不能先看会改什么再执行？",
          "可以。先跑 02_p4_preview.sql（只读），确认清单；或者先备份、升级后在回滚表基础上用 99_p4_rollback.sql 撤销。"
        ],
        "bullets": []
      }
    ]
  },
  {
    "id": "quickstart-第-1-步-登录并修改默认密码",
    "title": "第 1 步：登录并修改默认密码",
    "summary": "打开系统首页，使用默认管理员账号 admin / 123456 登录，在右上角个人菜单中立即修改密码。",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "打开系统首页，使用默认管理员账号 admin / 123456 登录，在右上角个人菜单中立即修改密码。"
        ],
        "bullets": []
      }
    ]
  },
  {
    "id": "quickstart-第-2-步-建题库并导入题目",
    "title": "第 2 步：建题库并导入题目",
    "summary": "1. 进入左侧 题库中心 → 新建题库。",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "1. 进入左侧 题库中心 → 新建题库。",
          "2. 点击 导入题目，支持三种方式："
        ],
        "bullets": [
          "Excel 模板导入：按题型分 Sheet 整理，适合批量大题库。",
          "Word 文档导入：支持直接识别文档内嵌图片。",
          "AI 智能导入：粘贴原始试卷文本或上传文档，由 AI 自动拆题、识别答案并预览微调后入库（需先在系统设置中配置模型 API Key）。"
        ]
      }
    ]
  },
  {
    "id": "quickstart-第-3-步-组卷与考务防作弊设置",
    "title": "第 3 步：组卷与考务防作弊设置",
    "summary": "1. 进入 考试 / 问卷 → 新建考试，可直接从题库随机或手动抽题，也可在可视化编辑器中增改题目。",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "1. 进入 考试 / 问卷 → 新建考试，可直接从题库随机或手动抽题，也可在可视化编辑器中增改题目。",
          "2. 进入 发布设置，按需开启：",
          "3. 将状态切换为 开启收集，复制考试链接或二维码发给学员。"
        ],
        "bullets": [
          "考试时间窗、作答限时与切屏次数限制（超限自动交卷）；",
          "题目与选项乱序、交卷后是否允许查看答案与解析；",
          "内容保护：全站动态水印（学员姓名 + 脱敏手机号）与防复制。"
        ]
      }
    ]
  },
  {
    "id": "quickstart-第-4-步-批改-看报表与归档导出",
    "title": "第 4 步：批改、看报表与归档导出",
    "summary": "1. 客观题交卷后自动判分；主观题可在 答卷管理 中人工批改，或调用 AI 批量辅助给分（支持低置信度复核与一键撤销）。",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [
          "1. 客观题交卷后自动判分；主观题可在 答卷管理 中人工批改，或调用 AI 批量辅助给分（支持低置信度复核与一键撤销）。",
          "2. 在 答卷管理 → 导出答卷 中，按班级/场次筛选后一键打包导出："
        ],
        "bullets": [
          "Excel 成绩册与明细；",
          "单人成绩单 PDF、答题卷 PDF、答卷长图 PNG；",
          "整班纸质签名确认单。"
        ]
      }
    ]
  },
  {
    "id": "quickstart-下一步",
    "title": "下一步",
    "summary": "下一步",
    "category": "使用指南",
    "audience": [
      "teacher"
    ],
    "keywords": [],
    "sections": [
      {
        "paragraphs": [],
        "bullets": [
          "需要给多位老师分班分权管理？查看 管理员使用手册 与 老师使用手册。",
          "想配置 AI 助手或通过 Cursor / Codex 接入 MCP？查看 AI 助手与 MCP 接入。"
        ]
      }
    ]
  },
  {
    "id": "student-学员-我的任务与考试安排",
    "title": "学员：我的任务与考试安排",
    "summary": "登录后在哪里找待完成考试、练习和已交卷记录。",
    "category": "学员指南",
    "audience": [
      "student"
    ],
    "keywords": [
      "学员",
      "我的任务",
      "考试",
      "安排",
      "待完成",
      "练习"
    ],
    "permission": "portal:student",
    "sections": [
      {
        "heading": "找到考试",
        "paragraphs": [],
        "bullets": [
          "登录后进入「我的任务」，查看老师分配给班级或个人的考试/问卷。",
          "只在开放时间内可以进入；错过时间会显示已结束或未开放。"
        ]
      }
    ]
  },
  {
    "id": "student-学员-答题-保存与交卷",
    "title": "学员：答题、保存与交卷",
    "summary": "答题页怎么选答案、看答题卡、暂存和最终提交。",
    "category": "学员指南",
    "audience": [
      "student"
    ],
    "keywords": [
      "答题",
      "选项",
      "答题卡",
      "保存",
      "交卷",
      "提交",
      "下一题",
      "图片"
    ],
    "permission": "project:answer",
    "sections": [
      {
        "heading": "作答",
        "paragraphs": [],
        "bullets": [
          "选择题点击整行选项；填空题直接在输入框作答。",
          "图片题点击图片可以放大查看；看不清时先放大再作答。",
          "右侧/底部答题卡显示已答和未答，可快速跳到某题。"
        ]
      },
      {
        "heading": "保存与交卷",
        "paragraphs": [],
        "bullets": [
          "系统会自动暂存；看到“已保存”再离开页面。已登录时换设备重新打开同一考试，会恢复最近一次未提交的草稿。",
          "交卷前检查答题卡，确认没有漏题；提交后通常不能再修改。"
        ]
      }
    ]
  },
  {
    "id": "student-学员-考试规则-时间与切屏",
    "title": "学员：考试规则、时间与切屏",
    "summary": "倒计时、迟到、切屏限制和重考规则在哪里看。",
    "category": "学员指南",
    "audience": [
      "student"
    ],
    "keywords": [
      "考试规则",
      "时间",
      "倒计时",
      "迟到",
      "切屏",
      "重考",
      "补考",
      "自动交卷"
    ],
    "permission": "project:answer",
    "sections": [
      {
        "heading": "时间",
        "paragraphs": [],
        "bullets": [
          "答题页会显示剩余时间；以服务器时间为准，不要依赖本机时钟。",
          "开考/截止时间由老师设置；迟到或超时可能无法进入或自动交卷。",
          "看到时间不足时先答容易的题，不要等到最后一秒才提交。"
        ]
      },
      {
        "heading": "切屏与重考",
        "paragraphs": [],
        "bullets": [
          "老师可限制切屏次数；超过限制可能自动交卷，答题时尽量不要切到其他应用。",
          "重考/补考由老师设置；需要重考时从「我的任务」进入新的答卷，历次成绩会保留。"
        ]
      }
    ]
  },
  {
    "id": "student-学员-答题卡-标记和界面",
    "title": "学员：答题卡、标记和界面",
    "summary": "答题卡跳题、标记/收藏、字号和手机布局怎么用。",
    "category": "学员指南",
    "audience": [
      "student"
    ],
    "keywords": [
      "答题卡",
      "标记",
      "收藏",
      "字号",
      "缩放",
      "上一题",
      "下一题",
      "手机",
      "图片"
    ],
    "permission": "project:answer",
    "sections": [
      {
        "heading": "答题卡",
        "paragraphs": [],
        "bullets": [
          "右侧或底部答题卡显示已答/未答，点题号可直接跳转。",
          "交卷前先看答题卡，确认没有漏题；标记/收藏只是给自己做记号，不影响得分。"
        ]
      },
      {
        "heading": "界面",
        "paragraphs": [],
        "bullets": [
          "右上角可调字号/缩放，图片题点击图片可以看大图。",
          "手机上题目和选项会自动纵向排列；如果显示异常，刷新页面或换最新浏览器。"
        ]
      }
    ]
  },
  {
    "id": "student-学员-成绩单-解析和错题练习",
    "title": "学员：成绩单、解析和错题练习",
    "summary": "交卷后看分数、解析、错题本和重练入口。",
    "category": "学员指南",
    "audience": [
      "student"
    ],
    "keywords": [
      "成绩单",
      "分数",
      "解析",
      "错题本",
      "练习册",
      "重练",
      "排名"
    ],
    "permission": "portal:student",
    "sections": [
      {
        "heading": "成绩与解析",
        "paragraphs": [],
        "bullets": [
          "交卷后在「我的任务」/成绩入口查看结果；老师允许时才显示答案、解析和排名。",
          "主观题可能需要老师批改后才出最终成绩；看到“待批改”不是系统出错。"
        ]
      },
      {
        "heading": "错题与练习",
        "paragraphs": [],
        "bullets": [
          "错题本会收集答错题，可按知识点或错误次数筛选，再进入练习。",
          "练习不影响正式考试成绩；需要重考请等老师开放新的考试/补考。"
        ]
      }
    ]
  },
  {
    "id": "teacher-新建考试或问卷",
    "title": "新建考试或问卷",
    "summary": "从空白、题库组卷或导入文件创建一份考试/问卷。",
    "category": "考试与问卷",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "新建",
      "考试",
      "问卷",
      "组卷",
      "导入",
      "创建"
    ],
    "permission": "project:create",
    "sections": [
      {
        "heading": "操作步骤",
        "paragraphs": [],
        "bullets": [
          "进入「教学 → 试卷」或「问卷」，点右上角「新建」。",
          "填写名称，选择「考试」或「问卷」。考试默认计分，问卷默认不判分。",
          "新建方式可选：空白新建、从题库组卷、导入试卷/问卷。",
          "创建后进入编辑器，先保存或发布，再把链接发给学员。"
        ]
      },
      {
        "heading": "考试和问卷的区别",
        "paragraphs": [],
        "bullets": [
          "考试有分值、正确答案、判分、成绩和排名等设置。",
          "问卷更偏向收集意见，默认不判分；仍可配置必填、截止时间和登录要求。"
        ]
      }
    ]
  },
  {
    "id": "teacher-试卷编辑器-题型-分值与发布",
    "title": "试卷编辑器：题型、分值与发布",
    "summary": "左侧加题、右侧改属性，保存后预览、发布和复制链接。",
    "category": "考试与问卷",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "编辑器",
      "题型",
      "分值",
      "必填",
      "保存",
      "发布",
      "预览",
      "复制链接"
    ],
    "permission": "project:update",
    "sections": [
      {
        "heading": "编辑题目",
        "paragraphs": [],
        "bullets": [
          "左侧面板选择题型或结构（题组、说明、分割线）添加到画布。",
          "选中题目后，右侧「题目」页签修改题干、选项、正确答案、分值和解析。",
          "「大纲」用于快速定位题目；「主题」可设置背景图和页眉图。",
          "改动后点右上角「保存」；未保存离开时系统会提示。"
        ]
      },
      {
        "heading": "发布与分享",
        "paragraphs": [],
        "bullets": [
          "点「发布考试」后，学员才能通过链接进入。",
          "列表里的「复制链接」生成答题地址；需要登录的设置会显示“需登录”。",
          "发布前建议点「预览答题页」走一遍手机和电脑效果。"
        ]
      }
    ]
  },
  {
    "id": "teacher-选项富文本与图片选项",
    "title": "选项富文本与图片选项",
    "summary": "选项可以是文字、加粗内容或图片；导入模板也支持图片选项。",
    "category": "考试与问卷",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "选项",
      "图片选项",
      "富文本",
      "插入图片",
      "Aa",
      "Word",
      "Excel"
    ],
    "permission": "project:update",
    "sections": [
      {
        "heading": "在编辑器里做图片选项",
        "paragraphs": [],
        "bullets": [
          "选中题目，在右侧「选项」行点「Aa / 富文本」按钮。",
          "在弹窗里输入文字或点图片按钮上传图片，点「确定」保存。",
          "选项图片在答题页显示为缩略图，点击图片可放大查看，不会误触选择。"
        ]
      },
      {
        "heading": "从模板导入图片选项",
        "paragraphs": [],
        "bullets": [
          "Excel：把图片贴在「选项A…选项H」对应的单元格里，单元格可以只有图片没有文字；图片要落在一个单元格高度内。",
          "Word：把图片放在「A.」这一行内，或紧接选项行的下一段。",
          "AI 智能导入也支持在选项行使用 [[IMG:n]] 图片标记。"
        ]
      }
    ]
  },
  {
    "id": "teacher-导入试卷-问卷",
    "title": "导入试卷/问卷",
    "summary": "导入向导三步走：选择来源、预览确认、选择去向。",
    "category": "导入与导出",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "导入",
      "Word",
      "Excel",
      "文本",
      "JSON",
      "AI",
      "识别",
      "模板"
    ],
    "permission": "project:update",
    "sections": [
      {
        "heading": "三种入口",
        "paragraphs": [],
        "bullets": [
          "新建时选择「导入试卷」。",
          "编辑器顶部「导入」菜单，可导入到当前试卷。",
          "题库中心「导入」用于把题目导入题库，不创建试卷。"
        ]
      },
      {
        "heading": "推荐格式",
        "paragraphs": [],
        "bullets": [
          "Word/Excel 模板适合批量题目；Excel 按题型分工作表，图片可按选项列归属。",
          "文本适合从聊天记录或文档里粘贴题目。",
          "JSON 用于系统导出的整卷备份；AI 智能识别适合版式不固定的文档和图片。"
        ]
      },
      {
        "heading": "预览与创建",
        "paragraphs": [],
        "bullets": [
          "解析后先核对题数、分值、答案和图片；有 warning 时按提示修正。",
          "确认无误后选择创建新试卷或加入现有位置。"
        ]
      }
    ]
  },
  {
    "id": "teacher-导出试卷-问卷本体",
    "title": "导出试卷/问卷本体",
    "summary": "列表或编辑器里的“导出”可下载完整 JSON 备份或带图片的 Word。",
    "category": "导入与导出",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "导出",
      "JSON",
      "Word",
      "备份",
      "图片",
      "本体",
      "下载"
    ],
    "permission": "project:detail",
    "sections": [
      {
        "heading": "两种格式",
        "paragraphs": [],
        "bullets": [
          "JSON 备份：包含名称、模式、完整设置和题目树，适合留档和迁移。",
          "Word 文档：按当前题目生成 .docx，题干、选项和描述里的图片会嵌入文档。"
        ]
      },
      {
        "heading": "入口与密码",
        "paragraphs": [],
        "bullets": [
          "项目列表行点「导出」，或编辑器顶部点「导出」。",
          "如果系统设置了导出密码，会要求输入密码；未设置时直接下载。",
          "JSON 备份会把题目/选项图片内嵌为 Base64（有单图和总量上限）；Word 里的图片也会内嵌，换服务器时不再依赖原附件目录。"
        ]
      }
    ]
  },
  {
    "id": "teacher-批改答卷-看数据与导出成绩",
    "title": "批改答卷、看数据与导出成绩",
    "summary": "考试交卷后，在批改/数据页处理待批改、查看统计和导出成绩。",
    "category": "批改与数据",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "批改",
      "答卷",
      "数据",
      "统计",
      "成绩",
      "导出",
      "待批改"
    ],
    "permission": "answer:list",
    "sections": [
      {
        "heading": "批改",
        "paragraphs": [],
        "bullets": [
          "教学列表或试卷设置页进入「批改/数据」，待批改数量会标在按钮上。",
          "客观题自动判分；主观题按采分点给分，可填写评语。",
          "AI 批改只给建议分，必须由老师复核后再提交。"
        ]
      },
      {
        "heading": "统计与导出",
        "paragraphs": [],
        "bullets": [
          "统计页看平均分、及格率、题目正确率和选项分布。",
          "导出答卷/成绩前确认筛选范围和时间段；没有导出权限时请管理员分配。"
        ]
      }
    ]
  },
  {
    "id": "teacher-题库中心-题目-组卷与题库导出",
    "title": "题库中心：题目、组卷与题库导出",
    "summary": "维护题库、导入题目、从题库组卷，或把题库导出成 Excel。",
    "category": "题库与组卷",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "题库",
      "题目",
      "组卷",
      "导入",
      "导出",
      "Excel",
      "标签",
      "章节"
    ],
    "permission": "repo:list",
    "sections": [
      {
        "heading": "题库管理",
        "paragraphs": [],
        "bullets": [
          "进入「题库中心」新建题库；题库下可维护题目、章节、难度和标签。",
          "题库导出会按题型分工作表生成 Excel；导出密码由系统设置控制。"
        ]
      },
      {
        "heading": "从题库组卷",
        "paragraphs": [],
        "bullets": [
          "新建考试时选择「从题库组卷」，按题型、数量、分值和难度抽题。",
          "题库题目列表支持按标签筛选；标签为空时先在编辑题目里补标签。",
          "组卷后仍可在编辑器里改题、排序和调整分值。"
        ]
      }
    ]
  },
  {
    "id": "teacher-班级-成员与考试分配",
    "title": "班级、成员与考试分配",
    "summary": "建班、加学员、把考试或题库分配给班级。",
    "category": "班级管理",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "班级",
      "成员",
      "学员",
      "分配",
      "授权",
      "注册",
      "学情"
    ],
    "permission": "class:list",
    "sections": [
      {
        "heading": "班级管理",
        "paragraphs": [],
        "bullets": [
          "进入「教学 → 班级」新建班级，添加或导入学员。",
          "班级可以分配考试/问卷和题库；学员登录后能在「我的任务」看到。",
          "班级资源有开放时间窗口，班级老师只能在全局时间范围内收紧。"
        ]
      }
    ]
  },
  {
    "id": "teacher-考试控制与发布设置",
    "title": "考试控制与发布设置",
    "summary": "限时、交卷时长、切屏、重考、排名和答案展示在哪里设置。",
    "category": "考试与问卷",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "考试设置",
      "限时",
      "时间",
      "切屏",
      "重考",
      "补考",
      "排名",
      "成绩单",
      "答案",
      "防作弊"
    ],
    "permission": "project:update",
    "sections": [
      {
        "heading": "时间与次数",
        "paragraphs": [],
        "bullets": [
          "在试卷「设置」里配置开始/结束时间、最短/最长交卷时长和重考/补考规则。",
          "未设置时间窗的考试按长期开放处理；班级分配的时间窗只能收窄，不能突破项目全局时间。",
          "修改时间或次数前先确认是否已有学员在作答，避免中途改变规则。"
        ]
      },
      {
        "heading": "防作弊与成绩展示",
        "paragraphs": [],
        "bullets": [
          "可设置最大切屏次数、随机题序、排名/成绩单可见性和答案解析可见性。",
          "答题白名单在「概述 → WHITELIST」里：可选系统用户或导入用户；名单在弹窗里增删，切换类型不会删除已有名单，点「保存」后生效。",
          "问卷默认不判分；需要成绩时在设置里开启计分，再配置答案和分值。",
          "规则由服务端裁决，前端隐藏按钮只是体验优化。"
        ]
      }
    ]
  },
  {
    "id": "teacher-题型-必填与跳转-计算规则",
    "title": "题型、必填与跳转/计算规则",
    "summary": "题目右侧的题型、必填、显隐、跳转和计算规则怎么配。",
    "category": "考试与问卷",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "题型",
      "必填",
      "显隐",
      "跳转",
      "计算",
      "规则",
      "依赖",
      "条件"
    ],
    "permission": "project:update",
    "sections": [
      {
        "heading": "基础属性",
        "paragraphs": [],
        "bullets": [
          "选中题目，在右侧「题目」页签设置题干、选项、正确答案、分值和解析。",
          "「基础」里控制必填、只读、占位提示等；「校验」里配置长度/格式限制。",
          "「考试」分组只有考试模式显示分值、答案和判分方式。"
        ]
      },
      {
        "heading": "规则",
        "paragraphs": [],
        "bullets": [
          "「规则」分组里的显隐、必填、跳转、计算都在属性面板内联配置，不弹窗；改完直接保存题目。",
          "跳转规则按条件跳到某题或结束；计算规则把前面题目的数值按求和/平均等方式写入本题。",
          "配置完用「预览答题页」实际走一遍条件，不要只看编辑器。"
        ]
      }
    ]
  },
  {
    "id": "teacher-预览-发布-关闭与复制链接",
    "title": "预览、发布、关闭与复制链接",
    "summary": "发布前预览，发布后复制链接；关闭收集不会删除已答卷。",
    "category": "考试与问卷",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "预览",
      "发布",
      "关闭",
      "复制链接",
      "分享",
      "登录",
      "截止",
      "停止收集"
    ],
    "permission": "project:publish",
    "sections": [
      {
        "heading": "发布前",
        "paragraphs": [],
        "bullets": [
          "点「预览答题页」检查电脑和手机布局、图片、选项和跳转。",
          "确认总分、答案、时间窗和登录要求；未发布的考试学员打不开。"
        ]
      },
      {
        "heading": "发布后",
        "paragraphs": [],
        "bullets": [
          "点「发布考试」开启收集；列表里的「复制链接」发给学员。",
          "需要登录/班级分配的考试，链接会显示对应提示；学员必须满足条件才能进入。",
          "「关闭」只停止新答卷，已收集答卷和成绩不会删除；可随时重新开启。"
        ]
      }
    ]
  },
  {
    "id": "teacher-用-ai-组卷-质检和题库体检",
    "title": "用 AI 组卷、质检和题库体检",
    "summary": "AI 可以抽题组卷、检查试卷和题库，但结果必须由老师复核。",
    "category": "AI 与效率",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "AI",
      "组卷",
      "质检",
      "题库体检",
      "错题重练",
      "模型",
      "建议"
    ],
    "permission": "ai:use",
    "sections": [
      {
        "heading": "可用能力",
        "paragraphs": [],
        "bullets": [
          "AI 组卷：按题型、数量、分值和难度从题库挑题，生成后仍要在编辑器里检查。",
          "AI 质检：检查重复题、缺分值、缺答案、难度分布和考点覆盖。",
          "题库体检：补难度/章节/标签/解析；错题重练：按薄弱考点推荐题目。"
        ]
      },
      {
        "heading": "注意",
        "paragraphs": [],
        "bullets": [
          "AI 只给建议，不替你发布或改分；采纳前核对题干、答案和图片。",
          "需要 AI 功能时由管理员在「系统设置 → AI」配置服务商和模型；模型未启用时入口会提示。",
          "AI 结果可能不准确，尤其是图片题、公式题和主观题。"
        ]
      }
    ]
  },
  {
    "id": "teacher-班级学员注册与审核",
    "title": "班级学员注册与审核",
    "summary": "班级成员怎么加、注册怎么审核、考试怎么分配给班级。",
    "category": "班级管理",
    "audience": [
      "teacher"
    ],
    "keywords": [
      "班级",
      "注册",
      "审核",
      "成员",
      "学员",
      "分配",
      "邀请"
    ],
    "permission": "class:register",
    "sections": [
      {
        "heading": "添加成员",
        "paragraphs": [],
        "bullets": [
          "进入「教学 → 班级」，可单个新增、批量导入或开放班级注册。",
          "开放注册后，学员提交申请，老师在班级里审核通过才加入。"
        ]
      },
      {
        "heading": "分配资源",
        "paragraphs": [],
        "bullets": [
          "班级可分配考试/问卷和题库；学员登录后在「我的任务」看到。",
          "授权班级老师时注意数据范围：班级老师只能管理自己的班级资源。"
        ]
      }
    ]
  }
];
