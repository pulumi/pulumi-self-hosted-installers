package main

import (
	"encoding/json"
	"strings"
	"sync"
	"testing"

	"github.com/pulumi/pulumi/sdk/v3/go/common/resource"
	"github.com/pulumi/pulumi/sdk/v3/go/pulumi"
)

type configMocks struct {
	mu        *sync.Mutex
	resources map[string][]resource.PropertyMap
}

func (m configMocks) NewResource(args pulumi.MockResourceArgs) (string, resource.PropertyMap, error) {
	if m.mu != nil {
		m.mu.Lock()
		m.resources[args.TypeToken] = append(m.resources[args.TypeToken], args.Inputs)
		m.mu.Unlock()
	}
	state := args.Inputs.Copy()
	if args.TypeToken == "aws:rds/parameterGroup:ParameterGroup" {
		state["name"] = resource.NewStringProperty(args.Name)
	}
	return args.Name + "-id", state, nil
}

func (configMocks) Call(args pulumi.MockCallArgs) (resource.PropertyMap, error) {
	if args.Token == "aws:index/getCallerIdentity:getCallerIdentity" {
		return resource.NewPropertyMapFromMap(map[string]interface{}{
			"accountId": "123456789012", "arn": "arn:aws:iam::123456789012:root", "id": "123456789012", "userId": "u",
		}), nil
	}
	return args.Args, nil
}

func setConfig(t *testing.T, dbVersion string) {
	t.Helper()
	cfg := map[string]string{
		"aws:region":                       "us-west-2",
		"infrastructure:vpcId":             "vpc-1",
		"infrastructure:publicSubnetIds":   `["a","b"]`,
		"infrastructure:privateSubnetIds":  `["c","d"]`,
		"infrastructure:isolatedSubnetIds": `["e","f"]`,
	}
	if dbVersion != "" {
		cfg["infrastructure:dbVersion"] = dbVersion
	}
	raw, err := json.Marshal(cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("PULUMI_CONFIG", string(raw))
}

func newConfigWith(t *testing.T, dbVersion string) (*ConfigValues, error) {
	t.Helper()
	setConfig(t, dbVersion)
	var got *ConfigValues
	var cfgErr error
	err := pulumi.RunErr(func(ctx *pulumi.Context) error {
		got, cfgErr = NewConfig(ctx)
		return nil
	}, pulumi.WithMocks("infrastructure", "test", configMocks{}))
	if err != nil {
		t.Fatal(err)
	}
	return got, cfgErr
}

func TestDbVersion(t *testing.T) {
	cases := []struct {
		dbVersion, engineVersion, family string
	}{
		{"", "8.0.mysql_aurora.3.12.0", "aurora-mysql8.0"},
		{"8.0", "8.0.mysql_aurora.3.12.0", "aurora-mysql8.0"},
		{"8.4", "8.4.mysql_aurora.8.4.12", "aurora-mysql8.4"},
	}
	for _, c := range cases {
		got, err := newConfigWith(t, c.dbVersion)
		if err != nil {
			t.Fatalf("dbVersion=%q: %v", c.dbVersion, err)
		}
		if got.DbEngineVersion != c.engineVersion || got.DbParameterGroupFamily != c.family {
			t.Errorf("dbVersion=%q: got %s/%s, want %s/%s", c.dbVersion,
				got.DbEngineVersion, got.DbParameterGroupFamily, c.engineVersion, c.family)
		}
	}
	if _, err := newConfigWith(t, "9.0"); err == nil || !strings.Contains(err.Error(), "dbVersion must be") {
		t.Errorf("dbVersion=9.0: want a dbVersion validation error, got %v", err)
	}
}

func TestDbVersionReachesResources(t *testing.T) {
	cases := []struct {
		dbVersion, engineVersion, family string
	}{
		{"", "8.0.mysql_aurora.3.12.0", "aurora-mysql8.0"},
		{"8.0", "8.0.mysql_aurora.3.12.0", "aurora-mysql8.0"},
		{"8.4", "8.4.mysql_aurora.8.4.12", "aurora-mysql8.4"},
	}
	for _, c := range cases {
		t.Run("dbVersion="+c.dbVersion, func(t *testing.T) {
			setConfig(t, c.dbVersion)
			mocks := configMocks{mu: &sync.Mutex{}, resources: map[string][]resource.PropertyMap{}}
			err := pulumi.RunErr(func(ctx *pulumi.Context) error {
				config, err := NewConfig(ctx)
				if err != nil {
					return err
				}
				config.NumberDbReplicas = 1
				_, err = NewDatabase(ctx, "db", newDatabaseArgs(config))
				return err
			}, pulumi.WithMocks("infrastructure", "test", mocks))
			if err != nil {
				t.Fatal(err)
			}
			check := func(token, key, wantValue string, wantCount int) {
				t.Helper()
				got := mocks.resources[token]
				if len(got) != wantCount {
					t.Fatalf("%s: got %d resources, want %d", token, len(got), wantCount)
				}
				for _, inputs := range got {
					if v := inputs[resource.PropertyKey(key)]; !v.IsString() || v.StringValue() != wantValue {
						t.Errorf("%s.%s = %v, want %q", token, key, v, wantValue)
					}
				}
			}
			check("aws:rds/cluster:Cluster", "engineVersion", c.engineVersion, 1)
			check("aws:rds/clusterInstance:ClusterInstance", "engineVersion", c.engineVersion, 2)
			check("aws:rds/parameterGroup:ParameterGroup", "family", c.family, 1)
			check("aws:rds/clusterInstance:ClusterInstance", "dbParameterGroupName", "db-instance-options", 2)
		})
	}
}
