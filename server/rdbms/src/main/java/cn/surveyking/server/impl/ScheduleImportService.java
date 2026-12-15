// 课表 Excel 模板生成与批量排课导入解析服务。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.ExcelImportSecurity;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.ScheduleImportResultView;
import cn.surveyking.server.domain.dto.ScheduleImportRowError;
import cn.surveyking.server.domain.dto.ScheduleItemConfig;
import cn.surveyking.server.domain.dto.ScheduleItemSaveRequest;
import cn.surveyking.server.domain.dto.ScheduleItemSaveResultView;
import cn.surveyking.server.domain.model.Account;
import cn.surveyking.server.domain.model.ClassSchedule;
import cn.surveyking.server.domain.model.Course;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.SchedulePeriod;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.mapper.AccountMapper;
import cn.surveyking.server.mapper.ClassScheduleMapper;
import cn.surveyking.server.mapper.CourseMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.SchedulePeriodMapper;
import cn.surveyking.server.mapper.UserMapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.dhatim.fastexcel.Workbook;
import org.dhatim.fastexcel.Worksheet;
import org.dhatim.fastexcel.reader.Cell;
import org.dhatim.fastexcel.reader.CellType;
import org.dhatim.fastexcel.reader.ReadableWorkbook;
import org.dhatim.fastexcel.reader.Row;
import org.dhatim.fastexcel.reader.Sheet;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Component
@RequiredArgsConstructor
@Slf4j
public class ScheduleImportService {

	private static final Pattern TIME_RANGE_PATTERN = Pattern
		.compile("^([01]?\\d|2[0-3]):([0-5]\\d)\\s*[-~至]\\s*([01]?\\d|2[0-3]):([0-5]\\d)$");

	private static final Pattern PERIOD_NO_PATTERN = Pattern.compile("^第?\\s*(\\d+)\\s*节?$");

	private static final DateTimeFormatter[] DATE_FORMATTERS = { DateTimeFormatter.ofPattern("yyyy-MM-dd"),
			DateTimeFormatter.ofPattern("yyyy/M/d"), DateTimeFormatter.ofPattern("yyyy-M-d") };

	private final ClassScheduleMapper classScheduleMapper;

	private final SchedulePeriodMapper periodMapper;

	private final RepoMapper repoMapper;

	private final CourseMapper courseMapper;

	private final UserMapper userMapper;

	private final AccountMapper accountMapper;

	private final SchedulePermissionEvaluator permissionEvaluator;

	/** 生成课表 Excel 导入模板字节流 */
	public byte[] buildImportTemplate() {
		List<SchedulePeriod> periods = periodMapper
			.selectList(Wrappers.<SchedulePeriod>lambdaQuery().orderByAsc(SchedulePeriod::getSortCode,
					SchedulePeriod::getPeriodNo));
		List<Course> courses = courseMapper
			.selectList(Wrappers.<Course>lambdaQuery().eq(Course::getStatus, 1).orderByAsc(Course::getName));
		List<User> staffUsers = userMapper.selectList(Wrappers.<User>lambdaQuery()
			.eq(User::getUserType, "staff")
			.eq(User::getStatus, 1)
			.orderByAsc(User::getName));

		try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
			Workbook wb = new Workbook(out, "xuri-schedule", "1.0");
			Worksheet s1 = wb.newWorksheet("课表导入");
			String[] headers = { "上课日期*", "节次或时间段*", "课程名称*", "授课老师", "本节主题", "教室/地点", "备注/摘要", "配套题库", "题库开放周期" };
			for (int c = 0; c < headers.length; c++) {
				s1.value(0, c, headers[c]);
				s1.style(0, c).bold().fillColor("F3F4F6").set();
			}
			String sampleCourse = courses.isEmpty() ? "电工基础与安全规范" : safeExcelCell(courses.get(0).getName());
			String samplePeriod = periods.isEmpty() ? "08:30-09:15" : "第" + periods.get(0).getPeriodNo() + "节";
			String sampleTeacher = staffUsers.isEmpty() ? "" : safeExcelCell(staffUsers.get(0).getName());
			String todayStr = LocalDate.now().plusDays(1).toString();

			s1.value(1, 0, todayStr);
			s1.value(1, 1, samplePeriod);
			s1.value(1, 2, sampleCourse);
			s1.value(1, 3, sampleTeacher);
			s1.value(1, 4, "第1讲 理论精讲");
			s1.value(1, 5, "实训楼 201");
			s1.value(1, 6, "请提前预习讲义");
			s1.value(1, 7, "");
			s1.value(1, 8, "仅上课当天");

			s1.value(2, 0, LocalDate.now().plusDays(2).toString());
			s1.value(2, 1, "14:00-15:30");
			s1.value(2, 2, sampleCourse);
			s1.value(2, 3, sampleTeacher);
			s1.value(2, 4, "第2讲 实操演练");
			s1.value(2, 5, "电工实训室 B");
			s1.value(2, 6, "");
			s1.value(2, 7, "");
			s1.value(2, 8, "上课当日起");

			s1.width(0, 15);
			s1.width(1, 16);
			s1.width(2, 24);
			s1.width(3, 14);
			s1.width(4, 24);
			s1.width(5, 16);
			s1.width(6, 24);
			s1.width(7, 24);
			s1.width(8, 16);

			Worksheet s2 = wb.newWorksheet("填表说明与系统参考");
			s2.value(0, 0, "填表说明");
			s2.style(0, 0).bold().set();
			s2.value(1, 0, "1. 上课日期支持 YYYY-MM-DD（如 2026-12-15）或 Excel 日期格式。");
			s2.value(2, 0, "2. 节次或时间段支持填节次号（如 1 或 第1节），也支持直接填时间段（如 08:30-09:15）。");
			s2.value(3, 0, "3. 课程名称须与系统课程一致（或在导入弹窗勾选“不存在时自动新建课程”）。");
			s2.value(4, 0, "4. 授课老师可填老师姓名或登录账号，留空表示暂不指派。");
			s2.value(5, 0, "5. 配套题库可填题库名称（多个用逗号分隔），留空则自动继承课程默认题库；题库开放周期可选：仅上课当天、上课当日起、全周期（默认仅上课当天）。");

			s2.value(6, 0, "系统节次号");
			s2.value(6, 1, "节次名称");
			s2.value(6, 2, "时间段");
			s2.style(6, 0).bold().set();
			s2.style(6, 1).bold().set();
			s2.style(6, 2).bold().set();
			for (int i = 0; i < periods.size(); i++) {
				SchedulePeriod p = periods.get(i);
				s2.value(7 + i, 0, "第" + p.getPeriodNo() + "节");
				s2.value(7 + i, 1, StringUtils.defaultString(p.getName()));
				s2.value(7 + i, 2, p.getStartTime() + "-" + p.getEndTime());
			}

			int courseStartRow = 9 + periods.size();
			s2.value(courseStartRow, 0, "系统现有课程");
			s2.value(courseStartRow, 1, "课程编码");
			s2.style(courseStartRow, 0).bold().set();
			s2.style(courseStartRow, 1).bold().set();
			for (int i = 0; i < courses.size(); i++) {
				Course c = courses.get(i);
				s2.value(courseStartRow + 1 + i, 0, c.getName());
				s2.value(courseStartRow + 1 + i, 1, StringUtils.defaultString(c.getCode()));
			}

			int teacherStartRow = courseStartRow + 3 + courses.size();
			s2.value(teacherStartRow, 0, "系统教职工姓名");
			s2.value(teacherStartRow, 1, "登录账号");
			s2.style(teacherStartRow, 0).bold().set();
			s2.style(teacherStartRow, 1).bold().set();
			for (int i = 0; i < staffUsers.size(); i++) {
				User u = staffUsers.get(i);
				s2.value(teacherStartRow + 1 + i, 0, u.getName());
				s2.value(teacherStartRow + 1 + i, 1, "");
			}
			s2.width(0, 28);
			s2.width(1, 20);
			s2.width(2, 20);

			wb.finish();
			return out.toByteArray();
		}
		catch (Exception e) {
			log.error("生成课表导入模板失败", e);
			throw new ErrorCodeException(ErrorCode.FileParseError, "生成课表导入模板失败");
		}
	}

	/** 从上传的 xlsx 解析并批量导入课次 */
	public ScheduleImportResultView importItems(String scheduleId, MultipartFile file, String conflictPolicy,
			boolean autoCreateCourse, Function<ScheduleItemSaveRequest, ScheduleItemSaveResultView> saveAction) {
		if (StringUtils.isBlank(scheduleId)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "请选择目标班级课表");
		}
		ClassSchedule schedule = classScheduleMapper.selectById(scheduleId.trim());
		if (schedule == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "班级课表不存在");
		}
		String userId = SecurityContextUtils.getUserId();
		if (!permissionEvaluator.canManageClassSchedule(userId, schedule.getClassId())) {
			throw new AccessDeniedException("无权导入该班级课表");
		}
		if (file == null || file.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "请选择要导入的 Excel 文件");
		}
		ExcelImportSecurity.validateFile(file);

		boolean failOnAny = "FAIL".equalsIgnoreCase(StringUtils.trimToEmpty(conflictPolicy));
		boolean canAssignTeacher = permissionEvaluator.canAssignTeacher(userId, schedule.getClassId());

		Map<Integer, SchedulePeriod> periodByNo = new HashMap<>();
		Map<String, SchedulePeriod> periodByName = new HashMap<>();
		for (SchedulePeriod p : periodMapper.selectList(Wrappers.emptyWrapper())) {
			if (p.getPeriodNo() != null) {
				periodByNo.put(p.getPeriodNo(), p);
			}
			if (StringUtils.isNotBlank(p.getName())) {
				periodByName.put(p.getName().trim(), p);
			}
		}

		Map<String, Course> courseMap = new HashMap<>();
		for (Course c : courseMapper.selectList(Wrappers.emptyWrapper())) {
			if (StringUtils.isNotBlank(c.getName())) {
				courseMap.putIfAbsent(c.getName().trim(), c);
			}
			if (StringUtils.isNotBlank(c.getCode())) {
				courseMap.putIfAbsent(c.getCode().trim(), c);
			}
		}

		TeacherLookup teacherLookup = buildTeacherLookup();
		List<Repo> allRepos = repoMapper.selectList(Wrappers.<Repo>lambdaQuery().select(Repo::getId, Repo::getName));
		Map<String, Repo> repoByName = allRepos.stream()
				.filter(r -> StringUtils.isNotBlank(r.getName()))
				.collect(Collectors.toMap(r -> r.getName().trim(), r -> r, (a, b) -> a));
		Map<String, Repo> repoById = allRepos.stream()
				.collect(Collectors.toMap(Repo::getId, r -> r, (a, b) -> a));
		ScheduleImportResultView result = new ScheduleImportResultView();
		ExcelImportSecurity.RowGuard rowGuard = ExcelImportSecurity.newRowGuard();

		try (InputStream is = file.getInputStream(); ReadableWorkbook wb = new ReadableWorkbook(is)) {
			Sheet sheet = wb.getFirstSheet();
			try (Stream<Row> rows = sheet.openStream()) {
				rows.forEach(row -> {
					rowGuard.validate(row);
					int rowNo = row.getRowNum();
					if (rowNo <= 1 || isRowBlank(row)) {
						return;
					}
					try {
						ScheduleItemSaveRequest req = parseRow(row, schedule.getId(), periodByNo, periodByName,
								courseMap, teacherLookup, canAssignTeacher, autoCreateCourse, repoByName, repoById);
						saveAction.apply(req);
						result.setImportedCount(result.getImportedCount() + 1);
					}
					catch (Exception ex) {
						String msg = StringUtils.defaultIfBlank(ex.getMessage(), "数据格式或排课冲突错误");
						if (failOnAny) {
							throw new ErrorCodeException(ErrorCode.ValidationError, "第 " + rowNo + " 行：" + msg);
						}
						result.setSkippedCount(result.getSkippedCount() + 1);
						result.getErrors().add(new ScheduleImportRowError(rowNo, msg));
					}
				});
			}
		}
		catch (ErrorCodeException | AccessDeniedException e) {
			throw e;
		}
		catch (Exception e) {
			log.error("课表 Excel 导入失败 scheduleId={}", scheduleId, e);
			throw new ErrorCodeException(ErrorCode.FileParseError, "Excel 解析失败，请确认使用系统模板且文件未损坏");
		}
		return result;
	}

	private ScheduleItemSaveRequest parseRow(Row row, String scheduleId, Map<Integer, SchedulePeriod> periodByNo,
			Map<String, SchedulePeriod> periodByName, Map<String, Course> courseMap, TeacherLookup teacherLookup,
			boolean canAssignTeacher, boolean autoCreateCourse, Map<String, Repo> repoByName,
			Map<String, Repo> repoById) {
		LocalDate lessonDate = parseDateCell(row, 0);
		if (lessonDate == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "上课日期格式无效（应为 YYYY-MM-DD）");
		}
		String slotRaw = getCellText(row, 1);
		if (StringUtils.isBlank(slotRaw)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "节次或时间段不能为空");
		}
		ParsedSlot slot = parseSlot(slotRaw, periodByNo, periodByName);

		String courseName = getCellText(row, 2);
		if (StringUtils.isBlank(courseName)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课程名称不能为空");
		}
		Course course = courseMap.get(courseName);
		if (course == null) {
			if (!autoCreateCourse) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "课程「" + courseName + "」不存在");
			}
			if (autoCreateCourse && !SecurityContextUtils.isAdmin()
					&& !SecurityContextUtils.hasAuthority("course:manage")) {
				throw new org.springframework.security.access.AccessDeniedException("当前账号无权自动创建课程");
			}
			course = new Course();
			course.setName(courseName);
			course.setStatus(1);
			course.setShared(Boolean.TRUE);
			courseMap.put(courseName, course);
		}

		String teacherRaw = getCellText(row, 3);
		String teacherId = null;
		if (StringUtils.isNotBlank(teacherRaw)) {
			if (!canAssignTeacher) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "当前账号无权指派授课老师");
			}
			teacherId = teacherLookup.resolve(teacherRaw);
		}

		String lessonTitle = getCellText(row, 4);
		String location = getCellText(row, 5);
		String summary = getCellText(row, 6);
		String repoRaw = getCellText(row, 7);
		String accessModeRaw = getCellText(row, 8);

		ScheduleItemSaveRequest req = new ScheduleItemSaveRequest();
		req.setScheduleId(scheduleId);
		req.setCourseId(course.getId());
		req.setTeacherId(teacherId);
		req.setLessonTitle(lessonTitle);
		req.setLessonDate(lessonDate.toString());
		req.setPeriodNo(slot.periodNo);
		req.setStartAt(Date.from(LocalDateTime.of(lessonDate, slot.startTime).atZone(ZoneId.systemDefault()).toInstant()));
		req.setEndAt(Date.from(LocalDateTime.of(lessonDate, slot.endTime).atZone(ZoneId.systemDefault()).toInstant()));
		req.setLocation(location);
		ScheduleItemConfig cfg = new ScheduleItemConfig();
		cfg.setSummary(StringUtils.trimToNull(summary));
		List<String> parsedRepoIds = new ArrayList<>();
		if (StringUtils.isNotBlank(repoRaw)) {
			for (String token : repoRaw.split("[,，、;；]")) {
				String key = StringUtils.trimToNull(token);
				if (key == null) {
					continue;
				}
				Repo matched = repoByName.get(key);
				if (matched == null) {
					matched = repoById.get(key);
				}
				if (matched == null) {
					throw new ErrorCodeException(ErrorCode.ValidationError, "配套题库「" + key + "」不存在");
				}
				if (!parsedRepoIds.contains(matched.getId())) {
					parsedRepoIds.add(matched.getId());
				}
			}
		}
		else if (StringUtils.isNotBlank(course.getDefaultRepoId())) {
			parsedRepoIds.add(course.getDefaultRepoId());
		}
		cfg.setRepoIds(parsedRepoIds);
		cfg.setRepoAccessMode(parseRepoAccessMode(accessModeRaw));
		req.setConfig(cfg);
		return req;
	}

	private String parseRepoAccessMode(String raw) {
		if (StringUtils.isBlank(raw)) {
			return "LESSON_DAY";
		}
		String v = raw.trim().toUpperCase();
		if ("FROM_LESSON_DAY".equals(v) || v.contains("当日起") || v.contains("之后")) {
			return "FROM_LESSON_DAY";
		}
		if ("SCHEDULE".equals(v) || v.contains("全周期")) {
			return "SCHEDULE";
		}
		return "LESSON_DAY";
	}

	private ParsedSlot parseSlot(String raw, Map<Integer, SchedulePeriod> periodByNo,
			Map<String, SchedulePeriod> periodByName) {
		String trimmed = raw.trim();
		SchedulePeriod byName = periodByName.get(trimmed);
		if (byName != null) {
			return new ParsedSlot(byName.getPeriodNo(), LocalTime.parse(byName.getStartTime()),
					LocalTime.parse(byName.getEndTime()));
		}
		Matcher pm = PERIOD_NO_PATTERN.matcher(trimmed);
		if (pm.matches()) {
			int no = Integer.parseInt(pm.group(1));
			SchedulePeriod p = periodByNo.get(no);
			if (p == null) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "未找到作息节次「" + trimmed + "」");
			}
			return new ParsedSlot(p.getPeriodNo(), LocalTime.parse(p.getStartTime()), LocalTime.parse(p.getEndTime()));
		}
		Matcher tm = TIME_RANGE_PATTERN.matcher(trimmed);
		if (tm.matches()) {
			LocalTime start = LocalTime.of(Integer.parseInt(tm.group(1)), Integer.parseInt(tm.group(2)));
			LocalTime end = LocalTime.of(Integer.parseInt(tm.group(3)), Integer.parseInt(tm.group(4)));
			if (!start.isBefore(end)) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "时间段开始时间必须早于结束时间：" + trimmed);
			}
			return new ParsedSlot(null, start, end);
		}
		throw new ErrorCodeException(ErrorCode.ValidationError, "无法识别的节次或时间段「" + trimmed + "」");
	}

	private LocalDate parseDateCell(Row row, int idx) {
		try {
			if (row.getCellCount() > idx) {
				Cell cell = row.getCell(idx);
				if (cell != null && cell.getType() == CellType.NUMBER) {
					LocalDateTime dt = cell.asDate();
					if (dt != null) {
						return dt.toLocalDate();
					}
				}
			}
		}
		catch (Exception ignored) {
		}
		String text = getCellText(row, idx);
		if (StringUtils.isBlank(text)) {
			return null;
		}
		for (DateTimeFormatter fmt : DATE_FORMATTERS) {
			try {
				return LocalDate.parse(text, fmt);
			}
			catch (Exception ignored) {
			}
		}
		return null;
	}

	private static String safeExcelCell(String value) {
		if (value == null || value.isEmpty()) {
			return "";
		}
		char first = value.charAt(0);
		if (first == '=' || first == '+' || first == '-' || first == '@' || first == '\t' || first == '\r') {
			return "'" + value;
		}
		return value;
	}

	private String getCellText(Row row, int idx) {
		if (row.getCellCount() <= idx) {
			return null;
		}
		String val;
		try {
			val = row.getCellText(idx);
		}
		catch (Exception ex) {
			val = row.getCellRawValue(idx).orElse(null);
		}
		return StringUtils.trimToNull(val);
	}

	private boolean isRowBlank(Row row) {
		for (int i = 0; i < 7; i++) {
			if (getCellText(row, i) != null) {
				return false;
			}
		}
		return true;
	}

	private Map<String, String> loadStaffAccountMap() {
		return accountMapper
			.selectList(Wrappers.<Account>lambdaQuery()
				.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name())
				.eq(Account::getUserType, AppConsts.USER_TYPE.SysUser.name()))
			.stream()
			.collect(Collectors.toMap(Account::getUserId, Account::getAuthAccount, (a, b) -> a));
	}

	private TeacherLookup buildTeacherLookup() {
		List<User> staffUsers = userMapper.selectList(Wrappers.<User>lambdaQuery()
			.eq(User::getUserType, "staff")
			.eq(User::getStatus, 1));
		Map<String, List<String>> byName = new HashMap<>();
		for (User u : staffUsers) {
			if (StringUtils.isNotBlank(u.getName())) {
				byName.computeIfAbsent(u.getName().trim(), k -> new ArrayList<>()).add(u.getId());
			}
		}
		Map<String, String> byAccount = new HashMap<>();
		for (Account acc : accountMapper
			.selectList(Wrappers.<Account>lambdaQuery()
				.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name())
				.eq(Account::getUserType, AppConsts.USER_TYPE.SysUser.name()))) {
			if (StringUtils.isNotBlank(acc.getAuthAccount())) {
				byAccount.putIfAbsent(acc.getAuthAccount().trim(), acc.getUserId());
			}
		}
		return new TeacherLookup(byName, byAccount);
	}

	private static final class ParsedSlot {

		final Integer periodNo;

		final LocalTime startTime;

		final LocalTime endTime;

		ParsedSlot(Integer periodNo, LocalTime startTime, LocalTime endTime) {
			this.periodNo = periodNo;
			this.startTime = startTime;
			this.endTime = endTime;
		}

	}

	private static final class TeacherLookup {

		private final Map<String, List<String>> byName;

		private final Map<String, String> byAccount;

		TeacherLookup(Map<String, List<String>> byName, Map<String, String> byAccount) {
			this.byName = byName;
			this.byAccount = byAccount;
		}

		String resolve(String key) {
			String trimmed = key.trim();
			String fromAccount = byAccount.get(trimmed);
			if (fromAccount != null) {
				return fromAccount;
			}
			List<String> ids = byName.get(trimmed);
			if (ids == null || ids.isEmpty()) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "未找到授课老师「" + trimmed + "」");
			}
			if (ids.size() > 1) {
				throw new ErrorCodeException(ErrorCode.ValidationError,
						"存在重名老师「" + trimmed + "」，请改用登录账号填写");
			}
			return ids.get(0);
		}

	}

}
