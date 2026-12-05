import * as pulumi from "@pulumi/pulumi";

const stackConfig = new pulumi.Config();
const projectName = pulumi.getProject();
const stackName = pulumi.getStack();

const commonName = "pulumiselfhosted" || stackConfig.get("commonName");
const resourceNamePrefix = `${commonName}-${stackName}`;
const disableAutoNaming = stackConfig.getBoolean("disableAutoNaming");

// subnet for AKS cluster
const subnetCidr = stackConfig.require("subnetCidr");

// dedicated subnet (delegated) for MySQL databases
const dbSubnetCidr = stackConfig.require("dbSubnetCidr");
const networkCidr = stackConfig.get("networkCidr");

// if a user does elect to BYO vnet, they will be required to also supply the resource group name that houses the vnet
const vnetName = stackConfig.get("virtualNetworkName");

if (!networkCidr && !vnetName) {
  throw new Error("Either networkCidr or virtualNetworkName must be present");
}

// Changing it on an existing server does not upgrade it (Azure rejects the update); see "Upgrading MySQL" in the README.
const dbVersions: Record<string, string> = { "8.0": "8.0.21", "8.4": "8.4" };
const dbVersion = stackConfig.get("dbVersion") || "8.0";
if (!Object.prototype.hasOwnProperty.call(dbVersions, dbVersion)) {
  throw new Error(`dbVersion must be one of ${Object.keys(dbVersions).join(", ")}; got "${dbVersion}"`);
}
const dbServerVersion = dbVersions[dbVersion];

let vnetResourceGroup = "";
if (vnetName) {
  vnetResourceGroup = stackConfig.require("virtualNetworkResourceGroup");
}

export const config = {
  projectName,
  stackName,
  resourceNamePrefix,
  disableAutoNaming,
  networkCidr,
  subnetCidr,
  dbSubnetCidr,
  dbServerVersion,
  vnetName,
  vnetResourceGroup,
  baseTags: {
    project: projectName,
    stack: stackName,
  },
};
