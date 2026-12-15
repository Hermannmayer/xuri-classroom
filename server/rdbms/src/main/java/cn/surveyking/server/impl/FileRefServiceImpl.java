package cn.surveyking.server.impl;

import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.domain.dto.FileRefView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.FileRef;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.Template;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.FileRefMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.TemplateMapper;
import cn.surveyking.server.service.FileRefService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
@Transactional(rollbackFor = Exception.class)
@RequiredArgsConstructor
public class FileRefServiceImpl implements FileRefService {

	private static final Pattern PREVIEW = Pattern.compile("/api/public/preview/([A-Za-z0-9_-]{1,64})");

	private static final String OWNER_PROJECT = "project";

	private static final String OWNER_REPO = "repo";

	private static final String OWNER_ANSWER = "answer";

	private static final String OWNER_COURSE = "course";

	private static final String PROJECT_DELETED = "考试（已删除）";

	private static final String REPO_DELETED = "题库（已删除）";

	private static final String ANSWER_DELETED = "答卷（已删除）";

	private static final int SHORT_ID_LENGTH = 8;

	private static final Set<String> OWNER_TYPES = Set.of(OWNER_PROJECT, OWNER_REPO, OWNER_ANSWER, OWNER_COURSE);

	private final FileRefMapper fileRefMapper;

	private final ProjectMapper projectMapper;

	private final RepoMapper repoMapper;

	private final AnswerMapper answerMapper;

	private final TemplateMapper templateMapper;

	@Override
	public void bind(String fileId, String ownerType, String ownerId, String questionId) {
		if (!StringUtils.hasText(fileId) || !StringUtils.hasText(ownerType) || !StringUtils.hasText(ownerId)) {
			return;
		}
		if (!OWNER_TYPES.contains(ownerType)) {
			throw new IllegalArgumentException("ownerType 只能是 project、repo、answer 或 course");
		}
		long exists = fileRefMapper.selectCount(Wrappers.<FileRef>lambdaQuery().eq(FileRef::getFileId, fileId)
				.eq(FileRef::getOwnerType, ownerType).eq(FileRef::getOwnerId, ownerId));
		if (exists > 0) {
			return;
		}
		FileRef ref = new FileRef().setFileId(fileId).setOwnerType(ownerType).setOwnerId(ownerId)
				.setQuestionId(questionId);
		try {
			fileRefMapper.insert(ref);
		}
		catch (DuplicateKeyException ignored) {

		}
	}

	@Override
	public void bindAll(Collection<String> fileIds, String ownerType, String ownerId) {
		if (fileIds == null) {
			return;
		}
		fileIds.stream().filter(StringUtils::hasText).distinct()
				.forEach(fileId -> bind(fileId, ownerType, ownerId, null));
	}

	@Override
	public Set<String> listFileIds(String ownerType, String ownerId) {
		if (!StringUtils.hasText(ownerType) || !StringUtils.hasText(ownerId)) {
			return Collections.emptySet();
		}
		return fileRefMapper
				.selectList(Wrappers.<FileRef>lambdaQuery().eq(FileRef::getOwnerType, ownerType)
						.eq(FileRef::getOwnerId, ownerId))
				.stream().map(FileRef::getFileId).filter(StringUtils::hasText)
				.collect(java.util.stream.Collectors.toCollection(LinkedHashSet::new));
	}

	@Override
	public Set<String> deleteByOwner(String ownerType, String ownerId) {
		Set<String> fileIds = listFileIds(ownerType, ownerId);
		if (fileIds.isEmpty()) {
			return fileIds;
		}
		fileRefMapper.delete(Wrappers.<FileRef>lambdaQuery().eq(FileRef::getOwnerType, ownerType)
				.eq(FileRef::getOwnerId, ownerId));
		return fileIds;
	}

	@Override
	public void deleteByFile(String fileId) {
		if (StringUtils.hasText(fileId)) {
			fileRefMapper.delete(Wrappers.<FileRef>lambdaQuery().eq(FileRef::getFileId, fileId));
		}
	}

	@Override
	public void syncHtml(String ownerType, String ownerId, String html) {
		if (!StringUtils.hasText(html) || !StringUtils.hasText(ownerType) || !StringUtils.hasText(ownerId)) {
			return;
		}
		Matcher matcher = PREVIEW.matcher(html);
		while (matcher.find()) {
			bind(matcher.group(1), ownerType, ownerId, null);
		}
	}

	@Override
	public Set<String> replaceHtml(String ownerType, String ownerId, String html) {
		Set<String> next = new LinkedHashSet<>();
		if (StringUtils.hasText(html)) {
			Matcher matcher = PREVIEW.matcher(html);
			while (matcher.find()) {
				next.add(matcher.group(1));
			}
		}
		Set<String> existing = listFileIds(ownerType, ownerId);
		Set<String> removed = new LinkedHashSet<>(existing);
		removed.removeAll(next);
		if (removed.isEmpty() && next.size() == existing.size()) {
			return removed;
		}
		if (next.isEmpty()) {
			fileRefMapper.delete(Wrappers.<FileRef>lambdaQuery().eq(FileRef::getOwnerType, ownerType)
					.eq(FileRef::getOwnerId, ownerId));
		}
		else {
			fileRefMapper.delete(Wrappers.<FileRef>lambdaQuery().eq(FileRef::getOwnerType, ownerType)
					.eq(FileRef::getOwnerId, ownerId).notIn(FileRef::getFileId, next));
		}
		next.forEach(fileId -> bind(fileId, ownerType, ownerId, null));
		return removed;
	}

	@Override
	public long countByFile(String fileId) {
		if (!StringUtils.hasText(fileId)) {
			return 0;
		}
		return fileRefMapper.selectCount(Wrappers.<FileRef>lambdaQuery().eq(FileRef::getFileId, fileId));
	}

	@Override
	public List<FileRefView> listRefs(String fileId) {
		if (!StringUtils.hasText(fileId)) {
			return Collections.emptyList();
		}
		List<FileRef> refs = fileRefMapper.selectList(Wrappers.<FileRef>lambdaQuery()
				.eq(FileRef::getFileId, fileId).orderByDesc(FileRef::getCreateAt));
		if (refs.isEmpty()) {
			return Collections.emptyList();
		}
		Set<String> projectIds = new LinkedHashSet<>();
		Set<String> repoIds = new LinkedHashSet<>();
		Set<String> templateIds = new LinkedHashSet<>();
		Set<String> answerIds = new LinkedHashSet<>();
		for (FileRef ref : refs) {
			String ownerType = ref.getOwnerType() == null ? "" : ref.getOwnerType().trim();
			if (OWNER_PROJECT.equals(ownerType) && StringUtils.hasText(ref.getOwnerId())) {
				projectIds.add(ref.getOwnerId());
			}
			else if (OWNER_REPO.equals(ownerType)) {
				if (StringUtils.hasText(ref.getOwnerId())) {
					repoIds.add(ref.getOwnerId());
				}
				if (StringUtils.hasText(ref.getQuestionId())) {
					templateIds.add(ref.getQuestionId());
				}
			}
			else if (OWNER_ANSWER.equals(ownerType) && StringUtils.hasText(ref.getOwnerId())) {
				answerIds.add(ref.getOwnerId());
			}
		}
		Map<String, Project> projectMap = projectIds.isEmpty() ? Collections.emptyMap()
				: projectMapper.selectBatchIds(projectIds).stream()
						.collect(Collectors.toMap(Project::getId, Function.identity(), (a, b) -> a));
		Map<String, Repo> repoMap = repoIds.isEmpty() ? Collections.emptyMap()
				: repoMapper.selectBatchIds(repoIds).stream()
						.collect(Collectors.toMap(Repo::getId, Function.identity(), (a, b) -> a));
		Map<String, Template> templateMap = templateIds.isEmpty() ? Collections.emptyMap()
				: templateMapper.selectBatchIds(templateIds).stream()
						.collect(Collectors.toMap(Template::getId, Function.identity(), (a, b) -> a));
		Map<String, Answer> answerMap = answerIds.isEmpty() ? Collections.emptyMap()
				: answerMapper.selectBatchIds(answerIds).stream()
						.collect(Collectors.toMap(Answer::getId, Function.identity(), (a, b) -> a));
		return refs.stream().map(ref -> toView(ref, projectMap, repoMap, templateMap, answerMap)).toList();
	}

	private FileRefView toView(FileRef ref, Map<String, Project> projectMap, Map<String, Repo> repoMap,
			Map<String, Template> templateMap, Map<String, Answer> answerMap) {
		FileRefView view = new FileRefView();
		view.setOwnerType(ref.getOwnerType());
		view.setOwnerId(ref.getOwnerId());
		view.setQuestionId(ref.getQuestionId());
		view.setCreateAt(ref.getCreateAt());
		String ownerType = ref.getOwnerType() == null ? "" : ref.getOwnerType().trim();
		if (OWNER_PROJECT.equals(ownerType)) {
			Project project = projectMap.get(ref.getOwnerId());
			if (project == null) {
				view.setName(PROJECT_DELETED);
			}
			else {
				view.setExists(true);
				view.setName(project.getName());
				view.setQuestionTitle(titleOf(project.getSurvey(), ref.getQuestionId()));
			}
		}
		else if (OWNER_REPO.equals(ownerType)) {
			Repo repo = repoMap.get(ref.getOwnerId());
			if (repo == null) {
				view.setName(REPO_DELETED);
			}
			else {
				view.setExists(true);
				view.setName(repo.getName());
				if (StringUtils.hasText(ref.getQuestionId())) {
					Template template = templateMap.get(ref.getQuestionId());
					if (template != null) {
						view.setQuestionTitle(template.getName());
					}
				}
			}
		}
		else if (OWNER_ANSWER.equals(ownerType)) {
			Answer answer = answerMap.get(ref.getOwnerId());
			if (answer == null) {
				view.setName(ANSWER_DELETED);
			}
			else {
				view.setExists(true);
				view.setName(StringUtils.hasText(answer.getAnswererName()) ? answer.getAnswererName()
						: shortId(ref.getOwnerId()));
				view.setQuestionTitle(titleOf(answer.getSurvey(), ref.getQuestionId()));
			}
		}
		else {
			view.setName(ownerType);
		}
		return view;
	}

	private static String shortId(String id) {
		String value = id == null ? "" : id.trim();
		return value.length() > SHORT_ID_LENGTH ? value.substring(0, SHORT_ID_LENGTH) : value;
	}

	private static String titleOf(SurveySchema schema, String questionId) {
		if (schema == null || !StringUtils.hasText(questionId)) {
			return null;
		}
		SurveySchema matched = findQuestion(schema, questionId);
		return matched == null ? null : StringUtils.hasText(matched.getTitle()) ? matched.getTitle() : null;
	}

	private static SurveySchema findQuestion(SurveySchema schema, String questionId) {
		if (schema == null) {
			return null;
		}
		if (questionId.equals(schema.getId())) {
			return schema;
		}
		if (schema.getChildren() != null) {
			for (SurveySchema child : schema.getChildren()) {
				SurveySchema hit = findQuestion(child, questionId);
				if (hit != null) {
					return hit;
				}
			}
		}
		return null;
	}

}
