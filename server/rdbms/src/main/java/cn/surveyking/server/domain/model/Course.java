// 课程目录实体，对应 t_course 表。
package cn.surveyking.server.domain.model;

import cn.surveyking.server.core.model.BaseModel;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.EqualsAndHashCode;

@Data
@TableName("t_course")
@EqualsAndHashCode(callSuper = true)
public class Course extends BaseModel {

	private String name;

	private String code;

	private String category;

	private String description;

	private Integer totalHours;

	private String orgDeptId;

	private Boolean shared;

	private String defaultRepoId;

	private String folderId;

	private Integer status;

}
