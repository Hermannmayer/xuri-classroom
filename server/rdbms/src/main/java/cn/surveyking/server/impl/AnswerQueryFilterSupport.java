package cn.surveyking.server.impl;

import cn.surveyking.server.domain.dto.AnswerQuery;
import cn.surveyking.server.domain.model.Answer;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import org.springframework.util.StringUtils;

import java.util.List;

/** 答卷列表与导出共用的纯筛选条件构造与 LIKE 转义工具。 */
final class AnswerQueryFilterSupport {

	private AnswerQueryFilterSupport() {
	}

	/** 姓名模糊查询 LIKE 模式串：转义反斜杠与通配符，确保字面量匹配。 */
	static String answererNameLike(String keyword) {
		String text = keyword.trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
		return "%" + text + "%";
	}

	/** 将分数闭区间与姓名快照/账号反查条件附加到答卷查询 Wrapper。 */
	static void applyScoreAndNameFilters(LambdaQueryWrapper<Answer> wrapper, AnswerQuery query,
			List<String> matchedUserIds) {
		wrapper.ge(query.getMinScore() != null, Answer::getExamScore, query.getMinScore())
				.le(query.getMaxScore() != null, Answer::getExamScore, query.getMaxScore());
		if (StringUtils.hasText(query.getCreateByName())) {
			String like = answererNameLike(query.getCreateByName());
			wrapper.and(filter -> {
				filter.apply("answerer_name like {0}", like);
				if (matchedUserIds != null && !matchedUserIds.isEmpty()) {
					filter.or().in(Answer::getCreateBy, matchedUserIds);
				}
			});
		}
	}

}
