# @codual/variants-mcp

The MCP tools your coding agent calls during a run: `get_context`, `reply_to_ask`, `plan_variants`, `submit_variant` and
`list_tree`. `serveRun(run)` serves them on a local port to the holder of the run's token only; an agent names
its variant by number and never passes a path.
