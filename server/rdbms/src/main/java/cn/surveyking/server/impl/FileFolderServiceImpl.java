package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.FileFolderRequest;
import cn.surveyking.server.domain.dto.FileFolderView;
import cn.surveyking.server.domain.dto.FolderDeleteResult;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.service.FileCatalogService;
import cn.surveyking.server.service.FileFolderService;
import com.baomidou.mybatisplus.core.toolkit.IdWorker;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import jakarta.validation.ValidationException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/** 文件柜目录：邻接表 + id 链 path，移动只改子树前缀；增删改移限定在当前登录用户自己的目录，树里附带只读的系统分类 */
@Slf4j
@Service
@Transactional(rollbackFor = Exception.class)
@RequiredArgsConstructor
public class FileFolderServiceImpl implements FileFolderService {

	private static final String OWNER_TYPE_USER = "user";

	private static final String OWNER_TYPE_DEPT = "dept";

	private static final String ARCHIVED_OWNER_PREFIX = "archived:";

	private static final String ROOT_PARENT_ID = "0";

	private static final int MAX_DEPTH = 8;

	private static final int MAX_NAME_LENGTH = 64;

	private static final String DUPLICATE_NAME_MESSAGE = "同一目录下已存在同名目录";

	private static final String FILE_MANAGE = "file:manage";

	private static final String FILE_CACHE = "fileCache";

	private static final Pattern ILLEGAL_NAME = Pattern.compile("[/\\\\:*?\"<>|\\p{Cntrl}]");

	private final FileFolderMapper fileFolderMapper;

	private final FileMapper fileMapper;

	private final FileCatalogService fileCatalogService;

	private final CacheManager cacheManager;

	@Override
	public List<FileFolderView> tree() {
		Set<String> catalogIds = new LinkedHashSet<>(fileCatalogService.catalog().keySet());
		catalogIds.add(fileCatalogService.systemOwnerId());
		List<FileFolder> folders = new ArrayList<>(fileFolderMapper.selectList(Wrappers.<FileFolder>lambdaQuery()
				.in(FileFolder::getId, catalogIds)
				.orderByAsc(FileFolder::getDepth, FileFolder::getSortCode, FileFolder::getName)));
		Set<String> expandableDrawers = fileCatalogService.catalog().entrySet().stream()
				.filter(entry -> "试卷与题库".equals(entry.getValue()) || "考试附件".equals(entry.getValue())
						|| "班级资料".equals(entry.getValue()))
				.map(java.util.Map.Entry::getKey).collect(Collectors.toSet());
		if (!expandableDrawers.isEmpty()) {
			folders.addAll(fileFolderMapper.selectList(Wrappers.<FileFolder>lambdaQuery()
					.in(FileFolder::getParentId, expandableDrawers)
					.notLikeRight(FileFolder::getOwnerId, ARCHIVED_OWNER_PREFIX)
					.orderByAsc(FileFolder::getDepth, FileFolder::getSortCode, FileFolder::getName)));
		}
		folders.addAll(fileFolderMapper.selectList(Wrappers.<FileFolder>lambdaQuery()
				.eq(FileFolder::getOwnerType, OWNER_TYPE_USER)
				.eq(FileFolder::getOwnerId, SecurityContextUtils.getUserId())
				.orderByAsc(FileFolder::getDepth, FileFolder::getSortCode, FileFolder::getName)));
		return folders.stream().map(FileFolderServiceImpl::toView).collect(Collectors.toList());
	}

	@Override
	public FileFolderView create(FileFolderRequest request) {
		String name = validateName(request.getName());
		FileFolder parent = isRoot(request.getParentId()) ? null : requireOwn(request.getParentId());
		int depth = parent == null ? 1 : parent.getDepth() + 1;
		if (depth > MAX_DEPTH) {
			throw new ValidationException("目录最多 " + MAX_DEPTH + " 层");
		}
		String id = IdWorker.getIdStr();
		FileFolder folder = new FileFolder();
		folder.setId(id);
		folder.setParentId(parent == null ? ROOT_PARENT_ID : parent.getId());
		folder.setName(name);
		folder.setPath(parent == null ? "/" + id : parent.getPath() + "/" + id);
		folder.setDepth(depth);
		folder.setSortCode(request.getSortCode() == null ? 0 : request.getSortCode());
		folder.setOwnerType(OWNER_TYPE_USER);
		folder.setOwnerId(SecurityContextUtils.getUserId());
		try {
			fileFolderMapper.insert(folder);
		}
		catch (DuplicateKeyException ex) {
			throw new ValidationException(DUPLICATE_NAME_MESSAGE);
		}
		return toView(folder);
	}

	@Override
	public String ensureClassFolder(String deptId, String className) {
		if (!StringUtils.hasText(deptId)) {
			return null;
		}
		String ownerId = deptId.trim();
		String name = classFolderName(className);
		FileFolder existing = fileFolderMapper.selectOne(Wrappers.<FileFolder>lambdaQuery()
				.eq(FileFolder::getOwnerType, OWNER_TYPE_DEPT).eq(FileFolder::getOwnerId, ownerId)
				.orderByAsc(FileFolder::getCreateAt).last("LIMIT 1"));
		if (existing != null) {
			if (!Objects.equals(existing.getName(), name)) {
				FileFolder rename = new FileFolder();
				rename.setId(existing.getId());
				rename.setName(name);
				fileFolderMapper.updateById(rename);
			}
			return existing.getId();
		}
		String parentId = fileCatalogService.classRootId();
		FileFolder parent = StringUtils.hasText(parentId) ? fileFolderMapper.selectById(parentId) : null;
		if (parent == null) {
			return null;
		}
		int depth = (parent.getDepth() == null ? 1 : parent.getDepth()) + 1;
		if (depth > MAX_DEPTH) {
			return null;
		}
		String id = IdWorker.getIdStr();
		FileFolder folder = new FileFolder();
		folder.setId(id);
		folder.setParentId(parent.getId());
		folder.setName(name);
		folder.setPath(parent.getPath() + "/" + id);
		folder.setDepth(depth);
		folder.setSortCode(0);
		folder.setOwnerType(OWNER_TYPE_DEPT);
		folder.setOwnerId(ownerId);
		try {
			fileFolderMapper.insert(folder);
			return id;
		}
		catch (DuplicateKeyException ex) {
			FileFolder concurrent = fileFolderMapper.selectOne(Wrappers.<FileFolder>lambdaQuery()
					.eq(FileFolder::getOwnerType, OWNER_TYPE_DEPT).eq(FileFolder::getOwnerId, ownerId)
					.orderByAsc(FileFolder::getCreateAt).last("LIMIT 1"));
			return concurrent == null ? null : concurrent.getId();
		}
	}

	private static String classFolderName(String className) {
		String value = ILLEGAL_NAME.matcher(className == null ? "" : className.trim()).replaceAll("").trim();
		if (value.length() > MAX_NAME_LENGTH) {
			value = value.substring(0, MAX_NAME_LENGTH).trim();
		}
		return value.isEmpty() ? "班级" : value;
	}

	@Override
	public FileFolderView update(FileFolderRequest request) {
		FileFolder folder = requireOwn(request.getId());
		if (request.getName() != null) {
			folder.setName(validateName(request.getName()));
		}
		if (request.getSortCode() != null) {
			folder.setSortCode(request.getSortCode());
		}
		FileFolder update = new FileFolder();
		update.setId(folder.getId());
		update.setName(folder.getName());
		update.setSortCode(folder.getSortCode());
		try {
			fileFolderMapper.updateById(update);
		}
		catch (DuplicateKeyException ex) {
			throw new ValidationException(DUPLICATE_NAME_MESSAGE);
		}
		return toView(folder);
	}

	@Override
	public void move(String id, String newParentId) {
		FileFolder folder = requireOwn(id);
		FileFolder parent = isRoot(newParentId) ? null : requireOwn(newParentId);
		if (parent != null && isSelfOrDescendant(folder, parent)) {
			throw new ValidationException("不能把目录移动到它自己或它的子目录下");
		}
		int depth = parent == null ? 1 : parent.getDepth() + 1;
		Integer deepest = fileFolderMapper.selectSubtreeMaxDepth(folder.getId(), folder.getPath());
		if (deepest != null && deepest + depth - folder.getDepth() > MAX_DEPTH) {
			throw new ValidationException("移动后目录超过 " + MAX_DEPTH + " 层");
		}
		String newPath = (parent == null ? "" : parent.getPath()) + "/" + folder.getId();
		int updated = fileFolderMapper.updateSubtreePath(folder.getId(), folder.getPath(), newPath,
				depth - folder.getDepth());
		if (updated == 0 && !newPath.equals(folder.getPath())) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		FileFolder reparent = new FileFolder();
		reparent.setId(folder.getId());
		reparent.setParentId(parent == null ? ROOT_PARENT_ID : parent.getId());
		try {
			fileFolderMapper.updateById(reparent);
		}
		catch (DuplicateKeyException ex) {
			throw new ValidationException(DUPLICATE_NAME_MESSAGE);
		}
	}

	/** 删除目录：连同子目录一起软删；子树里的文件进回收站，动不了别人的文件时整批回滚 */
	@Override
	public FolderDeleteResult delete(String id) {
		FileFolder folder = requireOwn(id);
		List<String> folderIds = fileFolderMapper.selectSubtreeFolderIds(folder.getId(), folder.getPath());
		if (folderIds.isEmpty()) {
			folderIds = List.of(folder.getId());
		}
		String userId = SecurityContextUtils.getUserId();
		boolean canManage = SecurityContextUtils.hasAuthority(FILE_MANAGE);
		List<Map<String, Object>> rows = fileFolderMapper.selectSubtreeFileOwners(folder.getId(), folder.getPath());
		List<String> trashedFileIds = new ArrayList<>();
		List<String> foreignFileIds = new ArrayList<>();
		for (Map<String, Object> row : rows) {
			String fileId = valueOf(row.get("id"));
			String createBy = valueOf(row.get("create_by"));
			if (StringUtils.hasText(fileId) && (canManage || Objects.equals(createBy, userId))) {
				trashedFileIds.add(fileId);
			}
			else if (StringUtils.hasText(fileId)) {
				foreignFileIds.add(fileId);
			}
		}
		if (!foreignFileIds.isEmpty()) {
			throw new ValidationException("目录里还有 " + foreignFileIds.size() + " 个文件属于其他人，先移走或让管理员处理");
		}
		if (!trashedFileIds.isEmpty()) {
			fileMapper.update(null, Wrappers.<File>lambdaUpdate().in(File::getId, trashedFileIds)
					.set(File::getDeleted, true).set(File::getDeletedAt, new Date()).set(File::getDeletedBy, userId));
			evictFileCache();
		}
		Date now = new Date();
		for (String folderId : folderIds) {
			FileFolder trash = new FileFolder();
			trash.setId(folderId);
			trash.setDeletedAt(now);
			if (Objects.equals(folderId, folder.getId())) {
				trash.setName(trashedName(folder));
			}
			fileFolderMapper.updateById(trash);
			fileFolderMapper.deleteById(folderId);
		}
		FolderDeleteResult result = new FolderDeleteResult();
		result.setFiles(trashedFileIds.size());
		result.setFolders(folderIds.size());
		log.info("[file-folder] 删除目录 folderId={} folders={} trashedFiles={}", folder.getId(), folderIds.size(),
				trashedFileIds.size());
		return result;
	}

	private static String valueOf(Object raw) {
		return raw == null ? null : String.valueOf(raw);
	}

	private void evictFileCache() {
		try {
			Cache cache = cacheManager.getCache(FILE_CACHE);
			if (cache != null) {
				cache.clear();
			}
		}
		catch (Exception e) {
			log.debug("清理文件缓存失败", e);
		}
	}

	private static String trashedName(FileFolder folder) {
		String suffix = "~" + folder.getId();
		String base = folder.getName() == null ? "" : folder.getName();
		int limit = Math.max(0, MAX_NAME_LENGTH - suffix.length());
		return (base.length() > limit ? base.substring(0, limit) : base) + suffix;
	}

	private FileFolder requireOwn(String id) {
		FileFolder folder = StringUtils.hasText(id) ? fileFolderMapper.selectById(id) : null;
		if (folder == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		if (!OWNER_TYPE_USER.equals(folder.getOwnerType())
				|| !Objects.equals(SecurityContextUtils.getUserId(), folder.getOwnerId())) {
			throw new AccessDeniedException("没有权限操作该目录");
		}
		return folder;
	}

	private static boolean isRoot(String parentId) {
		return !StringUtils.hasText(parentId) || ROOT_PARENT_ID.equals(parentId);
	}

	private static boolean isSelfOrDescendant(FileFolder folder, FileFolder parent) {
		return Objects.equals(folder.getId(), parent.getId()) || parent.getPath().startsWith(folder.getPath() + "/");
	}

	private static String validateName(String name) {
		String value = name == null ? "" : name;
		if (value.isEmpty()) {
			throw new ValidationException("目录名不能为空");
		}
		if (!value.equals(value.trim())) {
			throw new ValidationException("目录名首尾不能有空格");
		}
		if (value.length() > MAX_NAME_LENGTH) {
			throw new ValidationException("目录名最多 " + MAX_NAME_LENGTH + " 个字符");
		}
		if (".".equals(value) || "..".equals(value)) {
			throw new ValidationException("目录名不能是 . 或 ..");
		}
		if (ILLEGAL_NAME.matcher(value).find()) {
			throw new ValidationException("目录名不能包含 / \\ : * ? \" < > | 或控制字符");
		}
		return value;
	}

	private static FileFolderView toView(FileFolder folder) {
		FileFolderView view = new FileFolderView();
		view.setId(folder.getId());
		view.setParentId(folder.getParentId());
		view.setName(folder.getName());
		view.setPath(folder.getPath());
		view.setDepth(folder.getDepth());
		view.setSortCode(folder.getSortCode());
		view.setOwnerType(folder.getOwnerType());
		view.setOwnerId(folder.getOwnerId());
		return view;
	}

}
