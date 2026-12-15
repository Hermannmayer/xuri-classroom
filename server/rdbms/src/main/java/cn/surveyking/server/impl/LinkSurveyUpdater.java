package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ProjectPartnerTypeEnum;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.ProjectPartner;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.ProjectPartnerMapper;
import cn.surveyking.server.core.uitls.SchemaHelper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Component;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.util.Arrays;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;









@Component
@RequiredArgsConstructor
@Slf4j
public class LinkSurveyUpdater {

	private final AnswerMapper answerMapper;

	private final ProjectMapper projectMapper;

	private final ProjectPartnerMapper projectPartnerMapper;

	private final AnswerItemProjector answerItemProjector;

	/** 更新原始问卷答案 */
	public void updateLinkSurveyAnswer(Answer answer, ProjectView project) {
		if (answer == null || answer.getAnswer() == null || project == null || project.getSurvey() == null) {
			return;
		}
		Project sourceProject = StringUtils.hasText(project.getId()) ? projectMapper.selectById(project.getId()) : null;
		String sourceOwner = sourceProject == null ? null : sourceProject.getCreateBy();

		SchemaHelper.flatSurveySchema(project.getSurvey()).stream()
				.filter(qSchema -> !CollectionUtils.isEmpty(qSchema.getChildren())
						&& !CollectionUtils.isEmpty(qSchema.getChildren().get(0).getLinkSurveys()))
				.forEach(qSchemaHasLinkSurvey -> {
					Object rawQValue = answer.getAnswer().get(qSchemaHasLinkSurvey.getId());
					if (!(rawQValue instanceof Map)) {
						return;
					}
					Map<?, ?> qValue = (Map<?, ?>) rawQValue;
					SurveySchema optionSchemaHasLinkAttr = qSchemaHasLinkSurvey.getChildren().get(0);
					optionSchemaHasLinkAttr.getLinkSurveys().forEach(linkSurvey -> {
						if (linkSurvey == null || !Boolean.TRUE.equals(linkSurvey.getEnableUpdate())
								|| !StringUtils.hasText(linkSurvey.getLinkSurveyId())) {
							return;
						}
						if (!isTargetProjectAuthorized(sourceOwner, linkSurvey.getLinkSurveyId())) {
							log.warn("跳过未授权的关联问卷回写: sourceProjectId={}, targetProjectId={}", project.getId(),
									linkSurvey.getLinkSurveyId());
							return;
						}
						Object optionValue = qValue.get(optionSchemaHasLinkAttr.getId());
						if (optionValue == null) {
							return;
						}
						String rawLike = SchemaHelper.buildLinkLikeCondition(linkSurvey, optionValue);
						if (!StringUtils.hasText(rawLike)) {
							return;
						}
						String escapedLike = rawLike.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
						Answer linkedAnswer = answerMapper.selectOne(Wrappers.<Answer>lambdaQuery()
								.eq(Answer::getProjectId, linkSurvey.getLinkSurveyId())
								.eq(Answer::getTempSave, 1)
								.apply("answer LIKE {0}", "%" + escapedLike + "%")
								.orderByDesc(Answer::getCreateAt).last("limit 1"));
						if (linkedAnswer != null) {
							if (linkedAnswer.getAnswer() == null) {
								linkedAnswer.setAnswer(new LinkedHashMap<>());
							}
							if (linkSurvey.getLinkFields() != null) {
								for (SurveySchema.LinkField linkField : linkSurvey.getLinkFields()) {
									if (linkField == null) {
										continue;
									}
									SchemaHelper.setQuestionValue(linkedAnswer.getAnswer(),
											linkField.getLinkQuestionId(), linkField.getLinkOptionId(),
											SchemaHelper.getQuestionValue(answer.getAnswer(),
													linkField.getFillQuestionId(), linkField.getFillOptionId()));
								}
							}
							answerMapper.updateById(linkedAnswer);
							rebuildItemsQuietly(linkedAnswer);
						}
						else {
							Answer addAnswer = new Answer();
							BeanUtils.copyProperties(answer, addAnswer, "id", "examScore", "examInfo", "answer",
									"projectId", "itemsSynced", "survey", "gradeStatus", "gradedBy", "gradedAt");
							addAnswer.setId(UUID.randomUUID().toString());
							addAnswer.setProjectId(linkSurvey.getLinkSurveyId());
							addAnswer.setItemsSynced(0);
							addAnswer.setCreateAt(new Date());
							LinkedHashMap<String, Object> addAnswerMap = new LinkedHashMap<>();
							addAnswer.setAnswer(addAnswerMap);
							SchemaHelper.setQuestionValue(addAnswerMap, linkSurvey.getLinkQuestionId(),
									linkSurvey.getLinkOptionId(), optionValue);
							if (linkSurvey.getLinkFields() != null) {
								for (SurveySchema.LinkField linkField : linkSurvey.getLinkFields()) {
									if (linkField == null) {
										continue;
									}
									SchemaHelper.setQuestionValue(addAnswerMap, linkField.getLinkQuestionId(),
											linkField.getLinkOptionId(),
											SchemaHelper.getQuestionValue(answer.getAnswer(),
													linkField.getFillQuestionId(), linkField.getFillOptionId()));
								}
							}
							answerMapper.insert(addAnswer);
							rebuildItemsQuietly(addAnswer);
						}
					});
				});
	}

	/** 校验目标关联问卷归属/协作权限：源问卷创建者必须拥有目标问卷或为其协作者 */
	private boolean isTargetProjectAuthorized(String sourceOwner, String targetProjectId) {
		if (!StringUtils.hasText(sourceOwner) || !StringUtils.hasText(targetProjectId)) {
			return false;
		}
		Project target = projectMapper.selectById(targetProjectId);
		if (target == null) {
			return false;
		}
		if (Objects.equals(sourceOwner, target.getCreateBy())) {
			return true;
		}
		return projectPartnerMapper.selectCount(Wrappers.<ProjectPartner>lambdaQuery()
				.eq(ProjectPartner::getProjectId, targetProjectId)
				.eq(ProjectPartner::getUserId, sourceOwner)
				.in(ProjectPartner::getType,
						Arrays.asList(ProjectPartnerTypeEnum.OWNER.getType(),
								ProjectPartnerTypeEnum.COLLABORATOR.getType()))) > 0;
	}

	private void rebuildItemsQuietly(Answer targetAnswer) {
		try {
			answerItemProjector.rebuild(targetAnswer);
		}
		catch (Exception e) {
			log.warn("关联问卷回写后重建答卷明细失败: answerId={}",
					targetAnswer == null ? null : targetAnswer.getId(), e);
		}
	}

}
