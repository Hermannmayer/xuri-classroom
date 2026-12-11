package cn.surveyking.server.api;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.service.PositionService;
import cn.surveyking.server.service.UserService;
import jakarta.validation.Valid;
import jakarta.validation.ValidationException;
import lombok.RequiredArgsConstructor;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

/**
 * 系统用户与岗位管理接口。
 */
@RestController
@RequestMapping("${api.prefix}/system")
@RequiredArgsConstructor
public class UserAdminApi {

	private final UserService userService;

	private final PositionService positionService;

	private final MessageSource messageSource;

	@RequestMapping("/user/list")
	@PreAuthorize("hasAuthority('system:user:list')")
	public PaginationResponse<UserView> listUsers(UserQuery query) {
		return userService.getUsers(query);
	}

	/** 只读用户候选：题库/考试授权选人、班级分配老师用 */
	@GetMapping("/user/options")
	@PreAuthorize("hasAnyAuthority('system:user:list','user:select') or hasRole('admin')")
	public List<UserOptionView> userOptions(@RequestParam(required = false) String keyword,
			@RequestParam(required = false) String userType) {
		return userService.listUserOptions(keyword, userType);
	}

	@PostMapping("/user/create")
	@PreAuthorize("hasAnyAuthority('system:user:create','system:user:create:student','system:user:create:teacher') or hasRole('admin')")
	public void createUser(@RequestBody @Valid UserRequest request) {
		userService.createSystemUser(request);
	}

	@PostMapping("/user/update")
	@PreAuthorize("hasAuthority('system:user:update')")
	public void updateUser(@RequestBody @Valid UserRequest request) {
		userService.updateUser(request);
	}

	@PostMapping("/user/updatePosition")
	@PreAuthorize("hasRole('admin')")
	public void updateUserPosition(@RequestBody @Valid UserRequest request) {
		userService.updateUserPosition(request);
	}

	@PostMapping("/user/delete")
	@PreAuthorize("hasAuthority('system:user:delete')")
	public void deleteUser(@RequestBody UserRequest request) {
		if (request.getId() == null) {
			return;
		}
		List<String> userIds = Arrays.stream(request.getId().split(",")).map(String::trim).filter(id -> !id.isEmpty())
				.distinct().collect(Collectors.toList());
		if (userIds.isEmpty()) {
			return;
		}
		String currentUserId = SecurityContextUtils.getUserId();
		if (userIds.contains(currentUserId)) {
			throw new ValidationException(
					messageSource.getMessage("system.user.delete.self", null, LocaleContextHolder.getLocale()));
		}
		Long total = userService.getUsers(new UserQuery()).getTotal();
		long totalUsers = total == null ? 0 : total;
		if (totalUsers - userIds.size() < 1) {
			throw new ValidationException(
					messageSource.getMessage("system.user.delete.retainOne", null, LocaleContextHolder.getLocale()));
		}
		userIds.forEach(userService::deleteUser);
	}

	/** 检查登录名是否存在 */
	@GetMapping("/checkUsernameExist")
	@PreAuthorize("hasAuthority('system:user:list') or hasRole('admin')")
	public boolean checkUsernameExist(String username) {
		return userService.checkUsernameExist(username);
	}

	@GetMapping("/position/list")
	@PreAuthorize("hasRole('admin')")
	public PaginationResponse<PositionView> listPosition(PositionQuery query) {
		return positionService.listPosition(query);
	}

	@PostMapping("/position/create")
	@PreAuthorize("hasRole('admin')")
	public void addPosition(@RequestBody PositionRequest request) {
		positionService.addPosition(request);
	}

	@PostMapping("/position/update")
	@PreAuthorize("hasRole('admin')")
	public void updatePosition(@RequestBody PositionRequest request) {
		positionService.updatePosition(request);
	}

	@PostMapping("/position/delete")
	@PreAuthorize("hasRole('admin')")
	public void deletePosition(@RequestBody PositionRequest request) {
		positionService.deletePosition(request.getId());
	}
}
