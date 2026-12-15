// 定义核心实体变更前的可选保护钩子 SPI，开源版默认全部放行。
package cn.surveyking.server.core.extension.spi;

import cn.surveyking.server.domain.dto.UserProfileRequest;
import cn.surveyking.server.domain.dto.UserRequest;

import java.util.List;

/** 在部门/用户敏感变更前执行外部扩展校验或拦截。 */
public interface OperationGuard {

	default void checkDeptDelete(String deptId) {
	}

	default void checkUserUpdate(UserRequest request, String username, List<String> currentRoles) {
	}

	default void checkUserProfileUpdate(String userId, String username, UserProfileRequest request) {
	}

	default void checkUserDelete(String userId, String username) {
	}

}
