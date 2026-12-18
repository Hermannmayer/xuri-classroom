package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.CacheConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.domain.dto.AnswerItemStat;
import cn.surveyking.server.domain.dto.ReportAnalyticsView;
import cn.surveyking.server.domain.dto.ReportData;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.mapper.AnswerItemMapper;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.service.ReportService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
@RequiredArgsConstructor
public class ReportServiceImpl implements ReportService {

	private static final long STAT_MAX_ANSWERS = 20_000L;

	private static final int BATCH_SIZE = 500;

	private static final DateTimeFormatter DAY_FORMATTER = DateTimeFormatter.ofPattern("yyyy-MM-dd")
		.withZone(ZoneId.systemDefault());

	private final AnswerMapper answerMapper;

	private final AnswerItemMapper answerItemMapper;

	private final ProjectMapper projectMapper;

	private final AnswerAccessGuard answerAccessGuard;

	@Override
	public ReportData getData(String shortId, boolean includeAnonymous) {
		return computeReportData(shortId, includeAnonymous, null, null, null);
	}

	@Override
	public ReportData getData(String shortId, boolean includeAnonymous, String classId) {
		return computeReportData(shortId, includeAnonymous, classId, null, null);
	}

	@Override
	public ReportData getData(String shortId, boolean includeAnonymous, String classId, Date startTime, Date endTime) {
		return computeReportData(shortId, includeAnonymous, classId, startTime, endTime);
	}

	@Override
	public ReportAnalyticsView getAnalytics(String shortId, boolean includeAnonymous, String classId, Date startTime,
			Date endTime) {
		return computeAnalytics(shortId, includeAnonymous, classId, startTime, endTime);
	}

	private ReportAnalyticsView computeAnalytics(String shortId, boolean includeAnonymous, String classId,
			Date startTime, Date endTime) {
		answerAccessGuard.assertProjectAccess(shortId);
		long total = answerMapper.selectCount(buildBaseQuery(shortId, includeAnonymous, classId, startTime, endTime));
		if (total > STAT_MAX_ANSWERS) {
			throw new ErrorCodeException(ErrorCode.StatisticsTooLarge);
		}
		ReportAnalyticsView view = new ReportAnalyticsView();
		Project project = projectMapper.selectById(shortId);
		List<SurveySchema> questions = project != null && project.getSurvey() != null
				? SchemaHelper.flatSurveySchema(project.getSurvey()) : Collections.emptyList();

		Map<String, Double> maxScoreMap = new LinkedHashMap<>();
		Map<String, String> qTypeMap = new LinkedHashMap<>();
		double paperMaxScore = 0;
		for (SurveySchema q : questions) {
			if (q.getId() == null) {
				continue;
			}
			double max = q.getAttribute() != null && q.getAttribute().getExamScore() != null
					? q.getAttribute().getExamScore() : 0;
			maxScoreMap.put(q.getId(), max);
			qTypeMap.put(q.getId(), q.getType() == null ? "" : q.getType().name());
			paperMaxScore += max;
		}

		int started = 0;
		int submitted = 0;
		int anonymous = 0;
		double durationSum = 0;
		int durationCount = 0;
		List<Double> scores = new ArrayList<>();
		List<Map.Entry<Double, Map<String, Double>>> scoredEntries = new ArrayList<>();
		Map<String, int[]> qCounters = new LinkedHashMap<>();
		Map<String, double[]> qScoreSum = new LinkedHashMap<>();
		Map<String, Map<String, Integer>> textCounts = new LinkedHashMap<>();
		Set<String> choiceTypes = Set.of("Radio", "Checkbox", "Select", "Judge");

		for (String qid : maxScoreMap.keySet()) {
			qCounters.put(qid, new int[3]); // [answered, scored, correct]
			qScoreSum.put(qid, new double[1]);
			if (!choiceTypes.contains(qTypeMap.get(qid))) {
				textCounts.put(qid, new HashMap<>());
			}
		}

		String lastId = null;
		while (total > 0) {
			LambdaQueryWrapper<Answer> batchQuery = buildBaseQuery(shortId, includeAnonymous, classId, startTime,
					endTime)
				.select(Answer::getId, Answer::getTempSave, Answer::getIsAnonymous, Answer::getExamScore,
						Answer::getGradeStatus, Answer::getExamInfo, Answer::getMetaInfo, Answer::getAnswer)
				.gt(lastId != null, Answer::getId, lastId)
				.orderByAsc(Answer::getId)
				.last("limit " + BATCH_SIZE);
			List<Answer> batch = answerMapper.selectList(batchQuery);
			if (batch.isEmpty()) {
				break;
			}
			for (Answer answer : batch) {
				started += 1;
				boolean isDraft = Integer.valueOf(0).equals(answer.getTempSave());
				if (!isDraft) {
					submitted += 1;
				}
				if (Boolean.TRUE.equals(answer.getIsAnonymous())) {
					anonymous += 1;
				}
				if (answer.getMetaInfo() != null && answer.getMetaInfo().getAnswerInfo() != null) {
					long st = answer.getMetaInfo().getAnswerInfo().getStartTime();
					long et = answer.getMetaInfo().getAnswerInfo().getEndTime();
					if (st > 0 && et > st) {
						durationSum += (et - st);
						durationCount += 1;
					}
				}
				if (isDraft) {
					continue;
				}
				Map<String, Double> qScoreMap = answer.getExamInfo() != null
						? answer.getExamInfo().getQuestionScore() : null;
				if (answer.getExamScore() != null && !"pending".equalsIgnoreCase(answer.getGradeStatus())) {
					scores.add(answer.getExamScore());
					scoredEntries.add(new AbstractMap.SimpleEntry<>(answer.getExamScore(),
							qScoreMap == null ? Collections.emptyMap() : qScoreMap));
				}
				LinkedHashMap<String, Object> ansMap = answer.getAnswer();
				for (String qid : maxScoreMap.keySet()) {
					Object val = ansMap == null ? null : ansMap.get(qid);
					if (isEmptyAnswerVal(val)) {
						continue;
					}
					int[] cnt = qCounters.get(qid);
					cnt[0] += 1;
					double max = maxScoreMap.get(qid);
					Double got = qScoreMap == null ? null : qScoreMap.get(qid);
					if (got != null && max > 0) {
						cnt[1] += 1;
						qScoreSum.get(qid)[0] += got;
						if (got >= max - 0.0001) {
							cnt[2] += 1;
						}
					}
					Map<String, Integer> tMap = textCounts.get(qid);
					if (tMap != null && tMap.size() < 200) {
						String label = formatAnswerText(val);
						if (!label.isEmpty()) {
							tMap.merge(label, 1, Integer::sum);
						}
					}
				}
			}
			lastId = batch.get(batch.size() - 1).getId();
			if (batch.size() < BATCH_SIZE) {
				break;
			}
		}

		ReportAnalyticsView.Overview overview = view.getOverview();
		overview.setStarted(started);
		overview.setSubmitted(submitted);
		overview.setAnonymous(anonymous);
		overview.setCompletion(started > 0 ? (submitted * 100.0 / started) : 0);
		overview.setAverageDuration(durationCount > 0 ? durationSum / durationCount : null);

		if (paperMaxScore > 0 && !scores.isEmpty()) {
			view.setScoreStats(buildScoreStats(paperMaxScore, scores));
		}

		// 27% 高低分组区分度
		scoredEntries.sort((a, b) -> Double.compare(b.getKey(), a.getKey()));
		int groupSize = Math.max(1, (int) Math.round(scoredEntries.size() * 0.27));
		List<Map.Entry<Double, Map<String, Double>>> highGroup = scoredEntries.isEmpty() ? Collections.emptyList()
				: scoredEntries.subList(0, Math.min(groupSize, scoredEntries.size()));
		List<Map.Entry<Double, Map<String, Double>>> lowGroup = scoredEntries.isEmpty() ? Collections.emptyList()
				: scoredEntries.subList(Math.max(0, scoredEntries.size() - groupSize), scoredEntries.size());

		Map<String, ReportAnalyticsView.TypeSummaryRow> typeMap = new LinkedHashMap<>();
		for (SurveySchema q : questions) {
			String qid = q.getId();
			if (qid == null) {
				continue;
			}
			String typeName = qTypeMap.getOrDefault(qid, "");
			int[] cnt = qCounters.get(qid);
			double max = maxScoreMap.getOrDefault(qid, 0.0);
			ReportAnalyticsView.TypeSummaryRow tRow = typeMap.computeIfAbsent(typeName, k -> {
				ReportAnalyticsView.TypeSummaryRow r = new ReportAnalyticsView.TypeSummaryRow();
				r.setType(k);
				return r;
			});
			tRow.setQuestionCount(tRow.getQuestionCount() + 1);
			tRow.setAnswered(tRow.getAnswered() + cnt[0]);
			tRow.setScored(tRow.getScored() + cnt[1]);
			tRow.setCorrect(tRow.getCorrect() + cnt[2]);

			ReportAnalyticsView.QuestionStatRow row = new ReportAnalyticsView.QuestionStatRow();
			row.setId(qid);
			row.setMax(max);
			row.setTotal(submitted);
			row.setAnswered(cnt[0]);
			row.setScored(cnt[1]);
			row.setWrong(cnt[1] - cnt[2]);
			row.setBlank(Math.max(0, submitted - cnt[0]));
			row.setRate(cnt[1] > 0 ? cnt[2] * 100.0 / cnt[1] : null);
			row.setAvg(cnt[1] > 0 ? qScoreSum.get(qid)[0] / cnt[1] : null);
			Double highRate = groupCorrectRate(highGroup, qid, max);
			Double lowRate = groupCorrectRate(lowGroup, qid, max);
			row.setDiscrimination(highRate != null && lowRate != null ? highRate - lowRate : null);
			view.getItemStats().add(row);
		}
		view.getTypeSummary().addAll(typeMap.values());

		for (Map.Entry<String, Map<String, Integer>> entry : textCounts.entrySet()) {
			List<ReportAnalyticsView.TextBucket> buckets = entry.getValue().entrySet().stream()
				.sorted((a, b) -> Integer.compare(b.getValue(), a.getValue()))
				.limit(50)
				.map(e -> {
					ReportAnalyticsView.TextBucket b = new ReportAnalyticsView.TextBucket();
					b.setLabel(e.getKey());
					b.setCount(e.getValue());
					return b;
				})
				.toList();
			if (!buckets.isEmpty()) {
				view.getQuestionTexts().put(entry.getKey(), buckets);
			}
		}
		return view;
	}

	private static Double groupCorrectRate(List<Map.Entry<Double, Map<String, Double>>> group, String qid,
			double max) {
		if (group.isEmpty() || max <= 0) {
			return null;
		}
		int n = 0;
		int c = 0;
		for (var item : group) {
			Double got = item.getValue().get(qid);
			if (got == null) {
				continue;
			}
			n += 1;
			if (got >= max - 0.0001) {
				c += 1;
			}
		}
		return n > 0 ? (double) c / n : null;
	}

	private static ReportAnalyticsView.ScoreStats buildScoreStats(double totalScore, List<Double> scores) {
		List<Double> sorted = new ArrayList<>(scores);
		Collections.sort(sorted);
		double sum = 0;
		for (double v : scores) {
			sum += v;
		}
		double mean = sum / scores.size();
		double var = 0;
		for (double v : scores) {
			var += (v - mean) * (v - mean);
		}
		double median = sorted.size() % 2 == 1 ? sorted.get((sorted.size() - 1) / 2)
				: (sorted.get(sorted.size() / 2 - 1) + sorted.get(sorted.size() / 2)) / 2.0;
		double passLine = totalScore * 0.6;
		double excellentLine = totalScore * 0.85;
		int pass = 0;
		int excellent = 0;
		int bucketSize = totalScore <= 20 ? 5 : totalScore <= 60 ? 10 : 20;
		int bucketCount = Math.max(1, (int) Math.ceil(totalScore / bucketSize));
		List<ReportAnalyticsView.ScoreBucket> buckets = new ArrayList<>(bucketCount);
		for (int i = 0; i < bucketCount; i++) {
			double min = i * (double) bucketSize;
			double max = Math.min(totalScore, (i + 1) * (double) bucketSize);
			ReportAnalyticsView.ScoreBucket bucket = new ReportAnalyticsView.ScoreBucket();
			bucket.setMin(min);
			bucket.setMax(max);
			bucket.setLabel((int) min + "-" + Math.round(max));
			buckets.add(bucket);
		}
		for (double v : scores) {
			if (v >= passLine) {
				pass += 1;
			}
			if (v >= excellentLine) {
				excellent += 1;
			}
			int idx = Math.min(bucketCount - 1, Math.max(0, (int) Math.floor(v / bucketSize)));
			buckets.get(idx).setCount(buckets.get(idx).getCount() + 1);
		}
		ReportAnalyticsView.ScoreStats stats = new ReportAnalyticsView.ScoreStats();
		stats.setTotalScore(totalScore);
		stats.setScored(scores.size());
		stats.setMean(mean);
		stats.setMedian(median);
		stats.setStd(Math.sqrt(var / scores.size()));
		stats.setMin(sorted.get(0));
		stats.setMax(sorted.get(sorted.size() - 1));
		stats.setPass(pass);
		stats.setExcellent(excellent);
		stats.setPassLine(passLine);
		stats.setExcellentLine(excellentLine);
		stats.setBuckets(buckets);
		return stats;
	}

	private static boolean isEmptyAnswerVal(Object value) {
		if (value == null) {
			return true;
		}
		if (value instanceof String s) {
			return s.isEmpty();
		}
		if (value instanceof Map<?, ?> m) {
			return m.isEmpty();
		}
		return value instanceof Collection<?> c && c.isEmpty();
	}

	private static String formatAnswerText(Object value) {
		String raw;
		if (value instanceof Map<?, ?> m) {
			raw = m.values().stream().map(String::valueOf).collect(java.util.stream.Collectors.joining("、"));
		}
		else if (value instanceof Collection<?> c) {
			raw = c.stream().map(String::valueOf).collect(java.util.stream.Collectors.joining("、"));
		}
		else {
			raw = String.valueOf(value);
		}
		raw = raw.trim();
		return raw.length() > 120 ? raw.substring(0, 120) : raw;
	}

	private ReportData computeReportData(String shortId, boolean includeAnonymous, String classId, Date startTime,
			Date endTime) {
		answerAccessGuard.assertProjectAccess(shortId);
		long total = answerMapper.selectCount(buildSubmittedQuery(shortId, includeAnonymous, classId, startTime, endTime));
		if (total > STAT_MAX_ANSWERS) {
			throw new ErrorCodeException(ErrorCode.StatisticsTooLarge);
		}
		ReportData result = new ReportData();
		result.setTotal((int) total);
		Map<String, ReportData.Data> data = new HashMap<>();
		result.setStatistics(data);
		Map<String, Integer> dailyCountStat = new TreeMap<>();
		result.setDailyCountStat(dailyCountStat);
		if (total == 0) {
			return result;
		}

		boolean canSeeAll = answerAccessGuard.canManageProject(shortId);
		if (canSeeAll && includeAnonymous && !StringUtils.hasText(classId) && startTime == null && endTime == null
				&& answerItemMapper.countSyncedAnswers(shortId) >= total) {
			for (AnswerItemStat stat : answerItemMapper.statQuestions(shortId)) {
				ReportData.Data qData = data.computeIfAbsent(stat.getQuestionId(), s -> new ReportData.Data());
				qData.setTotal(stat.getCnt() == null ? 0 : stat.getCnt().intValue());
			}
			for (AnswerItemStat stat : answerItemMapper.statOptions(shortId)) {
				ReportData.Data optData = data.computeIfAbsent(stat.getOptionId(), s -> new ReportData.Data());
				optData.setTotal(stat.getCnt() == null ? 0 : stat.getCnt().intValue());
			}
			for (AnswerItemStat stat : answerItemMapper.statNumericOptions(shortId)) {
				if (stat.getOptionId() == null || stat.getCnt() == null || stat.getCnt() <= 0
						|| stat.getSumVal() == null) {
					continue;
				}
				ReportData.Data optData = data.computeIfAbsent(stat.getOptionId(), s -> new ReportData.Data());
				optData.setMin(normalizeNumeric(stat.getMinVal()));
				optData.setMax(normalizeNumeric(stat.getMaxVal()));
				optData.setSum(normalizeNumeric(stat.getSumVal()));
				optData.setAverage(stat.getSumVal().divide(BigDecimal.valueOf(stat.getCnt()), 2, RoundingMode.HALF_UP));
			}
			for (Map<String, Object> row : answerMapper.selectDailyCounts(shortId, true, null, null, null)) {
				Object dayObj = row.get("day");
				Object cntObj = row.get("cnt");
				if (dayObj != null && cntObj instanceof Number) {
					dailyCountStat.put(dayObj.toString(), ((Number) cntObj).intValue());
				}
			}
			return result;
		}

		String lastId = null;
		while (true) {
			LambdaQueryWrapper<Answer> batchQuery = buildSubmittedQuery(shortId, includeAnonymous, classId, startTime,
					endTime)
				.select(Answer::getId, Answer::getAnswer, Answer::getCreateAt)
				.gt(lastId != null, Answer::getId, lastId)
				.orderByAsc(Answer::getId)
				.last("limit " + BATCH_SIZE);
			List<Answer> batch = answerMapper.selectList(batchQuery);
			if (batch.isEmpty()) {
				break;
			}
			for (Answer answer : batch) {
				if (answer.getAnswer() != null) {
					parseAnswer(data, answer.getAnswer());
				}
				computeDailyAnswer(dailyCountStat, answer);
			}
			lastId = batch.get(batch.size() - 1).getId();
			if (batch.size() < BATCH_SIZE) {
				break;
			}
		}
		return result;
	}

	private LambdaQueryWrapper<Answer> buildSubmittedQuery(String shortId, boolean includeAnonymous, String classId,
			Date startTime, Date endTime) {
		return buildBaseQuery(shortId, includeAnonymous, classId, startTime, endTime)
			.and(w -> w.isNull(Answer::getTempSave).or().ne(Answer::getTempSave, 0));
	}

	private LambdaQueryWrapper<Answer> buildBaseQuery(String shortId, boolean includeAnonymous, String classId,
			Date startTime, Date endTime) {
		boolean canSeeAll = answerAccessGuard.canManageProject(shortId);
		java.util.Set<String> classScope = canSeeAll ? java.util.Collections.emptySet()
				: answerAccessGuard.readableClassIds(shortId);
		boolean effectiveIncludeAnonymous = canSeeAll && includeAnonymous;
		LambdaQueryWrapper<Answer> wrapper = Wrappers.<Answer>lambdaQuery()
			.eq(Answer::getProjectId, shortId)
			.eq(!effectiveIncludeAnonymous, Answer::getIsAnonymous, false)
			.eq(StringUtils.hasText(classId), Answer::getClassId, classId)
			.ge(startTime != null, Answer::getCreateAt, startTime)
			.le(endTime != null, Answer::getCreateAt, endTime);
		if (!canSeeAll) {
			if (classScope.isEmpty()) {
				wrapper.apply("1 = 0");
			}
			else {
				wrapper.in(Answer::getClassId, classScope);
			}
		}
		return wrapper;
	}

	/** 选项报表统计 */
	@SuppressWarnings("rawtypes")
	private void parseAnswer(Map<String, ReportData.Data> data, LinkedHashMap answer) {
		Iterator it = answer.entrySet().iterator();

		while (it.hasNext()) {
			Map.Entry pair = (Map.Entry) it.next();
			String id = (String) pair.getKey();
			Object value = pair.getValue();
			ReportData.Data optionData = data.computeIfAbsent(id, s -> new ReportData.Data());
			optionData.setTotal(optionData.getTotal() + 1);
			if (value instanceof Map) {
				parseAnswer(data, (LinkedHashMap) value);
			}
			else if (value instanceof Number) {
				Number numberValue = (Number) value;
				if (optionData.getMin() == null || optionData.getMax() == null || optionData.getAverage() == null) {
					optionData.setMin(numberValue);
					optionData.setMax(numberValue);
					optionData.setAverage(numberValue);
				}
				if (compareTo(optionData.getMin(), numberValue) > 0) {
					optionData.setMin(numberValue);
				}
				if (compareTo(numberValue, optionData.getMax()) > 0) {
					optionData.setMax(numberValue);
				}
				optionData.setSum(BigDecimal.valueOf(optionData.getSum().doubleValue())
					.add(BigDecimal.valueOf(numberValue.doubleValue())));
				optionData.setAverage(BigDecimal.valueOf(optionData.getSum().doubleValue())
					.divide(BigDecimal.valueOf(optionData.getTotal()), 2, RoundingMode.HALF_UP));
			}
		}
	}

	private void computeDailyAnswer(Map<String, Integer> dailyCountStat, Answer answer) {
		if (answer.getCreateAt() == null) {
			return;
		}
		String day = DAY_FORMATTER.format(answer.getCreateAt().toInstant());
		dailyCountStat.merge(day, 1, Integer::sum);
	}

	public int compareTo(Number n1, Number n2) {
		BigDecimal b1 = BigDecimal.valueOf(n1.doubleValue());
		BigDecimal b2 = BigDecimal.valueOf(n2.doubleValue());
		return b1.compareTo(b2);
	}

	private BigDecimal normalizeNumeric(BigDecimal val) {
		if (val == null) {
			return null;
		}
		return val.compareTo(BigDecimal.ZERO) == 0 ? BigDecimal.ZERO : val.stripTrailingZeros();
	}

}
