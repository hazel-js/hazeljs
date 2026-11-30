# ADR-005: Interop deferred

Frame adapters, Agent/MCP tools, streaming OnlineStats, and OLS are out of Phase 1.

Phase 2 added OLS. Phase 3 added Frame adapters through the optional
`@hazeljs/stats/frame` entry point. Frame owns SQL compilation and execution.
Stats applies its missing-value rules and derives the final descriptive result
from the aggregates returned by Frame.

Phase 4 added streaming descriptive statistics and covariance. The accumulators
keep fixed-size central moment state and merge independent partitions that use the
same missing-value policy.
