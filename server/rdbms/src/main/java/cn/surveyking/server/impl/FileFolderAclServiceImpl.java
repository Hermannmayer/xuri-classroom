package cn.surveyking.server.impl;

import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.service.FileFolderAclService;
import cn.surveyking.server.service.UserDeptScopeService;
import com.baomidou.mybatisplus.core.toolkit.IdWorker;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/** 文件夹单独授权实现：支持授权给指定个人/学员(user)、部门/班级(dept)或角色(role)，支持子树继承与过期自动失效。 */
@Service
public class FileFolderAclServiceImpl implements FileFolderAclService {

	private static final Logger log = LoggerFactory.getLogger(FileFolderAclServiceImpl.class);

	private static final Set<String> VALID_SUBJECTS = Set.of("user", "dept", "role");

	private static final Set<String> VALID_PERMS = Set.of("read", "upload", "manage");

	@Autowired(required = false)
	private JdbcTemplate jdbcTemplate;

	@Autowired(required = false)
	private FileFolderMapper fileFolderMapper;

	@Autowired(required = false)
	private UserDeptScopeService userDeptScopeService;

	@EventListener(ApplicationReadyEvent.class)
	public void ensureTable() {
		if (jdbcTemplate == null) {
			return;
		}
		try {
			jdbcTemplate.execute("""
					CREATE TABLE IF NOT EXISTS t_file_folder_acl (
					  id VARCHAR(64) NOT NULL PRIMARY KEY,
					  folder_id VARCHAR(64) NOT NULL,
					  subject_type VARCHAR(24) NOT NULL,
					  subject_id VARCHAR(64) NOT NULL,
					  permission VARCHAR(24) NOT NULL,
					  inherit_children TINYINT(1) NOT NULL DEFAULT 1,
					  expire_at DATETIME NULL,
					  create_by VARCHAR(64) NULL,
					  create_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
					  INDEX idx_ff_acl_folder (folder_id),
					  INDEX idx_ff_acl_subject (subject_type, subject_id)
					) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
					""");
		}
		catch (Exception ex) {
			log.debug("初始化 t_file_folder_acl 跳过: {}", ex.getMessage());
		}
	}

	@Override
	public List<Map<String, Object>> listGrants(String folderId) {
		assertCanManageFolderAcl(folderId);
		if (jdbcTemplate == null) {
			return List.of();
		}
		return jdbcTemplate.queryForList(
				"SELECT id, folder_id AS folderId, subject_type AS subjectType, subject_id AS subjectId, "
						+ "permission, inherit_children AS inheritChildren, expire_at AS expireAt, "
						+ "create_by AS createBy, create_at AS createAt "
						+ "FROM t_file_folder_acl WHERE folder_id = ? ORDER BY create_at DESC",
				folderId);
	}

	@Override
	public Map<String, Object> saveGrant(String folderId, String subjectType, String subjectId, String permission,
			boolean inheritChildren, Date expireAt) {
		assertCanManageFolderAcl(folderId);
		String normSubject = StringUtils.trimToEmpty(subjectType).toLowerCase(Locale.ROOT);
		String normPerm = StringUtils.trimToEmpty(permission).toLowerCase(Locale.ROOT);
		if (!VALID_SUBJECTS.contains(normSubject) || !VALID_PERMS.contains(normPerm)
				|| StringUtils.isBlank(subjectId)) {
			throw new IllegalArgumentException("授权主体或权限参数不合法");
		}
		String id = IdWorker.get32UUID();
		String uid = SecurityContextUtils.getUserId();
		Date now = new Date();
		jdbcTemplate.update(
				"INSERT INTO t_file_folder_acl (id, folder_id, subject_type, subject_id, permission, inherit_children, expire_at, create_by, create_at) "
						+ "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
				id, folderId, normSubject, subjectId.trim(), normPerm, inheritChildren ? 1 : 0, expireAt, uid, now);
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("id", id);
		out.put("folderId", folderId);
		out.put("subjectType", normSubject);
		out.put("subjectId", subjectId.trim());
		out.put("permission", normPerm);
		out.put("inheritChildren", inheritChildren);
		out.put("expireAt", expireAt);
		return out;
	}

	@Override
	public void deleteGrant(String folderId, String grantId) {
		assertCanManageFolderAcl(folderId);
		if (jdbcTemplate != null && StringUtils.isNotBlank(grantId)) {
			jdbcTemplate.update("DELETE FROM t_file_folder_acl WHERE id = ? AND folder_id = ?", grantId, folderId);
		}
	}

	@Override
	public boolean canAccessFolder(String userId, String folderId, String requiredPermission) {
		if (jdbcTemplate == null || StringUtils.isBlank(userId) || StringUtils.isBlank(folderId)) {
			return false;
		}
		int reqRank = permRank(requiredPermission);
		if (SecurityContextUtils.isAdmin() || SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			return true;
		}
		Set<String> deptScope = userDeptScopeService != null ? userDeptScopeService.resolveDeptScope(userId) : Set.of();
		Date now = new Date();
		String cursor = folderId;
		Set<String> visited = new HashSet<>();
		int depth = 0;
		while (StringUtils.isNotBlank(cursor) && !"0".equals(cursor) && visited.add(cursor) && depth++ < 20) {
			boolean isDirect = depth == 1;
			String sql = isDirect
					? "SELECT subject_type AS subjectType, subject_id AS subjectId, permission, expire_at AS expireAt "
							+ "FROM t_file_folder_acl WHERE folder_id = ?"
					: "SELECT subject_type AS subjectType, subject_id AS subjectId, permission, expire_at AS expireAt "
							+ "FROM t_file_folder_acl WHERE folder_id = ? AND inherit_children = 1";
			List<Map<String, Object>> grants = jdbcTemplate.queryForList(sql, cursor);
			for (Map<String, Object> g : grants) {
				Object expObj = g.get("expireAt");
				if (expObj instanceof Date exp && exp.before(now)) {
					continue;
				}
				String perm = g.get("permission") == null ? "" : String.valueOf(g.get("permission"));
				if (permRank(perm) < reqRank) {
					continue;
				}
				String st = g.get("subjectType") == null ? "" : String.valueOf(g.get("subjectType"));
				String sid = g.get("subjectId") == null ? "" : String.valueOf(g.get("subjectId"));
				if ("user".equals(st) && Objects.equals(userId, sid)) {
					return true;
				}
				if ("dept".equals(st) && deptScope.contains(sid)) {
					return true;
				}
				if ("role".equals(st) && SecurityContextUtils.hasAuthority("ROLE_" + sid)) {
					return true;
				}
			}
			if (fileFolderMapper == null) {
				break;
			}
			FileFolder f = fileFolderMapper.selectById(cursor);
			if (f == null || StringUtils.isBlank(f.getParentId())) {
				break;
			}
			cursor = f.getParentId();
		}
		return false;
	}

	private void assertCanManageFolderAcl(String folderId) {
		if (StringUtils.isBlank(folderId)) {
			throw new IllegalArgumentException("文件夹ID不能为空");
		}
		if (SecurityContextUtils.isAdmin() || SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			return;
		}
		if (fileFolderMapper != null) {
			FileFolder folder = fileFolderMapper.selectById(folderId);
			String uid = SecurityContextUtils.getUserId();
			if (folder != null && uid != null && Objects.equals(folder.getCreateBy(), uid)) {
				return;
			}
		}
		throw new AccessDeniedException("无权管理该文件夹的授权");
	}

	private int permRank(String perm) {
		if (perm == null) {
			return 0;
		}
		return switch (perm.trim().toLowerCase(Locale.ROOT)) {
			case "manage" -> 3;
			case "upload" -> 2;
			case "read" -> 1;
			default -> 0;
		};
	}

}
