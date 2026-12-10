package cn.surveyking.server.domain.model;

import cn.surveyking.server.core.model.BaseModel;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.experimental.Accessors;

import java.util.Date;

@Data
@TableName(value = "t_file", autoResultMap = true)
@Accessors(chain = true)
@EqualsAndHashCode(callSuper = false)
public class File extends BaseModel {

	private String originalName;

	private String fileName;

	private String filePath;

	private String thumbFilePath;

	private Integer storageType;

	private Integer shared;

	private String projectId;

	private String questionId;

	private String answerId;

	private Long fileSize;

	private String storagePlatform;

	private String mimeType;

	private String folderId;

	private String sha256;

	/** 0 私有 / 1 全站 / 2 范围（ACL） */
	private Integer visibility;

	/** answer / question / project / logo / theme / managed / imported / legacy */
	private String origin;

	private String anonymousSubjectId;

	private Date deletedAt;

	private String deletedBy;

}
