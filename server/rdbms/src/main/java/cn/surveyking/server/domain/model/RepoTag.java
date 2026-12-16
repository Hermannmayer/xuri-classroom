package cn.surveyking.server.domain.model;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.experimental.Accessors;

import java.util.Date;

/** 题库标签字典：normalized 去重，status 区分已确认与 AI 新建待确认，merged_to 记录合并去向 */
@TableName("t_repo_tag")
@Data
@Accessors(chain = true)
public class RepoTag {

	public static final String STATUS_APPROVED = "approved";

	public static final String STATUS_PENDING = "pending";

	public static final String SOURCE_MANUAL = "manual";

	public static final String SOURCE_AI = "ai";

	@TableId(type = IdType.ASSIGN_ID)
	private String id;

	private String repoId;

	private String name;

	private String normalized;

	private String groupName;

	private String status;

	private String source;

	private String mergedTo;

	private Integer useCount;

	private Date createAt;

	private String createBy;
}
