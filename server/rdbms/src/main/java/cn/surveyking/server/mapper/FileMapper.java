package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.model.File;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;
import org.springframework.cache.annotation.Cacheable;

import java.io.Serializable;
import java.util.Collection;
import java.util.Date;
import java.util.List;
import java.util.Set;

/** t_file 的查询入口；回收站相关语句必须写原生 SQL，因为 @TableLogic 会把 is_deleted=1 的行整体过滤掉 */
public interface FileMapper extends BaseMapper<File> {

	@Cacheable(cacheNames = "fileCache", key = "#id", unless = "#result == null")
	File selectById(Serializable id);

	Long selectTotalSizeByProjectId(String projectId);

	Long selectTotalPublicSize();

	/** 某个用户占用的字节数（未删除文件），个人/老师档位配额用 */
	@Select("select coalesce(sum(file_size), 0) from t_file where is_deleted = 0 and create_by = #{createBy}")
	Long selectTotalSizeByCreateBy(@Param("createBy") String createBy);

	/** 某个来源占用的字节数（未删除文件），课程档位配额用 */
	@Select("select coalesce(sum(file_size), 0) from t_file where is_deleted = 0 and origin = #{origin}")
	Long selectTotalSizeByOrigin(@Param("origin") String origin);

	/** 回收站占用：行数与字节数，用于看板提示「磁盘何时能回收」 */
	@Select("select count(*) as c, coalesce(sum(file_size), 0) as b from t_file where is_deleted = 1")
	java.util.Map<String, Object> selectTrashTotal();

	@Select("select id, original_name, create_by, file_path, thumb_file_path, storage_type, storage_platform, answer_id, origin, shared, visibility, deleted_at, deleted_by"
			+ " from t_file where id = #{id} and is_deleted = 1")
	File selectTrashedById(@Param("id") String id);

	@Select("select id, create_by, file_path, thumb_file_path, storage_type, storage_platform, answer_id, origin"
			+ " from t_file where is_deleted = 1 and deleted_at is not null and deleted_at < #{cutoff}"
			+ " order by id limit #{limit}")
	List<File> selectExpiredTrash(@Param("cutoff") Date cutoff, @Param("limit") int limit);

	@Update("update t_file set is_deleted = 0, deleted_at = null, deleted_by = null where id = #{id}")
	int restoreTrashed(@Param("id") String id);

	@Delete("delete from t_file where id = #{id}")
	int deletePhysically(@Param("id") String id);

	Set<String> selectReferencedPaths(@Param("paths") Collection<String> paths,
			@Param("excludeIds") Collection<String> excludeIds);

	/** 每个文件被多少个业务对象引用；没有引用记录的文件不会出现在结果里 */
	List<java.util.Map<String, Object>> selectRefCounts(@Param("fileIds") Collection<String> fileIds);

	Set<String> selectExistingPaths(@Param("platform") String platform,
			@Param("paths") Collection<String> paths);

	com.baomidou.mybatisplus.core.metadata.IPage<File> selectTrashedPage(
			com.baomidou.mybatisplus.core.metadata.IPage<File> page, @Param("createBy") String createBy,
			@Param("keyword") String keyword, @Param("deletedFrom") Date deletedFrom,
			@Param("deletedTo") Date deletedTo);

}
