import client from './client';

export type ProjectInvitation = {
  id: string;
  project_id: string;
  project_name: string;
  project_code: string;
  organization: string;
  role: 'viewer';
  status: 'pending' | 'accepted' | 'expired' | 'revoked' | 'inactive';
  expires_at: string;
  email?: string;
  mail_status?: 'not_requested' | 'queued' | 'sending' | 'sent' | 'failed' | 'unknown' | 'cancelled';
};

type Summary = {
  id: string;
  code: string;
  name: string;
  status: string;
  execution_class: string;
  acceptance_class: string;
  weld_count: number;
  inspection_count: number;
};

const base = '/project-invitations';
const path = (id: string) => base + '/' + encodeURIComponent(id);

export function invitations(projectId?: string, signal?: AbortSignal) {
  const url = projectId ? base + '?project_id=' + encodeURIComponent(projectId) : base + '/mine';
  return client.get<{items: ProjectInvitation[]}>(url, {signal, cache: 'no-store'});
}

export function invite(projectId: string, email: string, requestId: string, message = '') {
  return client.post<{item: ProjectInvitation}>(base, {
    project_id: projectId, email, request_id: requestId, message, expires_in_days: 7, send_email: true,
  });
}

export function updateInvitation(id: string, action: 'accept' | 'revoke') {
  return client.post<{item: ProjectInvitation}>(path(id) + '/' + action);
}

export function sharedProject(id: string, signal?: AbortSignal) {
  return client.get<{project: Summary; item: ProjectInvitation}>(path(id) + '/project', {
    signal, cache: 'no-store',
  });
}
