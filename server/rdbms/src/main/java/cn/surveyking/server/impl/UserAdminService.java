package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.CacheConsts;
import cn.surveyking.server.core.extension.spi.OperationGuard;
import cn.surveyking.server.core.security.PasswordEncoder;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.UserProfileRequest;
import cn.surveyking.server.domain.dto.UserRequest;
import cn.surveyking.server.domain.mapper.UserPositionDtoMapper;
import cn.surveyking.server.domain.mapper.UserViewMapper;
import cn.surveyking.server.domain.model.Account;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.Role;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.domain.model.UserPosition;
import cn.surveyking.server.domain.model.UserRole;
import cn.surveyking.server.mapper.AccountMapper;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.RoleMapper;
import cn.surveyking.server.mapper.UserDeptMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.mapper.UserPositionMapper;
import cn.surveyking.server.mapper.UserRoleMapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import jakarta.validation.ValidationException;
import java.util.*;
import java.util.regex.Pattern;

import static org.apache.commons.lang3.StringUtils.isBlank;
import static org.apache.commons.lang3.StringUtils.isNotBlank;













@Component
@RequiredArgsConstructor
public class UserAdminService {

	private static final Pattern STRONG_PASSWORD_PATTERN = Pattern.compile("^.{8,32}$");

	private static final Set<String> TRIVIAL_PASSWORDS = Set.of("12345678", "123456789", "1234567890", "87654321",
			"00000000", "11111111", "password", "password1", "password123", "qwertyui", "qwertyuiop", "qwerty123",
			"admin123", "admin1234", "abc12345", "abcd1234", "1qaz2wsx", "1q2w3e4r");



	private final OperationGuard operationGuard;

	private final UserMapper userMapper;

	private final DeptMapper deptMapper;

	private final AccountMapper accountMapper;

	private final UserViewMapper userViewMapper;

	private final UserRoleMapper userRoleMapper;

	private final UserDeptMapper userDeptMapper;

	private final UserPositionMapper userPositionMapper;

	private final UserPositionDtoMapper userPositionDtoMapper;

	private final PasswordEncoder passwordEncoder;

	private final CacheManager cacheManager;

	private final UserDeptMembershipService deptService;

	private final UserPermissionGuard permissionGuard;

	private final UserAuthService userAuthService;

	private final RoleMapper roleMapper;

	public void createUser(UserRequest request) {
		createUser(request, true);
	}

	/** 目标是系统内置学员角色，不需要也不应该要求老师拥有学员的全部权限串 */
	public void createUser(UserRequest request, boolean assertDeptRoles) {

		if (!StringUtils.hasText(request.getUserType())) {
			request.setUserType("student");
		}

		assertUserDeptTypes(request.getUserType(), request.getDeptId(), request.getDeptIds());

		if (assertDeptRoles) {
			permissionGuard.assertDeptAssignmentAllowed(request.getDeptId(), request.getDeptIds());
		}
		User user = userViewMapper.fromRequest(request);
		userMapper.insert(user);


		Account account = userViewMapper.toAccount(request);
		account.setAuthType(AppConsts.AUTH_TYPE.PWD.name());
		account.setUserType(AppConsts.USER_TYPE.SysUser.toString());
		account.setAuthSecret(passwordEncoder.encode(request.getPassword()));
		account.setUserId(user.getId());
		account.setStatus(request.getStatus());
		accountMapper.insert(account);


		request.setId(user.getId());
		addUserRoles(request);

		addUserPositions(request);

		deptService.saveUserDepts(user.getId(), user.getDeptId(), request.getDeptIds());
	}

	/** 教职工只能加入用户组（dept_type=org），学员只能加入班级（dept_type=class） */
	private void assertUserDeptTypes(String userType, String deptId, List<String> deptIds) {
		if (!StringUtils.hasText(userType)) {
			return;
		}
		boolean student = "student".equals(userType);
		Set<String> targetDeptIds = new LinkedHashSet<>();
		if (StringUtils.hasText(deptId)) {
			targetDeptIds.add(deptId.trim());
		}
		if (!CollectionUtils.isEmpty(deptIds)) {
			deptIds.stream().filter(StringUtils::hasText).map(String::trim).forEach(targetDeptIds::add);
		}
		if (targetDeptIds.isEmpty()) {
			return;
		}
		if (student && targetDeptIds.size() > 3) {
			throw new ValidationException("一个学员最多加入 3 个班（1 个主班 + 2 个兼报班）");
		}
		String expected = student ? Dept.TYPE_CLASS : Dept.TYPE_ORG;
		String message = student ? "学员只能加入班级（class）" : "教职工只能加入用户组（org）";
		for (Dept dept : deptMapper.selectBatchIds(targetDeptIds)) {
			if (dept == null) {
				continue;
			}
			String actual = Dept.TYPE_CLASS.equals(dept.getDeptType()) ? Dept.TYPE_CLASS : Dept.TYPE_ORG;
			if (!expected.equals(actual)) {
				throw new ValidationException(message);
			}
			if (student && !Dept.CLASS_KIND_TEACHING.equals(dept.getClassKind())) {
				throw new ValidationException("学员只能加入教学班（teaching），不能加入容器班");
			}
		}
	}

	public void createSystemUser(UserRequest request) {
		validateStrongPassword(request.getPassword(), null);
		request.setUserType("staff");
		permissionGuard.assertGrantableRoles(request.getRoles());

		permissionGuard.assertRoleGrantScope(request.getRoles());
		createUser(request);
	}

	private void addUserRoles(UserRequest request) {
		if (!CollectionUtils.isEmpty(request.getRoles())) {
			request.getRoles().forEach(roleId -> {
				UserRole userRole = new UserRole();
				userRole.setUserId(request.getId());
				userRole.setRoleId(roleId);
				userRole.setUserType(AppConsts.USER_TYPE.SysUser.name());
				userRoleMapper.insert(userRole);
			});
		}
	}

	private void addUserPositions(UserRequest request) {
		if (!CollectionUtils.isEmpty(request.getUserPositions())) {
			request.getUserPositions().forEach(userPositionRequest -> {
				UserPosition userPosition = userPositionDtoMapper.fromRequest(userPositionRequest);
				userPosition.setUserId(request.getId());
				userPositionMapper.insert(userPosition);
			});
		}
	}

	public void updateUser(UserRequest request) {
		if (request.getId() == null) {
			return;
		}
		operationGuard.checkUserUpdate(request, findPwdUsername(request.getId()), findCurrentRoleIds(request.getId()));
		permissionGuard.assertManageableUser(request.getId());
		permissionGuard.assertGrantableRoles(request.getRoles());

		permissionGuard.assertRoleGrantScope(request.getRoles());
		User current = userMapper.selectById(request.getId());

		assertUserDeptTypes(
				StringUtils.hasText(request.getUserType()) ? request.getUserType()
						: current == null ? null : current.getUserType(),
				request.getDeptId() != null ? request.getDeptId() : current == null ? null : current.getDeptId(),
				request.getDeptIds() != null ? request.getDeptIds() : deptService.listExtraDeptIds(request.getId()));

		permissionGuard.assertDeptAssignmentAllowed(request.getDeptId() != null ? request.getDeptId() : current == null ? null : current.getDeptId(),
				request.getDeptIds() != null ? request.getDeptIds() : deptService.listExtraDeptIds(request.getId()));
		assertNotLastActiveAdmin(request.getId(), request.getStatus(), request.getRoles(), false);
		if (isNotBlank(request.getPassword())) {
			validateStrongPassword(request.getPassword(), null);
		}
		User user = userViewMapper.fromRequest(request);
		userMapper.updateById(user);

		if (request.getStatus() != null || isNotBlank(request.getPassword()) || isNotBlank(request.getUsername())) {

			Account account = accountMapper.selectOne(Wrappers.<Account>lambdaQuery()
					.eq(Account::getUserId, request.getId()).eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name()));
			if (account != null) {
				if (isNotBlank(request.getPassword()) && Objects.equals(request.getId(), SecurityContextUtils.getUserId())
						&& !SecurityContextUtils.isAdmin() && isBlank(request.getOldPassword())) {
					throw new ValidationException(userAuthService.i18n("user.password.invalid"));
				}
				if (isNotBlank(request.getPassword()) && isNotBlank(request.getOldPassword())) {
					if (!passwordEncoder.matches(request.getOldPassword(), account.getAuthSecret())) {
						throw new ValidationException(userAuthService.i18n("user.password.invalid"));
					}
				}
				if (isNotBlank(request.getUsername())) {
					account.setAuthAccount(request.getUsername());
				}
				if (request.getStatus() != null) {
					account.setStatus(request.getStatus());
				}
				boolean shouldRevoke = isNotBlank(request.getPassword())
						|| (request.getStatus() != null && Integer.valueOf(0).equals(request.getStatus()));
				if (isNotBlank(request.getPassword())) {
					account.setAuthSecret(passwordEncoder.encode(request.getPassword()));
				}
				accountMapper.updateById(account);
				if (shouldRevoke) {
					try {
						cn.surveyking.server.core.security.JwtTokenUtil jwt = cn.surveyking.server.core.uitls.ContextHelper
								.getBean(cn.surveyking.server.core.security.JwtTokenUtil.class);
						if (jwt != null) {
							jwt.revokeUserTokens(account.getUserId());
						}
					}
					catch (Exception ignored) {
					}
				}
			}
		}


		if (request.getRoles() != null) {
			userRoleMapper.delete(Wrappers.<UserRole>lambdaQuery().eq(UserRole::getUserId, request.getId()));
			addUserRoles(request);
		}

		if (request.getUserPositions() != null) {
			userPositionMapper
					.delete(Wrappers.<UserPosition>lambdaQuery().eq(UserPosition::getUserId, request.getId()));
			addUserPositions(request);
		}

		if (request.getDeptIds() != null) {
			String mainDeptId = request.getDeptId();
			if (!StringUtils.hasText(mainDeptId)) {
				mainDeptId = current == null ? null : current.getDeptId();
			}
			deptService.saveUserDepts(request.getId(), mainDeptId, request.getDeptIds());
		}
		evictUserAfterCommit(request.getId());
	}

	public void updateUserProfile(String userId, UserProfileRequest request) {
		if (userId == null) {
			throw new AccessDeniedException("未登录用户不能修改个人资料");
		}
		operationGuard.checkUserProfileUpdate(userId, findPwdUsername(userId), request);
		User user = new User();
		user.setId(userId);
		user.setName(request.getName());
		user.setAvatar(request.getAvatar());
		user.setProfile(request.getProfile());
		user.setPhone(request.getPhone());
		user.setEmail(request.getEmail());
		user.setGender(request.getGender());
		user.setCorrectTimes(request.getCorrectTimes());
		userMapper.updateById(user);

		if (isNotBlank(request.getPassword())) {
			validateStrongPassword(request.getPassword(), null);
			if (isBlank(request.getOldPassword())) {
				throw new ValidationException(userAuthService.i18n("user.password.invalid"));
			}
			Account account = accountMapper.selectOne(Wrappers.<Account>lambdaQuery().eq(Account::getUserId, userId)
					.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name()));
			if (account == null || !passwordEncoder.matches(request.getOldPassword(), account.getAuthSecret())) {
				throw new ValidationException(userAuthService.i18n("user.password.invalid"));
			}
			account.setAuthSecret(passwordEncoder.encode(request.getPassword()));
			accountMapper.updateById(account);
			try {
						cn.surveyking.server.core.security.JwtTokenUtil jwt = cn.surveyking.server.core.uitls.ContextHelper
								.getBean(cn.surveyking.server.core.security.JwtTokenUtil.class);
						if (jwt != null) {
							jwt.revokeUserTokens(userId);
						}
					}
					catch (Exception ignored) {
					}
		}
		evictUserAfterCommit(userId);
	}

	public void updateUiZoom(UserRequest request) {
		if (request == null || request.getUiZoom() == null) {
			return;
		}


		double zoom;
		try {
			zoom = Double.parseDouble(String.valueOf(request.getUiZoom()));
		}
		catch (NumberFormatException ex) {
			return;
		}
		if (zoom < 0.9) {
			zoom = 0.9;
		}
		if (zoom > 1.3) {
			zoom = 1.3;
		}
		User update = new User();
		update.setId(SecurityContextUtils.getUserId());
		update.setUiZoom(String.valueOf(zoom));
		userMapper.updateById(update);

		evictUserAfterCommit(SecurityContextUtils.getUserId());
	}

	public void updateUiTheme(UserRequest request) {
		if (request == null || request.getUiTheme() == null) {
			return;
		}

		String theme = "light".equals(request.getUiTheme()) ? "light" : "dark";
		User update = new User();
		update.setId(SecurityContextUtils.getUserId());
		update.setUiTheme(theme);
		userMapper.updateById(update);
		evictUserAfterCommit(SecurityContextUtils.getUserId());
	}

	private static final java.util.regex.Pattern BCP47_LOCALE =
			java.util.regex.Pattern.compile("^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$");

	public void updateUiLocale(UserRequest request) {
		if (request == null || request.getUiLocale() == null) {
			return;
		}
		String raw = request.getUiLocale().trim().replace('_', '-');
		String normalized;
		if (raw.length() <= 16 && BCP47_LOCALE.matcher(raw).matches()) {
			String tag = java.util.Locale.forLanguageTag(raw).toLanguageTag();
			normalized = (!"und".equals(tag) && tag.length() <= 16) ? tag : raw;
		} else {
			normalized = "zh-CN";
		}
		User update = new User();
		update.setId(SecurityContextUtils.getUserId());
		update.setUiLocale(normalized);
		userMapper.updateById(update);
		evictUserAfterCommit(SecurityContextUtils.getUserId());
	}

	public void deleteUser(String id) {
		operationGuard.checkUserDelete(id, findPwdUsername(id));
		permissionGuard.assertManageableUser(id);
		assertNotLastActiveAdmin(id, null, null, true);
		userMapper.deleteById(id);
		accountMapper.physicallyDeleteExternalByUserId(id);
		accountMapper.delete(Wrappers.<Account>lambdaQuery().eq(Account::getUserId, id));

		userDeptMapper.deleteByUserId(id);
		userRoleMapper.delete(Wrappers.<UserRole>lambdaQuery().eq(UserRole::getUserId, id));
		evictUserAfterCommit(id);
	}

	public void updateUserPosition(UserRequest request) {
		userPositionMapper
				.delete(Wrappers.<UserPosition>lambdaQuery().eq(UserPosition::getUserId, request.getId()));
		if (!CollectionUtils.isEmpty(request.getUserPositions())) {
			request.getUserPositions().forEach(userPositionRequest -> {
				UserPosition position = userPositionDtoMapper.fromRequest(userPositionRequest);
				position.setUserId(request.getId());
				userPositionMapper.insert(position);
			});
		}
	}

	private String findPwdUsername(String userId) {
		if (!StringUtils.hasText(userId)) {
			return null;
		}
		Account account = accountMapper.selectOne(Wrappers.<Account>lambdaQuery().eq(Account::getUserId, userId.trim())
				.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name()).last("limit 1"));
		return account != null ? account.getAuthAccount() : null;
	}

	private List<String> findCurrentRoleIds(String userId) {
		if (!StringUtils.hasText(userId)) {
			return List.of();
		}
		return userRoleMapper.selectList(Wrappers.<UserRole>lambdaQuery().eq(UserRole::getUserId, userId.trim()))
				.stream().map(UserRole::getRoleId).filter(StringUtils::hasText).toList();
	}

	/** 禁止删除、停用或剥夺最后一名有效超级管理员的 admin 角色 */
	private void assertNotLastActiveAdmin(String userId, Integer nextStatus, List<String> nextRoleIds,
			boolean deleting) {
		if (!StringUtils.hasText(userId)) {
			return;
		}
		Role adminRole = roleMapper
				.selectOne(Wrappers.<Role>lambdaQuery().eq(Role::getCode, "admin").last("limit 1"));
		if (adminRole == null) {
			return;
		}
		boolean isAdminUser = userRoleMapper.selectCount(Wrappers.<UserRole>lambdaQuery()
				.eq(UserRole::getUserId, userId).eq(UserRole::getRoleId, adminRole.getId())) > 0;
		if (!isAdminUser) {
			return;
		}
		boolean losingAdmin = deleting
				|| (nextStatus != null && !Objects.equals(nextStatus, AppConsts.USER_STATUS.VALID))
				|| (nextRoleIds != null && !nextRoleIds.contains(adminRole.getId()));
		if (!losingAdmin) {
			return;
		}
		List<String> otherAdminUserIds = userRoleMapper
				.selectList(Wrappers.<UserRole>lambdaQuery().eq(UserRole::getRoleId, adminRole.getId())
						.ne(UserRole::getUserId, userId))
				.stream().map(UserRole::getUserId).filter(StringUtils::hasText).distinct().toList();
		long otherActiveAdmins = otherAdminUserIds.isEmpty() ? 0
				: userMapper.selectCount(Wrappers.<User>lambdaQuery().in(User::getId, otherAdminUserIds)
						.eq(User::getStatus, AppConsts.USER_STATUS.VALID));
		if (otherActiveAdmins < 1) {
			throw new AccessDeniedException("系统至少需要保留一名有效超级管理员");
		}
	}

	public void validateStrongPassword(String password, Integer rowNum) {
		if (isNotBlank(password) && STRONG_PASSWORD_PATTERN.matcher(password).matches() && !isTrivialPassword(password)) {
			return;
		}
		if (rowNum != null) {
			throw new ValidationException(userAuthService.i18n("user.import.passwordWeak", rowNum));
		}
		throw new ValidationException(userAuthService.i18n("user.password.strong"));
	}

	private static boolean isTrivialPassword(String password) {
		String trimmed = password.trim();
		if (trimmed.isEmpty() || TRIVIAL_PASSWORDS.contains(trimmed.toLowerCase(Locale.ROOT))) {
			return true;
		}
		if (trimmed.chars().distinct().count() <= 1) {
			return true;
		}
		if (trimmed.length() >= 8) {
			int step = trimmed.charAt(1) - trimmed.charAt(0);
			if (step == 1 || step == -1) {
				boolean sequential = true;
				for (int i = 2; i < trimmed.length(); i++) {
					if (trimmed.charAt(i) - trimmed.charAt(i - 1) != step) {
						sequential = false;
						break;
					}
				}
				if (sequential) {
					return true;
				}
			}
		}
		return false;
	}

	public void evictUserAfterCommit(String userId) {
		Cache userCache = cacheManager.getCache(CacheConsts.userCacheName);
		if (userCache == null || userId == null) {
			return;
		}
		Runnable evict = () -> userCache.evictIfPresent(userId);
		if (TransactionSynchronizationManager.isActualTransactionActive()
				&& TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					evict.run();
				}
			});
		}
		else {
			evict.run();
		}
	}

}
