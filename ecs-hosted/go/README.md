# Self-Hosted Pulumi on AWS ECS Fargate - Golang

This Pulumi program deploys the Pulumi API and UI in AWS using ECS Fargate

> ⚠️ Before proceeding, please take the provided installation code and commit it **as-is** to your own source control. As you make changes or customize it, please commit these to your repo as well. This will help keep track of customizations and updates.

> ℹ️ You will likely want to use one of the [Self-Managed Backends](https://www.pulumi.com/docs/intro/concepts/state/#logging-into-a-self-managed-backend) as the state storage for this installer. Please document this (in the repo your store this code, an internal wiki, etc) so that future updates will be straightforward for you and your colleagues.

## Revision History

Version ID | Date       | Note
---|------------|---
1 | 01/22/2022 | DNS project added; Route53 A records are contained in a separate project to allow a different AWS account to be used, if needed.
2 | 04/15/2022 | Golang application now supports Pulumi Service operating in a private, no public internet access environment. This configuration, which is disabled by default, can be enabled by setting the `enablePrivateLoadBalancerAndLimitEgress` configuration value in both the `application` and `dns` stack configurations.
3 | 05/03/2022 | README.md split into Golang and Typescript specific versions
4 | 05/10/2022 | Optional configuration parameter `imagePrefix` added for the Application project.
5 | 01/20/2023 | MySQL 8 support.
6 | 07/17/2024 | Pulumi [Resource Search](https://www.pulumi.com/blog/self-hosted-search-and-deploy/) now available in Self-Hosted. Resource Search is enabled by setting the `enableOpenSearch` flag in the Infrastructure project. Note, other configuration values, all prefixed OpenSearch are availble.
7 | 10/20/2024 | Add ESC deployment to the installer.
8 | 05/23/2025 | Updated Go module.
9 | 03/09/2026 | Add support for new env vars to enable V2 DB schema, and additional changes to bring installer up to date. **DO NOT USE THIS VERSION OF THE INSTALLER FOR AN EXISTING INSTALL. CONTACT PULUMI SUPPORT TO MIGRATE THE DB FIRST.**
10 | 09/14/2026 | OpenSearch domain moved from 2.13 to 3.7. Existing installs must step the domain up through 2.19 out of band before running this version - see the OpenSearch upgrade section below.
11 | 12/08/2026 | Post-quantum TLS policy on the load balancers and a TLS 1.3 policy on the OpenSearch domain, and an RSA-4096 SAML key.
12 | 12/08/2026 | Adds the `dbVersion` setting to the infrastructure project, allowing Aurora MySQL 8.4. Existing installs stay on 8.0 until upgraded; see [Upgrading MySQL 8.0 -> 8.4](#upgrading-mysql-80---84).

## User Guides

- [Self-Hosted Pulumi Service][self-hosted-pulumi-user-guide]
- [Pulumi API Service][pulumi-api-service-user-guide]
- [Pulumi Console Service][pulumi-console-service-user-guide]

## Requirements

- [Get Started with Pulumi and AWS][get-started-aws].
- [S3 State Backend][s3-backend]
  - Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY environment variables.
  - Set AWS_PROFILE to your AWS profile of choice as defined in ~/.aws/config
  - Set PULUMI_CONFIG_PASSPHRASE to some secret passphrase for handling secrets.
- [ECR][ecr] repositories which contain Pulumi API (service), Pulumi UI (console), and Pulumi Migration images. NOTE: the below `imageTag` configuration value corresponds to image tag in each ECR repo. Also, by default this program expects the ECR repos to be named after the Pulumi containers. Eg- `pulumi/service`, `pulumi/console`, `pulumi/migrations`.
- [VPC][vpc]
  - At least two public subnet available.
  - At least two private subnet available.
  - At least two isolated subnet available. In this case as `isolated` subnet is one which can only be connected to or from other instances in the same subnet. They do not route traffic to the internet, therefore, they do not require NAT gateways.
- [ACM][acm] certificate that covers the base domain (eg- example.com) and also the subdomain, if one is being utilized (eg- sub.example.com). Lastly, the certificate must cover `app.{sub}.example.com` and `api.{sub}.example.com`. Note: `sub` is optional in this case.
- [Route53][route53] hosted zone which coincides with the above ACM certificate.
- [KMS][kms] key to be used by Pulumi service for encryption/decryption purposes.

## Services used

- [ECS][ecs] - Managed ECS Cluster.
- [Fargate][fargate] - Managed Container Service.
- [RDS Aurora][rds] - Managed MySQL DB for persistent state, with automated
  replication and snapshotting.
- [S3][s3] - Object storage for checkpoints and policy packs.
- [CloudWatch Logs][cloudwatch-logs] - Centralized logging for all cluster pods.
- [Route53][r53] - Managed DNS records.
- [NLB][nlb] - Managed L4 / application traffic and SSL termination.
- [ACM][acm] - Managed public TLS certificates.
- [OpenSearch][OpenSearch] - Managed OpenSearch

## Architecture

1. [base-insfrastructure](./infrastructure)

    Aurora DB, VPC Endpoints, EC2 Security Groups

1. [application-infrastructure](./application)

    Deploy ECS Clusters and Services to run the Pulumi API and Pulumi UI

1. [dns-infrastructure](./dns)

    Deploy Route 53 A Records for the Pulumi API and Pulumi UI

The architecture is split up by functional responsibilities in separate
Pulumi projects to decouple the database, its required services, and the Pulumi service from each other.

### Design considerations

The Pulumi services operate in AWS Elastic Container Service (ECS) with the following app properties.

- **Stateless**: Uses RDS and S3 for state management, which allows for rolling updates
  of the API and Console to occur with ease.
- **Highly-Scalable**: API and Console services are configured to scale up or down on CPU and Memory metrics.
  This ensure the Pulumi services will elastically respond to the needs of your users.
- **Highly-Available**: API and Console services are configured to be deployed across multiple
  availability zones ensuring redudancy in your applications. RDS Database and OpenSearch can also be configured with multiple replicas, across different availability zones.

## Install

1. Clone the repo and install dependencies:

    ```bash
    git clone https://github.com/pulumi/pulumi-self-hosted-installers.git
    cd ecs-hosted/{ts|go}
    ```

2. Login to your [Self-Managed Backend](https://www.pulumi.com/docs/intro/concepts/state/#logging-into-a-self-managed-backend).

    ```bash
    pulumi login s3://<bucket-name>
    ```

3. Navigate to `infrastructure` directory to initialize, configure, and deploy the base infrastructure resources required.

    ```bash
    cd infrastructure
    npm install
    pulumi stack init # follow prompt
    ```

### Required Configuration

    ```
    region - AWS Region
    vpcId - Valid, pre-existing AWS VPC 
    publicSubnetIds - At least two subnet ID
    privateSubnetIds - At least two private subnet ID
    isolatedSubnetIds - At least two isolated subnet ID
    ```

### Optional Configuration

    ```
    dbInstanceType - RDS Database Instance Type (default is db.t3.medium)
    dbVersion - Aurora MySQL major version, 8.0 or 8.4 (default is 8.0; see "Upgrading MySQL 8.0 -> 8.4" before changing it on an existing install)
    enableOpenSearch - Deploys an AWS OpenSearch Domain as part of the project
    openSearchInstanceType - AWS OpenSearch Instance Type (default is t3.medium.search)
    openSearchInstanceCount - AWS OpenSearch Instance Count (default is 2 && value cannot be less than 2)
    openSearchDomainName - AWS OpenSearch Domain Name (default is pulumi)
    openSearchDedicatedMasterCount - AWS OpenSearch Dedicated Master Count (default is no dedicated master nodes)
    ```

    **Note: below configuration values are examples. Provide your own.**

### Set Configuration Values

    ```bash
    pulumi config set aws:region us-west-2
    pulumi config set vpcId vpc-12345789
    pulumi config set publicSubnetIds '[ "subnet-03fd1ba00d1ff893c","subnet-09a443b2aece32800","subnet-0f89dff186bdd1f56"]'
    pulumi config set privateSubnetIds '["subnet-0323d9d5445d31651","subnet-0e82d2298e8742481","subnet-07ffe683886112c56"]'
    pulumi config set isolatedSubnetIds '[ "subnet-03fd1ba00d1ff893c","subnet-09a443b2aece32800","subnet-0f89dff186bdd1f56"]'
    ```

    Optionally, configure the DB Instance Type of your choice.

### Deploy

    ```bash
    pulumi up
    ```

    Review the resources to be created, if necessary, and select YES or NO. Upon completion of the deployment, information required by the application project, will be outputted the base infrastructure project.

4. Navigate to the `application` directory, to initialize, configure, and deploy the application infrastructure resources required.

    ```bash
    cd ../application
    npm install
    pulumi stack init # follow prompt
    ```

### NOTE

    Pulumi Migrations container, by default, will execute on every `pulumi up` of the `application` project. This behavior can be disabled by setting the environment variable `$PULUMI_EXECUTE_MIGRATIONS` to `false`.

### Required Configuration

    ```
    region - AWS Region
    baseStackReference - Pulumi Stack Reference to base infrastructure Stack. Required for retrieve outputs.
    imageTag - Specific Pulumi docker container image tag to be used for deployment. Note: Existing ECR repo w/ Pulumi images (api, ui, migrations) is required.
    route53ZoneName - Route 53 Hosted Zone Name of zone to be used for DNS records.
    route53Subdomain - Subdomain to be used for DNS records Eg- sub-domain.hosted-zone-domain.com.
    acmCertificateArn - ACM Certificate ARN that covers the Route 53 Hosted Domain.
    kmsServiceKeyId - KMS Key Id of KMS Key that will be used to secure secrets. Note: AWS user performing update will require access to modify key's IAM policy.
    licenseKey - Valid license key to host Pulumi Self-Hosted (Contact Sales to obtain).
    ```

### Optional Configuration

    ```
    samlEnabled - boolean - if enabled, SAML certificates will be created and SAML SSO will be enabled for the Pulumi Service. Note, if user provides their own SAML certificates through samlCertPublicKey and samlCertPrivateKey, those will be respected.
    samlCertPublicKey - public key to be used for SAML SSO interaction
    samlCertPrivateKey - private key to be used for SAML SSO interaction

    apiDesiredNumberTasks - Desired number of ECS tasks for the API. Default is 1.
    apiTaskMemory - ECS Task level Memory. Default is 1024mb.
    apiTaskCpu - ECS Task level CPU. Default is 512mb.
    apiContainerCpu - CPU alloted to the Pulumi API Container. Defaults to Task CPU amount.
    apiContainerMemoryReservation - Memory reserved for the Pulumi API Container. Defaults to Task memory amount.
    apiDisabledEmailLogin - See DISABLE_EMAIL_LOGIN api env variable.
    apiDisabledEmailSignup - See DISABLE_EMAIL_SIGNUP api env variable.

    consoleDesiredNumberTasks - Desired number of ECS tasks for the UI. Default is 1.
    consoleTaskMemory - ECS Task level Memory. Default is 512mb.
    consoleTaskCpu - ECS Task level CPU. Default is 256mb.
    consoleContainerCpu - CPU alloted to the Pulumi UI Container. Defaults to Task CPU amount.
    consoleContainerMemoryReservation - Memory reserved for the Pulumi UI Container. Defaults to Task memory amount.
    consoleHideEmailLogin - See HIDE_EMAIL_LOGIN UI env variable.
    consoleHideEmailSignup - See HIDE_EMAIL_SIGNUP UI env variable.

    smtpServer - Fully qualified address of SMTP server.
    smtpUsername - SMTP username.
    smtpPassword - SMTP password.
    smtpGenericSender - Email to be used for sending emails from Pulumi API.
    
    enablePrivateLoadBalancerAndLimitEgress - boolean - if enabled, internal NLB will be deployed into private subnets and ECS Service Security Groups will have their public internet access (0.0.0.0/0) removed. Note: this additional NLB will use the same ACM certificate provided.

    logType - Type of logs to be used. Default is no logging.
    logArgs - Arguments provided to log configuration. See Logging section below.

    imagePrefix - Prefix which will be prepended to the Pulumi images. Eg- pulumi/service:some-tag will become imagePrefixpulumi/Service:some-tag.
    ```

    **Note: below configuration values are examples. Provide your own.**

### Set Configuration Values

    ```bash
    pulumi config set aws:region us-west-2
    pulumi config set baseStackReference myorg/infrastructure/my-stack # NOTE: in the case of self-hosted S3 backend, use the stack name for the infrastructure stack
    pulumi config set imageTag 20220105-189-signed
    pulumi config set acmCertificateArn arn:aws:acm:us-west-2:052848974346:certificate/ee6d246c-dd3a-4667-b58a-4568a0f72dd6
    pulumi config set kmsServiceKeyId f7f56e09-f568-447c-8540-cef8ba122a79
    pulumi config set licenseKey {value} --secret
    pulumi config set agGridLicenseKey {agGridLicenseKey} --secret
    pulumi config set logType awslogs
    pulumi config set logArgs '{"name": "pulumi-selfhosted", "retentionInDays": 3}'
    pulumi config set privateSubnetIds '[ "subnet-03fd1ba00d1ff893c","subnet-09a443b2aece32800","subnet-0f89dff186bdd1f56"]'
    pulumi config set publicSubnetIds '["subnet-0323d9d5445d31651","subnet-0e82d2298e8742481","subnet-07ffe683886112c56"]'
    pulumi config set route53Subdomain my-sub-domain
    pulumi config set route53ZoneName hosted-zone.com
    pulumi config set smtpGenericSender email@email.com
    pulumi config set smtpPassword {some-password} --secret
    pulumi config set smtpServer email-smtp.us-west-2.amazonaws.com:587
    pulumi config set region us-west-2
    ```

### Deploy

    ```bash
    pulumi up
    ```

    Review the resources to be created, if necessary, and select YES or NO. Upon completion of the deployment, information required by the application project, will be retrieved as Stack References from the infrastructure project.

    The `application` project generates the RSA signing keys for the API's two OIDC issuers and passes them to the
    API, through Secrets Manager, as `OIDC_KEYS` (v1 issuer at `/oidc`) and `OIDC_KEYS_V2` (v2 issuer at
    `/oidc/v2`). The keys are protected resources: replacing one rotates that issuer's signing key, and tokens already
    signed with the old key stop verifying. Run `pulumi state unprotect --all` before destroying the project.
    On an existing install, the first deploy with this version also switches the v1 issuer from the key the service
    stored in its database to the generated key, with the same effect.

5. Navigate to the `dns` directory initialize and create the route53 A records for the Pulumi API and Pulumi UI

    ```bash
    cd dns
    npm install
    pulumi stack init # follow prompt
    ```

### Required Configuration

    ```
    region - AWS region
    appStackReference - stack reference to the application stack. This will be used to obtain the required ELB values. 
    ```

### Optional Configuration

    enablePrivateLoadBalancerAndLimitEgress - boolean - if enabled, an additional Route 53 A record will be created which allows private routing to the internal, private NLB.

    **Note: below configuration values are examples. Provide your own.**

### Set Configuration Values

    ```bash
    pulumi config set aws-region us-west-2
    pulumi config set appStackReference myorg/application/my-stack # NOTE: in the case of self-hosted S3 backend, use the stack name for the application stack
    ```

### Deploy

    ```bash
    pulumi up
    ```

    Review the resources to be created, if necessary, and select YES or NO. Upon completion of the deployment, information required by the dns project, will be retrieved as Stack Reference Outputs from the application project.

## Logging

To enable logging configurations for your ECS services, you must specify at least one of the following logging configurations in the `application` stack configuration. NOTE: if no configuration is specified, application logging will not be enabled.

- Cloudwatch (awslogs)

  ```bash
  pulumi config set logType awslogs
  pulumi config set logArgs '{"name": "your_log_base_name", "retentionDays": 3}' # NOTE: retentionDays defaults to 7 (days)
  ```

## Use self-hosted Pulumi

### Organization Setup

1. Open `consoleEndpoint` in your browser.
1. Sign up for a new user.
1. Add an Organization.
1. Optionally, complete SSO setup under your organization settings page.

### Login

Login with the `pulumi` CLI tool into the newly provisioned Pulumi API service at the
configured endpoint.

```bash
pulumi login https://api.pulumi.example.com
```

See the [pulumi login][pulumi-login-docs] docs for more details.

### Create an example

[Get started][aws-ts-get-started] with a simple and new AWS Typescript project.

## Updates and Upgrades

## Updating the Pulumi Service Images

* Update the application project's configuration file to point at the latest pulumi docker image tags (imageTag).

- Run the **Deploy Pulumi** steps described above.

## Upgrading MySQL 8.0 -> 8.4

The `dbVersion` setting (in the infrastructure project) selects the Aurora MySQL major version: `8.0` (the default, engine
`8.0.mysql_aurora.3.12.0`) or `8.4` (engine `8.4.mysql_aurora.8.4.12`). New installs should use `8.4`. Changing the setting
on an existing install does not upgrade the cluster: `pulumi up` fails with `The AllowMajorVersionUpgrade flag must be
present when upgrading to a new major version` and the cluster stays on 8.0. Aurora major upgrades run outside Pulumi,
and the stack is then brought in line with the result. Aurora MySQL version 3 (8.0) has standard support until
April 30, 2028. See the
[Aurora release calendar](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraMySQLReleaseNotes/AuroraMySQL.release-calendars.html).

1. **Upgrade the service first.** MySQL 8.4 needs service image tag `20260922-5480-signed` or later. Older images
   work against 8.0 but not 8.4. Deploy that tag or newer and check that the service is healthy before going on.
1. **Take a snapshot** of the Aurora cluster. The upgrade cannot be undone. To roll back, restore the snapshot to a
   new cluster.
1. **Upgrade the cluster**, in one of two ways. Both keep the cluster's endpoints, so nothing else needs to change.
   See [Aurora MySQL major version upgrades](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraMySQL.Updates.MajorVersionUpgrade.html).
   - **In place.** The database is unavailable while the upgrade runs. `pulumi stack --show-ids` lists the
     cluster's identifier.

     ```bash
     aws rds modify-db-cluster --db-cluster-identifier <cluster id> \
       --engine-version 8.4.mysql_aurora.8.4.12 --allow-major-version-upgrade \
       --db-cluster-parameter-group-name default.aurora-mysql8.4 \
       --db-instance-parameter-group-name default.aurora-mysql8.4 \
       --apply-immediately
     ```

   - **Blue/green deployment**, for a short switchover instead of the full upgrade time. AWS needs binary logging on
     the source cluster, and the installer leaves the cluster on the default cluster parameter group, so first create a
     custom `aurora-mysql8.0` DB cluster parameter group with `binlog_format=ROW`, attach it to the cluster, and reboot
     the writer so it picks the group up. Pulumi doesn't set the cluster parameter group, so this causes no diff. Then
     create the deployment with `--target-engine-version 8.4.mysql_aurora.8.4.12`,
     `--target-db-cluster-parameter-group-name default.aurora-mysql8.4` and
     `--target-db-parameter-group-name default.aurora-mysql8.4`, and switch over. Before the next step, delete the old
     cluster and its instances, which AWS renamed with an `-old1` suffix. Those instances still use the installer's
     8.0-family parameter group, which `pulumi up` can't delete while they exist. See
     [creating a blue/green deployment](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/blue-green-deployments-creating.html).
1. **Update the stack to match.** From the infrastructure project:
   - `pulumi config set dbVersion 8.4`
   - `pulumi refresh`, so the stack's state records the new engine version.
   - `pulumi preview`. It should replace only the instance parameter group, which moves to the `aurora-mysql8.4`
     family, and update the cluster instances to use it. It must **not** replace the cluster or its instances.
     Those are `protect`ed, so Pulumi would refuse anyway, but if the preview shows a replacement, stop and contact
     Pulumi support.
   - `pulumi up`
   - Reboot each cluster instance, readers before the writer
     (`aws rds reboot-db-instance --db-instance-identifier <instance id>`). An instance only starts using the new
     parameter group, with its slow-query log and strict `sql_mode`, after a reboot. Until then RDS shows the group
     as `pending-reboot`.

## Upgrading OpenSearch 2.x -> 3.7

This update moves the managed OpenSearch domain to 3.7 and does NOT touch the database, the buckets, or the services.
Allow for about two hours; each AWS engine upgrade runs for a while and they cannot be overlapped.

New installs need nothing here - the domain is created at `OpenSearch_3.7` directly, and installs that never set
`enableOpenSearch` have no domain at all. The rest of this section is for installs that already run a 2.x domain.

- Upgrade the domain out of band BEFORE pulling this version of the installer.
  - AWS will not move a domain from 2.13 to 3.7 in one hop, and `engineVersion` is hardcoded in the installer rather
    than exposed as a config value, so the intermediate hops cannot be driven through Pulumi.
  - Running `pulumi up` against a 2.13 domain sends an `UpgradeDomain` call that AWS rejects as an incompatible
    target. That errors the stack, and every later `up` retries the same failing call, which blocks unrelated
    infrastructure changes until the domain is sorted out.
- Step the domain up through 2.19, which is the gateway release to the 3.x line.
  - `aws opensearch get-compatible-versions --domain-name <openSearchDomainName>`
    - From 2.13 the in-place targets AWS offers are 2.15, 2.17 and 2.19. Only from 2.19 does 3.7 appear.
  - `aws opensearch upgrade-domain --domain-name <openSearchDomainName> --target-version OpenSearch_2.19`
  - Wait for the domain to leave "Processing" before starting the second hop.
  - `aws opensearch upgrade-domain --domain-name <openSearchDomainName> --target-version OpenSearch_3.7`
  - Both upgrades can be driven from the OpenSearch console instead of the CLI.
  - OpenSearch 3.7 reads indices written by 2.x, so the existing search data survives both hops.
- Then pull this version of the installer and reconcile the `infrastructure` project.
  - Run `pulumi refresh`
    - The two upgrades were made outside of Pulumi, so state still records the old `engineVersion`.
  - Run `pulumi preview`
    - The domain MUST show as an `update`, not a `replace`. `engineVersion` on its own is an in-place update, but
      the domain is declared with `deleteBeforeReplace: true`, so a `replace` - which only `domainName` or
      `vpcOptions` drift can trigger - would destroy the domain before re-creating it. Abort and fix that drift
      first.
  - Run `pulumi up`
    - After the refresh this should be a no-op on the domain itself.

Once the domain is back to "Active", log in to the service and check that the resources page still lists your stacks.
If it is empty or looks stale, an admin can go to Settings->Self-hosted and reindex the search cluster:
[Re-index opensearch](https://www.pulumi.com/docs/pulumi-cloud/admin/self-hosted/components/search/#backfilling-data)

[get-started-aws]: https://www.pulumi.com/docs/get-started/aws/
[s3-backend]: https://www.pulumi.com/docs/intro/concepts/state/#logging-into-the-aws-s3-backend
[ecs]: https://aws.amazon.com/ecs/
[fargate]: https://aws.amazon/fargate/
[r53]: https://aws.amazon.com/route53/
[rds]: https://aws.amazon.com/rds/aurora/
[s3]: https://aws.amazon.com/s3/
[acm]: https://aws.amazon.com/certificate-manager/
[ecr]: https://aws.amazon.com/ecr/
[nlb]: https://docs.aws.amazon.com/elasticloadbalancing/latest/network/introduction.html
[cloudwatch-logs]: https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/WhatIsCloudWatchLogs.html
[aws-ts-get-started]: https://www.pulumi.com/docs/get-started/aws/create-project/
[pulumi-login-docs]: https://www.pulumi.com/docs/get-started/aws/create-project/
[self-hosted-pulumi-user-guide]: https://www.pulumi.com/docs/guides/self-hosted/
[pulumi-api-service-user-guide]: https://www.pulumi.com/docs/guides/self-hosted/api/
[pulumi-console-service-user-guide]: https://www.pulumi.com/docs/guides/self-hosted/console/
[vpc]: https://aws.amazon.com/vpc/
[route53]: https://aws.amazon.com/route53/
[kms]: https://aws.amazon.com/kms/
[opensearch]: https://aws.amazon.com/opensearch-service/

## Architecture Diagrams

### Overview - Deployment Flow
![Overview Diagram](./diagrams/01-overview.svg)

### Infrastructure Layer - AWS Foundation Services
![Infrastructure Diagram](./diagrams/02-infrastructure.svg)

### Application Layer - Amazon ECS Fargate Services
![Application Diagram](./diagrams/03-application.svg)

### DNS Layer - Route 53 & Certificate Management
![DNS Diagram](./diagrams/04-dns.svg)

### Private Network Option - Air-gapped Deployment
![Private Network Diagram](./diagrams/05-private-network.svg)

### Data Flow - Service Interactions
![Data Flow Diagram](./diagrams/06-data-flow.svg)

> **Note**: The architecture diagrams are maintained as standalone mermaid files in the [`diagrams/`](./diagrams/) directory. You can view them individually or use `npm run validate:standalone` to validate all diagrams.
