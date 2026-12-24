# ECS Hosted — AWS Elastic Container Service

Two parallel implementations of the 3-stage ECS Fargate deployment: `ts/`
(TypeScript) and `go/` (Go). Both target the same architecture and share the
`enablePrivateLoadBalancerAndLimitEgress` key, but its behaviour differs (see
the table and `ts/README.md` "Divergence from Go").

## Implementation comparison

| | TypeScript (`ts/`) | Go (`go/`) |
| --- | --- | --- |
| Module system | `package.json` per stage | `go.mod` at `go/` root; `dns/` has its own `go.mod` |
| Stages | `infrastructure/`, `application/`, `dns/` | same |
| Private mode | Opt-in in all 3 stages; fully internal ALBs, no public subnets | Partial: public ALB stays, internal NLB for the API |
| Unit tests | `ts/test/` (`setMocks`, `npm test`, flag-off parity with master) | `common/utils_test.go` (ARN partition logic), `infrastructure/config_test.go` (dbVersion mapping) |

## Deployment sequence (both implementations)

1. `infrastructure/` — VPC, Aurora MySQL, ALB/NLB, VPC Endpoints
2. `application/` — ECS Fargate services (API, Console, Migrations)
3. `dns/` — Route53 DNS records pointing to load balancers

## Go implementation — non-obvious

### Module layout

- `go/go.mod` — root module used by `infrastructure/`, `application/`, `common/`
- `go/dns/go.mod` — separate module for the DNS stage (different dependencies)
- `go/common/` — shared utilities imported by other Go stages

### ARN partition handling

The Go implementation handles non-standard AWS partitions. In US GovCloud or
China regions, IAM policy ARNs use different prefixes:

- Standard: `arn:aws:iam::...`
- US Gov: `arn:aws-us-gov:iam::...`
- China: `arn:aws-cn:iam::...`

`GetIamPolicyArn()` in `common/utils.go` handles this translation.
**Do not hardcode `arn:aws:` prefixes in Go ECS code.**

## Commands

### TypeScript stages (from within each `ts/{stage}/` directory)

- Install: `npm install`
- Type-check: `tsc --noEmit`
- Preview: `pulumi preview`
- Unit tests (from `ts/`): `npm test` (mocks only, no AWS access)

### Go (from `ecs-hosted/go/` root)

- Format: `go fmt ./...`
- Vet: `go vet ./...`
- Unit tests: `go test ./common/ ./infrastructure/` (ARN partition logic, infrastructure config)
- DNS stage: `cd dns && go test ./...`

## Forbidden actions

- `pulumi up` / `pulumi destroy` — real AWS infrastructure; requires explicit user approval
- Hardcode `arn:aws:` prefix in Go code — use `GetIamPolicyArn()` from `common/`
- Modify TypeScript and Go stages in the same PR without noting the divergence

## Escalate immediately if

- A change is needed in both TypeScript and Go — clarify if both need updating
- Air-gapped/private deployment is in scope - the TS and Go private modes differ (TS fully internal, Go keeps a public ALB)
- Stack output names change — breaks downstream stage references

## Change triggers

| Changed | Run |
| --- | --- |
| Any `.ts` file | `tsc --noEmit` from that stage directory, and `npm test` from `ts/` |
| Any `.go` file | `go fmt ./... && go vet ./... && go test ./common/ ./infrastructure/` from `ecs-hosted/go/` |
| `go/common/utils.go` | `go test ./common/` from `ecs-hosted/go/` (ARN partition tests) |
| `go/go.mod` | `go mod tidy` and commit `go.sum` |
| `go/dns/go.mod` | `cd dns && go mod tidy` and commit `dns/go.sum` |

## Code Review Guidance

Covers both the TypeScript (`ts/`) and Go (`go/`) implementations of the ECS Fargate
deployment. Be constructive and focus on production ECS deployment reliability.

### Pulumi Infrastructure-as-Code best practices

- Proper resource naming conventions and tagging
- Stack references and output handling between deployment stages
- Configuration management (`Pulumi.*.yaml` files)
- Provider version consistency and updates

### ECS-specific considerations

- AWS ECS Fargate configurations and task definitions
- Container service definitions (apiService, consoleService, migrationsService)
- ALB/NLB load balancer configurations for public and private deployments
- VPC networking and security groups for container networking
- Aurora MySQL database configuration and connection handling
- ECS service discovery and container communication
- Private (internal-only) mode for air-gapped deployments (TS: internal ALBs; Go: internal NLB next to a public ALB)
- VPC endpoints for private ECS networking
- Database migration task handling
- Log aggregation with CloudWatch integration
- DNS configuration and Route53 setup
- Multi-stage deployment: infrastructure → application → DNS

### TypeScript vs Go implementation differences

- Compare consistency between `ts/` and `go/` implementations
- Validate similar functionality across both versions
- Check for feature parity in networking and security configurations
- Ensure both versions handle private networking correctly

### Security and production readiness

- Secret management and encryption at rest
- Network security (private endpoints, ingress/egress rules)
- Certificate management and TLS configuration
- IAM roles and task execution permissions
- Container security and least privilege access

### Code quality

- TypeScript/Go idioms and error handling
- Resource cleanup and lifecycle management
- Documentation updates (README.md, architecture diagrams)
- Test coverage for integration tests
- Mermaid diagram accuracy and enterprise styling standards

### ECS deployment patterns

- Validate deployment stage dependencies are maintained
- Check for breaking changes in service interfaces
- Ensure backwards compatibility with existing ECS deployments
- Container orchestration and scaling patterns
- Health check and service mesh considerations
