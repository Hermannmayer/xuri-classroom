package cn.surveyking.server.core.extension;

import cn.surveyking.server.core.constant.PermissionEnum;

import java.util.Collections;
import java.util.List;
import java.util.Set;

/** 权限目录与默认管理员权限扩展点，供外部扩展模块按需注册额外权限分组 */
public interface PermissionExtensionProvider {

	default List<PermissionEnum.PermissionGroupView> getExtraPermissionGroups() {
		return Collections.emptyList();
	}

	default Set<String> getExtraAdminAuthorities() {
		return Collections.emptySet();
	}

}
