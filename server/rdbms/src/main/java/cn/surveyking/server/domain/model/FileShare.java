package cn.surveyking.server.domain.model;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.experimental.Accessors;

import java.util.Date;

/** 匿名下载链接：token 独立于文件 id，可撤销、可限时、可限次数，撤销即失效 */
@TableName("t_file_share")
@Data
@EqualsAndHashCode(callSuper = false)
@Accessors(chain = true)
public class FileShare {

	@TableId(type = IdType.ASSIGN_ID)
	private String id;

	private String fileId;

	private String token;

	private Date expireAt;

	private String passwordHash;

	private Integer maxDownloads;

	private Integer downloadCount;

	private Boolean revoked;

	private String createdBy;

	private Date createAt;

}
