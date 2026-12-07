package cn.surveyking.server.impl;

import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.service.FileCatalogService;
import com.baomidou.mybatisplus.core.toolkit.IdWorker;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;

/** 系统预设分类目录：owner_type=system + owner_id=catalog，按文件来源落位，表里缺目录时自动补齐 */
@Service
@Transactional(rollbackFor = Exception.class)
@RequiredArgsConstructor
public class FileCatalogServiceImpl implements FileCatalogService {

	private static final String OWNER_TYPE = "system";

	private static final String OWNER_ID = "catalog";

	private static final String ROOT_PARENT_ID = "0";

	private static final String ROOT_NAME = "系统分类";

	private static final int ROOT_DEPTH = 1;

	private static final int CHILD_DEPTH = 2;

	private static final int ROOT_SORT_CODE = -1;

	private static final List<String> CATEGORY_NAMES = List.of("考试附件", "题目图片", "试卷与题库", "课程资料", "系统资源", "导入产物",
			"导出产物", "班级资料", "其它");

	private static final java.util.concurrent.ConcurrentMap<String, String> PROJECT_FOLDERS = new java.util.concurrent.ConcurrentHashMap<>();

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
		String drawerName = "answer".equals(origin) ? "考试附件" : "试卷与题库";
		PROJECT_FOLDERS.remove(drawerName + "/" + projectId);
	}

	@Override
	public void evictAllProjectFolders() {
		PROJECT_FOLDERS.clear();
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
		String drawerName = "answer".equals(origin) ? "考试附件" : "试卷与题库";
		String cacheKey = drawerName + "/" + projectId;
		String cached = PROJECT_FOLDERS.get(cacheKey);
		if (cached != null) {
			return cached;
		}
		String parentId = folderIdFor(origin);
		String base = projectName == null || projectName.isBlank() ? projectId : projectName.trim();
		if (base.length() > 48) {
			base = base.substring(0, 48);
		}
		String name = base + "（" + shortCode(projectId) + "）";
		FileFolder folder = fileFolderMapper.selectOne(Wrappers.<FileFolder>lambdaQuery()
				.eq(FileFolder::getOwnerType, OWNER_TYPE).eq(FileFolder::getOwnerId, OWNER_ID)
				.eq(FileFolder::getParentId, parentId).eq(FileFolder::getName, name).last("LIMIT 1"));
		if (folder == null) {
			FileFolder parent = fileFolderMapper.selectById(parentId);
			if (parent == null) {
				return parentId;
			}
			folder = createChild(parent, name);
		}
		PROJECT_FOLDERS.put(cacheKey, folder.getId());
		return folder.getId();
	}

	@Override
	public String classRootId() {
		FileFolder root = ensureRoot();
		FileFolder folder = find(root.getId(), "班级资料");
		return folder != null ? folder.getId() : createChild(root, "班级资料").getId();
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
				.eq(FileFolder::getOwnerType, OWNER_TYPE).eq(FileFolder::getOwnerId, OWNER_ID)
				.eq(FileFolder::getParentId, ROOT_PARENT_ID).eq(FileFolder::getName, ROOT_NAME).last("LIMIT 1"));
		if (root != null) {
			return root;
		}
		String id = IdWorker.getIdStr();
		FileFolder folder = new FileFolder();
		folder.setId(id);
		folder.setParentId(ROOT_PARENT_ID);
		folder.setName(ROOT_NAME);
		folder.setPath("/" + id);
		folder.setDepth(ROOT_DEPTH);
		folder.setSortCode(ROOT_SORT_CODE);
		folder.setOwnerType(OWNER_TYPE);
		folder.setOwnerId(OWNER_ID);
		try {
			fileFolderMapper.insert(folder);
			return folder;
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
				.eq(FileFolder::getOwnerType, OWNER_TYPE).eq(FileFolder::getOwnerId, OWNER_ID)
				.eq(FileFolder::getParentId, parentId).eq(FileFolder::getName, name).last("LIMIT 1"));
	}

	private FileFolder createChild(FileFolder root, String name) {
		String id = IdWorker.getIdStr();
		FileFolder folder = new FileFolder();
		folder.setId(id);
		folder.setParentId(root.getId());
		folder.setName(name);
		folder.setPath(root.getPath() + "/" + id);
		folder.setDepth(CHILD_DEPTH);
		folder.setSortCode(sortCodeOf(name));
		folder.setOwnerType(OWNER_TYPE);
		folder.setOwnerId(OWNER_ID);
		try {
			fileFolderMapper.insert(folder);
			return folder;
		}
		catch (DuplicateKeyException ex) {
			FileFolder concurrent = find(root.getId(), name);
			if (concurrent == null) {
				throw ex;
			}
			return concurrent;
		}
	}

	private List<FileFolder> selectChildren(String parentId) {
		return fileFolderMapper.selectList(Wrappers.<FileFolder>lambdaQuery()
				.eq(FileFolder::getOwnerType, OWNER_TYPE).eq(FileFolder::getOwnerId, OWNER_ID)
				.eq(FileFolder::getParentId, parentId)
				.orderByAsc(FileFolder::getSortCode, FileFolder::getName));
	}

	private static String shortCode(String id) {
		return id.length() <= 6 ? id : id.substring(id.length() - 6);
	}

	private static String nameOf(String origin) {
		return switch (origin == null ? "" : origin.trim()) {
			case "answer" -> "考试附件";
			case "question" -> "题目图片";
			case "project" -> "试卷与题库";
			case "course" -> "课程资料";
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
