// 文件分页查询、选择器查询、自然排序、类型筛选与批量移动辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.ChineseNaturalComparator;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.FileQuery;
import cn.surveyking.server.domain.dto.FileView;
import cn.surveyking.server.domain.mapper.FileViewMapper;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.service.FileCatalogService;
import cn.surveyking.server.service.FileFolderService;
import cn.surveyking.server.service.FileIngestService;
import cn.surveyking.server.storage.StorageProperties;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import org.apache.commons.lang3.StringUtils;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.util.CollectionUtils;

import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.function.BiFunction;
import java.util.function.Consumer;
import java.util.function.Predicate;
import java.util.stream.Collectors;

final class FileQueryAndListHelper {

	private FileQueryAndListHelper() {
	}

	static PaginationResponse<FileView> listPage(FileQuery query, FileMapper fileMapper, FileViewMapper fileViewMapper,
			StorageProperties storageProperties, FileIngestService fileIngestService,
			FileFolderService fileFolderService, FileCatalogService fileCatalogService, Collection<String> managedOrigins,
			String originPersonal, BiFunction<String, Boolean, Date> parseTrashBound,
			Consumer<List<FileView>> fillRefCount, Consumer<List<FileView>> fillAnswerOwner) {
		boolean adminScope = "admin".equals(query.getScope());
		if (adminScope && !SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			throw new AccessDeniedException("无权限查看全站文件");
		}
		if (adminScope && fileIngestService != null) {
			fileIngestService.syncRemoteIfNeeded(false);
		}
		boolean trash = Boolean.TRUE.equals(query.getTrash());
		if (trash && !SecurityContextUtils.hasAuthority("file:restore")) {
			throw new AccessDeniedException("无权限查看回收站");
		}
		int size = Math.min(Math.max(query.getPageSize(), 1), storageProperties.getMaxPageSize());
		int current = Math.max(query.getCurrent(), 1);
		var page = new Page<File>(current, size);
		String keyword = StringUtils.trimToNull(query.getKeyword());
		String reqFolderId = StringUtils.trimToNull(query.getFolderId());
		if (!trash && reqFolderId != null && !adminScope && fileFolderService != null
				&& !fileFolderService.canReadFolder(reqFolderId)) {
			throw new AccessDeniedException("无权限访问该目录");
		}
		if (!trash && reqFolderId == null && keyword == null && Boolean.TRUE.equals(query.getDirectOnly())) {
			PaginationResponse<FileView> empty = new PaginationResponse<>(0L, Collections.emptyList());
			empty.setCurrent(current);
			empty.setPageSize(size);
			return empty;
		}
		var wrapper = pageWrapper(query, !adminScope, fileCatalogService, originPersonal);
		if (trash) {
			var trashed = fileMapper.selectTrashedPage(page, adminScope ? null : SecurityContextUtils.getUserId(),
					keyword, parseTrashBound.apply(query.getDeletedFrom(), false),
					parseTrashBound.apply(query.getDeletedTo(), true));
			List<FileView> trashedViews = fileViewMapper.toView(trashed.getRecords());
			fillRefCount.accept(trashedViews);
			fillAnswerOwner.accept(trashedViews);
			PaginationResponse<FileView> trashedResponse = new PaginationResponse<>(trashed.getTotal(), trashedViews);
			trashedResponse.setCurrent((int) trashed.getCurrent());
			trashedResponse.setPageSize((int) trashed.getSize());
			return trashedResponse;
		}
		if (reqFolderId == null && keyword == null) {
			wrapper.isNull(File::getFolderId);
		}
		if (keyword != null && !Boolean.FALSE.equals(query.getExcludeManaged())) {
			wrapper.and(w -> w.isNull(File::getOrigin).or().notIn(File::getOrigin, managedOrigins));
		}
		PaginationResponse<FileView> response = querySortedPage(fileMapper, fileViewMapper, wrapper, query, page,
				current, size);
		fillRefCount.accept(response.getList());
		fillAnswerOwner.accept(response.getList());
		return response;
	}

	static List<FileView> myUploads(FileQuery query, FileMapper fileMapper, FileViewMapper fileViewMapper,
			StorageProperties storageProperties, Consumer<List<FileView>> fillRefCount,
			Consumer<List<FileView>> fillAnswerOwner) {
		String userId = SecurityContextUtils.getUserId();
		if (StringUtils.isBlank(userId)) {
			return Collections.emptyList();
		}
		String keyword = StringUtils.trimToNull(query == null ? null : query.getKeyword());
		var wrapper = Wrappers.<File>lambdaQuery()
			.eq(File::getDeleted, false)
			.eq(File::getCreateBy, userId)
			.eq(query != null && query.getType() != null, File::getStorageType, query == null ? null : query.getType())
			.like(keyword != null, File::getOriginalName, keyword)
			.orderByDesc(File::getCreateAt);
		List<File> files = fileMapper.selectList(wrapper.last("limit " + storageProperties.getMaxPageSize()));
		List<FileView> views = fileViewMapper.toView(files);
		fillRefCount.accept(views);
		fillAnswerOwner.accept(views);
		return views;
	}

	static PaginationResponse<FileView> pickerPage(FileQuery query, FileMapper fileMapper, FileViewMapper fileViewMapper,
			StorageProperties storageProperties, FileFolderService fileFolderService,
			FileCatalogService fileCatalogService, Collection<String> managedOrigins, String originPersonal,
			Consumer<List<FileView>> fillRefCount) {
		int size = Math.min(Math.max(query.getPageSize(), 1), storageProperties.getMaxPageSize());
		int current = Math.max(query.getCurrent(), 1);
		var page = new Page<File>(current, size);
		String userId = SecurityContextUtils.getUserId();
		boolean canManage = SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE);
		String currentFolderId = StringUtils.trimToNull(query.getFolderId());
		String keyword = StringUtils.trimToNull(query.getKeyword());
		if (currentFolderId != null && !canManage && fileFolderService != null
				&& !fileFolderService.canReadFolder(currentFolderId)) {
			throw new AccessDeniedException("无权限访问该目录");
		}
		if (currentFolderId == null && keyword == null && Boolean.TRUE.equals(query.getDirectOnly())) {
			PaginationResponse<FileView> empty = new PaginationResponse<>(0L, Collections.emptyList());
			empty.setCurrent(current);
			empty.setPageSize(size);
			return empty;
		}
		var wrapper = pageWrapper(query, false, fileCatalogService, originPersonal);
		if (currentFolderId == null && keyword == null) {
			wrapper.isNull(File::getFolderId);
		}
		if (keyword != null && !Boolean.FALSE.equals(query.getExcludeManaged())) {
			wrapper.and(w -> w.isNull(File::getOrigin).or().notIn(File::getOrigin, managedOrigins));
		}
		wrapper.eq(File::getDeleted, false);
		if (Boolean.TRUE.equals(query.getPublicOnly())) {
			wrapper.eq(File::getVisibility, 1);
		}
		else if (!canManage) {
			wrapper.and(w -> w.eq(File::getVisibility, 1)
				.or(StringUtils.isNotBlank(userId), mine -> mine.eq(File::getCreateBy, userId)));
		}
		PaginationResponse<FileView> response = querySortedPage(fileMapper, fileViewMapper, wrapper, query, page,
				current, size);
		fillRefCount.accept(response.getList());
		return response;
	}

	static PaginationResponse<FileView> querySortedPage(FileMapper fileMapper, FileViewMapper fileViewMapper,
			LambdaQueryWrapper<File> wrapper, FileQuery query, Page<File> page, int current, int size) {
		String sortField = StringUtils.defaultIfBlank(query.getSortField(), "createAt").trim();
		boolean asc = "asc".equalsIgnoreCase(query.getSortOrder());
		if ("name".equalsIgnoreCase(sortField)) {
			long total = fileMapper.selectCount(wrapper);
			if (total > 0 && total <= 5000) {
				List<File> all = fileMapper.selectList(wrapper);
				Comparator<String> cmp = ChineseNaturalComparator.INSTANCE;
				all.sort((a, b) -> {
					int r = cmp.compare(a.getOriginalName(), b.getOriginalName());
					return asc ? r : -r;
				});
				int from = Math.min((current - 1) * size, all.size());
				int to = Math.min(from + size, all.size());
				List<FileView> views = fileViewMapper.toView(all.subList(from, to));
				PaginationResponse<FileView> response = new PaginationResponse<>(total, views);
				response.setCurrent(current);
				response.setPageSize(size);
				return response;
			}
			if (asc) {
				wrapper.orderByAsc(File::getOriginalName);
			}
			else {
				wrapper.orderByDesc(File::getOriginalName);
			}
		}
		else if ("size".equalsIgnoreCase(sortField)) {
			if (asc) {
				wrapper.orderByAsc(File::getFileSize);
			}
			else {
				wrapper.orderByDesc(File::getFileSize);
			}
			wrapper.orderByDesc(File::getCreateAt);
		}
		else {
			if (asc) {
				wrapper.orderByAsc(File::getCreateAt);
			}
			else {
				wrapper.orderByDesc(File::getCreateAt);
			}
		}
		var result = fileMapper.selectPage(page, wrapper);
		List<FileView> views = fileViewMapper.toView(result.getRecords());
		PaginationResponse<FileView> response = new PaginationResponse<>(result.getTotal(), views);
		response.setCurrent((int) result.getCurrent());
		response.setPageSize((int) result.getSize());
		return response;
	}

	private static String resolvePersonalFolderIdQuietly(FileCatalogService fileCatalogService, String userId) {
		try {
			return fileCatalogService.personalFolderId(userId);
		}
		catch (Exception ignored) {
			return null;
		}
	}

	static LambdaQueryWrapper<File> pageWrapper(FileQuery query, boolean mineOnly, FileCatalogService fileCatalogService,
			String originPersonal) {
		var wrapper = Wrappers.<File>lambdaQuery().eq(query.getType() != null, File::getStorageType, query.getType());
		String folderId = StringUtils.trimToNull(query.getFolderId());
		if (folderId != null) {
			String userId = SecurityContextUtils.getUserId();
			String personalId = StringUtils.isNotBlank(userId) && fileCatalogService != null
					&& !Boolean.TRUE.equals(query.getTrash())
							? resolvePersonalFolderIdQuietly(fileCatalogService, userId)
							: null;
			if (personalId != null && personalId.equals(folderId)) {
				wrapper.and(w -> w.eq(File::getFolderId, folderId)
						.or(legacy -> legacy.isNull(File::getFolderId)
								.eq(File::getCreateBy, userId)
								.and(o -> o.isNull(File::getOrigin).or().eq(File::getOrigin, originPersonal))));
			}
			else {
				wrapper.eq(File::getFolderId, folderId);
			}
		}
		if (mineOnly) {
			wrapper.eq(File::getCreateBy, SecurityContextUtils.getUserId());
		}
		String keyword = StringUtils.trimToNull(query.getKeyword());
		if (keyword != null) {
			wrapper.like(File::getOriginalName, keyword);
		}
		applyKindFilter(wrapper, query.getKind());
		return wrapper;
	}

	static void applyKindFilter(LambdaQueryWrapper<File> wrapper, String rawKind) {
		String trimmed = StringUtils.trimToNull(rawKind);
		if (trimmed == null) {
			return;
		}
		List<String> kinds = Arrays.stream(trimmed.split(","))
			.map(s -> s.trim().toLowerCase())
			.filter(s -> !s.isEmpty())
			.distinct()
			.collect(Collectors.toList());
		if (kinds.isEmpty()) {
			return;
		}
		wrapper.and(w -> {
			boolean first = true;
			for (String kind : kinds) {
				Consumer<LambdaQueryWrapper<File>> clause = kindClause(kind);
				if (clause == null) {
					continue;
				}
				if (first) {
					clause.accept(w);
					first = false;
				}
				else {
					w.or(clause);
				}
			}
			if (first) {
				w.apply("1 = 1");
			}
		});
	}

	private static Consumer<LambdaQueryWrapper<File>> kindClause(String kind) {
		return switch (kind) {
			case "image" -> c -> c.likeRight(File::getMimeType, "image/")
				.or(e -> applyExtMatch(e, "jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "ico"));
			case "doc" -> c -> c.eq(File::getMimeType, "application/pdf")
				.or().like(File::getMimeType, "word")
				.or().like(File::getMimeType, "opendocument.text")
				.or(e -> applyExtMatch(e, "pdf", "doc", "docx", "wps"));
			case "sheet" -> c -> c.like(File::getMimeType, "excel")
				.or().like(File::getMimeType, "spreadsheet")
				.or(e -> applyExtMatch(e, "xls", "xlsx", "csv"));
			case "slide" -> c -> c.like(File::getMimeType, "presentation")
				.or().like(File::getMimeType, "powerpoint")
				.or(e -> applyExtMatch(e, "ppt", "pptx"));
			case "archive" -> c -> c.like(File::getMimeType, "zip")
				.or().like(File::getMimeType, "compressed")
				.or().like(File::getMimeType, "gzip")
				.or(e -> applyExtMatch(e, "zip", "rar", "7z", "tar", "gz"));
			case "video" -> c -> c.likeRight(File::getMimeType, "video/")
				.or(e -> applyExtMatch(e, "mp4", "mov", "mkv", "avi", "webm", "flv", "m4v", "wmv"));
			case "media" -> c -> c.likeRight(File::getMimeType, "audio/")
				.or().likeRight(File::getMimeType, "video/")
				.or(e -> applyExtMatch(e, "mp3", "wav", "ogg", "m4a", "flac", "aac", "mp4", "webm", "mov", "avi",
						"mkv"));
			case "text" -> c -> c.likeRight(File::getMimeType, "text/")
				.or().like(File::getMimeType, "json")
				.or().like(File::getMimeType, "xml")
				.or(e -> applyExtMatch(e, "txt", "md", "json", "xml", "yaml", "yml", "log"));
			default -> null;
		};
	}

	private static void applyExtMatch(LambdaQueryWrapper<File> wrapper, String... exts) {
		for (int i = 0; i < exts.length; i++) {
			if (i > 0) {
				wrapper.or();
			}
			wrapper.likeLeft(File::getOriginalName, "." + exts[i]);
		}
	}

	static void moveToFolder(Collection<String> fileIds, String folderId, StorageProperties storageProperties,
			FileFolderMapper fileFolderMapper, FileMapper fileMapper, Predicate<FileFolder> isWritableFolder) {
		if (CollectionUtils.isEmpty(fileIds)) {
			return;
		}
		List<String> ids = fileIds.stream().filter(StringUtils::isNotBlank).map(String::trim).distinct().toList();
		if (ids.isEmpty()) {
			return;
		}
		if (ids.size() > storageProperties.getMaxListIds()) {
			throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
		String targetFolderId = StringUtils.trimToNull(folderId);
		if (targetFolderId != null) {
			FileFolder folder = fileFolderMapper.selectById(targetFolderId);
			if (folder == null) {
				throw new ErrorCodeException(ErrorCode.FileNotExists);
			}
			if (!isWritableFolder.test(folder)) {
				throw new AccessDeniedException("无权限移动到该目录");
			}
		}
		var updateWrapper = Wrappers.<File>lambdaUpdate().in(File::getId, ids).set(File::getFolderId, targetFolderId);
		if (!SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			updateWrapper.eq(File::getCreateBy, SecurityContextUtils.getUserId());
		}
		fileMapper.update(null, updateWrapper);
	}

}
