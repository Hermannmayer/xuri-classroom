package cn.surveyking.server.impl;

import cn.surveyking.server.core.extension.spi.EntityCountProvider;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.TemplateMapper;
import cn.surveyking.server.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** 基于 MyBatis Mapper 的核心实体总量统计实现。 */
@Component
@RequiredArgsConstructor
public class RdbmsEntityCountProvider implements EntityCountProvider {

	private final ProjectMapper projectMapper;

	private final UserMapper userMapper;

	private final RepoMapper repoMapper;

	private final TemplateMapper templateMapper;

	@Override
	public long countProjects() {
		return safeCount(projectMapper.selectCount(null));
	}

	@Override
	public long countUsers() {
		return safeCount(userMapper.selectCount(null));
	}

	@Override
	public long countRepos() {
		return safeCount(repoMapper.selectCount(null));
	}

	@Override
	public long countTemplates() {
		return safeCount(templateMapper.selectCount(null));
	}

	private static long safeCount(Long value) {
		return value == null ? 0L : value;
	}

}
