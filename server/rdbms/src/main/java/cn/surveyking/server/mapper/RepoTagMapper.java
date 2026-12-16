package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.model.RepoTag;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Update;

/** t_repo_tag 基础查询；规范化、合并由 RepoTagService 负责 */
public interface RepoTagMapper extends BaseMapper<RepoTag> {

	/**
	 * 重算使用计数：
	 * - 题库独立标签（rt.repo_id IS NOT NULL）：仅统计所属题库下的题目；
	 * - 全局通用标签（rt.repo_id IS NULL）：统计全站题目。
	 */
	@Update("update t_repo_tag rt set use_count = ("
			+ "  select count(*) from t_template t"
			+ "  where t.tag is not null and t.tag <> ''"
			+ "    and (rt.repo_id is null or t.repo_id = rt.repo_id)"
			+ "    and json_contains(cast(t.tag as json), json_quote(rt.name))"
			+ ") where (#{repoId} is null or rt.repo_id = #{repoId})")
	int refreshUseCount(@Param("repoId") String repoId);

}
