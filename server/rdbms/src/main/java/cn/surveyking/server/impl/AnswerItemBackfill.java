package cn.surveyking.server.impl;

import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.mapper.AnswerMapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;











@Component
@RequiredArgsConstructor
@Slf4j
@ConditionalOnProperty(name = "surveyking.answer-items.backfill", havingValue = "true")
public class AnswerItemBackfill implements ApplicationRunner {

	private static final int PAGE_SIZE = 200;

	private final AnswerMapper answerMapper;

	private final AnswerItemProjector projector;

	@Override
	public void run(ApplicationArguments args) {
		log.info("[backfill] 开始重建 t_answer_item（分页 {}）", PAGE_SIZE);
		String lastId = null;
		long total = 0;
		long failed = 0;
		while (true) {
			Page<Answer> page = new Page<>(1, PAGE_SIZE, false);
			answerMapper.selectPage(page, Wrappers.<Answer>lambdaQuery()
					.isNotNull(Answer::getAnswer)
					.and(w -> w.isNull(Answer::getItemsSynced).or().eq(Answer::getItemsSynced, 0))
					.gt(lastId != null, Answer::getId, lastId)
					.orderByAsc(Answer::getId));
			if (page.getRecords() == null || page.getRecords().isEmpty()) {
				break;
			}
			for (Answer answer : page.getRecords()) {
				lastId = answer.getId();
				try {
					projector.rebuild(answer);
					total += 1;
				}
				catch (Exception e) {
					failed += 1;
					log.warn("[backfill] 单份失败 answerId={}", answer.getId(), e);
				}
			}
			if (page.getRecords().size() < PAGE_SIZE) {
				break;
			}
		}
		log.info("[backfill] 完成：成功 {} 份，失败 {} 份", total, failed);
	}

}