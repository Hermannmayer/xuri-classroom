package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.FileFolderRequest;
import cn.surveyking.server.domain.dto.FileFolderTrashView;
import cn.surveyking.server.domain.dto.FileFolderView;
import cn.surveyking.server.domain.dto.FolderDeleteResult;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.RepoPartner;
import cn.surveyking.server.domain.model.UserDept;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.RepoPartnerMapper;
import cn.surveyking.server.mapper.UserDeptMapper;
import cn.surveyking.server.service.FileCatalogService;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.service.FileFolderService;
import com.baomidou.mybatisplus.core.toolkit.IdWorker;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import jakarta.validation.ValidationException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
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

	private static final String OWNER_TYPE_BIZ = "biz";

	private static final String OWNER_TYPE_SYSTEM = "system";

	/** 自动目录末尾的「（短码）」，与 FileCatalogServiceImpl 的命名格式一致 */
	private static final Pattern AUTO_FOLDER_SHORT_CODE = Pattern.compile("（([A-Za-z0-9_-]{2,32})）\\s*$");

	private static final String ARCHIVED_OWNER_PREFIX = "archived:";

	private static final String ROOT_PARENT_ID = "0";

	private static final String PERSONAL_ROOT_NAME = "我的文件";

	private static final int MAX_DEPTH = 8;

	private static final int MAX_NAME_LENGTH = 64;

	private static final String DUPLICATE_NAME_MESSAGE = "同一目录下已存在同名目录";

	private static final String FILE_MANAGE = "file:manage";

	private static final String FILE_CACHE = "fileCache";

	private static final Pattern ILLEGAL_NAME = Pattern.compile("[/\\\\:*?\"<>|\\p{Cntrl}]");

	private final FileFolderMapper fileFolderMapper;

	private final FileMapper fileMapper;

	private final FileCatalogService fileCatalogService;

	private final FileService fileService;

	private final CacheManager cacheManager;

	private final cn.surveyking.server.mapper.ProjectMapper projectMapper;

	private final cn.surveyking.server.mapper.RepoMapper repoMapper;

	private final cn.surveyking.server.mapper.ProjectSessionMapper projectSessionMapper;

	private final ObjectProvider<AnswerAccessGuard> answerAccessGuardProvider;

	private final UserDeptMapper userDeptMapper;

	private static final Set<String> BUSINESS_DRAWER_NAMES = Set.of("课程资料", "班级资料", "试卷与题库");

	private final RepoPartnerMapper repoPartnerMapper;

	@org.springframework.beans.factory.annotation.Autowired(required = false)
	private List<cn.surveyking.server.core.extension.FileAccessExtension> fileAccessExtensions;

	@org.springframework.beans.factory.annotation.Autowired(required = false)
	private List<cn.surveyking.server.core.extension.FileExternalStorageExtension> externalStorageExtensions;

	/** 目录结构一变，业务目录缓存就不可信；这里统一清空，宁可多重建一次也不要写进死目录 */
	private void evictFolders() {
		fileCatalogService.evictAllProjectFolders();
	}

	/**
	 * 目录树：不再返回「根目录 / 系统分类」这两层纯容器，直接给出分类，
	 * 前端按 ownerType 把它们分成「我的文件」与「系统分类」两组显示。
	 */
	@Override
	public List<FileFolderView> tree() {
		String userId = SecurityContextUtils.getUserId();
		boolean canManage = SecurityContextUtils.hasAuthority(FILE_MANAGE);
		if (StringUtils.hasText(userId)) {
			fileCatalogService.personalFolderId(userId);
		}
		Map<String, String> catalog = fileCatalogService.catalog();
		Set<String> catalogIds = new LinkedHashSet<>();
		for (Map.Entry<String, String> entry : catalog.entrySet()) {
			if (canManage || BUSINESS_DRAWER_NAMES.contains(entry.getValue())) {
				catalogIds.add(entry.getKey());
			}
		}
		List<FileFolder> folders = catalogIds.isEmpty() ? new ArrayList<>()
				: new ArrayList<>(fileFolderMapper.selectList(Wrappers.<FileFolder>lambdaQuery()
						.in(FileFolder::getId, catalogIds)
						.orderByAsc(FileFolder::getDepth, FileFolder::getSortCode, FileFolder::getName)));
		Set<String> expandableDrawers = catalog.entrySet().stream()
				.filter(entry -> canManage
						? ("试卷与题库".equals(entry.getValue()) || "考试附件".equals(entry.getValue())
								|| "班级资料".equals(entry.getValue()) || "课程资料".equals(entry.getValue()))
						: BUSINESS_DRAWER_NAMES.contains(entry.getValue()))
				.map(java.util.Map.Entry::getKey).collect(Collectors.toSet());
		if (!expandableDrawers.isEmpty()) {
			List<FileFolder> drawerChildren = fileFolderMapper.selectList(Wrappers.<FileFolder>lambdaQuery()
					.in(FileFolder::getParentId, expandableDrawers)
					.notLikeRight(FileFolder::getOwnerId, ARCHIVED_OWNER_PREFIX)
					.orderByAsc(FileFolder::getDepth, FileFolder::getSortCode, FileFolder::getName));
			if (!canManage) {
				drawerChildren = filterVisibleChildren(drawerChildren, userId);
			}
			folders.addAll(drawerChildren);
			Set<String> bizParents = drawerChildren.stream()
					.filter(child -> OWNER_TYPE_BIZ.equals(child.getOwnerType()))
					.map(FileFolder::getId).collect(Collectors.toSet());
			if (!bizParents.isEmpty()) {
				folders.addAll(fileFolderMapper.selectList(Wrappers.<FileFolder>lambdaQuery()
						.in(FileFolder::getParentId, bizParents)
						.eq(FileFolder::getOwnerType, OWNER_TYPE_BIZ)
						.orderByAsc(FileFolder::getDepth, FileFolder::getSortCode, FileFolder::getName)));
			}
		}
		folders.addAll(fileFolderMapper.selectList(Wrappers.<FileFolder>lambdaQuery()
				.eq(FileFolder::getOwnerType, OWNER_TYPE_USER)
				.eq(FileFolder::getOwnerId, userId)
				.orderByAsc(FileFolder::getDepth, FileFolder::getSortCode, FileFolder::getName)));
		List<FileFolder> mountFolders = fileFolderMapper.selectList(Wrappers.<FileFolder>lambdaQuery()
				.eq(FileFolder::getBizType, "oss_mount")
				.orderByAsc(FileFolder::getDepth, FileFolder::getSortCode, FileFolder::getName));
		Set<String> seenIds = folders.stream().map(FileFolder::getId).filter(Objects::nonNull)
				.collect(Collectors.toCollection(LinkedHashSet::new));
		for (FileFolder mountFolder : mountFolders) {
			if (canListMountFolder(userId, mountFolder) && seenIds.add(mountFolder.getId())) {
				folders.add(mountFolder);
			}
		}
		folders.removeIf(folder -> !canListMountFolder(userId, folder));
		List<FileFolderView> views = folders.stream().map(FileFolderServiceImpl::toView)
				.collect(Collectors.toList());
		attachCovers(views);
		return views;
	}

	/** 判断当前登录用户是否可浏览指定目录。 */
	@Override
	public boolean canReadFolder(String folderId) {
		if (!StringUtils.hasText(folderId)) {
			return true;
		}
		String userId = SecurityContextUtils.getUserId();
		FileFolder target = fileFolderMapper.selectById(folderId.trim());
		if (target != null && "oss_mount".equals(target.getBizType())) {
			return canListMountFolder(userId, target);
		}
		if (SecurityContextUtils.hasAuthority(FILE_MANAGE)) {
			return true;
		}
		if (!StringUtils.hasText(userId)) {
			return false;
		}
		if (target == null) {
			return false;
		}
		String ownerType = target.getOwnerType();
		if (OWNER_TYPE_USER.equals(ownerType)) {
			return Objects.equals(target.getOwnerId(), userId);
		}
		if (OWNER_TYPE_SYSTEM.equals(ownerType)) {
			return BUSINESS_DRAWER_NAMES.contains(target.getName());
		}
		return !filterVisibleChildren(List.of(target), userId).isEmpty();
	}

	/** 通过外部存储扩展点判定当前用户是否可见指定的 oss_mount 目录。 */
	private boolean canListMountFolder(String userId, FileFolder folder) {
		if (folder == null || !"oss_mount".equals(folder.getBizType())) {
			return true;
		}
		if (externalStorageExtensions == null || externalStorageExtensions.isEmpty()) {
			return true;
		}
		for (cn.surveyking.server.core.extension.FileExternalStorageExtension ext : externalStorageExtensions) {
			if (!ext.canListMountFolder(userId, folder.getId(), folder.getBizType(), folder.getBizId())) {
				return false;
			}
		}
		return true;
	}

	private List<FileFolder> filterVisibleChildren(List<FileFolder> children, String userId) {
		if (children.isEmpty() || !StringUtils.hasText(userId)) {
			return List.of();
		}
		Set<String> visibleDepts = userDeptMapper
				.selectList(Wrappers.<UserDept>lambdaQuery().eq(UserDept::getUserId, userId)).stream()
				.map(UserDept::getDeptId).filter(StringUtils::hasText).collect(Collectors.toSet());
		Set<String> visibleRepos = new java.util.HashSet<>();
		repoMapper.selectList(Wrappers.<Repo>lambdaQuery().eq(Repo::getCreateBy, userId).select(Repo::getId))
				.forEach(r -> visibleRepos.add(r.getId()));
		repoPartnerMapper
				.selectList(Wrappers.<RepoPartner>lambdaQuery().eq(RepoPartner::getUserId, userId)
						.select(RepoPartner::getRepoId))
				.forEach(p -> visibleRepos.add(p.getRepoId()));
		AnswerAccessGuard guard = answerAccessGuardProvider.getIfAvailable();
		Map<String, Boolean> projectAccess = new HashMap<>();
		List<FileFolder> filtered = new ArrayList<>(children.size());
		for (FileFolder folder : children) {
			String ownerType = folder.getOwnerType();
			if (OWNER_TYPE_DEPT.equals(ownerType)) {
				if (visibleDepts.contains(folder.getOwnerId())) {
					filtered.add(folder);
				}
				continue;
			}
			if (OWNER_TYPE_BIZ.equals(ownerType)) {
				String bizType = folder.getBizType();
				String bizId = StringUtils.hasText(folder.getBizId()) ? folder.getBizId() : folder.getOwnerId();
				if ("project".equals(bizType) || "answer".equals(bizType)) {
					boolean ok = projectAccess.computeIfAbsent(bizId,
							id -> guard != null && guard.canReadProject(id));
					if (ok) {
						filtered.add(folder);
					}
				}
				else if ("oss_mount".equals(bizType)) {
					if (canListMountFolder(userId, folder)) {
						filtered.add(folder);
					}
				}
				else if ("repo".equals(bizType)) {
					if (visibleRepos.contains(bizId)) {
						filtered.add(folder);
					}
				}
				else if (fileAccessExtensions != null && !fileAccessExtensions.isEmpty()) {
					for (cn.surveyking.server.core.extension.FileAccessExtension ext : fileAccessExtensions) {
						if (ext.canAccessBizFolder(userId, bizType, bizId)) {
							filtered.add(folder);
							break;
						}
					}
				}
				continue;
			}
			filtered.add(folder);
		}
		return filtered;
	}

	/** 目录封面：底层目录优先用自己的第一张图，没有就用子目录里第一个有图的，逐层往上冒泡 */
	private void attachCovers(List<FileFolderView> views) {
		Map<String, String> own = new HashMap<>();
		String userId = SecurityContextUtils.getUserId();
		boolean canManage = SecurityContextUtils.hasAuthority(FILE_MANAGE);
		for (Map<String, Object> row : fileFolderMapper.selectFolderCovers(userId, canManage)) {
			String folderId = valueOf(row.get("folder_id"));
			String coverId = valueOf(row.get("cover_id"));
			if (folderId != null && coverId != null) {
				own.put(folderId, coverId);
			}
		}
		if (own.isEmpty()) {
			return;
		}
		Map<String, FileFolderView> byId = new HashMap<>();
		for (FileFolderView view : views) {
			byId.put(view.getId(), view);
		}
		for (FileFolderView view : views) {
			view.setCoverFileId(own.get(view.getId()));
		}
		for (int round = 0; round < MAX_DEPTH; round++) {
			boolean changed = false;
			for (FileFolderView view : views) {
				FileFolderView parent = byId.get(view.getParentId());
				if (parent != null && parent.getCoverFileId() == null && view.getCoverFileId() != null) {
					parent.setCoverFileId(view.getCoverFileId());
					changed = true;
				}
			}
			if (!changed) {
				break;
			}
		}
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
		evictFolders();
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
		evictFolders();
	}

	/** 删除目录：连同子目录一起软删；子树里的文件进回收站，动不了别人的文件时整批回滚 */
	@Override
	public FolderDeleteResult delete(String id) {
		FileFolder folder = requireOwn(id);
		if (isPersonalRoot(folder)) {
			throw new ValidationException("「我的文件」是个人空间根目录，不能删除；请删里面的子目录");
		}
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
		evictFolders();
		FolderDeleteResult result = new FolderDeleteResult();
		result.setFiles(trashedFileIds.size());
		result.setFolders(folderIds.size());
		log.info("[file-folder] 删除目录 folderId={} folders={} trashedFiles={}", folder.getId(), folderIds.size(),
				trashedFileIds.size());
		return result;
	}

	/** 回收站里的目录：自己建的；file:manage 看全部 */
	@Override
	public List<FileFolderTrashView> listTrash() {
		String userId = SecurityContextUtils.getUserId();
		boolean canManage = SecurityContextUtils.hasAuthority(FILE_MANAGE);
		List<Map<String, Object>> rows = fileFolderMapper.selectTrashedFolders();
		List<FileFolderTrashView> result = new ArrayList<>();
		for (Map<String, Object> row : rows) {
			String ownerId = valueOf(row.get("owner_id"));
			if (!canManage && !Objects.equals(ownerId, userId)) {
				continue;
			}
			FileFolderTrashView view = new FileFolderTrashView();
			view.setId(valueOf(row.get("id")));
			view.setName(stripTrashSuffix(valueOf(row.get("name")), valueOf(row.get("id"))));
			view.setParentName(stripTrashSuffix(valueOf(row.get("parent_name")), valueOf(row.get("parent_id"))));
			view.setPath(valueOf(row.get("path")));
			view.setDeletedAt(asDate(row.get("deleted_at")));
			view.setFileCount(asLong(row.get("file_count")));
			result.add(view);
		}
		return result;
	}

	/** 还原目录子树；原父目录已删或已没了的，挂回根目录 */
	@Override
	public void restore(String id) {
		FileFolder folder = fileFolderMapper.selectTrashedById(id);
		if (folder == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		assertCanTouchFolder(folder);
		FileFolder parent = StringUtils.hasText(folder.getParentId()) && !ROOT_PARENT_ID.equals(folder.getParentId())
				? fileFolderMapper.selectById(folder.getParentId())
				: null;
		boolean orphan = parent == null;
		fileFolderMapper.restoreSubtree(folder.getId(), folder.getPath());
		if (orphan) {
			int depth = folder.getDepth() == null ? 1 : folder.getDepth();
			fileFolderMapper.updateSubtreePath(folder.getId(), folder.getPath(), "/" + folder.getId(), 1 - depth);
		}
		String restoredName = stripTrashSuffix(folder.getName(), folder.getId());
		String targetParentId = orphan ? ROOT_PARENT_ID : folder.getParentId();
		FileFolder rename = new FileFolder();
		rename.setId(folder.getId());
		rename.setName(restoredName);
		if (orphan) {
			rename.setParentId(ROOT_PARENT_ID);
		}
		try {
			fileFolderMapper.updateById(rename);
		}
		catch (DuplicateKeyException ex) {
			rename.setName(uniqueRestoreName(restoredName, targetParentId));
			fileFolderMapper.updateById(rename);
		}
		evictFolders();
		log.info("[file-folder] 还原目录 folderId={} orphan={}", folder.getId(), orphan);
	}

	/** 彻底删除目录子树的行；子树里的文件留在文件回收站 */
	@Override
	public void purge(String id) {
		FileFolder folder = fileFolderMapper.selectTrashedById(id);
		if (folder == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		assertCanTouchFolder(folder);
		List<String> trashedFiles = fileFolderMapper.selectSubtreeTrashedFileIds(folder.getId(), folder.getPath());
		for (int i = 0; i < trashedFiles.size(); i += 200) {
			List<String> batch = trashedFiles.subList(i, Math.min(i + 200, trashedFiles.size()));
			fileService.purgeAllFromTrash(batch);
		}
		if (fileFolderMapper.countTrashedFilesInSubtree(folder.getId(), folder.getPath()) > 0) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "目录下仍有回收站文件（可能正被引用）无法彻底删除，请先处理后再删除目录");
		}
		int removed = fileFolderMapper.purgeSubtree(folder.getId(), folder.getPath());
		evictFolders();
		log.info("[file-folder] 彻底删除目录 folderId={} rows={} files={}", folder.getId(), removed,
				trashedFiles.size());
	}

	/** 回收站目录到期清理：子树里还有未清理的回收站文件时跳过，等文件先到期，避免文件指向已删目录 */
	@Override
	public int purgeExpiredTrash(int retentionDays) {
		if (retentionDays <= 0) {
			return 0;
		}
		Date cutoff = new Date(System.currentTimeMillis() - retentionDays * 24L * 60L * 60L * 1000L);
		List<FileFolder> expired = fileFolderMapper.selectExpiredTrashedFolders(cutoff, 200);
		if (expired.isEmpty()) {
			return 0;
		}
		int removed = 0;
		for (FileFolder folder : expired) {
			if (fileFolderMapper.selectTrashedById(folder.getId()) == null) {
				// 父目录这轮已被连带删掉
				continue;
			}
			if (fileFolderMapper.countTrashedFilesInSubtree(folder.getId(), folder.getPath()) > 0) {
				continue;
			}
			removed += fileFolderMapper.purgeSubtree(folder.getId(), folder.getPath());
		}
		if (removed > 0) {
			evictFolders();
			log.info("[file-folder] 回收站目录过期清理 {} 行", removed);
		}
		return removed;
	}

	private void assertCanTouchFolder(FileFolder folder) {
		if (SecurityContextUtils.hasAuthority(FILE_MANAGE)) {
			return;
		}
		if (!Objects.equals(folder.getOwnerId(), SecurityContextUtils.getUserId())) {
			throw new AccessDeniedException("无权限操作该目录");
		}
	}

	/** 还原时同名目录已存在：补「(2)」「(3)」直到不撞 */
	private String uniqueRestoreName(String base, String parentId) {
		String name = StringUtils.hasText(base) ? base : "未命名目录";
		for (int index = 2; index < 50; index++) {
			String candidate = name + "(" + index + ")";
			if (fileFolderMapper.selectCount(Wrappers.<FileFolder>lambdaQuery()
					.eq(FileFolder::getParentId, parentId == null ? ROOT_PARENT_ID : parentId)
					.eq(FileFolder::getName, candidate)) == 0) {
				return candidate;
			}
		}
		return name + "(" + IdWorker.getIdStr().substring(0, 4) + ")";
	}

	private static String stripTrashSuffix(String name, String id) {
		if (name == null || id == null) {
			return name;
		}
		String suffix = "~" + id;
		return name.endsWith(suffix) ? name.substring(0, name.length() - suffix.length()) : name;
	}

	private static Date asDate(Object raw) {
		if (raw instanceof Date date) {
			return date;
		}
		if (raw instanceof java.sql.Timestamp timestamp) {
			return new Date(timestamp.getTime());
		}
		return null;
	}

	private static long asLong(Object raw) {
		if (raw instanceof Number number) {
			return number.longValue();
		}
		try {
			return raw == null ? 0L : Long.parseLong(String.valueOf(raw));
		}
		catch (NumberFormatException ex) {
			return 0L;
		}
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
		if (OWNER_TYPE_USER.equals(folder.getOwnerType())
				&& Objects.equals(SecurityContextUtils.getUserId(), folder.getOwnerId())) {
			return folder;
		}
		// 管理员可以清理「孤儿目录」：业务对象已删掉、或系统抽屉里认不出业务对象的自动目录。
		// 正常在用的业务目录仍然不给删，避免把考试/题库的归档打散。
		boolean canManage = SecurityContextUtils.hasAuthority(FILE_MANAGE);
		if (canManage && isOrphanFolder(folder)) {
			log.info("[file-folder] 管理员清理孤儿目录 folder={} ownerType={} bizType={} bizId={}", folder.getName(),
					folder.getOwnerType(), folder.getBizType(), folder.getBizId());
			return folder;
		}
		throw new AccessDeniedException("没有权限操作该目录");
	}

	/** 孤儿目录：业务对象已不存在（biz 目录），或名字带短码但认不出对应考试/题库的系统目录 */
	private boolean isOrphanFolder(FileFolder folder) {
		if (OWNER_TYPE_BIZ.equals(folder.getOwnerType())) {
			return !bizObjectExists(folder.getBizType(), folder.getBizId());
		}
		if (!OWNER_TYPE_SYSTEM.equals(folder.getOwnerType()) || folder.getDepth() == null || folder.getDepth() < 2) {
			return false;
		}
		Matcher matcher = AUTO_FOLDER_SHORT_CODE.matcher(folder.getName() == null ? "" : folder.getName());
		if (!matcher.find()) {
			return false;
		}
		return !shortCodeBelongsToAnyObject(matcher.group(1));
	}

	private boolean bizObjectExists(String bizType, String bizId) {
		if (bizType == null || bizId == null || bizId.isBlank()) {
			return false;
		}
		return switch (bizType) {
			case "project", "answer", "session" -> {
				if ("session".equals(bizType)) {
					yield projectSessionMapper.selectById(bizId) != null;
				}
				yield projectMapper.selectById(bizId) != null;
			}
			case "repo" -> repoMapper.selectById(bizId) != null;
			// 课程实体尚未落地，认不出的一律当作在用，避免误删
			default -> true;
		};
	}

	private boolean shortCodeBelongsToAnyObject(String shortCode) {
		if (shortCode == null || shortCode.isBlank()) {
			return false;
		}
		boolean project = projectMapper.selectCount(Wrappers.<Project>lambdaQuery()
				.eq(Project::getId, shortCode).or().likeLeft(Project::getId, shortCode)) > 0;
		if (project) {
			return true;
		}
		return repoMapper.selectCount(Wrappers.<Repo>lambdaQuery()
				.eq(Repo::getId, shortCode).or().likeLeft(Repo::getId, shortCode)) > 0;
	}

	/** 个人空间根目录「我的文件」：固定挂在根下、名字固定，允许清空内容但不允许删除自己 */
	private static boolean isPersonalRoot(FileFolder folder) {
		return folder != null && OWNER_TYPE_USER.equals(folder.getOwnerType())
				&& PERSONAL_ROOT_NAME.equals(folder.getName()) && ROOT_PARENT_ID.equals(folder.getParentId());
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
		view.setBizType(folder.getBizType());
		view.setBizId(folder.getBizId());
		view.setArchivedAt(folder.getArchivedAt());
		return view;
	}

}
