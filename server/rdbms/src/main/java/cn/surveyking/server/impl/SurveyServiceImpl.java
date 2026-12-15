package cn.surveyking.server.impl;

import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.service.SurveyService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
























@Service
@Transactional
@RequiredArgsConstructor
public class SurveyServiceImpl implements SurveyService {

	private final ObjectProvider<PublicProjectLoader> publicProjectLoaderProvider;

	private final ObjectProvider<ProjectStatisticsService> projectStatisticsServiceProvider;

	private final ObjectProvider<PublicAnswerSubmitter> publicAnswerSubmitterProvider;

	private final ObjectProvider<ProjectAnswerValidator> projectAnswerValidatorProvider;

	private final ObjectProvider<PublicSurveyExtrasService> publicSurveyExtrasServiceProvider;

	@Override
	public PublicProjectView loadProject(ProjectQuery projectQuery) {
		return publicProjectLoaderProvider.getObject().loadProject(projectQuery);
	}

	@Override
	public PublicProjectView loadProjectOutline(ProjectQuery query) {
		return publicProjectLoaderProvider.getObject().loadProjectOutline(query);
	}

	@Override
	public PublicProjectView validateProjectOutline(ProjectQuery query) {
		return publicProjectLoaderProvider.getObject().validateProjectOutline(query);
	}

	@Override
	public SurveySchema loadPublicQuestion(PublicQuestionRequest request) {
		return publicProjectLoaderProvider.getObject().loadPublicQuestion(request);
	}

	@Override
	public List<SurveySchema> loadPublicQuestionsBatch(PublicQuestionRequest request) {
		return publicProjectLoaderProvider.getObject().loadPublicQuestionsBatch(request);
	}

	@Override
	public PublicStatisticsView statProject(ProjectQuery query) {
		return projectStatisticsServiceProvider.getObject().statProject(query);
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public PublicAnswerView saveAnswer(AnswerRequest request) {
		return publicAnswerSubmitterProvider.getObject().saveAnswer(request);
	}

	@Override
	public PublicProjectView validateProject(ProjectQuery query) {
		return publicProjectLoaderProvider.getObject().validateProject(query);
	}

	@Override
	public PublicExamResult loadExamResult(PublicExamRequest request) {
		return publicSurveyExtrasServiceProvider.getObject().loadExamResult(request);
	}

	@Override
	public void tempSaveAnswer(AnswerRequest request) {
		publicAnswerSubmitterProvider.getObject().tempSaveAnswer(request);
	}

	@Override
	public PublicLinkResult loadLinkResult(PublicLinkRequest request) {
		return publicSurveyExtrasServiceProvider.getObject().loadLinkResult(request);
	}

	@Override
	public List<PublicAttemptView> listPublicAttempts(PublicAttemptRequest request) {
		return publicSurveyExtrasServiceProvider.getObject().listPublicAttempts(request);
	}

	@Override
	public void validateProject(ProjectView project) {
		projectAnswerValidatorProvider.getObject().validateProject(project);
	}

}
