package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.model.RepoTag;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Update;

/** t_repo_tag 基础查询；规范化、合并由 RepoTagService 负责 */
public interface RepoTagMapper extends BaseMapper<RepoTag> {

	/**
	 * 重算使用计数：tag 列是 JSON 数组，用 json_contains 判断某题是否用了这个标签。
	 * repoId 为空时统计全站。
	 */
	@Update("update t_repo_tag rt set use_count = ("
			+ "  select count(*) from t_template t"
			+ "  where t.tag is not null and t.tag <> ''"
			+ "    and (#{repoId} is null or t.repo_id = #{repoId})"
			+ "    and json_contains(cast(t.tag as json), json_quote(rt.name))"
			+ ") where (#{repoId} is null or rt.repo_id = #{repoId})")
	int refreshUseCount(@Param("repoId") String repoId);
}
