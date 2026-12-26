// 班级成员分配、跨班加入、兼报班移出与班级停用成员级联辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.PermissionEnum;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AddExistingStudentsRequest;
import cn.surveyking.server.domain.dto.AddExistingStudentsResult;
import cn.surveyking.server.domain.dto.ClassMemberView;
import cn.surveyking.server.domain.dto.StudentClassAssignRequest;
import cn.surveyking.server.domain.model.Account;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.domain.model.UserDept;
import cn.surveyking.server.mapper.AccountMapper;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.UserDeptMapper;
import cn.surveyking.server.mapper.UserMapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import jakarta.validation.ValidationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;

final class ClassMemberOperationHelper {

	private ClassMemberOperationHelper() {
	}

	static void cascadeMemberStatus(String classId, boolean disabled, UserMapper userMapper,
			UserDeptMapper userDeptMapper, DeptMapper deptMapper, AccountMapper accountMapper) {
		List<String> userIds = memberIdsOfClass(classId, userMapper, userDeptMapper);
		if (userIds.isEmpty()) {
			return;
		}
		for (String userId : userIds) {
			User user = userMapper.selectById(userId);
			if (user == null || !"student".equals(user.getUserType())) {
				continue;
			}
			boolean hasOtherActive = hasActiveClassExcluding(userId, classId, userMapper, userDeptMapper, deptMapper);
			if (disabled) {
				if (hasOtherActive || Objects.equals(user.getStatus(), AppConsts.USER_STATUS.DISABLED)) {
					continue;
				}
				applyUserStatus(user, AppConsts.USER_STATUS.DISABLED, userMapper, accountMapper);
			}
			else if (Objects.equals(user.getStatus(), AppConsts.USER_STATUS.DISABLED)) {
				applyUserStatus(user, AppConsts.USER_STATUS.VALID, userMapper, accountMapper);
			}
		}
	}

	static List<String> memberIdsOfClass(String classId, UserMapper userMapper, UserDeptMapper userDeptMapper) {
		List<String> ids = new ArrayList<>();
		userMapper.selectList(Wrappers.<User>lambdaQuery().eq(User::getDeptId, classId).eq(User::getUserType, "student"))
				.forEach(user -> ids.add(user.getId()));
		userDeptMapper.selectList(Wrappers.<UserDept>lambdaQuery().eq(UserDept::getDeptId, classId))
				.forEach(bind -> ids.add(bind.getUserId()));
		return ids.stream().filter(StringUtils::hasText).distinct().collect(Collectors.toList());
	}

	static boolean hasActiveClassExcluding(String userId, String excludeClassId, UserMapper userMapper,
			UserDeptMapper userDeptMapper, DeptMapper deptMapper) {
		User user = userMapper.selectById(userId);
		Set<String> classIds = new LinkedHashSet<>();
		if (user != null && StringUtils.hasText(user.getDeptId()) && !excludeClassId.equals(user.getDeptId())) {
			classIds.add(user.getDeptId());
		}
		userDeptMapper.selectList(Wrappers.<UserDept>lambdaQuery().eq(UserDept::getUserId, userId)).forEach(bind -> {
			if (StringUtils.hasText(bind.getDeptId()) && !excludeClassId.equals(bind.getDeptId())) {
				classIds.add(bind.getDeptId());
			}
		});
		if (classIds.isEmpty()) {
			return false;
		}
		Date now = new Date();
		return deptMapper.selectCount(Wrappers.<Dept>lambdaQuery().in(Dept::getId, classIds)
				.eq(Dept::getDeptType, Dept.TYPE_CLASS).eq(Dept::getClassKind, Dept.CLASS_KIND_TEACHING)
				.and(w -> w.isNull(Dept::getStatus).or().ne(Dept::getStatus, Dept.STATUS_DISABLED))
				.and(w -> w.isNull(Dept::getValidTo).or().ge(Dept::getValidTo, now))) > 0;
	}

	static void applyUserStatus(User user, int status, UserMapper userMapper, AccountMapper accountMapper) {
		user.setStatus(status);
		userMapper.updateById(user);
		accountMapper.update(null, Wrappers.<Account>lambdaUpdate().eq(Account::getUserId, user.getId())
				.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name()).set(Account::getStatus, status));
	}

	static void fillClassAssignments(List<ClassMemberView> views, UserMapper userMapper,
			UserDeptMapper userDeptMapper, DeptMapper deptMapper, Predicate<Dept> canManageDept) {
		if (CollectionUtils.isEmpty(views)) {
			return;
		}
		List<String> userIds = views.stream().map(ClassMemberView::getId).filter(StringUtils::hasText).distinct()
				.collect(Collectors.toList());
		Map<String, User> users = userMapper.selectBatchIds(userIds).stream().filter(Objects::nonNull)
				.collect(Collectors.toMap(User::getId, user -> user, (a, b) -> a));
		Map<String, List<String>> extrasByUser = userDeptMapper
				.selectList(Wrappers.<UserDept>lambdaQuery().in(UserDept::getUserId, userIds)).stream()
				.filter(binding -> StringUtils.hasText(binding.getUserId()) && StringUtils.hasText(binding.getDeptId()))
				.collect(Collectors.groupingBy(UserDept::getUserId,
						Collectors.mapping(UserDept::getDeptId, Collectors.toList())));
		Set<String> deptIds = new LinkedHashSet<>();
		users.values().forEach(user -> {
			if (StringUtils.hasText(user.getDeptId())) {
				deptIds.add(user.getDeptId());
			}
		});
		extrasByUser.values().forEach(deptIds::addAll);
		Map<String, Dept> depts = deptIds.isEmpty() ? Collections.emptyMap()
				: deptMapper.selectBatchIds(deptIds).stream().filter(Objects::nonNull)
						.collect(Collectors.toMap(Dept::getId, dept -> dept, (a, b) -> a));
		boolean assignPermission = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_MEMBER_ASSIGN.getCode());
		for (ClassMemberView view : views) {
			User user = users.get(view.getId());
			String primaryId = user == null ? null : user.getDeptId();
			List<String> extras = extrasByUser.getOrDefault(view.getId(), Collections.emptyList()).stream()
					.filter(deptId -> !Objects.equals(deptId, primaryId)).distinct().collect(Collectors.toList());
			view.setPrimaryDeptId(primaryId);
			view.setPrimaryDeptName(primaryId == null || depts.get(primaryId) == null ? null
					: depts.get(primaryId).getName());
			view.setExtraDeptIds(extras);
			view.setExtraDeptNames(extras.stream()
					.map(deptId -> depts.get(deptId) == null ? deptId : depts.get(deptId).getName())
					.collect(Collectors.toList()));
			view.setPrimary(Objects.equals(view.getDeptId(), primaryId));
			view.setClassCount((StringUtils.hasText(primaryId) ? 1 : 0) + extras.size());
			Dept primaryDept = primaryId == null ? null : depts.get(primaryId);
			boolean manageable = primaryDept != null ? canManageDept.test(primaryDept)
					: (SecurityContextUtils.isAdmin()
							|| SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_GRANT.getCode()));
			view.setCanAssign(assignPermission && manageable);
		}
	}

	static void removeExtraClassMember(String deptId, String userId, UserMapper userMapper,
			UserDeptMapper userDeptMapper, Consumer<String> assertManage, Consumer<String> assertTeaching) {
		if (!StringUtils.hasText(deptId) || !StringUtils.hasText(userId)) {
			throw new ValidationException("缺少班级或学员 id");
		}
		assertManage.accept(deptId);
		assertTeaching.accept(deptId);
		User user = userMapper.selectById(userId);
		if (user == null || !"student".equals(user.getUserType())) {
			throw new ValidationException("只能操作学员账号");
		}
		if (Objects.equals(user.getDeptId(), deptId)) {
			throw new ValidationException("这是学员的主班，不能移出；请先调整主班或删除账号");
		}
		List<UserDept> activeBindings = userDeptMapper
				.selectList(Wrappers.<UserDept>lambdaQuery().eq(UserDept::getUserId, userId));
		List<String> remainingDeptIds = activeBindings.stream().map(UserDept::getDeptId)
				.filter(StringUtils::hasText).filter(id -> !Objects.equals(id, deptId)).distinct()
				.collect(Collectors.toList());
		if (remainingDeptIds.size() == activeBindings.stream().map(UserDept::getDeptId)
				.filter(StringUtils::hasText).distinct().count()) {
			throw new ValidationException("这个学员不在当前班级");
		}
		userDeptMapper.deleteByUserId(userId);
		for (String keepDeptId : remainingDeptIds) {
			UserDept keep = new UserDept();
			keep.setUserId(userId);
			keep.setDeptId(keepDeptId);
			userDeptMapper.insert(keep);
		}
	}

	static List<ClassMemberView> listMemberCandidates(String targetDeptId, String sourceDeptId, String keyword,
			Consumer<String> assertManage, Consumer<String> assertVisible, Consumer<String> assertTeaching,
			Function<String, List<ClassMemberView>> listClassMembers) {
		if (!StringUtils.hasText(targetDeptId) || !StringUtils.hasText(sourceDeptId)) {
			throw new ValidationException("请选择来源班级");
		}
		if (Objects.equals(targetDeptId, sourceDeptId)) {
			return Collections.emptyList();
		}
		assertManage.accept(targetDeptId);
		assertTeaching.accept(targetDeptId);
		assertVisible.accept(sourceDeptId);
		assertTeaching.accept(sourceDeptId);
		Set<String> targetUserIds = listClassMembers.apply(targetDeptId).stream().map(ClassMemberView::getId)
				.filter(StringUtils::hasText).collect(Collectors.toSet());
		String kw = keyword == null ? "" : keyword.trim().toLowerCase(Locale.ROOT);
		return listClassMembers.apply(sourceDeptId).stream()
				.filter(member -> member.getStatus() != null && member.getStatus() == AppConsts.USER_STATUS.VALID)
				.filter(member -> !targetUserIds.contains(member.getId()))
				.filter(member -> kw.isEmpty()
						|| (member.getName() != null && member.getName().toLowerCase(Locale.ROOT).contains(kw))
						|| (member.getPhone() != null && member.getPhone().contains(kw))
						|| (member.getUsername() != null && member.getUsername().contains(kw)))
				.limit(200).collect(Collectors.toList());
	}

	static AddExistingStudentsResult addExistingStudents(AddExistingStudentsRequest request, UserMapper userMapper,
			UserDeptMapper userDeptMapper, Consumer<String> assertManage, Consumer<String> assertVisible,
			Consumer<String> assertTeaching, java.util.function.BiPredicate<User, String> isMemberOfClass) {
		if (request == null || !StringUtils.hasText(request.getDeptId())
				|| !StringUtils.hasText(request.getSourceDeptId())) {
			throw new ValidationException("缺少目标班级或来源班级");
		}
		assertManage.accept(request.getDeptId());
		assertTeaching.accept(request.getDeptId());
		assertVisible.accept(request.getSourceDeptId());
		assertTeaching.accept(request.getSourceDeptId());
		AddExistingStudentsResult result = new AddExistingStudentsResult();
		if (CollectionUtils.isEmpty(request.getUserIds())) {
			return result;
		}
		for (String userId : request.getUserIds().stream().filter(StringUtils::hasText).distinct()
				.collect(Collectors.toList())) {
			User user = userMapper.selectById(userId);
			AddExistingStudentsResult.Skip skip = new AddExistingStudentsResult.Skip();
			skip.setUserId(userId);
			skip.setName(user == null ? null : user.getName());
			if (user == null || !"student".equals(user.getUserType())) {
				skip.setReason("学员不存在");
				result.getSkipped().add(skip);
				continue;
			}
			if (!Objects.equals(user.getStatus(), AppConsts.USER_STATUS.VALID)) {
				skip.setReason("账号还在待审核或已停用");
				result.getSkipped().add(skip);
				continue;
			}
			if (!isMemberOfClass.test(user, request.getSourceDeptId())) {
				skip.setReason("不在来源班级");
				result.getSkipped().add(skip);
				continue;
			}
			if (isMemberOfClass.test(user, request.getDeptId())) {
				skip.setReason("已经在当前班级");
				result.getSkipped().add(skip);
				continue;
			}
			long extraCount = userDeptMapper.selectCount(Wrappers.<UserDept>lambdaQuery()
					.eq(UserDept::getUserId, user.getId()).isNotNull(UserDept::getDeptId)
					.ne(StringUtils.hasText(user.getDeptId()), UserDept::getDeptId, user.getDeptId()));
			long classCount = (StringUtils.hasText(user.getDeptId()) ? 1 : 0) + extraCount;
			if (classCount >= 3) {
				skip.setReason("已加入 3 个班，达到上限");
				result.getSkipped().add(skip);
				continue;
			}
			try {
				UserDept binding = new UserDept();
				binding.setUserId(user.getId());
				binding.setDeptId(request.getDeptId());
				userDeptMapper.insert(binding);
				result.setAdded(result.getAdded() + 1);
			}
			catch (DuplicateKeyException ex) {
				List<String> existingDeptIds = userDeptMapper
						.selectList(Wrappers.<UserDept>lambdaQuery().eq(UserDept::getUserId, user.getId())).stream()
						.map(UserDept::getDeptId).filter(StringUtils::hasText).distinct()
						.collect(Collectors.toList());
				if (existingDeptIds.contains(request.getDeptId())) {
					skip.setReason("已经在当前班级");
					result.getSkipped().add(skip);
				}
				else {
					userDeptMapper.deleteByUserId(user.getId());
					for (String keepDeptId : existingDeptIds) {
						UserDept keep = new UserDept();
						keep.setUserId(user.getId());
						keep.setDeptId(keepDeptId);
						userDeptMapper.insert(keep);
					}
					UserDept revived = new UserDept();
					revived.setUserId(user.getId());
					revived.setDeptId(request.getDeptId());
					userDeptMapper.insert(revived);
					result.setAdded(result.getAdded() + 1);
				}
			}
		}
		return result;
	}

	static void assignStudentClasses(StudentClassAssignRequest request, UserMapper userMapper,
			UserDeptMapper userDeptMapper, UserDeptMembershipService userDeptMembershipService,
			Function<String, Dept> assertTeaching, Consumer<String> assertManage) {
		if (request == null || !StringUtils.hasText(request.getUserId())
				|| !StringUtils.hasText(request.getPrimaryDeptId())) {
			throw new ValidationException("请选择学员和主班");
		}
		User user = userMapper.selectById(request.getUserId());
		if (user == null || !"student".equals(user.getUserType())) {
			throw new ValidationException("只能调整学员账号");
		}
		Dept primary = assertTeaching.apply(request.getPrimaryDeptId().trim());
		List<String> extras = request.getExtraDeptIds() == null ? Collections.emptyList()
				: request.getExtraDeptIds().stream().filter(StringUtils::hasText).map(String::trim)
						.filter(deptId -> !Objects.equals(deptId, primary.getId())).distinct()
						.collect(Collectors.toList());
		if (extras.size() > 2) {
			throw new ValidationException("兼报班最多 2 个，加上主班一共最多 3 个班");
		}
		for (String deptId : extras) {
			assertTeaching.apply(deptId);
		}
		boolean seeAll = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_GRANT.getCode());
		if (!seeAll) {
			assertManage.accept(primary.getId());
			if (StringUtils.hasText(user.getDeptId())) {
				assertManage.accept(user.getDeptId());
			}
			for (String deptId : extras) {
				assertManage.accept(deptId);
			}
			for (String oldExtra : userDeptMapper.selectList(Wrappers.<UserDept>lambdaQuery()
					.eq(UserDept::getUserId, user.getId())).stream().map(UserDept::getDeptId).filter(StringUtils::hasText)
					.collect(Collectors.toList())) {
				if (!extras.contains(oldExtra) && !Objects.equals(oldExtra, user.getDeptId())) {
					assertManage.accept(oldExtra);
				}
			}
		}
		User update = new User();
		update.setId(user.getId());
		update.setDeptId(primary.getId());
		userMapper.updateById(update);
		userDeptMembershipService.saveUserDepts(user.getId(), primary.getId(), extras);
	}

	static void assertMemberInPrimaryClass(String deptId, String userId, UserMapper userMapper,
			Consumer<String> assertManage, Consumer<String> assertTeaching,
			java.util.function.BiPredicate<User, String> isMemberOfClass, String actionVerb, String crossClassMsg) {
		if (!StringUtils.hasText(deptId) || !StringUtils.hasText(userId)) {
			throw new ValidationException("缺少班级或学员 id");
		}
		assertManage.accept(deptId);
		assertTeaching.accept(deptId);
		User user = userMapper.selectById(userId);
		if (user == null || !"student".equals(user.getUserType())) {
			throw new ValidationException("只能" + actionVerb + "学员账号");
		}
		if (!isMemberOfClass.test(user, deptId)) {
			throw new org.springframework.security.access.AccessDeniedException("这个学员不在当前班级");
		}
		if (!Objects.equals(user.getDeptId(), deptId)) {
			throw new ValidationException(crossClassMsg);
		}
	}

	static void updateClassMember(cn.surveyking.server.domain.dto.ClassMemberUpdateRequest request,
			UserMapper userMapper, cn.surveyking.server.service.UserService userService,
			Consumer<String> assertManage, Consumer<String> assertTeaching,
			java.util.function.BiPredicate<User, String> isMemberOfClass) {
		if (request == null || !StringUtils.hasText(request.getDeptId()) || !StringUtils.hasText(request.getId())) {
			throw new ValidationException("缺少班级或学员 id");
		}
		assertManage.accept(request.getDeptId());
		assertTeaching.accept(request.getDeptId());
		User user = userMapper.selectById(request.getId());
		if (user == null || !"student".equals(user.getUserType())) {
			throw new ValidationException("只能编辑学员账号");
		}
		if (!isMemberOfClass.test(user, request.getDeptId())) {
			throw new org.springframework.security.access.AccessDeniedException("这个学员不在当前班级");
		}
		if (!Objects.equals(user.getDeptId(), request.getDeptId())) {
			throw new org.springframework.security.access.AccessDeniedException("这个学员的主班不在当前班，只能到主班编辑资料");
		}
		if (!StringUtils.hasText(request.getName())) {
			throw new ValidationException("请填写学员姓名");
		}
		String phone = request.getPhone() == null ? null : request.getPhone().trim();
		if (!StringUtils.hasText(phone)) {
			throw new ValidationException("请填写手机号");
		}
		if (!ClassStudentService.PHONE_PATTERN.matcher(phone).matches()) {
			throw new ValidationException("手机号格式不正确");
		}
		cn.surveyking.server.domain.dto.UserRequest update = new cn.surveyking.server.domain.dto.UserRequest();
		update.setId(user.getId());
		update.setName(request.getName().trim());
		update.setPhone(phone);
		update.setEmail(request.getEmail());
		update.setStatus(request.getStatus());
		update.setPassword(request.getPassword());
		userService.updateClassStudent(update);
	}

}
