// 课表与排课行级权限校验器。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.model.ClassPartner;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.ScheduleItem;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.mapper.ClassPartnerMapper;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.UserDeptScopeService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;

@Component
@RequiredArgsConstructor
public class SchedulePermissionEvaluator {

	private static final String ROOT_DEPT_PARENT_ID = "0";

	private static final int MAX_DEPT_DEPTH = 32;

	private final DeptMapper deptMapper;

	private final ClassPartnerMapper classPartnerMapper;

	private final UserMapper userMapper;

	private final UserDeptScopeService userDeptScopeService;

	/** 判断用户是否可管理指定班级的课表（排课/发布/调课/停课） */
	public boolean canManageClassSchedule(String userId, String classId) {
		if (SecurityContextUtils.isAdmin()) {
			return true;
		}
		if (StringUtils.isBlank(userId) || StringUtils.isBlank(classId)
				|| !SecurityContextUtils.hasAuthority("schedule:manage")) {
			return false;
		}
		if (SecurityContextUtils.hasAuthority("class:grant")) {
			return true;
		}
		List<String> chain = resolveAncestorChain(classId);
		if (chain.isEmpty()) {
			return false;
		}
		for (String deptId : chain) {
			Dept dept = deptMapper.selectById(deptId);
			if (dept != null && (Objects.equals(dept.getManagerId(), userId)
					|| Objects.equals(dept.getCreateBy(), userId))) {
				return true;
			}
		}
		return classPartnerMapper.selectCount(Wrappers.<ClassPartner>lambdaQuery()
			.eq(ClassPartner::getUserId, userId)
			.eq(ClassPartner::getAccessLevel, ClassServiceImpl.ACCESS_MANAGE)
			.in(ClassPartner::getDeptId, chain)) > 0;
	}

	/** 判断用户是否可查看指定班级的课表 */
	public boolean canViewClassSchedule(String userId, String classId) {
		if (SecurityContextUtils.isAdmin()) {
			return true;
		}
		if (StringUtils.isBlank(userId) || StringUtils.isBlank(classId)) {
			return false;
		}
		if (canManageClassSchedule(userId, classId) || SecurityContextUtils.hasAuthority("class:grant")) {
			return true;
		}
		List<String> chain = resolveAncestorChain(classId);
		if (!chain.isEmpty() && classPartnerMapper.selectCount(Wrappers.<ClassPartner>lambdaQuery()
			.eq(ClassPartner::getUserId, userId)
			.in(ClassPartner::getDeptId, chain)) > 0) {
			return true;
		}
		Set<String> deptScope = userDeptScopeService.resolveDeptScope(userId);
		return deptScope.contains(classId);
	}

	/** 判断用户是否可为指定班级课次指派授课老师 */
	public boolean canAssignTeacher(String userId, String classId) {
		if (SecurityContextUtils.isAdmin()) {
			return true;
		}
		return SecurityContextUtils.hasAuthority("schedule:assignTeacher") && canManageClassSchedule(userId, classId);
	}

	/** 校验被指派的授课老师必须是在职教职工账号 */
	public void validateAssignableTeacher(String teacherId) {
		if (StringUtils.isBlank(teacherId)) {
			return;
		}
		User teacher = userMapper.selectById(teacherId.trim());
		if (teacher == null || !Objects.equals(teacher.getStatus(), 1) || !"staff".equals(teacher.getUserType())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "仅支持指派在职教职工账号作为授课老师");
		}
	}

	/** 判断用户是否可维护课次的主题与学习资料 */
	public boolean canManageItemContent(String userId, ScheduleItem item) {
		if (item == null || StringUtils.isBlank(userId)) {
			return false;
		}
		return canManageClassSchedule(userId, item.getClassId()) || Objects.equals(userId, item.getTeacherId());
	}

	/** 判断用户是否可在课次下安排/管理随堂试卷 */
	public boolean canDispatchExamForItem(String userId, ScheduleItem item) {
		if (item == null || StringUtils.isBlank(userId)) {
			return false;
		}
		if (!SecurityContextUtils.isAdmin() && !SecurityContextUtils.hasAuthority("schedule:exam:dispatch")) {
			return false;
		}
		return canManageClassSchedule(userId, item.getClassId()) || Objects.equals(userId, item.getTeacherId());
	}

	private List<String> resolveAncestorChain(String classId) {
		List<String> chain = new ArrayList<>();
		String cursor = classId;
		int depth = 0;
		while (StringUtils.isNotBlank(cursor) && !ROOT_DEPT_PARENT_ID.equals(cursor) && !chain.contains(cursor)
				&& depth++ < MAX_DEPT_DEPTH) {
			Dept dept = deptMapper.selectById(cursor);
			if (dept == null) {
				break;
			}
			chain.add(dept.getId());
			cursor = dept.getParentId();
		}
		return chain;
	}

}
