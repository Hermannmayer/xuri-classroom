// 班级学员批量操作（批量启停、转移、兼报追加、删除）执行助手。
import { post } from '../../api';
import type { ClassNode } from './classTreeHelpers';
import type { ClassColumnMember } from './classTableColumns';

interface MessageLike {
  success: (content: string) => void;
  warning: (content: string) => void;
  error: (content: string) => void;
}

export async function runBatchMemberStatus(opts: {
  selected: ClassNode;
  selectedMembers: ClassColumnMember[];
  status: number;
  message: MessageLike;
  onDone: () => Promise<void>;
}) {
  const { selected, selectedMembers, status, message, onDone } = opts;
  try {
    for (const row of selectedMembers) {
      if (!row.primary) continue;
      await post('/api/teaching/classes/member/update', {
        deptId: selected.id,
        id: row.id,
        name: row.name,
        phone: row.phone,
        status,
      });
    }
    message.success(status === 1 ? '已批量启用学员' : '已批量停用学员');
    await onDone();
  } catch (e) {
    message.error((e as Error).message);
  }
}

export async function runBatchMemberAction(opts: {
  selected: ClassNode;
  batchAction: 'transfer' | 'add' | 'delete';
  selectedMembers: ClassColumnMember[];
  batchTarget?: string;
  batchDeleteInput: string;
  message: MessageLike;
  onSuccess: () => Promise<void>;
}): Promise<boolean> {
  const { selected, batchAction, selectedMembers, batchTarget, batchDeleteInput, message, onSuccess } = opts;
  if (batchAction === 'delete' && batchDeleteInput.trim() !== '删除') {
    message.warning('请输入「删除」两个字确认批量删除账号');
    return false;
  }
  if (batchAction !== 'delete' && !batchTarget) {
    message.warning('请选择目标班级');
    return false;
  }
  let done = 0;
  let skipped = 0;
  const failures: string[] = [];
  try {
    for (const row of selectedMembers) {
      if (batchAction === 'delete') {
        if (!row.primary) {
          skipped += 1;
          continue;
        }
        try {
          await post('/api/teaching/classes/member/delete', { deptId: selected.id, id: row.id });
          done += 1;
        } catch (err) {
          failures.push((row.name || row.id) + '：' + (err as Error).message);
        }
        continue;
      }
      if (!row.canAssign || !row.primaryDeptId) {
        skipped += 1;
        continue;
      }
      const extras = (row.extraDeptIds ?? []).filter((id) => id !== batchTarget);
      if (batchAction === 'transfer') {
        if (!row.primary) {
          skipped += 1;
          continue;
        }
        await post('/api/teaching/classes/member/assign', {
          userId: row.id,
          primaryDeptId: batchTarget,
          extraDeptIds: extras.slice(0, 2),
        });
        done += 1;
      } else {
        if (extras.includes(batchTarget as string) || extras.length >= 2) {
          skipped += 1;
          continue;
        }
        await post('/api/teaching/classes/member/assign', {
          userId: row.id,
          primaryDeptId: row.primaryDeptId,
          extraDeptIds: [...extras, batchTarget],
        });
        done += 1;
      }
    }
    message.success(
      (batchAction === 'delete' ? '已批量删除 ' : batchAction === 'transfer' ? '已批量转移 ' : '已批量添加 ') +
        done +
        ' 人' +
        (skipped ? '，跳过 ' + skipped + ' 人（兼报/无权限/已满 3 个班）' : '') +
        (failures.length ? '，失败 ' + failures.length + ' 人' : ''),
    );
    if (failures.length) message.error(failures.slice(0, 3).join('；'));
    await onSuccess();
    return true;
  } catch (e) {
    message.error((e as Error).message);
    return false;
  }
}
