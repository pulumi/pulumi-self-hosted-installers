import * as pulumi from "@pulumi/pulumi";

let pulumiConfig = new pulumi.Config();

// Aurora engine version and parameter-group family for each MySQL major version. Changing dbVersion on an existing
// cluster does not upgrade it; see "Upgrading MySQL" in the README.
const dbVersions: Record<string, { engineVersion: string, family: string }> = {
    "8.0": { engineVersion: "8.0.mysql_aurora.3.12.0", family: "aurora-mysql8.0" },
    "8.4": { engineVersion: "8.4.mysql_aurora.8.4.12", family: "aurora-mysql8.4" },
};
const dbVersion = pulumiConfig.get("dbVersion") || "8.0";
if (!Object.prototype.hasOwnProperty.call(dbVersions, dbVersion)) {
    throw new Error(`dbVersion must be one of ${Object.keys(dbVersions).join(", ")}; got "${dbVersion}"`);
}

// Used to create the needed stack references
// The assumption is that all stacks are in the same organization and use the same stack name (e.g. dev or prod, etc)
const orgName = pulumi.getOrganization();
const stackName = pulumi.getStack();

// IAM stack reference 
const iamStackRef = new pulumi.StackReference(`${orgName}/selfhosted-01-iam/${stackName}`);

// Networking Stack reference
const networkingStackRef = new pulumi.StackReference(`${orgName}/selfhosted-02-networking/${stackName}`);

// Cluster stack reference 
const clusterStackRef = new pulumi.StackReference(`${orgName}/selfhosted-05-ekscluster/${stackName}`);

export const config = {
    baseName: pulumiConfig.require("baseName"),
    dbReplicas: pulumiConfig.getNumber("dbReplicas") ?? 2,
    dbInstanceType: pulumiConfig.get("dbInstanceType") || "db.r5.large",
    dbEngineVersion: dbVersions[dbVersion].engineVersion,
    dbParameterGroupFamily: dbVersions[dbVersion].family,

    // Cluster Infra values via stack reference
    nodeSecurityGroupId: clusterStackRef.requireOutput("nodeSecurityGroupId"),

    // IAM values
    databaseMonitoringRoleArn: iamStackRef.requireOutput("databaseMonitoringRoleArn"),

    // Networking values
    privateSubnetIds: networkingStackRef.requireOutput("privateSubnetIds"),

    // Values if existing database is being used
    dbHostEndpoint: pulumiConfig.get("dbHostEndpoint"),
    dbPort: pulumiConfig.get("dbPort"),
    dbUsername: pulumiConfig.get("dbUsername"),
    dbPassword: pulumiConfig.getSecret("dbPassword"),
};

