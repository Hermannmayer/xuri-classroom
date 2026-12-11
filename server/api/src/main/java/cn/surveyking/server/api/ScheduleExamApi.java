// 课表定时发卷 REST 控制器。
package cn.surveyking.server.api;

import cn.surveyking.server.domain.dto.ScheduleExamActionRequest;
import cn.surveyking.server.domain.dto.ScheduleExamBindingView;
import cn.surveyking.server.domain.dto.ScheduleExamDispatchRequest;
import cn.surveyking.server.domain.dto.ScheduleSelectableExamView;
import cn.surveyking.server.service.ScheduleExamService;
import jakarta.validation.Valid;
import cn.surveyking.server.core.annotation.RequireFeature;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("${api.prefix}/schedule/exam")
@RequireFeature("schedule")
@RequiredArgsConstructor
public class ScheduleExamApi {

	private final ScheduleExamService scheduleExamService;

	@GetMapping("/selectable")
	@PreAuthorize("hasAuthority('schedule:exam:dispatch') or hasRole('admin')")
	public List<ScheduleSelectableExamView> listSelectable(
			@RequestParam(value = "courseId", required = false) String courseId,
			@RequestParam(value = "keyword", required = false) String keyword) {
		return scheduleExamService.listSelectable(courseId, keyword);
	}

	@GetMapping("/list")
	@PreAuthorize("hasAuthority('schedule:list') or hasRole('admin')")
	public List<ScheduleExamBindingView> listByItem(@RequestParam("scheduleItemId") String scheduleItemId) {
		return scheduleExamService.listByItem(scheduleItemId);
	}

	@PostMapping("/dispatch")
	@PreAuthorize("hasAuthority('schedule:exam:dispatch') or hasRole('admin')")
	public ScheduleExamBindingView dispatch(@Valid @RequestBody ScheduleExamDispatchRequest request) {
		return scheduleExamService.dispatch(request);
	}

	@PostMapping("/cancel")
	@PreAuthorize("hasAuthority('schedule:exam:dispatch') or hasRole('admin')")
	public void cancel(@Valid @RequestBody ScheduleExamActionRequest request) {
		scheduleExamService.cancel(request.getId());
	}

	@PostMapping("/retry")
	@PreAuthorize("hasAuthority('schedule:exam:dispatch') or hasRole('admin')")
	public void retry(@Valid @RequestBody ScheduleExamActionRequest request) {
		scheduleExamService.retry(request.getId());
	}

}
