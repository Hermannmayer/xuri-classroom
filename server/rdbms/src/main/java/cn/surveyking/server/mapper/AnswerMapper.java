package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.model.Answer;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.Collection;
import java.util.Date;
import java.util.List;
import java.util.Map;

public interface AnswerMapper extends BaseMapper<Answer> {

	/** 回收站列表：逻辑删除的行只能绕过 @TableLogic 用原生 SQL 查 */
	List<Answer> selectLogicDeleted(String projectId);

	List<String> selectProjectIdsByIds(@Param("ids") List<String> ids);

	void batchDestroy(List<String> ids);

	void restoreAnswer(List<String> ids);

	/** 同项目 + 同答题人已用的最大作答序号（含已逻辑删除的行，避免撞唯一键）；返回 没有历史答卷时返回 -1。 */
	Integer selectMaxAttemptNo(@Param("projectId") String projectId, @Param("createBy") String createBy);

	/** 同项目 + 同匿名主体 + 同姓名已用的最大作答序号；没有历史答卷时返回 -1。 */
	Integer selectMaxAnonymousAttemptNo(@Param("projectId") String projectId,
			@Param("anonymousSubjectId") String anonymousSubjectId, @Param("answererName") String answererName);

	/** 可物理清理的匿名答卷 id：已经逻辑删除、且删除时间早于 cutoff */
	List<String> selectPurgeableAnonymousIds(@Param("cutoff") Date cutoff, @Param("limit") int limit);

	/** 物理删除（真 DELETE），只给匿名答卷物理清理任务用 */
	int physicalDeleteByIds(@Param("ids") List<String> ids);

	/** 检查答卷是否存在（包含已逻辑删除的答卷，避免孤儿文件清理误删可恢复答卷的附件） */
	@Select("<script>select id from t_answer where id in "
			+ "<foreach collection='ids' item='id' open='(' separator=',' close=')'>#{id}</foreach></script>")
	List<String> selectExistingIdsIgnoreDeleted(@Param("ids") Collection<String> ids);

	/** 按天聚合答卷数量，避免报表统计全量加载 JSON */
	List<Map<String, Object>> selectDailyCounts(@Param("projectId") String projectId,
			@Param("includeAnonymous") boolean includeAnonymous, @Param("classId") String classId,
			@Param("startTime") Date startTime, @Param("endTime") Date endTime);

}
