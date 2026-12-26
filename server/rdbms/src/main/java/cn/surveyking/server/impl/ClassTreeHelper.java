// 班级树层级展开、祖先补全、关键字过滤与成员统计辅助工具。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.PermissionEnum;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.ClassNodeView;
import cn.surveyking.server.domain.model.ClassPartner;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.DeptRole;
import cn.surveyking.server.domain.model.Role;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.domain.model.UserDept;
import cn.surveyking.server.domain.model.UserRole;
import cn.surveyking.server.mapper.ClassPartnerMapper;
import cn.surveyking.server.mapper.DeptRoleMapper;
import cn.surveyking.server.mapper.RoleMapper;
import cn.surveyking.server.mapper.UserDeptMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.mapper.UserRoleMapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import org.springframework.util.StringUtils;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

final class ClassTreeHelper {

	private static final String ROOT_DEPT_PARENT_ID = "0";

	private static final int ACCESS_MANAGE = 2;

	private ClassTreeHelper() {
	}

	static Set<String> visibleDeptIds(List<Dept> depts, Map<String, Dept> byId, ClassPartnerMapper classPartnerMapper) {
		String currentUserId = SecurityContextUtils.getUserId();
		boolean seeAll = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority(PermissionEnum.CLASS_GRANT.getCode());
		if (seeAll) {
			return depts.stream().map(Dept::getId).filter(StringUtils::hasText)
					.collect(Collectors.toCollection(LinkedHashSet::new));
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
		return roots.isEmpty() ? Collections.emptySet() : expandDescendants(roots, depts);
	}

	static Set<String> manageableDeptIds(List<Dept> depts, Map<String, Dept> byId, ClassPartnerMapper classPartnerMapper) {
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
		return roots.isEmpty() ? Collections.emptySet() : expandDescendants(roots, depts);
	}

	static Set<String> expandDescendants(Set<String> roots, List<Dept> depts) {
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

	static Set<String> withAncestors(Set<String> visible, Map<String, Dept> byId) {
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

	static ClassNodeView toNode(Dept dept, Map<String, List<Dept>> childMap, Set<String> include,
			Set<String> visible, Set<String> manageable, Map<String, Long> counts, Map<String, String> managerNames,
			Map<String, List<String>> roleIdsByDept, UserMapper userMapper) {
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
				.map(child -> toNode(child, childMap, include, visible, manageable, counts, managerNames,
						roleIdsByDept, userMapper))
				.collect(Collectors.toList()));
		return view;
	}

	static Map<String, List<String>> loadDeptRoleIds(Set<String> deptIds, DeptRoleMapper deptRoleMapper) {
		if (deptIds.isEmpty()) {
			return Collections.emptyMap();
		}
		return deptRoleMapper.selectList(Wrappers.<DeptRole>lambdaQuery().in(DeptRole::getDeptId, deptIds)).stream()
				.filter(role -> StringUtils.hasText(role.getDeptId()) && StringUtils.hasText(role.getRoleId()))
				.collect(Collectors.groupingBy(DeptRole::getDeptId,
						Collectors.mapping(DeptRole::getRoleId, Collectors.toList())));
	}

	static List<ClassNodeView> filterByKeyword(List<ClassNodeView> nodes, String keyword) {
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

	static Map<String, Long> countMembers(Set<String> deptIds, UserMapper userMapper, UserDeptMapper userDeptMapper) {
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

	static String normalizeClassKind(String value) {
		return Dept.CLASS_KIND_GROUP.equalsIgnoreCase(value) ? Dept.CLASS_KIND_GROUP : Dept.CLASS_KIND_TEACHING;
	}

	static String classKindOf(Dept dept) {
		return dept != null && Dept.CLASS_KIND_TEACHING.equals(dept.getClassKind()) ? Dept.CLASS_KIND_TEACHING
				: Dept.CLASS_KIND_GROUP;
	}

	static Map<String, List<String>> loadRoleNames(List<String> userIds, UserRoleMapper userRoleMapper, RoleMapper roleMapper) {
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
