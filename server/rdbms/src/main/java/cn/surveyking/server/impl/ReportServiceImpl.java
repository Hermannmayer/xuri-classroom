package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.CacheConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.domain.dto.AnswerItemStat;
import cn.surveyking.server.domain.dto.ReportData;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.mapper.AnswerItemMapper;
import cn.surveyking.server.mapper.AnswerMapper;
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

	@Override
	@Cacheable(value = CacheConsts.reportCacheName, key = "#shortId + ':' + #includeAnonymous + ':null:0:0'")
	public ReportData getData(String shortId, boolean includeAnonymous) {
		return computeReportData(shortId, includeAnonymous, null, null, null);
	}

	@Override
	@Cacheable(value = CacheConsts.reportCacheName,
			key = "#shortId + ':' + #includeAnonymous + ':' + #classId + ':0:0'")
	public ReportData getData(String shortId, boolean includeAnonymous, String classId) {
		return computeReportData(shortId, includeAnonymous, classId, null, null);
	}

	@Override
	@Cacheable(value = CacheConsts.reportCacheName,
			key = "#shortId + ':' + #includeAnonymous + ':' + #classId + ':' + (#startTime == null ? 0 : #startTime.time) + ':' + (#endTime == null ? 0 : #endTime.time)")
	public ReportData getData(String shortId, boolean includeAnonymous, String classId, Date startTime, Date endTime) {
		return computeReportData(shortId, includeAnonymous, classId, startTime, endTime);
	}

	private ReportData computeReportData(String shortId, boolean includeAnonymous, String classId, Date startTime,
			Date endTime) {
		long total = answerMapper.selectCount(buildBaseQuery(shortId, includeAnonymous, classId, startTime, endTime));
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

		if (includeAnonymous && !StringUtils.hasText(classId) && startTime == null && endTime == null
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
			LambdaQueryWrapper<Answer> batchQuery = buildBaseQuery(shortId, includeAnonymous, classId, startTime,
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

	private LambdaQueryWrapper<Answer> buildBaseQuery(String shortId, boolean includeAnonymous, String classId,
			Date startTime, Date endTime) {
		return Wrappers.<Answer>lambdaQuery()
			.eq(Answer::getProjectId, shortId)
			.eq(!includeAnonymous, Answer::getIsAnonymous, false)
			.eq(StringUtils.hasText(classId), Answer::getClassId, classId)
			.ge(startTime != null, Answer::getCreateAt, startTime)
			.le(endTime != null, Answer::getCreateAt, endTime);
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
