package cn.surveyking.server.core.constant;

import lombok.Getter;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
























@Getter
public enum PermissionEnum {

	/** ---------------------------------------------------------------- 考试 / 项目 */

	PROJECT_LIST("project:list", "查看考试列表", Group.EXAM, "考试与问卷列表；学员的「我的考试」用 exercise:list 兜底"),
	PROJECT_DETAIL("project:detail", "查看考试详情", Group.EXAM, "读取考试基本信息与设置、答题页与预览"),
	PROJECT_CREATE("project:create", "新建考试", Group.EXAM, "新建考试/问卷、复制、从回收站恢复"),
	PROJECT_UPDATE("project:update", "编辑考试", Group.EXAM, "保存题目、修改考试设置"),
	PROJECT_DELETE("project:delete", "删除考试", Group.EXAM, "移入回收站；回收站内的项目不会被物理删除"),
	PROJECT_REPORT("project:report", "查看考试报表", Group.EXAM, "按题目统计的图表报表"),
	PROJECT_PUBLISH("project:publish", "开启/关闭收集", Group.EXAM, "关闭后学员打不开问卷，属于高风险操作", true),
	PROJECT_PARTNER("project:partner", "协作者与班级授权", Group.EXAM, "把考试授权给协作者或班级，目前混在编辑考试里", false),
	PROJECT_ANSWER("project:answer", "开始答题", Group.EXAM, "进入考试/问卷答题页作答；学员功能，老师/管理员默认不给", false, true),

	/** ---------------------------------------------------------------- 答卷 */

	ANSWER_LIST("answer:list", "查看答卷列表", Group.ANSWER, "答卷列表与答卷数据页"),
	ANSWER_DETAIL("answer:detail", "查看单份答卷", Group.ANSWER, "查看单份答卷的作答明细"),
	ANSWER_CREATE("answer:create", "补录答卷", Group.ANSWER, "后台代填、批量导入答卷"),
	ANSWER_UPDATE("answer:update", "修改答卷", Group.ANSWER, "改答卷内容与批注"),
	ANSWER_DELETE("answer:delete", "删除答卷", Group.ANSWER, "把答卷移入回收站"),
	ANSWER_EXPORT("answer:export", "导出答卷", Group.ANSWER, "导出 Excel，含作答人信息，可单独关闭"),
	ANSWER_GRADE("answer:grade", "批改答卷", Group.ANSWER, "对人工评分（manual）题打分，客观题机器分不可覆盖"),
	ANSWER_UPLOAD("answer:upload", "上传答卷附件", Group.ANSWER, "为答卷补充附件材料"),
	ANSWER_RESTORE("answer:restore", "恢复答卷", Group.ANSWER, "从回收站恢复答卷，与删除答卷对称", false),

	/** ---------------------------------------------------------------- 题库 */

	REPO_LIST("repo:list", "查看题库列表", Group.REPO, "题库列表、练习册入口"),
	REPO_DETAIL("repo:detail", "查看题库详情", Group.REPO, "读取题库信息与题目；管理员/老师的管理入口"),
	REPO_QUESTIONS_READ("repo:questions:read", "查看题库题目", Group.REPO, "打开题库查看题目列表；与错题本 repo:book、练习入口 repo:practice 分开", false, true),
	REPO_CREATE("repo:create", "新建题库", Group.REPO, "新建题库、从题库复制"),
	REPO_UPDATE("repo:update", "编辑题库", Group.REPO, "改题库、改题目、导入题目"),
	REPO_DELETE("repo:delete", "删除题库", Group.REPO, "删题库/删题目；代价高，建议改为归档"),
	REPO_BOOK("repo:book", "错题本/收藏", Group.REPO, "错题本与收藏，属于学员功能；练习入口已拆到 repo:practice", false, true),
	REPO_PRACTICE("repo:practice", "开始练习", Group.REPO, "题库的开始/随机/继续练习；学员功能，老师/管理员默认不给", false, true),
	REPO_EXPORT("repo:export", "导出题库", Group.REPO, "题库是最核心资产，导出必须能单独关闭"),
	REPO_REPORT("repo:report", "查看题库统计", Group.REPO, "题库整体练习情况、题目正确率与薄弱题；只看不改，学员不可见"),
	REPO_GRANT("repo:grant", "题库授权给教师", Group.REPO, "把题库授权给教师用户组/个人；学员不在这里授权，统一走班级资源分配", false),

	/** ---------------------------------------------------------------- 题目 */

	TEMPLATE_LIST("template:list", "查看题目列表", Group.TEMPLATE, "题目列表与题目详情"),
	TEMPLATE_CREATE("template:create", "新增题目", Group.TEMPLATE, "新建题目并入库"),
	TEMPLATE_UPDATE("template:update", "修改题目", Group.TEMPLATE, "修改题干、选项与属性"),
	TEMPLATE_DELETE("template:delete", "删除题目", Group.TEMPLATE, "删除题库中的题目，不可恢复"),

	/** ---------------------------------------------------------------- 练习 */

	EXERCISE_LIST("exercise:list", "练习记录与练习页", Group.EXERCISE, "我的练习、练习作答；学员专属，管理员不自动拥有", false, true),

	/** ---------------------------------------------------------------- 班级 */

	CLASS_LIST("class:list", "查看班级管理", Group.CLASS, "班级管理页入口；班主任看自己创建/负责的班，其他人看被授权的班"),
	CLASS_DETAIL("class:detail", "查看班级成员与学情", Group.CLASS, "查看班级成员名单与成员信息"),
	CLASS_GRANT("class:grant", "分配班级给老师", Group.CLASS, "把班级的查看权限分配给老师；拥有者可看到全部班级用于分配"),
	CLASS_MEMBER_CREATE("class:member:create", "在班级中新增学员", Group.CLASS, "班主任在自己可见的班里添加学员账号"),
	CLASS_MEMBER_UPDATE("class:member:update", "编辑班级学员", Group.CLASS, "改学员姓名/联系方式/状态、重置密码；不改角色与所属组"),
	CLASS_MEMBER_DELETE("class:member:delete", "删除班级学员", Group.CLASS, "删除学员账号；管理员与班主任可用"),
	CLASS_REGISTER("class:register", "开放班级注册", Group.CLASS,
			"开放/关闭本班学员自助注册；只有教学班、且管理员开启全局注册时有效"),
	CLASS_MEMBER_APPROVE("class:member:approve", "审核注册学员", Group.CLASS,
			"通过自己注册的待审核学员；不改资料/密码，只启用账号"),
	CLASS_MEMBER_ASSIGN("class:member:assign", "调整学员班级归属", Group.CLASS,
			"设置主班与兼报班（1 个主班 + 最多 2 个兼报班）；只能操作自己有管理权限的班"),

	/** ---------------------------------------------------------------- 文件 */

	FILE_LIST("file:list", "查看附件列表", Group.FILE, "附件与导入文件列表"),
	FILE_DETAIL("file:detail", "下载/预览附件", Group.FILE, "按 id 读取附件内容"),
	FILE_IMPORT("file:import", "导入文件", Group.FILE, "上传并导入外部文件"),
	FILE_DELETE("file:delete", "删除文件", Group.FILE, "删除已上传的附件"),
	FILE_FOLDER("file:folder", "管理文件夹", Group.FILE, "新建、改名、移动、删除自己可管理的文件夹", false),
	FILE_SHARE("file:share", "文件分享链接", Group.FILE, "生成或撤销匿名下载链接；链接独立于文件 id，撤销即失效", false),
	FILE_MANAGE("file:manage", "管理全站文件", Group.FILE, "查看、删除、还原任意用户的文件；不含系统设置", false),
	FILE_RESTORE("file:restore", "回收站还原与清空", Group.FILE, "从回收站还原或彻底删除文件", false),
	COURSE_RESOURCE_READ("course:resource:read", "查看课程资料", Group.FILE,
			"按课程成员身份查看课程文件；课程实体落地前只保留权限点", false),

	/** ---------------------------------------------------------------- 用户 */

	USER_UPDATE("user:update", "修改本人资料", Group.USER, "改自己的资料与密码，三个角色都应具备"),
	USER_IMPORT("user:import", "批量导入用户", Group.USER, "目前隐含在新建用户里，单独拆出来便于审计", false),

	/** ---------------------------------------------------------------- 系统 */

	SYSTEM_USER_LIST("system:user:list", "查看用户列表", Group.SYSTEM, "用户管理列表、协作者候选"),
	SYSTEM_USER_CREATE("system:user:create", "新建用户", Group.SYSTEM, "后台创建账号"),
	SYSTEM_USER_UPDATE("system:user:update", "修改用户", Group.SYSTEM, "改用户资料、状态与角色"),
	SYSTEM_USER_DELETE("system:user:delete", "删除用户", Group.SYSTEM, "删除账号并清理角色关联"),
	SYSTEM_ROLE_LIST("system:role:list", "查看角色", Group.SYSTEM, "角色列表与权限目录；权限矩阵页的进入条件"),
	SYSTEM_ROLE_CREATE("system:role:create", "新建角色", Group.SYSTEM, "新建角色并授予权限"),
	SYSTEM_ROLE_UPDATE("system:role:update", "修改角色", Group.SYSTEM, "改角色信息与权限串；权限矩阵保存所需"),
	SYSTEM_ROLE_DELETE("system:role:delete", "删除角色", Group.SYSTEM, "删除角色；至少保留一个角色"),
	SYSTEM_DEPT_LIST("system:dept:list", "查看用户组", Group.SYSTEM, "用户组（班级）树"),
	ORG_LIST("org:list", "读取组织树", Group.SYSTEM, "只读组织树，供题库/考试授权选组；不含用户组管理"),
	USER_SELECT("user:select", "读取用户候选", Group.SYSTEM, "只读用户 id/姓名/组，供授权选人；不含用户管理"),
	SYSTEM_DEPT_CREATE("system:dept:create", "新建用户组", Group.SYSTEM, "新建分组、调整分组排序"),
	SYSTEM_DEPT_UPDATE("system:dept:update", "修改用户组", Group.SYSTEM, "重命名、调整上级分组"),
	SYSTEM_DEPT_DELETE("system:dept:delete", "删除用户组", Group.SYSTEM, "删除分组；至少保留一个分组"),
	SYSTEM_DICT_LIST("system:dict:list", "查看数据字典", Group.SYSTEM, "字典列表（前端入口已裁剪，权限仍在）"),
	SYSTEM_DICT_CREATE("system:dict:create", "新建字典", Group.SYSTEM, "新增字典"),
	SYSTEM_DICT_UPDATE("system:dict:update", "修改字典", Group.SYSTEM, "改字典"),
	SYSTEM_DICT_DELETE("system:dict:delete", "删除字典", Group.SYSTEM, "删除字典"),
	SYSTEM_DICT_ITEM_LIST("system:dictItem:list", "查看字典项", Group.SYSTEM, "字典项列表"),
	SYSTEM_DICT_ITEM_CREATE("system:dictItem:create", "新建字典项", Group.SYSTEM, "新增字典项"),
	SYSTEM_DICT_ITEM_UPDATE("system:dictItem:update", "修改字典项", Group.SYSTEM, "改字典项"),
	SYSTEM_DICT_ITEM_IMPORT("system:dictItem:import", "导入字典项", Group.SYSTEM, "批量导入字典项"),
	SYSTEM_DICT_ITEM_DELETE("system:dictItem:delete", "删除字典项", Group.SYSTEM, "删除字典项"),
	SYSTEM_SETTING_UPDATE("system:setting:update", "修改系统设置", Group.SYSTEM, "水印、防复制、协作者策略都在这里；现在靠查看角色兜底，必须独立", false),
	SYSTEM_LOG_LIST("system:log:list", "查看操作日志", Group.SYSTEM, "审计能力的前提：谁导出了什么、谁改了谁的权限"),

	/** ---------------------------------------------------------------- 内容保护 */

	FILE_UPLOAD("file:upload", "通用文件上传", Group.FILE, "系统 Logo 等通用上传；与「导入模板/题库文件」分开", false),
	TEMPLATE_IMPORT("template:import", "批量导入题目", Group.TEMPLATE, "从 Excel/题库文件导入题目；原 repo:import 已合并到这里", false),
	SYSTEM_USER_CREATE_STUDENT("system:user:create:student", "新建学员", Group.SYSTEM, "只能创建「不含任何 system:* 权限」的角色（学员）", false),
	SYSTEM_USER_CREATE_TEACHER("system:user:create:teacher", "新建老师/职工", Group.SYSTEM, "可创建带 system:* 权限的角色；比新建学员高一档", false),
	PORTAL_STUDENT("portal:student", "学员视角", Group.PORTAL, "显示「我的任务」：考试安排 / 练习记录 / 我的成绩", false, true),
	PORTAL_TEACHER("portal:teacher", "教师视角", Group.PORTAL, "显示「教学管理」与「班级学情」", false),
	PORTAL_ADMIN("portal:admin", "管理视角", Group.PORTAL, "显示系统管理（用户 / 用户组 / 系统设置 / 权限 / 日志）", false),
	/** ------ 公告 */

	NOTICE_LIST("notice:list", "查看公告", Group.NOTICE, "站内公告中心与顶栏未读数；全角色可见"),
	NOTICE_MANAGE_SYSTEM("notice:manage:system", "管理全站公告", Group.NOTICE, "受众可选 all / admin / teacher / student；只给管理员", false),
	NOTICE_MANAGE_CLASS("notice:manage:class", "管理班级公告", Group.NOTICE, "只能发给「自己可见的班」；老师用这个，发不了全站", false),

	/** ------ AI */

	AI_USE("ai:use", "使用 AI 助手", Group.AI, "AI 出卷 / 改题 / 批改建议 / 学情总结；默认给 admin 与 teacher，学员不给", false),

	/** ------ 课程与课表 */

	COURSE_LIST("course:list", "查看课程目录", Group.SCHEDULE, "浏览可用课程与课程配置"),
	COURSE_MANAGE("course:manage", "管理课程目录", Group.SCHEDULE, "新建/编辑/归档课程与关联题库/资料"),
	SCHEDULE_LIST("schedule:list", "查看班级课表", Group.SCHEDULE, "教师/教务查看可见班级或本人授课课表"),
	SCHEDULE_MANAGE("schedule:manage", "管理班级课表", Group.SCHEDULE, "创建/编辑/发布/调课/停课班级课表"),
	SCHEDULE_ASSIGN_TEACHER("schedule:assignTeacher", "分配课表授课老师", Group.SCHEDULE, "在课次中指派或更换授课老师"),
	SCHEDULE_EXAM_DISPATCH("schedule:exam:dispatch", "课表安排试卷", Group.SCHEDULE, "在课次中立即或定时向班级下发试卷"),
	SCHEDULE_STUDENT_VIEW("schedule:student:view", "学员查看我的课表", Group.SCHEDULE, "学员工作台「我的课表」入口与学习资料/考试", false, true),

	CONTENT_PROTECT("content:protect", "水印与防复制策略", Group.CONTENT, "全站水印与防复制开关；文档里标注可与修改系统设置二选一", true);




	private final String code;


	private final String name;


	private final Group group;


	private final String description;


	private final boolean suggested;





	private final boolean studentOnly;

	PermissionEnum(String code, String name, Group group, String description) {
		this(code, name, group, description, false, false);
	}

	PermissionEnum(String code, String name, Group group, String description, boolean suggested) {
		this(code, name, group, description, suggested, false);
	}

	PermissionEnum(String code, String name, Group group, String description, boolean suggested,
			boolean studentOnly) {
		this.code = code;
		this.name = name;
		this.group = group;
		this.description = description;
		this.suggested = suggested;
		this.studentOnly = studentOnly;
	}




	@Getter
	public enum Group {

		PORTAL("视角"), EXAM("考试"), ANSWER("答卷"), REPO("题库"), TEMPLATE("题目"), EXERCISE("练习"), CLASS("班级"), SCHEDULE("课程与课表"), FILE("文件"), USER("用户"),
		SYSTEM("系统"), NOTICE("公告"), AI("AI"), CONTENT("内容保护"), OTHER("其它");

		private final String label;

		Group(String label) {
			this.label = label;
		}

	}




	@Getter
	public static class PermissionItem {

		private final String code;

		private final String name;

		private final String group;

		private final String description;

		private final boolean suggested;


		private final boolean studentOnly;

		PermissionItem(PermissionEnum permission) {
			this.code = permission.getCode();
			this.name = permission.getName();
			this.group = permission.getGroup().getLabel();
			this.description = permission.getDescription();
			this.suggested = permission.isSuggested();
			this.studentOnly = permission.isStudentOnly();
		}

	}




	@Getter
	public static class PermissionGroupView {

		private final String group;

		private final int total;

		private final List<PermissionItem> permissions;

		PermissionGroupView(String group, List<PermissionItem> permissions) {
			this.group = group;
			this.total = permissions.size();
			this.permissions = permissions;
		}

	}

	/** 目录按分组输出；空分组不出现在结果里；返回 按 Group 声明顺序排列的分组列表 */
	public static List<PermissionGroupView> grouped() {
		Map<Group, List<PermissionItem>> buckets = new LinkedHashMap<>();
		for (Group group : Group.values()) {
			buckets.put(group, new ArrayList<PermissionItem>());
		}
		for (PermissionEnum permission : values()) {
			buckets.get(permission.getGroup()).add(new PermissionItem(permission));
		}
		List<PermissionGroupView> result = new ArrayList<>();
		for (Map.Entry<Group, List<PermissionItem>> entry : buckets.entrySet()) {
			if (entry.getValue().isEmpty()) {
				continue;
			}
			result.add(new PermissionGroupView(entry.getKey().getLabel(), entry.getValue()));
		}
		return result;
	}

}