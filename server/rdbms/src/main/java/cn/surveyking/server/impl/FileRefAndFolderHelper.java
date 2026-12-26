// 文件引用检查、回收站时间边界解析、目录写权限判定与列表视图元数据回填辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.FileView;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.ClassResource;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.domain.model.FileShare;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ClassResourceMapper;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.FileShareMapper;
import cn.surveyking.server.service.ClassService;
import cn.surveyking.server.service.FileRefService;
import cn.surveyking.server.storage.StorageProperties;
import cn.surveyking.server.storage.StorageService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import jakarta.validation.ValidationException;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.util.CollectionUtils;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.Predicate;

@Slf4j
final class FileRefAndFolderHelper {

	private FileRefAndFolderHelper() {
	}

	static void assertNoActiveRefs(File file, FileRefService fileRefService,
			ClassResourceMapper classResourceMapper) {
		List<String> sources = new ArrayList<>();
		for (var ref : fileRefService.listRefs(file.getId())) {
			if (ref.isExists()) {
				sources.add(ref.getOwnerType() + ":" + StringUtils.defaultIfBlank(ref.getName(), ref.getOwnerId()));
			}
		}
		long classRefs = classResourceMapper == null ? 0
				: classResourceMapper.selectCount(Wrappers.<ClassResource>lambdaQuery()
				.eq(ClassResource::getResourceType, ClassResource.TYPE_FILE)
				.eq(ClassResource::getResourceId, file.getId()));
		if (classRefs > 0) {
			sources.add("class:" + classRefs + " 个班级资料");
		}
		if (!sources.isEmpty()) {
			throw new ValidationException("文件仍被引用，无法彻底删除：" + String.join("；", sources));
		}
	}

	static void purgeRow(File file, FileMapper fileMapper, FileRefService fileRefService,
			FileShareMapper fileShareMapper, StorageService storageService,
			Predicate<File> shouldSkipPhysicalDelete, Function<File, String> platformOf) {
		List<String> paths = new ArrayList<>(2);
		if (StringUtils.isNotBlank(file.getFilePath())) {
			paths.add(file.getFilePath());
		}
		if (StringUtils.isNotBlank(file.getThumbFilePath())) {
			paths.add(file.getThumbFilePath());
		}
		Set<String> referenced = paths.isEmpty() ? Collections.emptySet()
				: fileMapper.selectReferencedPaths(paths, Collections.singletonList(file.getId()));
		if (!shouldSkipPhysicalDelete.test(file)) {
			deleteUnreferencedBlobs(paths, referenced, platformOf.apply(file), storageService);
		}
		fileRefService.deleteByFile(file.getId());
		fileShareMapper.delete(Wrappers.<FileShare>lambdaQuery().eq(FileShare::getFileId, file.getId()));
		fileMapper.deletePhysically(file.getId());
	}

	static void trashBatch(List<File> files, String originManaged, Consumer<String> softDelete) {
		if (CollectionUtils.isEmpty(files)) {
			return;
		}
		List<String> trashed = new ArrayList<>();
		for (File file : files) {
			if (originManaged.equals(file.getOrigin())) {
				continue;
			}
			softDelete.accept(file.getId());
			trashed.add(file.getId() + ":" + file.getOriginalName());
		}
		if (!trashed.isEmpty()) {
			log.info("引用消失，文件进回收站 {} 个：{}", trashed.size(), trashed);
		}
	}

	static List<String> batchTrashIds(Collection<String> fileIds, StorageProperties storageProperties) {
		if (CollectionUtils.isEmpty(fileIds)) {
			return Collections.emptyList();
		}
		List<String> ids = fileIds.stream().filter(StringUtils::isNotBlank).map(String::trim).distinct().toList();
		if (ids.size() > storageProperties.getMaxListIds()) {
			throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
		return ids;
	}

	static Date parseTrashBound(String text, boolean upper, DateTimeFormatter format, ZoneId zone) {
		String value = StringUtils.trimToNull(text);
		if (value == null) {
			return null;
		}
		String normalized = value.replace('T', ' ');
		if (normalized.length() > 19) {
			normalized = normalized.substring(0, 19);
		}
		boolean dateOnly = normalized.length() == 10;
		LocalDateTime time;
		try {
			if (dateOnly) {
				time = LocalDate.parse(normalized).atStartOfDay();
			}
			else {
				time = LocalDateTime.parse(normalized.length() == 16 ? normalized + ":00" : normalized, format);
			}
		}
		catch (DateTimeParseException e) {
			throw new ValidationException("进回收站时间格式不正确：" + value);
		}
		if (upper && dateOnly) {
			time = time.plusDays(1).minusSeconds(1);
		}
		return Date.from(time.atZone(zone).toInstant());
	}

	static void deleteUnreferencedBlobs(List<String> paths, Set<String> referenced, String platform,
			StorageService storageService) {
		for (String path : paths) {
			if (!referenced.contains(path)) {
				storageService.deleteFile(platform, path);
			}
		}
	}

	static boolean isWritableFolder(FileFolder folder, FileFolderMapper fileFolderMapper,
			Predicate<FileFolder> isExternalReadOnlyFolder, ClassService classService) {
		if (folder == null || isExternalReadOnlyFolder.test(folder)) {
			return false;
		}
		String ownerType = folder.getOwnerType();
		if ("system".equals(ownerType)) {
			return SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE);
		}
		if ("biz".equals(ownerType)) {
			if (SecurityContextUtils.isAdmin() || SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
				return true;
			}
			String name = folder.getName();
			if (StringUtils.isNotBlank(folder.getParentId()) && (SecurityContextUtils.hasAuthority("course:manage")
					|| SecurityContextUtils.hasAuthority("course:vod:manage"))) {
				FileFolder parent = fileFolderMapper.selectById(folder.getParentId());
				if (parent != null && ("课程".equals(parent.getName()) || "course".equalsIgnoreCase(parent.getOwnerId())
						|| (name != null && name.contains("课程")))) {
					return true;
				}
			}
			return "course".equalsIgnoreCase(folder.getOwnerId())
					&& (SecurityContextUtils.hasAuthority("course:manage")
							|| SecurityContextUtils.hasAuthority("course:vod:manage"));
		}
		if ("dept".equals(ownerType)) {
			return StringUtils.isNotBlank(folder.getOwnerId()) && canManageClassFolder(folder.getOwnerId(), classService);
		}
		return "user".equals(ownerType) && Objects.equals(folder.getOwnerId(), SecurityContextUtils.getUserId());
	}

	static boolean canManageClassFolder(String classId, ClassService classService) {
		if (SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			return true;
		}
		try {
			classService.assertManage(classId);
			return true;
		}
		catch (RuntimeException ex) {
			return false;
		}
	}

	static void fillRefCount(List<FileView> views, FileMapper fileMapper) {
		if (CollectionUtils.isEmpty(views)) {
			return;
		}
		List<String> ids = views.stream().map(FileView::getId).filter(StringUtils::isNotBlank).toList();
		if (ids.isEmpty()) {
			return;
		}
		Map<String, Long> counts = new HashMap<>();
		for (Map<String, Object> row : fileMapper.selectRefCounts(ids)) {
			Object fileId = row.get("fileId");
			Object refCount = row.get("refCount");
			if (fileId != null && refCount instanceof Number number) {
				counts.put(fileId.toString(), number.longValue());
			}
		}
		views.forEach(view -> view.setRefCount(counts.getOrDefault(view.getId(), 0L)));
	}

	static void fillAnswerOwner(List<FileView> views, AnswerMapper answerMapper, String anonymousAnswerer) {
		if (CollectionUtils.isEmpty(views)) {
			return;
		}
		List<String> answerIds = views.stream()
			.map(FileView::getAnswerId)
			.filter(StringUtils::isNotBlank)
			.distinct()
			.toList();
		if (answerIds.isEmpty()) {
			return;
		}
		Map<String, Map<String, Object>> owners = new HashMap<>();
		for (Map<String, Object> row : answerMapper.selectMaps(Wrappers.<Answer>query()
			.select("id", "answerer_name", "create_at", "is_anonymous",
					"(select s.name from t_project_session s where s.id = t_answer.session_id) as session_name")
			.in("id", answerIds))) {
			if (row.get("id") != null) {
				owners.put(String.valueOf(row.get("id")), row);
			}
		}
		views.forEach(view -> {
			Map<String, Object> row = StringUtils.isBlank(view.getAnswerId()) ? null : owners.get(view.getAnswerId());
			if (row == null) {
				return;
			}
			Object anonymous = row.get("is_anonymous");
			boolean hidden = anonymous instanceof Boolean flag ? flag
					: anonymous != null && ((Number) anonymous).intValue() == 1;
			Object answererName = row.get("answerer_name");
			view.setAnswererName(
					hidden ? anonymousAnswerer : (answererName == null ? null : String.valueOf(answererName)));
			Object createAt = row.get("create_at");
			view.setAnswerCreateAt(createAt instanceof Date date ? date : null);
			Object sessionName = row.get("session_name");
			view.setSessionName(sessionName == null ? null : String.valueOf(sessionName));
		});
	}

}
