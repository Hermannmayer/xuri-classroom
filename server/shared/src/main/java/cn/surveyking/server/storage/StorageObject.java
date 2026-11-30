package cn.surveyking.server.storage;

import lombok.Data;

import java.util.Date;

/** 存储平台里的一个对象：key 是相对路径，供存量纳管按 marker 分页扫描用 */
@Data
public class StorageObject {

	private String key;

	private long size;

	private Date lastModified;

	private String etag;

}
