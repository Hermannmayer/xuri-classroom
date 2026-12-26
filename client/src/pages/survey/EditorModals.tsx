// 试卷编辑器辅助弹窗集合：Schema JSON、批量改分、批量设必填与答题页预览。
import type { Dispatch, SetStateAction } from 'react';
import { App, Button, Checkbox, Input, InputNumber, Modal, Radio } from 'antd';
import type { SurveySchema } from '../../schema/types';

export interface ScoreGroup {
  type: string;
  label: string;
  count: number;
  scores: Set<number>;
}

export interface EditorModalsProps {
  id?: string;
  name: string;
  isMobile: boolean;
  jsonOpen: boolean;
  setJsonOpen: (open: boolean) => void;
  jsonText: string;
  setJsonText: (text: string) => void;
  setSurvey: Dispatch<SetStateAction<SurveySchema>>;
  setSelectedId: (id?: string) => void;
  scoreOpen: boolean;
  setScoreOpen: (open: boolean) => void;
  applyTypeScores: () => void;
  allScoreSelected: boolean;
  scoreGroups: ScoreGroup[];
  scoreSelected: Record<string, boolean>;
  setScoreSelected: (next: Record<string, boolean>) => void;
  scoreValue: number;
  setScoreValue: (val: number) => void;
  requireOpen: boolean;
  setRequireOpen: (open: boolean) => void;
  applyRequired: () => void;
  requireSelected: Record<string, boolean>;
  setRequireSelected: (next: Record<string, boolean>) => void;
  requireValue: boolean;
  setRequireValue: (val: boolean) => void;
  previewOpen: boolean;
  setPreviewOpen: (open: boolean) => void;
}

export function EditorModals(props: EditorModalsProps) {
  const { message } = App.useApp();
  const {
    id,
    name,
    isMobile,
    jsonOpen,
    setJsonOpen,
    jsonText,
    setJsonText,
    setSurvey,
    setSelectedId,
    scoreOpen,
    setScoreOpen,
    applyTypeScores,
    allScoreSelected,
    scoreGroups,
    scoreSelected,
    setScoreSelected,
    scoreValue,
    setScoreValue,
    requireOpen,
    setRequireOpen,
    applyRequired,
    requireSelected,
    setRequireSelected,
    requireValue,
    setRequireValue,
    previewOpen,
    setPreviewOpen,
  } = props;

  return (
    <>
      <Modal
        title="Schema JSON"
        open={jsonOpen}
        width={760}
        okText="应用"
        cancelText="取消"
        onCancel={() => setJsonOpen(false)}
        onOk={() => {
          try {
            const parsed = JSON.parse(jsonText) as SurveySchema;
            if (!parsed || typeof parsed !== 'object' || !parsed.type) throw new Error('缺少 type 字段');
            setSurvey(parsed);
            setSelectedId(undefined);
            setJsonOpen(false);
            message.success('已应用，记得保存');
          } catch (e) {
            message.error(`JSON 不合法：${(e as Error).message}`);
          }
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            marginBottom: 8,
          }}
        >
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
            直接编辑整棵树（危险操作）：改完点「应用」回到设计器，再点保存才会写库。
          </span>
          <Button
            size="small"
            onClick={() => {
              const blob = new Blob([jsonText], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const anchor = document.createElement('a');
              anchor.href = url;
              anchor.download = (name || '试卷') + '.json';
              anchor.click();
              URL.revokeObjectURL(url);
            }}
          >
            下载 JSON
          </Button>
        </div>
        <Input.TextArea
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
          autoSize={{ minRows: 18, maxRows: 30 }}
          style={{ fontFamily: 'var(--xuri-font-mono)', fontSize: 12 }}
        />
      </Modal>

      <Modal
        title="按题型批量设置分值"
        open={scoreOpen}
        onCancel={() => setScoreOpen(false)}
        onOk={applyTypeScores}
        okText="应用设置"
        cancelText="取消"
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12 }}>
          勾选题型后输入分值，应用后这些题型的全部题目会统一改分；未勾选的题型保持不变。
        </div>
        <Checkbox
          checked={allScoreSelected}
          indeterminate={!allScoreSelected && scoreGroups.some((group) => scoreSelected[group.type])}
          onChange={(e) => {
            const next: Record<string, boolean> = {};
            for (const group of scoreGroups) next[group.type] = e.target.checked;
            setScoreSelected(next);
          }}
          style={{ marginBottom: 10 }}
        >
          全选
        </Checkbox>
        {scoreGroups.map((group) => (
          <div
            key={group.type}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}
          >
            <Checkbox
              checked={Boolean(scoreSelected[group.type])}
              onChange={(e) => setScoreSelected({ ...scoreSelected, [group.type]: e.target.checked })}
            >
              {group.label}（{group.count} 题）
            </Checkbox>
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
              当前分值：
              {group.scores.size === 0
                ? '未设置'
                : group.scores.size === 1
                  ? Array.from(group.scores)[0]
                  : '混合'}
            </span>
          </div>
        ))}
        {!scoreGroups.length && (
          <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 10 }}>试卷里还没有题目</div>
        )}
        <div style={{ marginTop: 12 }}>
          分值{' '}
          <InputNumber
            min={0.5}
            step={0.5}
            value={scoreValue}
            onChange={(value) => setScoreValue(Number(value ?? 0))}
          />
        </div>
      </Modal>

      <Modal
        title="批量设置必填"
        open={requireOpen}
        onCancel={() => setRequireOpen(false)}
        onOk={applyRequired}
        okText="应用设置"
        cancelText="取消"
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12 }}>
          勾选题型后统一设置必填状态；未勾选的题型保持不变。
        </div>
        <Checkbox
          checked={scoreGroups.length > 0 && scoreGroups.every((group) => requireSelected[group.type])}
          indeterminate={
            scoreGroups.some((group) => requireSelected[group.type]) &&
            !scoreGroups.every((group) => requireSelected[group.type])
          }
          onChange={(e) => {
            const next: Record<string, boolean> = {};
            for (const group of scoreGroups) next[group.type] = e.target.checked;
            setRequireSelected(next);
          }}
          style={{ marginBottom: 10 }}
        >
          全选
        </Checkbox>
        {scoreGroups.map((group) => (
          <div key={group.type} style={{ marginBottom: 8 }}>
            <Checkbox
              checked={Boolean(requireSelected[group.type])}
              onChange={(e) => setRequireSelected({ ...requireSelected, [group.type]: e.target.checked })}
            >
              {group.label}（{group.count} 题）
            </Checkbox>
          </div>
        ))}
        <div style={{ marginTop: 14 }}>
          <Radio.Group value={requireValue} onChange={(e) => setRequireValue(e.target.value)}>
            <Radio value={true}>设为必填</Radio>
            <Radio value={false}>设为非必填</Radio>
          </Radio.Group>
        </div>
      </Modal>

      <Modal
        title="答题页预览"
        open={previewOpen}
        onCancel={() => setPreviewOpen(false)}
        footer={null}
        width="96%"
        styles={{ body: { padding: 0, height: isMobile ? 'calc(100dvh - 180px)' : '85vh', overflow: 'hidden' } }}
        destroyOnHidden
      >
        {previewOpen && (
          <iframe
            title="答题页预览"
            src={'/s/' + id + '?preview=1'}
            style={{ width: '100%', height: isMobile ? 'calc(100dvh - 180px)' : '85vh', border: 0, display: 'block' }}
          />
        )}
      </Modal>
    </>
  );
}
