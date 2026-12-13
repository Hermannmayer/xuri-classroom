#!/usr/bin/env python3
"""Generate idempotent, logically consistent demo seed SQL (seed_demo.sql) for Xuri Classroom."""

import json
import random
from pathlib import Path

BCRYPT_123456 = "$2a$10$N.zmdr9k7uOCQb376NoUnuTJ8iAt6Z5EHsM8lE9lBOsl7iKTVKIUi"

ADMIN_ROLE_ID = "1457995481928998914"
TEACHER_ROLE_ID = "teacher"
STUDENT_ROLE_ID = "student"

CLASSES = [
    ("demo_class_elec", "2026春季·电工技能提升班", "elec2026"),
    ("demo_class_care", "2026春季·保育师资格冲刺班", "care2026"),
    ("demo_class_live", "2026春季·直播电商实战班", "live2026"),
]

STUDENT_NAMES = [
    "张明", "李华", "王芳", "刘洋", "陈静", "杨帆", "赵敏", "周杰",
    "吴婷", "郑磊", "孙悦", "马超", "朱琳", "胡伟", "林雪", "郭强",
    "何敏", "高翔", "罗娜", "梁涛", "宋佳", "谢军", "韩梅", "唐宇",
]

# ---------------------------------------------------------------------------
# 50 道互不重复的真实职培题库（电工 20 题 + 保育师 20 题 + 直播电商 10 题）
# ---------------------------------------------------------------------------

ELEC_BANK = [
    # 单选 10 题（每题 4 分，共 40 分）
    ("Radio", "低压配电系统中，将电气设备正常情况下不带电的金属外壳与大地可靠连接，称为？",
     ["保护接地", "工作接地", "重复接地", "防雷接地"], ["保护接地"],
     "保护接地用于限制故障时设备外壳对地电压，防止人员间接触电。", 4),
    ("Radio", "家庭与一般实训室插座回路中，防止人身直接触电的漏电保护器（RCD）额定剩余动作电流通常不应大于？",
     ["30mA", "100mA", "300mA", "500mA"], ["30mA"],
     "30mA 及以下、动作时间不超过 0.1s 的漏电保护器可有效防止人身触电致死。", 4),
    ("Radio", "使用数字万用表测量未知大小的交流电压时，量程开关应先拨至？",
     ["交流电压最高挡位", "直流电压最低挡位", "电阻挡", "电流挡"], ["交流电压最高挡位"],
     "先选最高量程试测，再视读数逐级下调，可避免过压烧毁表内元件。", 4),
    ("Radio", "低压验电笔（试电笔）正常发光时，说明被测导体对地电压一般不低于？",
     ["60V", "12V", "24V", "36V"], ["60V"],
     "常见氖管试电笔起辉电压约为 60V，使用前须在已知有电处验明完好。", 4),
    ("Radio", "我国规定在潮湿金属容器或狭窄导电场所作业时，安全特低电压限值应采用？",
     ["12V", "36V", "42V", "220V"], ["12V"],
     "特别潮湿或金属容器内作业应采用 12V 安全特低电压照明与电动工具。", 4),
    ("Radio", "在 10kV 及以下高压设备不停电巡视时，工作人员与带电体之间的最小安全距离为？",
     ["0.7m", "0.35m", "1.0m", "1.5m"], ["0.7m"],
     "依据《电力安全工作规程》，10kV 及以下设备无遮栏安全距离为 0.7m。", 4),
    ("Radio", "三相异步电动机采用星形-三角形（Y-Δ）降压启动时，启动电流约为直接三角形启动电流的？",
     ["1/3", "1/2", "1/√3", "2/3"], ["1/3"],
     "星形接法相电压降为 1/√3，线电流降为三角形直接启动的 1/3。", 4),
    ("Radio", "电气火灾发生后，在未确认切断电源前，严禁使用哪种灭火器扑救？",
     ["泡沫灭火器", "二氧化碳灭火器", "干粉灭火器", "七氟丙烷灭火器"], ["泡沫灭火器"],
     "水基泡沫具有导电性，带电扑救易引发触电与二次短路事故。", 4),
    ("Radio", "使用兆欧表（摇表）测量电动机定子绕组对地绝缘电阻前，必须先对被测设备进行？",
     ["停电、验电并充分放电", "通电预热 5 分钟", "短接电源进线", "拆除接地线后带电测"], ["停电、验电并充分放电"],
     "测量绝缘电阻前必须断电并放电，测毕也需再次放电以防残余电荷伤人。", 4),
    ("Radio", "交流接触器通电吸合后产生剧烈嗡嗡噪声，最常见的原因是？",
     ["铁芯极面有油污或短路环断裂", "主触头接线过粗", "环境湿度偏低", "电源频率过高"], ["铁芯极面有油污或短路环断裂"],
     "短路环断裂或极面锈蚀污物会导致磁通不均与铁芯振动发声。", 4),
    # 多选 5 题（每题 6 分，共 30 分）
    ("Checkbox", "在停电电气设备上进行检修作业，必须落实的四大技术安全措施包括哪些？",
     ["停电", "验电", "装设接地线", "悬挂标示牌和装设遮栏"], ["停电", "验电", "装设接地线", "悬挂标示牌和装设遮栏"],
     "停电、验电、接地、挂牌装遮栏是电气检修缺一不可的技术措施。", 6),
    ("Checkbox", "下列属于电工基本安全用具（可直接接触或操作带电部分）的有哪些？",
     ["绝缘棒（令克棒）", "绝缘夹钳", "高压验电器", "普通棉纱手套"], ["绝缘棒（令克棒）", "绝缘夹钳", "高压验电器"],
     "基本安全用具绝缘强度足以承受工作电压；普通棉纱手套不具绝缘防护能力。", 6),
    ("Checkbox", "发生低压触电事故时，正确的脱离电源方式包括哪些？",
     ["就近拉开电源开关或拔下插头", "用干燥木棒挑开触电者身上的导线", "戴绝缘手套用绝缘钳剪断导线", "直接徒手拉开触电者"],
     ["就近拉开电源开关或拔下插头", "用干燥木棒挑开触电者身上的导线", "戴绝缘手套用绝缘钳剪断导线"],
     "施救者必须先确保自身绝缘，严禁徒手接触触电者或潮湿导电体。", 6),
    ("Checkbox", "装设临时接地线时，下列操作要求正确的有哪些？",
     ["必须先接接地端，后接导体端", "拆除时先拆导体端，后拆接地端", "接地线截面不得小于 25mm² 多股软裸铜线", "可用缠绕方式代替专用线夹"],
     ["必须先接接地端，后接导体端", "拆除时先拆导体端，后拆接地端", "接地线截面不得小于 25mm² 多股软裸铜线"],
     "装设接地线应使用专用线夹固定，严禁缠绕，且装拆顺序不可颠倒。", 6),
    ("Checkbox", "导致配电线路异常发热并引发电气火灾的常见原因包括哪些？",
     ["线路长期过载运行", "导线接头松动导致接触电阻过大", "相间或相对地短路", "严格按载流量选用铜芯电缆"],
     ["线路长期过载运行", "导线接头松动导致接触电阻过大", "相间或相对地短路"],
     "过载、接触不良与短路均会在局部产生大量焦耳热。", 6),
    # 判断 3 题（每题 4 分，共 12 分）
    ("Judge", "任何电气设备在未经过验电确认无电压前，一律应视为有电设备，严禁触碰。",
     ["正确", "错误"], ["正确"], "停电后必须按电压等级使用合格验电器验电，严禁凭经验判断。", 4),
    ("Judge", "使用钳形电流表测量线路电流时，可以同时将三相导线一起钳入铁芯窗口内读数。",
     ["正确", "错误"], ["错误"], "三相平衡电流矢量和为零，钳形表每次只能钳入单根相线。", 4),
    ("Judge", "在同一配电变压器供电的 TN-S 系统中，保护零线（PE）与工作零线（N）应严格分开敷设。",
     ["正确", "错误"], ["正确"], "TN-S 系统中 PE 线专用于保护接零，严禁与 N 线混接或装设开关熔断器。", 4),
    # 简答 2 题（每题 9 分，共 18 分）
    ("Textarea", "简述停电检修作业中“停电—验电—接地—挂牌”四步法的核心操作要点与顺序要求。",
     None, "1.断开各方面可能来电的电源并形成明显断开点；2.用合格验电器在有电处自检后逐相验电；3.先接接地端后接导体端装设接地线；4.在开关操作把手悬挂“禁止合闸，有人工作”标示牌并设遮栏。",
     "重点考察步骤顺序、明显断开点与先接地端后导体端的规范。", 9),
    ("Textarea", "车间配电箱内某支路空开合闸即跳闸，请写出安全排查短路或漏电故障的基本思路。",
     None, "1.先断开总开关并验电挂牌，确保断电安全；2.断开该支路所有负载插头或分路，检查空开自身及出线端有无烧蚀异味；3.用兆欧表或万用表分段测量相间及相对地绝缘电阻，定位故障段或故障设备；4.排除故障复测绝缘合格后再恢复送电。",
     "核心在于先断电隔离再分段测绝缘，严禁盲目强送电。", 9),
]

CARE_BANK = [
    # 单选 10 题（每题 5 分，共 50 分）
    ("Radio", "托幼机构为 3~6 岁幼儿准备的日常饮用水，最适宜的水温与类型是？",
     ["35~40℃ 温白开水", "现榨冰镇果汁", "含糖乳酸菌饮料", "刚烧开的 85℃ 热水"], ["35~40℃ 温白开水"],
     "温白开水既保护幼儿消化道黏膜，又避免高糖摄入与烫伤风险。", 5),
    ("Radio", "使用含氯消毒液浸泡消毒幼儿日常餐具时，常用有效氯浓度一般应配制为？",
     ["250mg/L", "50mg/L", "1000mg/L", "2000mg/L"], ["250mg/L"],
     "常规餐具与物体表面预防性消毒常用 250mg/L 含氯消毒液浸泡或擦拭，之后清水冲净。", 5),
    ("Radio", "幼儿发生鼻出血时，保育员第一时间应引导幼儿采取的正确体位是？",
     ["坐位、身体稍前倾并按压鼻翼两侧", "仰头平躺防止血液流出", "剧烈用力擤鼻涕", "立即用干卫生纸塞满鼻腔深处"],
     ["坐位、身体稍前倾并按压鼻翼两侧"],
     "前倾坐位可防止血液倒流呛入气管，捏紧鼻翼 5~10 分钟配合冷敷额头可有效止血。", 5),
    ("Radio", "按照七步洗手法要求，幼儿用肥皂或洗手液揉搓双手的时间至少应不少于？",
     ["20 秒", "5 秒", "10 秒", "60 秒"], ["20 秒"],
     "规范揉搓 20 秒以上（内外夹弓大立腕）才能有效清除手部致病菌。", 5),
    ("Radio", "托幼机构室内每日开窗通风换气，通常建议上下午各通风至少？",
     ["30 分钟", "5 分钟", "10 分钟", "3 小时"], ["30 分钟"],
     "每日定时通风 2~3 次、每次不少于 30 分钟，可显著降低呼吸道传染病交叉传播风险。", 5),
    ("Radio", "发现幼儿突发高热（体温 39.2℃）伴精神萎靡时，保育员除物理降温外最应优先执行的是？",
     ["立即隔离观察、报告保健医并通知家长就医", "自行喂服成人退烧药", "用棉被捂汗直至退烧", "继续留班参加户外剧烈运动"],
     ["立即隔离观察、报告保健医并通知家长就医"],
     "保育员严禁擅自给药或捂汗，须第一时间隔离报告并联系家长规范诊疗。", 5),
    ("Radio", "为 1~3 岁婴幼儿冲调配方奶粉时，一般推荐的适宜水温范围是？",
     ["40~50℃", "20~25℃", "75~85℃", "100℃ 沸水"], ["40~50℃"],
     "40~50℃ 温开水能充分溶解奶粉且避免破坏维生素与益生菌活性。", 5),
    ("Radio", "幼儿在进餐过程中不慎被食物卡喉、无法发声且面色发紫，应立即实施？",
     ["海姆立克腹部冲击急救法", "立即喂一大口温水冲下", "让幼儿平躺拍打胸口", "等待 10 分钟看能否自行咳出"],
     ["海姆立克腹部冲击急救法"],
     "气道完全梗阻黄金抢救时间仅数分钟，应立即规范实施海姆立克急救并呼叫 120。", 5),
    ("Radio", "保育员在清洁活动室地面时，拖把的正确清洗与存放原则是？",
     ["分区专用、用后清洗消毒并悬挂晾干", "卫生间与教室共用一把拖把", "浸泡在脏水桶中过夜备用", "干湿混用且无需定期消毒"],
     ["分区专用、用后清洗消毒并悬挂晾干"],
     "不同功能区域清洁工具须有明显标识并分区存放，避免交叉污染。", 5),
    ("Radio", "幼儿午睡时，保育员巡视检查的合理频次一般为？",
     ["每 10~15 分钟巡视一次", "入睡后只需在起床前看一次", "每小时看一次即可", "只需在门口听声音不用走近"],
     ["每 10~15 分钟巡视一次"],
     "定时近距离巡视可及时发现踢被、蒙头睡、呼吸异常或遗尿等情况。", 5),
    # 多选 5 题（每题 7 分，共 35 分）
    ("Checkbox", "托幼机构晨检“一摸二看三问四查”制度包含以下哪些环节？",
     ["一摸：摸额头及颈部有无发热或淋巴结肿大", "二看：看精神面貌、面色、咽部与手足皮肤", "三问：询问在家饮食、睡眠及大小便情况", "四查：检查衣兜有无尖锐物、药品或细小珠子"],
     ["一摸：摸额头及颈部有无发热或淋巴结肿大", "二看：看精神面貌、面色、咽部与手足皮肤", "三问：询问在家饮食、睡眠及大小便情况", "四查：检查衣兜有无尖锐物、药品或细小珠子"],
     "晨检四步法是把好传染病与意外伤害入园第一道关的核心制度。", 7),
    ("Checkbox", "以下哪些措施有助于预防幼儿在幼儿园内发生烫伤意外？",
     ["热汤热饭端入教室前先晾至适宜温度", "饮水机热水龙头加装儿童安全锁", "消毒液与开水壶放置在幼儿无法触及的高处", "让小班幼儿自行端滚烫汤碗分餐"],
     ["热汤热饭端入教室前先晾至适宜温度", "饮水机热水龙头加装儿童安全锁", "消毒液与开水壶放置在幼儿无法触及的高处"],
     "严禁让幼儿接触高温容器与热水源，分餐温度须提前检测。", 7),
    ("Checkbox", "幼儿户外活动前，保育员需要重点做好的安全与照护准备包括？",
     ["检查场地器械有无松动或尖锐突出物", "检查幼儿鞋带是否系牢、着装是否便于活动", "准备适量温水与擦汗毛巾", "活动前让幼儿大量饮用冰水"],
     ["检查场地器械有无松动或尖锐突出物", "检查幼儿鞋带是否系牢、着装是否便于活动", "准备适量温水与擦汗毛巾"],
     "场地排查、着装检查与饮水擦汗准备可显著降低户外跌伤与受凉风险。", 7),
    ("Checkbox", "下列关于幼儿园玩具与图书消毒的做法，正确的有哪些？",
     ["塑料积木每周用含氯消毒液浸泡后清水冲净晾干", "毛绒玩具定期清洗并在阳光下暴晒", "绘本图书采用紫外线灯照射或翻页晾晒消毒", "所有玩具直接用 84 原液喷洒后立即给幼儿玩"],
     ["塑料积木每周用含氯消毒液浸泡后清水冲净晾干", "毛绒玩具定期清洗并在阳光下暴晒", "绘本图书采用紫外线灯照射或翻页晾晒消毒"],
     "84 原液浓度过高且刺激性强，必须按比例稀释并在消毒后充分漂洗或通风。", 7),
    ("Checkbox", "面对幼儿入园分离焦虑哭闹，保育员恰当的安抚策略包括？",
     ["蹲下身轻声共情并给予温暖拥抱", "用幼儿感兴趣的绘本或玩具自然转移注意力", "与家长约定简短清晰的告别仪式", "严厉训斥并威胁不许哭"],
     ["蹲下身轻声共情并给予温暖拥抱", "用幼儿感兴趣的绘本或玩具自然转移注意力", "与家长约定简短清晰的告别仪式"],
     "温和接纳情绪并建立安全依恋关系是缓解分离焦虑的关键。", 7),
    # 判断 3 题（每题 5 分，共 15 分）
    ("Judge", "幼儿饭前便后、户外活动归来及接触公共玩具后，均应使用流动水和肥皂规范洗手。",
     ["正确", "错误"], ["正确"], "关键节点坚持规范洗手是阻断手足口病、诺如病毒传播的最有效手段。", 5),
    ("Judge", "配置含氯消毒液时，为了增强消毒效果，可以把 84 消毒液与洁厕灵混合在一起使用。",
     ["正确", "错误"], ["错误"], "84 消毒液（次氯酸钠）与酸性洁厕灵混合会产生剧毒氯气，严禁混用。", 5),
    ("Judge", "幼儿午睡起床穿衣时，应鼓励大中班幼儿在保育员指导下自己练习穿脱，培养生活自理能力。",
     ["正确", "错误"], ["正确"], "保教结合要求在生活环节中循序渐进培养幼儿自理能力。", 5),
    # 简答 2 题（每题 10 分，题库备用）
    ("Textarea", "简述幼儿午睡巡视期间的“一看二听三摸四调”具体观察与处置要点。",
     None, "一看睡姿、面色与有无蒙头；二听呼吸是否均匀、有无鼾声或咳嗽；三摸额头体温及颈背出汗情况；四及时调整踢掉的被褥、室内温湿度及异常体位，发现高热或呼吸异常立即报告保健医。",
     "重点考察午睡安全巡视的系统化动作与异常处置闭环。", 10),
    ("Textarea", "某小班幼儿进餐时突然剧烈咳嗽、双手抓颈且无法发声，请简述现场急救与后续报告流程。",
     None, "1.立即判断为气道异物完全梗阻，同步呼喊搭班老师拨打 120 并通知保健医；2.立即站/跪于幼儿身后实施海姆立克腹部冲击（肚脐上方两指处快速向内向上冲击）直至异物排出；3.若失去意识立即转心肺复苏；4.异物排出后仍须送医排查气道损伤，并完成家长沟通与事故记录。",
     "考察气道梗阻黄金急救步骤、分工呼救及家园闭环。", 10),
]

LIVE_BANK = [
    # 单选 6 题（每题 10 分，共 60 分）
    ("Radio", "直播带货口播中，以下哪种宣传用语最容易触发平台违规或《广告法》极限词处罚？",
     ["全网最低价、绝对第一、根治一切问题", "今日直播间专属满减补贴", "支持七天无理由退换货", "精选新疆长绒棉面料"],
     ["全网最低价、绝对第一、根治一切问题"],
     "极限词与医疗功效夸大宣称属于直播合规高危红线。", 10),
    ("Radio", "衡量直播间内容能否留住自然流量的核心指标通常是？",
     ["人均停留时长与互动率", "主播粉丝历史总数", "直播间背景墙颜色", "开播前海报字体大小"],
     ["人均停留时长与互动率"],
     "停留时长、评论/点赞互动率与转化率直接影响推荐算法是否继续推流。", 10),
    ("Radio", "直播间投流复盘时，单场付费推广投入产出比（ROI）的计算公式为？",
     ["付费成交额 ÷ 付费推广花费", "总观看人数 ÷ 点赞数", "商品原价 ÷ 成本价", "直播时长 ÷ 场观人数"],
     ["付费成交额 ÷ 付费推广花费"],
     "ROI 用于评估投放效率，需结合商品毛利率测算保本 ROI 线。", 10),
    ("Radio", "新开播的冷启动直播间，在排品结构上通常建议先用哪类商品拉起人气与停留？",
     ["高性价比引流福利款", "客单价最高的高利润旗舰款", "库存仅剩 1 件的冷门尾货", "无明确卖点的配件"],
     ["高性价比引流福利款"],
     "引流款降低决策门槛，可快速提升点击、停留与首单转化，撬动自然流量。", 10),
    ("Radio", "直播间出现“进入率高但 30 秒内流失严重”现象，最优先应该优化的环节是？",
     ["前 30 秒开场话术、画面节奏与痛点钩子", "更换财务对账表格模板", "增加物流纸箱厚度", "延长下播时间至次日凌晨"],
     ["前 30 秒开场话术、画面节奏与痛点钩子"],
     "进房即走说明封面/标题预期与直播间承接画面、话术不匹配。", 10),
    ("Radio", "在直播间商品讲解的“FABE”法则中，字母“B”代表的是？",
     ["给消费者带来的核心利益（Benefit）", "商品条形码编号", "主播个人履历", "仓库发货批次"],
     ["给消费者带来的核心利益（Benefit）"],
     "FABE 依次为属性 Feature、优势 Advantage、利益 Benefit、证据 Evidence。", 10),
    # 多选 2 题（每题 10 分，共 20 分）
    ("Checkbox", "一场高转化直播的完整复盘应重点拆解哪些核心数据漏斗？",
     ["曝光进入率（点击率）", "人均停留时长与互动率", "商品点击率与下单转化率", "客单价与退款率"],
     ["曝光进入率（点击率）", "人均停留时长与互动率", "商品点击率与下单转化率", "客单价与退款率"],
     "逐层漏斗拆解才能精准定位卡点在流量、承接还是转化环节。", 10),
    ("Checkbox", "直播电商运营中，避免售后高退款率的有效前置动作包括？",
     ["直播中如实展示尺码、材质与色差细节", "明确告知发货时效与售后保障政策", "在商品详情页补充清晰使用说明", "故意夸大功效诱导冲动下单"],
     ["直播中如实展示尺码、材质与色差细节", "明确告知发货时效与售后保障政策", "在商品详情页补充清晰使用说明"],
     "降低预期落差是控制退货率与提升店铺体验分的根本方式。", 10),
    # 判断 2 题（每题 10 分，共 20 分）
    ("Judge", "直播间挂车商品的价格与口播承诺的赠品政策必须与实际下单页保持一致，避免虚假宣传处罚。",
     ["正确", "错误"], ["正确"], "货不对板或虚假赠品承诺会触发平台扣分与消费者投诉。", 10),
    ("Judge", "千川/随心推等付费投流只要预算足够大，即使直播间话术和选品很差也能稳定盈利。",
     ["正确", "错误"], ["错误"], "投流是放大器，底层选品力、主播承接力与转化率不达标只会加速亏损。", 10),
]

ELEC_ESSAY_RESPONSES = {
    "demo_q_elec_19": [
        # 高分档
        "停电检修必须严格按顺序执行：首先断开各方面可能来电的断路器和隔离开关，形成明显断开点；其次使用电压等级相符且在有电处校验完好的验电器逐相验电；确认无电后立即装设接地线，装设时先接接地端再接导体端（拆除相反）；最后在操作把手悬挂“禁止合闸，有人工作”标示牌并装设安全遮栏。",
        # 中等档
        "先拉闸停电，然后用验电笔验电确认没电，再挂接地线防止突然来电，最后挂上有人工作的警示牌。装接地线要先接地那头再接导线。",
        # 较弱档
        "停电以后直接挂牌子检修，有必要的时候测一下有没有电，注意别碰到电线就行。",
    ],
    "demo_q_elec_20": [
        "第一步先断开总电源开关并验电挂牌，严禁反复强行合闸；第二步断开该支路所有负载插头，检查空开接线柱有无过热烧蚀痕迹；第三步用万用表和兆欧表分段测量相线之间、相线对地的绝缘电阻，快速锁定是线路绝缘破损还是某台设备漏电短路；故障排除并复测绝缘合格后再试送电。",
        "先停电把这一路的设备插头全拔了，看看空开本身坏没坏，再用万用表测线路有没有短路或者接地，找到坏的线路修好再合闸。",
        "合闸跳闸一般是短路了，可以换一个大一点的空气开关试试，或者把线重新拧紧。",
    ],
}


def sql_str(val):
    if val is None:
        return "NULL"
    s = str(val).replace("\\", "\\\\").replace("'", "\\'")
    return f"'{s}'"


def make_question(qid, qtype, title, options=None, answer=None, analysis="", score=5):
    mode = "onlyOne"
    if qtype == "Checkbox":
        mode = "selectAll"
    elif qtype == "Textarea":
        mode = "manual"
    attr = {
        "required": True,
        "examScore": float(score),
        "examAnalysis": analysis,
        "examAnswerMode": mode,
    }
    q = {
        "id": qid,
        "type": qtype,
        "title": title,
        "attribute": attr,
    }
    if options:
        answer_set = set(answer or [])
        children = []
        for i, opt in enumerate(options):
            oid = f"{qid}_opt_{i + 1}"
            opt_attr = {}
            if opt in answer_set:
                opt_attr["examCorrectAnswer"] = oid
            children.append({
                "id": oid,
                "type": "Option",
                "title": opt,
                "attribute": opt_attr,
            })
        q["children"] = children
    elif qtype == "Textarea":
        oid = f"{qid}_opt_1"
        opt_attr = {}
        if isinstance(answer, str) and answer:
            opt_attr["examCorrectAnswer"] = answer
        q["children"] = [{
            "id": oid,
            "type": "Option",
            "title": "",
            "attribute": opt_attr,
        }]
    elif qtype in ("Score", "FillBlank"):
        oid = f"{qid}_opt_1"
        q["children"] = [{
            "id": oid,
            "type": "Option",
            "title": "",
            "attribute": {},
        }]
    return q


def build_realistic_answer(questions, rng, accuracy, grade_status="graded", forced_wrong_ids=None):
    """逐题生成逻辑自洽的 answer JSON、exam_info.questionScore 并实时累加真实 exam_score。"""
    forced_wrong = set(forced_wrong_ids or [])
    answer_map = {}
    q_scores = {}
    total_score = 0.0

    for q in questions:
        qid = q["id"]
        qtype = q["type"]
        full_score = float(q["attribute"].get("examScore", 0))
        children = q.get("children", [])

        if qtype in ("Radio", "Judge"):
            correct_ids = [c["id"] for c in children if c.get("attribute", {}).get("examCorrectAnswer")]
            wrong_ids = [c["id"] for c in children if c["id"] not in correct_ids]
            is_right = (qid not in forced_wrong) and (rng.random() < accuracy)
            if is_right and correct_ids:
                picked = correct_ids[0]
                got = full_score
            else:
                picked = rng.choice(wrong_ids) if wrong_ids else children[0]["id"]
                got = 0.0
            answer_map[qid] = {picked: True}
            q_scores[qid] = got
            total_score += got

        elif qtype == "Checkbox":
            correct_ids = [c["id"] for c in children if c.get("attribute", {}).get("examCorrectAnswer")]
            wrong_ids = [c["id"] for c in children if c["id"] not in correct_ids]
            is_right = (qid not in forced_wrong) and (rng.random() < accuracy)
            if is_right and correct_ids:
                picked_ids = list(correct_ids)
                got = full_score
            else:
                # 少选一项或混入一项错误选项
                if len(correct_ids) > 1:
                    picked_ids = correct_ids[:-1]
                elif wrong_ids:
                    picked_ids = [wrong_ids[0]]
                else:
                    picked_ids = [children[0]["id"]]
                got = 0.0
            answer_map[qid] = {oid: True for oid in picked_ids}
            q_scores[qid] = got
            total_score += got

        elif qtype == "Textarea":
            oid = children[0]["id"]
            tiers = ELEC_ESSAY_RESPONSES.get(qid, [
                "已掌握核心安全与操作规范，能够按标准流程完成处置并做好记录。",
                "了解基本操作步骤，部分细节还需结合实训进一步熟练。",
                "仅记住大致方向，具体规范流程需要复习巩固。",
            ])
            if accuracy >= 0.82:
                tier_idx = 0
                ratio = 0.9
            elif accuracy >= 0.65:
                tier_idx = 1
                ratio = 0.7
            else:
                tier_idx = 2
                ratio = 0.45
            answer_map[qid] = {oid: tiers[tier_idx]}
            if grade_status == "graded":
                got = round(full_score * ratio, 1)
                q_scores[qid] = got
                total_score += got

    exam_info = {"questionScore": q_scores}
    return answer_map, exam_info, round(total_score, 1)


def build_sql():
    rng = random.Random(20260401)
    lines = [
        "-- Auto-generated by scripts/demo/generate_demo_seed.py",
        "SET NAMES utf8mb4;",
        "SET FOREIGN_KEY_CHECKS = 0;",
        "",
        "-- 1. 系统基础设置",
        "UPDATE `t_sys_info` SET `name` = '旭日云课堂 · 演示体验中心', `description` = '职业技能培训与在线考试演示体验平台' WHERE `id` = '1';",
        "",
    ]

    # 2. 班级 (t_dept)
    lines.append("-- 2. 虚拟培训班级")
    for idx, (cid, cname, scode) in enumerate(CLASSES, start=1):
        lines.append(
            f"INSERT INTO `t_dept` (`id`, `parent_id`, `dept_type`, `class_kind`, `allow_register`, `name`, `short_name`, `code`, `manager_id`, `valid_from`, `valid_to`, `sort_code`, `is_deleted`) "
            f"VALUES ({sql_str(cid)}, '1', 'class', 'teaching', 1, {sql_str(cname)}, {sql_str(scode)}, {sql_str(scode)}, 'demo_teacher_id', DATE_SUB(NOW(), INTERVAL 30 DAY), DATE_ADD(NOW(), INTERVAL 180 DAY), {idx}, 0) "
            f"ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `valid_to` = VALUES(`valid_to`), `is_deleted` = 0;"
        )
    lines.append("")

    # 3. 固定体验账号 + 24 名虚拟学员
    lines.append("-- 3. 固定体验账号与 24 名虚拟学员")
    fixed_users = [
        ("demo_admin_id", "demo_admin", "演示管理员", "staff", "1", ADMIN_ROLE_ID),
        ("demo_teacher_id", "demo_teacher", "演示讲师", "staff", "demo_class_elec", TEACHER_ROLE_ID),
        ("demo_student_id", "demo_student", "演示学员", "student", "demo_class_care", STUDENT_ROLE_ID),
    ]
    for uid, uname, realname, utype, dept_id, role_id in fixed_users:
        lines.append(
            f"INSERT INTO `t_user` (`id`, `name`, `dept_id`, `phone`, `status`, `user_type`, `ui_theme`, `is_deleted`) "
            f"VALUES ({sql_str(uid)}, {sql_str(realname)}, {sql_str(dept_id)}, '13800000000', 1, {sql_str(utype)}, 'light', 0) "
            f"ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `status` = 1, `is_deleted` = 0;"
        )
        lines.append(
            f"INSERT INTO `t_account` (`id`, `user_type`, `user_id`, `auth_type`, `auth_account`, `auth_secret`, `status`, `is_deleted`) "
            f"VALUES ({sql_str('acc_' + uid)}, 'SysUser', {sql_str(uid)}, 'PWD', {sql_str(uname)}, {sql_str(BCRYPT_123456)}, 1, 0) "
            f"ON DUPLICATE KEY UPDATE `auth_secret` = VALUES(`auth_secret`), `status` = 1, `is_deleted` = 0;"
        )
        lines.append(
            f"INSERT INTO `t_user_role` (`id`, `user_type`, `user_id`, `role_id`) "
            f"VALUES ({sql_str('ur_' + uid)}, 'SysUser', {sql_str(uid)}, {sql_str(role_id)}) "
            f"ON DUPLICATE KEY UPDATE `role_id` = VALUES(`role_id`);"
        )
    for cid, _, _ in CLASSES:
        lines.append(
            f"INSERT IGNORE INTO `t_user_dept` (`id`, `user_id`, `dept_id`) VALUES ({sql_str('ud_teacher_' + cid)}, 'demo_teacher_id', {sql_str(cid)});"
        )
        lines.append(
            f"INSERT INTO `t_class_partner` (`id`, `dept_id`, `user_id`, `access_level`, `is_deleted`, `create_by`) "
            f"VALUES ({sql_str('cp_teacher_' + cid)}, {sql_str(cid)}, 'demo_teacher_id', 2, 0, 'demo_admin_id') "
            f"ON DUPLICATE KEY UPDATE `access_level` = 2, `is_deleted` = 0;"
        )
    lines.append(
        "INSERT IGNORE INTO `t_user_dept` (`id`, `user_id`, `dept_id`) VALUES ('ud_student_care', 'demo_student_id', 'demo_class_care');"
    )

    for i, sname in enumerate(STUDENT_NAMES, start=1):
        uid = f"demo_stu_{i:02d}"
        uname = f"stu{i:02d}"
        phone = f"1380000{i:04d}"
        cid = CLASSES[(i - 1) % len(CLASSES)][0]
        lines.append(
            f"INSERT INTO `t_user` (`id`, `name`, `dept_id`, `phone`, `status`, `user_type`, `ui_theme`, `is_deleted`) "
            f"VALUES ({sql_str(uid)}, {sql_str(sname)}, {sql_str(cid)}, {sql_str(phone)}, 1, 'student', 'light', 0) "
            f"ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `dept_id` = VALUES(`dept_id`), `is_deleted` = 0;"
        )
        lines.append(
            f"INSERT INTO `t_account` (`id`, `user_type`, `user_id`, `auth_type`, `auth_account`, `auth_secret`, `status`, `is_deleted`) "
            f"VALUES ({sql_str('acc_' + uid)}, 'SysUser', {sql_str(uid)}, 'PWD', {sql_str(uname)}, {sql_str(BCRYPT_123456)}, 1, 0) "
            f"ON DUPLICATE KEY UPDATE `auth_secret` = VALUES(`auth_secret`), `is_deleted` = 0;"
        )
        lines.append(
            f"INSERT INTO `t_user_role` (`id`, `user_type`, `user_id`, `role_id`) VALUES ({sql_str('ur_' + uid)}, 'SysUser', {sql_str(uid)}, {sql_str(STUDENT_ROLE_ID)}) "
            f"ON DUPLICATE KEY UPDATE `role_id` = VALUES(`role_id`);"
        )
        lines.append(
            f"INSERT IGNORE INTO `t_user_dept` (`id`, `user_id`, `dept_id`) VALUES ({sql_str('ud_' + uid)}, {sql_str(uid)}, {sql_str(cid)});"
        )
    lines.append("")

    # 4. 3 套高仿真职培题库（共 50 道互不重复真题）
    lines.append("-- 4. 3 套职培标准题库（共 50 道互不重复题目）")
    repos = [
        ("demo_repo_elec", "电工安全与实操模拟题库", "电工", "覆盖保护接地、漏电保护、万用表/兆欧表、停电验电接地四步法与触电急救"),
        ("demo_repo_care", "保育师职业技能模拟题库", "保育师", "覆盖晨检四步法、消毒配比、七步洗手法、午睡巡视与海姆立克急救"),
        ("demo_repo_live", "直播电商实战模拟题库", "直播电商", "覆盖直播合规红线、流量停留指标、投流 ROI 复盘与 FABE 讲解法则"),
    ]
    for rid, rname, rcat, rdesc in repos:
        lines.append(
            f"INSERT INTO `t_repo` (`id`, `name`, `description`, `category`, `mode`, `shared`, `is_practice`, `create_by`) "
            f"VALUES ({sql_str(rid)}, {sql_str(rname)}, {sql_str(rdesc)}, {sql_str(rcat)}, 'exam', 1, 1, 'demo_admin_id') "
            f"ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `description` = VALUES(`description`);"
        )
        lines.append(
            f"INSERT INTO `t_repo_partner` (`id`, `repo_id`, `user_id`, `access_level`, `create_by`) "
            f"VALUES ({sql_str('rp_teacher_' + rid)}, {sql_str(rid)}, 'demo_teacher_id', 2, 'demo_admin_id') "
            f"ON DUPLICATE KEY UPDATE `access_level` = 2;"
        )

    def emit_bank(bank, prefix, repo_id, category):
        out_qs = []
        for idx, (qtype, title, opts, ans, analysis, score) in enumerate(bank, start=1):
            qid = f"{prefix}_{idx:02d}"
            q = make_question(qid, qtype, title, opts, ans, analysis, score)
            out_qs.append(q)
            lines.append(
                f"INSERT INTO `t_template` (`id`, `repo_id`, `name`, `question_type`, `template`, `category`, `create_by`) "
                f"VALUES ({sql_str(qid)}, {sql_str(repo_id)}, {sql_str(q['title'])}, {sql_str(q['type'])}, {sql_str(json.dumps(q, ensure_ascii=False))}, {sql_str(category)}, 'demo_admin_id') "
                f"ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `template` = VALUES(`template`);"
            )
        return out_qs

    elec_questions = emit_bank(ELEC_BANK, "demo_q_elec", "demo_repo_elec", "电工")
    care_questions = emit_bank(CARE_BANK, "demo_q_care", "demo_repo_care", "保育师")
    live_questions = emit_bank(LIVE_BANK, "demo_q_live", "demo_repo_live", "直播电商")
    lines.append("")

    # 5. 4 场考试与问卷项目（live 草稿正确引用直播题库；care 测验开启练习模式便于体验错题本联动）
    lines.append("-- 5. 4 场考试与问卷项目")
    care_exam_qs = care_questions[:18]  # 10 单选(50) + 5 多选(35) + 3 判断(15) = 100 分
    elec_exam_qs = elec_questions       # 10 单选(40) + 5 多选(30) + 3 判断(12) + 2 简答(18) = 100 分
    live_draft_qs = live_questions[:8]  # 6 单选 + 2 多选 = 80 分

    proj_care_survey = {"id": "demo_proj_care_exam", "type": "Survey", "title": "保育师随堂测验（体验卷）", "children": care_exam_qs}
    proj_elec_survey = {"id": "demo_proj_elec_exam", "type": "Survey", "title": "电工上岗前综合模拟考", "children": elec_exam_qs}
    proj_live_survey = {"id": "demo_proj_live_draft", "type": "Survey", "title": "直播电商运营摸底测试（草稿）", "children": live_draft_qs}
    proj_sat_survey = {
        "id": "demo_proj_sat_survey",
        "type": "Survey",
        "title": "2026 春季班教学满意度调研问卷",
        "children": [
            make_question("sat_q1", "Radio", "您对本学期课程整体安排是否满意？", ["非常满意", "满意", "一般", "不满意"]),
            make_question("sat_q2", "Score", "请为讲师授课清晰度打分（1-5分）"),
            make_question("sat_q3", "Textarea", "您对后续实操课程有哪些建议？"),
        ],
    }

    projects = [
        ("demo_proj_care_exam", "保育师随堂测验（体验卷）", "保育师", proj_care_survey, 1, "exam", True),
        ("demo_proj_elec_exam", "电工上岗前综合模拟考", "电工", proj_elec_survey, 1, "exam", False),
        ("demo_proj_live_draft", "直播电商运营摸底测试（草稿）", "直播电商", proj_live_survey, 0, "exam", True),
        ("demo_proj_sat_survey", "2026 春季班教学满意度调研问卷", "教学调研", proj_sat_survey, 1, "survey", False),
    ]
    for pid, pname, pcat, psurvey, pstatus, pmode, exercise_mode in projects:
        exam_setting = {"calculateMode": "system"}
        if pmode == "exam":
            exam_setting["exerciseMode"] = exercise_mode
            exam_setting["answerAnalysis"] = True
            exam_setting["scoreEnabled"] = True
        setting = json.dumps({
            "status": pstatus,
            "mode": pmode,
            "answerSetting": {
                "anonymous": True,
                "questionNumber": True,
                "progressBar": True,
            },
            "submittedSetting": {},
            "examSetting": exam_setting,
        }, ensure_ascii=False)
        lines.append(
            f"INSERT INTO `t_project` (`id`, `parent_id`, `name`, `category`, `survey`, `setting`, `status`, `mode`, `is_deleted`, `create_by`) "
            f"VALUES ({sql_str(pid)}, '0', {sql_str(pname)}, {sql_str(pcat)}, {sql_str(json.dumps(psurvey, ensure_ascii=False))}, {sql_str(setting)}, {pstatus}, {sql_str(pmode)}, 0, 'demo_admin_id') "
            f"ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `survey` = VALUES(`survey`), `setting` = VALUES(`setting`), `status` = VALUES(`status`), `is_deleted` = 0;"
        )
        lines.append(
            f"INSERT INTO `t_project_partner` (`id`, `project_id`, `type`, `status`, `user_id`, `access_level`, `create_by`) "
            f"VALUES ({sql_str('pp_admin_' + pid)}, {sql_str(pid)}, 2, 0, 'demo_admin_id', 3, 'demo_admin_id') "
            f"ON DUPLICATE KEY UPDATE `type` = 2, `access_level` = 3;"
        )
        lines.append(
            f"INSERT INTO `t_project_partner` (`id`, `project_id`, `type`, `status`, `user_id`, `access_level`, `create_by`) "
            f"VALUES ({sql_str('pp_teacher_' + pid)}, {sql_str(pid)}, 2, 0, 'demo_teacher_id', 2, 'demo_admin_id') "
            f"ON DUPLICATE KEY UPDATE `type` = 2, `access_level` = 2;"
        )

    # 5.1 补齐默认场次 (t_project_session)
    lines.append("-- 5.1 已发布项目的默认开放场次")
    sessions = [
        ("demo_sess_care", "demo_proj_care_exam", "默认场次", "demo_care_exam_2026", "demo_class_care"),
        ("demo_sess_elec", "demo_proj_elec_exam", "默认场次", "demo_elec_exam_2026", "demo_class_elec"),
        ("demo_sess_sat", "demo_proj_sat_survey", "默认场次", "demo_sat_survey_2026", "demo_class_care,demo_class_elec,demo_class_live"),
    ]
    for sid, pid, sname, stoken, class_ids in sessions:
        lines.append(
            f"INSERT INTO `t_project_session` (`id`, `project_id`, `name`, `token`, `status`, `class_ids`, `is_default`, `is_deleted`, `create_by`) "
            f"VALUES ({sql_str(sid)}, {sql_str(pid)}, {sql_str(sname)}, {sql_str(stoken)}, 1, {sql_str(class_ids)}, 1, 0, 'demo_admin_id') "
            f"ON DUPLICATE KEY UPDATE `status` = 1, `is_default` = 1, `is_deleted` = 0;"
        )

    class_resources = [
        ("cr_care_exam", "demo_class_care", "demo_proj_care_exam"),
        ("cr_elec_exam", "demo_class_elec", "demo_proj_elec_exam"),
        ("cr_live_draft", "demo_class_live", "demo_proj_live_draft"),
        ("cr_sat_care", "demo_class_care", "demo_proj_sat_survey"),
        ("cr_sat_elec", "demo_class_elec", "demo_proj_sat_survey"),
        ("cr_sat_live", "demo_class_live", "demo_proj_sat_survey"),
    ]
    for cr_id, cid, pid in class_resources:
        lines.append(
            f"INSERT INTO `t_class_resource` (`id`, `class_id`, `resource_type`, `resource_id`, `status`, `assigned_by`, `is_deleted`, `create_by`) "
            f"VALUES ({sql_str(cr_id)}, {sql_str(cid)}, 'project', {sql_str(pid)}, 1, 'demo_admin_id', 0, 'demo_admin_id') "
            f"ON DUPLICATE KEY UPDATE `status` = 1, `is_deleted` = 0;"
        )
    lines.append("")

    # 6. 100% 逻辑自洽的答卷数据 (t_answer)
    lines.append("-- 6. 逻辑自洽的虚拟答卷（逐题作答 + 实时累加分值）")
    # 6.1 保育师测验 15 份虚拟学员答卷
    for i in range(1, 16):
        aid = f"demo_ans_care_{i:02d}"
        uid = f"demo_stu_{i:02d}"
        days_ago = i % 14
        acc = 0.62 + (i % 7) * 0.055
        ans_map, exam_info, score = build_realistic_answer(care_exam_qs, rng, acc, grade_status="graded")
        lines.append(
            f"INSERT INTO `t_answer` (`id`, `project_id`, `session_id`, `answer`, `exam_info`, `temp_save`, `exam_score`, `class_id`, `answerer_name`, `grade_status`, `graded_by`, `graded_at`, `attempt_no`, `is_deleted`, `create_at`, `create_by`) "
            f"VALUES ({sql_str(aid)}, 'demo_proj_care_exam', 'demo_sess_care', {sql_str(json.dumps(ans_map, ensure_ascii=False))}, {sql_str(json.dumps(exam_info, ensure_ascii=False))}, 1, {score}, 'demo_class_care', {sql_str(STUDENT_NAMES[i - 1])}, 'graded', 'demo_teacher_id', DATE_SUB(NOW(), INTERVAL {days_ago} DAY), 0, 0, DATE_SUB(NOW(), INTERVAL {days_ago} DAY), {sql_str(uid)}) "
            f"ON DUPLICATE KEY UPDATE `answer` = VALUES(`answer`), `exam_info` = VALUES(`exam_info`), `exam_score` = VALUES(`exam_score`), `session_id` = VALUES(`session_id`), `is_deleted` = 0;"
        )

    # 6.2 为 demo_student_id 生成 1 份真实保育师测验答卷（强制第 1~6 题答错，与错题本 6 条 100% 对应）
    student_wrong_ids = [f"demo_q_care_{i:02d}" for i in range(1, 7)]
    stu_ans_map, stu_exam_info, stu_score = build_realistic_answer(
        care_exam_qs, rng, accuracy=1.0, grade_status="graded", forced_wrong_ids=student_wrong_ids
    )
    lines.append(
        f"INSERT INTO `t_answer` (`id`, `project_id`, `session_id`, `answer`, `exam_info`, `temp_save`, `exam_score`, `class_id`, `answerer_name`, `grade_status`, `graded_by`, `graded_at`, `attempt_no`, `is_deleted`, `create_at`, `create_by`) "
        f"VALUES ('demo_ans_care_student', 'demo_proj_care_exam', 'demo_sess_care', {sql_str(json.dumps(stu_ans_map, ensure_ascii=False))}, {sql_str(json.dumps(stu_exam_info, ensure_ascii=False))}, 1, {stu_score}, 'demo_class_care', '演示学员', 'graded', 'demo_teacher_id', DATE_SUB(NOW(), INTERVAL 1 DAY), 0, 0, DATE_SUB(NOW(), INTERVAL 1 DAY), 'demo_student_id') "
        f"ON DUPLICATE KEY UPDATE `answer` = VALUES(`answer`), `exam_info` = VALUES(`exam_info`), `exam_score` = VALUES(`exam_score`), `session_id` = VALUES(`session_id`), `is_deleted` = 0;"
    )

    # 6.3 电工模拟考 20 份答卷（16 份已批改 + 4 份待人工批改含主观题作答）
    for i in range(1, 21):
        aid = f"demo_ans_elec_{i:02d}"
        uid = f"demo_stu_{i:02d}"
        days_ago = (i * 2) % 14
        gstatus = "graded" if i <= 16 else "pending"
        acc = 0.58 + (i % 8) * 0.055
        ans_map, exam_info, score = build_realistic_answer(elec_exam_qs, rng, acc, grade_status=gstatus)
        graded_by_sql = "'demo_teacher_id'" if gstatus == "graded" else "NULL"
        graded_at_sql = f"DATE_SUB(NOW(), INTERVAL {days_ago} DAY)" if gstatus == "graded" else "NULL"
        lines.append(
            f"INSERT INTO `t_answer` (`id`, `project_id`, `session_id`, `answer`, `exam_info`, `temp_save`, `exam_score`, `class_id`, `answerer_name`, `grade_status`, `graded_by`, `graded_at`, `attempt_no`, `is_deleted`, `create_at`, `create_by`) "
            f"VALUES ({sql_str(aid)}, 'demo_proj_elec_exam', 'demo_sess_elec', {sql_str(json.dumps(ans_map, ensure_ascii=False))}, {sql_str(json.dumps(exam_info, ensure_ascii=False))}, 1, {score}, 'demo_class_elec', {sql_str(STUDENT_NAMES[i - 1])}, {sql_str(gstatus)}, {graded_by_sql}, {graded_at_sql}, 0, 0, DATE_SUB(NOW(), INTERVAL {days_ago} DAY), {sql_str(uid)}) "
            f"ON DUPLICATE KEY UPDATE `answer` = VALUES(`answer`), `exam_info` = VALUES(`exam_info`), `exam_score` = VALUES(`exam_score`), `grade_status` = VALUES(`grade_status`), `session_id` = VALUES(`session_id`), `is_deleted` = 0;"
        )

    # 6.4 满意度调研 18 份答卷
    sat_comments = [
        "实训设备充足，讲师对安全规范的示范非常细致。",
        "希望能增加历年真题刷题与错题复盘课时。",
        "课程节奏清晰，实操案例非常实用，收获很大。",
        "线上随堂测验配合解析，复习效率提升明显。",
    ]
    for i in range(1, 19):
        aid = f"demo_ans_sat_{i:02d}"
        uid = f"demo_stu_{i:02d}"
        days_ago = i % 14
        ans_json = json.dumps({
            "sat_q1": {"sat_q1_opt_1": True} if i % 2 == 0 else {"sat_q1_opt_2": True},
            "sat_q2": {"sat_q2_opt_1": 5 if i % 3 else 4},
            "sat_q3": {"sat_q3_opt_1": sat_comments[(i - 1) % len(sat_comments)]},
        }, ensure_ascii=False)
        lines.append(
            f"INSERT INTO `t_answer` (`id`, `project_id`, `session_id`, `answer`, `temp_save`, `class_id`, `answerer_name`, `grade_status`, `attempt_no`, `is_deleted`, `create_at`, `create_by`) "
            f"VALUES ({sql_str(aid)}, 'demo_proj_sat_survey', 'demo_sess_sat', {sql_str(ans_json)}, 1, 'demo_class_live', {sql_str(STUDENT_NAMES[i - 1])}, 'none', 0, 0, DATE_SUB(NOW(), INTERVAL {days_ago} DAY), {sql_str(uid)}) "
            f"ON DUPLICATE KEY UPDATE `answer` = VALUES(`answer`), `session_id` = VALUES(`session_id`), `is_deleted` = 0;"
        )
    lines.append("")

    # 7. demo_student 错题本 6 条（与 demo_ans_care_student 的 6 道错题一一对应）
    lines.append("-- 7. 演示学员错题本（与保育师测验答卷错题精确匹配）")
    for idx, qid in enumerate(student_wrong_ids, start=1):
        bid = f"demo_book_{idx:02d}"
        q_title = care_exam_qs[idx - 1]["title"]
        lines.append(
            f"INSERT INTO `t_user_book` (`id`, `name`, `template_id`, `wrong_times`, `correct_times`, `type`, `repo_id`, `project_id`, `create_by`) "
            f"VALUES ({sql_str(bid)}, {sql_str(q_title)}, {sql_str(qid)}, 1, 0, 1, 'demo_repo_care', 'demo_proj_care_exam', 'demo_student_id') "
            f"ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `wrong_times` = VALUES(`wrong_times`), `project_id` = VALUES(`project_id`);"
        )
    lines.append("")

    # 8. 课程、3 个班级的已发布课表与动态本周/下周 15 节课次
    lines.append("-- 8. 课程、已发布课表（status='PUBLISHED'）与本周/下周动态课次")
    courses = [
        ("demo_course_elec", "低压电工安全与实操", "ELEC-101", "电工", "demo_repo_elec", 32),
        ("demo_course_care", "保育师实操精讲", "CARE-101", "保育师", "demo_repo_care", 28),
        ("demo_course_live", "直播电商运营与复盘", "LIVE-101", "直播电商", "demo_repo_live", 24),
    ]
    for cid, cname, ccode, ccat, default_repo, hours in courses:
        lines.append(
            f"INSERT INTO `t_course` (`id`, `name`, `code`, `category`, `total_hours`, `shared`, `default_repo_id`, `status`, `is_deleted`, `create_by`) "
            f"VALUES ({sql_str(cid)}, {sql_str(cname)}, {sql_str(ccode)}, {sql_str(ccat)}, {hours}, 1, {sql_str(default_repo)}, 1, 0, 'demo_admin_id') "
            f"ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `default_repo_id` = VALUES(`default_repo_id`), `is_deleted` = 0;"
        )

    schedules = [
        ("demo_sched_elec", "demo_class_elec", "2026春季电工技能课表"),
        ("demo_sched_care", "demo_class_care", "2026春季保育师冲刺课表"),
        ("demo_sched_live", "demo_class_live", "2026春季直播电商实战课表"),
    ]
    for sid, cid, sname in schedules:
        lines.append(
            f"INSERT INTO `t_class_schedule` (`id`, `class_id`, `name`, `term`, `start_date`, `end_date`, `status`, `published_at`, `published_by`, `is_deleted`, `create_by`) "
            f"VALUES ({sql_str(sid)}, {sql_str(cid)}, {sql_str(sname)}, '2026春季', DATE_SUB(CURDATE(), INTERVAL 14 DAY), DATE_ADD(CURDATE(), INTERVAL 60 DAY), 'PUBLISHED', NOW(), 'demo_admin_id', 0, 'demo_admin_id') "
            f"ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `status` = 'PUBLISHED', `published_at` = NOW(), `published_by` = 'demo_admin_id', `is_deleted` = 0;"
        )

    # 基于本周一 (DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY)) 动态生成本周 + 下周共 15 节课次
    # (item_id, schedule_id, class_id, course_id, offset_from_mon, day_of_week, period_no, start_time, end_time, title, location, config_dict)
    schedule_items = [
        # 本周（周一到周五）
        ("demo_si_01", "demo_sched_elec", "demo_class_elec", "demo_course_elec", 0, 1, 1, "09:00:00", "11:00:00",
         "低压保护接地与漏电保护器原理", "实训楼 302 电工室", {"repoIds": ["demo_repo_elec"]}),
        ("demo_si_02", "demo_sched_care", "demo_class_care", "demo_course_care", 0, 1, 2, "14:00:00", "16:00:00",
         "晨检四步法与传染病早识别", "综合楼 205 保育室", {"repoIds": ["demo_repo_care"]}),
        ("demo_si_03", "demo_sched_live", "demo_class_live", "demo_course_live", 1, 2, 1, "09:30:00", "11:30:00",
         "直播间合规红线与违禁词避坑", "直播实训室 A", {"repoIds": ["demo_repo_live"]}),
        ("demo_si_04", "demo_sched_elec", "demo_class_elec", "demo_course_elec", 2, 3, 1, "09:00:00", "11:00:00",
         "万用表与兆欧表规范检测实操", "实训楼 302 电工室", {"repoIds": ["demo_repo_elec"]}),
        ("demo_si_05", "demo_sched_care", "demo_class_care", "demo_course_care", 2, 3, 2, "14:00:00", "16:00:00",
         "含氯消毒液配比与餐具玩具消毒", "综合楼 205 保育室", {"repoIds": ["demo_repo_care"], "projectId": "demo_proj_care_exam"}),
        ("demo_si_06", "demo_sched_live", "demo_class_live", "demo_course_live", 3, 4, 2, "14:30:00", "16:30:00",
         "FABE 商品讲解法与 30 秒留人话术", "直播实训室 A", {"repoIds": ["demo_repo_live"]}),
        ("demo_si_07", "demo_sched_elec", "demo_class_elec", "demo_course_elec", 4, 5, 1, "09:00:00", "11:00:00",
         "停电验电接地四步法与上岗模拟考", "实训楼 302 电工室", {"repoIds": ["demo_repo_elec"], "projectId": "demo_proj_elec_exam"}),
        ("demo_si_08", "demo_sched_care", "demo_class_care", "demo_course_care", 4, 5, 2, "14:00:00", "16:00:00",
         "海姆立克急救与鼻出血应急处置", "综合楼 205 保育室", {"repoIds": ["demo_repo_care"]}),
        # 下周（下周一到下周五）
        ("demo_si_09", "demo_sched_elec", "demo_class_elec", "demo_course_elec", 7, 1, 1, "09:00:00", "11:00:00",
         "三相异步电动机 Y-Δ 降压启动接线", "实训楼 302 电工室", {"repoIds": ["demo_repo_elec"]}),
        ("demo_si_10", "demo_sched_care", "demo_class_care", "demo_course_care", 7, 1, 2, "14:00:00", "16:00:00",
         "婴幼儿午睡巡视与高热应急演练", "综合楼 205 保育室", {"repoIds": ["demo_repo_care"]}),
        ("demo_si_11", "demo_sched_live", "demo_class_live", "demo_course_live", 8, 2, 1, "09:30:00", "11:30:00",
         "直播间流量漏斗与投流 ROI 复盘", "直播实训室 A", {"repoIds": ["demo_repo_live"]}),
        ("demo_si_12", "demo_sched_elec", "demo_class_elec", "demo_course_elec", 9, 3, 1, "09:00:00", "11:00:00",
         "配电箱跳闸故障排查案例精讲", "实训楼 302 电工室", {"repoIds": ["demo_repo_elec"]}),
        ("demo_si_13", "demo_sched_care", "demo_class_care", "demo_course_care", 9, 3, 2, "14:00:00", "16:00:00",
         "分离焦虑安抚与家园沟通实训", "综合楼 205 保育室", {"repoIds": ["demo_repo_care"]}),
        ("demo_si_14", "demo_sched_live", "demo_class_live", "demo_course_live", 10, 4, 2, "14:30:00", "16:30:00",
         "全真模拟开播与场控协同演练", "直播实训室 A", {"repoIds": ["demo_repo_live"]}),
        ("demo_si_15", "demo_sched_elec", "demo_class_elec", "demo_course_elec", 11, 5, 1, "09:00:00", "11:00:00",
         "触电急救心肺复苏与结业前错题复盘", "实训楼 302 电工室", {"repoIds": ["demo_repo_elec"]}),
    ]
    for item_id, sched_id, cls_id, course_id, offset, dow, period_no, st, et, title, loc, cfg in schedule_items:
        date_expr = f"DATE_ADD(DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY), INTERVAL {offset} DAY)"
        start_expr = f"TIMESTAMP({date_expr}, {sql_str(st)})"
        end_expr = f"TIMESTAMP({date_expr}, {sql_str(et)})"
        lines.append(
            f"INSERT INTO `t_schedule_item` (`id`, `schedule_id`, `class_id`, `course_id`, `teacher_id`, `lesson_title`, `lesson_date`, `day_of_week`, `period_no`, `start_at`, `end_at`, `location`, `status`, `config_json`, `is_deleted`, `create_by`) "
            f"VALUES ({sql_str(item_id)}, {sql_str(sched_id)}, {sql_str(cls_id)}, {sql_str(course_id)}, 'demo_teacher_id', {sql_str(title)}, {date_expr}, {dow}, {period_no}, {start_expr}, {end_expr}, {sql_str(loc)}, 'NORMAL', {sql_str(json.dumps(cfg, ensure_ascii=False))}, 0, 'demo_admin_id') "
            f"ON DUPLICATE KEY UPDATE `lesson_title` = VALUES(`lesson_title`), `lesson_date` = VALUES(`lesson_date`), `start_at` = VALUES(`start_at`), `end_at` = VALUES(`end_at`), `status` = 'NORMAL', `is_deleted` = 0;"
        )
    lines.append("")

    # 9. 校园通知公告 (t_notice)
    lines.append("-- 9. 校园通知公告（2 条真实职培通知）")
    notices = [
        (
            "demo_notice_01",
            "关于 2026 春季职业技能实训与阶段测评安排的通知",
            "<p>各位讲师与学员：</p><p>2026 春季班（电工、保育师、直播电商）已进入阶段强化周，请按以下节点安排教学与复习：</p><ol><li>各班本周与下周排课已发布，请在「排课表」查看实训教室与起止时间；</li><li>电工班上岗前综合模拟考已开放，含 2 道实操简答题，请讲师及时在阅卷中心批改；</li><li>保育师随堂测验支持交卷后即时解析与错题本巩固，请学员考后完成错题复练。</li></ol>",
            "all",
            None,
            None,
            1,
            0,
        ),
        (
            "demo_notice_02",
            "保育师冲刺班：本周三实训课前请完成随堂测验与错题复盘",
            "<p>保育师资格冲刺班全体学员：</p><p>本周三下午 14:00 将在综合楼 205 保育室开展「含氯消毒液配比与餐具消毒」实操精讲。请各位同学在课前完成《保育师随堂测验（体验卷）》，并将错题通过「错题本」专项训练再巩固一遍，课堂将针对高频错题集中答疑。</p>",
            "student",
            "class",
            "demo_class_care",
            0,
            1,
        ),
    ]
    for nid, ntitle, ncontent, audience, scope_type, scope_id, pinned, req_ack in notices:
        lines.append(
            f"INSERT INTO `t_notice` (`id`, `title`, `content`, `type`, `audience`, `scope_type`, `scope_id`, `pinned`, `require_ack`, `status`, `publish_at`, `create_by`, `is_deleted`) "
            f"VALUES ({sql_str(nid)}, {sql_str(ntitle)}, {sql_str(ncontent)}, 'notice', {sql_str(audience)}, {sql_str(scope_type)}, {sql_str(scope_id)}, {pinned}, {req_ack}, 'published', DATE_SUB(NOW(), INTERVAL 1 DAY), 'demo_admin_id', 0) "
            f"ON DUPLICATE KEY UPDATE `title` = VALUES(`title`), `content` = VALUES(`content`), `status` = 'published', `is_deleted` = 0;"
        )
    lines.append("")
    lines.append("SET FOREIGN_KEY_CHECKS = 1;")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    out_path = Path(__file__).resolve().parent / "seed_demo.sql"
    out_path.write_text(build_sql(), encoding="utf-8")
    print(f"Generated {out_path}")
