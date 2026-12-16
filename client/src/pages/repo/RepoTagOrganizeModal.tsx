// AI 标签整理方案：逐项展示合并/删除/归组/重打，用户勾选确认后才同步到题目并落库分组
import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Empty, Modal, Space, Tag } from 'antd';

export interface OrganizeMerge {
  from: string;
  to: string;
  reason?: string;
  useCount?: number;
}
export interface OrganizeDrop {
  name: string;
  reason?: string;
  useCount?: number;
}
export interface OrganizeGroup {
  group: string;
  tags: string[];
}
export interface OrganizeRetag {
  tag: string;
  replaceWith: string[];
  reason?: string;
  useCount?: number;
}
export interface OrganizePlan {
  repoId?: string;
  merges?: OrganizeMerge[];
  drops?: OrganizeDrop[];
  groups?: OrganizeGroup[];
  retag?: OrganizeRetag[];
  summary?: string;
  affectedQuestions?: number;
}

interface Props {
  plan?: OrganizePlan;
  onApply: (plan: OrganizePlan) => void;
  onClose: () => void;
}

export default function RepoTagOrganizeModal({ plan, onApply, onClose }: Props) {
  const [merges, setMerges] = useState<string[]>([]);
  const [drops, setDrops] = useState<string[]>([]);
  const [retag, setRetag] = useState<string[]>([]);
  const [applyGroups, setApplyGroups] = useState(true);

  useEffect(() => {
    if (!plan) return;
    setMerges([]);
    setDrops([]);
    setRetag([]);
    setApplyGroups((plan.groups ?? []).length > 0);
  }, [plan]);

  const toggle = (list: string[], setList: (next: string[]) => void, key: string) => {
    setList(list.includes(key) ? list.filter((item) => item !== key) : [...list, key]);
  };

  const submit = () => {
    if (!plan) return;
    onApply({
      repoId: plan.repoId,
      merges: (plan.merges ?? []).filter((item) => merges.includes(item.from)),
      drops: (plan.drops ?? []).filter((item) => drops.includes(item.name)),
      retag: (plan.retag ?? []).filter((item) => retag.includes(item.tag)),
      groups: applyGroups ? plan.groups : [],
      summary: plan.summary,
    });
  };

  const groupCount = applyGroups ? (plan?.groups ?? []).length : 0;
  const total = merges.length + drops.length + retag.length + groupCount;

  return (
    <Modal
      open={Boolean(plan)}
      onCancel={onClose}
      width={780}
      title="AI 标签整理方案"
      footer={
        <Space>
          <Button onClick={onClose}>取消</Button>
          <Button type="primary" disabled={total === 0} onClick={submit}>
            同步到题目{total > 0 ? '（' + total + ' 项）' : ''}
          </Button>
        </Space>
      }
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 12 }}
        title={plan?.summary || '模型没有给出总结'}
        description={
          '涉及约 ' + (plan?.affectedQuestions ?? 0) + ' 道题。合并/删除/重打默认不勾选，确认后才改题目；' +
          '使用次数 ≥ 3 的标签不会被删除，只能合并。'
        }
      />

      <div style={{ maxHeight: 460, overflowY: 'auto' }}>
        {(plan?.merges ?? []).length > 0 && (
          <section style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>合并同义/低频标签（{(plan?.merges ?? []).length}）</span>
              <Button
                size="small"
                type="link"
                onClick={() =>
                  setMerges(
                    merges.length === (plan?.merges ?? []).length ? [] : (plan?.merges ?? []).map((m) => m.from),
                  )
                }
              >
                {merges.length === (plan?.merges ?? []).length ? '取消全选' : '全选合并'}
              </Button>
            </div>
            {(plan?.merges ?? []).map((item) => (
              <label key={item.from} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0' }}>
                <Checkbox
                  checked={merges.includes(item.from)}
                  onChange={() => toggle(merges, setMerges, item.from)}
                />
                <Tag>{item.from}</Tag>
                <span style={{ color: 'var(--bp-text-soft)' }}>→</span>
                <Tag color="blue">{item.to}</Tag>
                <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
                  {item.useCount ?? 0} 题在用{item.reason ? ' · ' + item.reason : ''}
                </span>
              </label>
            ))}
          </section>
        )}

        {(plan?.retag ?? []).length > 0 && (
          <section style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>重新分配题目标签</div>
            {(plan?.retag ?? []).map((item) => (
              <label key={item.tag} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0' }}>
                <Checkbox checked={retag.includes(item.tag)} onChange={() => toggle(retag, setRetag, item.tag)} />
                <Tag>{item.tag}</Tag>
                <span style={{ color: 'var(--bp-text-soft)' }}>→</span>
                <Tag color="green">{item.replaceWith.join(' / ')}</Tag>
                <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
                  {item.useCount ?? 0} 题在用{item.reason ? ' · ' + item.reason : ''}
                </span>
              </label>
            ))}
          </section>
        )}

        {(plan?.drops ?? []).length > 0 && (
          <section style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>删除无信息量/僵尸标签（{(plan?.drops ?? []).length}）</span>
              <Button
                size="small"
                type="link"
                onClick={() =>
                  setDrops(
                    drops.length === (plan?.drops ?? []).length ? [] : (plan?.drops ?? []).map((d) => d.name),
                  )
                }
              >
                {drops.length === (plan?.drops ?? []).length ? '取消全选' : '全选删除'}
              </Button>
            </div>
            {(plan?.drops ?? []).map((item) => (
              <label key={item.name} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0' }}>
                <Checkbox checked={drops.includes(item.name)} onChange={() => toggle(drops, setDrops, item.name)} />
                <Tag color="red">{item.name}</Tag>
                <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
                  {item.useCount ?? 0} 题在用{item.reason ? ' · ' + item.reason : ''}
                </span>
              </label>
            ))}
          </section>
        )}

        {(plan?.groups ?? []).length > 0 && (
          <section>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Checkbox checked={applyGroups} onChange={(e) => setApplyGroups(e.target.checked)}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>写入标签二级分组（{(plan?.groups ?? []).length} 个大类）</span>
              </Checkbox>
            </div>
            {(plan?.groups ?? []).map((group) => (
              <div key={group.group} style={{ padding: '4px 0', fontSize: 12 }}>
                <Tag color="purple">{group.group}</Tag>
                <span style={{ color: 'var(--bp-text-soft)' }}>{group.tags.join('、')}</span>
              </div>
            ))}
          </section>
        )}

        {(plan?.merges ?? []).length === 0 &&
          (plan?.drops ?? []).length === 0 &&
          (plan?.retag ?? []).length === 0 &&
          (plan?.groups ?? []).length === 0 && (
            <Empty description="这次没有需要调整的标签" style={{ padding: '24px 0' }} />
          )}
      </div>
    </Modal>
  );
}
