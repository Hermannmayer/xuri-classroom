package cn.surveyking.server.core.extension;

import java.time.LocalDate;

/** 班级题库访问窗口扩展点，供扩展模块按自定义规则控制题库开放时段 */
public interface ClassRepoAccessExtension {

	AccessDecision evaluateClassRepoAccess(String classId, String repoId, LocalDate today);

	record AccessDecision(boolean accessible, String accessMode, String tip) {
	}

}
