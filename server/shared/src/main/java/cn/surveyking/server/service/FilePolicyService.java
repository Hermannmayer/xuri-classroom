package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.SystemInfo;

import java.util.Map;

/** 文件上传策略：读取系统设置里的全局上限与三档规则（个人 / 老师 / 课程），解析出实际生效值 */
public interface FilePolicyService {

	String SCENE_PERSONAL = "personal";

	String SCENE_TEACHER = "teacher";

	String SCENE_COURSE = "course";

	/** 当前保存的策略；未配置时返回三个空规则，不返回 null */
	SystemInfo.FilePolicy getPolicy();

	/** 保存策略；字段传空表示清除该限制 */
	void savePolicy(SystemInfo.FilePolicy policy);

	/** 某一档的生效规则：未配置的字段保持 null，由调用方回落到全局默认 */
	SystemInfo.FilePolicy.FilePolicyRule effectiveRule(String scene);

	/** 当前登录用户所属档位：老师/管理员是 teacher，其余（含匿名答题）是 personal */
	String currentScene();

	/** 整站登录上传生效单文件上限（MB）。 */
	long effectiveGlobalMaxFileSizeMb();

	/** 公开/匿名答题附件生效单文件上限（MB）。 */
	long effectivePublicMaxFileSizeMb();

	/** 计算当前登录用户在指定档位下的生效上传策略。 */
	Map<String, Object> effectivePolicyForCurrentUser(String sceneOverride);
}
