package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/** AI 标签整理方案：只给建议，用户确认后才同步到题目 */
@Data
public class RepoTagOrganizeView {

	/** 整理作用域：有值表示仅作用于该题库，为空表示全局通用标签池 */
	private String repoId;

	/** 同义标签合并 */
	private List<Merge> merges = new ArrayList<>();

	/** 建议删除的无信息量标签 */
	private List<Drop> drops = new ArrayList<>();

	/** 大类归组 */
	private List<Group> groups = new ArrayList<>();

	/** 题目标签重新分配 */
	private List<Retag> retag = new ArrayList<>();

	/** 一句话总结 */
	private String summary;

	/** 涉及多少道题需要改 */
	private Integer affectedQuestions;

	@Data
	public static class Merge {
		private String from;
		private String to;
		private String reason;
		/** 该标签当前被多少题使用（前端展示用） */
		private Integer useCount;
	}

	@Data
	public static class Drop {
		private String name;
		private String reason;
		private Integer useCount;
	}

	@Data
	public static class Group {
		private String group;
		private List<String> tags = new ArrayList<>();
	}

	@Data
	public static class Retag {
		private String tag;
		private List<String> replaceWith = new ArrayList<>();
		private String reason;
		private Integer useCount;
	}
}
