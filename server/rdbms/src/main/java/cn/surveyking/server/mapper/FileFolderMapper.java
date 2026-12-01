package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.model.FileFolder;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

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

	/** 子树（含根）里还没删除的目录 id，删除目录时整棵一起软删 */
	@Select("select id from t_file_folder where is_deleted = 0"
			+ " and (id = #{id} or path like concat(#{path}, '/%'))")
	List<String> selectSubtreeFolderIds(@Param("id") String id, @Param("path") String path);

	/** 子树（含根）里还没删除的文件 id 与创建人，删除目录时据此判断哪些能进回收站 */
	@Select("select f.id, f.create_by from t_file f join t_file_folder d on f.folder_id = d.id"
			+ " where f.is_deleted = 0 and (d.id = #{id} or d.path like concat(#{path}, '/%'))")
	List<Map<String, Object>> selectSubtreeFileOwners(@Param("id") String id, @Param("path") String path);

	/** 子树（含根）的最大层级，移动前用它判断会不会超过 8 层 */
	@Select("select max(depth) from t_file_folder where is_deleted = 0"
			+ " and (id = #{id} or path like concat(#{path}, '/%'))")
	Integer selectSubtreeMaxDepth(@Param("id") String id, @Param("path") String path);

}
