// t_ai_job 持久化实体，记录 AI 异步长任务的状态、进度、参数与结果快照。
package cn.surveyking.server.domain.model;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.util.Date;

@Data
@TableName("t_ai_job")
public class AiJobEntity {

	@TableId(type = IdType.INPUT)
	private String id;

	private String scene;

	private String bizId;

	private String ownerId;

	private String status;

	private Integer progress;

	private Integer totalItems;

	private Integer doneItems;

	private Integer failedItems;

	private Boolean cancelFlag;

	private String paramsJson;

	private String resultJson;

	private String errorCode;

	private String errorMessage;

	private Date createAt;

	private Date updateAt;

	private Date finishedAt;

}
