package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.model.RepoCategory;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;







@Mapper
public interface RepoCategoryMapper extends BaseMapper<RepoCategory> {

	/** 分类子树（含自身）的登记行数，改名/删除前用它确认分类还在 */
	@Select("select count(*) from t_repo_category where path = #{path}"
			+ " or left(path, char_length(#{path}) + 1) = concat(#{path}, '/')")
	long countSubtree(@Param("path") String path);

	/** 整棵子分类的 path 一次换前缀（含自身），改名与移动时调用 */
	@Update("update t_repo_category set path = concat(#{newPath}, substring(path, char_length(#{oldPath}) + 1))"
			+ " where path = #{oldPath} or left(path, char_length(#{oldPath}) + 1) = concat(#{oldPath}, '/')")
	int updateSubtreePath(@Param("oldPath") String oldPath, @Param("newPath") String newPath);

	/** 移动分类后改写被移动节点自身的父级；子树内部的父子关系不变 */
	@Update("update t_repo_category set parent_id = #{parentId,jdbcType=VARCHAR} where path = #{path}")
	int updateParentId(@Param("path") String path, @Param("parentId") String parentId);

	/** 删除整棵子分类的登记行；子树里还有题库时一行都不删 */
	@Delete("delete from t_repo_category where (path = #{path}"
			+ " or left(path, char_length(#{path}) + 1) = concat(#{path}, '/'))"
			+ " and not exists (select 1 from t_repo r where r.category = #{path}"
			+ " or left(r.category, char_length(#{path}) + 1) = concat(#{path}, '/'))")
	int deleteEmptySubtreePath(@Param("path") String path);

}
