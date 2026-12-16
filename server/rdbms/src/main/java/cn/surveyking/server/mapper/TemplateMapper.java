package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.model.Template;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Update;

public interface TemplateMapper extends BaseMapper<Template> {

	/**
	 * 标签改名/合并：tag 列存的是 JSON 数组（["保育","急救"]）。
	 * repoId 有值时仅修改该题库下的题目，repoId 为空时作用于全站（全局通用标签）。
	 * 先用 json_search 找到精确路径，若题目已包含目标标签则直接移除旧标签避免重复，否则用 json_replace 原地替换。
	 */
	@Update("update t_template set tag = cast("
			+ "case when json_contains(cast(tag as json), json_quote(#{to})) "
			+ "then json_remove(cast(tag as json), json_unquote(json_search(cast(tag as json), 'one', #{from}))) "
			+ "else json_replace(cast(tag as json), json_unquote(json_search(cast(tag as json), 'one', #{from})), #{to}) "
			+ "end as char) "
			+ "where (#{repoId} is null or repo_id = #{repoId}) "
			+ "and tag is not null and tag <> '' "
			+ "and json_search(cast(tag as json), 'one', #{from}) is not null")
	int renameTag(@Param("repoId") String repoId, @Param("from") String from, @Param("to") String to);

	/** 从题目里移除某个标签；repoId 有值时仅影响该题库，数组删空时置空，不留 [] */
	@Update("update t_template set tag = nullif(cast(json_remove(cast(tag as json), json_unquote("
			+ "json_search(cast(tag as json), 'one', #{name}))) as char), '[]') "
			+ "where (#{repoId} is null or repo_id = #{repoId}) "
			+ "and tag is not null and tag <> '' "
			+ "and json_search(cast(tag as json), 'one', #{name}) is not null")
	int removeTag(@Param("repoId") String repoId, @Param("name") String name);

}
