package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.model.FileFolder;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.Date;
import java.util.List;
import java.util.Map;

/** t_file_folder 的基础查询；目录树的递归与路由由服务层负责 */
public interface FileFolderMapper extends BaseMapper<FileFolder> {

	/** 整棵子树的 path 与 depth 一次改完；原生 SQL 不受 @TableLogic 约束，谓词里自己带 is_deleted = 0 */
	@Update("update t_file_folder set path = concat(#{newPrefix}, substring(path, length(#{oldPath}) + 1)),"
			+ " depth = depth + #{delta}"
			+ " where is_deleted = 0 and (id = #{id} or path like concat(#{oldPath}, '/%'))")
	int updateSubtreePath(@Param("id") String id, @Param("oldPath") String oldPath, @Param("newPrefix") String newPrefix,
			@Param("delta") int delta);

	/** 子树（含根）里还没删除的文件数，删除目录前用它拦住「目录里还有文件」 */
	@Select("select count(*) from t_file f join t_file_folder d on f.folder_id = d.id"
			+ " where f.is_deleted = 0 and (d.id = #{id} or d.path like concat(#{path}, '/%'))")
	long countFilesInSubtree(@Param("id") String id, @Param("path") String path);

	/** 已删目录（回收站用）：绕过 @TableLogic 取 is_deleted = 1 的行，带原父目录名与子树内文件数 */
	@Select("select d.id, d.name, d.parent_id, d.path, d.owner_id, d.deleted_at, p.name as parent_name,"
			+ " (select count(*) from t_file f where f.is_deleted = 1 and f.folder_id in"
			+ " (select id from t_file_folder c where c.id = d.id or c.path like concat(d.path, '/%'))) as file_count"
			+ " from t_file_folder d left join t_file_folder p on p.id = d.parent_id"
			+ " where d.is_deleted = 1 order by d.deleted_at desc")
	List<Map<String, Object>> selectTrashedFolders();

	/** 还原目录子树：清 is_deleted 与 deleted_at；改名过的由服务层还原原名 */
	@Update("update t_file_folder set is_deleted = 0, deleted_at = null"
			+ " where id = #{id} or path like concat(#{path}, '/%')")
	int restoreSubtree(@Param("id") String id, @Param("path") String path);

	/** 彻底删除目录子树：物理删行 */
	@Delete("delete from t_file_folder where id = #{id} or path like concat(#{path}, '/%')")
	int purgeSubtree(@Param("id") String id, @Param("path") String path);

	/** 子树里已经在回收站的文件 id，彻底删目录时一起清 */
	@Select("select f.id from t_file f join t_file_folder d on f.folder_id = d.id"
			+ " where f.is_deleted = 1 and (d.id = #{id} or d.path like concat(#{path}, '/%'))")
	List<String> selectSubtreeTrashedFileIds(@Param("id") String id, @Param("path") String path);

	/** 取已删目录（绕过 @TableLogic） */
	@Select("select id, parent_id, name, path, depth, sort_code, owner_type, owner_id, storage_platform, deleted_at"
			+ " from t_file_folder where id = #{id} and is_deleted = 1")
	FileFolder selectTrashedById(@Param("id") String id);

	/** 每个目录（含子目录）里第一张可见图片的 id，用于目录封面；一次查完避免 N+1，非管理员仅看公开或本人图片 */
	@Select("<script>select folder_id, min(id) as cover_id from t_file where is_deleted = 0 and folder_id is not null"
			+ "<if test='!canManage'> and (visibility = 1 or create_by = #{userId})</if>"
			+ " and (mime_type like 'image/%' or lower(original_name) regexp '\\\\.(png|jpe?g|gif|bmp|webp|ico|svg)$')"
			+ " group by folder_id</script>")
	List<Map<String, Object>> selectFolderCovers(@Param("userId") String userId, @Param("canManage") boolean canManage);

	/** 子树（含根）里还没删除的目录 id，删除目录时整棵一起软删 */
	@Select("select id from t_file_folder where is_deleted = 0"
			+ " and (id = #{id} or path like concat(#{path}, '/%'))")
	List<String> selectSubtreeFolderIds(@Param("id") String id, @Param("path") String path);

	/** 子树（含根）里还没删除的文件 id 与创建人，删除目录时据此判断哪些能进回收站 */
	@Select("select f.id, f.create_by from t_file f join t_file_folder d on f.folder_id = d.id"
			+ " where f.is_deleted = 0 and (d.id = #{id} or d.path like concat(#{path}, '/%'))")
	List<Map<String, Object>> selectSubtreeFileOwners(@Param("id") String id, @Param("path") String path);

	/** 回收站里超过保留期的目录（深的后代先出，避免父目录先被删后子树失去参照） */
	@Select("select id, parent_id, name, path, depth, owner_type, owner_id, deleted_at from t_file_folder"
			+ " where is_deleted = 1 and deleted_at is not null and deleted_at < #{cutoff}"
			+ " order by depth desc, deleted_at asc limit #{limit}")
	List<FileFolder> selectExpiredTrashedFolders(@Param("cutoff") Date cutoff, @Param("limit") int limit);

	/** 子树里仍在回收站、尚未被文件清理任务收走的文件数；大于 0 时先不删目录 */
	@Select("select count(*) from t_file f join t_file_folder d on f.folder_id = d.id"
			+ " where f.is_deleted = 1 and (d.id = #{id} or d.path like concat(#{path}, '/%'))")
	long countTrashedFilesInSubtree(@Param("id") String id, @Param("path") String path);

	/** 疑似空目录：没有任何未删除文件、也没有未删除子目录；业务对象是否还在由服务层判断 */
	@Select("select d.id, d.parent_id, d.path, d.depth, d.owner_type, d.owner_id, d.name, d.biz_type, d.biz_id"
			+ " from t_file_folder d"
			+ " where d.is_deleted = 0 and d.owner_type in ('system', 'biz') and d.depth >= 3"
			+ " and not exists (select 1 from t_file f where f.folder_id = d.id and f.is_deleted = 0)"
			+ " and not exists (select 1 from t_file_folder c where c.parent_id = d.id and c.is_deleted = 0)"
			+ " order by d.depth desc limit 500")
	List<FileFolder> selectEmptySystemFolders();

	/** 子树（含根）的最大层级，移动前用它判断会不会超过 8 层 */
	@Select("select max(depth) from t_file_folder where is_deleted = 0"
			+ " and (id = #{id} or path like concat(#{path}, '/%'))")
	Integer selectSubtreeMaxDepth(@Param("id") String id, @Param("path") String path);

}
