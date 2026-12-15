import { appMessage as message } from '../../../utils/antdFeedback';
import { useMemo, useState } from 'react';
import { Alert, Button, Checkbox, Modal, Space, Tag } from 'antd';
import type { SurveySchema } from '../../../schema/types';
import type { FlatQuestion } from '../../../schema/flatten';
import { flattenOutline } from '../../../designer/tree';
import { parseRule } from '../../../schema/rules/buildExpression';
import RuleEditor from '../../../designer/RuleEditor';
import { TYPE_LABEL } from './OutlinePanel';

/** 批量显隐设置弹窗：支持勾选多个题组或题目，一次性写入或清空相同的显隐规则 */
export default function BatchVisibilityModal({
  open,
  survey,
  flatQuestions,
  onClose,
  onApply,
}: {
  open: boolean;
  survey: SurveySchema;
  flatQuestions: FlatQuestion[];
  onClose: () => void;
  onApply: (targetIds: string[], visibleRule: string | undefined) => void;
}) {
  const items = useMemo(() => flattenOutline(survey), [survey]);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [rule, setRule] = useState<string | undefined>(undefined);

  const toggleId = (id: string, checked: boolean) => {
    setCheckedIds((prev) => (checked ? Array.from(new Set([...prev, id])) : prev.filter((item) => item !== id)));
  };

  const selectSetsOnly = () => {
    setCheckedIds(items.filter((i) => i.node.type === 'QuestionSet').map((i) => i.id));
  };

  const allowedQuestions = useMemo(() => {
    if (!checkedIds.length) return flatQuestions;
    const orderById = new Map(items.map((item, idx) => [item.id, idx]));
    const checkedSet = new Set(checkedIds);
    let minCheckedOrder = Infinity;
    for (const id of checkedIds) {
      const order = orderById.get(id);
      if (order !== undefined && order < minCheckedOrder) minCheckedOrder = order;
    }
    return flatQuestions.filter((q) => {
      if (checkedSet.has(q.id)) return false;
      const order = orderById.get(q.id);
      return order !== undefined && order < minCheckedOrder;
    });
  }, [checkedIds, items, flatQuestions]);

  const handleApply = () => {
    if (!checkedIds.length) return;
    const parsed = parseRule(rule);
    if (parsed?.conditionItem?.length) {
      const allowedSet = new Set(allowedQuestions.map((q) => q.id));
      const invalid = parsed.conditionItem.some((item) => item.qId && !allowedSet.has(item.qId));
      if (invalid) {
        message.warning('显隐规则只能引用排在目标之前的题目，请移除自引用或后置题条件');
        return;
      }
    }
    onApply(checkedIds, rule);
    setCheckedIds([]);
    setRule(undefined);
    onClose();
  };

  const handleClear = () => {
    if (!checkedIds.length) return;
    onApply(checkedIds, undefined);
    setCheckedIds([]);
    setRule(undefined);
    onClose();
  };

  return (
    <Modal
      open={open}
      title="批量设置显隐规则"
      width={620}
      destroyOnHidden
      onCancel={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Button danger disabled={!checkedIds.length} onClick={handleClear}>
            清空已选项显隐规则
          </Button>
          <Space>
            <Button onClick={onClose}>取消</Button>
            <Button type="primary" disabled={!checkedIds.length || !rule} onClick={handleApply}>
              应用到已选（{checkedIds.length} 项）
            </Button>
          </Space>
        </div>
      }
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 12 }}
        title="小技巧：按岗位分大题时，只需给「题组」设显隐规则，组内所有题目默认跟随显隐，无需逐题勾选。"
      />

      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>1. 勾选目标题目或题组</span>
          <Space size={6}>
            <Button size="small" type="link" style={{ padding: 0 }} onClick={selectSetsOnly}>
              仅选题组
            </Button>
            <Button
              size="small"
              type="link"
              style={{ padding: 0 }}
              onClick={() => setCheckedIds(items.map((i) => i.id))}
            >
              全选
            </Button>
            <Button size="small" type="link" style={{ padding: 0 }} onClick={() => setCheckedIds([])}>
              清空
            </Button>
          </Space>
        </div>
        <div
          style={{
            maxHeight: 200,
            overflowY: 'auto',
            border: '1px solid var(--bp-line-soft)',
            padding: '6px 8px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {items.map((item) => {
            const label = item.node.title || TYPE_LABEL[item.node.type] || item.node.type;
            const hasRule = Boolean(item.node.attribute?.visibleRule);
            return (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  paddingLeft: item.depth * 16,
                  fontSize: 12,
                }}
              >
                <Checkbox
                  checked={checkedIds.includes(item.id)}
                  onChange={(e) => toggleId(item.id, e.target.checked)}
                />
                {item.node.type === 'QuestionSet' && (
                  <Tag color="blue" style={{ margin: 0, fontSize: 10, lineHeight: '16px', paddingInline: 4 }}>
                    题组
                  </Tag>
                )}
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {label}
                </span>
                {hasRule && (
                  <Tag color="orange" style={{ margin: 0, fontSize: 10, lineHeight: '16px', paddingInline: 4 }}>
                    已有显隐
                  </Tag>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>2. 配置要应用的显隐规则</div>
        <RuleEditor value={rule} questions={allowedQuestions} onChange={setRule} />
      </div>
    </Modal>
  );
}
