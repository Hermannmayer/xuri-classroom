// 班级课表与排课 REST 控制器。
package cn.surveyking.server.api;

import cn.surveyking.server.core.uitls.HTTPUtils;
import cn.surveyking.server.domain.dto.ClassSchedulePublishRequest;
import cn.surveyking.server.domain.dto.ClassScheduleSaveRequest;
import cn.surveyking.server.domain.dto.ClassScheduleView;
import cn.surveyking.server.domain.dto.ScheduleBatchResultView;
import cn.surveyking.server.domain.dto.ScheduleConflictCheckRequest;
import cn.surveyking.server.domain.dto.ScheduleConflictView;
import cn.surveyking.server.domain.dto.ScheduleImportResultView;
import cn.surveyking.server.domain.dto.ScheduleItemBatchRequest;
import cn.surveyking.server.domain.dto.ScheduleItemQuery;
import cn.surveyking.server.domain.dto.ScheduleItemSaveRequest;
import cn.surveyking.server.domain.dto.ScheduleItemSaveResultView;
import cn.surveyking.server.domain.dto.ScheduleItemStatusRequest;
import cn.surveyking.server.domain.dto.ScheduleItemView;
import cn.surveyking.server.service.ScheduleService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("${api.prefix}/schedule")
@RequiredArgsConstructor
@cn.surveyking.server.core.annotation.RequireFeature("schedule")
public class ScheduleApi {

	private final ScheduleService scheduleService;

	@GetMapping("/class-schedules")
	@PreAuthorize("hasAuthority('schedule:list') or hasRole('admin')")
	public List<ClassScheduleView> listClassSchedules(@RequestParam(value = "classId", required = false) String classId) {
		return scheduleService.listClassSchedules(classId);
	}

	@PostMapping("/class-schedule/save")
	@PreAuthorize("hasAuthority('schedule:manage') or hasRole('admin')")
	public ClassScheduleView saveClassSchedule(@Valid @RequestBody ClassScheduleSaveRequest request) {
		return scheduleService.saveClassSchedule(request);
	}

	@PostMapping("/class-schedule/publish")
	@PreAuthorize("hasAuthority('schedule:manage') or hasRole('admin')")
	public ClassScheduleView publishClassSchedule(@Valid @RequestBody ClassSchedulePublishRequest request) {
		return scheduleService.publishClassSchedule(request);
	}

	@GetMapping("/items")
	@PreAuthorize("hasAuthority('schedule:list') or hasRole('admin')")
	public List<ScheduleItemView> listItems(ScheduleItemQuery query) {
		return scheduleService.listItems(query);
	}

	@PostMapping("/item/save")
	@PreAuthorize("hasAnyAuthority('schedule:manage','schedule:list') or hasRole('admin')")
	public ScheduleItemSaveResultView saveItem(@Valid @RequestBody ScheduleItemSaveRequest request) {
		return scheduleService.saveItem(request);
	}

	@PostMapping("/item/batch")
	@PreAuthorize("hasAuthority('schedule:manage') or hasRole('admin')")
	public ScheduleBatchResultView batchCreateItems(@Valid @RequestBody ScheduleItemBatchRequest request) {
		return scheduleService.batchCreateItems(request);
	}

	@PostMapping("/item/status")
	@PreAuthorize("hasAuthority('schedule:manage') or hasRole('admin')")
	public ScheduleItemSaveResultView updateItemStatus(@Valid @RequestBody ScheduleItemStatusRequest request) {
		return scheduleService.updateItemStatus(request);
	}

	@PostMapping("/item/delete")
	@PreAuthorize("hasAuthority('schedule:manage') or hasRole('admin')")
	public void deleteItem(@RequestBody Map<String, String> body) {
		scheduleService.deleteItem(body != null ? body.get("id") : null);
	}

	@PostMapping("/item/check-conflict")
	@PreAuthorize("hasAuthority('schedule:manage') or hasRole('admin')")
	public List<ScheduleConflictView> checkConflicts(@Valid @RequestBody ScheduleConflictCheckRequest request) {
		return scheduleService.checkConflicts(request);
	}

	@GetMapping("/item/template")
	@PreAuthorize("hasAuthority('schedule:manage') or hasRole('admin')")
	public ResponseEntity<Resource> downloadImportTemplate() {
		byte[] bytes = scheduleService.buildImportTemplate();
		return ResponseEntity.ok()
			.header(HttpHeaders.CONTENT_DISPOSITION, HTTPUtils.getContentDispositionValue("课表导入模板.xlsx"))
			.contentType(
					MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
			.body(new ByteArrayResource(bytes));
	}

	@PostMapping(value = "/item/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@PreAuthorize("hasAuthority('schedule:manage') or hasRole('admin')")
	public ScheduleImportResultView importItems(@RequestParam("scheduleId") String scheduleId,
			@RequestParam("file") MultipartFile file,
			@RequestParam(value = "conflictPolicy", defaultValue = "SKIP") String conflictPolicy,
			@RequestParam(value = "autoCreateCourse", defaultValue = "false") boolean autoCreateCourse) {
		return scheduleService.importItems(scheduleId, file, conflictPolicy, autoCreateCourse);
	}

}
