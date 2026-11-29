"""Explicit main-only release exercise. Never called by CI; no credentials in files."""
import argparse
from datetime import datetime, timezone
import ipaddress
import json
import os
from pathlib import Path
import re
import subprocess
import time
from urllib.parse import quote
from urllib.request import urlopen
import uuid

from azure_bootstrap import az
import seed_demo_groups
from deploy_azure import health

ROOT = Path(__file__).resolve().parents[1]
API = '2025-07-01'


def context():
    if (os.environ.get('GITHUB_ACTIONS') != 'true'
            or os.environ.get('GITHUB_REF') != 'refs/heads/main'
            or os.environ.get('GITHUB_REPOSITORY') != 'xanman04/devops_assignment'):
        raise ValueError('Release exercise is restricted to this repository main workflow.')
    prefix = os.environ['PREFIX']
    if not re.fullmatch(r'[a-z][a-z0-9-]{2,19}', prefix) or os.environ['RESOURCE_GROUP'] != 'rg-'+prefix:
        raise ValueError('Unexpected resource scope.')
    uuid.UUID(os.environ['ARM_SUBSCRIPTION_ID'])
    if not re.fullmatch(r'[0-9a-f]{40}', os.environ['GITHUB_SHA']):
        raise ValueError('Expected a full release SHA.')
    if not os.environ['GITHUB_RUN_ID'].isdigit():
        raise ValueError('Expected a workflow run ID.')
    return prefix, 'rg-'+prefix


def directory():
    context()
    result = Path(os.environ['RUNNER_TEMP'])/'bassline-live-evidence'
    result.mkdir(exist_ok=True)
    return result


def write(name, value):
    (directory()/name).write_text(json.dumps(value, indent=2)+'\n', encoding='utf-8')


def read(name):
    return json.loads((directory()/name).read_text(encoding='utf-8'))


def endpoint(service):
    prefix, group = context()
    if service not in {'discovery', 'groups'}:
        raise ValueError('Unknown domain service.')
    return (f'https://management.azure.com/subscriptions/{os.environ["ARM_SUBSCRIPTION_ID"]}'
            f'/resourceGroups/{group}/providers/Microsoft.App/containerApps/{prefix}-{service}')


def running(service):
    app = az('rest', '--method', 'get', '--url', endpoint(service)+'?api-version='+API)
    return app['properties'].get('runningStatus')


def lifecycle(service, action):
    if action not in {'start', 'stop'}:
        raise ValueError('Only start/stop operations are permitted.')
    az('rest', '--method', 'post', '--url', endpoint(service)+'/'+action+'?api-version='+API)
    expected = 'Running' if action == 'start' else 'Stopped'
    deadline = time.monotonic()+180
    while time.monotonic() < deadline:
        if running(service) == expected:
            return
        time.sleep(5)
    raise RuntimeError('Container App lifecycle deadline exceeded.')


def ensure_running(service):
    # A timed-out stop may still be transitioning. Do not race it with start.
    deadline = time.monotonic()+240
    while time.monotonic() < deadline:
        status = running(service)
        if status == 'Running':
            return
        if status == 'Stopped':
            lifecycle(service, 'start')
            return
        time.sleep(5)
    raise RuntimeError('App did not settle into a recoverable lifecycle state.')


def inspect_release():
    prefix, group = context()
    if (directory()/'restore-required.json').exists() and read('restore-required.json'):
        raise ValueError('An earlier recovery obligation must be resolved first.')
    # Main may advance while a queued dispatch waits: do not exercise stale images.
    head = subprocess.check_output(['gh', 'api', 'repos/xanman04/devops_assignment/git/ref/heads/main',
                                   '--jq', '.object.sha'], text=True).strip()
    if head != os.environ['GITHUB_SHA']:
        raise ValueError('Main advanced; dispatch verification for the current deployed main.')
    apps = az('containerapp', 'list', '--resource-group', group)
    urls = {}
    for service in ('discovery', 'groups'):
        matches = [a for a in apps if a['name'] == prefix+'-'+service]
        if len(matches) != 1:
            raise ValueError('Expected exactly the own named application.')
        app = matches[0]
        image = app['properties']['template']['containers'][0]['image']
        if image != f'ghcr.io/xanman04/bassline-{service}:'+head:
            raise ValueError('Application image does not match the dispatched main SHA.')
        host = app['properties']['configuration']['ingress']['fqdn']
        if not host.startswith(prefix+'-'+service+'.') or not host.endswith('.azurecontainerapps.io'):
            raise ValueError('Unexpected application host.')
        urls[service] = 'https://'+host
    health(urls, head)
    if any(running(s) != 'Running' for s in urls):
        raise ValueError('Both applications must initially be running.')
    storage = az('storage', 'account', 'show', '--resource-group', group, '--name', prefix.replace('-', '')+'ui')
    write('configuration.json', {'sha': head, 'urls': urls, 'ui': storage['primaryEndpoints']['web'],
                                'run_id': os.environ['GITHUB_RUN_ID']})
    write('restore-required.json', [])
    return read('configuration.json')


def discovery_command(command_name, additional_environment, arguments=()):
    if command_name not in {'prepare_live_check', 'retire_live_check', 'grant_moderator', 'seed_demo_content'}:
        raise ValueError('Unknown operator command.')
    prefix, group = context()
    head = read('configuration.json')['sha']
    rule = prefix+'-verify-'+os.environ['GITHUB_RUN_ID']
    write('firewall.json', {'rule': rule})
    try:
        with urlopen('https://api.ipify.org', timeout=15) as response:  # nosec B310 - literal https URL
            address = response.read(80).decode().strip()
        ipaddress.ip_address(address)
        az('sql', 'server', 'firewall-rule', 'create', '--resource-group', group, '--server', prefix+'-sql',
           '--name', rule, '--start-ip-address', address, '--end-ip-address', address)
        environment = dict(os.environ, DATABASE_URL=(
            f'mssql://bassline_discovery:{quote(os.environ["DISCOVERY_DB_PASSWORD"], safe="")}@'
            f'{prefix}-sql.database.windows.net:1433/{prefix}-discovery-db'))
        command = ['docker', 'run', '--rm']
        for name in ('DATABASE_URL', 'DJANGO_SECRET_KEY') + additional_environment:
            command.extend(['-e', name])
        command.extend(['ghcr.io/xanman04/bassline-discovery:'+head, 'python', 'manage.py', command_name, *arguments])
        result = subprocess.run(command, env=environment, capture_output=True, text=True, check=False)
        if result.returncode:
            if command_name == 'grant_moderator' and 'That Bassline account does not exist.' in result.stderr:
                raise ValueError('The selected Bassline account does not exist. Register it first; no account or password was created.')
            if command_name == 'seed_demo_content':
                for safe in ('DEMO_ACCOUNT_PASSWORD must contain', 'DEMO_ACCOUNT_PASSWORD was rejected',
                             'DEMO_ACCOUNT_PASSWORD does not match', 'Refusing to adopt'):
                    if safe in result.stderr:
                        raise ValueError('Demo content was not loaded: ' + safe + '. See the operator guide.')
            raise RuntimeError('Operator command failed; database diagnostics withheld. Check the selected existing account and operator guide.')
        return json.loads(result.stdout.strip().splitlines()[-1])
    finally:
        cleanup_firewall()


def prepare():
    inspect_release()
    write('fixture.json', discovery_command('prepare_live_check', ('LIVE_CHECK_PASSWORD',)))
    audit_migration()


def hide_fixture():
    result = discovery_command('retire_live_check', ())
    write('fixture-retired.json', result)
    # Discovery's public answer is the evidence; the command's own output is not.
    for ids, path, key in ((result['hidden_event_ids'], '/api/browse/', 'events'),
                           (result['retired_venue_ids'], '/api/venues/', 'venues')):
        with urlopen(read('configuration.json')['urls']['discovery']+path, timeout=60) as response:  # nosec B310 - https URL of the deployed release
            if any(record['id'] in ids for record in json.load(response)[key]):
                raise RuntimeError('The verification '+key+' are still publicly listed.')


def retire():
    """Operator dispatch: hide the fixture event and venue left public by an earlier check."""
    inspect_release()
    hide_fixture()


def retire_after_run():
    """End of every check, failed ones included. Uses the release this run inspected, even if main has advanced."""
    if not (directory()/'configuration.json').exists():
        print('No release was inspected, so no fixture was prepared.')
        return
    hide_fixture()


def grant_moderator():
    inspect_release()
    write('moderator-grant.json', discovery_command('grant_moderator', ('MODERATOR_USERNAME',)))


def load_demo(refresh_dates=False):
    config = inspect_release()
    if len(os.environ.get('DEMO_ACCOUNT_PASSWORD', '')) < 12:
        raise ValueError('Set the DEMO_ACCOUNT_PASSWORD repository secret (at least 12 characters) first.')
    result = {'sha': config['sha'], 'content': discovery_command(
        'seed_demo_content', ('DEMO_ACCOUNT_PASSWORD',), ('--refresh-dates',) if refresh_dates else ())}
    # Groups are created through the public APIs, as the demo accounts, after Discovery holds their events.
    result['groups'] = seed_demo_groups.seed(config['urls']['discovery'], config['urls']['groups'],
                                             os.environ['DEMO_ACCOUNT_PASSWORD'])
    write('demo-content.json', result)


def audit_migration():
    config = read('configuration.json')
    before = json.loads((ROOT/'evidence/azure/2026-11-23-before-slug-migration.json').read_text(encoding='utf-8'))
    with urlopen(config['urls']['discovery']+'/api/genres/', timeout=30) as response:  # nosec B310 - https URL of the deployed release
        after = json.load(response)['categories']
    original = {row['id']: row['name'] for row in before['genre_categories']}
    if not original:
        raise ValueError('Before-migration evidence must contain populated rows.')
    current = {row['id']: row for row in after}
    if len(current) != len(after) or any(i not in current or current[i]['name'] != name for i, name in original.items()):
        raise ValueError('Previously populated category IDs/names were not preserved.')
    slugs = [row.get('slug') for row in after]
    if any(not isinstance(s, str) or not s for s in slugs) or len(set(slugs)) != len(slugs):
        raise ValueError('Backfilled slugs must be nonempty and unique.')
    records = read('fixture.json').get('migrations', [])
    if {row['name'] for row in records} != {'0014_genrecategory_slug', '0015_genrecategory_slug_unique'}:
        raise ValueError('Both applied migration records are required.')
    for record in records:
        datetime.fromisoformat(record['applied_at'])
    write('migration-audit.json', {'observed_at_utc': datetime.now(timezone.utc).isoformat(),
          'sha': config['sha'], 'baseline': 'evidence/azure/2026-11-23-before-slug-migration.json',
          'preserved_categories': [{'id': i, 'name': name, 'slug': current[i]['slug']} for i, name in original.items()],
          'applied_records': records,
          'limit': 'Applied database records and public before/after rows; not an original startup console log.'})


def cleanup_firewall():
    prefix, group = context()
    path = directory()/'firewall.json'
    if path.exists():
        expected = prefix+'-verify-'+os.environ['GITHUB_RUN_ID']
        if read('firewall.json')['rule'] != expected:
            raise ValueError('Unexpected firewall recovery marker.')
        existing = az('sql', 'server', 'firewall-rule', 'list', '--resource-group', group, '--server', prefix+'-sql')
        if any(rule['name'] == expected for rule in existing):
            az('sql', 'server', 'firewall-rule', 'delete', '--resource-group', group,
               '--server', prefix+'-sql', '--name', expected)
        path.unlink()


def stop(service):
    endpoint(service)  # Validate before recording the recovery obligation.
    pending = read('restore-required.json')
    if pending:
        raise ValueError('Restore the previous domain before stopping another.')
    # Persist before the request, including the ambiguous accepted-but-client-failed case.
    write('restore-required.json', [service])
    lifecycle(service, 'stop')


def restore():
    path = directory()/'restore-required.json'
    errors = []
    if path.exists():
        pending = read('restore-required.json')
        for service in list(pending):
            try:
                endpoint(service)
                ensure_running(service)
                pending.remove(service)
                write('restore-required.json', pending)
            except Exception:  # noqa: BLE001 - attempt every recovery step, then raise
                errors.append(service)
    try:
        cleanup_firewall()
    except Exception:  # noqa: BLE001 - attempt every recovery step, then raise
        errors.append('temporary firewall')
    # Recovery deliberately does not require main still to equal the dispatched SHA.
    if (directory()/'configuration.json').exists():
        try:
            config = read('configuration.json')
            health(config['urls'], config['sha'])
        except Exception:  # noqa: BLE001 - attempt every recovery step, then raise
            errors.append('final health')
    if errors:
        raise RuntimeError('Recovery requires attention: '+', '.join(errors))


def recover_all():
    """Explicit recovery dispatch if a killed runner lost its private markers."""
    prefix, group = context()
    failures = []
    for service in ('discovery', 'groups'):
        try:
            app = az('containerapp', 'show', '--resource-group', group, '--name', prefix+'-'+service)
            image = app['properties']['template']['containers'][0]['image']
            expected = 'ghcr.io/xanman04/bassline-'+service+':'
            if not image.startswith(expected) or not re.fullmatch(r'[0-9a-f]{40}', image[len(expected):]):
                raise ValueError('Unexpected recovery image.')
            host = app['properties']['configuration']['ingress']['fqdn']
            if not host.startswith(prefix+'-'+service+'.') or not host.endswith('.azurecontainerapps.io'):
                raise ValueError('Unexpected recovery host.')
            ensure_running(service)
            health({service: 'https://'+host}, image[len(expected):])
        except Exception:  # noqa: BLE001 - attempt every recovery step, then raise
            failures.append(service)
    for rule in az('sql', 'server', 'firewall-rule', 'list', '--resource-group', group, '--server', prefix+'-sql'):
        if re.fullmatch(re.escape(prefix)+r'-verify-[0-9]+', rule['name']):
            az('sql', 'server', 'firewall-rule', 'delete', '--resource-group', group,
               '--server', prefix+'-sql', '--name', rule['name'])
    if failures:
        raise RuntimeError('Explicit recovery failed for '+', '.join(failures))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['prepare', 'stop', 'restore', 'recover', 'moderator', 'demo', 'retire', 'retire-after-run'])
    parser.add_argument('service', nargs='?', choices=['discovery', 'groups'])
    args = parser.parse_args()
    if args.action == 'prepare': prepare()
    elif args.action == 'restore': restore()
    elif args.action == 'recover': recover_all()
    elif args.action == 'moderator': grant_moderator()
    elif args.action == 'retire': retire()
    elif args.action == 'retire-after-run': retire_after_run()
    elif args.action == 'demo': load_demo(os.environ.get('DEMO_REFRESH_DATES') == 'true')
    elif args.service: stop(args.service)
    else: parser.error('stop requires a service')
