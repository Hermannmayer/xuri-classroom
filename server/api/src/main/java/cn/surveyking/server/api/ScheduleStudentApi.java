// 学员「我的课表」REST 控制器。
package cn.surveyking.server.api;

import cn.surveyking.server.domain.dto.StudentScheduleItemDetailView;
import cn.surveyking.server.domain.dto.StudentScheduleItemView;
import cn.surveyking.server.service.ScheduleStudentService;
import cn.surveyking.server.core.annotation.RequireFeature;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("${api.prefix}/schedule/student")
@RequireFeature("schedule")
@RequiredArgsConstructor
public class ScheduleStudentApi {

	private final ScheduleStudentService scheduleStudentService;

	@GetMapping("/week")
	@PreAuthorize("hasAuthority('schedule:student:view') or hasRole('admin')")
	public List<StudentScheduleItemView> listWeek(
			@RequestParam(value = "startDate", required = false) String startDate,
			@RequestParam(value = "endDate", required = false) String endDate) {
		return scheduleStudentService.listWeek(startDate, endDate);
	}

	@GetMapping("/item/{id}")
	@PreAuthorize("hasAuthority('schedule:student:view') or hasRole('admin')")
	public StudentScheduleItemDetailView getItemDetail(@PathVariable("id") String id) {
		return scheduleStudentService.getItemDetail(id);
	}

}
