package cn.surveyking.server.impl;

import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.service.FileCatalogService;
import com.baomidou.mybatisplus.core.toolkit.IdWorker;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 系统预设分类与业务归档目录。
 * <p>
 * owner_type 四种取值：system（系统抽屉，只读）、biz（业务归档，跟随业务对象）、
 * dept（班级目录）、user（个人空间）。业务归档目录按 (biz_type, biz_id) 复用，不重复建。
 */
@Slf4j
@Service
@Transactional(rollbackFor = Exception.class)
@RequiredArgsConstructor
public class FileCatalogServiceImpl implements FileCatalogService {

	private static final String OWNER_TYPE_SYSTEM = "system";

	private static final String OWNER_TYPE_BIZ = "biz";

	private static final String OWNER_TYPE_USER = "user";

	private static final String OWNER_ID = "catalog";

	private static final String ROOT_PARENT_ID = "0";

	private static final String ROOT_NAME = "系统分类";

	private static final String PERSONAL_ROOT_NAME = "我的文件";

	private static final int ROOT_DEPTH = 1;

	private static final int CHILD_DEPTH = 2;

	private static final int ROOT_SORT_CODE = -1;

	private static final List<String> CATEGORY_NAMES = List.of("考试附件", "题目图片", "试卷与题库", "课程资料", "系统资源", "导入产物",
			"导出产物", "班级资料", "其它");

	private static final String DRAWER_ANSWER = "考试附件";

	private static final String DRAWER_PROJECT = "试卷与题库";

	private static final String DRAWER_COURSE = "课程资料";

	private static final int MAX_FOLDER_CACHE_SIZE = 2000;

	private static final Map<String, String> PROJECT_FOLDERS = createBoundedCache(MAX_FOLDER_CACHE_SIZE);

	private static final Map<String, String> BIZ_FOLDERS = createBoundedCache(MAX_FOLDER_CACHE_SIZE);

	private static Map<String, String> createBoundedCache(int maxSize) {
		return Collections.synchronizedMap(new LinkedHashMap<String, String>(256, 0.75f, true) {
			@Override
			protected boolean removeEldestEntry(Map.Entry<String, String> eldest) {
				return size() > maxSize;
			}
		});
	}

	private final FileFolderMapper fileFolderMapper;

	@Override
	public String systemOwnerId() {
		return ensureRoot().getId();
	}

	/** 目录被删/改名/移动后清掉业务目录缓存，否则后续上传会把 folder_id 指向已不存在的目录 */
	@Override
	public void evictProjectFolder(String origin, String projectId) {
		if (projectId == null || projectId.isBlank()) {
			return;
		}
		String drawerName = "answer".equals(origin) ? DRAWER_ANSWER : DRAWER_PROJECT;
		PROJECT_FOLDERS.remove(drawerName + "/" + projectId);
		BIZ_FOLDERS.remove(bizCacheKey("answer", projectId));
		BIZ_FOLDERS.remove(bizCacheKey("project", projectId));
	}

	@Override
	public void evictAllProjectFolders() {
		PROJECT_FOLDERS.clear();
		BIZ_FOLDERS.clear();
	}

	@Override
	public String folderIdFor(String origin) {
		FileFolder root = ensureRoot();
		String name = nameOf(origin);
		FileFolder folder = find(root.getId(), name);
		return folder != null ? folder.getId() : createChild(root, name).getId();
	}

	@Override
	public String projectFolderId(String origin, String projectId, String projectName) {
		if (projectId == null || projectId.isBlank()) {
			return folderIdFor(origin);
		}
		boolean answer = "answer".equals(origin);
		String drawerName = answer ? DRAWER_ANSWER : DRAWER_PROJECT;
		String cacheKey = drawerName + "/" + projectId;
		String cached = PROJECT_FOLDERS.get(cacheKey);
		if (cached != null) {
			return cached;
		}
		String parentId = folderIdFor(origin);
		String name = bizFolderName(projectName, projectId);
		String folderId = bizFolderId(answer ? "answer" : "project", projectId, parentId, name);
		PROJECT_FOLDERS.put(cacheKey, folderId);
		BIZ_FOLDERS.put(bizCacheKey(answer ? "answer" : "project", projectId), folderId);
		return folderId;
	}

	/** 业务归档目录：按 (biz_type, biz_id) 找，没有就在父目录下建一个 */
	@Override
	public String bizFolderId(String bizType, String bizId, String parentFolderId, String folderName) {
		if (bizType == null || bizId == null || bizId.isBlank() || parentFolderId == null) {
			return parentFolderId;
		}
		String cacheKey = bizCacheKey(bizType, bizId);
		String cached = BIZ_FOLDERS.get(cacheKey);
		if (cached != null && fileFolderMapper.selectById(cached) != null) {
			return cached;
		}
		FileFolder existing = fileFolderMapper.selectOne(Wrappers.<FileFolder>lambdaQuery()
				.eq(FileFolder::getOwnerType, OWNER_TYPE_BIZ)
				.eq(FileFolder::getBizType, bizType).eq(FileFolder::getBizId, bizId)
				.orderByAsc(FileFolder::getCreateAt).last("LIMIT 1"));
		if (existing != null) {
			BIZ_FOLDERS.put(cacheKey, existing.getId());
			return existing.getId();
		}
		FileFolder parent = fileFolderMapper.selectById(parentFolderId);
		if (parent == null) {
			return parentFolderId;
		}
		String name = bizFolderName(folderName, bizId);
		FileFolder folder = new FileFolder();
		folder.setParentId(parent.getId());
		folder.setName(name);
		folder.setOwnerType(OWNER_TYPE_BIZ);
		folder.setOwnerId(bizId);
		folder.setBizType(bizType);
		folder.setBizId(bizId);
		folder.setSortCode(0);
		FileFolder created = insertChild(parent, folder);
		BIZ_FOLDERS.put(cacheKey, created.getId());
		return created.getId();
	}

	@Override
	public String personalFolderId(String userId) {
		if (userId == null || userId.isBlank()) {
			return null;
		}
		FileFolder root = ensureRoot();
		FileFolder existing = fileFolderMapper.selectOne(Wrappers.<FileFolder>lambdaQuery()
				.eq(FileFolder::getParentId, ROOT_PARENT_ID)
				.eq(FileFolder::getOwnerType, OWNER_TYPE_USER)
				.eq(FileFolder::getOwnerId, userId)
				.eq(FileFolder::getName, PERSONAL_ROOT_NAME)
				.last("LIMIT 1"));
		if (existing != null) {
			return existing.getId();
		}
		FileFolder folder = new FileFolder();
		folder.setParentId(ROOT_PARENT_ID);
		folder.setName(PERSONAL_ROOT_NAME);
		folder.setOwnerType(OWNER_TYPE_USER);
		folder.setOwnerId(userId);
		folder.setSortCode(ROOT_SORT_CODE + 1);
		return insertRootChild(folder).getId();
	}

	@Override
	public String classRootId() {
		FileFolder root = ensureRoot();
		FileFolder folder = find(root.getId(), "班级资料");
		return folder != null ? folder.getId() : createChild(root, "班级资料").getId();
	}

	@Override
	public void renameBizFolder(String bizType, String bizId, String folderName) {
		FileFolder folder = findBizFolder(bizType, bizId);
		if (folder == null) {
			return;
		}
		String name = bizFolderName(folderName, bizId);
		if (name.equals(folder.getName())) {
			return;
		}
		FileFolder update = new FileFolder();
		update.setId(folder.getId());
		update.setName(name);
		try {
			fileFolderMapper.updateById(update);
		}
		catch (DuplicateKeyException ex) {
			log.debug("业务目录改名撞名，保持原名 bizType={} bizId={}", bizType, bizId);
		}
		evictAllProjectFolders();
	}

	@Override
	public void archiveBizFolder(String bizType, String bizId, boolean archived) {
		FileFolder folder = findBizFolder(bizType, bizId);
		if (folder == null) {
			return;
		}
		FileFolder update = new FileFolder();
		update.setId(folder.getId());
		update.setArchivedAt(archived ? new Date() : null);
		fileFolderMapper.updateById(update);
	}

	@Override
	public void trashBizFolder(String bizType, String bizId) {
		FileFolder folder = findBizFolder(bizType, bizId);
		if (folder == null) {
			return;
		}
		Date now = new Date();
		FileFolder trash = new FileFolder();
		trash.setId(folder.getId());
		trash.setDeletedAt(now);
		fileFolderMapper.updateById(trash);
		fileFolderMapper.deleteById(folder.getId());
		evictAllProjectFolders();
	}

	private FileFolder findBizFolder(String bizType, String bizId) {
		if (bizType == null || bizId == null || bizId.isBlank()) {
			return null;
		}
		return fileFolderMapper.selectOne(Wrappers.<FileFolder>lambdaQuery()
				.eq(FileFolder::getOwnerType, OWNER_TYPE_BIZ)
				.eq(FileFolder::getBizType, bizType).eq(FileFolder::getBizId, bizId)
				.orderByAsc(FileFolder::getCreateAt).last("LIMIT 1"));
	}

	private static String bizCacheKey(String bizType, String bizId) {
		return bizType + ":" + bizId;
	}

	/** 目录名：业务名（短码），与前端 FolderTree 的短码识别一致 */
	private static String bizFolderName(String displayName, String bizId) {
		String base = displayName == null || displayName.isBlank() ? bizId : displayName.trim();
		if (base.length() > 48) {
			base = base.substring(0, 48);
		}
		return base + "（" + shortCode(bizId) + "）";
	}

	@Override
	public LinkedHashMap<String, String> catalog() {
		FileFolder root = ensureRoot();
		List<FileFolder> children = selectChildren(root.getId());
		Set<String> present = new HashSet<>();
		children.forEach(folder -> present.add(folder.getName()));
		boolean created = false;
		for (String name : CATEGORY_NAMES) {
			if (!present.contains(name)) {
				createChild(root, name);
				created = true;
			}
		}
		if (created) {
			children = selectChildren(root.getId());
		}
		LinkedHashMap<String, String> catalog = new LinkedHashMap<>();
		children.forEach(folder -> catalog.put(folder.getId(), folder.getName()));
		return catalog;
	}

	private FileFolder ensureRoot() {
		FileFolder root = fileFolderMapper.selectOne(Wrappers.<FileFolder>lambdaQuery()
				.eq(FileFolder::getOwnerType, OWNER_TYPE_SYSTEM).eq(FileFolder::getOwnerId, OWNER_ID)
				.eq(FileFolder::getParentId, ROOT_PARENT_ID).eq(FileFolder::getName, ROOT_NAME).last("LIMIT 1"));
		if (root != null) {
			return root;
		}
		FileFolder folder = new FileFolder();
		folder.setParentId(ROOT_PARENT_ID);
		folder.setName(ROOT_NAME);
		folder.setOwnerType(OWNER_TYPE_SYSTEM);
		folder.setOwnerId(OWNER_ID);
		folder.setSortCode(ROOT_SORT_CODE);
		try {
			return insertRootChild(folder);
		}
		catch (DuplicateKeyException ex) {
			FileFolder concurrent = find(ROOT_PARENT_ID, ROOT_NAME);
			if (concurrent == null) {
				throw ex;
			}
			return concurrent;
		}
	}

	private FileFolder find(String parentId, String name) {
		return fileFolderMapper.selectOne(Wrappers.<FileFolder>lambdaQuery()
				.eq(FileFolder::getOwnerType, OWNER_TYPE_SYSTEM).eq(FileFolder::getOwnerId, OWNER_ID)
				.eq(FileFolder::getParentId, parentId).eq(FileFolder::getName, name).last("LIMIT 1"));
	}

	private FileFolder createChild(FileFolder root, String name) {
		FileFolder folder = new FileFolder();
		folder.setParentId(root.getId());
		folder.setName(name);
		folder.setOwnerType(OWNER_TYPE_SYSTEM);
		folder.setOwnerId(OWNER_ID);
		folder.setSortCode(sortCodeOf(name));
		try {
			return insertChild(root, folder);
		}
		catch (DuplicateKeyException ex) {
			FileFolder concurrent = find(root.getId(), name);
			if (concurrent == null) {
				throw ex;
			}
			return concurrent;
		}
	}

	/** 在父目录下插入：统一算 id/path/depth */
	private FileFolder insertChild(FileFolder parent, FileFolder folder) {
		String id = IdWorker.getIdStr();
		int depth = (parent.getDepth() == null ? 1 : parent.getDepth()) + 1;
		folder.setId(id);
		folder.setPath(parent.getPath() + "/" + id);
		folder.setDepth(depth);
		fileFolderMapper.insert(folder);
		return folder;
	}

	private FileFolder insertRootChild(FileFolder folder) {
		String id = IdWorker.getIdStr();
		folder.setId(id);
		folder.setPath("/" + id);
		folder.setDepth(ROOT_DEPTH);
		fileFolderMapper.insert(folder);
		return folder;
	}

	private List<FileFolder> selectChildren(String parentId) {
		return fileFolderMapper.selectList(Wrappers.<FileFolder>lambdaQuery()
				.eq(FileFolder::getOwnerType, OWNER_TYPE_SYSTEM).eq(FileFolder::getOwnerId, OWNER_ID)
				.eq(FileFolder::getParentId, parentId)
				.orderByAsc(FileFolder::getSortCode, FileFolder::getName));
	}

	private static String shortCode(String id) {
		return id.length() <= 6 ? id : id.substring(id.length() - 6);
	}

	private static String nameOf(String origin) {
		return switch (origin == null ? "" : origin.trim()) {
			case "answer" -> DRAWER_ANSWER;
			case "question" -> "题目图片";
			case "project" -> DRAWER_PROJECT;
			case "course" -> DRAWER_COURSE;
			case "logo", "theme" -> "系统资源";
			case "imported" -> "导入产物";
			case "export" -> "导出产物";
			case "class" -> "班级资料";
			default -> "其它";
		};
	}

	private static int sortCodeOf(String name) {
		int index = CATEGORY_NAMES.indexOf(name);
		return index < 0 ? CATEGORY_NAMES.size() : index + 1;
	}

}
