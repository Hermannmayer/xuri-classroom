package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.DeptView;
import cn.surveyking.server.domain.dto.FileQuery;
import cn.surveyking.server.domain.dto.FlatSurveySchemaByType;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.UserInfo;
import cn.surveyking.server.service.DeptService;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.ArrayList;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;







@Component
@RequiredArgsConstructor
public class AnswerSchemaDecorator {

	private final UserService userService;

	private final DeptService deptService;

	private final FileService fileService;

	private final AnswerAssembler answerAssembler;

	public FlatSurveySchemaByType parseSurveySchemaByType(SurveySchema schema) {
		FlatSurveySchemaByType schemaByType = new FlatSurveySchemaByType();
		List<SurveySchema> schemaDataTypes = SchemaHelper.flatSurveySchema(schema);
		schemaByType.setSchemaDataTypes(schemaDataTypes);
		schemaByType.setUserQuestions(parseSurveySchemaByType(schemaDataTypes, SurveySchema.QuestionType.User));
		schemaByType.setDeptQuestions(parseSurveySchemaByType(schemaDataTypes, SurveySchema.QuestionType.Dept));
		schemaByType.setFileQuestions(parseSurveySchemaByType(schemaDataTypes, SurveySchema.QuestionType.Signature));
		schemaByType.getFileQuestions()
				.addAll((parseSurveySchemaByType(schemaDataTypes, SurveySchema.QuestionType.Upload)));
		return schemaByType;
	}

	private List<SurveySchema> parseSurveySchemaByType(List<SurveySchema> flattedSurveySchema,
			SurveySchema.QuestionType questionType) {
		return flattedSurveySchema.stream().filter(x -> x.getType() == questionType).collect(Collectors.toList());
	}

	public void setAnswerExtraInfo(AnswerView view, FlatSurveySchemaByType schemaByType) {
		setAnswerTypeInfo(schemaByType.getDeptQuestions(), view);
		setAnswerTypeInfo(schemaByType.getFileQuestions(), view);
		setAnswerTypeInfo(schemaByType.getUserQuestions(), view);
		answerAssembler.setUserName(view);
	}

	/** 仅填充答卷人名称，跳过依赖 answer JSON 的题型装饰。 */
	public void setUserNameOnly(AnswerView view) {
		answerAssembler.setUserName(view);
	}

	private void setAnswerTypeInfo(List<SurveySchema> flatQuestionSchema, AnswerView view) {
		if (flatQuestionSchema == null || flatQuestionSchema.isEmpty()) {
			return;
		}
		LinkedHashMap<String, Object> answers = view.getAnswer();
		if (answers == null || answers.isEmpty()) {
			return;
		}
		SurveySchema.QuestionType questionType = flatQuestionSchema.get(0).getType();
		List<DeptView> allDepts = questionType == SurveySchema.QuestionType.Dept ? deptService.listDept(null) : null;
		Map<String, UserInfo> mergedUsers = new LinkedHashMap<>();
		if (questionType == SurveySchema.QuestionType.User && view.getUsers() != null) {
			for (UserInfo u : view.getUsers()) {
				if (u != null && u.getUserId() != null) {
					mergedUsers.put(u.getUserId(), u);
				}
			}
		}
		Map<String, DeptView> mergedDepts = new LinkedHashMap<>();
		if (questionType == SurveySchema.QuestionType.Dept && view.getDepts() != null) {
			for (DeptView d : view.getDepts()) {
				if (d != null && d.getId() != null) {
					mergedDepts.put(d.getId(), d);
				}
			}
		}
		flatQuestionSchema.forEach(question -> {
			String questionId = question.getId();
			Object option2value = answers.get(questionId);
			if (option2value instanceof Map) {
				((Map<?, ?>) option2value).values().stream().filter(Objects::nonNull).map(x -> {
					if (x instanceof List) {
						return ((List<?>) x).stream().filter(Objects::nonNull).map(Object::toString)
								.collect(Collectors.toList());
					}
					return Collections.singletonList(x.toString());
				}).filter(ids -> !ids.isEmpty()).collect(Collectors.toList()).forEach(ids -> {
					if (questionType == SurveySchema.QuestionType.User) {
						for (String userId : ids) {
							UserInfo loaded = userService.loadUserById(userId);
							if (loaded != null) {
								mergedUsers.putIfAbsent(userId, loaded.simpleMode());
							}
						}
					}
					else if (questionType == SurveySchema.QuestionType.Signature
							|| questionType == SurveySchema.QuestionType.Upload) {
						FileQuery query = new FileQuery();
						query.setType(StorageTypeEnum.ANSWER_ATTACHMENT.getType());
						query.setIds(ids);
						query.setProjectId(view.getProjectId());
						query.setQuestionId(questionId);

						view.getAttachment().addAll(fileService.listFiles(query));
					}
					else if (questionType == SurveySchema.QuestionType.Dept) {
						for (String id : ids) {
							DeptView found = allDepts == null ? null : allDepts.stream()
									.filter(x -> Objects.equals(x.getId(), id)).findFirst().orElse(null);
							if (found != null) {
								mergedDepts.putIfAbsent(id, found);
							}
						}
					}
				});
			}
		});
		if (questionType == SurveySchema.QuestionType.User && !mergedUsers.isEmpty()) {
			view.setUsers(new ArrayList<>(mergedUsers.values()));
		}
		else if (questionType == SurveySchema.QuestionType.Dept && !mergedDepts.isEmpty()) {
			view.setDepts(new ArrayList<>(mergedDepts.values()));
		}
	}

}
