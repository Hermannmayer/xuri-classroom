// 课程目录与作息节次 REST 控制器。
package cn.surveyking.server.api;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.domain.dto.CourseQuery;
import cn.surveyking.server.domain.dto.CourseRequest;
import cn.surveyking.server.domain.dto.CourseView;
import cn.surveyking.server.domain.dto.SchedulePeriodRequest;
import cn.surveyking.server.domain.dto.SchedulePeriodView;
import cn.surveyking.server.service.CourseService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("${api.prefix}/course")
@RequiredArgsConstructor
@cn.surveyking.server.core.annotation.RequireFeature("schedule")
public class CourseApi {

	private final CourseService courseService;

	@GetMapping("/list")
	@PreAuthorize("hasAuthority('course:list') or hasRole('admin')")
	public PaginationResponse<CourseView> list(CourseQuery query) {
		return courseService.list(query);
	}

	@GetMapping("/{id}")
	@PreAuthorize("hasAuthority('course:list') or hasRole('admin')")
	public CourseView getById(@PathVariable("id") String id) {
		return courseService.getById(id);
	}

	@PostMapping("/create")
	@PreAuthorize("hasAuthority('course:manage') or hasRole('admin')")
	public CourseView create(@Valid @RequestBody CourseRequest request) {
		return courseService.create(request);
	}

	@PostMapping("/update")
	@PreAuthorize("hasAuthority('course:manage') or hasRole('admin')")
	public CourseView update(@Valid @RequestBody CourseRequest request) {
		return courseService.update(request);
	}

	@PostMapping("/delete")
	@PreAuthorize("hasAuthority('course:manage') or hasRole('admin')")
	public void delete(@RequestBody CourseRequest request) {
		courseService.delete(request != null ? request.getId() : null);
	}

	@GetMapping("/periods")
	@PreAuthorize("isAuthenticated()")
	public List<SchedulePeriodView> listPeriods() {
		return courseService.listPeriods();
	}

	@PostMapping("/periods/save")
	@PreAuthorize("hasAuthority('schedule:manage') or hasRole('admin')")
	public void savePeriods(@Valid @RequestBody List<SchedulePeriodRequest> requests) {
		courseService.savePeriods(requests);
	}

}
