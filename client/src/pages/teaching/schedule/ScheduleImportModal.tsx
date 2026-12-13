// 课表 Excel 模板下载与批量导入弹窗组件。
import { useEffect, useState } from 'react';
import { Alert, App, Button, Modal, Radio, Space, Switch, Table, Upload } from 'antd';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import {
  downloadScheduleImportTemplate,
  importScheduleItems,
  type ScheduleImportResultView,
} from '../../../api/schedule';

interface Props {
  open: boolean;
  scheduleId: string;
  scheduleName?: string;
  onClose: () => void;
  onImported: () => void;
}

export default function ScheduleImportModal({ open, scheduleId, scheduleName, onClose, onImported }: Props) {
  const { message } = App.useApp();
  const [importing, setImporting] = useState(false);
  const [conflictPolicy, setConflictPolicy] = useState<'SKIP' | 'FAIL'>('SKIP');
  const [autoCreateCourse, setAutoCreateCourse] = useState(true);
  const [result, setResult] = useState<ScheduleImportResultView>();
  const [errorText, setErrorText] = useState<string>();

  useEffect(() => {
    if (!open) return;
    setImporting(false);
    setResult(undefined);
    setErrorText(undefined);
  }, [open]);

  const handleDownloadTemplate = async () => {
    try {
      await downloadScheduleImportTemplate();
    } catch (e) {
      message.error((e as Error).message || '模板下载失败');
    }
  };

  const handleImport = async (file: File) => {
    if (importing || !scheduleId) return;
    setImporting(true);
    setResult(undefined);
    setErrorText(undefined);
    try {
      const fd = new FormData();
      fd.append('scheduleId', scheduleId);
      fd.append('file', file);
      fd.append('conflictPolicy', conflictPolicy);
      fd.append('autoCreateCourse', String(autoCreateCourse));
      const res = await importScheduleItems(fd);
      setResult(res);
      if (res.importedCount > 0) {
        message.success(`成功导入 ${res.importedCount} 节排课`);
        onImported();
      } else if (res.skippedCount > 0) {
        message.warning(`未导入新课次，跳过 ${res.skippedCount} 行`);
      }
    } catch (e) {
      const msg = (e as Error).message || '导入失败';
      setErrorText(msg);
      message.error(msg);
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal
      title={`Excel 导入课表${scheduleName ? `：${scheduleName}` : ''}`}
      open={open}
      onCancel={onClose}
      footer={null}
      width="min(620px, 95vw)"
      destroyOnHidden
    >
      <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.8, marginBottom: 12 }}>
        先下载系统生成的导入模板（Sheet2 已附带当前系统的课程、作息节次与老师清单），按列填好后上传 .xlsx 导入。默认会自动创建模板中未录入的新课程；若当前课表为草稿，导入后记得点击「一键发布课表」让学员可见。
      </div>

      <Space wrap style={{ marginBottom: 14 }}>
        <Button icon={<DownloadOutlined />} onClick={() => void handleDownloadTemplate()}>
          下载导入模板
        </Button>
        <Upload
          accept=".xlsx"
          showUploadList={false}
          disabled={importing || !scheduleId}
          beforeUpload={(file) => {
            void handleImport(file);
            return false;
          }}
        >
          <Button type="primary" icon={<UploadOutlined />} loading={importing} disabled={!scheduleId}>
            选择 .xlsx 上传导入
          </Button>
        </Upload>
      </Space>

      <div
        style={{
          background: 'var(--bp-surface-2)',
          borderRadius: 8,
          padding: '10px 12px',
          marginBottom: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          fontSize: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span>冲突或校验失败行处理：</span>
          <Radio.Group
            size="small"
            value={conflictPolicy}
            onChange={(e) => setConflictPolicy(e.target.value)}
            options={[
              { label: '跳过失败行并导入其余（推荐）', value: 'SKIP' },
              { label: '任一行失败则整批中止', value: 'FAIL' },
            ]}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span>若课程名称在系统中不存在，自动新建课程：</span>
          <Switch size="small" checked={autoCreateCourse} onChange={setAutoCreateCourse} />
        </div>
      </div>

      {errorText ? <Alert type="error" showIcon message={errorText} style={{ marginBottom: 12 }} /> : null}

      {result ? (
        <div>
          <Alert
            type={result.skippedCount > 0 ? 'warning' : 'success'}
            showIcon
            message={`导入完成：成功 ${result.importedCount} 节，跳过 ${result.skippedCount} 行`}
            style={{ marginBottom: result.errors.length ? 10 : 0 }}
          />
          {result.errors.length > 0 ? (
            <Table
              size="small"
              rowKey={(r) => `${r.rowNo}-${r.message}`}
              pagination={{ pageSize: 5, hideOnSinglePage: true }}
              dataSource={result.errors}
              columns={[
                { title: '行号', dataIndex: 'rowNo', width: 70 },
                { title: '跳过/失败原因', dataIndex: 'message' },
              ]}
            />
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
