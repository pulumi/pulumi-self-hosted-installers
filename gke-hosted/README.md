# Deploying Pulumi Self Hosted to Google Cloud Platform

This folder and sub folders contain the three Pulumi programs to build the infrastructure and deploy the containers necessary to run Pulumi' self hosted backend onto Google Kubernetes Engine (GKE).

> ⚠️ Before proceeding, please take the provided installation code and commit it **as-is** to your own source control. As you make changes or customize it, please commit these to your repo as well. This will help keep track of customizations and updates.

> ℹ️ You will likely want to use one of the [Self-Managed Backends](https://www.pulumi.com/docs/intro/concepts/state/#logging-into-a-self-managed-backend) as the state storage for this installer. Please document this (in the repo your store this code, an internal wiki, etc) so that future updates will be straightforward for you and your colleagues.

## Installer Revision History
Version ID | Date | K8s Version Supported | Note
---|---|---|--
1.0 | -- | Initial versions of the new eks installer.
2.0 | March, 2026 | Add support for new env vars to enable V2 DB schema. **DO NOT USE THIS VERSION OF THE INSTALLER FOR AN EXISTING INSTALL. CONTACT PULUMI SUPPORT TO MIGRATE THE DB FIRST.**
2.1 | September, 2026 | -- | Moves the 02-kubernetes search cluster from OpenSearch 2.x to 3.7.0. See the OpenSearch upgrade procedure below.
2.2 | December, 2026 | -- | RSA-4096 SAML key.
2.3 | December, 2026 | -- | Adds the `dbVersion` setting to 01-infrastructure, allowing MySQL 8.4. Existing installs stay on 8.0 until upgraded; see [Upgrading MySQL 8.0 -> 8.4](#upgrading-mysql-80---84).

## Prerequisites
* Domain name and access to create two endpoints:
  * api.{domain} - e.g. api.pulumi.example.com
  * app.{domain} - e.g. app.pulumi.example.com
* TLS certificates for each domain endpoint.  
  * See [Creating and Using Self-Signed Certificates](#creating-and-using-self-signed-certificates) below if you wish to use self-signed certificates. 
* SMTP Server
  * Not needed for testing, but required to enable invitation and "forgot-password" workflows.

## What does each Pulumi program do?

### 01-infrastructure

This program deploys the following:

* Networking 
* MySQL server and database
* Buckets for state and policy storage

### 02-kubernetes

This program deploys the following:

* GKE Cluster
* Ingress Controller

### 03-application

This program creates and deploys the following:

* SAML/SSO Certificate used for SAML/SSO if set up in the service.
* OIDC signing keys for the API's v1 and v2 OIDC issuers (`OIDC_KEYS` and `OIDC_KEYS_V2`).
* Encryption Services 
  *Currently sets up a "Local keys" encryption service as per: https://www.pulumi.com/docs/guides/self-hosted/components/api/#encryption-services. 
  * This service is used to encrypt Pulmi config values and outputs. This will be migrated to GCP Secrets Manager when this issue is closed: https://github.com/pulumi/pulumi-service/issues/8785
* API and Console service containers that run the Pulumi service.

## Deploying the System

Pulumi is used to deploy Pulumi. To that end, you will need a state backend - see: https://www.pulumi.com/docs/intro/concepts/state/#logging-into-a-self-managed-backend. And specifically, you will likely use GCP storage for the state backend as per: https://www.pulumi.com/docs/intro/concepts/state/#logging-into-the-google-cloud-storage-backend.

### Naming the stacks

To ensure that the Pulumi program can access variables between the three deployments, you'll need to specify unique stack names. In the instructions below these are names `{stackName1}`, `{stackName2}` and `{stackName3}`. They can be whatever you want them to be, but they need to be consistent when asked for in the instructions.

### Google Cloud Platform Authentication

Since the installer uses Pulumi to deploy the service into Google Cloud Platform (GCP), you do need to be able to deploy resources to GCP. To this end, you will likely need to run these two `gcloud auth` commands:
* `gcloud auth login` - see https://cloud.google.com/sdk/docs/authorizing#authorize_with_a_user_account 
* `gcloud auth application-default login` - see https://cloud.google.com/sdk/gcloud/reference/auth/application-default/login

### Deploy 01-infrastructure
1. `cd 01-infrastructure`
1. `npm install`
1. `pulumi stack init organization/01-infrastructure-selfhosted-gke/{stackName1}` 
   Note: The stack name plus the common name (optionally set below) is used when naming resources. So, keep these two names under, say, 20 characters in total to avoid hitting GCP naming convention limits.
1. `pulumi config set gcp:project {GCP project name}`
1. `pulumi config set gcp:region {GCP region}` - e.g. us-east1
1. `pulumi config set gcp:zone {GCP zone}` - e.g. us-east1-a
Optional settings (will use default values if not set)
1. `pulumi config set commonName {common base name to use for resources}` - uses "pulumiselfhosted" if not set
   Note: See note above regarding the stackname.
1. `pulumi config set dbInstanceType {GCP SQL DB instance type}` - uses "db-g1-small" if not set
1. `pulumi config set dbUser {user name for SQL DB}` - uses "pulumiadmin" if not set
1. `pulumi config set dbVersion 8.4` - the MySQL major version, `8.0` (the default) or `8.4`. New installs should
   use `8.4`, which needs a service image tag of `20260922-5480-signed` or later. On an existing install, changing
   this upgrades the database; see [Upgrading MySQL 8.0 -> 8.4](#upgrading-mysql-80---84) first.
1. `pulumi config set dbEdition ENTERPRISE_PLUS` - the Cloud SQL edition, `ENTERPRISE` or `ENTERPRISE_PLUS`. Unset on 8.0;
   on 8.4 it defaults to `ENTERPRISE`, which supports the default `db-g1-small` tier. Enterprise Plus needs a
   `db-perf-optimized-N-*` tier, so set `dbInstanceType` to one in the same step.
1. `pulumi up` - Wait to complete before proceeding.

### Deploy 02-kubernetes
1. `cd ../02-kubernetes`
1. `npm install`
1. `pulumi stack init organization/02-kubernetes-selfhosted-gke/{stackName2}` 
   Note: The stack name plus the common name (optionally set below) is used when naming resources. So, keep these two names under, say, 20 characters in total to avoid hitting GCP naming convention limits.
1. `pulumi config set gcp:project {GCP project name}`
1. `pulumi config set gcp:region {GCP region}` - e.g. us-east1
1. `pulumi config set gcp:zone {GCP zone}` - e.g. us-east1-a
1. `pulumi config set stackName1 organization/01-infrastructure-selfhosted-gke/{stackName1}` - the full stack name for the "01-infrastructure" stack.
Optional settings (will use default values if not set)
1. `pulumi config set commonName {common base name to use for resources}` - uses "pulumiselfhosted" if not set
   Note: See note above regarding the stackname.
1. `pulumi config set clusterVersion {Kubernetes cluster version to use}` - defaults to latest version currently supported by the installer.
1. `pulumi up` - Wait to complete before proceeding.

### Deploy 03-application
1. `cd ../03-application`
1. `npm install`
1. `pulumi stack init organization/03-application-selfhosted-gke/{stackName3}` 
1. `pulumi config set stackName1 organization/01-infrastructure-selfhosted-gke/{stackName1}` - the full stack name for the "01-infrastructure" stack.
1. `pulumi config set stackName2 organization/02-kubernetes-selfhosted-gke/{stackName2}` - the full stack name for the "02-kubernetes" stack.
1. `pulumi config set apiDomain {domain for api}` - e.g. api.pulumi.example.com (must start with "api")
1. `pulumi config set consoleDomain {domain for console}` - e.g. app.pulumi.example.com (must start with "app")
1. `pulumi config set licenseKey {licenseKey} --secret` - the license key is available from your Pulumi contact.
1. `pulumi config set agGridLicenseKey {agGridLicenseKey} --secret` - the license key is available from your Pulumi contact.
1. `pulumi config set imageTag {imageTag}` - use "latest" or find the latest tag to pin to here: https://hub.docker.com/r/pulumi/service
1. `cat {path to api key file} | pulumi config set apiTlsKey --secret --` (on a mac or linux machine)
1. `cat {path to api cert file} | pulumi config set apiTlsCert --secret --` (on a mac or linux machine)
1. `cat {path to console key file} | pulumi config set consoleTlsKey --secret --` (on a mac or linux machine)
1. `cat {path to console cert file} | pulumi config set consoleTlsCert --secret --` (on a mac or linux machine)
Optional settings, but highly recommended for production.
If not set, "forgot password" and email invites will not work but direct sign ups and general functionality will still work. So you can skip these settings for basic testing.
1. `pulumi config set smtpServer {smtp server:port}` (for example: smtp.domain.com:587)
1. `pulumi config set smtpUsername {smtp username}`
1. `pulumi config set smtpPassword {smtp password} --secret`
1. `pulumi config set smtpFromAddress {smtp from address}` (email address that the outgoing emails come from)
1. `pulumi config set recaptchaSiteKey {recaptchaSiteKey}` (this must be a Cloudflare Turnstile widget Site Key)
1. `pulumi config set recaptchaSecretKey {recaptchaSecretKey} --secret` (this must be a Cloudflare Turnstile widget Secret Key)
Optional setting will use default value if not set.
1. `pulumi config set samlSsoEnabled true` - set to false by default.
1. `pulumi config set ingressAllowList {cidr range list}` (allow list of IPv4 CIDR ranges to allow access to the self-hosted Pulumi Cloud. Not setting this will allow the service to be open to the any address that can route to it). Proper formatting can be seen [here](https://github.com/kubernetes/ingress-nginx/blob/main/docs/user-guide/nginx-configuration/annotations.md#whitelist-source-range)
1. `pulumi up`

### Configure DNS

To get the IP address output for the cluster, run the following in the `02-kubernetes` folder: 

```
pulumi stack output ingressServiceIp
```

Create DNS A record entries for `{domain for api}` and `{domain for console}` that point to the IP returned from the above command.

### Pulumi Login

Login to your Self-Hosted Pulumi Service with the following command:

```
pulumi login {domain for api}
```

Or from the `03-application` directory:

```
pulumi login $(pulumi stack output apiUrl)
```

## Upgrading OpenSearch 2.x -> 3.7

This is a disruptive update to the search cluster in 02-kubernetes but does NOT destroy any stateful resources
(e.g. the MySQL server, or the buckets). Allow for about thirty minutes, plus the time it takes to reindex.

This installer deploys the OpenSearch chart with `persistence` disabled, so the pods hold their indices in ephemeral
storage and any pod replacement discards them. The search cluster is not stateful and can be reindexed on demand, so
this costs a service disruption but no permanent data loss - it just means a reindex is required afterwards.

Unlike the EKS installer, this one deploys no OpenSearch Dashboards chart, and the OpenSearch StatefulSet and Service
selectors are identical between 2.x and 3.7.0. There is no immutable field to work around, so `pulumi up` upgrades
the cluster in place.

### Update and Deploy

* 01-infrastructure
  * SKIP
* 02-kubernetes
  * Run `npm install` to pick up the package versions pinned by this release.
  * Run `pulumi up`
    * This rolls the `opensearch-cluster-master` StatefulSet onto the 3.7.0 image.
    * The admin password is generated by this stack and exported as `openSearchPassword`, so nothing needs to be set
      by hand. OpenSearch dropped the built-in `admin`/`admin` account in 2.12 and the chart takes the generated
      value through `OPENSEARCH_INITIAL_ADMIN_PASSWORD`.
    * The cluster runs on GKE Autopilot with `sysctlInit` disabled, so `vm.max_map_count` is set by the
      `max-map-count-setter` DaemonSet instead. 3.7.0 wants the same 262144 as 2.x, so that DaemonSet is unchanged.
* 03-application
  * SKIP

Once the pods are running again (`kubectl -n $(pulumi stack output appNamespace) get pods` from `02-kubernetes`),
log in to the service. The resources page will be empty until the search cluster is repopulated, so an admin should
go to Settings->Self-hosted and reindex it:
[Re-index opensearch](https://www.pulumi.com/docs/pulumi-cloud/admin/self-hosted/components/search/#backfilling-data)

## Upgrading MySQL 8.0 -> 8.4

Cloud SQL moves MySQL 8.0 instances onto paid extended support on January 1, 2027. See
[Cloud SQL extended support](https://cloud.google.com/sql/docs/mysql/extended-support).

Cloud SQL upgrades the instance in place: the data, instance name and IP address stay the same, so 02-kubernetes and
03-application need no changes. The service is unavailable while the upgrade runs, and the upgrade cannot be undone.
Cloud SQL takes a backup before and after the upgrade. To roll back, restore the pre-upgrade backup to a new instance.

1. **Upgrade the service first.** MySQL 8.4 needs service image tag `20260922-5480-signed` or later. Older images
   work against 8.0 but not 8.4. In 03-application, set `imageTag` to that tag or newer, run `pulumi up`, and check that
   the service is healthy before going on.
1. **Check that the instance is ready.** Follow the prerequisites in
   [Cloud SQL's in-place major version upgrade guide](https://cloud.google.com/sql/docs/mysql/upgrade-major-db-version-inplace),
   including its pre-check, which reports anything that would block the upgrade.
1. **Upgrade the instance.** In 01-infrastructure:
   * `pulumi config set dbVersion 8.4`
   * `pulumi preview`. It must show the Cloud SQL `DatabaseInstance` as an **update** to `databaseVersion`, not a
     replacement. The instance is `protect`ed, so Pulumi would refuse a replacement anyway, but if the preview shows
     one, stop and contact Pulumi support.
   * `pulumi up`. Cloud SQL runs the upgrade as part of this update.

On 8.4 the installer sets the instance's edition to `ENTERPRISE`. Cloud SQL would otherwise create a new 8.4 instance
as Enterprise Plus, which does not offer shared-core tiers such as the default `db-g1-small`. If your instance already
runs Enterprise Plus, run `pulumi config set dbEdition ENTERPRISE_PLUS` before upgrading, or the upgrade's preview will
also show an edition change.

## Destroying the stacks

> ⚠️ Note that this will destroy all state and data for stacks deployed via the self-hosted service. So, be sure to take any backups you feel are necessary.

Due to the dependencies between the stacks, you'll need to reverse the order that you deployed them in:

1. `cd 03-application`
1. `pulumi state unprotect --all`
1. `pulumi destroy` 
1. `cd ../02-kubernetes`
1. `pulumi state unprotect --all`
1. `pulumi destroy`
1. `cd ../01-infrastructure`
1. `pulumi state unprotect --all`
1. `pulumi destroy`

## Notes

* The SSO certificate has the `currentYear()` in the name. This means that it will get replaced during the first deployment of each calendar year. The expiry date on the certificate is set to 400 days so that although a deployment may not happen each year, it will be necessary to do so otherwise the certificate will expire.
* 03-application generates the RSA signing keys for the API's two OIDC issuers and passes them to the API as
  `OIDC_KEYS` (v1 issuer at `/oidc`) and `OIDC_KEYS_V2` (v2 issuer at `/oidc/v2`). The keys are protected resources:
  replacing one rotates that issuer's signing key, and tokens already signed with the old key stop verifying.
  On an existing install, the first deploy with this version also switches the v1 issuer from the key the service stored
  in its database to the generated key, with the same effect.

## Creating and Using Self-Signed Certificates
### Creating Self-Signed Certificates
You can use the following to create self-signed certs:
  ```
  openssl \
  req -x509 -newkey rsa:4096 -keyout key.pem -out cert.pem \
  -days { days_until_expiration } -nodes -subj "/CN={ common_name }" \
  -addext "subjectAltName = DNS:{ common_name }"
  ```
  Where `{ days_until_expiration }` is set to a number of days for the cert (e.g. 365).  
  And, `{ common_name }` is set to `api.{domain}` for the api cert and key and set to `app.{domain}` for the console cert and key (e.g. api.example.com and app.example.com, respectively).

For example, if creating certs for names using the `pulumi.example.com` domain:
```
openssl \
  req -x509 -newkey rsa:4096 -keyout app.key.pem -out app.cert.pem \
  -days 365 -nodes -subj "/CN=app.pulumi.example.com" \
  -addext "subjectAltName = DNS:app.pulumi.example.com"

openssl \
  req -x509 -newkey rsa:4096 -keyout api.key.pem -out api.cert.pem \
  -days 365 -nodes -subj "/CN=api.pulumi.example.com" \
  -addext "subjectAltName = DNS:api.pulumi.example.com"
```
The resultant X.key.pem and X.cert.pem files will be used when configuring the `03-application` stack.

### Configuring Self-Signed Certificates on Workstation
  > ⚠️ If using self-signed certificates, you will need to load both the `app.` and `api.` certs into your workstation (e.g. MacOS Keychain Access) so that browser access and the `pulumi` CLI work correctly. 
#### MacOS
1. Launch the system as described above.
1. Point your browser at your `app.XXXXX` URL.
1. Click the `Not Secure` indicator in the Browser address bar.
1. Click on "Certificate is not valid" in the window that pops up.
1. Click on the Details tab and export the certificate.
1. Open "Keychain Access" on your Mac.
1. Select the "System KeyChains" in the "Keychain Access" window.
1. Click on the file that was copied to your Finder window and slide it into the "System Keychains" folder in"Keychain Access".
1. Double-click the cert file in "Keychain Access" and select "Trust" and change the settings to "Always Trust" and exit the windows.
1. Point your browser at you `api.XXXX` URL and repeat the process for it's certificate.

## Architecture Diagrams

### Overview - Deployment Flow
![Overview Diagram](./diagrams/01-overview.svg)

### Infrastructure Layer - Google Cloud Foundation
![Infrastructure Diagram](./diagrams/02-infrastructure.svg)

### Kubernetes Layer - Google Kubernetes Engine
![Kubernetes Diagram](./diagrams/03-kubernetes.svg)

### Application Layer - Pulumi Services & Configuration
![Application Diagram](./diagrams/04-application.svg)

### Security & Encryption Services
![Security Diagram](./diagrams/05-security.svg)

### Data Flow - Service Interactions
![Data Flow Diagram](./diagrams/06-data-flow.svg)

> **Note**: The architecture diagrams are maintained as standalone mermaid files in the [`diagrams/`](./diagrams/) directory. You can view them individually or use `npm run validate:standalone` to validate all diagrams.
