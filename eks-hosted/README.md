# EKS Installer

This version of the EKS installer for Pulumi self-hosted is broken into smaller, individual stacks.

This new architecture is being implemented to meet the following requirements:
- Allow users to bring their own infrastructure for sections of the solution. 
  - For example IAM is managed as a separate stack since some customers cannot allow the installer to create and manage the IAM resources needed for the service infrastructure. Similarly, networking may be handled by a different team, etc.
- Support mixing and matching capabilities based on the license. Different features such as insights, ESC, deployments etc. require their own infrastructure. 
- Make it easier to maintain and test the overall solution. By breaking the overall deployment into smaller stacks, it makes it easier to test the different parts of the solution since individual stacks can be upped and destroyed. 

This architecture does impose some design requirements:
- Make each stack as self-contained as possible.
- In those cases where the provided installer is not used (i.e. the user stands up the resources on their own), then a mechanism is needed to pass in the ids, etc for that externally managed infrastructure while still supporting those cases where the infra is managed by the installers.

## Installer Revision History
Version ID | Date | K8s Version Supported | Note
---|---|---|--
1.0 | Oct, 2024 | 1.30.3 | Initial version of the new eks installer.
2.1 | Nov, 2024 | 1.30.3 | Add GITHUB support and more BYO support.
3.0 | Dec, 2024 | 1.30.3 | Moves to Managed NodeGroups. See section at bottom for upgrade steps.
3.1 | Feb, 2025 | 1.31.0 | Migrated off archived `@pulumi/kubernetesx` package to use core `@pulumi/kubernetes` resources. Minor cleanup related to move to Turnstile for recaptcha. 
4.0 | March, 2026 | 1.34.0 | Add support for new env vars to enable V2 DB schema. **DO NOT USE THIS VERSION OF THE INSTALLER FOR AN EXISTING INSTALL. CONTACT PULUMI SUPPORT TO MIGRATE THE DB FIRST.**
4.1 | September, 2026 | 1.34.0 | Moves the 25-insights search cluster from OpenSearch 2.x to 3.7.0. Existing installs must follow the OpenSearch upgrade procedure below.
4.2 | December, 2026 | 1.34.0 | Post-quantum TLS on the ALBs, an ECDSA P-384 ACM certificate and an RSA-4096 SAML key.
4.3 | December, 2026 | 1.34.0 | Adds the `dbVersion` setting to 20-database, allowing Aurora MySQL 8.4. Existing installs stay on 8.0 until upgraded; see [Upgrading MySQL 8.0 -> 8.4](#upgrading-mysql-80---84).

## How to Use

### State Management

It is generally assumed one is using an S3 state backend.
See [AWS S3 state Backend](https://www.pulumi.com/docs/iac/concepts/state-and-backends/#aws-s3) for instructions on how to set up and login to an s3 backend. 
That said, one can use Pulumi Cloud for the state backend as well. However, these instructions will generally assume an S3 backend is being used.

### Configuration

Each project has its own configuration requirements. Each project folder has a `Pulumi.README.yaml` file that includes instructions for setting up the configuration and can be used as a template for the actual stack config file (see [Pulumi stack config](https://www.pulumi.com/docs/iac/concepts/config/)). 

### Deployment Order

Each subfolder is it's own Pulumi project (and by extension stack). The numbering represents the order of deployment. 

### Using Existing Infrastructure 
In some cases, you man need to use existing infrastructure.
Currently, the following installer projects support the case where the infrastructure already exists:

* 01-iam: IAM resources
* 02-networking: VPC and subnets
* 15-state-policies-mgmt: S3 buckets for state and policy storage.
* 30-esc: S3 bucket for ESC-related storage

If using pre-existing resources, you will still run the given stacks (i.e. `01-iam` and `02-networking`) but you will provide the values for the resources your created - see the project's `Pulumi.README.yaml` for details.
The stack will then pretend to create the resources and output the values so that downstream stacks can use the values as needed.
- Review the `Pulumi.README.yaml` file to understand some of the inputs for the given stack.
- Review `index.ts` and any related files to understand how the given infrastructure is created.

### Deployment Instructions

These instructions assume you are using "prod" for the name of your stacks. Of course you can name the stack anything you want.
The process is the same for each microstack:
- cd to the given project folder (e.g. `01-iam`)
- `npm install` to install the package dependencies
- Run `pulumi stack init prod` (or whatever name of stack you want to use)
- copy "Pulumi.README.yaml" to a file where "README" is replaced with the name of your stack.
  - For example, if you are naming the stacks "prod", then you would run `cp Pulumi.README.yaml Pulumi.prod.yaml`
- edit "Pulumi.prod.yaml" and follow the instructions in the file about setting configuration values.
  - In a number of cases you can use the default values copied from "Pulumi.README.yaml".
- Run `pulumi up` to deploy the infrastructure.
- Move to the next project folder and repeat the above steps.

#### Helpful Tips about Stack Depenencies
The following stacks manage stateful resources or resources that are foundational to other stacks. So careful thought should be given before destroying them:
* 01-iam
* 02-networking 
* 15-state-policies-mgmt
* 20-database
* 30-esc

The following stacks do not manage stateful resources and so can be destroyed/re-created without losing data. Destroying/recreating these stacks will cause a service disruption but no permanent data loss. The exception is 90-pulumi-service, which also holds the API's OIDC signing keys (see below):
* 05-eks-cluster
  * Note: You will have to modify the RDS to use a "throw-away" security group if you want to redeploy the cluster, and then replace the security group for the RDS with the security group from eks cluster.
  * Note: You shouldn't destroy 05-eks-cluster before destroying 90-pulumi-service, 25-insights and 10-cluster-svcs first.
* 10-cluster-svcs
* 25-insights: If restarted, use the service UI "selfhosted" page to reindex the searchclsuter.. See: [Re-index opensearch](https://www.pulumi.com/docs/pulumi-cloud/admin/self-hosted/components/search/#backfilling-data)
  * Coordinate with 90-pulumi-service based on which stack (currently) owns the `pulumi-service` namespace.
* 90-pulumi-service
  * This stack generates the RSA signing keys for the API's two OIDC issuers and passes them to the API as
    `OIDC_KEYS` (v1 issuer at `/oidc`) and `OIDC_KEYS_V2` (v2 issuer at `/oidc/v2`). The keys are protected
    resources. Recreating the stack generates new keys, and tokens already signed with the old keys stop verifying.
    On an existing install, the first deploy with this version also switches the v1 issuer from the key the service
    stored in its database to the generated key, with the same effect.


## 2.x -> 3.x+ Installer Update Procedure

This is a disruptive update but does NOT destroy any stateful resources (e.g. DB, or buckets).
Allow for about an hour to complete the process.

### Tear down the non-stateful resources

Destroy the following stacks in the given order.

* 90-pulumi-service:
  * Destroying this stack deletes the API's OIDC signing keys. The next deploy generates new ones, and OIDC tokens
    issued before the teardown stop verifying.
  * pulumi state unprotect –all -y; 
  * pulumi destroy
* 25-insights:
  * pulumi state unprotect –all -y; 
  * pulumi destroy
* 10-cluster-services:
  * pulumi state unprotect –all -y; 
  * pulumi destroy
* 05-eks-cluster 
  * Before taking down the eks cluster, we need to temporarily remove the security group assigned to the RDS database:
    * Go to AWS Console
    * Create a throw-away security group - it doesn’t have to have any ingress or egress rules. Just make sure it's on the VPC being used for the self-hosted install.
    * Go to RDS page and go to one of the RDS instances
    * Unassign the “cluster” security group and assign the throw-away security group.
      * APPLY IMMEDIATELY and wait for the instance to update.
      * The other RDS instance will automatically update as well so wait for it to update - it may finish before the first one.
  * In 05-eks-cluster folder:
    * pulumi state unprotect –all -y; 
    * pulumi destroy

### Set up for the new release of the installer
* Pull down release 3.x+ of the installer.

### Update and Deploy the Infrastructure

* 01-iam
  * You can remove the ssorolearn  from the config file.
  * If BYO, 
    * You can remove the instanceProfileName from the config file.
    * Attach the following policies to the instance role. Look at the “albControllerPolicy.ts” file to see how they should be added.
      * "elasticloadbalancing:DescribeListenerAttributes",
      * "elasticloadbalancing:ModifyListenerAttributes"
  * Run `npm update` to ensure you have the latest version of the packages.
  * Run `pulumi up` this should result in the role constructs being output and the sso and profile outputs being removed.  
  * If not BYO, you’ll see the instanceProfile being deleted.
* 02-networking: 
  * SKIP
* 05-eks-cluster:
  * Run `npm update`
  * Run `pulumi up`
    * This will deploy the entire stack since it was destroyed earlier.
* 10-cluster-svcs
  * Run `npm update`
  * Run `pulumi up`
    * This will deploy the entire stack since it was destroyed earlier.
* 15-state-policies-mgmt
  * SKIP
* 20-database
  * Run `npm update`
  * Run `pulumi refresh` 
    * This is to update state to reflect the “throw-away” security group attachment.
    * It’ll also pull in new stack references.
  * Run `pulumi up`
    * This should only update the attached security group to the correct one and replace the “throw-away” security group that was attached earlier.
* 25-insights
  * Run `npm update`
  * Run `pulumi up`
    * This will deploy the entire stack since it was destroyed earlier.
* 30-esc: 
  * SKIP
* 90-pulumi-service
  * Run `npm update`
  * Run `pulumi up`
    * This will deploy the entire stack since it was destroyed earlier.

At this point, you should be able to login to the service. Note, it may take a few minutes for DNS to populate and/or caches to update.
If you have stacks deployed but they do not show up on the resources page, an admin can go to Settings->Self-hosted and reindex the search cluster.

## OpenSearch 2.x -> 3.7 Upgrade Procedure

This is a disruptive update to 25-insights but does NOT destroy any stateful resources (e.g. DB, or buckets).
Allow for about thirty minutes, plus the time it takes to reindex.

This stack deploys the OpenSearch chart with `persistence` disabled, so the pods hold their indices in ephemeral
storage and any pod replacement discards them. A reindex is therefore required after this upgrade whichever route
you take. Since the search cluster is not stateful/can be reindexed on demand, destroying and redeploying
25-insights is the simplest route, and it also avoids the immutable-field problem described under 25-insights below.

### Update and Deploy the Search Cluster

* 01-iam
  * SKIP
* 02-networking
  * SKIP
* 05-eks-cluster
  * SKIP
* 10-cluster-svcs
  * SKIP
* 15-state-policies-mgmt
  * SKIP
* 20-database
  * SKIP
* 25-insights
  * Confirm `opensearchPassword` is set in the stack config.
    * OpenSearch dropped the built-in `admin`/`admin` account in 2.12, so the chart now requires
      `OPENSEARCH_INITIAL_ADMIN_PASSWORD`. This stack supplies it from that config value.
  * Run `npm update`
  * Destroy and redeploy the stack:
    * Coordinate with 90-pulumi-service based on which stack (currently) owns the `pulumi-service` namespace.
    * `pulumi state unprotect --all -y; pulumi destroy`
    * `pulumi up`
    * This deploys the whole stack at OpenSearch 3.7.0 with empty indices.
  * To upgrade in place instead, delete the dashboards Deployment first:
    * `kubectl -n pulumi-service delete deployment opensearch-dashboards`
      * The `opensearch-dashboards` chart moves the Deployment's `spec.selector` from `app`/`release` to
        `app.kubernetes.io/name` and `app.kubernetes.io/instance`. `spec.selector` is immutable on a Deployment, so
        the API server rejects the update and `pulumi up` fails partway through the stack.
    * Run `pulumi refresh`
      * This is to drop the Deployment you just deleted from state, since it was removed outside of Pulumi.
    * Run `pulumi up`
      * The `opensearch` StatefulSet selector is unchanged, so it rolls to the 3.7.0 image rather than being
        replaced. The indices still do not survive the roll, because the pods have no persistent storage.
* 30-esc
  * SKIP
* 90-pulumi-service
  * SKIP

Once the 25-insights pods are running again (`kubectl -n pulumi-service get pods`), log in to the service. The
resources page will be empty until the search cluster is repopulated, so an admin should go to Settings->Self-hosted
and reindex it:
[Re-index opensearch](https://www.pulumi.com/docs/pulumi-cloud/admin/self-hosted/components/search/#backfilling-data)

## Upgrading MySQL 8.0 -> 8.4

The `dbVersion` setting (in the 20-database stack) selects the Aurora MySQL major version: `8.0` (the default, engine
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
1. **Update the stack to match.** From 20-database:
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

## Architecture Diagrams

### Overview - Deployment Flow
![Overview Diagram](./diagrams/01-overview.svg)

### Foundation Layer - AWS Identity & Networking
![Foundation Diagram](./diagrams/02-foundation.svg)

### Compute Layer - Amazon EKS
![Compute Diagram](./diagrams/03-compute.svg)

### Storage Layer - Data & State
![Storage Diagram](./diagrams/04-storage.svg)

### Application Layer - Pulumi Services
![Application Diagram](./diagrams/05-application.svg)

> **Note**: The architecture diagrams are maintained as standalone mermaid files in the [`diagrams/`](./diagrams/) directory. You can view them individually or use `npm run validate:standalone` to validate all diagrams.

