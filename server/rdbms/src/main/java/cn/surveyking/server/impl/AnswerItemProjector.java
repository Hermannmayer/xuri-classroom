package cn.surveyking.server.impl;

import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.AnswerItem;
import cn.surveyking.server.mapper.AnswerItemMapper;
import cn.surveyking.server.mapper.AnswerMapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import tools.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;








@Component
@RequiredArgsConstructor
@Slf4j
public class AnswerItemProjector {


	private static final int BATCH_SIZE = 500;

	private final AnswerItemMapper answerItemMapper;

	private final AnswerMapper answerMapper;


	private final ObjectMapper objectMapper;

	/** 先删后插：重复提交、修改答案、回填重跑都会得到与真源一致结果 */
	@Transactional(rollbackFor = Exception.class)
	public int rebuild(Answer answer) {
		if (answer == null || !StringUtils.hasText(answer.getId())) {
			return 0;
		}
		answerItemMapper.delete(Wrappers.<AnswerItem>lambdaQuery().eq(AnswerItem::getAnswerId, answer.getId()));
		Map<String, Object> payload = answer.getAnswer();
		if (payload == null || payload.isEmpty()) {
			markSynced(answer.getId());
			return 0;
		}
		Date now = new Date();
		List<AnswerItem> items = new ArrayList<>();
		for (Map.Entry<String, Object> entry : payload.entrySet()) {
			String questionId = entry.getKey();
			Object rawValue = entry.getValue();
			if (!StringUtils.hasText(questionId) || rawValue == null) {
				continue;
			}
			if (rawValue instanceof Map) {
				Map<?, ?> optionValues = (Map<?, ?>) rawValue;
				for (Map.Entry<?, ?> option : optionValues.entrySet()) {
					if (option.getKey() == null) {
						continue;
					}
					items.add(buildItem(answer, questionId, String.valueOf(option.getKey()), option.getValue(), now));
				}
			}
			else {
				items.add(buildItem(answer, questionId, questionId, rawValue, now));
			}
		}
		for (int from = 0; from < items.size(); from += BATCH_SIZE) {
			answerItemMapper.batchInsert(items.subList(from, Math.min(from + BATCH_SIZE, items.size())));
		}
		markSynced(answer.getId());
		return items.size();
	}

	private AnswerItem buildItem(Answer answer, String questionId, String optionId, Object value, Date now) {
		AnswerItem item = new AnswerItem();
		item.setId(UUID.randomUUID().toString());
		item.setAnswerId(answer.getId());
		item.setProjectId(answer.getProjectId());
		item.setQuestionId(questionId);
		item.setOptionId(optionId);
		item.setValueJson(serializeValue(value));
		item.setCreateAt(now);
		return item;
	}

	/** 值的序列化不能影响交卷：失败就退化成字符串，导出仍能显示原文 */
	private String serializeValue(Object value) {
		if (value == null) {
			return null;
		}
		try {
			return objectMapper.writeValueAsString(value);
		}
		catch (Exception e) {
			log.warn("答案值序列化失败，退化为字符串: value={}", value, e);
			try {
				return objectMapper.writeValueAsString(String.valueOf(value));
			}
			catch (Exception ignored) {
				return null;
			}
		}
	}

	private void markSynced(String answerId) {
		answerMapper.update(null, Wrappers.<Answer>lambdaUpdate().eq(Answer::getId, answerId)
				.set(Answer::getItemsSynced, Integer.valueOf(1)));
	}

}