"""Disable only the app's native automatic production deployment trigger.

One guarded PATCH; no build, deploy, retry, rollback, or configuration copying.
The existing GitHub Actions artifact publisher is unchanged.

https://developers.cloudflare.com/api/resources/pages/subresources/projects/methods/edit/
https://developers.cloudflare.com/api/resources/pages/subresources/projects/subresources/deployments/methods/get/
https://developers.cloudflare.com/pages/configuration/branch-build-controls/
"""
import argparse
import copy
import http.client
import json
import os
import sys
import urllib.error
import urllib.request

ACCOUNT = 'f58fe559d1b5def15e9c5f964629bfe5'
PROJECT = 'nen-1090-app'
REPOSITORY = 'CoenWessselink/nen-1090-app'
REPOSITORY_ID = '1160229423'
BRANCH = 'codex/app-single-production-publisher-20261202'
DEPLOYMENT = '60a2eb04-3bf5-4b88-a03c-2be0346f712f'
EXPECTED_HEAD = 'eb8f9ad0ad56644b06f6089059d620040e42042c'
PROJECT_PATH = f'accounts/{ACCOUNT}/pages/projects/{PROJECT}'
DEPLOYMENT_PATH = f'{PROJECT_PATH}/deployments/{DEPLOYMENT}'
# The PATCH schema requires source.type when source is present. Every config
# field is optional. Do not resend source/preview/build/environment settings.
PATCH = {'source': {'type': 'github', 'config': {'production_deployments_enabled': False}}}
VOLATILE_FIELDS = ('latest_deployment', 'canonical_deployment', 'modified_on')


class FixError(Exception):
    """Fixed error categories only; never raw provider output or configuration."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class PagesClient:
    def __init__(self, token):
        self.token = token
        self.patch_attempts = 0
        self.approved_patch = None
        self.opener = urllib.request.build_opener(NoRedirect())

    def request(self, method, path, body=None):
        if (method, path) not in {('GET', PROJECT_PATH), ('GET', DEPLOYMENT_PATH),
                                  ('PATCH', PROJECT_PATH)}:
            raise FixError('UNAPPROVED_API_OPERATION')
        if method == 'GET' and body is not None:
            raise FixError('GET_BODY_REFUSED')
        if method == 'PATCH':
            if self.patch_attempts or self.approved_patch != PATCH or body != PATCH:
                raise FixError('PATCH_SCOPE_OR_ATTEMPT_REFUSED')
            self.patch_attempts += 1
        request = urllib.request.Request(
            'https://api.cloudflare.com/client/v4/' + path, method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={'Authorization': 'Bearer ' + self.token, 'Accept': 'application/json',
                     'Content-Type': 'application/json'})
        try:
            with self.opener.open(request, timeout=25) as response:
                raw = response.read(2_000_001)
            if len(raw) > 2_000_000:
                raise FixError('API_RESPONSE_TOO_LARGE')
            data = json.loads(raw)
        except urllib.error.HTTPError as error:
            raise FixError('API_HTTP_' + str(error.code)) from None
        except (urllib.error.URLError, TimeoutError, OSError, http.client.HTTPException):
            raise FixError('API_REQUEST_UNCONFIRMED') from None
        except (ValueError, UnicodeError):
            raise FixError('API_RESPONSE_INVALID') from None
        if not isinstance(data, dict) or data.get('success') is not True or not isinstance(data.get('result'), dict):
            raise FixError('API_RESULT_UNCONFIRMED')
        return data['result']


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False,
                      separators=(',', ':'), allow_nan=False).encode()


def protected_config(project):
    """Compare all configuration except the approved trigger and deployment metadata."""
    value = copy.deepcopy(project)
    for field in VOLATILE_FIELDS:
        value.pop(field, None)
    value['source']['config'].pop('production_deployments_enabled', None)
    return canonical(value)


def validate_source(source, *, allow_missing_repo_id=False):
    if not isinstance(source, dict) or not isinstance(source.get('config'), dict):
        raise FixError('SOURCE_CONFIGURATION_INVALID')
    config = source['config']
    repo_id_matches = (str(config.get('repo_id')) == REPOSITORY_ID or
                       (allow_missing_repo_id and 'repo_id' not in config))
    if (source.get('type') != 'github' or
            str(config.get('owner', '')).lower() != 'coenwessselink' or
            config.get('repo_name') != PROJECT or not repo_id_matches or
            config.get('production_branch') != 'main'):
        raise FixError('SOURCE_REPOSITORY_MISMATCH')


def validate_project(project):
    if not isinstance(project, dict):
        raise FixError('PROJECT_CONFIGURATION_INVALID')
    if (project.get('name') != PROJECT or project.get('subdomain') != PROJECT + '.pages.dev' or
            not isinstance(project.get('id'), str) or not project['id']):
        raise FixError('PROJECT_IDENTITY_MISMATCH')
    validate_source(project.get('source'))
    if (project.get('production_branch') != 'main' or
            type(project['source']['config'].get('production_deployments_enabled')) is not bool):
        raise FixError('PRODUCTION_SOURCE_STATE_MISMATCH')
    configs = project.get('deployment_configs')
    if (not isinstance(project.get('build_config'), dict) or not isinstance(configs, dict) or
            not all(isinstance(configs.get(name), dict) for name in ('production', 'preview'))):
        raise FixError('PRESERVED_CONFIGURATION_MISSING')


def validate_deployment(deployment, project_id):
    if not isinstance(deployment, dict):
        raise FixError('DEPLOYMENT_CONFIGURATION_INVALID')
    trigger = deployment.get('deployment_trigger') or {}
    metadata = trigger.get('metadata') or {}
    if (deployment.get('id') != DEPLOYMENT or deployment.get('project_id') != project_id or
            deployment.get('project_name') != PROJECT or deployment.get('environment') != 'production' or
            metadata.get('commit_hash') != EXPECTED_HEAD or metadata.get('branch') != 'main'):
        raise FixError('DEPLOYMENT_IDENTITY_MISMATCH')
    if (trigger.get('type') != 'github:push' or deployment.get('is_skipped') is not False or
            (deployment.get('latest_stage') or {}).get('name') != 'deploy' or
            (deployment.get('latest_stage') or {}).get('status') != 'success'):
        raise FixError('NATIVE_DEPLOYMENT_STATE_MISMATCH')
    # This verified historical snapshot omits repo_id. The project still requires
    # it, and project_id/head/branch/native-success are bound immediately above.
    validate_source(deployment.get('source'), allow_missing_repo_id=True)


def fix(client, *, apply=False):
    before = client.request('GET', PROJECT_PATH)
    validate_project(before)
    target = client.request('GET', DEPLOYMENT_PATH)
    validate_deployment(target, before['id'])
    enabled = before['source']['config']['production_deployments_enabled']
    report = {'project': PROJECT, 'repository': REPOSITORY, 'verified_native_deployment': DEPLOYMENT,
              'expected_head': EXPECTED_HEAD, 'planned_patch': copy.deepcopy(PATCH),
              'patch_attempts': 0, 'deployment_requests': 0, 'automatic_second_attempt': False}
    if not apply:
        report['status'] = 'validated_plan_no_writes' if enabled else 'native_production_already_disabled_no_write'
        return report

    # A fresh comparison catches intervening edits. This is not a server-side
    # lock: the narrow PATCH does not resend other settings. Readback checks
    # their preservation without attempting an automatic rollback.
    current = client.request('GET', PROJECT_PATH)
    validate_project(current)
    if (protected_config(current) != protected_config(before) or
            current['source']['config']['production_deployments_enabled'] is not enabled):
        raise FixError('CONFIGURATION_CHANGED_BEFORE_PATCH')
    if not enabled:
        report['status'] = 'native_production_already_disabled_no_write'
        return report

    client.approved_patch = copy.deepcopy(PATCH)
    patch_result = 'acknowledged'
    try:
        client.request('PATCH', PROJECT_PATH, PATCH)
    except FixError as error:
        patch_result = str(error)
        if patch_result not in ('API_REQUEST_UNCONFIRMED', 'API_RESPONSE_INVALID', 'API_RESULT_UNCONFIRMED', 'API_RESPONSE_TOO_LARGE') and not patch_result.startswith('API_HTTP_5'):
            raise FixError('PATCH_REJECTED__' + patch_result) from None
    after = client.request('GET', PROJECT_PATH)
    validate_project(after)
    if after['source']['config']['production_deployments_enabled'] is not False:
        raise FixError('READBACK_NATIVE_PRODUCTION_STILL_ENABLED__' + patch_result)
    if protected_config(after) != protected_config(before):
        raise FixError('READBACK_OTHER_CONFIGURATION_CHANGED_NO_FURTHER_WRITE')
    report.update({'status': 'native_production_disabled_verified',
                   'patch_attempts': client.patch_attempts, 'patch_result': patch_result,
                   'other_project_configuration_preserved': True,
                   'preview_configuration_preserved': True,
                   'build_configuration_preserved': True,
                   'environment_configuration_preserved': True,
                   'other_source_configuration_preserved': True})
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    client = None
    try:
        if os.environ.get('CLOUDFLARE_ACCOUNT_ID', '').strip() != ACCOUNT:
            raise FixError('ACCOUNT_IDENTITY_MISMATCH')
        token = os.environ.get('CLOUDFLARE_API_TOKEN', '').strip()
        if not token:
            raise FixError('TOKEN_MISSING')
        if args.apply and (os.environ.get('GITHUB_REPOSITORY') != REPOSITORY or
                os.environ.get('GITHUB_REF') != 'refs/heads/' + BRANCH or
                os.environ.get('GITHUB_EVENT_NAME') != 'push' or os.environ.get('GITHUB_RUN_ATTEMPT') != '1'):
            raise FixError('UNAPPROVED_EXECUTION_CONTEXT')
        client = PagesClient(token)
        print(json.dumps(fix(client, apply=args.apply), indent=2))
        return 0
    except Exception as error:
        print(json.dumps({'status': 'stopped', 'reason': str(error) if isinstance(error, FixError) else 'UNEXPECTED_FIX_ERROR',
                          'patch_attempts': client.patch_attempts if client else 0,
                          'deployment_requests': 0, 'automatic_second_attempt': False}))
        return 1


if __name__ == '__main__':
    sys.exit(main())
