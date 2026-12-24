package cn.surveyking.server.impl;

import cn.surveyking.server.domain.dto.AnswerQuery;
import cn.surveyking.server.domain.model.Answer;
import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.TableInfo;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.baomidou.mybatisplus.core.toolkit.LambdaUtils;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Locale;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 直接测试 AnswerQueryFilterSupport 纯筛选条件构造，零 mock 依赖。 */
class AnswerServiceImplListFilterTest {

	@BeforeAll
	static void initTableInfo() {
		TableInfo tableInfo = TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), ""),
				Answer.class);
		LambdaUtils.installCache(tableInfo);
	}

	@Test
	@DisplayName("姓名：命中答卷快照并转义 LIKE 通配符")
	void nameFilterMatchesSnapshotAndEscapesWildcards() {
		LambdaQueryWrapper<Answer> wrapper = build(q -> q.setCreateByName("张_%\\王"), List.of());
		String sql = wrapper.getSqlSegment();
		assertTrue(sql.contains("answerer_name like"), sql);
		assertTrue(wrapper.getParamNameValuePairs().containsValue("%张\\_\\%\\\\王%"));
	}

	@Test
	@DisplayName("姓名：老答卷回查 t_user.name，两分支括号 OR 防短路权限")
	void nameFilterFallsBackToUserIdsInsideParens() {
		LambdaQueryWrapper<Answer> wrapper = build(q -> q.setCreateByName("王"), List.of("u-1", "u-2"));
		String sql = wrapper.getSqlSegment();
		int nameAt = sql.indexOf("answerer_name like");
		assertTrue(nameAt > 0, sql);
		String before = sql.substring(0, nameAt).trim();
		assertEquals("(", before.substring(before.length() - 1), sql);
		assertTrue(sql.toLowerCase(Locale.ROOT).contains(" or "), sql);
		assertTrue(sql.toLowerCase(Locale.ROOT).contains("create_by in"), sql);
		Map<String, Object> params = wrapper.getParamNameValuePairs();
		assertTrue(params.containsValue("u-1"));
		assertTrue(params.containsValue("u-2"));
	}

	@Test
	@DisplayName("分数段闭区间且上下界独立")
	void scoreRangeUsesInclusiveIndependentBounds() {
		LambdaQueryWrapper<Answer> both = build(q -> {
			q.setMinScore(60.0);
			q.setMaxScore(89.5);
		}, List.of());
		String sql = both.getSqlSegment();
		assertTrue(sql.contains("exam_score >= "));
		assertTrue(sql.contains("exam_score <= "));
		assertFalse(sql.contains("exam_score > "));
		assertFalse(sql.contains("exam_score < "));
		assertTrue(both.getParamNameValuePairs().containsValue(60.0));
		assertTrue(both.getParamNameValuePairs().containsValue(89.5));

		String lowerOnly = build(q -> q.setMinScore(60.0), List.of()).getSqlSegment();
		assertTrue(lowerOnly.contains("exam_score >= "));
		assertFalse(lowerOnly.contains("exam_score <="));

		String upperOnly = build(q -> q.setMaxScore(59.0), List.of()).getSqlSegment();
		assertTrue(upperOnly.contains("exam_score <= "));
		assertFalse(upperOnly.contains("exam_score >="));
	}

	@Test
	@DisplayName("条件全空不附加多余 SQL")
	void emptyFiltersAddNoSql() {
		LambdaQueryWrapper<Answer> wrapper = build(q -> {
		}, List.of());
		String sql = wrapper.getSqlSegment().toLowerCase(Locale.ROOT);
		assertFalse(sql.contains("answerer_name"));
		assertFalse(sql.contains("exam_score"));
		assertFalse(sql.contains("create_by"));
	}

	private static LambdaQueryWrapper<Answer> build(java.util.function.Consumer<AnswerQuery> customizer,
			List<String> matchedUserIds) {
		AnswerQuery query = new AnswerQuery();
		query.setProjectId("p1");
		customizer.accept(query);
		LambdaQueryWrapper<Answer> wrapper = Wrappers.<Answer>lambdaQuery().eq(Answer::getProjectId, "p1");
		AnswerQueryFilterSupport.applyScoreAndNameFilters(wrapper, query, matchedUserIds);
		return wrapper;
	}

}
