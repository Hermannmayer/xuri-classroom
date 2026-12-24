package cn.surveyking.server.impl;

import cn.surveyking.server.domain.dto.UserInfo;
import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.service.UserDeptScopeService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class FileFolderAclTest {

	@Mock
	private JdbcTemplate jdbcTemplate;

	@Mock
	private FileFolderMapper fileFolderMapper;

	@Mock
	private UserDeptScopeService userDeptScopeService;

	private void loginAs(String userId, String... auths) {
		UserInfo u = new UserInfo(userId);
		u.setUserId(userId);
		SecurityContextHolder.getContext().setAuthentication(
				new UsernamePasswordAuthenticationToken(u, null,
						Arrays.stream(auths).map(SimpleGrantedAuthority::new).toList()));
	}

	@AfterEach
	void tearDown() {
		SecurityContextHolder.clearContext();
	}

	@Test
	void supportsInheritedDeptGrantAndPermissionHierarchy() {
		FileFolderAclServiceImpl svc = new FileFolderAclServiceImpl();
		ReflectionTestUtils.setField(svc, "jdbcTemplate", jdbcTemplate);
		ReflectionTestUtils.setField(svc, "fileFolderMapper", fileFolderMapper);
		ReflectionTestUtils.setField(svc, "userDeptScopeService", userDeptScopeService);

		FileFolder child = new FileFolder();
		child.setId("child");
		child.setParentId("parent");
		when(fileFolderMapper.selectById("child")).thenReturn(child);
		when(userDeptScopeService.resolveDeptScope("stu-1")).thenReturn(Set.of("class-1"));

		when(jdbcTemplate.queryForList(anyString(), eq("child"))).thenReturn(List.of());
		when(jdbcTemplate.queryForList(anyString(), eq("parent"))).thenReturn(List.of(
				Map.of("subjectType", "dept", "subjectId", "class-1", "permission", "upload")));

		loginAs("stu-1", "portal:student");
		assertTrue(svc.canAccessFolder("stu-1", "child", "read"));
		assertTrue(svc.canAccessFolder("stu-1", "child", "upload"));
		assertFalse(svc.canAccessFolder("stu-1", "child", "manage"));
	}

	@Test
	void expiredGrantDeniedAndNonOwnerCannotManageAcl() {
		FileFolderAclServiceImpl svc = new FileFolderAclServiceImpl();
		ReflectionTestUtils.setField(svc, "jdbcTemplate", jdbcTemplate);
		ReflectionTestUtils.setField(svc, "fileFolderMapper", fileFolderMapper);
		ReflectionTestUtils.setField(svc, "userDeptScopeService", userDeptScopeService);

		when(userDeptScopeService.resolveDeptScope("stu-1")).thenReturn(Set.of());
		Date expired = new Date(System.currentTimeMillis() - 60_000L);
		when(jdbcTemplate.queryForList(anyString(), eq("f-1"))).thenReturn(List.of(
				Map.of("subjectType", "user", "subjectId", "stu-1", "permission", "read", "expireAt", expired)));

		loginAs("stu-1", "portal:student");
		assertFalse(svc.canAccessFolder("stu-1", "f-1", "read"));

		FileFolder folder = new FileFolder();
		folder.setId("f-1");
		folder.setCreateBy("owner-1");
		when(fileFolderMapper.selectById("f-1")).thenReturn(folder);
		assertThrows(AccessDeniedException.class, () -> svc.listGrants("f-1"));
	}

}
