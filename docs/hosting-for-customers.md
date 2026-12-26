# Hosting OpenStudio for customers

How to run OpenStudio for several customers, one instance each. This is for whoever operates the instances. A team that runs one server for itself needs only [Set it up for a team](https://studio.steamfield.io/docs/self-hosting/set-up-for-a-team/).

An instance has one workspace, and every member of it can open and change every chart. Two customers can't share one. Nothing in the project creates or lists instances, so keep your own record of each customer's hostname, version, storage and contacts.

## What to create for each customer

| Item | Notes |
| --- | --- |
| Editor hostname | Such as `acme.charts.example.com`, with its own certificate or a wildcard one |
| Data volume | A local disk or block storage, never NFS or EFS. It holds the charts, members and settings |
| Server | One container, in its own Compose folder or Kubernetes namespace |
| Session secret | `openssl rand -hex 32`, never reused. It signs sessions and encrypts the assistant keys an admin saves |
| Reader hostname, bucket and its credentials | Only when charts are published through a CDN. Without them, charts are served from the editor's hostname under `/p/` |
| Organization sign-in client | Registered by the customer in their own Entra ID, Okta or Google. They send you the issuer, client ID and client secret |
| Backup destination | Off the machine, with access separate from other customers' backups |

Settle the hostnames before the first chart is published. Published pages and the embed codes in customers' articles contain them.

## Start an instance without a setup code

These settings create the workspace and the first admin at the first start. Put them in the customer's `.env`, or in the ConfigMap in [openstudio.yaml](../deploy/kubernetes/openstudio.yaml):

```dotenv
OPENSTUDIO_VERSION=0.2.0
OPENSTUDIO_PORT=6171
OPENSTUDIO_PUBLIC_URL=https://acme.charts.example.com
OPENSTUDIO_ACCOUNTS=1
OPENSTUDIO_SECRET=
OPENSTUDIO_TRUST_PROXY=1
OPENSTUDIO_WORKSPACE='Acme News'
OPENSTUDIO_ADMIN_EMAIL=admin@acme.example
OPENSTUDIO_ADMIN_PASSWORD=
OPENSTUDIO_BACKUP_HOURS=24
```

Fill in the secret and a password of at least 12 characters. The server refuses to start without the secret. For a customer who signs in with their organization from the first day, leave out the password, set `OPENSTUDIO_OIDC_ONLY=1` and add the provider's settings. The first admin is then whoever signs in with that email. [Organization sign-in](https://studio.steamfield.io/docs/self-hosting/organization-sign-in/) lists what each provider needs.

`OPENSTUDIO_VERSION` and `OPENSTUDIO_PORT` are read by Compose only. In Kubernetes, set the image tag instead. Secrets can come from files, through names that end in `_FILE`; the [configuration reference](https://studio.steamfield.io/docs/configuration/reference/) has the list.

Check the new instance:

```sh
curl https://acme.charts.example.com/_studio/v1/health
```

It prints `{"version":"0.2.0"}`. The log has a line that starts with `Members  1`, and no setup code. The admin settings do nothing once an admin exists, so remove the password from `.env` after the customer has changed it.

## Keep customers apart

- **Containers.** Give each its own data folder, `.env` and, on a shared machine, its own `OPENSTUDIO_PORT`. Compose names a project after its folder, so use one folder per customer. The bundled Caddyfile serves one hostname. For several on one machine, run one proxy for all of them and leave out the `proxy` profile.
- **The proxy.** `OPENSTUDIO_TRUST_PROXY=1` trusts whatever connects to the port. Make the port reachable only from the proxy, or anyone who reaches it can fake the address used for sign-in limits and the audit log.
- **Browsers.** Session cookies belong to one hostname. Don't put two customers on one hostname under different paths. The server refuses a public URL with a path.
- **Published charts.** Use a bucket and reader hostname per customer. The [AWS template](../deploy/aws/publishing.yaml) makes both, so deploy it once per customer with a different stack name. If you share a bucket, give each customer a prefix and a role limited to it. A prefix alone doesn't stop one instance's credentials from reaching another's files.
- **Machine resources.** The server has no setting for memory, CPU or total disk use. Set limits in Compose or Kubernetes, and give each customer a separate volume so that one can't fill another's disk. Publishing has its own limits: `OPENSTUDIO_PUBLISH_DAILY`, `OPENSTUDIO_PUBLISH_BYTES` and `OPENSTUDIO_PUBLISH_WRITES`.
- **Your access.** Anyone who can read a data volume or its backups can read that customer's charts and members' emails.

## Upgrade

Pin a full version for every instance, so that a restart never upgrades one.

1. Read the [changelog](../CHANGELOG.md).
2. Upgrade an instance of your own, restored from a backup or filled with test charts. Sign in, edit a chart and publish it.
3. Upgrade one customer, then the rest in groups. For each, take a snapshot, change the version, restart, and check that the health address prints the new version.

Each instance is unavailable while it restarts, and so are charts it serves from `/p/`. Charts on a CDN stay up. Never run the old and new containers together: the second one waits up to 20 seconds for the folder, then refuses to start.

A newer version can change the database, and an older one then refuses to open it. Going back means restoring the snapshot with the old version, which loses everything saved since. Stop at the first instance that goes wrong.

## Back up and restore

`OPENSTUDIO_BACKUP_HOURS=24` keeps the last seven daily snapshots in the instance's own data folder. The first is taken 10 seconds after the start. Copy them off the machine; a snapshot on the same disk doesn't help when the disk is lost.

A snapshot holds charts, themes, members, settings and charts published to the disk. It doesn't hold the session secret, `.env` or a bucket's files. Store the secret separately from the snapshots, and back up buckets with their provider's tools.

Restoring always goes into a new or empty folder, using an image at least as new as the one that made the snapshot. The commands are in [Back up, move and upgrade](https://studio.steamfield.io/docs/self-hosting/back-up-and-upgrade/) and, for Kubernetes, [Restore a snapshot](https://studio.steamfield.io/docs/self-hosting/kubernetes/#restore-a-snapshot). Practice on a scratch instance with a copy of a real snapshot, and count the charts afterwards. If the scratch instance has the customer's bucket credentials, publishing or unpublishing there changes the live charts, so leave them out.

## Move a customer out

The customer can run the same image, so they leave with a working server and not only an export.

1. Agree on a time and ask people to stop editing. Take a snapshot, then stop the instance.
2. Send them the snapshot, the version number, and a copy of the bucket if they have one. The snapshot contains members' emails and password hashes, so send it encrypted.
3. They restore it into an empty folder and start that version with their own `.env`. They should generate a new session secret. Everyone then signs in again, and an admin enters the assistant's provider keys again.
4. With a new editor hostname, they add its callback URL to their sign-in provider.

What happens to published charts depends on where they are:

| Published to | Keeps working if | Otherwise |
| --- | --- | --- |
| The server, under `/p/` | They take over the hostname, or you redirect the old one's `/p/` to the new one | Republish and replace the embed codes in articles |
| A bucket on the customer's own reader hostname | They copy the objects under the same keys and point the hostname at their CDN | Same |
| A bucket on your reader hostname | You keep serving it | Same |

After a move from one bucket to another, the new server can't take down charts published to the old one. Take down anything that has to go before you stop the old instance.

A customer who only wants the charts can use **Back up all** in the library. Each chart is a `.studio.json` file with its data, which any OpenStudio can import.

Once they confirm that the new server works, delete the data volume, the backups, the bucket, the secret, the DNS records and the logs. Deleting the AWS stack leaves its bucket behind on purpose.

## Watch the instances

There is no metrics endpoint. Use these:

- **Health.** Request `/_studio/v1/health` through the public hostname from outside your network. It answers 200 with the version, so the same check shows which instances still need an upgrade. It proves only that the server answers, not that the disk or bucket works.
- **Logs.** The image writes JSON lines to stdout, with some plain text at start. Alert on these messages:

| Message | What it means |
| --- | --- |
| `scheduled backup failed` | No new snapshot. It tries again at the next interval at the latest |
| `disk almost full` | The data disk is at least 90% used |
| `Publication failed` | The bucket refused or didn't answer. `storage` says which request |
| `Publication cleanup is pending` | Files of a chart that was taken down or replaced still have to be deleted |
| `publication storage changed` | The bucket or prefix differs from last time. If you didn't intend that, fix the setting before anyone publishes |
| `folder lock refresh failed` | The server can't write to its data folder |
| `unhandled error` | A fault in the server. Report it with the request ID |

- **Audit.** Lines with `"event":"audit"` record sign-ins, changes to members, roles and settings, and publications. They contain members' emails, so keep each customer's separate and agree on how long you store them. The server keeps its own copy in `.openstudio/logs/audit.log`, up to six files of 20 MB.
- **Backups.** Check that the newest snapshot in your off-site copy is less than two days old. An admin of the instance can see its snapshots and disk use under **Admin**, on the **System** page.

## What isn't there

- **SAML.** Organization sign-in is OpenID Connect only.
- **SCIM.** Removing someone at the provider stops new sign-ins, but not a session that's already open or an agent token. Remove the member in **Admin** too, and set `OPENSTUDIO_SESSION_HOURS` to limit how long a session lasts.
- **A metrics endpoint.**
- **More than one replica.** An instance has no failover. If its machine is lost, you start it elsewhere from the volume or a snapshot.
- **A control plane.** Creating, upgrading and removing instances is up to your own scripts.
