package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.domain.dto.AnswerGradeRequest;
import cn.surveyking.server.domain.dto.AnswerMetaInfo;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.mapper.AnswerViewMapper;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.AnswerGrade;
import cn.surveyking.server.mapper.AnswerGradeMapper;
import cn.surveyking.server.mapper.AnswerItemMapper;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.AnswerGradeService;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.service.ProjectService;
import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfo;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.baomidou.mybatisplus.core.toolkit.LambdaUtils;
import jakarta.validation.ValidationException;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.User;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 覆盖考试判分落地、时长限制裁决与主观题批改/重置状态流转不变量。 */
class AnswerGradeAndScoringTest {

	@BeforeAll
	static void initTableInfo() {
		for (Class<?> type : List.of(Answer.class, AnswerGrade.class)) {
			TableInfo tableInfo = TableInfoHelper
				.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), ""), type);
			LambdaUtils.installCache(tableInfo);
		}
	}

	@AfterEach
	void clear() {
		SecurityContextHolder.clearContext();
	}

	@Test
	void scoringServiceComputesScoreAndEnforcesTimeLimits() {
		ProjectService projectService = mock(ProjectService.class);
		AnswerGradeService gradeService = mock(AnswerGradeService.class);
		AnswerScoringService scoring = new AnswerScoringService(projectService, mock(FileService.class),
				mock(LinkSurveyUpdater.class), gradeService);

		SurveySchema q = SurveySchema.builder()
			.id("q1")
			.type(SurveySchema.QuestionType.Radio)
			.attribute(SurveySchema.Attribute.builder().examScore(10.0).build())
			.children(List.of(
					SurveySchema.builder().id("o1").type(SurveySchema.QuestionType.Option)
						.attribute(SurveySchema.Attribute.builder().examCorrectAnswer("ok").build()).build(),
					SurveySchema.builder().id("o2").type(SurveySchema.QuestionType.Option).build()))
			.build();
		ProjectView project = new ProjectView();
		project.setId("p1");
		project.setMode(ProjectModeEnum.exam);
		project.setSurvey(SurveySchema.builder().id("root").type(SurveySchema.QuestionType.Survey)
			.children(List.of(q)).build());
		ProjectSetting setting = new ProjectSetting();
		ProjectSetting.ExamSetting exam = new ProjectSetting.ExamSetting();
		exam.setMaxSubmitMinutes(30);
		setting.setExamSetting(exam);
		project.setSetting(setting);
		when(projectService.getProject("p1")).thenReturn(project);

		Answer ok = new Answer();
		ok.setId("a1");
		ok.setProjectId("p1");
		ok.setTempSave(1);
		ok.setAnswer(new LinkedHashMap<>(Map.of("q1", Map.of("o1", true))));
		scoring.beforeSaveAnswer(ok, null);
		assertEquals(10.0, ok.getExamScore());
		assertNotNull(ok.getSurvey(), "考试提交应固化题目快照");
		verify(gradeService).onSubmitted(any(), any());

		Answer overtime = new Answer();
		overtime.setProjectId("p1");
		overtime.setTempSave(1);
		AnswerMetaInfo meta = new AnswerMetaInfo();
		AnswerMetaInfo.AnswerInfo info = new AnswerMetaInfo.AnswerInfo();
		info.setStartTime(System.currentTimeMillis() - 40 * 60_000L);
		meta.setAnswerInfo(info);
		overtime.setMetaInfo(meta);
		assertThrows(AccessDeniedException.class, () -> scoring.beforeSaveAnswer(overtime, null));
	}

	@Test
	void gradeServiceRejectsDraftAndOutOfRangeScoreAndUpdatesStatusOnSubmitAndReset() {
		cn.surveyking.server.domain.dto.UserInfo grader = new cn.surveyking.server.domain.dto.UserInfo("teacher1");
		grader.setUserId("teacher1");
		grader.setAuthorityList(new java.util.ArrayList<>(List.of("answer:grade")));
		grader.setAuthorities(java.util.Set.of(new SimpleGrantedAuthority("answer:grade")));
		SecurityContextHolder.getContext().setAuthentication(
				new UsernamePasswordAuthenticationToken(grader, null, grader.getAuthorities()));
		AnswerMapper answerMapper = mock(AnswerMapper.class);
		AnswerGradeMapper gradeMapper = mock(AnswerGradeMapper.class);
		AnswerItemMapper itemMapper = mock(AnswerItemMapper.class);
		AnswerAccessGuard guard = mock(AnswerAccessGuard.class);
		ApplicationEventPublisher publisher = mock(ApplicationEventPublisher.class);
		AnswerGradeServiceImpl service = new AnswerGradeServiceImpl(answerMapper, mock(ProjectMapper.class),
				gradeMapper, itemMapper, mock(AnswerViewMapper.class), mock(UserMapper.class), guard, publisher);

		SurveySchema essay = SurveySchema.builder()
			.id("essay")
			.type(SurveySchema.QuestionType.Textarea)
			.attribute(SurveySchema.Attribute.builder().examScore(10.0).build())
			.build();
		SurveySchema schema = SurveySchema.builder().id("root").type(SurveySchema.QuestionType.Survey)
			.children(List.of(essay)).build();

		Answer draft = new Answer();
		draft.setId("a-draft");
		draft.setTempSave(0);
		draft.setSurvey(schema);
		when(answerMapper.selectById("a-draft")).thenReturn(draft);
		AnswerGradeRequest draftReq = new AnswerGradeRequest();
		draftReq.setAnswerId("a-draft");
		assertThrows(ValidationException.class, () -> service.submit(draftReq));

		Answer answer = new Answer();
		answer.setId("a1");
		answer.setProjectId("p1");
		answer.setTempSave(1);
		answer.setGradeStatus(AnswerGradeServiceImpl.GRADE_PENDING);
		answer.setSurvey(schema);
		answer.setAnswer(new LinkedHashMap<>(Map.of("essay", "回答")));
		when(answerMapper.selectById("a1")).thenReturn(answer);

		AnswerGradeRequest over = new AnswerGradeRequest();
		over.setAnswerId("a1");
		AnswerGradeRequest.Item bad = new AnswerGradeRequest.Item();
		bad.setQuestionId("essay");
		bad.setScore(15.0);
		over.setItems(List.of(bad));
		when(gradeMapper.selectList(any())).thenReturn(Collections.emptyList());
		assertThrows(ValidationException.class, () -> service.submit(over));

		AnswerGrade savedGrade = new AnswerGrade();
		savedGrade.setId("g1");
		savedGrade.setAnswerId("a1");
		savedGrade.setQuestionId("essay");
		savedGrade.setScore(8.0);
		savedGrade.setSource("manual");
		when(gradeMapper.selectList(any())).thenReturn(Collections.emptyList(), List.of(savedGrade));

		AnswerGradeRequest ok = new AnswerGradeRequest();
		ok.setAnswerId("a1");
		ok.setSubmit(true);
		AnswerGradeRequest.Item item = new AnswerGradeRequest.Item();
		item.setQuestionId("essay");
		item.setScore(8.0);
		ok.setItems(List.of(item));
		service.submit(ok);
		assertEquals(AnswerGradeServiceImpl.GRADE_GRADED, answer.getGradeStatus());
		assertEquals(8.0, answer.getExamScore());

		when(gradeMapper.selectList(any())).thenReturn(Collections.emptyList());
		service.reset("a1", List.of("essay"));
		assertEquals(AnswerGradeServiceImpl.GRADE_PENDING, answer.getGradeStatus());
		assertEquals(0.0, answer.getExamScore());
	}

}
