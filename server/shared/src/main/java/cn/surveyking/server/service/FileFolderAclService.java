package cn.surveyking.server.service;

import java.util.Date;
import java.util.List;
import java.util.Map;

/** 文件夹级 ACL 授权服务接口（支持 user / dept / role 主体与子树继承）。 */
public interface FileFolderAclService {

	List<Map<String, Object>> listGrants(String folderId);

	Map<String, Object> saveGrant(String folderId, String subjectType, String subjectId, String permission,
			boolean inheritChildren, Date expireAt);

	void deleteGrant(String folderId, String grantId);

	boolean canAccessFolder(String userId, String folderId, String requiredPermission);

}
