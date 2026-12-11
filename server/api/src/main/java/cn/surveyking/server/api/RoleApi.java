package cn.surveyking.server.api;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.PermissionEnum;
import cn.surveyking.server.domain.dto.RoleOptionView;
import cn.surveyking.server.domain.dto.RoleQuery;
import cn.surveyking.server.domain.dto.RoleRequest;
import cn.surveyking.server.domain.dto.RoleView;
import cn.surveyking.server.service.SystemService;
import jakarta.validation.ValidationException;
import lombok.RequiredArgsConstructor;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 角色与权限目录接口。
 */
@RestController
@RequestMapping("${api.prefix}/system")
@RequiredArgsConstructor
public class RoleApi {

	private final SystemService systemService;

	private final MessageSource messageSource;

	@RequestMapping("/role/list")
	@PreAuthorize("hasAuthority('system:role:list')")
	public PaginationResponse<RoleView> roles(RoleQuery query) {
		return systemService.getRoles(query);
	}

	/** 角色候选（只读）：用户组/班级绑定角色时只需要「可选角色」 */
	@GetMapping("/role/options")
	@PreAuthorize("hasAnyAuthority('system:role:list','system:dept:list','system:dept:update','org:list','class:list') or hasRole('admin')")
	public List<RoleOptionView> roleOptions() {
		return systemService.getRoleOptions();
	}

	@PostMapping("/role/create")
	@PreAuthorize("hasAuthority('system:role:create')")
	public void createRole(@RequestBody RoleRequest request) {
		systemService.createRole(request);
	}

	@PostMapping("/role/update")
	@PreAuthorize("hasAuthority('system:role:update')")
	public void updateRole(@RequestBody RoleRequest request) {
		systemService.updateRole(request);
	}

	@PostMapping("/role/delete")
	@PreAuthorize("hasAuthority('system:role:delete')")
	public void deleteRole(@RequestBody RoleRequest request) {
		if (request.getId() == null) {
			return;
		}
		Long totalRoleObj = systemService.getRoles(new RoleQuery()).getTotal();
		long totalRoles = totalRoleObj == null ? 0 : totalRoleObj;
		if (totalRoles <= 1) {
			throw new ValidationException(
					messageSource.getMessage("system.role.delete.retainOne", null, LocaleContextHolder.getLocale()));
		}
		systemService.deleteRole(request);
	}

	/** 获取系统权限目录（按分组） */
	@GetMapping("/permission/list")
	@PreAuthorize("hasAuthority('system:role:list') or hasRole('admin')")
	public List<PermissionEnum.PermissionGroupView> permissions() {
		return systemService.getPermissionCatalog();
	}

	@GetMapping("/permission/diff")
	@PreAuthorize("hasRole('admin')")
	public void extractCodeDiffDbPermissions() {
		systemService.extractCodeDiffDbPermissions();
	}

	@GetMapping("/user/{userId}/effective-permissions")
	@PreAuthorize("hasAuthority('system:role:list') or hasAuthority('system:user:list') or hasRole('admin')")
	public cn.surveyking.server.domain.dto.EffectivePermissionView getUserEffectivePermissions(
			@PathVariable("userId") String userId) {
		return systemService.getUserEffectivePermissions(userId);
	}
}
