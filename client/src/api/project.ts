/** 试卷维度的接口封装：考试场次的增删改查、分发链接与公开作答页带回的场次字段 */
import { get, http, post } from './request';
import type { ProjectView } from './index';

export interface ProjectSessionView {
  id: string;
  projectId?: string;
  name: string;
  token?: string;
  startAt?: string;
  endAt?: string;
  status?: number;
  classIds?: string[];
  isDefault?: boolean;
  answerCount?: number;
}

export interface ProjectSessionRequest {
  projectId: string;
  name: string;
  startAt?: string | null;
  endAt?: string | null;
  status?: number;
  classIds?: string[];
}

export interface PublicSessionFields {
  sessionId?: string;
  sessionName?: string;
  sessionEndAt?: string;
}

const sessionsPath = (projectId: string) => '/api/project/' + encodeURIComponent(projectId) + '/sessions';

export const listProjectSessions = (projectId: string) => get<ProjectSessionView[]>(sessionsPath(projectId));

export const createProjectSession = (data: ProjectSessionRequest) =>
  post<ProjectSessionView>(sessionsPath(data.projectId), data);

export const updateProjectSession = (data: ProjectSessionRequest & { id: string }) =>
  http<ProjectSessionView>('PUT', sessionsPath(data.projectId), data);

export const deleteProjectSession = (projectId: string, sessionId: string) =>
  http<null>('DELETE', sessionsPath(projectId) + '/' + encodeURIComponent(sessionId));

export function sessionShareUrl(projectId: string, token?: string): string {
  const base = location.origin + '/s/' + encodeURIComponent(projectId);
  return token ? base + '?s=' + encodeURIComponent(token) : base;
}

export interface ProjectCopyRequest {
  sourceId: string;
  name?: string;
  category?: string;
  parentId?: string;
  copySetting?: boolean;
  copyPartners?: boolean;
}

export const copyProject = (data: ProjectCopyRequest) => post<ProjectView>('/api/project/copy', data);
