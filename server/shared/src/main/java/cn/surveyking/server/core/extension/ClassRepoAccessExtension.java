package cn.surveyking.server.core.extension;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Collections;
import java.util.Set;

/** 班级题库访问窗口扩展点，供扩展模块按自定义规则控制题库开放时段 */
public interface ClassRepoAccessExtension {

	AccessDecision evaluateClassRepoAccess(String classId, String repoId, LocalDate today);

	default Set<String> listAccessibleRepoIds(Collection<String> classIds, LocalDate today) {
		return Collections.emptySet();
	}

	record AccessDecision(boolean accessible, String accessMode, String tip) {
	}

}
