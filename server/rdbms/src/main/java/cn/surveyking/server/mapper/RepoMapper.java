package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.dto.RepoQuestionTypeTotalView;
import cn.surveyking.server.domain.dto.TemplateTagTotalView;
import cn.surveyking.server.domain.model.Repo;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;




public interface RepoMapper extends BaseMapper<Repo> {

	/** 题库中问题按照标签分类统计数量 */
	List<TemplateTagTotalView> selectRepoTemplateTags(String repoId);

	/** 题库中按照问题分类统计数量 */
	List<RepoQuestionTypeTotalView> selectRepoQuestionTypes(String repoId);

	/** 题库归属的 category 前缀一次换掉（分类改名时调用） */
	@Update("update t_repo set category = concat(#{newPath}, substring(category, char_length(#{oldPath}) + 1))"
			+ " where category = #{oldPath} or left(category, char_length(#{oldPath}) + 1) = concat(#{oldPath}, '/')")
	int updateCategoryPrefix(@Param("oldPath") String oldPath, @Param("newPath") String newPath);

	/** 分类子树（含自身）下的题库数，删分类前用它拦住「分类里还有题库」 */
	@Select("select count(*) from t_repo where category = #{path}"
			+ " or left(category, char_length(#{path}) + 1) = concat(#{path}, '/')")
	long countReposInCategory(@Param("path") String path);

	/** 分类子树里最长的 category 字符数，改名放长前用它判断 t_repo.category(64) 会不会溢出 */
	@Select("select max(char_length(category)) from t_repo where category = #{path}"
			+ " or left(category, char_length(#{path}) + 1) = concat(#{path}, '/')")
	Integer selectMaxRepoCategoryLength(@Param("path") String path);

}
