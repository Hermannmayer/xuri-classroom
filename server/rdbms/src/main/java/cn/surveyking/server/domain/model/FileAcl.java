package cn.surveyking.server.domain.model;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.experimental.Accessors;

import java.util.Date;

/** 文件/目录的访问控制项：主体是用户、班级（存成 dept）或角色，文件与目录二选一 */
@TableName("t_file_acl")
@Data
@EqualsAndHashCode(callSuper = false)
@Accessors(chain = true)
public class FileAcl {

	@TableId(type = IdType.ASSIGN_ID)
	private String id;

	private String fileId;

	private String folderId;

	/** user / dept / role */
	private String subjectType;

	private String subjectId;

	/** read / write */
	private String permission;

	private Date expireAt;

	private Date createAt;

}
