import * as pulumi from "@pulumi/pulumi";

const stackConfig = new pulumi.Config();

const projectName = pulumi.getProject();
const stackName = pulumi.getStack();

const commonName = stackConfig.get("commonName") || "pulumiselfhosted";
const resourceNamePrefix = `${commonName}-${stackName}`;

const dbInstanceType = stackConfig.get("dbInstanceType") || "db-g1-small";
const dbUser = stackConfig.get("dbUser") || "pulumiadmin";
const dbEnableGeneralLog = stackConfig.get("dbEnableGeneralLog") === "true"; // Default: false (performance impact)
const dbBackupRetentionDays = stackConfig.getNumber("dbBackupRetentionDays") || 30;
const dbMaintenanceDay = stackConfig.getNumber("dbMaintenanceDay") || 1; // Sunday
// See "Upgrading MySQL" in the README before changing it on an existing instance.
const dbVersions: Record<string, string> = { "8.0": "MYSQL_8_0", "8.4": "MYSQL_8_4" };
const dbVersion = stackConfig.get("dbVersion") || "8.0";
if (!Object.prototype.hasOwnProperty.call(dbVersions, dbVersion)) {
  throw new Error(`dbVersion must be one of ${Object.keys(dbVersions).join(", ")}; got "${dbVersion}"`);
}
const dbDatabaseVersion = dbVersions[dbVersion];
// Cloud SQL edition. Unset on 8.0, so existing instances see no diff; ENTERPRISE on 8.4, because Cloud SQL would
// otherwise create a new 8.4 instance as ENTERPRISE_PLUS, which rejects shared-core tiers such as db-g1-small.
const dbEdition = stackConfig.get("dbEdition") || (dbVersion === "8.0" ? undefined : "ENTERPRISE");
if (dbEdition !== undefined && !["ENTERPRISE", "ENTERPRISE_PLUS"].includes(dbEdition)) {
  throw new Error(`dbEdition must be ENTERPRISE or ENTERPRISE_PLUS; got "${dbEdition}"`);
}
const dbMaintenanceHour = stackConfig.getNumber("dbMaintenanceHour") || 3; // 3 AM

export const config = {
  projectName,
  stackName,
  resourceNamePrefix,
  dbInstanceType,
  dbDatabaseVersion,
  dbEdition,
  dbUser,
  dbEnableGeneralLog,
  dbBackupRetentionDays,
  dbMaintenanceDay,
  dbMaintenanceHour,
  baseTags: {
    project: projectName,
    stack: stackName,
  },
};
