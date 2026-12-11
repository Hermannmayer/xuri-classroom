// t_ai_job_item 持久化实体，记录 AI 异步任务子项执行状态、增量产出及失败重试次数。
package cn.surveyking.server.domain.model;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.util.Date;

@Data
@TableName("t_ai_job_item")
public class AiJobItemEntity {

	@TableId(type = IdType.INPUT)
	private String id;

	private String jobId;

	private Integer batchNo;

	private String targetId;

	private String targetTitle;

	private String status;

	private Integer retryCount;

	private String payloadJson;

	private String errorCode;

	private String errorMessage;

	private Date createAt;

	private Date updateAt;

}
