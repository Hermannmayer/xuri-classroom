package cn.surveyking.server.api;

import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.service.DeptService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 组织与用户组管理接口。
 */
@RestController
@RequestMapping("${api.prefix}/system")
@RequiredArgsConstructor
public class DeptApi {

	private final DeptService deptService;

	@GetMapping("/dept/list")
	@PreAuthorize("hasAnyAuthority('system:dept:list','org:list') or hasRole('admin')")
	public List<DeptView> listDept(@RequestParam(required = false) String deptType) {
		if (!StringUtils.hasText(deptType)) {
			return deptService.listDept(null);
		}
		SelectDeptRequest request = new SelectDeptRequest();
		request.setDeptType(deptType);
		return deptService.listDept(request);
	}

	@PostMapping("/dept/create")
	@PreAuthorize("hasAuthority('system:dept:create')")
	public void addOrg(@RequestBody DeptRequest request) {
		deptService.addDept(request);
	}

	@PostMapping("/dept/update")
	@PreAuthorize("hasAuthority('system:dept:update')")
	public void updateOrg(@RequestBody DeptRequest request) {
		deptService.updateDept(request);
	}

	/** 删除用户组前的预检：子组、成员数量 / 姓名、是否最后一个组 */
	@GetMapping("/dept/delete-check")
	@PreAuthorize("hasAuthority('system:dept:delete') or hasRole('admin')")
	public DeptDeleteCheckView deleteCheck(@RequestParam String id) {
		return deptService.deleteCheck(id);
	}

	@PostMapping("/dept/delete")
	@PreAuthorize("hasAuthority('system:dept:delete')")
	public void deleteOrg(@RequestBody DeptDeleteRequest request) {
		if (request == null || !StringUtils.hasText(request.getId())) {
			return;
		}
		deptService.deleteDept(request);
	}

	@PostMapping("/dept/sort")
	@PreAuthorize("hasAuthority('system:dept:create')")
	public void sortOrg(@RequestBody DeptSortRequest request) {
		deptService.sortDept(request);
	}
}
