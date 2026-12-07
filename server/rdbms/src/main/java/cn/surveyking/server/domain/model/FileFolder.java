package cn.surveyking.server.domain.model;

import cn.surveyking.server.core.model.BaseModel;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.experimental.Accessors;

import java.util.Date;

/** 文件柜目录：parent_id 邻里关系 + path 存 id 链（/a/b/c），移动即改前缀，depth 上限 8 */
@TableName("t_file_folder")
@Data
@EqualsAndHashCode(callSuper = false)
@Accessors(chain = true)
public class FileFolder extends BaseModel {

	private String parentId;

	private String name;

	private String path;

	private Integer depth;

	private Integer sortCode;

	/** user / dept / role */
	private String ownerType;

	private String ownerId;

	/** 业务类型：repo/project/answer/class/course；空表示系统抽屉或个人目录 */
	private String bizType;

	/** 业务对象 id，与 bizType 一起定位业务归档目录 */
	private String bizId;

	/** 业务对象归档时间；非空表示目录只读 */
	private java.util.Date archivedAt;

	private String storagePlatform;

	private Date deletedAt;

}
