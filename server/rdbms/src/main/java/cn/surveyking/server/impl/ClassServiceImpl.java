package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.PermissionEnum;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AddExistingStudentsRequest;
import cn.surveyking.server.domain.dto.AddExistingStudentsResult;
import cn.surveyking.server.domain.dto.ClassMemberCreateRequest;
import cn.surveyking.server.domain.dto.ClassMemberImportRequest;
import cn.surveyking.server.domain.dto.ClassMemberImportResult;
import cn.surveyking.server.domain.dto.ClassMemberUpdateRequest;
import cn.surveyking.server.domain.dto.ClassMemberView;
import cn.surveyking.server.domain.dto.ClassNodeView;
import cn.surveyking.server.domain.dto.ClassPartnerRequest;
import cn.surveyking.server.domain.dto.ClassTeacherView;
import cn.surveyking.server.domain.dto.DeptRequest;
import cn.surveyking.server.domain.dto.PendingStudentApproveRequest;
import cn.surveyking.server.domain.dto.StudentClassAssignRequest;
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.domain.dto.UnsubmittedStudentView;
import cn.surveyking.server.domain.dto.UserOptionView;
import cn.surveyking.server.domain.dto.UserRequest;
import cn.surveyking.server.domain.dto.ClassStatusRequest;
import cn.surveyking.server.domain.model.Account;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.ClassPartner;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.DeptRole;
import cn.surveyking.server.domain.model.Role;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.domain.model.UserDept;
import cn.surveyking.server.domain.model.UserRole;
import cn.surveyking.server.mapper.AccountMapper;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ClassPartnerMapper;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.DeptRoleMapper;
import cn.surveyking.server.mapper.RoleMapper;
import cn.surveyking.server.mapper.UserDeptMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.mapper.UserRoleMapper;
import cn.surveyking.server.service.ClassService;
import cn.surveyking.server.service.DeptService;
import cn.surveyking.server.service.SystemService;
import cn.surveyking.server.service.UserService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import jakarta.validation.ValidationException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;












@Slf4j
@Service
@Transactional(rollbackFor = Exception.class)
@RequiredArgsConstructor
public class ClassServiceImpl implements ClassService {

	private static final String ROOT_DEPT_PARENT_ID = "0";

	private static final int TEACHER_OPTION_LIMIT = 200;


	public static final int ACCESS_READ_ONLY = 1;


	public static final int ACCESS_MANAGE = 2;


	private static final String MANAGE_DENIED_MESSAGE = "你对该班级只有查看权限，不能修改";


	private static final int UNSUBMITTED_LIMIT = 500;

	private final DeptMapper deptMapper;

	private final DeptRoleMapper deptRoleMapper;

	private final UserMapper userMapper;

	private final AccountMapper accountMapper;

	private final UserDeptMapper userDeptMapper;

	private final UserRoleMapper userRoleMapper;

	private final RoleMapper roleMapper;

	private final ClassPartnerMapper classPartnerMapper;

	private final UserService userService;

	private final SystemService systemService;


	private final DeptService deptService;


	private final UserDeptMembershipService userDeptMembershipService;

	private final ClassStudentImportService classStudentImportService;


	private final AnswerMapper answerMapper;


	private final AnswerAccessGuard answerAccessGuard;

	@Override
	public List<ClassNodeView> listClassTree(String keyword) {

		List<Dept> depts = deptMapper.selectList(
				Wrappers.<Dept>lambdaQuery().eq(Dept::getDeptType, Dept.TYPE_CLASS).orderByAsc(Dept::getSortCode));
		if (depts.isEmpty()) {
			return Collections.emptyList();
		}
		Map<String, Dept> byId = depts.stream().filter(d -> StringUtils.hasText(d.getId()))
				.collect(Collectors.toMap(Dept::getId, d -> d, (a, b) -> a, LinkedHashMap::new));
		Set<String> visible = visibleDeptIds(depts, byId);
		if (visible.isEmpty()) {
			return Collections.emptyList();
		}
		Map<String, List<Dept>> childMap = depts.stream()
				.filter(d -> StringUtils.hasText(d.getParentId()) && byId.containsKey(d.getParentId()))
				.collect(Collectors.groupingBy(Dept::getParentId, LinkedHashMap::new, Collectors.toList()));
		Set<String> include = withAncestors(visible, byId);
		Map<String, Long> counts = countMembers(visible);
		Map<String, List<String>> roleIdsByDept = loadDeptRoleIds(include);

		Set<String> manageable = manageableDeptIds(depts, byId);
		Map<String, String> managerNames = new HashMap<>();
		List<ClassNodeView> roots = new ArrayList<>();
		for (Dept dept : depts) {
			if (!include.contains(dept.getId())) {
				continue;
			}

			if (!StringUtils.hasText(dept.getParentId()) || !include.contains(dept.getParentId())
					|| ROOT_DEPT_PARENT_ID.equals(dept.getParentId())) {
				roots.add(toNode(dept, childMap, include, visible, manageable, counts, managerNames, roleIdsByDept));
			}
		}
		if (!StringUtils.hasText(keyword)) {
			return roots;
		}
		return filterByKeyword(roots, keyword.trim());
	}

	/** 新建班级：老师有 class:list 就能建（权限在 TeachingApi 上），这里只保证落库的是班级 */
	@Override
	public void createClass(DeptRequest request) {
		if (request == null) {
			throw new ValidationException("缺少班级信息");
		}
		if (!StringUtils.hasText(request.getName())) {
			throw new ValidationException("请填写班级名称");
		}
		request.setDeptType(Dept.TYPE_CLASS);
		request.setRoleIds(null);
		String classKind = normalizeClassKind(request.getClassKind());
		request.setClassKind(classKind);
		assertRegisterAllowedForClassKind(classKind, request.getAllowRegister());
		if (Dept.CLASS_KIND_GROUP.equals(classKind)) {
			request.setAllowRegister(false);
		}
		deptService.addDept(request);
	}

	/** 修改班级：只允许改自己「可管理」的班（管理员 / class:grant / 班主任 / 可管理授权） */
	@Override
	public void updateClass(DeptRequest request) {
		if (request == null || !StringUtils.hasText(request.getId())) {
			throw new ValidationException("缺少班级 id");
		}
		Dept current = assertClassManage(request.getId());
		request.setDeptType(Dept.TYPE_CLASS);
		request.setRoleIds(null);
		String classKind = request.getClassKind() == null ? classKindOf(current) : normalizeClassKind(request.getClassKind());
		request.setClassKind(classKind);

		boolean turningOnRegister = Boolean.TRUE.equals(request.getAllowRegister())
				&& !Boolean.TRUE.equals(current.getAllowRegister());
		assertRegisterAllowedForClassKind(classKind, turningOnRegister ? Boolean.TRUE : null);
		if (Dept.CLASS_KIND_GROUP.equals(classKind)) {
			request.setAllowRegister(false);
		}
		deptService.updateDept(request);
	}

	/** 对外暴露的写权限闸门：只做委托，规则全在 #assertClassManage(String) 里 */
	@Override
	public void assertManage(String deptId) {
		assertClassManage(deptId);
	}

	/** 对外暴露的「教学班」闸门：容器班不能收学员/开放注册/分配资源 */
	@Override
	public void assertTeaching(String deptId) {
		assertTeachingClass(deptId);
	}

	/** 对外暴露的读权限闸门：只做委托，规则全在 #assertClassVisible(String) 里 */
	@Override
	public void assertVisible(String deptId) {
		assertClassVisible(deptId);
	}

	@Override
	public List<ClassMemberView> listClassMembers(String deptId) {
		Dept dept = assertClassVisible(deptId);
		assertTeachingClass(deptId);
		List<User> users = userMapper.selectList(classStudentQuery(deptId).orderByDesc(User::getCreateAt));
		if (users.isEmpty()) {
			return Collections.emptyList();
		}
		List<String> userIds = users.stream().map(User::getId).collect(Collectors.toList());
		Map<String, String> usernames = accountMapper
				.selectList(Wrappers.<Account>lambdaQuery().in(Account::getUserId, userIds)
						.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name()))
				.stream().filter(a -> StringUtils.hasText(a.getUserId()))
				.collect(Collectors.toMap(Account::getUserId, Account::getAuthAccount, (a, b) -> a));
		Map<String, List<String>> roleNames = loadRoleNames(userIds);
		List<ClassMemberView> views = users.stream().map(user -> {
			ClassMemberView view = new ClassMemberView();
			view.setId(user.getId());
			view.setName(user.getName());
			view.setUsername(usernames.get(user.getId()));
			view.setStatus(user.getStatus());
			view.setDeptId(dept.getId());
			view.setDeptName(dept.getName());
			view.setPhone(user.getPhone());
			view.setEmail(user.getEmail());
			view.setCreateAt(user.getCreateAt());
			view.setRoleNames(roleNames.getOrDefault(user.getId(), Collections.emptyList()));
			return view;
		}).collect(Collectors.toList());
		fillClassAssignments(views);
		return views;
	}

	/** 未交卷名单（班级管理 → 答卷管理 / 查看数据） */
	@Override
	public UnsubmittedStudentView listUnsubmittedStudents(String projectId, String deptId) {
		if (!StringUtils.hasText(projectId)) {
			throw new ValidationException("缺少项目 id");
		}
		if (!StringUtils.hasText(deptId)) {
			throw new ValidationException("缺少班级 id");
		}
		assertClassVisible(deptId);

		assertTeachingClass(deptId);
		answerAccessGuard.assertProjectAccess(projectId);

		List<User> students = userMapper.selectList(classStudentQuery(deptId).orderByAsc(User::getName));
		UnsubmittedStudentView result = new UnsubmittedStudentView();
		result.setTotal(students.size());
		result.setSubmitted(0);
		result.setList(Collections.emptyList());
		if (students.isEmpty()) {
			return result;
		}




		List<Object> submittedValues = answerMapper.selectObjs(Wrappers.<Answer>lambdaQuery()
				.select(Answer::getCreateBy).isNotNull(Answer::getCreateBy)
				.eq(Answer::getProjectId, projectId)

				.eq(Answer::getTempSave, 1));
		Set<String> submittedUserIds = submittedValues == null ? Collections.emptySet()
				: submittedValues.stream().filter(Objects::nonNull).map(String::valueOf).collect(Collectors.toSet());

		List<UnsubmittedStudentView.Student> unsubmitted = new ArrayList<>();
		int submitted = 0;
		for (User student : students) {
			if (submittedUserIds.contains(student.getId())) {
				submitted += 1;
				continue;
			}
			UnsubmittedStudentView.Student row = new UnsubmittedStudentView.Student();
			row.setId(student.getId());
			row.setName(student.getName());
			row.setPhone(student.getPhone());
			unsubmitted.add(row);
		}
		result.setSubmitted(submitted);

		result.setList(unsubmitted.size() > UNSUBMITTED_LIMIT
				? new ArrayList<>(unsubmitted.subList(0, UNSUBMITTED_LIMIT)) : unsubmitted);
		return result;
	}

	/** 班级成员口径：主组（t_user.dept_id）或兼报组（t_user_dept）里的学员 */
	private LambdaQueryWrapper<User> classStudentQuery(String deptId) {
		return Wrappers.<User>lambdaQuery()

				.eq(User::getUserType, "student")
				.and(w -> w.eq(User::getDeptId, deptId).or()
						.apply("EXISTS (SELECT 1 FROM t_user_dept ud WHERE ud.user_id = t_user.id AND ud.dept_id = {0} AND ud.is_deleted = 0)",
								deptId));
	}

	@Override
	@CacheEvict(cacheNames = "userCache", allEntries = true)
	public void updateClassStatus(ClassStatusRequest request) {
		if (request == null) {
			throw new ValidationException("缺少班级 id");
		}
		String classId = StringUtils.hasText(request.getDeptId()) ? request.getDeptId().trim()
				: request.getId() == null ? null : request.getId().trim();
		if (!StringUtils.hasText(classId)) {
			throw new ValidationException("缺少班级 id");
		}
		assertClassManage(classId);
		assertTeachingClass(classId);
		boolean disabled = Boolean.TRUE.equals(request.getDisabled());
		Dept dept = deptMapper.selectById(classId);
		if (dept == null) {
			throw new ValidationException("班级不存在");
		}
		String currentStatus = dept.getStatus();
		boolean wasDisabled = Dept.STATUS_DISABLED.equalsIgnoreCase(currentStatus == null ? "" : currentStatus.trim());
		if (wasDisabled == disabled) {
			return;
		}
		deptMapper.update(null, Wrappers.<Dept>lambdaUpdate().eq(Dept::getId, classId)
				.set(Dept::getStatus, disabled ? Dept.STATUS_DISABLED : null));
		cascadeMemberStatus(classId, disabled);
	}

	/** 定时任务专用：把已过有效期、还没停用的教学班停用并级联成员；不做操作人与权限校验 */
	@Transactional(rollbackFor = Exception.class)
	@CacheEvict(cacheNames = "userCache", allEntries = true)
	public int expireClasses() {
		Date now = new Date();
		List<Dept> expired = deptMapper.selectList(Wrappers.<Dept>lambdaQuery()
				.eq(Dept::getDeptType, Dept.TYPE_CLASS).eq(Dept::getClassKind, Dept.CLASS_KIND_TEACHING)
				.isNotNull(Dept::getValidTo).lt(Dept::getValidTo, now)
				.and(w -> w.isNull(Dept::getStatus).or().ne(Dept::getStatus, Dept.STATUS_DISABLED)));
		int changed = 0;
		for (Dept dept : expired) {
			if (dept == null || !StringUtils.hasText(dept.getId())) {
				continue;
			}
			Dept patch = new Dept();
			patch.setId(dept.getId());
			patch.setStatus(Dept.STATUS_DISABLED);
			deptMapper.updateById(patch);
			cascadeMemberStatus(dept.getId(), true);
			changed += 1;
			log.info("[class-expiry] 班级到期自动停用 classId={} name={} validTo={}", dept.getId(), dept.getName(),
					dept.getValidTo());
		}
		return changed;
	}

	/** 班级停用/启用后同步成员账号：没有其他在册班级的学员一并停用，反过来在有班可读时恢复 */
	private void cascadeMemberStatus(String classId, boolean disabled) {
		List<String> userIds = memberIdsOfClass(classId);
		if (userIds.isEmpty()) {
			return;
		}
		for (String userId : userIds) {
			User user = userMapper.selectById(userId);
			if (user == null || !"student".equals(user.getUserType())) {
				continue;
			}
			boolean hasOtherActive = hasActiveClassExcluding(userId, classId);
			if (disabled) {
				if (hasOtherActive || Objects.equals(user.getStatus(), AppConsts.USER_STATUS.DISABLED)) {
					continue;
				}
				applyUserStatus(user, AppConsts.USER_STATUS.DISABLED);
			}
			else if (Objects.equals(user.getStatus(), AppConsts.USER_STATUS.DISABLED)) {
				applyUserStatus(user, AppConsts.USER_STATUS.VALID);
			}
		}
	}

	/** 该班的成员 id：主班（t_user.dept_id）与兼报班（t_user_dept）都算 */
	private List<String> memberIdsOfClass(String classId) {
		List<String> ids = new ArrayList<>();
		userMapper.selectList(Wrappers.<User>lambdaQuery().eq(User::getDeptId, classId).eq(User::getUserType, "student"))
				.forEach(user -> ids.add(user.getId()));
		userDeptMapper.selectList(Wrappers.<UserDept>lambdaQuery().eq(UserDept::getDeptId, classId))
				.forEach(bind -> ids.add(bind.getUserId()));
		return ids.stream().filter(StringUtils::hasText).distinct().collect(Collectors.toList());
	}

	/** 除本班外还有没有在读的教学班；已停用或有效期已过的班不算 */
	private boolean hasActiveClassExcluding(String userId, String excludeClassId) {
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

	/** 账号与登录凭证一起改状态，避免只改一半导致还能登录 */
	private void applyUserStatus(User user, int status) {
		user.setStatus(status);
		userMapper.updateById(user);
		accountMapper.update(null, Wrappers.<Account>lambdaUpdate().eq(Account::getUserId, user.getId())
				.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name()).set(Account::getStatus, status));
	}

	@Override
	public List<ClassMemberView> listPendingStudents() {
		List<Dept> depts = deptMapper.selectList(Wrappers.<Dept>lambdaQuery()
				.eq(Dept::getDeptType, Dept.TYPE_CLASS).eq(Dept::getClassKind, Dept.CLASS_KIND_TEACHING)
				.orderByAsc(Dept::getSortCode));
		Map<String, Dept> byId = depts.stream().filter(d -> StringUtils.hasText(d.getId()))
				.collect(Collectors.toMap(Dept::getId, d -> d, (a, b) -> a, LinkedHashMap::new));
		boolean seeAll = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_GRANT.getCode());
		Set<String> visible = visibleDeptIds(depts, byId);
		if (!seeAll && visible.isEmpty()) {
			return Collections.emptyList();
		}
		LambdaQueryWrapper<User> query = Wrappers.<User>lambdaQuery()
				.eq(User::getUserType, "student")
				.eq(User::getStatus, AppConsts.USER_STATUS.PENDING)
				.orderByDesc(User::getCreateAt);

		if (!seeAll) {
			query.in(User::getDeptId, visible);
		}
		List<User> users = userMapper.selectList(query);
		if (users.isEmpty()) {
			return Collections.emptyList();
		}
		List<String> userIds = users.stream().map(User::getId).collect(Collectors.toList());
		Map<String, String> usernames = accountMapper
				.selectList(Wrappers.<Account>lambdaQuery().in(Account::getUserId, userIds)
						.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name()))
				.stream().filter(a -> StringUtils.hasText(a.getUserId()))
				.collect(Collectors.toMap(Account::getUserId, Account::getAuthAccount, (a, b) -> a));

		Set<String> pendingAccountUserIds = accountMapper
				.selectList(Wrappers.<Account>lambdaQuery().in(Account::getUserId, userIds)
						.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name())
						.eq(Account::getStatus, AppConsts.USER_STATUS.PENDING))
				.stream().map(Account::getUserId).filter(StringUtils::hasText).collect(Collectors.toSet());
		Map<String, String> deptNames = depts.stream().filter(d -> StringUtils.hasText(d.getId()) && StringUtils.hasText(d.getName()))
				.collect(Collectors.toMap(Dept::getId, Dept::getName, (a, b) -> a));
		Map<String, List<String>> roleNames = loadRoleNames(userIds);
		List<ClassMemberView> views = users.stream().filter(user -> pendingAccountUserIds.contains(user.getId()))
				.map(user -> {
					ClassMemberView view = new ClassMemberView();
					view.setId(user.getId());
					view.setName(user.getName());
					view.setUsername(usernames.get(user.getId()));
					view.setStatus(user.getStatus());
					view.setDeptId(user.getDeptId());
					view.setDeptName(StringUtils.hasText(user.getDeptId()) ? deptNames.get(user.getDeptId()) : null);
					view.setPhone(user.getPhone());
					view.setEmail(user.getEmail());
					view.setCreateAt(user.getCreateAt());
					view.setRoleNames(roleNames.getOrDefault(user.getId(), Collections.emptyList()));
					return view;
				}).collect(Collectors.toList());
		fillClassAssignments(views);
		return views;
	}

	@Override
	@CacheEvict(cacheNames = "userCache", key = "#request.userId")
	public void approvePendingStudent(PendingStudentApproveRequest request) {
		if (request == null || !StringUtils.hasText(request.getUserId())) {
			throw new ValidationException("缺少待审核学员 id");
		}
		User user = userMapper.selectById(request.getUserId());
		if (user == null || !"student".equals(user.getUserType())) {
			throw new ValidationException("只能审核学员账号");
		}
		if (!Objects.equals(user.getStatus(), AppConsts.USER_STATUS.PENDING)) {
			throw new ValidationException("只能审核待审核状态的学员");
		}
		String targetDeptId = StringUtils.hasText(request.getDeptId()) ? request.getDeptId().trim() : user.getDeptId();
		if (!StringUtils.hasText(targetDeptId)) {
			throw new ValidationException("请先为学员选择班级");
		}
		Dept target = deptMapper.selectById(targetDeptId);
		if (target == null || !Dept.TYPE_CLASS.equals(target.getDeptType())) {
			throw new ValidationException("审核通过时只能分配到班级（class）");
		}
		if (!Dept.CLASS_KIND_TEACHING.equals(classKindOf(target))) {
			throw new ValidationException("审核通过时只能分配到教学班（teaching），不能是容器班");
		}
		if (!SecurityContextUtils.isAdmin() && !SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_GRANT.getCode())) {

			assertClassManage(targetDeptId);
			if (!Objects.equals(targetDeptId, user.getDeptId()) && StringUtils.hasText(user.getDeptId())) {
				assertClassManage(user.getDeptId());
			}
		}
		user.setDeptId(targetDeptId);
		user.setStatus(AppConsts.USER_STATUS.VALID);
		userMapper.updateById(user);

		Account account = accountMapper.selectOne(Wrappers.<Account>lambdaQuery()
				.eq(Account::getUserId, user.getId()).eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name()));
		if (account == null) {
			throw new ValidationException("该学员没有可用的登录账号，请联系管理员");
		}
		account.setStatus(AppConsts.USER_STATUS.VALID);
		accountMapper.updateById(account);
	}

	@Override
	@CacheEvict(cacheNames = "userCache", key = "#userId")
	public void rejectPendingStudent(String userId) {
		if (!StringUtils.hasText(userId)) {
			throw new ValidationException("缺少待审核学员 id");
		}
		User user = userMapper.selectById(userId);
		if (user == null || !"student".equals(user.getUserType())) {
			throw new ValidationException("只能拒绝学员账号");
		}
		if (!Objects.equals(user.getStatus(), AppConsts.USER_STATUS.PENDING)) {
			throw new ValidationException("只能拒绝待审核状态的学员；请到班级成员里处理");
		}
		boolean seeAll = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_GRANT.getCode());
		if (!seeAll) {
			if (!StringUtils.hasText(user.getDeptId())) {
				throw new AccessDeniedException("未分班的申请只有管理员可以拒绝");
			}
			assertClassManage(user.getDeptId());
		}

		userService.deleteClassStudent(userId);
	}

	@Override
	public List<ClassTeacherView> listClassTeachers(String deptId) {
		assertClassVisible(deptId);
		List<ClassPartner> partners = classPartnerMapper
				.selectList(Wrappers.<ClassPartner>lambdaQuery().eq(ClassPartner::getDeptId, deptId)
						.orderByAsc(ClassPartner::getCreateAt));
		if (partners.isEmpty()) {
			return Collections.emptyList();
		}
		Set<String> userIds = partners.stream().map(ClassPartner::getUserId).filter(StringUtils::hasText)
				.collect(Collectors.toSet());
		Map<String, User> users = userIds.isEmpty() ? Collections.emptyMap()
				: userMapper.selectBatchIds(userIds).stream().filter(Objects::nonNull)
						.collect(Collectors.toMap(User::getId, u -> u, (a, b) -> a));
		List<ClassTeacherView> result = new ArrayList<>();
		for (ClassPartner partner : partners) {
			ClassTeacherView view = new ClassTeacherView();
			view.setId(partner.getId());
			view.setUserId(partner.getUserId());
			view.setAccessLevel(partner.getAccessLevel() == null ? ACCESS_READ_ONLY : partner.getAccessLevel());
			view.setCreateAt(partner.getCreateAt());
			User user = users.get(partner.getUserId());
			if (user != null) {
				view.setUserName(user.getName());
				if (StringUtils.hasText(user.getDeptId())) {
					Dept dept = deptMapper.selectById(user.getDeptId());
					view.setDeptName(dept == null ? null : dept.getName());
				}
			}
			result.add(view);
		}
		return result;
	}

	@Override
	public List<UserOptionView> listTeacherOptions(String keyword) {
		List<User> users = userMapper.selectList(Wrappers.<User>lambdaQuery()

				.eq(User::getUserType, "staff")
				.like(StringUtils.hasText(keyword), User::getName, keyword)
				.orderByAsc(User::getName).last("LIMIT " + TEACHER_OPTION_LIMIT));
		if (users.isEmpty()) {
			return Collections.emptyList();
		}
		List<String> userIds = users.stream().map(User::getId).collect(Collectors.toList());
		Map<String, String> usernames = accountMapper
				.selectList(Wrappers.<Account>lambdaQuery().in(Account::getUserId, userIds)
						.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name()))
				.stream().filter(a -> StringUtils.hasText(a.getUserId()))
				.collect(Collectors.toMap(Account::getUserId, Account::getAuthAccount, (a, b) -> a));
		Set<String> deptIds = users.stream().map(User::getDeptId).filter(StringUtils::hasText).collect(Collectors.toSet());
		Map<String, String> deptNames = deptIds.isEmpty() ? Collections.emptyMap()
				: deptMapper.selectBatchIds(deptIds).stream().filter(Objects::nonNull)
						.collect(Collectors.toMap(Dept::getId, Dept::getName, (a, b) -> a));
		return users.stream().map(user -> {
			UserOptionView view = new UserOptionView();
			view.setId(user.getId());
			view.setName(user.getName());
			view.setUsername(usernames.get(user.getId()));
			view.setDeptName(user.getDeptId() == null ? null : deptNames.get(user.getDeptId()));
			return view;
		}).collect(Collectors.toList());
	}

	@Override
	public void addClassPartners(ClassPartnerRequest request) {
		if (request == null || !StringUtils.hasText(request.getDeptId())) {
			throw new ValidationException("缺少班级 id");
		}
		Dept dept = deptMapper.selectById(request.getDeptId());
		if (dept == null || !Dept.TYPE_CLASS.equals(dept.getDeptType())) {
			throw new ValidationException("班级不存在");
		}
		if (CollectionUtils.isEmpty(request.getUserIds())) {
			return;
		}
		List<String> userIds = request.getUserIds().stream().filter(StringUtils::hasText).distinct()
				.collect(Collectors.toList());
		if (userIds.isEmpty()) {
			return;
		}
		List<User> matchedUsers = userMapper.selectBatchIds(userIds).stream().filter(Objects::nonNull)
				.collect(Collectors.toList());
		if (matchedUsers.size() != userIds.size()) {
			throw new ValidationException("部分用户不存在，请刷新后重试");
		}
		boolean hasNonStaff = matchedUsers.stream().anyMatch(u -> !"staff".equals(u.getUserType()));
		if (hasNonStaff) {
			throw new ValidationException("只能授权教职工账号管理班级");
		}

		Integer requestedLevel = request.getAccessLevel();
		int accessLevel = requestedLevel == null ? ACCESS_READ_ONLY : normalizeAccessLevel(requestedLevel);
		Map<String, ClassPartner> granted = classPartnerMapper
				.selectList(Wrappers.<ClassPartner>lambdaQuery().eq(ClassPartner::getDeptId, request.getDeptId())
						.in(ClassPartner::getUserId, userIds))
				.stream().filter(partner -> StringUtils.hasText(partner.getUserId()))
				.collect(Collectors.toMap(ClassPartner::getUserId, partner -> partner, (a, b) -> a));
		for (String userId : userIds) {
			ClassPartner exist = granted.get(userId);
			if (exist == null) {
				ClassPartner partner = new ClassPartner();
				partner.setDeptId(request.getDeptId());
				partner.setUserId(userId);
				partner.setAccessLevel(accessLevel);
				classPartnerMapper.insert(partner);
				continue;
			}


			if (requestedLevel != null
					&& !Objects.equals(exist.getAccessLevel() == null ? ACCESS_READ_ONLY : exist.getAccessLevel(), accessLevel)) {
				ClassPartner update = new ClassPartner();
				update.setId(exist.getId());
				update.setAccessLevel(accessLevel);
				classPartnerMapper.updateById(update);
			}
		}
	}

	/** 修改某条授权的级别（1=只读 / 2=可管理） */
	@Override
	public void updateClassPartner(ClassPartnerRequest request) {
		if (request == null || !StringUtils.hasText(request.getDeptId()) || !StringUtils.hasText(request.getId())) {
			throw new ValidationException("缺少授权记录 id");
		}
		if (request.getAccessLevel() == null) {
			throw new ValidationException("请选择授权级别");
		}
		int accessLevel = normalizeAccessLevel(request.getAccessLevel());
		ClassPartner partner = classPartnerMapper.selectById(request.getId());

		if (partner == null || !Objects.equals(partner.getDeptId(), request.getDeptId())) {
			throw new ValidationException("授权记录不存在，请刷新后重试");
		}
		ClassPartner update = new ClassPartner();
		update.setId(partner.getId());
		update.setAccessLevel(accessLevel);
		classPartnerMapper.updateById(update);
	}

	/** 授权级别只接受 1=只读 / 2=可管理；为空按只读处理 */
	private int normalizeAccessLevel(Integer accessLevel) {
		if (accessLevel == null) {
			return ACCESS_READ_ONLY;
		}
		if (accessLevel != ACCESS_READ_ONLY && accessLevel != ACCESS_MANAGE) {
			throw new ValidationException("授权级别只能是 1（只读）或 2（可管理）");
		}
		return accessLevel;
	}

	@Override
	public void deleteClassPartner(ClassPartnerRequest request) {
		if (request == null || !StringUtils.hasText(request.getDeptId()) || !StringUtils.hasText(request.getId())) {
			throw new ValidationException("缺少授权记录 id");
		}
		classPartnerMapper.hardDelete(request.getId(), request.getDeptId());
	}

	@Override
	public void createClassMember(ClassMemberCreateRequest request) {
		if (request == null || !StringUtils.hasText(request.getDeptId())) {
			throw new ValidationException("缺少班级 id");
		}

		assertClassManage(request.getDeptId());
		assertTeachingClass(request.getDeptId());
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
		if (!StringUtils.hasText(request.getPassword())) {
			throw new ValidationException("请填写初始密码");
		}
		if (userService.checkUsernameExist(phone)) {
			throw new ValidationException(ClassStudentService.PHONE_EXISTS_MESSAGE);
		}
		UserRequest userRequest = new UserRequest();
		userRequest.setName(request.getName().trim());
		userRequest.setUsername(phone);
		userRequest.setPassword(request.getPassword());
		userRequest.setPhone(phone);
		userRequest.setEmail(request.getEmail());
		userRequest.setDeptId(request.getDeptId());
		userRequest.setDeptIds(Collections.emptyList());
		try {
			userService.createClassStudent(userRequest);
		}
		catch (org.springframework.dao.DuplicateKeyException ex) {

			throw new ValidationException(ClassStudentService.PHONE_EXISTS_MESSAGE);
		}
	}

	@Override
	public void updateClassMember(ClassMemberUpdateRequest request) {
		if (request == null || !StringUtils.hasText(request.getDeptId()) || !StringUtils.hasText(request.getId())) {
			throw new ValidationException("缺少班级或学员 id");
		}
		assertClassManage(request.getDeptId());
		assertTeachingClass(request.getDeptId());
		User user = userMapper.selectById(request.getId());
		if (user == null || !"student".equals(user.getUserType())) {
			throw new ValidationException("只能编辑学员账号");
		}
		if (!isMemberOfClass(user, request.getDeptId())) {
			throw new AccessDeniedException("这个学员不在当前班级");
		}

		if (!Objects.equals(user.getDeptId(), request.getDeptId())) {
			throw new AccessDeniedException("这个学员的主班不在当前班，只能到主班编辑资料");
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
		UserRequest update = new UserRequest();
		update.setId(user.getId());
		update.setName(request.getName().trim());
		update.setPhone(phone);
		update.setEmail(request.getEmail());
		update.setStatus(request.getStatus());
		update.setPassword(request.getPassword());
		userService.updateClassStudent(update);
	}

	@Override
	public void deleteClassMember(String deptId, String userId) {
		if (!StringUtils.hasText(deptId) || !StringUtils.hasText(userId)) {
			throw new ValidationException("缺少班级或学员 id");
		}
		assertClassManage(deptId);
		assertTeachingClass(deptId);
		User user = userMapper.selectById(userId);
		if (user == null || !"student".equals(user.getUserType())) {
			throw new ValidationException("只能删除学员账号");
		}
		if (!isMemberOfClass(user, deptId)) {
			throw new AccessDeniedException("这个学员不在当前班级");
		}

		if (!Objects.equals(user.getDeptId(), deptId)) {
			throw new ValidationException("这个学员的主班不在当前班，只能移出本班，不能删除账号");
		}
		userService.deleteClassStudent(userId);
	}

	/** 批量导入学员（见 ClassStudentImportService） */
	@Override
	public ClassMemberImportResult importClassMembers(ClassMemberImportRequest request) {
		if (request == null || !StringUtils.hasText(request.getDeptId())) {
			throw new ValidationException("缺少班级 id");
		}

		assertClassManage(request.getDeptId());
		assertTeachingClass(request.getDeptId());
		if (request.getFile() == null || request.getFile().isEmpty()) {
			throw new ValidationException("请选择要导入的 Excel 文件");
		}


		return classStudentImportService.importMembers(request.getDeptId(), request.getFile());
	}


	/** 给成员行补齐「主班 / 兼报班 / 已加入几个班 / 能否调班」，列表与待审核共用 */
	private void fillClassAssignments(List<ClassMemberView> views) {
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
			boolean manageable = primaryDept != null ? canManageDept(primaryDept)
					: (SecurityContextUtils.isAdmin()
							|| SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_GRANT.getCode()));
			view.setCanAssign(assignPermission && manageable);
		}
	}


	@Override
	@CacheEvict(cacheNames = "userCache", key = "#userId")
	public void removeExtraClassMember(String deptId, String userId) {
		if (!StringUtils.hasText(deptId) || !StringUtils.hasText(userId)) {
			throw new ValidationException("缺少班级或学员 id");
		}
		assertClassManage(deptId);
		assertTeachingClass(deptId);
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

	@Override
	public List<ClassMemberView> listMemberCandidates(String targetDeptId, String sourceDeptId, String keyword) {
		if (!StringUtils.hasText(targetDeptId) || !StringUtils.hasText(sourceDeptId)) {
			throw new ValidationException("请选择来源班级");
		}
		if (Objects.equals(targetDeptId, sourceDeptId)) {
			return Collections.emptyList();
		}
		assertClassManage(targetDeptId);
		assertTeachingClass(targetDeptId);
		assertClassVisible(sourceDeptId);
		assertTeachingClass(sourceDeptId);
		Set<String> targetUserIds = listClassMembers(targetDeptId).stream().map(ClassMemberView::getId)
				.filter(StringUtils::hasText).collect(Collectors.toSet());
		String kw = keyword == null ? "" : keyword.trim().toLowerCase(Locale.ROOT);
		return listClassMembers(sourceDeptId).stream()
				.filter(member -> member.getStatus() != null && member.getStatus() == AppConsts.USER_STATUS.VALID)
				.filter(member -> !targetUserIds.contains(member.getId()))
				.filter(member -> kw.isEmpty()
						|| (member.getName() != null && member.getName().toLowerCase(Locale.ROOT).contains(kw))
						|| (member.getPhone() != null && member.getPhone().contains(kw))
						|| (member.getUsername() != null && member.getUsername().contains(kw)))
				.limit(200).collect(Collectors.toList());
	}

	@Override
	@CacheEvict(cacheNames = "userCache", allEntries = true)
	public AddExistingStudentsResult addExistingStudents(AddExistingStudentsRequest request) {
		if (request == null || !StringUtils.hasText(request.getDeptId())
				|| !StringUtils.hasText(request.getSourceDeptId())) {
			throw new ValidationException("缺少目标班级或来源班级");
		}
		assertClassManage(request.getDeptId());
		assertTeachingClass(request.getDeptId());
		assertClassVisible(request.getSourceDeptId());
		assertTeachingClass(request.getSourceDeptId());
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
			if (!isMemberOfClass(user, request.getSourceDeptId())) {
				skip.setReason("不在来源班级");
				result.getSkipped().add(skip);
				continue;
			}
			if (isMemberOfClass(user, request.getDeptId())) {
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
			catch (org.springframework.dao.DuplicateKeyException ex) {
				// 可能是历史软删记录占用了 uk_user_dept，物理重建该学员的附加班记录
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

	@Override
	@CacheEvict(cacheNames = "userCache", key = "#request.userId")
	public void assignStudentClasses(StudentClassAssignRequest request) {
		if (request == null || !StringUtils.hasText(request.getUserId())
				|| !StringUtils.hasText(request.getPrimaryDeptId())) {
			throw new ValidationException("请选择学员和主班");
		}
		User user = userMapper.selectById(request.getUserId());
		if (user == null || !"student".equals(user.getUserType())) {
			throw new ValidationException("只能调整学员账号");
		}
		Dept primary = assertTeachingClass(request.getPrimaryDeptId().trim());
		List<String> extras = request.getExtraDeptIds() == null ? Collections.emptyList()
				: request.getExtraDeptIds().stream().filter(StringUtils::hasText).map(String::trim)
						.filter(deptId -> !Objects.equals(deptId, primary.getId())).distinct()
						.collect(Collectors.toList());
		if (extras.size() > 2) {
			throw new ValidationException("兼报班最多 2 个，加上主班一共最多 3 个班");
		}
		for (String deptId : extras) {
			assertTeachingClass(deptId);
		}
		boolean seeAll = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_GRANT.getCode());
		if (!seeAll) {

			assertClassManage(primary.getId());
			if (StringUtils.hasText(user.getDeptId())) {
				assertClassManage(user.getDeptId());
			}
			for (String deptId : extras) {
				assertClassManage(deptId);
			}
			for (String oldExtra : userDeptMapper.selectList(Wrappers.<UserDept>lambdaQuery()
					.eq(UserDept::getUserId, user.getId())).stream().map(UserDept::getDeptId).filter(StringUtils::hasText)
					.collect(Collectors.toList())) {
				if (!extras.contains(oldExtra) && !Objects.equals(oldExtra, user.getDeptId())) {
					assertClassManage(oldExtra);
				}
			}
		}
		User update = new User();
		update.setId(user.getId());
		update.setDeptId(primary.getId());
		userMapper.updateById(update);
		userDeptMembershipService.saveUserDepts(user.getId(), primary.getId(), extras);
	}

	private boolean isMemberOfClass(User user, String deptId) {
		if (user == null) {
			return false;
		}
		if (Objects.equals(user.getDeptId(), deptId)) {
			return true;
		}
		return userDeptMapper.selectCount(Wrappers.<UserDept>lambdaQuery().eq(UserDept::getUserId, user.getId())
				.eq(UserDept::getDeptId, deptId)) > 0;
	}

	// ---------------------------------------------------------------- 可见性

	private Set<String> visibleDeptIds(List<Dept> depts, Map<String, Dept> byId) {
		String currentUserId = SecurityContextUtils.getUserId();
		boolean seeAll = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_GRANT.getCode());
		if (seeAll) {
			return depts.stream().map(Dept::getId).filter(StringUtils::hasText).collect(Collectors.toCollection(LinkedHashSet::new));
		}
		Set<String> roots = new LinkedHashSet<>();
		for (Dept dept : depts) {
			if (Objects.equals(currentUserId, dept.getCreateBy()) || Objects.equals(currentUserId, dept.getManagerId())) {
				roots.add(dept.getId());
			}
		}
		classPartnerMapper.selectList(Wrappers.<ClassPartner>lambdaQuery().eq(ClassPartner::getUserId, currentUserId))
				.forEach(partner -> {
					if (StringUtils.hasText(partner.getDeptId()) && byId.containsKey(partner.getDeptId())) {
						roots.add(partner.getDeptId());
					}
				});
		if (roots.isEmpty()) {
			return Collections.emptySet();
		}
		return expandDescendants(roots, depts);
	}

	/** 当前用户能「管理」的班级：自己创建/负责的班 + 被授了 access_level=2 的班，并向下覆盖所有下级班 */
	private Set<String> manageableDeptIds(List<Dept> depts, Map<String, Dept> byId) {
		if (SecurityContextUtils.isAdmin() || SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_GRANT.getCode())) {
			return depts.stream().map(Dept::getId).filter(StringUtils::hasText)
					.collect(Collectors.toCollection(LinkedHashSet::new));
		}
		String currentUserId = SecurityContextUtils.getUserId();
		if (!StringUtils.hasText(currentUserId)) {
			return Collections.emptySet();
		}
		Set<String> roots = new LinkedHashSet<>();
		for (Dept dept : depts) {
			if (Objects.equals(currentUserId, dept.getCreateBy()) || Objects.equals(currentUserId, dept.getManagerId())) {
				roots.add(dept.getId());
			}
		}
		classPartnerMapper
				.selectList(Wrappers.<ClassPartner>lambdaQuery().eq(ClassPartner::getUserId, currentUserId)
						.eq(ClassPartner::getAccessLevel, ACCESS_MANAGE))
				.forEach(partner -> {
					if (StringUtils.hasText(partner.getDeptId()) && byId.containsKey(partner.getDeptId())) {
						roots.add(partner.getDeptId());
					}
				});
		if (roots.isEmpty()) {
			return Collections.emptySet();
		}
		return expandDescendants(roots, depts);
	}

	/** 从 roots 出发沿 parent_id 向下展开（授权/负责一个班包含它的全部下级班） */
	private Set<String> expandDescendants(Set<String> roots, List<Dept> depts) {
		Map<String, List<Dept>> childMap = depts.stream()
				.filter(d -> StringUtils.hasText(d.getParentId()))
				.collect(Collectors.groupingBy(Dept::getParentId));
		Set<String> result = new LinkedHashSet<>(roots);
		Deque<String> queue = new ArrayDeque<>(roots);
		while (!queue.isEmpty()) {
			String parent = queue.poll();
			for (Dept child : childMap.getOrDefault(parent, Collections.emptyList())) {
				if (result.add(child.getId())) {
					queue.add(child.getId());
				}
			}
		}
		return result;
	}

	/** 补上祖先节点，保证被授权的班在树里有路径可显示 */
	private Set<String> withAncestors(Set<String> visible, Map<String, Dept> byId) {
		Set<String> include = new LinkedHashSet<>(visible);
		for (String id : visible) {
			Dept current = byId.get(id);
			int depth = 0;
			while (current != null && StringUtils.hasText(current.getParentId())
					&& !ROOT_DEPT_PARENT_ID.equals(current.getParentId()) && depth++ < 64) {
				String parentId = current.getParentId();
				if (!byId.containsKey(parentId) || !include.add(parentId)) {
					break;
				}
				current = byId.get(parentId);
			}
		}
		return include;
	}

	private ClassNodeView toNode(Dept dept, Map<String, List<Dept>> childMap, Set<String> include,
			Set<String> visible, Set<String> manageable, Map<String, Long> counts, Map<String, String> managerNames,
			Map<String, List<String>> roleIdsByDept) {
		ClassNodeView view = new ClassNodeView();
		view.setId(dept.getId());
		view.setName(dept.getName());
		view.setParentId(dept.getParentId());
		view.setManagerId(dept.getManagerId());
		view.setMemberCount(counts.getOrDefault(dept.getId(), 0L));
		view.setAccessible(visible.contains(dept.getId()));
		view.setManageable(manageable.contains(dept.getId()));
		view.setRoleIds(roleIdsByDept.getOrDefault(dept.getId(), Collections.emptyList()));
		view.setClassKind(classKindOf(dept));
		view.setStatus(dept.getStatus());
		view.setAllowRegister(Boolean.TRUE.equals(dept.getAllowRegister()));
		view.setValidFrom(dept.getValidFrom());
		view.setValidTo(dept.getValidTo());
		if (StringUtils.hasText(dept.getManagerId())) {
			view.setManagerName(managerNames.computeIfAbsent(dept.getManagerId(), userId -> {
				User user = userMapper.selectById(userId);
				return user == null ? null : user.getName();
			}));
		}
		view.setChildren(childMap.getOrDefault(dept.getId(), Collections.emptyList()).stream()
				.filter(child -> include.contains(child.getId()))
				.map(child -> toNode(child, childMap, include, visible, manageable, counts, managerNames, roleIdsByDept))
				.collect(Collectors.toList()));
		return view;
	}

	/** 一次取出本页所有组的角色绑定，避免每个节点查一次 */
	private Map<String, List<String>> loadDeptRoleIds(Set<String> deptIds) {
		if (deptIds.isEmpty()) {
			return Collections.emptyMap();
		}
		return deptRoleMapper.selectList(Wrappers.<DeptRole>lambdaQuery().in(DeptRole::getDeptId, deptIds)).stream()
				.filter(role -> StringUtils.hasText(role.getDeptId()) && StringUtils.hasText(role.getRoleId()))
				.collect(Collectors.groupingBy(DeptRole::getDeptId,
						Collectors.mapping(DeptRole::getRoleId, Collectors.toList())));
	}

	private List<ClassNodeView> filterByKeyword(List<ClassNodeView> nodes, String keyword) {
		List<ClassNodeView> result = new ArrayList<>();
		for (ClassNodeView node : nodes) {
			List<ClassNodeView> children = filterByKeyword(
					node.getChildren() == null ? Collections.emptyList() : node.getChildren(), keyword);
			boolean hit = node.getName() != null && node.getName().contains(keyword);
			if (hit || !children.isEmpty()) {
				node.setChildren(children);
				result.add(node);
			}
		}
		return result;
	}

	private Map<String, Long> countMembers(Set<String> deptIds) {
		Map<String, Long> counts = new HashMap<>();
		if (deptIds.isEmpty()) {
			return counts;
		}
		userMapper.selectList(Wrappers.<User>lambdaQuery().select(User::getDeptId)
				.eq(User::getUserType, "student").in(User::getDeptId, deptIds))
				.forEach(user -> counts.merge(user.getDeptId(), 1L, Long::sum));
		List<UserDept> extras = userDeptMapper.selectList(Wrappers.<UserDept>lambdaQuery()
				.in(UserDept::getDeptId, deptIds));
		if (!extras.isEmpty()) {
			Set<String> extraUserIds = extras.stream().map(UserDept::getUserId).filter(StringUtils::hasText)
					.collect(Collectors.toSet());
			Map<String, String> userTypes = extraUserIds.isEmpty() ? Collections.emptyMap()
					: userMapper.selectBatchIds(extraUserIds).stream().filter(Objects::nonNull)
							.collect(Collectors.toMap(User::getId, User::getUserType, (a, b) -> a));
			extras.stream().filter(userDept -> "student".equals(userTypes.get(userDept.getUserId())))
					.forEach(userDept -> counts.merge(userDept.getDeptId(), 1L, Long::sum));
		}
		return counts;
	}

	/** 判断当前用户能否看这个班：自己创建/负责、被授权（含授权在祖先班）、或管理员/class:grant；返回 班级实体，供调用方复用 */
	private Dept assertClassVisible(String deptId) {
		if (!StringUtils.hasText(deptId)) {
			throw new ValidationException("缺少班级 id");
		}
		Dept dept = deptMapper.selectById(deptId);
		if (dept == null) {
			throw new ValidationException("班级不存在");
		}
		assertDeptIsClass(dept);
		if (SecurityContextUtils.isAdmin() || SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_GRANT.getCode())) {
			return dept;
		}
		String currentUserId = SecurityContextUtils.getUserId();
		List<String> chain = ancestorChain(deptId);
		Map<String, Dept> byId = new HashMap<>();
		byId.put(dept.getId(), dept);
		for (String id : chain) {
			Dept current = byId.computeIfAbsent(id, deptMapper::selectById);
			if (current != null && (Objects.equals(currentUserId, current.getCreateBy())
					|| Objects.equals(currentUserId, current.getManagerId()))) {
				return dept;
			}
		}
		boolean granted = classPartnerMapper
				.selectCount(Wrappers.<ClassPartner>lambdaQuery().eq(ClassPartner::getUserId, currentUserId)
						.in(ClassPartner::getDeptId, chain)) > 0;
		if (granted) {
			return dept;
		}
		throw new AccessDeniedException("没有权限查看该班级，请联系管理员分配");
	}

	/** 判断当前用户能否修改这个班（增删改学员、批量导入）；返回 班级实体，供调用方复用 */
	public Dept assertClassManage(String deptId) {
		if (!StringUtils.hasText(deptId)) {
			throw new ValidationException("缺少班级 id");
		}
		Dept dept = deptMapper.selectById(deptId);
		if (dept == null) {
			throw new ValidationException("班级不存在");
		}
		assertDeptIsClass(dept);
		if (canManageDept(dept)) {
			return dept;
		}
		throw new AccessDeniedException(MANAGE_DENIED_MESSAGE);
	}

	/** class_kind：空/非法值按容器班；新建时前端不传则默认教学班 */
	private String normalizeClassKind(String value) {
		return Dept.CLASS_KIND_GROUP.equalsIgnoreCase(value) ? Dept.CLASS_KIND_GROUP : Dept.CLASS_KIND_TEACHING;
	}

	private String classKindOf(Dept dept) {
		return dept != null && Dept.CLASS_KIND_TEACHING.equals(dept.getClassKind()) ? Dept.CLASS_KIND_TEACHING
				: Dept.CLASS_KIND_GROUP;
	}

	/** 教学班闸门：容器班只做层级，不能直接收学员/开放注册/分资源 */
	private Dept assertTeachingClass(String deptId) {
		Dept dept = deptMapper.selectById(deptId);
		if (dept == null) {
			throw new ValidationException("班级不存在");
		}
		assertDeptIsClass(dept);
		if (!Dept.CLASS_KIND_TEACHING.equals(classKindOf(dept))) {
			throw new ValidationException("这是容器班，只做层级；请选择下级教学班");
		}
		return dept;
	}

	/** 开放注册只允许教学班，并且受全局总闸与 class:register 权限约束 */
	private void assertRegisterAllowedForClassKind(String classKind, Boolean allowRegister) {
		if (!Boolean.TRUE.equals(allowRegister)) {
			return;
		}
		if (!Dept.CLASS_KIND_TEACHING.equals(classKind)) {
			throw new ValidationException("容器班不能开放注册，请选择教学班");
		}
		if (!SecurityContextUtils.isAdmin() && !SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_REGISTER.getCode())) {
			throw new AccessDeniedException("没有开放班级注册的权限");
		}
		SystemInfo.RegisterInfo registerInfo = systemService.getSystemInfo().getRegisterInfo();
		if (registerInfo != null && Boolean.FALSE.equals(registerInfo.getRegisterEnabled())) {
			throw new ValidationException("管理员未开启全局注册，暂时不能开放班级注册");
		}
	}

	/** 只有 dept_type=class 的节点才是班级；用户组（org）不能走班级的读写接口 */
	private void assertDeptIsClass(Dept dept) {
		if (!Dept.TYPE_CLASS.equals(dept.getDeptType())) {
			throw new ValidationException("该用户组不是班级");
		}
	}

	private boolean canManageDept(Dept dept) {
		if (SecurityContextUtils.isAdmin() || SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_GRANT.getCode())) {
			return true;
		}
		String currentUserId = SecurityContextUtils.getUserId();
		if (!StringUtils.hasText(currentUserId)) {
			return false;
		}
		List<String> chain = ancestorChain(dept.getId());
		for (String id : chain) {
			Dept current = Objects.equals(id, dept.getId()) ? dept : deptMapper.selectById(id);
			if (current != null && (Objects.equals(currentUserId, current.getCreateBy())
					|| Objects.equals(currentUserId, current.getManagerId()))) {
				return true;
			}
		}
		return classPartnerMapper
				.selectCount(Wrappers.<ClassPartner>lambdaQuery().eq(ClassPartner::getUserId, currentUserId)
						.eq(ClassPartner::getAccessLevel, ACCESS_MANAGE).in(ClassPartner::getDeptId, chain)) > 0;
	}

	/** 自身 + 祖先链（不含根 "0"），用于「授权一个班含下级班」的向上匹配 */
	private List<String> ancestorChain(String deptId) {
		List<String> chain = new ArrayList<>();
		String cursor = deptId;
		int depth = 0;
		while (StringUtils.hasText(cursor) && !ROOT_DEPT_PARENT_ID.equals(cursor) && depth++ < 64) {
			chain.add(cursor);
			Dept dept = deptMapper.selectById(cursor);
			cursor = dept == null ? null : dept.getParentId();
		}
		return chain;
	}

	private Map<String, List<String>> loadRoleNames(List<String> userIds) {
		List<UserRole> userRoles = userRoleMapper
				.selectList(Wrappers.<UserRole>lambdaQuery().in(UserRole::getUserId, userIds));
		if (userRoles.isEmpty()) {
			return Collections.emptyMap();
		}
		Set<String> roleIds = userRoles.stream().map(UserRole::getRoleId).filter(StringUtils::hasText)
				.collect(Collectors.toSet());
		Map<String, String> roleNameById = roleIds.isEmpty() ? Collections.emptyMap()
				: roleMapper.selectBatchIds(roleIds).stream().filter(Objects::nonNull)
						.collect(Collectors.toMap(Role::getId, Role::getName, (a, b) -> a));
		Map<String, List<String>> result = new HashMap<>();
		for (UserRole userRole : userRoles) {
			String roleName = roleNameById.get(userRole.getRoleId());
			if (roleName != null) {
				result.computeIfAbsent(userRole.getUserId(), key -> new ArrayList<>()).add(roleName);
			}
		}
		return result;
	}

}
