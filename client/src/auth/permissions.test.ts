// 前端权限判定与学员专属能力隔离单元测试。
import assert from 'node:assert/strict';
import test from 'node:test';
import { STUDENT_ONLY_PERMISSIONS, can, isAdmin } from './permissions';
import { PERMISSION_CODES } from './permission-codes';

test('admin bypasses normal permissions but never implicitly gains student-only permissions', () => {
  const adminAuth = ['ROLE_admin'];
  assert.equal(isAdmin(adminAuth), true);
  assert.equal(can(adminAuth, PERMISSION_CODES.projectDelete), true);
  for (const studentOnly of STUDENT_ONLY_PERMISSIONS) {
    assert.equal(can(adminAuth, studentOnly), false, `admin 不应默认拥有 ${studentOnly}`);
  }
  assert.equal(can([...adminAuth, PERMISSION_CODES.projectAnswer], PERMISSION_CODES.projectAnswer), true);
});

test('domain wildcard grants scoped domain permissions only', () => {
  const scoped = ['project:*'];
  assert.equal(isAdmin(scoped), false);
  assert.equal(can(scoped, PERMISSION_CODES.projectList), true);
  assert.equal(can(scoped, PERMISSION_CODES.repoList), false);
  assert.equal(can(scoped, PERMISSION_CODES.projectAnswer), false);
});
