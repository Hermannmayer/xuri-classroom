package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.model.Template;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Update;





public interface TemplateMapper extends BaseMapper<Template> {

	/**
	 * 标签改名：tag 列存的是 JSON 数组（["保育","急救"]），只能按元素替换。
	 * 用 JSON 函数精确替换整个元素，避免把「保育」误替换掉「保育员」。
	 */
	@Update("update t_template set tag = cast(json_replace(cast(tag as json), json_quote(#{from}), "
			+ "json_quote(#{to})) as char) "
			+ "where tag is not null and tag <> '' "
			+ "and json_contains(cast(tag as json), json_quote(#{from}))")
	int renameTag(@Param("from") String from, @Param("to") String to);

	/** 从每道题的标签数组里移除某个标签；数组删空时置空，不留 [] */
	@Update("update t_template set tag = nullif(json_remove(cast(tag as json), json_unquote("
			+ "json_search(cast(tag as json), 'one', #{name}))), json_array()) "
			+ "where tag is not null and tag <> '' "
			+ "and json_contains(cast(tag as json), json_quote(#{name}))")
	int removeTag(@Param("name") String name);
}