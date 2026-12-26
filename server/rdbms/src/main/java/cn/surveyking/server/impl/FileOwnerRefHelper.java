// 文件按业务归属删除、引用替换与回收站软删除辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.service.FileRefService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Consumer;
import java.util.function.Function;

@Slf4j
final class FileOwnerRefHelper {

	private FileOwnerRefHelper() {
	}

	static void deleteByOwner(String ownerType, String ownerId, FileMapper fileMapper, FileRefService fileRefService,
			Consumer<List<File>> trashBatch) {
		Set<String> fileIds = new LinkedHashSet<>(fileRefService.deleteByOwner(ownerType, ownerId));
		if ("project".equals(ownerType)) {
			fileMapper.selectList(Wrappers.<File>lambdaQuery().eq(File::getProjectId, ownerId))
				.forEach(file -> fileIds.add(file.getId()));
		}
		if (fileIds.isEmpty()) {
			return;
		}
		List<File> candidates = new ArrayList<>();
		for (File file : fileMapper.selectBatchIds(fileIds)) {
			if (StringUtils.isNotBlank(file.getAnswerId()) || fileRefService.countByFile(file.getId()) > 0) {
				continue;
			}
			candidates.add(file);
		}
		trashBatch.accept(candidates);
	}

	static void deleteByAnswers(Collection<String> answerIds, FileMapper fileMapper, Consumer<List<File>> trashBatch) {
		if (answerIds == null || answerIds.isEmpty()) {
			return;
		}
		List<File> files = fileMapper.selectList(Wrappers.<File>lambdaQuery()
			.in(File::getAnswerId, answerIds)
			.eq(File::getStorageType, StorageTypeEnum.ANSWER_ATTACHMENT.getType()));
		trashBatch.accept(files);
		log.info("清理答卷附件：答卷 {} 份，文件 {} 个", answerIds.size(), files.size());
	}

	static void purgeProjectFiles(String projectId, FileMapper fileMapper, Consumer<List<File>> trashBatch) {
		if (StringUtils.isBlank(projectId)) {
			return;
		}
		List<File> files = fileMapper.selectList(Wrappers.<File>lambdaQuery().eq(File::getProjectId, projectId));
		trashBatch.accept(files);
		log.info("清理项目全部文件：projectId={}，文件 {} 个", projectId, files.size());
	}

	static void purgeFile(String fileId, String originManaged, Function<String, File> getById,
			FileRefService fileRefService, Consumer<File> purgeRow) {
		if (StringUtils.isBlank(fileId)) {
			return;
		}
		File file = getById.apply(fileId);
		if (file == null) {
			return;
		}
		fileRefService.deleteByFile(fileId);
		if (originManaged.equals(file.getOrigin())) {
			return;
		}
		purgeRow.accept(file);
	}

	static void replaceOwnerRefs(String ownerType, String ownerId, String html, FileMapper fileMapper,
			FileRefService fileRefService, Consumer<List<File>> trashBatch) {
		Set<String> removed = fileRefService.replaceHtml(ownerType, ownerId, html);
		if (removed.isEmpty()) {
			return;
		}
		List<File> candidates = new ArrayList<>();
		for (File file : fileMapper.selectBatchIds(removed)) {
			if (StringUtils.isNotBlank(file.getAnswerId()) || fileRefService.countByFile(file.getId()) > 0) {
				continue;
			}
			candidates.add(file);
		}
		trashBatch.accept(candidates);
	}

	static void softDelete(String fileId, FileMapper fileMapper) {
		log.info("文件进回收站：fileId={}，operator={}", fileId, SecurityContextUtils.getUserId());
		fileMapper.update(null, Wrappers.<File>lambdaUpdate()
			.eq(File::getId, fileId)
			.set(File::getDeleted, true)
			.set(File::getDeletedAt, new Date())
			.set(File::getDeletedBy, SecurityContextUtils.getUserId()));
	}

}
