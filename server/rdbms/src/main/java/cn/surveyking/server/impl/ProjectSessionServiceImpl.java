package cn.surveyking.server.impl;

import cn.surveyking.server.core.uitls.NanoIdUtils;
import cn.surveyking.server.domain.dto.ExerciseProjectTemplate;
import cn.surveyking.server.domain.dto.ProjectSessionRequest;
import cn.surveyking.server.domain.dto.ProjectSessionView;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.ProjectSession;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ProjectSessionMapper;
import cn.surveyking.server.service.BaseService;
import cn.surveyking.server.service.ProjectSessionService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import jakarta.validation.ValidationException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.text.SimpleDateFormat;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TimeZone;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/** 场次服务：场次 CRUD、默认场次兜底、答卷归属场次的对齐 */
@Service
@Transactional(rollbackFor = Exception.class)
@RequiredArgsConstructor
public class ProjectSessionServiceImpl extends BaseService<ProjectSessionMapper, ProjectSession>
		implements ProjectSessionService {

	private static final int TOKEN_LENGTH = 24;

	private static final int NAME_MAX = 128;

	private static final int CLASS_IDS_MAX = 1024;

	private static final int TOKEN_RETRY = 5;

	private static final int STATUS_OPEN = 1;

	private static final String DEFAULT_NAME_SUFFIX = " 场次";

	private static final String DATE_ONLY_PATTERN = "yyyy-MM-dd";

	private static final String DATE_TIME_PATTERN = "yyyy-MM-dd HH:mm:ss";

	private static final String ZONE_GMT8 = "GMT+8";

	private static final ZoneId ZONE = ZoneId.of(ZONE_GMT8);

	private static final DateTimeFormatter ISO_OFFSET = DateTimeFormatter.ISO_OFFSET_DATE_TIME;

	private static final DateTimeFormatter ISO_LOCAL = DateTimeFormatter.ISO_LOCAL_DATE_TIME;

	private static final DateTimeFormatter DATE_TIME = DateTimeFormatter.ofPattern(DATE_TIME_PATTERN);

	private static final DateTimeFormatter DATE_MINUTE = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

	private final AnswerMapper answerMapper;

	@org.springframework.beans.factory.annotation.Autowired
	@org.springframework.context.annotation.Lazy
	private cn.surveyking.server.service.FileCatalogService fileCatalogService;

	@Override
	public List<ProjectSessionView> list(String projectId) {
		if (!StringUtils.hasText(projectId)) {
			throw new ValidationException("缺少试卷 id");
		}
		ensureDefaultEntity(projectId);
		List<ProjectSession> rows = super.list(Wrappers.<ProjectSession>lambdaQuery()
				.eq(ProjectSession::getProjectId, projectId).orderByDesc(ProjectSession::getIsDefault)
				.orderByAsc(ProjectSession::getCreateAt));
		Map<String, Long> counts = answerCounts(projectId);
		return rows.stream().map(row -> toView(row, counts.get(row.getId()))).collect(Collectors.toList());
	}

	@Override
	public ProjectSessionView create(ProjectSessionRequest request) {
		if (request == null || !StringUtils.hasText(request.getProjectId())) {
			throw new ValidationException("缺少试卷 id");
		}
		ProjectSession session = new ProjectSession();
		session.setProjectId(request.getProjectId());
		session.setName(normalizeName(request.getName()));
		session.setToken(nextToken());
		session.setStartAt(parseTime(request.getStartAt()));
		session.setEndAt(parseTime(request.getEndAt()));
		session.setStatus(request.getStatus() == null ? STATUS_OPEN : request.getStatus());
		session.setClassIds(normalizeClassIds(request.getClassIds()));
		session.setIsDefault(null);
		assertWindow(session.getStartAt(), session.getEndAt());
		save(session);
		return toView(session, 0L);
	}

	@Override
	public ProjectSessionView update(ProjectSessionRequest request) {
		if (request == null) {
			throw new ValidationException("场次参数不能为空");
		}
		ProjectSession session = requireSession(request.getProjectId(), request.getId());
		session.setName(normalizeName(request.getName()));
		session.setStartAt(parseTime(request.getStartAt()));
		session.setEndAt(parseTime(request.getEndAt()));
		if (request.getStatus() != null) {
			session.setStatus(request.getStatus());
		}
		session.setClassIds(normalizeClassIds(request.getClassIds()));
		assertWindow(session.getStartAt(), session.getEndAt());
		update(Wrappers.<ProjectSession>lambdaUpdate()
				.eq(ProjectSession::getId, session.getId())
				.set(ProjectSession::getName, session.getName())
				.set(ProjectSession::getStartAt, session.getStartAt())
				.set(ProjectSession::getEndAt, session.getEndAt())
				.set(ProjectSession::getStatus, session.getStatus())
				.set(ProjectSession::getClassIds, session.getClassIds()));
		// 场次改名：它下面的答卷附件目录跟着改名
		if (StringUtils.hasText(session.getName())) {
			fileCatalogService.renameBizFolder("session", session.getId(), session.getName());
		}
		return toView(session, null);
	}

	@Override
	public void delete(String projectId, String sessionId) {
		ProjectSession session = requireSession(projectId, sessionId);
		if (Boolean.TRUE.equals(session.getIsDefault())) {
			throw new ValidationException("默认场次不能删除");
		}
		removeById(session.getId());
		// 场次删除：目录进目录回收站，里面的附件仍在、30 天内可还原
		fileCatalogService.trashBizFolder("session", session.getId());
	}

	@Override
	public ProjectSessionView ensureDefault(String projectId) {
		if (!StringUtils.hasText(projectId)) {
			throw new ValidationException("缺少试卷 id");
		}
		return toView(ensureDefaultEntity(projectId), null);
	}

	@Override
	public ProjectSessionView resolveForAnswer(String projectId, String token) {
		if (skipSession(projectId)) {
			return null;
		}
		if (!StringUtils.hasText(token)) {
			ProjectSession defaultSession = ensureDefaultEntity(projectId);
			assertOpen(defaultSession);
			return toView(defaultSession, null);
		}
		ProjectSession session = findByToken(projectId, token);
		assertOpen(session);
		return toView(session, null);
	}

	@Override
	public ProjectSessionView resolveForView(String projectId, String token) {
		if (skipSession(projectId)) {
			return null;
		}
		if (!StringUtils.hasText(token)) {
			return toView(ensureDefaultEntity(projectId), null);
		}
		ProjectSession session = findByToken(projectId, token);
		assertOpen(session);
		return toView(session, null);
	}

	/** 练习题库这类虚拟试卷不参与场次 */
	private boolean skipSession(String projectId) {
		return !StringUtils.hasText(projectId) || ExerciseProjectTemplate.EXERCISE_PROJECT_ID.equals(projectId);
	}

	private ProjectSession findByToken(String projectId, String token) {
		ProjectSession session = getOne(Wrappers.<ProjectSession>lambdaQuery()
				.eq(ProjectSession::getProjectId, projectId).eq(ProjectSession::getToken, token.trim()).last("limit 1"),
				false);
		if (session == null) {
			throw new ValidationException("场次不存在");
		}
		return session;
	}

	private void assertOpen(ProjectSession session) {
		if (Integer.valueOf(0).equals(session.getStatus())) {
			throw new ValidationException("该场次已关闭");
		}
		Date now = new Date();
		boolean tooEarly = session.getStartAt() != null && now.before(session.getStartAt());
		boolean tooLate = session.getEndAt() != null && now.after(session.getEndAt());
		if (tooEarly || tooLate) {
			throw new ValidationException("不在本场次开放时间内");
		}
	}

	private ProjectSession requireSession(String projectId, String sessionId) {
		if (!StringUtils.hasText(projectId) || !StringUtils.hasText(sessionId)) {
			throw new ValidationException("缺少场次 id");
		}
		ProjectSession session = getById(sessionId);
		if (session == null || !Objects.equals(session.getProjectId(), projectId)) {
			throw new ValidationException("场次不存在");
		}
		return session;
	}

	private ProjectSession ensureDefaultEntity(String projectId) {
		ProjectSession existing = defaultSession(projectId);
		return existing != null ? existing : createDefault(projectId);
	}

	private ProjectSession defaultSession(String projectId) {
		return getOne(Wrappers.<ProjectSession>lambdaQuery().eq(ProjectSession::getProjectId, projectId)
				.eq(ProjectSession::getIsDefault, Boolean.TRUE).orderByAsc(ProjectSession::getCreateAt)
				.last("limit 1"), false);
	}

	private synchronized ProjectSession createDefault(String projectId) {
		ProjectSession existing = defaultSession(projectId);
		if (existing != null) {
			return existing;
		}
		ProjectSession session = new ProjectSession();
		session.setProjectId(projectId);
		session.setName(today() + DEFAULT_NAME_SUFFIX);
		session.setToken(nextToken());
		session.setStatus(STATUS_OPEN);
		session.setIsDefault(Boolean.TRUE);
		try {
			save(session);
			return session;
		}
		catch (org.springframework.dao.DuplicateKeyException ex) {
			ProjectSession concurrent = defaultSession(projectId);
			if (concurrent == null) {
				throw new ValidationException("默认场次创建冲突，请重试");
			}
			return concurrent;
		}
	}

	private String today() {
		SimpleDateFormat format = new SimpleDateFormat(DATE_ONLY_PATTERN);
		format.setTimeZone(TimeZone.getTimeZone(ZONE_GMT8));
		return format.format(new Date());
	}

	private String nextToken() {
		for (int i = 0; i < TOKEN_RETRY; i++) {
			String token = NanoIdUtils.randomNanoId(TOKEN_LENGTH);
			if (count(Wrappers.<ProjectSession>lambdaQuery().eq(ProjectSession::getToken, token)) == 0) {
				return token;
			}
		}
		throw new ValidationException("生成场次链接失败，请重试");
	}

	private String normalizeName(String name) {
		String value = name == null ? null : name.trim();
		if (!StringUtils.hasText(value)) {
			throw new ValidationException("场次名称不能为空");
		}
		if (value.length() > NAME_MAX) {
			throw new ValidationException("场次名称最长 " + NAME_MAX + " 个字符");
		}
		return value;
	}

	private String normalizeClassIds(List<String> classIds) {
		if (classIds == null || classIds.isEmpty()) {
			return null;
		}
		String joined = classIds.stream().filter(StringUtils::hasText).map(String::trim).distinct()
				.collect(Collectors.joining(","));
		if (joined.length() > CLASS_IDS_MAX) {
			throw new ValidationException("关联班级过多，请减少后重试");
		}
		return joined.isEmpty() ? null : joined;
	}

	private List<String> splitClassIds(String classIds) {
		if (!StringUtils.hasText(classIds)) {
			return new ArrayList<>();
		}
		return Arrays.stream(classIds.split(",")).map(String::trim).filter(StringUtils::hasText)
				.collect(Collectors.toList());
	}

	/** 前端传来的起止时间：支持 yyyy-MM-dd HH:mm:ss、yyyy-MM-dd HH:mm、yyyy-MM-dd、ISO-8601 与毫秒时间戳 */
	private Date parseTime(String text) {
		if (!StringUtils.hasText(text)) {
			return null;
		}
		String value = text.trim();
		if (value.matches("\\d{10,}")) {
			long ts = Long.parseLong(value);
			if (value.length() == 10) {
				ts = ts * 1000L;
			}
			return new Date(ts);
		}
		Date parsed = attempt(() -> Date.from(OffsetDateTime.parse(value, ISO_OFFSET).toInstant()));
		if (parsed == null) {
			parsed = attempt(() -> Date.from(LocalDateTime.parse(value, ISO_LOCAL).atZone(ZONE).toInstant()));
		}
		if (parsed == null) {
			parsed = attempt(() -> Date.from(LocalDateTime.parse(value, DATE_TIME).atZone(ZONE).toInstant()));
		}
		if (parsed == null) {
			parsed = attempt(() -> Date.from(LocalDateTime.parse(value, DATE_MINUTE).atZone(ZONE).toInstant()));
		}
		if (parsed == null) {
			parsed = attempt(() -> Date.from(LocalDate.parse(value).atStartOfDay(ZONE).toInstant()));
		}
		if (parsed == null) {
			throw new ValidationException("时间格式无法识别：" + value);
		}
		return parsed;
	}

	private Date attempt(Supplier<Date> supplier) {
		try {
			return supplier.get();
		}
		catch (RuntimeException e) {
			return null;
		}
	}

	private String formatTime(Date date) {
		if (date == null) {
			return null;
		}
		SimpleDateFormat format = new SimpleDateFormat(DATE_TIME_PATTERN);
		format.setTimeZone(TimeZone.getTimeZone(ZONE_GMT8));
		return format.format(date);
	}

	private void assertWindow(Date startAt, Date endAt) {
		if (startAt != null && endAt != null && !endAt.after(startAt)) {
			throw new ValidationException("结束时间必须晚于开始时间");
		}
	}

	private Map<String, Long> answerCounts(String projectId) {
		QueryWrapper<Answer> wrapper = new QueryWrapper<>();
		wrapper.select("session_id", "COUNT(*) AS answer_count").eq("project_id", projectId).isNotNull("session_id")
				.groupBy("session_id");
		Map<String, Long> counts = new HashMap<>();
		for (Map<String, Object> row : answerMapper.selectMaps(wrapper)) {
			Object sessionId = row.get("session_id");
			Object total = row.get("answer_count");
			if (sessionId != null && total instanceof Number) {
				counts.put(String.valueOf(sessionId), ((Number) total).longValue());
			}
		}
		return counts;
	}

	private long answerCountOf(String projectId, String sessionId) {
		Long total = answerMapper.selectCount(Wrappers.<Answer>lambdaQuery().eq(Answer::getProjectId, projectId)
				.eq(Answer::getSessionId, sessionId));
		return total == null ? 0L : total;
	}

	private ProjectSessionView toView(ProjectSession session, Long answerCount) {
		if (session == null) {
			return null;
		}
		ProjectSessionView view = new ProjectSessionView();
		view.setId(session.getId());
		view.setProjectId(session.getProjectId());
		view.setName(session.getName());
		view.setToken(session.getToken());
		view.setStartAt(formatTime(session.getStartAt()));
		view.setEndAt(formatTime(session.getEndAt()));
		view.setStatus(session.getStatus());
		view.setClassIds(splitClassIds(session.getClassIds()));
		view.setIsDefault(Boolean.TRUE.equals(session.getIsDefault()));
		view.setAnswerCount(answerCount == null ? answerCountOf(session.getProjectId(), session.getId()) : answerCount);
		return view;
	}

}
