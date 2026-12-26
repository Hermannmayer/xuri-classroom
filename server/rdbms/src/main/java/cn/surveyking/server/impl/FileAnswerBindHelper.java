// 答卷附件合法性校验、富文本预览图引用绑定与文件 ID 提取辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.service.FileRefService;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import org.apache.commons.lang3.StringUtils;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.BiPredicate;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class FileAnswerBindHelper {

	private FileAnswerBindHelper() {
	}

	static void validateAndBindAnswerFiles(String projectId, String answerId, SurveySchema survey,
			LinkedHashMap<String, Object> answer, LinkedHashMap<String, Object> previousAnswer,
			int defaultMaxFileCount, Pattern previewPattern,
			Function<SurveySchema, SurveySchema.Attribute> getUploadAttribute,
			Function<Collection<String>, List<File>> listByIds,
			BiPredicate<File, LambdaUpdateWrapper<File>> updateFile, FileRefService fileRefService,
			BiConsumer<SurveySchema, List<SurveySchema>> collectFileQuestions) {
		if (survey == null || answer == null || StringUtils.isBlank(projectId) || StringUtils.isBlank(answerId)) {
			return;
		}
		SchemaHelper.flatSurveySchema(survey)
			.stream()
			.filter(schema -> SurveySchema.QuestionType.Upload.equals(schema.getType())
					|| SurveySchema.QuestionType.Signature.equals(schema.getType()))
			.forEach(schema -> validateAndBindQuestionFiles(projectId, answerId, schema, answer, previousAnswer,
					defaultMaxFileCount, getUploadAttribute, listByIds, updateFile));
		SchemaHelper.flatSurveySchema(survey)
			.stream()
			.filter(schema -> SurveySchema.QuestionType.RichText.equals(schema.getType()))
			.forEach(schema -> bindRichTextAnswerFiles(answerId, schema, answer.get(schema.getId()), previewPattern,
					listByIds, fileRefService));
		List<SurveySchema> fileQuestions = new ArrayList<>();
		collectFileQuestions.accept(survey, fileQuestions);
		fileQuestions.stream()
			.filter(schema -> schema.getAttribute() != null && "upload".equals(schema.getAttribute().getAnswerMode()))
			.forEach(schema -> validateAndBindQuestionFiles(projectId, answerId, schema, answer, previousAnswer,
					defaultMaxFileCount, getUploadAttribute, listByIds, updateFile));
	}

	private static void bindRichTextAnswerFiles(String answerId, SurveySchema schema, Object value,
			Pattern previewPattern, Function<Collection<String>, List<File>> listByIds, FileRefService fileRefService) {
		Set<String> fileIds = new LinkedHashSet<>();
		collectPreviewIds(value, fileIds, previewPattern);
		if (fileIds.isEmpty()) {
			return;
		}
		for (File file : listByIds.apply(fileIds)) {
			if (!Objects.equals(file.getStorageType(), StorageTypeEnum.QUESTION_IMAGE.getType())
					|| !Objects.equals(file.getQuestionId(), schema.getId())) {
				continue;
			}
			fileRefService.bind(file.getId(), "answer", answerId, schema.getId());
		}
	}

	private static void collectPreviewIds(Object value, Set<String> fileIds, Pattern previewPattern) {
		if (value instanceof CharSequence text) {
			Matcher matcher = previewPattern.matcher(text);
			while (matcher.find()) {
				fileIds.add(matcher.group(1));
			}
			return;
		}
		if (value instanceof Map<?, ?> map) {
			map.values().forEach(item -> collectPreviewIds(item, fileIds, previewPattern));
			return;
		}
		if (value instanceof Collection<?> items) {
			items.forEach(item -> collectPreviewIds(item, fileIds, previewPattern));
		}
	}

	private static void validateAndBindQuestionFiles(String projectId, String answerId, SurveySchema schema,
			LinkedHashMap<String, Object> answer, LinkedHashMap<String, Object> previousAnswer,
			int defaultMaxFileCount, Function<SurveySchema, SurveySchema.Attribute> getUploadAttribute,
			Function<Collection<String>, List<File>> listByIds,
			BiPredicate<File, LambdaUpdateWrapper<File>> updateFile) {
		List<String> fileIds = extractFileIds(answer.get(schema.getId()));
		if (fileIds.isEmpty()) {
			return;
		}
		int maxFileCount = Optional.ofNullable(getUploadAttribute.apply(schema).getMaxFileCount())
			.filter(count -> count > 0)
			.orElse(defaultMaxFileCount);
		if (fileIds.size() > maxFileCount) {
			throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
		Set<String> distinctIds = new LinkedHashSet<>(fileIds);
		List<File> files = listByIds.apply(distinctIds);
		if (files.size() != distinctIds.size()) {
			throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
		Set<String> previousIds = new HashSet<>(
				extractFileIds(previousAnswer == null ? null : previousAnswer.get(schema.getId())));
		for (File file : files) {
			boolean currentContext = projectId.equals(file.getProjectId())
					&& schema.getId().equals(file.getQuestionId());
			boolean migratableLegacyFile = StringUtils.isBlank(file.getProjectId())
					&& StringUtils.isBlank(file.getQuestionId()) && previousIds.contains(file.getId());
			if ((!currentContext && !migratableLegacyFile)
					|| !Objects.equals(file.getStorageType(), StorageTypeEnum.ANSWER_ATTACHMENT.getType())
					|| (StringUtils.isNotBlank(file.getAnswerId()) && !answerId.equals(file.getAnswerId()))) {
				throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
			}
			File update = new File().setProjectId(projectId).setQuestionId(schema.getId()).setAnswerId(answerId);
			boolean updated = updateFile.test(update,
					Wrappers.<File>lambdaUpdate()
						.eq(File::getId, file.getId())
						.and(wrapper -> wrapper.isNull(File::getAnswerId).or().eq(File::getAnswerId, answerId)));
			if (!updated) {
				throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
			}
		}
	}

	static List<String> extractFileIds(Object questionValue) {
		if (!(questionValue instanceof Map)) {
			return Collections.emptyList();
		}
		List<String> result = new ArrayList<>();
		((Map<?, ?>) questionValue).values().forEach(value -> {
			if (value instanceof Collection) {
				((Collection<?>) value).stream().filter(Objects::nonNull).map(Object::toString).forEach(result::add);
			}
			else if (value != null) {
				result.add(value.toString());
			}
		});
		return result;
	}

}
