// 文件列表查询、导出归档与文件题引用同步辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.FileQuery;
import cn.surveyking.server.domain.dto.FileView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.UploadFileRequest;
import cn.surveyking.server.domain.mapper.FileViewMapper;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.service.FileRefService;
import cn.surveyking.server.storage.StorageProperties;
import cn.surveyking.server.storage.StorageService;
import com.baomidou.mybatisplus.core.toolkit.IdWorker;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import org.apache.commons.lang3.StringUtils;
import org.springframework.http.MediaType;
import org.springframework.util.CollectionUtils;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.BiFunction;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.Collectors;

import static cn.surveyking.server.core.constant.ErrorCode.FileUploadError;

final class FileArchiveAndExportHelper {

	private FileArchiveAndExportHelper() {
	}

	static List<FileView> listFiles(FileQuery query, Function<List<String>, List<String>> normalizeIds,
			FileMapper fileMapper, FileViewMapper fileViewMapper) {
		List<String> ids = normalizeIds.apply(query.getIds());
		var wrapper = Wrappers.<File>lambdaQuery().eq(query.getType() != null, File::getStorageType, query.getType());
		if (!ids.isEmpty()) {
			wrapper.in(File::getId, ids);
		}
		if (!SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			wrapper.eq(File::getCreateBy, SecurityContextUtils.getUserId());
		}
		List<File> files = fileMapper.selectList(wrapper);
		if (StringUtils.isNotBlank(query.getProjectId())) {
			files.removeIf(file -> StringUtils.isNotBlank(file.getProjectId())
					&& !query.getProjectId().equals(file.getProjectId()));
		}
		if (StringUtils.isNotBlank(query.getQuestionId())) {
			files.removeIf(file -> StringUtils.isNotBlank(file.getQuestionId())
					&& !query.getQuestionId().equals(file.getQuestionId()));
		}
		Map<String, File> filesById = files.stream().collect(Collectors.toMap(File::getId, file -> file));
		List<FileView> result = fileViewMapper.toView(files);
		result.forEach(view -> {
			File file = filesById.get(view.getId());
			view.setQuestionId(
					StringUtils.isNotBlank(file.getQuestionId()) ? file.getQuestionId() : query.getQuestionId());
		});
		return result;
	}

	static FileView archiveExport(String originalName, InputStream content, long size, String projectId,
			Function<String, String> validateOriginalFilename, Function<String, String> getFileNameByStrategy,
			FilePathBuilder pathBuilder, StorageProperties storageProperties, StorageService storageService,
			Function<String, MediaType> resolveMediaType, BiFunction<String, String, String> resolveFolderId,
			Consumer<File> save, FileRefService fileRefService, FileViewMapper fileViewMapper) {
		String safeName = validateOriginalFilename.apply(originalName);
		String fileName = getFileNameByStrategy.apply(safeName);
		String fileId = IdWorker.getIdStr();
		UploadFileRequest request = new UploadFileRequest();
		request.setFileType(AppConsts.FileType.EXPORT);
		request.setOwnerType("project");
		request.setOwnerId(projectId);
		String filePath = pathBuilder.build(request, fileId, fileName);
		String platform = storageProperties.getDefaultPlatform();
		try {
			storageService.uploadFile(platform, content, filePath);
		}
		catch (Exception e) {
			storageService.deleteFile(platform, filePath);
			throw new ErrorCodeException(FileUploadError);
		}
		File file = new File();
		file.setId(fileId);
		file.setStorageType(AppConsts.FileType.EXPORT);
		file.setOriginalName(safeName);
		file.setFileName(fileName);
		file.setFilePath(filePath);
		file.setMimeType(resolveMediaType.apply(safeName).toString());
		file.setStoragePlatform(platform);
		file.setOrigin("export");
		file.setFolderId(resolveFolderId.apply(null, "export"));
		file.setVisibility(0);
		file.setShared(0);
		file.setFileSize(size);
		file.setProjectId(projectId);
		save.accept(file);
		if (StringUtils.isNotBlank(projectId)) {
			fileRefService.bind(fileId, "project", projectId, null);
		}
		return fileViewMapper.toView(file);
	}

	static void syncFileQuestionRefs(String ownerType, String ownerId, SurveySchema survey, FileMapper fileMapper,
			Function<String, File> getById, FilePermissionEvaluator permissionEvaluator,
			FileRefService fileRefService) {
		if (survey == null || StringUtils.isBlank(ownerId)) {
			return;
		}
		List<SurveySchema> fileQuestions = new ArrayList<>();
		collectFileQuestions(survey, fileQuestions);
		List<String> bound = new ArrayList<>();
		String userId = SecurityContextUtils.getUserId();
		boolean canManage = SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE);
		for (SurveySchema question : fileQuestions) {
			SurveySchema.Attribute attribute = question.getAttribute();
			if (attribute == null || CollectionUtils.isEmpty(attribute.getFileIds())) {
				continue;
			}
			for (String fileId : attribute.getFileIds()) {
				if (StringUtils.isBlank(fileId)) {
					continue;
				}
				File file = getById.apply(fileId);
				if (file == null || !permissionEvaluator.canRead(file)) {
					continue;
				}
				fileRefService.bind(fileId, ownerType, ownerId, question.getId());
				if (canManage || Objects.equals(file.getCreateBy(), userId)
						|| Objects.equals(file.getVisibility(), 1)) {
					bound.add(fileId);
				}
			}
		}
		if (bound.isEmpty()) {
			return;
		}
		List<String> ids = bound.stream().distinct().toList();
		fileMapper.update(null,
				Wrappers.<File>lambdaUpdate().in(File::getId, ids).set(File::getVisibility, 1).set(File::getShared, 1));
	}

	static void collectFileQuestions(SurveySchema schema, List<SurveySchema> out) {
		if (schema == null) {
			return;
		}
		if (SurveySchema.QuestionType.File.equals(schema.getType())) {
			out.add(schema);
		}
		if (schema.getChildren() != null) {
			schema.getChildren().forEach(child -> collectFileQuestions(child, out));
		}
	}

	@FunctionalInterface
	interface FilePathBuilder {
		String build(UploadFileRequest request, String fileId, String fileName);
	}

}
