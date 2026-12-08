import { describe, it } from "node:test";
import * as assert from "node:assert/strict";

import * as mocks from "./mocks";

const baseConfig = {
    vpcId: mocks.vpcId,
    publicSubnetIds: mocks.publicSubnetIds,
    privateSubnetIds: mocks.privateSubnetIds,
    isolatedSubnetIds: mocks.isolatedSubnetIds,
};

async function databaseInputs(config: Record<string, unknown>) {
    const harness = await mocks.setup("infrastructure", config);
    const program: () => Promise<any> = require("../infrastructure/index");
    await program();
    await harness.settle();
    const [cluster] = harness.ofType("aws:rds/cluster:Cluster");
    const instances = harness.ofType("aws:rds/clusterInstance:ClusterInstance");
    const [parameterGroup] = harness.ofType("aws:rds/parameterGroup:ParameterGroup");
    return {
        cluster: cluster.inputs.engineVersion,
        instances: instances.map(i => i.inputs.engineVersion),
        family: parameterGroup.inputs.family,
    };
}

describe("infrastructure, dbVersion", () => {
    it("keeps Aurora MySQL 8.0 when unset, so existing installs see no diff", async () => {
        assert.deepEqual(await databaseInputs(baseConfig), {
            cluster: "8.0.mysql_aurora.3.12.0",
            instances: ["8.0.mysql_aurora.3.12.0"],
            family: "aurora-mysql8.0",
        });
    });

    it("selects Aurora MySQL 8.4 and its parameter-group family", async () => {
        assert.deepEqual(await databaseInputs({ ...baseConfig, dbVersion: "8.4" }), {
            cluster: "8.4.mysql_aurora.8.4.12",
            instances: ["8.4.mysql_aurora.8.4.12"],
            family: "aurora-mysql8.4",
        });
    });

    for (const bad of ["9.0", "constructor"]) {
        it(`rejects dbVersion=${bad}`, async () => {
            await assert.rejects(databaseInputs({ ...baseConfig, dbVersion: bad }), /dbVersion must be one of/);
        });
    }
});
