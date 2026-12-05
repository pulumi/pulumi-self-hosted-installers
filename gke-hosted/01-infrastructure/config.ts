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
// MySQL major version: "8.0" (default) or "8.4". See "Upgrading MySQL" in the README before changing it on an
// existing instance.
const dbVersions: Record<string, string> = { "8.0": "MYSQL_8_0", "8.4": "MYSQL_8_4" };
const dbVersion = stackConfig.get("dbVersion") || "8.0";
if (!(dbVersion in dbVersions)) {
  throw new Error(`dbVersion must be one of ${Object.keys(dbVersions).join(", ")}; got "${dbVersion}"`);
}
const dbDatabaseVersion = dbVersions[dbVersion];
const dbMaintenanceHour = stackConfig.getNumber("dbMaintenanceHour") || 3; // 3 AM

export const config = {
  projectName,
  stackName,
  resourceNamePrefix,
  dbInstanceType,
  dbDatabaseVersion,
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
