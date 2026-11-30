package cn.surveyking.server.core.constant;






public enum StorageTypeEnum {

	/** 背景图片 */
	BACKGROUND_IMAGE(1),

	/** 顶部图片 */
	HEADER_IMAGE(2),

	/** 问题图片 */
	QUESTION_IMAGE(3),

	/** 答卷附件 */
	ANSWER_ATTACHMENT(4),

	/** 问题模板预览图 */
	TEMPLATE_PREVIEW_IMAGE(5),

	/** 文件柜文件 */
	FILE_CABINET(7),

	/** 课程资料 */
	COURSE_MATERIAL(8);

	private int type;

	StorageTypeEnum(int type) {
		this.type = type;
	}

	public int getType() {
		return type;
	}

}
