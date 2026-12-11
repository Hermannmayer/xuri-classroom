// 用户生效权限诊断响应视图：展示直接角色、部门继承角色、有效权限并集与权限来源映射。
package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Data
public class EffectivePermissionView {

	private String userId;

	private String username;

	private String name;

	private String effectiveDataScope;

	private List<RoleItem> directRoles = new ArrayList<>();

	private List<InheritedRoleItem> inheritedRoles = new ArrayList<>();

	private List<String> effectiveAuthorities = new ArrayList<>();

	private Map<String, List<String>> authoritySources = new LinkedHashMap<>();

	@Data
	public static class RoleItem {

		private String id;

		private String code;

		private String name;

		private String roleCategory;

		private String dataScope;

		private List<String> authorities = new ArrayList<>();

	}

	@Data
	public static class InheritedRoleItem {

		private String id;

		private String code;

		private String name;

		private String roleCategory;

		private String dataScope;

		private String deptId;

		private String deptName;

		private List<String> authorities = new ArrayList<>();

	}

}
