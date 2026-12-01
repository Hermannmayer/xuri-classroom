package cn.surveyking.server.core.audit;

import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.Role;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.RoleMapper;
import cn.surveyking.server.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
























@Slf4j
@Component
@RequiredArgsConstructor
public class AuditTargetResolver {

	private final DeptMapper deptMapper;

	private final UserMapper userMapper;

	private final RoleMapper roleMapper;

	private final ProjectMapper projectMapper;

	private final RepoMapper repoMapper;

	/** 解析目标名称；解析不到或只解析出纯数字时返回 null（前端显示占位）；返回 目标名称或 null */
	public String resolve(String uri, Object[] args) {
		return readableName(resolveByPath(uri, args));
	}

	/** 按 URI 前缀分派并解析目标名称；解析不到返回 null */
	private String resolveByPath(String uri, Object[] args) {
		try {
			String path = pathOf(uri);
			if (!StringUtils.hasText(path)) {
				return null;
			}

			if (path.startsWith("/teaching/classes/member")) {

				String memberName = nameFromArgs(args);
				if (StringUtils.hasText(memberName)) {
					return memberName;
				}
				String byId = resolveUserName(args);
				if (StringUtils.hasText(byId)) {
					return byId;
				}
				return resolveDeptName(args, true);
			}
			if (path.startsWith("/system/dept") || path.startsWith("/teaching/classes")) {
				return resolveDeptName(args, path.startsWith("/teaching/classes"));
			}
			if (path.startsWith("/system/user")) {
				return resolveUserName(args);
			}
			if (path.startsWith("/system/role")) {
				return resolveRoleName(args);
			}
			if (path.startsWith("/project")) {

				if (path.contains("/select")) {
					return null;
				}
				return resolveProjectName(args);
			}
			if (path.startsWith("/repo")) {
				return resolveRepoName(args);
			}
			if ("/user".equals(path)) {
				return resolveCurrentUserName();
			}
			return nameFromArgs(args);
		}
		catch (Exception e) {
			log.debug("解析审计目标名称失败 uri={}", uri, e);
			return null;
		}
	}

	private String resolveDeptName(Object[] args, boolean preferDeptId) {
		String id = preferDeptId ? firstArg(args, "deptId", "id") : firstArg(args, "id", "deptId");
		String name = joinNames(splitIds(id), deptId -> {
			Dept row = deptMapper.selectById(deptId);
			return row == null ? null : row.getName();
		});
		return StringUtils.hasText(name) ? name : nameFromArgs(args);
	}

	private String resolveUserName(Object[] args) {
		String name = joinNames(splitIds(firstArg(args, "id")), userId -> {
			User row = userMapper.selectById(userId);
			return row == null ? null : row.getName();
		});
		return StringUtils.hasText(name) ? name : nameFromArgs(args);
	}

	private String resolveRoleName(Object[] args) {
		String name = joinNames(splitIds(firstArg(args, "id")), roleId -> {
			Role row = roleMapper.selectById(roleId);
			return row == null ? null : row.getName();
		});
		return StringUtils.hasText(name) ? name : nameFromArgs(args);
	}

	private String resolveProjectName(Object[] args) {
		String name = nameFromArgs(args);
		if (StringUtils.hasText(name)) {
			return name;
		}
		return joinNames(splitIds(firstArg(args, "projectId", "id")), projectId -> {
			Project row = projectMapper.selectById(projectId);
			return row == null ? null : row.getName();
		});
	}

	private String resolveRepoName(Object[] args) {
		String name = joinNames(splitIds(firstArg(args, "repoId", "id")), repoId -> {
			Repo row = repoMapper.selectById(repoId);
			return row == null ? null : row.getName();
		});
		return StringUtils.hasText(name) ? name : nameFromArgs(args);
	}

	private String resolveCurrentUserName() {
		try {
			return joinNames(splitIds(SecurityContextUtils.getUserId()), userId -> {
				User row = userMapper.selectById(userId);
				return row == null ? null : row.getName();
			});
		}
		catch (Exception e) {
			return null;
		}
	}

	/** 批量 id → 名称；最多拼接 3 个，更多时给「等 N 个」 */
	private String joinNames(List<String> ids, Function<String, String> nameGetter) {
		if (ids == null || ids.isEmpty()) {
			return null;
		}
		List<String> names = new ArrayList<>();
		for (String id : ids) {
			if (names.size() >= 3) {
				break;
			}
			try {
				String name = nameGetter.apply(id);
				if (StringUtils.hasText(name) && !names.contains(name)) {
					names.add(name);
				}
			}
			catch (Exception e) {
				log.debug("查询审计目标名称失败 id={}", id, e);
			}
		}
		if (names.isEmpty()) {
			return null;
		}
		if (names.size() == 1) {
			return names.get(0);
		}
		String head = String.join("、", names);
		return names.size() > 3 ? head + " 等" + names.size() + "个" : head;
	}

	/** 反射取第一个非空字符串参数 */
	private static String firstArg(Object[] args, String... getters) {
		if (args == null || getters == null) {
			return null;
		}
		for (String getter : getters) {
			for (Object arg : args) {
				if (arg == null || arg instanceof CharSequence || arg instanceof Number || arg instanceof Collection
						|| arg instanceof Map || arg instanceof MultipartFile) {
					continue;
				}
				try {

					String methodName = getter.startsWith("get") ? getter
							: "get" + Character.toUpperCase(getter.charAt(0)) + getter.substring(1);
					Method method = arg.getClass().getMethod(methodName);
					Object value = method.invoke(arg);
					if (value == null) {
						continue;
					}
					String text = String.valueOf(value).trim();
					if (StringUtils.hasText(text)) {
						return text;
					}
				}
				catch (Exception ignored) {

				}
			}
		}
		return null;
	}

	/** 创建/修改类请求：直接取 DTO 的 name；模糊查询用的「%xxx%」不当名称 */
	private static String nameFromArgs(Object[] args) {
		String name = firstArg(args, "getName");
		if (!StringUtils.hasText(name) || (name.startsWith("%") && name.endsWith("%"))) {
			return null;
		}
		return name;
	}

	/** 可读名称：纯数字（雪花 id / 序号）不算名称，按解析失败处理；返回 去空格后的名称或 null */
	private static String readableName(String name) {
		if (!StringUtils.hasText(name)) {
			return null;
		}
		String text = name.trim();
		return isNumeric(text) ? null : text;
	}

	/** 是否全为半角数字 */
	private static boolean isNumeric(String text) {
		for (int i = 0; i < text.length(); i++) {
			char c = text.charAt(i);
			if (c < '0' || c > '9') {
				return false;
			}
		}
		return true;
	}

	private static List<String> splitIds(String raw) {
		if (!StringUtils.hasText(raw)) {
			return Collections.emptyList();
		}
		return Arrays.stream(raw.split(",")).map(String::trim).filter(StringUtils::hasText).distinct()
				.collect(java.util.stream.Collectors.toList());
	}

	private static String pathOf(String uri) {
		String path = uri == null ? "" : uri.trim();
		int queryIndex = path.indexOf('?');
		if (queryIndex >= 0) {
			path = path.substring(0, queryIndex);
		}
		if (path.startsWith("/api/")) {
			path = path.substring(4);
		}
		return path;
	}

}
