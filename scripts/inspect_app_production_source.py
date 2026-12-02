"""Read only the public source identity of one app Pages project and deployment.

No configuration dump, token output, write operation, or import of the apply tool.
"""
import http.client
import json
import os
import re
import sys
import urllib.error
import urllib.request

ACCOUNT = 'f58fe559d1b5def15e9c5f964629bfe5'
PROJECT = 'nen-1090-app'
REPOSITORY = 'CoenWessselink/nen-1090-app'
BRANCH = 'codex/app-single-production-publisher-20261202'
DEPLOYMENT = '60a2eb04-3bf5-4b88-a03c-2be0346f712f'
EXPECTED_HEAD = 'eb8f9ad0ad56644b06f6089059d620040e42042c'
PROJECT_PATH = f'accounts/{ACCOUNT}/pages/projects/{PROJECT}'
DEPLOYMENT_PATH = f'{PROJECT_PATH}/deployments/{DEPLOYMENT}'


class InspectionError(Exception):
    """Fixed error categories only."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class ReadOnlyClient:
    def __init__(self, token):
        self.token = token
        self.get_requests = 0
        self.opener = urllib.request.build_opener(NoRedirect())

    def get(self, path):
        if path not in (PROJECT_PATH, DEPLOYMENT_PATH) or self.get_requests >= 2:
            raise InspectionError('UNAPPROVED_READ_OPERATION')
        self.get_requests += 1
        request = urllib.request.Request('https://api.cloudflare.com/client/v4/' + path,
            method='GET', headers={'Authorization': 'Bearer ' + self.token, 'Accept': 'application/json'})
        try:
            with self.opener.open(request, timeout=25) as response:
                raw = response.read(2_000_001)
            if len(raw) > 2_000_000:
                raise InspectionError('API_RESPONSE_TOO_LARGE')
            data = json.loads(raw)
        except urllib.error.HTTPError as error:
            raise InspectionError('API_HTTP_' + str(error.code)) from None
        except (urllib.error.URLError, TimeoutError, OSError, http.client.HTTPException):
            raise InspectionError('API_REQUEST_UNCONFIRMED') from None
        except (ValueError, UnicodeError):
            raise InspectionError('API_RESPONSE_INVALID') from None
        if not isinstance(data, dict) or data.get('success') is not True or not isinstance(data.get('result'), dict):
            raise InspectionError('API_RESULT_UNCONFIRMED')
        return data['result']


def public_field(mapping, name, pattern):
    """Expose only bounded public identifiers; distinguish absent, null and invalid."""
    if not isinstance(mapping, dict) or name not in mapping:
        return {'present': False}
    value = mapping[name]
    if value is None:
        return {'present': True, 'type': 'null', 'value': None}
    if type(value) not in (str, int):
        return {'present': True, 'type': type(value).__name__, 'value_redacted': True}
    text = str(value)
    if len(text) > 160 or not re.fullmatch(pattern, text):
        return {'present': True, 'type': type(value).__name__, 'value_redacted': True}
    return {'present': True, 'type': type(value).__name__, 'value': value}


def source_identity(source):
    source = source if isinstance(source, dict) else {}
    config = source.get('config')
    config = config if isinstance(config, dict) else {}
    return {
        'type': public_field(source, 'type', r'github|gitlab'),
        'owner': public_field(config, 'owner', r'[A-Za-z0-9][A-Za-z0-9-]{0,38}'),
        'repo_name': public_field(config, 'repo_name', r'[A-Za-z0-9._-]{1,100}'),
        'repo_id': public_field(config, 'repo_id', r'[0-9]{1,20}'),
        'production_branch': public_field(config, 'production_branch', r'[A-Za-z0-9._/-]{1,160}'),
    }


def inspect(client):
    project = client.get(PROJECT_PATH)
    if (project.get('name') != PROJECT or project.get('subdomain') != PROJECT + '.pages.dev' or
            not isinstance(project.get('id'), str) or not re.fullmatch(r'[A-Fa-f0-9-]{1,64}', project['id'])):
        raise InspectionError('PROJECT_IDENTITY_MISMATCH')
    deployment = client.get(DEPLOYMENT_PATH)
    trigger = deployment.get('deployment_trigger') or {}
    metadata = trigger.get('metadata') or {}
    if (deployment.get('id') != DEPLOYMENT or deployment.get('project_id') != project['id'] or
            deployment.get('project_name') != PROJECT or deployment.get('environment') != 'production' or
            metadata.get('commit_hash') != EXPECTED_HEAD or metadata.get('branch') != 'main'):
        raise InspectionError('DEPLOYMENT_IDENTITY_MISMATCH')
    return {'read_only': True, 'write_requests': 0, 'get_requests': client.get_requests,
            'project': PROJECT, 'deployment_id': DEPLOYMENT, 'expected_head': EXPECTED_HEAD,
            'project_identity': {
                'id': public_field(project, 'id', r'[A-Fa-f0-9-]{1,64}'),
                'production_branch': public_field(project, 'production_branch', r'[A-Za-z0-9._/-]{1,160}'),
                'native_production_enabled': ((project.get('source') or {}).get('config') or {}).get('production_deployments_enabled') if type(((project.get('source') or {}).get('config') or {}).get('production_deployments_enabled')) is bool else 'NOT_BOOLEAN',
                'source': source_identity(project.get('source'))},
            'historical_deployment_source': source_identity(deployment.get('source'))}


def main():
    client = None
    try:
        if os.environ.get('CLOUDFLARE_ACCOUNT_ID', '').strip() != ACCOUNT:
            raise InspectionError('ACCOUNT_IDENTITY_MISMATCH')
        if (os.environ.get('GITHUB_REPOSITORY') != REPOSITORY or
                os.environ.get('GITHUB_REF') != 'refs/heads/' + BRANCH or
                os.environ.get('GITHUB_EVENT_NAME') != 'push' or os.environ.get('GITHUB_RUN_ATTEMPT') != '1'):
            raise InspectionError('UNAPPROVED_EXECUTION_CONTEXT')
        token = os.environ.get('CLOUDFLARE_API_TOKEN', '').strip()
        if not token:
            raise InspectionError('TOKEN_MISSING')
        client = ReadOnlyClient(token)
        print(json.dumps(inspect(client), indent=2))
        return 0
    except Exception as error:
        print(json.dumps({'read_only': True, 'write_requests': 0, 'status': 'stopped',
                          'reason': str(error) if isinstance(error, InspectionError) else 'UNEXPECTED_INSPECTION_ERROR',
                          'get_requests': client.get_requests if client else 0}))
        return 1


if __name__ == '__main__':
    sys.exit(main())
