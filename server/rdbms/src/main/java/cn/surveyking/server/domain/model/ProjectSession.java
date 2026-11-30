package cn.surveyking.server.domain.model;

import cn.surveyking.server.core.model.BaseModel;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.util.Date;

/** t_project_session：试卷的一次实际发放（名称 + 时间窗 + 发给谁），答卷归属到它 */
@TableName(value = "t_project_session")
@Data
@EqualsAndHashCode(callSuper = false)
public class ProjectSession extends BaseModel {

	private String projectId;

	private String name;

	private String token;

	private Date startAt;

	private Date endAt;

	private Integer status;

	private String classIds;

	@TableField(value = "is_default")
	private Boolean isDefault;

}
