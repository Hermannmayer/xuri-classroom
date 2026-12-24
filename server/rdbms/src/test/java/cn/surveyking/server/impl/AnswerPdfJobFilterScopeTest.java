package cn.surveyking.server.impl;

import cn.surveyking.server.domain.dto.DownloadQuery;
import cn.surveyking.server.domain.mapper.AnswerViewMapper;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.SysInfoMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.storage.StorageProperties;
import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.conditions.AbstractWrapper;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.TableInfo;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.baomidou.mybatisplus.core.toolkit.LambdaUtils;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

/** 验证 PDF 导出任务快照映射与答卷筛选 Wrapper 范围（直接调用包级方法，无反射）。 */
class AnswerPdfJobFilterScopeTest {

	private final AnswerPdfJobServiceImpl service = new AnswerPdfJobServiceImpl(mock(AnswerMapper.class),
			mock(AnswerViewMapper.class), mock(ProjectMapper.class), mock(DeptMapper.class), mock(UserMapper.class),
			mock(SysInfoMapper.class), mock(FileService.class), mock(StorageProperties.class),
			mock(AnswerAccessGuard.class));

	@BeforeAll
	static void initTableInfo() {
		TableInfo tableInfo = TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), ""),
				Answer.class);
		LambdaUtils.installCache(tableInfo);
	}

	@Test
	@DisplayName("导出请求 → 任务快照：批改状态 / 姓名 / 分数段 / 仅实名 完整保留")
	void specKeepsEveryFilterField() {
		DownloadQuery query = new DownloadQuery();
		query.setProjectId("p1");
		query.setClassId("c1");
		query.setGradeStatus("pending");
		query.setCreateByName(" 王小明 ");
		query.setMinScore(60.0);
		query.setMaxScore(89.5);
		query.setIncludeAnonymous(Boolean.FALSE);

		AnswerPdfJobServiceImpl.ExportSpec spec = AnswerPdfJobServiceImpl.specOf(query,
				List.of(DownloadQuery.DownloadType.answerPdf));

		assertEquals("pending", spec.getGradeStatus());
		assertEquals(" 王小明 ", spec.getCreateByName());
		assertEquals(60.0, spec.getMinScore());
		assertEquals(89.5, spec.getMaxScore());
		assertEquals(Boolean.FALSE, spec.getIncludeAnonymous());
		assertEquals("c1", spec.getClassId());
		assertEquals(List.of(DownloadQuery.DownloadType.answerPdf), spec.getOutputs());
		assertTrue(spec.isIncludeImages());
	}

	@Test
	@DisplayName("不选班级不加 class_id；选了班级按 class_id 过滤")
	void classIdScopeWorks() {
		LambdaQueryWrapper<Answer> without = wrapperOf(spec -> {
		});
		assertFalse(sql(without).toLowerCase(Locale.ROOT).contains("class_id"));

		LambdaQueryWrapper<Answer> with = wrapperOf(spec -> spec.classId("c1"));
		assertTrue(sql(with).toLowerCase(Locale.ROOT).contains("class_id = "));
		assertTrue(params(with).containsValue("c1"));
	}

	@Test
	@DisplayName("空 classScope 直接短路为 1 = 0 防止越权全表导出")
	void emptyClassScopeDeniesAll() {
		LambdaQueryWrapper<Answer> denied = wrapperOf(spec -> spec.classScope(List.of()));
		assertTrue(sql(denied).contains("1 = 0"), sql(denied));
	}

	@Test
	@DisplayName("批改状态过滤与空值忽略")
	void gradeStatusFilter() {
		LambdaQueryWrapper<Answer> with = wrapperOf(spec -> spec.gradeStatus("pending"));
		assertTrue(sql(with).contains("grade_status = "));
		assertTrue(params(with).containsValue("pending"));

		assertFalse(sql(wrapperOf(spec -> spec.gradeStatus(""))).contains("grade_status"));
		assertFalse(sql(wrapperOf(spec -> spec.gradeStatus(null))).contains("grade_status"));
	}

	@Test
	@DisplayName("姓名：快照与用户表反查 OR 成一个括号整体，并转义通配符")
	void createByNameSearchesBothPathsAndEscapesWildcards() {
		LambdaQueryWrapper<Answer> wrapper = wrapperOf(spec -> spec.createByName("张_%"));
		String sql = sql(wrapper);
		assertTrue(sql.contains("answerer_name like"), sql);
		assertTrue(sql.contains("create_by in (select id from t_user where name like"), sql);
		int nameAt = sql.indexOf("answerer_name like");
		String before = sql.substring(0, nameAt).trim();
		assertEquals("(", before.substring(before.length() - 1), sql);
		assertTrue(sql.toLowerCase(Locale.ROOT).contains(" or "), sql);
		assertTrue(params(wrapper).containsValue("%张\\_\\%%"));
	}

	@Test
	@DisplayName("分数段闭区间且上下界独立")
	void scoreRangeUsesInclusiveIndependentBounds() {
		LambdaQueryWrapper<Answer> both = wrapperOf(spec -> spec.minScore(60.0).maxScore(89.5));
		String bothSql = sql(both);
		assertTrue(bothSql.contains("exam_score >= "));
		assertTrue(bothSql.contains("exam_score <= "));
		assertFalse(bothSql.contains("exam_score > "));
		assertFalse(bothSql.contains("exam_score < "));

		String lowerOnly = sql(wrapperOf(spec -> spec.minScore(60.0)));
		assertTrue(lowerOnly.contains("exam_score >= "));
		assertFalse(lowerOnly.contains("exam_score <="));

		String upperOnly = sql(wrapperOf(spec -> spec.maxScore(59.0)));
		assertTrue(upperOnly.contains("exam_score <= "));
		assertFalse(upperOnly.contains("exam_score >="));
	}

	@Test
	@DisplayName("仅实名：仅显式 false 时过滤 is_anonymous")
	void anonymousFilter() {
		assertTrue(sql(wrapperOf(spec -> spec.includeAnonymous(Boolean.FALSE))).contains("is_anonymous = "));
		assertFalse(sql(wrapperOf(spec -> spec.includeAnonymous(null))).contains("is_anonymous"));
		assertFalse(sql(wrapperOf(spec -> spec.includeAnonymous(Boolean.TRUE))).contains("is_anonymous"));
	}

	@Test
	@DisplayName("默认排除草稿且空筛选不引入多余条件；ids/轮次/时间窗正常生效")
	void scopeDefaultsAndTimeWindow() {
		String empty = sql(wrapperOf(spec -> {
		})).toLowerCase(Locale.ROOT);
		assertTrue(empty.contains("project_id"));
		assertTrue(empty.contains("temp_save = "));
		assertFalse(empty.contains("id in "));
		assertFalse(empty.contains("create_at >"));
		assertFalse(empty.contains("create_at <"));
		assertFalse(empty.contains("grade_status"));
		assertFalse(empty.contains("answerer_name"));
		assertFalse(empty.contains("exam_score"));
		assertFalse(empty.contains("is_anonymous"));

		String scoped = sql(wrapperOf(spec -> spec.ids(List.of("a1")).attemptNo(1)
				.startTime(new Date(1_700_000_000_000L)).endTime(new Date(1_700_100_000_000L))))
			.toLowerCase(Locale.ROOT);
		assertTrue(scoped.contains("id in "));
		assertTrue(scoped.contains("attempt_no = "));
		assertTrue(scoped.contains("create_at > "));
		assertTrue(scoped.contains("create_at < "));
		assertFalse(sql(wrapperOf(spec -> spec.ids(List.of()))).toLowerCase(Locale.ROOT).contains("id in "));
	}

	private LambdaQueryWrapper<Answer> wrapperOf(Consumer<AnswerPdfJobServiceImpl.ExportSpec> customizer) {
		AnswerPdfJobServiceImpl.ExportSpec spec = new AnswerPdfJobServiceImpl.ExportSpec().projectId("p1");
		customizer.accept(spec);
		return service.baseWrapper(spec);
	}

	private static String sql(LambdaQueryWrapper<Answer> wrapper) {
		return wrapper.getSqlSegment();
	}

	private static Map<String, Object> params(LambdaQueryWrapper<Answer> wrapper) {
		return ((AbstractWrapper<?, ?, ?>) wrapper).getParamNameValuePairs();
	}

}
